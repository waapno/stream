import { useCallback, useEffect, useRef, useState } from "react";
import {
  Bell,
  BellOff,
  Settings,
  Sun,
  X,
  Trash2,
  Plus,
  Radio,
  Clapperboard,
  Tv,
  Link2,
  Volume2,
  RotateCw,
  Eye,
  EyeOff,
  Check,
  Send,
  Terminal,
  Copy,
  ExternalLink,
  MonitorPlay,
  Share2,
  Upload,
  Download,
  Expand,
  Minimize2,
  Flashlight,
  FlashlightOff,
  ChevronDown,
  ChevronUp,
} from "lucide-react";
import { isCommand, isIgnored, makeDedupe, parseRules } from "@/lib/filter";
import { loadHistory, saveHistory, clearHistory } from "@/lib/history";
import { COMMANDS, type Cmd } from "@/lib/commands";
import {
  loadAccounts,
  saveAccounts,
  sendKick,
  sendTwitch,
  startKickLogin,
  twitchValidate,
  kickRedirect,
  type Accounts,
} from "@/lib/send";
import {
  connectTwitch,
  parseChannel,
  type ChatMsg,
  type Platform,
  type Status,
} from "@/lib/twitch";
import { connectKick, parseKick, resolveKick } from "@/lib/kick";
import { connectYouTube, parseYouTube } from "@/lib/youtube";
import { relayBase, setRelay } from "@/lib/relay";
import { setKeepAlive, kickKeepAlive, type KeepAlive } from "@/lib/keepalive";
import { buildOverlayUrl } from "@/lib/overlay";
import { createSettingsExport, parseSettingsExport } from "@/lib/settings-transfer";
import {
  DEFAULT_PREFS,
  EMPTY,
  PLATFORM_LABEL,
  STORE,
  decode,
  load,
  newProfile,
  type Link,
  type Prefs,
  type Profile,
  type QuickCommand,
  type State,
} from "@/lib/profiles";

const MAX = 200;
const BASE = (import.meta.env.BASE_URL as string | undefined) ?? "/";
const TAG: Record<Platform, string> = { twitch: "T", kick: "K", youtube: "Y" };
type InstallPromptEvent = Event & {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: string }>;
};

let audioCtx: AudioContext | null = null;
function beep() {
  try {
    audioCtx ??= new AudioContext();
    if (audioCtx.state !== "running") audioCtx.resume().catch(() => {}); // phone suspends it in background
    const o = audioCtx.createOscillator(),
      g = audioCtx.createGain();
    o.frequency.value = 880;
    g.gain.value = 0.15;
    o.connect(g).connect(audioCtx.destination);
    o.start();
    g.gain.exponentialRampToValueAtTime(0.0001, audioCtx.currentTime + 0.18);
    o.stop(audioCtx.currentTime + 0.2);
  } catch {
    /* ignore */
  }
}

/** Interpret pasted text as a chat source. Bare name = Kick (primary platform). */
function detect(input: string): { p: Platform; id: string } | null {
  const s = input.trim();
  if (!s) return null;
  if (/youtu\.?be|^@|^UC[\w-]{22}$/i.test(s)) {
    const y = parseYouTube(s);
    return y ? { p: "youtube", id: y } : null;
  }
  if (/twitch\.tv/i.test(s)) {
    const t = parseChannel(s);
    return t ? { p: "twitch", id: t } : null;
  }
  const k = parseKick(s) ?? (/kick\.com/i.test(s) ? null : parseChannel(s));
  return k ? { p: "kick", id: k } : null;
}

function getCommandTarget(chats: string[], prefs: Prefs) {
  return (
    (prefs.commandTarget &&
    chats.includes(prefs.commandTarget) &&
    decode(prefs.commandTarget).p === "kick"
      ? prefs.commandTarget
      : null) ?? chats.find((chat) => decode(chat).p === "kick")
  );
}

export function ChatConsole() {
  const [st, setSt] = useState<State>(EMPTY);
  const [ready, setReady] = useState(false);
  const [msgs, setMsgs] = useState<ChatMsg[]>([]);
  const [msgsProfile, setMsgsProfile] = useState<string | null>(null);
  const [statuses, setStatuses] = useState<Record<string, Status>>({});
  const [open, setOpen] = useState(false);
  const [activeView, setActiveView] = useState<"chat" | "control">("chat");
  const [headerVisible, setHeaderVisible] = useState(true);
  const [bottomVisible, setBottomVisible] = useState(true);
  const [shortcutPaletteOpen, setShortcutPaletteOpen] = useState(false);
  const [wake, setWake] = useState(false);
  const [torch, setTorch] = useState(false);
  const [torchBusy, setTorchBusy] = useState(false);
  const [torchError, setTorchError] = useState("");
  const [canInstallPwa, setCanInstallPwa] = useState(false);
  const [pwaInstalled, setPwaInstalled] = useState(false);
  const [installMessage, setInstallMessage] = useState("");
  const [unread, setUnread] = useState(0);
  const [armed, setArmed] = useState(false); // first tap happened -> audio allowed
  const [reloadKey, setReloadKey] = useState(0);
  const listRef = useRef<HTMLDivElement>(null);
  const stick = useRef(true);
  const swRef = useRef<ServiceWorkerRegistration | null>(null);
  const wakeRef = useRef<WakeLockSentinel | null>(null);
  const torchStreamRef = useRef<MediaStream | null>(null);
  const torchRequestRef = useRef(0);
  const installPromptRef = useRef<InstallPromptEvent | null>(null);
  const panelsTimerRef = useRef<number | null>(null);

  const profile = st.profiles.find((p) => p.id === st.active) ?? null;
  const prefs = profile?.prefs ?? DEFAULT_PREFS;
  const prefsRef = useRef(prefs);
  prefsRef.current = prefs;
  const title = profile?.name ?? "Chat Console";
  const titleRef = useRef(title);
  titleRef.current = title;
  const activeProfileRef = useRef(st.active);
  activeProfileRef.current = st.active;
  const previousProfileRef = useRef(st.active);
  const stopTorch = useCallback(() => {
    torchRequestRef.current += 1;
    if (!torchStreamRef.current) return;
    torchStreamRef.current.getTracks().forEach((track) => track.stop());
    torchStreamRef.current = null;
    setTorch(false);
  }, []);

  useEffect(() => {
    setSt(load((k) => localStorage.getItem(k)));
    setReady(true);
    if ("serviceWorker" in navigator && window.self === window.top) {
      navigator.serviceWorker
        .register(`${BASE}notify-sw.js`)
        .then((r) => (swRef.current = r))
        .catch(() => {});
    }
  }, []);
  useEffect(() => {
    if (ready) localStorage.setItem(STORE, JSON.stringify(st));
  }, [st, ready]);
  useEffect(() => {
    setRelay(st.relay);
  }, [st.relay]);
  useEffect(() => {
    const displayMode = window.matchMedia("(display-mode: standalone)");
    const updateInstalled = () => {
      const safariNavigator = navigator as Navigator & { standalone?: boolean };
      setPwaInstalled(displayMode.matches || safariNavigator.standalone === true);
    };
    const beforeInstall = (event: Event) => {
      event.preventDefault();
      installPromptRef.current = event as InstallPromptEvent;
      setCanInstallPwa(true);
    };
    const installed = () => {
      installPromptRef.current = null;
      setCanInstallPwa(false);
      setPwaInstalled(true);
      setInstallMessage(
        "Aplikace je nainstalovaná. Spusť ji z ikony na ploše pro skrytí adresního řádku.",
      );
    };

    updateInstalled();
    if (typeof displayMode.addEventListener === "function") {
      displayMode.addEventListener("change", updateInstalled);
    } else {
      displayMode.addListener(updateInstalled);
    }
    window.addEventListener("beforeinstallprompt", beforeInstall);
    window.addEventListener("appinstalled", installed);
    return () => {
      if (typeof displayMode.removeEventListener === "function") {
        displayMode.removeEventListener("change", updateInstalled);
      } else {
        displayMode.removeListener(updateInstalled);
      }
      window.removeEventListener("beforeinstallprompt", beforeInstall);
      window.removeEventListener("appinstalled", installed);
    };
  }, []);
  useEffect(() => {
    const profileChanged = previousProfileRef.current !== st.active;
    previousProfileRef.current = st.active;
    if (!prefs.showFlashlightShortcut || profileChanged) stopTorch();
  }, [prefs.showFlashlightShortcut, st.active, stopTorch]);
  useEffect(() => {
    const revealPanels = () => {
      setHeaderVisible(true);
      setBottomVisible(true);
      if (panelsTimerRef.current !== null) window.clearTimeout(panelsTimerRef.current);
      if (!open && !shortcutPaletteOpen)
        panelsTimerRef.current = window.setTimeout(() => {
          setHeaderVisible(false);
          setBottomVisible(false);
        }, 3500);
    };
    window.addEventListener("pointermove", revealPanels);
    window.addEventListener("pointerdown", revealPanels);
    window.addEventListener("keydown", revealPanels);
    if (!open && !shortcutPaletteOpen)
      panelsTimerRef.current = window.setTimeout(() => {
        setHeaderVisible(false);
        setBottomVisible(false);
      }, 3500);
    return () => {
      window.removeEventListener("pointermove", revealPanels);
      window.removeEventListener("pointerdown", revealPanels);
      window.removeEventListener("keydown", revealPanels);
      if (panelsTimerRef.current !== null) window.clearTimeout(panelsTimerRef.current);
    };
  }, [open, shortcutPaletteOpen]);
  useEffect(
    () => () => {
      torchRequestRef.current += 1;
      torchStreamRef.current?.getTracks().forEach((track) => track.stop());
    },
    [],
  );

  const setPrefs = (p: Partial<Prefs>) =>
    setSt((s) => ({
      ...s,
      profiles: s.profiles.map((x) =>
        x.id === s.active ? { ...x, prefs: { ...x.prefs, ...p } } : x,
      ),
    }));

  const alertFor = useCallback((m: ChatMsg) => {
    const c = prefsRef.current;
    if (c.alert === "off" || (c.alert === "mentions" && !m.mention)) return;
    if (c.vibrate && navigator.vibrate) navigator.vibrate(m.mention ? [120, 60, 120] : 60);
    if (c.sound) beep();
    if (
      document.hidden &&
      typeof Notification !== "undefined" &&
      Notification.permission === "granted"
    ) {
      const body = `${m.user}: ${m.text}`.slice(0, 180);
      const opts = { body, tag: "chat", renotify: true, silent: false } as NotificationOptions;
      if (swRef.current) swRef.current.showNotification(titleRef.current, opts).catch(() => {});
      else
        try {
          new Notification(titleRef.current, opts);
        } catch {
          /* ignore */
        }
    }
  }, []);

  // One connection per chat in the active preset, merged into one feed.
  const chatsKey = profile?.chats.join("|") ?? "";
  useEffect(() => {
    if (!ready) return;
    setMsgs(st.active ? loadHistory(st.active) : []);
    setStatuses({});
    setMsgsProfile(st.active);
    if (!chatsKey) return;
    const kws = prefs.keywords
      .split(",")
      .map((k) => k.trim().toLowerCase())
      .filter(Boolean);
    const rules = parseRules(prefs.ignore);
    const dedupe = makeDedupe();
    const onMsg = (m: ChatMsg) => {
      if (isIgnored(m, rules) || dedupe(m)) return;
      setMsgs((p) => (p.length >= MAX ? [...p.slice(p.length - MAX + 1), m] : [...p, m]));
      if (!stick.current) setUnread((u) => u + 1);
      alertFor(m);
    };
    const stops = chatsKey.split("|").map((key) => {
      const ch = decode(key);
      const onStatus = (s: Status) => setStatuses((x) => ({ ...x, [key]: s }));
      if (ch.p === "kick") return connectKick(ch.name, ch.room, ch.cid, kws, onMsg, onStatus);
      if (ch.p === "youtube") return connectYouTube(ch.name, kws, onMsg, onStatus);
      return connectTwitch(ch.name, kws, onMsg, onStatus);
    });
    return () => stops.forEach((s) => s());
  }, [chatsKey, prefs.keywords, prefs.ignore, ready, alertFor, st.relay, st.active]);
  useEffect(() => {
    if (ready && st.active && msgsProfile === st.active && msgs.length)
      saveHistory(st.active, msgs);
  }, [msgs, ready, st.active, msgsProfile]);

  useEffect(() => {
    const el = listRef.current;
    if (el && stick.current) el.scrollTop = el.scrollHeight;
  }, [msgs]);

  // Background keep-alive / Bluetooth speaker keep-awake.
  useEffect(() => {
    if (ready) setKeepAlive(armed ? prefs.keepAlive : "off", title);
  }, [prefs.keepAlive, armed, ready, title]);
  useEffect(() => {
    const arm = () => {
      setArmed(true);
      kickKeepAlive();
      audioCtx ??= new AudioContext();
      audioCtx.resume().catch(() => {});
    };
    window.addEventListener("pointerdown", arm);
    return () => window.removeEventListener("pointerdown", arm);
  }, []);
  // Network came back -> reload alert overlays (their sockets may be dead).
  useEffect(() => {
    // Also after the phone was away >3 min, and every 30 min, so a silently dead alert socket recovers.
    const re = () => setReloadKey((k) => k + 1);
    let hiddenAt = 0;
    const vis = () => {
      if (document.hidden) hiddenAt = Date.now();
      else if (hiddenAt && Date.now() - hiddenAt > 180000) re();
    };
    const t = setInterval(re, 30 * 60000);
    window.addEventListener("online", re);
    document.addEventListener("visibilitychange", vis);
    return () => {
      clearInterval(t);
      window.removeEventListener("online", re);
      document.removeEventListener("visibilitychange", vis);
    };
  }, []);

  // Screen wake lock, re-acquired when coming back to the app.
  useEffect(() => {
    if (!wake) {
      wakeRef.current?.release().catch(() => {});
      wakeRef.current = null;
      return;
    }
    const get = () => {
      if (document.visibilityState === "visible" && "wakeLock" in navigator)
        navigator.wakeLock
          .request("screen")
          .then((l) => (wakeRef.current = l))
          .catch(() => setWake(false));
    };
    get();
    document.addEventListener("visibilitychange", get);
    return () => document.removeEventListener("visibilitychange", get);
  }, [wake]);

  const toggleAlerts = async () => {
    if (prefs.alert === "off") {
      if (typeof Notification !== "undefined" && Notification.permission === "default")
        await Notification.requestPermission();
      setPrefs({ alert: "mentions" });
    } else setPrefs({ alert: "off" });
  };
  const installPwa = async () => {
    const prompt = installPromptRef.current;
    if (!prompt) return;
    setInstallMessage("");
    try {
      await prompt.prompt();
      const result = await prompt.userChoice;
      installPromptRef.current = null;
      setCanInstallPwa(false);
      if (result.outcome === "accepted") {
        setInstallMessage("Instalace spuštěna. Otevři aplikaci z ikony na ploše.");
      } else {
        setInstallMessage("Instalaci můžeš spustit později z nabídky prohlížeče.");
      }
    } catch (error) {
      setInstallMessage(
        error instanceof Error ? error.message : "Instalaci aplikace se nepodařilo spustit.",
      );
    }
  };
  const toggleTorch = async () => {
    setTorchError("");
    if (torchBusy) return;
    if (torchStreamRef.current) {
      stopTorch();
      return;
    }
    const startingProfile = activeProfileRef.current;
    if (!navigator.mediaDevices?.getUserMedia) {
      setTorchError("Svítilna není v tomto prohlížeči dostupná.");
      return;
    }

    const requestId = ++torchRequestRef.current;
    let stream: MediaStream | null = null;
    setTorchBusy(true);
    const wasCancelled = () =>
      requestId !== torchRequestRef.current ||
      activeProfileRef.current !== startingProfile ||
      !prefsRef.current.showFlashlightShortcut;
    try {
      stream = await navigator.mediaDevices.getUserMedia({
        audio: false,
        video: {
          facingMode: { ideal: "environment" },
          width: { ideal: 640 },
          height: { ideal: 480 },
        },
      });
      if (wasCancelled()) {
        stream.getTracks().forEach((track) => track.stop());
        return;
      }
      const track = stream.getVideoTracks()[0];
      if (!track) throw new Error("Nebyla nalezena kamera.");
      const capabilities = track.getCapabilities() as MediaTrackCapabilities & { torch?: boolean };
      if (!capabilities.torch) throw new Error("Toto zařízení nebo prohlížeč nepodporuje blesk.");
      const constraints = { advanced: [{ torch: true }] } as MediaTrackConstraints & {
        advanced: (MediaTrackConstraintSet & { torch: boolean })[];
      };
      await track.applyConstraints(constraints);
      if (wasCancelled()) {
        stream.getTracks().forEach((track) => track.stop());
        return;
      }
      torchStreamRef.current = stream;
      setTorch(true);
    } catch (error) {
      stream?.getTracks().forEach((track) => track.stop());
      if (!wasCancelled())
        setTorchError(
          `Svítilnu se nepodařilo zapnout: ${error instanceof Error ? error.message : String(error)}`,
        );
    } finally {
      setTorchBusy(false);
    }
  };

  const onScroll = () => {
    const el = listRef.current!;
    stick.current = el.scrollHeight - el.scrollTop - el.clientHeight < 150;
    if (stick.current) setUnread(0);
  };
  const jump = () => {
    const el = listRef.current!;
    el.scrollTop = el.scrollHeight;
    stick.current = true;
    setUnread(0);
  };

  const rate = msgs.filter((m) => Date.now() - m.ts < 60000).length;
  const chats = profile?.chats ?? [];
  const multi = new Set(chats.map((c) => decode(c).p)).size > 1;
  const dotFor = (s: Status | undefined) =>
    s === "live"
      ? "bg-primary"
      : !s || s === "idle"
        ? "bg-muted-foreground"
        : "bg-accent animate-pulse";
  // Static GitHub Pages build has no server of its own: Kick/YouTube need a relay address.
  const noRelay =
    !!import.meta.env["VITE_STATIC"] && !relayBase() && chats.some((c) => decode(c).p !== "twitch");
  const needsTap = !armed && !!profile && (prefs.overlays.length > 0 || prefs.keepAlive !== "off");
  const hasBottomPanel =
    activeView === "chat" &&
    ((profile !== null && chats.length > 0) || (prefs.showShortcuts && prefs.shortcuts.length > 0));

  return (
    <div className="flex h-dvh flex-col bg-background">
      {!headerVisible && (
        <button
          className="fixed left-1/2 top-0 z-40 flex -translate-x-1/2 items-center gap-1 rounded-b-xl border border-t-0 border-border bg-card px-4 py-1 text-xs text-muted-foreground shadow"
          onClick={() => setHeaderVisible(true)}
          aria-label="Zobrazit horní panel"
        >
          <ChevronDown className="size-4" /> Panel
        </button>
      )}
      <header
        className="chat-topbar flex flex-wrap items-center gap-2 border-b border-border px-3 pb-2 pt-[max(0.5rem,env(safe-area-inset-top))]"
        data-visible={headerVisible}
      >
        <button
          onClick={() => setOpen(true)}
          className="flex min-w-0 flex-1 items-center gap-2 text-left"
        >
          <span className="flex shrink-0 gap-1">
            {chats.length ? (
              chats.map((c) => (
                <span
                  key={c}
                  className={`size-3 rounded-full ${dotFor(statuses[c])}`}
                  title={`${PLATFORM_LABEL[decode(c).p]} ${decode(c).name}`}
                />
              ))
            ) : (
              <span className="size-3 rounded-full bg-muted-foreground" />
            )}
          </span>
          <span className="truncate text-lg font-bold">
            {profile ? profile.name : "Nastav kanál"}
          </span>
          {chats.length > 0 && (
            <span className="tabular shrink-0 text-xs text-muted-foreground">{rate}/min</span>
          )}
        </button>
        <button
          className="btn-icon"
          data-on={prefs.alert !== "off"}
          onClick={toggleAlerts}
          aria-label="Upozornění"
        >
          {prefs.alert === "off" ? <BellOff /> : <Bell />}
        </button>
        <button
          className="btn-icon"
          data-on={wake}
          onClick={() => setWake((w) => !w)}
          aria-label="Nezhasínat displej"
        >
          <Sun />
        </button>
        <button
          className="btn-icon"
          data-on={shortcutPaletteOpen}
          onClick={() => setShortcutPaletteOpen((value) => !value)}
          aria-label="Zkratky"
          aria-expanded={shortcutPaletteOpen}
        >
          <Link2 />
        </button>
        {prefs.showFlashlightShortcut && (
          <button
            className="btn-icon"
            data-on={torch}
            disabled={torchBusy}
            onClick={() => void toggleTorch()}
            aria-label={
              torchBusy ? "Zapínání svítilny" : torch ? "Vypnout svítilnu" : "Zapnout svítilnu"
            }
            title="Svítilna"
          >
            {torch ? <FlashlightOff /> : <Flashlight />}
          </button>
        )}
        <button className="btn-icon" onClick={() => setOpen(true)} aria-label="Nastavení">
          <Settings />
        </button>
        {shortcutPaletteOpen && (
          <nav className="shortcut-palette" aria-label="Rychlé zkratky">
            {prefs.shortcuts.length ? (
              prefs.shortcuts.map((shortcut, index) => (
                <a
                  key={`${shortcut.url}-${index}`}
                  href={shortcut.url}
                  className="btn-soft min-w-0 flex-1 truncate px-3"
                  target={shortcut.url.startsWith("http") ? "_blank" : undefined}
                  rel="noreferrer"
                >
                  {shortcut.label || shortcut.url}
                </a>
              ))
            ) : (
              <span className="hint">Zatím nejsou přidané žádné zkratky.</span>
            )}
          </nav>
        )}
      </header>

      <nav className="view-switch" aria-label="Přepnout zobrazení">
        <button
          className="view-switch-button"
          data-on={activeView === "chat"}
          aria-pressed={activeView === "chat"}
          onClick={() => setActiveView("chat")}
        >
          Chat
        </button>
        <button
          className="view-switch-button"
          data-on={activeView === "control"}
          aria-pressed={activeView === "control"}
          onClick={() => setActiveView("control")}
        >
          Control panel
        </button>
      </nav>

      {noRelay && (
        <button className="tap-banner" onClick={() => setOpen(true)}>
          Kick/YouTube chat potřebuje adresu serveru – nastav ji v Nastavení
        </button>
      )}
      {needsTap && (
        <button className="tap-banner" onClick={() => setArmed(true)}>
          <Volume2 className="size-5" /> Klepni pro spuštění zvuku alertů
        </button>
      )}
      {torchError && (
        <p role="alert" className="tap-banner">
          {torchError}
        </p>
      )}
      {hasBottomPanel && !bottomVisible && (
        <button
          className="fixed bottom-[max(0.25rem,env(safe-area-inset-bottom))] left-1/2 z-40 flex -translate-x-1/2 items-center gap-1 rounded-t-xl border border-b-0 border-border bg-card px-4 py-1 text-xs text-muted-foreground shadow"
          onClick={() => setBottomVisible(true)}
          aria-label="Zobrazit spodní panel"
        >
          <ChevronUp className="size-4" /> Ovládání
        </button>
      )}

      {prefs.overlays.length > 0 && (
        <div
          className={
            activeView === "chat" && prefs.showOverlays ? "overlay-strip" : "overlay-hidden"
          }
          aria-hidden={activeView !== "chat" || !prefs.showOverlays}
        >
          {armed &&
            prefs.overlays.map((o, i) => (
              <iframe
                key={`${o.url}-${reloadKey}`}
                src={o.url}
                title={o.label || `Alert ${i + 1}`}
                allow="autoplay; encrypted-media"
                loading="eager"
                className="overlay-frame"
              />
            ))}
        </div>
      )}

      {activeView === "chat" ? (
        <>
          <main className="relative min-h-0 flex-1">
            <div
              ref={listRef}
              onScroll={onScroll}
              className={`h-full overflow-y-auto [overflow-anchor:none] px-3 py-2 ${prefs.big ? "text-xl leading-snug" : "text-base"}`}
            >
              {!profile && (
                <div className="flex h-full flex-col items-center justify-center gap-4 text-center text-muted-foreground">
                  <Radio className="size-10" />
                  <p>Vlož odkaz na Kick, Twitch nebo YouTube kanál</p>
                  <button className="btn-main" onClick={() => setOpen(true)}>
                    Nastavit chat
                  </button>
                </div>
              )}
              {profile && chats.length === 0 && (
                <p className="pt-8 text-center text-muted-foreground">
                  V předvolbě není žádný chat.
                </p>
              )}
              {chats.length > 0 && msgs.length === 0 && (
                <p className="pt-8 text-center text-muted-foreground">
                  {Object.values(statuses).some((s) => s === "live")
                    ? "Čekám na zprávy…"
                    : "Připojuji…"}
                </p>
              )}
              {msgs.map((m) => (
                <p
                  key={m.id}
                  className={`break-words rounded-md px-2 py-1 ${m.mention ? "msg-mention" : ""} ${isCommand(m.text) ? "msg-cmd" : ""}`}
                >
                  {multi && (
                    <span className="plat-tag" data-p={m.p}>
                      {TAG[m.p]}
                    </span>
                  )}
                  <span className="font-bold" style={m.color ? { color: m.color } : undefined}>
                    {m.user}
                  </span>
                  <span className="text-muted-foreground">: </span>
                  {m.text}
                </p>
              ))}
            </div>
            {unread > 0 && (
              <button
                onClick={jump}
                className="absolute bottom-3 left-1/2 -translate-x-1/2 rounded-full bg-primary px-5 py-3 font-bold text-primary-foreground shadow-lg"
              >
                ↓ {unread} nových
              </button>
            )}
          </main>

          {hasBottomPanel && (
            <div className="chat-bottom-panel" data-visible={bottomVisible}>
              {profile && chats.length > 0 && (
                <Composer chats={chats} prefs={prefs} onOpenSettings={() => setOpen(true)} />
              )}

              {prefs.showShortcuts && prefs.shortcuts.length > 0 && (
                <nav className="flex gap-2 border-t border-border p-2 pb-[max(0.5rem,env(safe-area-inset-bottom))]">
                  {prefs.shortcuts.map((s, i) => (
                    <a
                      key={i}
                      href={s.url}
                      className="btn-dock"
                      target={s.url.startsWith("http") ? "_blank" : undefined}
                      rel="noreferrer"
                    >
                      {/obs/i.test(s.label) ? (
                        <Clapperboard className="size-5" />
                      ) : /twitch|kick|youtube/i.test(s.label) ? (
                        <Tv className="size-5" />
                      ) : (
                        <Link2 className="size-5" />
                      )}
                      <span className="truncate px-1">{s.label}</span>
                    </a>
                  ))}
                </nav>
              )}
            </div>
          )}
        </>
      ) : (
        <ControlPanel
          chats={chats}
          prefs={prefs}
          setPrefs={setPrefs}
          openSettings={() => setOpen(true)}
        />
      )}

      {open && (
        <SettingsPanel
          st={st}
          setSt={setSt}
          profile={profile}
          prefs={prefs}
          setPrefs={setPrefs}
          reload={() => setReloadKey((k) => k + 1)}
          close={() => setOpen(false)}
          canInstallPwa={canInstallPwa}
          pwaInstalled={pwaInstalled}
          installMessage={installMessage}
          installPwa={() => void installPwa()}
        />
      )}
    </div>
  );
}

function LinkList({
  items,
  onChange,
  max,
  labelPh,
  urlPh,
  addLabel,
}: {
  items: Link[];
  onChange: (l: Link[]) => void;
  max: number;
  labelPh: string;
  urlPh: string;
  addLabel: string;
}) {
  return (
    <>
      {items.map((s, i) => (
        <div key={i} className="space-y-2 rounded-xl border border-border p-3">
          <div className="flex gap-2">
            <input
              className="field"
              value={s.label}
              placeholder={labelPh}
              onChange={(e) =>
                onChange(items.map((x, j) => (j === i ? { ...x, label: e.target.value } : x)))
              }
            />
            <button
              className="btn-icon size-14 shrink-0"
              aria-label="Odebrat"
              onClick={() => onChange(items.filter((_, j) => j !== i))}
            >
              <Trash2 />
            </button>
          </div>
          <input
            className="field text-sm"
            value={s.url}
            placeholder={urlPh}
            autoCapitalize="off"
            autoCorrect="off"
            onChange={(e) =>
              onChange(items.map((x, j) => (j === i ? { ...x, url: e.target.value } : x)))
            }
          />
        </div>
      ))}
      {items.length < max && (
        <button className="btn-add" onClick={() => onChange([...items, { label: "", url: "" }])}>
          <Plus /> {addLabel}
        </button>
      )}
    </>
  );
}

function QuickCommandList({
  items,
  onChange,
}: {
  items: QuickCommand[];
  onChange: (commands: QuickCommand[]) => void;
}) {
  return (
    <>
      {items.map((item, index) => (
        <div key={index} className="space-y-2 rounded-xl border border-border p-3">
          <div className="flex gap-2">
            <input
              className="field"
              value={item.label}
              placeholder="Název tlačítka"
              maxLength={80}
              onChange={(event) =>
                onChange(
                  items.map((command, i) =>
                    i === index ? { ...command, label: event.currentTarget.value } : command,
                  ),
                )
              }
            />
            <button
              className="btn-icon size-14 shrink-0"
              aria-label="Odebrat vlastní příkaz"
              onClick={() => onChange(items.filter((_, i) => i !== index))}
            >
              <Trash2 />
            </button>
          </div>
          <input
            className="field text-sm"
            value={item.command}
            placeholder="Příkaz nebo zpráva"
            maxLength={500}
            autoCapitalize="off"
            autoCorrect="off"
            onChange={(event) =>
              onChange(
                items.map((command, i) =>
                  i === index
                    ? {
                        ...command,
                        command: event.currentTarget.value.replace(/[\r\n]+/g, " "),
                      }
                    : command,
                ),
              )
            }
          />
        </div>
      ))}
      {items.length < 8 && (
        <button
          className="btn-add"
          onClick={() => onChange([...items, { label: "", command: "" }])}
        >
          <Plus /> Přidat vlastní příkaz
        </button>
      )}
    </>
  );
}

function StreamPreview() {
  const query = new URLSearchParams({ autoplay: "true", muted: "true" });
  if (typeof window !== "undefined" && window.location.hostname)
    query.set("parent", window.location.hostname);
  return (
    <div className="stream-preview">
      <iframe
        src={`https://player.kick.com/waapno?${query.toString()}`}
        title="Malý náhled streamu waapno na Kicku"
        allow="autoplay; encrypted-media; picture-in-picture"
        loading="lazy"
      />
    </div>
  );
}

function ControlPanel({
  chats,
  prefs,
  setPrefs,
  openSettings,
}: {
  chats: string[];
  prefs: Prefs;
  setPrefs: (p: Partial<Prefs>) => void;
  openSettings: () => void;
}) {
  const commandTarget = getCommandTarget(chats, prefs);
  return (
    <main className="control-panel">
      <div className="control-panel-heading">
        <div className="min-w-0">
          <h1 className="text-xl font-bold">Control panel</h1>
          <p className="hint">
            {commandTarget
              ? `NOALBS příkazy → Kick · ${decode(commandTarget).name}`
              : "Přidej Kick chat pro NOALBS příkazy"}
          </p>
        </div>
        <button
          className="btn-soft shrink-0 px-3"
          aria-pressed={prefs.showStreamPreview}
          onClick={() => setPrefs({ showStreamPreview: !prefs.showStreamPreview })}
        >
          {prefs.showStreamPreview ? <EyeOff /> : <Eye />}
          Náhled {prefs.showStreamPreview ? "zapnutý" : "vypnutý"}
        </button>
      </div>

      <div className="control-panel-grid">
        <section className="control-card min-w-0">
          <h2 className="section-title">Příkazy pro stream</h2>
          {chats.length > 0 ? (
            <Composer chats={chats} prefs={prefs} onOpenSettings={openSettings} commandsOnly />
          ) : (
            <div className="space-y-3 py-4">
              <p className="hint">Nejdřív přidej chat do aktivní předvolby.</p>
              <button className="btn-main w-full" onClick={openSettings}>
                Nastavit chaty
              </button>
            </div>
          )}
        </section>

        <div className="control-panel-side">
          {prefs.showStreamPreview && (
            <section className="control-card">
              <h2 className="section-title">Náhled streamu · waapno</h2>
              <StreamPreview />
            </section>
          )}
          <section className="control-card activity-card">
            <div className="flex items-center justify-between gap-2">
              <div className="min-w-0">
                <h2 className="section-title">Follows a aktivita</h2>
                <p className="hint">StreamElements Activity Feed</p>
              </div>
              <a
                className="btn-soft shrink-0 px-3"
                href="https://streamelements.com/dashboard/activity"
                target="_blank"
                rel="noreferrer"
              >
                <ExternalLink /> Otevřít zvlášť
              </a>
            </div>
            <iframe
              className="activity-frame"
              src="https://streamelements.com/dashboard/activity"
              title="StreamElements — aktivita a follows"
              loading="lazy"
              referrerPolicy="strict-origin-when-cross-origin"
            />
            <p className="hint">
              Pokud StreamElements z bezpečnostních důvodů nepovolí vložené zobrazení nebo se
              nepřihlásí, otevři dashboard zvlášť.
            </p>
          </section>
        </div>
      </div>
    </main>
  );
}

function SettingsPanel({
  st,
  setSt,
  profile,
  prefs,
  setPrefs,
  reload,
  close,
  canInstallPwa,
  pwaInstalled,
  installMessage,
  installPwa,
}: {
  st: State;
  setSt: React.Dispatch<React.SetStateAction<State>>;
  profile: Profile | null;
  prefs: Prefs;
  setPrefs: (p: Partial<Prefs>) => void;
  reload: () => void;
  close: () => void;
  canInstallPwa: boolean;
  pwaInstalled: boolean;
  installMessage: string;
  installPwa: () => void;
}) {
  const [link, setLink] = useState("");
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  const [transferMsg, setTransferMsg] = useState("");
  const [includeAuth, setIncludeAuth] = useState(false);
  const [transferPassphrase, setTransferPassphrase] = useState("");
  const [fullscreen, setFullscreen] = useState(false);
  const [canFullscreen, setCanFullscreen] = useState(false);
  const [fullscreenError, setFullscreenError] = useState("");
  const settingsFileRef = useRef<HTMLInputElement>(null);
  const src = detect(link);

  useEffect(() => {
    const updateFullscreen = () => setFullscreen(Boolean(document.fullscreenElement));
    setCanFullscreen(
      Boolean(
        document.fullscreenEnabled &&
        typeof document.documentElement.requestFullscreen === "function",
      ),
    );
    updateFullscreen();
    document.addEventListener("fullscreenchange", updateFullscreen);
    return () => document.removeEventListener("fullscreenchange", updateFullscreen);
  }, []);

  const toggleFullscreen = async () => {
    setFullscreenError("");
    try {
      if (document.fullscreenElement) {
        await document.exitFullscreen();
      } else {
        const requestFullscreen = document.documentElement.requestFullscreen;
        if (!requestFullscreen) {
          setCanFullscreen(false);
          setFullscreenError("Tento prohlížeč fullscreen režim nepodporuje.");
          return;
        }
        await requestFullscreen.call(document.documentElement, { navigationUI: "hide" });
      }
    } catch (error) {
      setFullscreenError(
        error instanceof Error
          ? `Fullscreen se nepodařilo přepnout: ${error.message}`
          : "Fullscreen se nepodařilo přepnout. Zkus aplikaci nainstalovat na plochu.",
      );
    }
  };

  const addChat = async () => {
    if (!src) return;
    setErr("");
    setBusy(true);
    try {
      let key = src.p === "twitch" ? `twitch:${src.id}` : `youtube:${src.id}`;
      if (src.p === "kick") {
        const r = await resolveKick(src.id);
        if (!r) {
          setErr("Kanál na Kicku nenalezen.");
          setBusy(false);
          return;
        }
        key = `kick:${src.id}:${r.chatroomId}:${r.channelId}`;
      }
      setSt((s) => {
        const cur = s.profiles.find((p) => p.id === s.active);
        if (cur) {
          if (cur.chats.includes(key)) return s;
          return {
            ...s,
            profiles: s.profiles.map((p) => (p === cur ? { ...p, chats: [...p.chats, key] } : p)),
          };
        }
        const p = newProfile(src.id.replace(/^@/, ""), [key]);
        return { ...s, active: p.id, profiles: [p, ...s.profiles] };
      });
      setLink("");
    } catch {
      setErr("Nepodařilo se načíst kanál, zkus znovu.");
    }
    setBusy(false);
  };
  const newPreset = () =>
    setSt((s) => {
      const p = newProfile(
        `Předvolba ${s.profiles.length + 1}`,
        [],
        profile?.prefs ?? DEFAULT_PREFS,
      );
      return { ...s, active: p.id, profiles: [...s.profiles, p] };
    });
  const patchProfile = (p: Partial<Profile>) =>
    setSt((s) => ({
      ...s,
      profiles: s.profiles.map((x) => (x.id === s.active ? { ...x, ...p } : x)),
    }));
  const removeProfile = (id: string) =>
    setSt((s) => {
      const profiles = s.profiles.filter((p) => p.id !== id);
      return { ...s, profiles, active: s.active === id ? (profiles[0]?.id ?? null) : s.active };
    });
  const exportSettings = async () => {
    try {
      const contents = await createSettingsExport(
        st,
        includeAuth ? loadAccounts() : undefined,
        includeAuth ? transferPassphrase : undefined,
      );
      const file = new File([contents], "chat-console-settings.json", {
        type: "application/json",
      });
      if (navigator.share && navigator.canShare?.({ files: [file] })) {
        try {
          await navigator.share({ files: [file], title: "Nastavení Chat Console" });
          setTransferMsg("Soubor s nastavením je připraven ke sdílení.");
          return;
        } catch (error) {
          if (error instanceof Error && error.name === "AbortError") return;
        }
      }

      const url = URL.createObjectURL(file);
      const anchor = document.createElement("a");
      anchor.href = url;
      anchor.download = file.name;
      anchor.click();
      window.setTimeout(() => URL.revokeObjectURL(url), 1000);
      setTransferMsg("Soubor stažen. Můžeš ho bezpečně poslat a importovat v telefonu.");
    } catch (error) {
      setTransferMsg(
        error instanceof Error ? error.message : "Export nastavení se nepodařilo vytvořit.",
      );
    }
  };
  const importSettings = async (file?: File) => {
    if (!file) return;
    try {
      const imported = await parseSettingsExport(
        await file.text(),
        includeAuth,
        transferPassphrase,
      );
      const authChange = imported.accounts
        ? "Zašifrovaná autorizace v souboru nahradí místní autorizaci."
        : imported.hasAuth
          ? "Autorizace v souboru je zašifrovaná, ale volba importu autorizace je vypnutá; místní autorizace zůstane zachována."
          : "Místní autorizace zůstane zachována.";
      if (
        !window.confirm(
          `Import nahradí profily a adresu relaye na tomto zařízení. ${authChange} Pokračovat?`,
        )
      )
        return;
      localStorage.setItem(STORE, JSON.stringify(imported.state));
      if (imported.accounts) saveAccounts(imported.accounts);
      setSt(imported.state);
      setTransferPassphrase("");
      setTransferMsg(
        imported.accounts
          ? "Nastavení i autorizace importovány. Aplikace se obnoví."
          : imported.hasAuth
            ? "Nastavení importováno; autorizace zůstala nedotčená."
            : "Nastavení importováno; místní autorizace zůstala zachována.",
      );
      if (imported.accounts) window.setTimeout(() => window.location.reload(), 300);
    } catch (error) {
      setTransferMsg(
        error instanceof Error ? error.message : "Soubor nastavení se nepodařilo načíst.",
      );
    }
  };

  const Toggle = ({ k, label }: { k: "vibrate" | "sound" | "big"; label: string }) => (
    <button onClick={() => setPrefs({ [k]: !prefs[k] })} className="toggle-row">
      {label}
      <span className="toggle-track" data-on={prefs[k]}>
        <span className="toggle-knob" />
      </span>
    </button>
  );
  const keep: [KeepAlive, string][] = [
    ["off", "Vypnuto"],
    ["tab", "Běh na pozadí"],
    ["bt", "+ BT reprák"],
  ];

  return (
    <div className="fixed inset-0 z-50 overflow-y-auto bg-background">
      <div className="sticky top-0 z-10 flex items-center justify-between border-b border-border bg-background px-4 pb-2 pt-[max(0.5rem,env(safe-area-inset-top))]">
        <h2 className="text-lg font-bold">Nastavení</h2>
        <button className="btn-icon" onClick={close} aria-label="Zavřít">
          <X />
        </button>
      </div>
      <div className="space-y-8 p-4 pb-16">
        <section className="space-y-3">
          <h3 className="section-title">Celá obrazovka na telefonu</h3>
          {canFullscreen && (
            <button
              aria-pressed={fullscreen}
              className="btn-soft w-full"
              onClick={() => void toggleFullscreen()}
            >
              {fullscreen ? <Minimize2 /> : <Expand />}
              {fullscreen ? "Ukončit celou obrazovku" : "Zapnout celou obrazovku"}
            </button>
          )}
          {fullscreenError && (
            <p className="text-sm text-destructive" role="alert">
              {fullscreenError}
            </p>
          )}
          {pwaInstalled ? (
            <p className="hint" role="status">
              Aplikace běží nainstalovaná bez adresního řádku.
            </p>
          ) : (
            <>
              {canInstallPwa && (
                <button className="btn-soft w-full" onClick={installPwa}>
                  <Download /> Instalovat aplikaci
                </button>
              )}
              <p className="hint">
                Na Androidu můžeš zapnout fullscreen přímo nebo aplikaci nainstalovat. iPhone/iPad v
                běžném panelu Safari fullscreen nepovoluje; pro skrytí adresního řádku otevři
                stránku v Safari, klepni na Sdílet a zvol Přidat na plochu. Pak aplikaci spusť z
                ikony.
              </p>
            </>
          )}
          {installMessage && (
            <p className="hint" role="status">
              {installMessage}
            </p>
          )}
        </section>

        <section className="space-y-3">
          <h3 className="section-title">Předvolby kanálů</h3>
          {st.profiles.length > 0 && (
            <ul className="space-y-2">
              {st.profiles.map((p) => (
                <li key={p.id} className="flex gap-2">
                  <button
                    onClick={() => setSt((s) => ({ ...s, active: p.id }))}
                    className="preset-btn"
                    data-on={p.id === st.active}
                  >
                    <span className="block truncate">{p.name || "Bez názvu"}</span>
                    <span className="block truncate text-xs font-normal opacity-75">
                      {p.chats
                        .map((c) => `${PLATFORM_LABEL[decode(c).p]} · ${decode(c).name}`)
                        .join(", ") || "žádný chat"}
                    </span>
                  </button>
                  <button
                    className="btn-icon size-14 shrink-0"
                    aria-label="Smazat předvolbu"
                    onClick={() => removeProfile(p.id)}
                  >
                    <Trash2 />
                  </button>
                </li>
              ))}
            </ul>
          )}
          <button className="btn-add" onClick={newPreset}>
            <Plus /> Nová předvolba
          </button>
          <p className="hint">
            Upozornění, klíčová slova, alerty, zkratky i běh na pozadí se ukládají zvlášť pro každou
            předvolbu.
          </p>
        </section>

        <section className="space-y-3">
          <h3 className="section-title">{profile ? "Chaty v předvolbě" : "Zdroj chatu"}</h3>
          {profile && (
            <input
              className="field"
              value={profile.name}
              placeholder="Název předvolby"
              onChange={(e) => patchProfile({ name: e.target.value })}
            />
          )}
          {profile?.chats.map((c) => (
            <div key={c} className="flex items-center gap-2">
              <span className="chat-chip">
                <span className="plat-tag" data-p={decode(c).p}>
                  {TAG[decode(c).p]}
                </span>
                {PLATFORM_LABEL[decode(c).p]} · {decode(c).name}
              </span>
              <button
                className="btn-icon size-14 shrink-0"
                aria-label="Odebrat chat"
                onClick={() => patchProfile({ chats: profile.chats.filter((x) => x !== c) })}
              >
                <Trash2 />
              </button>
            </div>
          ))}
          <input
            className="field"
            placeholder="kick.com/…, twitch.tv/…, youtube.com/@…"
            value={link}
            onChange={(e) => setLink(e.target.value)}
            autoCapitalize="off"
            autoCorrect="off"
          />
          <button className="btn-main w-full" disabled={busy || !src} onClick={addChat}>
            {busy
              ? "Hledám…"
              : src
                ? `${profile ? "Přidat" : "Číst"} ${PLATFORM_LABEL[src.p]} · ${src.id}`
                : "Vlož odkaz nebo název"}
          </button>
          {err && <p className="text-sm text-destructive">{err}</p>}
          <p className="hint">
            Do jedné předvolby můžeš dát víc chatů najednou (např. Kick + YouTube při multistreamu).
            Holý název = Kick, YouTube jako @kanal.
          </p>
        </section>

        {profile && (
          <>
            <section className="space-y-3">
              <h3 className="section-title">Upozornění</h3>
              <div className="flex gap-1 rounded-xl bg-muted p-1">
                {(["off", "mentions", "all"] as const).map((a) => (
                  <button
                    key={a}
                    className="seg"
                    data-on={prefs.alert === a}
                    onClick={async () => {
                      if (
                        a !== "off" &&
                        typeof Notification !== "undefined" &&
                        Notification.permission === "default"
                      )
                        await Notification.requestPermission();
                      setPrefs({ alert: a });
                    }}
                  >
                    {a === "off" ? "Vypnuto" : a === "mentions" ? "Zmínky" : "Vše"}
                  </button>
                ))}
              </div>
              <input
                className="field"
                placeholder="Klíčová slova: sub, donate, pozor"
                value={prefs.keywords}
                onChange={(e) => setPrefs({ keywords: e.target.value })}
              />
              <Toggle k="vibrate" label="Vibrace" />
              <Toggle k="sound" label="Pípnutí" />
              <Toggle k="big" label="Velké písmo" />
            </section>

            <section className="space-y-3">
              <h3 className="section-title">Alerty (browser sources)</h3>
              <p className="hint">
                Vlož odkazy na browser sources s alerty (StreamElements, Streamlabs, Kick…). Appka
                je drží načtené a přehrává jejich zvuk do telefonu / BT repráku.
              </p>
              <LinkList
                items={prefs.overlays}
                onChange={(overlays) => setPrefs({ overlays })}
                max={6}
                labelPh="Název (např. Alerty)"
                urlPh="https://…"
                addLabel="Přidat browser source"
              />
              {prefs.overlays.length > 0 && (
                <div className="flex gap-2">
                  <button
                    className="btn-soft flex-1"
                    onClick={() => setPrefs({ showOverlays: !prefs.showOverlays })}
                  >
                    {prefs.showOverlays ? <EyeOff /> : <Eye />}{" "}
                    {prefs.showOverlays ? "Skrýt náhled" : "Ukázat náhled"}
                  </button>
                  <button className="btn-soft flex-1" onClick={reload}>
                    <RotateCw /> Obnovit
                  </button>
                </div>
              )}
            </section>

            <section className="space-y-3">
              <h3 className="section-title">Nonstop provoz</h3>
              <div className="flex gap-1 rounded-xl bg-muted p-1">
                {keep.map(([k, l]) => (
                  <button
                    key={k}
                    className="seg"
                    data-on={prefs.keepAlive === k}
                    onClick={() => setPrefs({ keepAlive: k })}
                  >
                    {l}
                  </button>
                ))}
              </div>
              <p className="hint">
                „Běh na pozadí“ pouští úplné ticho, aby telefon appku neuspal ani po odchodu z ní.
                „+ BT reprák“ posílá velmi hluboký neslyšitelný tón (bez šumu), aby Bluetooth
                reproduktor neusnul. Na Androidu ještě přidej appku na plochu a v nastavení baterie
                jí povol „Bez omezení“.
              </p>
            </section>

            <section className="space-y-3">
              <h3 className="section-title">Filtr uživatelů / botů</h3>
              <textarea
                className="field h-24 py-3"
                placeholder={"twitch:streamelements\nnightbot\nkick:botrix"}
                value={prefs.ignore}
                onChange={(e) => setPrefs({ ignore: e.target.value })}
                autoCapitalize="off"
                autoCorrect="off"
              />
              <p className="hint">
                Jeden na řádek. „jméno“ skryje uživatele všude, „twitch:jméno“ jen na Twitchi. Bot
                propojený na víc platformách (např. StreamElements na Kicku i Twitchi) nech na jedné
                – a stejné zprávy od stejného jména z víc chatů se navíc slučují automaticky.
              </p>
              <input
                className="field"
                placeholder="Scény pro !ss: LIVE, LOW, BRB"
                value={prefs.scenes}
                onChange={(e) => setPrefs({ scenes: e.target.value })}
              />
              {st.active && (
                <button
                  className="btn-soft w-full"
                  onClick={() => {
                    clearHistory(st.active!);
                    location.reload();
                  }}
                >
                  <Trash2 /> Smazat uloženou historii chatu
                </button>
              )}
            </section>

            <ObsSource profile={profile} prefs={prefs} setPrefs={setPrefs} relay={st.relay} />

            <WriteAccounts />

            <section className="space-y-3">
              <h3 className="section-title">Umístění zkratek</h3>
              <button
                onClick={() => setPrefs({ showShortcuts: !prefs.showShortcuts })}
                className="toggle-row"
                aria-pressed={prefs.showShortcuts}
              >
                Zobrazovat stálou lištu dole
                <span className="toggle-track" data-on={prefs.showShortcuts}>
                  <span className="toggle-knob" />
                </span>
              </button>
              <p className="hint">
                Horní paletu otevřeš tlačítkem se symbolem odkazu. Funguje nezávisle na této spodní
                liště; horní panel se po nečinnosti skryje a znovu se ukáže při interakci.
              </p>
            </section>

            <section className="space-y-3">
              <h3 className="section-title">Cíl psaní a vlastních příkazů</h3>
              <select
                className="field"
                value={prefs.sendTarget}
                onChange={(event) => setPrefs({ sendTarget: event.currentTarget.value })}
              >
                <option value="">Automaticky: Kick přednostně</option>
                {profile.chats
                  .filter((chat) => decode(chat).p !== "youtube")
                  .map((chat) => (
                    <option key={chat} value={chat}>
                      {PLATFORM_LABEL[decode(chat).p]} · {decode(chat).name}
                    </option>
                  ))}
              </select>
              <p className="hint">
                Výběr se týká běžných zpráv a vlastních příkazů. Pro odesílání musí být propojený
                účet dané platformy.
              </p>
              <h3 className="section-title">Cíl NOALBS příkazů</h3>
              <select
                className="field"
                aria-label="Cíl NOALBS příkazů"
                value={prefs.commandTarget}
                onChange={(event) => setPrefs({ commandTarget: event.currentTarget.value })}
              >
                <option value="">Automaticky: první Kick chat</option>
                {profile.chats
                  .filter((chat) => decode(chat).p === "kick")
                  .map((chat) => (
                    <option key={chat} value={chat}>
                      Kick · {decode(chat).name}
                    </option>
                  ))}
              </select>
              <p className="hint">
                NOALBS příkazy se posílají jen do Kick chatu. Vybraný kanál má přednost; při
                automatické volbě se použije první Kick chat v předvolbě.
              </p>
              <h3 className="section-title">Vlastní rychlé příkazy</h3>
              <QuickCommandList
                items={prefs.quickCommands}
                onChange={(quickCommands) => setPrefs({ quickCommands })}
              />
              <p className="hint">
                Příkazy se zobrazí v nabídce tlačítka se symbolem terminálu. Cíl určují výše
                nastavené účty/kanály.
              </p>
            </section>

            <section className="space-y-3">
              <h3 className="section-title">Rychlé ovládání</h3>
              <button
                onClick={() => setPrefs({ showFlashlightShortcut: !prefs.showFlashlightShortcut })}
                className="toggle-row"
              >
                Svítilna v horním panelu
                <span className="toggle-track" data-on={prefs.showFlashlightShortcut}>
                  <span className="toggle-knob" />
                </span>
              </button>
              <p className="hint">
                Volitelná zkratka pro svítilnu telefonu. Při použití si prohlížeč vyžádá přístup ke
                kameře; video se nikam neposílá.
              </p>
            </section>

            <section className="space-y-3">
              <h3 className="section-title">Správa zkratek</h3>
              <LinkList
                items={prefs.shortcuts}
                onChange={(shortcuts) => setPrefs({ shortcuts })}
                max={4}
                labelPh="Název"
                urlPh="Odkaz"
                addLabel="Přidat zkratku"
              />
            </section>

            <section className="space-y-3">
              <h3 className="section-title">Náhled streamu</h3>
              <button
                onClick={() => setPrefs({ showStreamPreview: !prefs.showStreamPreview })}
                className="toggle-row"
                aria-pressed={prefs.showStreamPreview}
              >
                Malý náhled Kick · waapno
                <span className="toggle-track" data-on={prefs.showStreamPreview}>
                  <span className="toggle-knob" />
                </span>
              </button>
              {prefs.showStreamPreview && <StreamPreview />}
              <p className="hint">
                Přehrávač se načte jen po zapnutí. Je ztlumený a malý; kvalitu videa určuje embed
                přehrávač Kick.
              </p>
            </section>
          </>
        )}

        <section className="space-y-3">
          <h3 className="section-title">Server pro Kick a YouTube</h3>
          <RelayField value={st.relay} onSave={(relay) => setSt((s) => ({ ...s, relay }))} />
          <p className="hint">
            Nech prázdné, pokud nevíš. Twitch jde napřímo, Kick a YouTube čte appka přes svůj
            server.
          </p>
        </section>

        <section className="space-y-3">
          <h3 className="section-title">Přenos nastavení na jiné zařízení</h3>
          <p className="hint">
            Sdílej nebo stáhni soubor a importuj ho v telefonu. Import nahradí místní profily a
            adresu relaye. Autorizaci lze volitelně zahrnout šifrovanou heslem. Heslo se do souboru
            neukládá, předej ho jiným kanálem. Soubor obsahuje i vlastní URL alertů a zkratek, proto
            ho posílej jen soukromě.
          </p>
          <label className="toggle-row">
            <span>Zahrnout/importovat autorizaci účtů</span>
            <input
              type="checkbox"
              checked={includeAuth}
              onChange={(event) => setIncludeAuth(event.currentTarget.checked)}
            />
          </label>
          {includeAuth && (
            <label className="block space-y-2">
              <span className="hint">Heslo k šifrování autorizace (alespoň 12 znaků)</span>
              <input
                className="field"
                type="password"
                autoComplete="new-password"
                value={transferPassphrase}
                onChange={(event) => setTransferPassphrase(event.currentTarget.value)}
                placeholder="Zadej silné heslo"
              />
            </label>
          )}
          <div className="flex gap-2">
            <button className="btn-soft flex-1" onClick={() => void exportSettings()}>
              <Share2 /> Sdílet nastavení
            </button>
            <button className="btn-soft flex-1" onClick={() => settingsFileRef.current?.click()}>
              <Upload /> Importovat soubor
            </button>
          </div>
          {transferMsg && (
            <p className="hint" role="status">
              {transferMsg}
            </p>
          )}
          <input
            ref={settingsFileRef}
            className="sr-only"
            type="file"
            accept=".json,application/json"
            onChange={(event) => {
              const file = event.currentTarget.files?.[0];
              event.currentTarget.value = "";
              void importSettings(file);
            }}
          />
          {transferMsg && (
            <p className="hint" role="status">
              {transferMsg}
            </p>
          )}
        </section>
      </div>
    </div>
  );
}

function RelayField({ value, onSave }: { value: string; onSave: (v: string) => void }) {
  const [v, setV] = useState(value);
  return (
    <div className="flex gap-2">
      <input
        className="field text-sm"
        value={v}
        placeholder="výchozí"
        autoCapitalize="off"
        autoCorrect="off"
        onChange={(e) => setV(e.target.value)}
      />
      <button
        className="btn-icon size-14 shrink-0"
        aria-label="Uložit server"
        data-on={v !== value}
        onClick={() => onSave(v.trim())}
      >
        <Check />
      </button>
    </div>
  );
}

/* ---------------- Composer + NOALBS commands ---------------- */
function Composer({
  chats,
  prefs,
  onOpenSettings,
  commandsOnly = false,
}: {
  chats: string[];
  prefs: Prefs;
  onOpenSettings: () => void;
  commandsOnly?: boolean;
}) {
  const defaultTarget =
    (prefs.sendTarget &&
    chats.includes(prefs.sendTarget) &&
    decode(prefs.sendTarget).p !== "youtube"
      ? prefs.sendTarget
      : null) ??
    chats.find((c) => decode(c).p === "kick") ??
    chats[0]!;
  const [target, setTarget] = useState(() => defaultTarget);
  const previousDefaultTarget = useRef(defaultTarget);
  const [text, setText] = useState("");
  const [cmdOpen, setCmdOpen] = useState(commandsOnly);
  const [armed, setArmed] = useState<string | null>(null);
  const [arg, setArg] = useState<Cmd | null>(null);
  const [busy, setBusy] = useState(false);
  const [toast, setToast] = useState("");
  const inputRef = useRef<HTMLInputElement>(null);
  useEffect(() => {
    if (previousDefaultTarget.current !== defaultTarget) {
      previousDefaultTarget.current = defaultTarget;
      setTarget(defaultTarget);
    } else if (!chats.includes(target)) {
      setTarget(defaultTarget);
    }
  }, [chats, target, defaultTarget]);
  useEffect(() => {
    if (!toast) return;
    const t = setTimeout(() => setToast(""), 3500);
    return () => clearTimeout(t);
  }, [toast]);
  const kickChat = getCommandTarget(chats, prefs);
  const quickTarget =
    prefs.sendTarget && chats.includes(prefs.sendTarget) && decode(prefs.sendTarget).p !== "youtube"
      ? prefs.sendTarget
      : target;
  const scenes = prefs.scenes
    .split(",")
    .map((s) => s.trim())
    .filter(Boolean);

  const send = async (msg: string, to = target) => {
    const ch = decode(to),
      body = msg.trim();
    if (!body) return false;
    const acc: Accounts = loadAccounts();
    setBusy(true);
    try {
      if (ch.p === "twitch") {
        if (!acc.twitch) throw new Error("Přidej Twitch účet v Nastavení → Psaní do chatu");
        await sendTwitch(acc.twitch, ch.name, body);
      } else if (ch.p === "kick") {
        if (!acc.kick?.access) throw new Error("Přihlas Kick účet v Nastavení → Psaní do chatu");
        await sendKick(acc, ch.name, body);
      } else throw new Error("Do YouTube chatu zatím psát nejde");
      navigator.vibrate?.(30);
      setToast(`✓ ${PLATFORM_LABEL[ch.p]}: ${body}`);
      return true;
    } catch (e) {
      setToast((e as Error).message);
      return false;
    } finally {
      setBusy(false);
    }
  };
  const submit = async () => {
    if (await send(text)) setText("");
  };
  const runCmd = async (c: Cmd, extra?: string) => {
    if (!kickChat) {
      setToast("Příkazy jdou do Kick chatu – přidej Kick kanál");
      return;
    }
    if (c.arg && extra === undefined) {
      setArg(c);
      setText("");
      setTimeout(() => inputRef.current?.focus(), 50);
      return;
    }
    if (c.confirm && armed !== c.cmd) {
      setArmed(c.cmd);
      setTimeout(() => setArmed((a) => (a === c.cmd ? null : a)), 3000);
      return;
    }
    setArmed(null);
    await send(extra ? `${c.cmd} ${extra}` : c.cmd, kickChat);
  };
  const cycle = () => {
    const i = chats.indexOf(target);
    setTarget(chats[(i + 1) % chats.length]!);
  };
  const tp = decode(target).p;

  return (
    <>
      {toast && (
        <button
          className="tap-banner"
          onClick={() =>
            toast.startsWith("Přid") || toast.startsWith("Přihl") ? onOpenSettings() : setToast("")
          }
        >
          {toast}
        </button>
      )}
      {cmdOpen && (
        <div className="cmd-sheet">
          {arg ? (
            <>
              <p className="cmd-label">
                {arg.cmd} {arg.arg} → Kick
              </p>
              {arg.cmd === "!ss" &&
                scenes.map((sc) => (
                  <button
                    key={sc}
                    className="cmd-btn"
                    disabled={busy}
                    onClick={() => {
                      void runCmd(arg, sc);
                      setArg(null);
                    }}
                  >
                    {sc}
                  </button>
                ))}
              <input
                ref={inputRef}
                className="compose-field col-span-2"
                inputMode={arg.arg === "kbps" ? "numeric" : "text"}
                placeholder={arg.arg}
                value={text}
                onChange={(e) => setText(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === "Enter" && text.trim()) {
                    void runCmd(arg, text.trim());
                    setArg(null);
                    setText("");
                  }
                }}
              />
              <button
                className="cmd-btn"
                disabled={!text.trim() || busy}
                onClick={() => {
                  void runCmd(arg, text.trim());
                  setArg(null);
                  setText("");
                }}
              >
                Poslat
              </button>
              <button className="cmd-btn col-span-3" onClick={() => setArg(null)}>
                Zpět
              </button>
            </>
          ) : (
            <>
              {(["Public", "Mod", "Admin"] as const).map((role) => (
                <div key={role} className="contents">
                  <p className="cmd-label">{role} · do Kick chatu</p>
                  {COMMANDS.filter((c) => c.role === role).map((c) => (
                    <button
                      key={c.cmd}
                      className="cmd-btn"
                      data-role={c.role}
                      data-armed={armed === c.cmd}
                      disabled={busy}
                      onClick={() => void runCmd(c)}
                    >
                      {armed === c.cmd ? "Klepni znovu" : c.label}
                      <small>{c.cmd}</small>
                    </button>
                  ))}
                </div>
              ))}
              {prefs.quickCommands.length > 0 && (
                <div className="contents">
                  <p className="cmd-label">Vlastní příkazy · podle nastaveného cíle</p>
                  {prefs.quickCommands.map((quickCommand, index) => (
                    <button
                      key={`${quickCommand.label}-${index}`}
                      className="cmd-btn"
                      disabled={busy || !quickCommand.command.trim()}
                      onClick={() => void send(quickCommand.command, quickTarget)}
                    >
                      {quickCommand.label || "Vlastní příkaz"}
                      <small>{quickCommand.command}</small>
                    </button>
                  ))}
                </div>
              )}
            </>
          )}
        </div>
      )}
      {!commandsOnly && (
        <div className="composer">
          <button
            className="btn-icon shrink-0"
            data-on={cmdOpen}
            onClick={() => {
              setCmdOpen((o) => !o);
              setArg(null);
            }}
            aria-label="Příkazy pro stream"
          >
            <Terminal />
          </button>
          <button
            className="target-chip"
            onClick={cycle}
            aria-label="Kam psát"
            disabled={chats.length < 2}
          >
            <span className="plat-tag" data-p={tp}>
              {TAG[tp]}
            </span>
            <span className="max-w-20 truncate">{decode(target).name.replace(/^@/, "")}</span>
          </button>
          {!arg && (
            <input
              className="compose-field"
              placeholder={
                tp === "youtube" ? "YouTube jen čtení" : `Napsat do ${PLATFORM_LABEL[tp]}…`
              }
              value={text}
              enterKeyHint="send"
              onChange={(e) => setText(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter") void submit();
              }}
              maxLength={500}
            />
          )}
          {!arg && (
            <button
              className="send-btn"
              disabled={busy || !text.trim()}
              onClick={() => void submit()}
              aria-label="Odeslat"
            >
              <Send />
            </button>
          )}
        </div>
      )}
    </>
  );
}

/* ---------------- OBS web source builder ---------------- */
function ObsSource({
  profile,
  prefs,
  setPrefs,
  relay,
}: {
  profile: Profile;
  prefs: Prefs;
  setPrefs: (p: Partial<Prefs>) => void;
  relay: string;
}) {
  const [copied, setCopied] = useState(false);
  const q = new URLSearchParams({ c: profile.chats.join(",") });
  if (prefs.ignore.trim())
    q.set(
      "ig",
      parseRules(prefs.ignore)
        .map((r) => (r.p ? `${r.p}:${r.name}` : r.name))
        .join(","),
    );
  if (prefs.ovCmd) q.set("cmd", "1");
  q.set("fs", String(prefs.ovFs));
  if (prefs.ovFade) q.set("fade", String(prefs.ovFade));
  const rb =
    relay.trim().replace(/\/+$/, "") ||
    String(import.meta.env["VITE_RELAY_URL"] ?? "").replace(/\/+$/, "");
  if (rb) q.set("relay", rb);
  const url =
    typeof window === "undefined"
      ? ""
      : buildOverlayUrl(BASE, import.meta.env["VITE_STATIC"] === "1", location.href, q);
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(url);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      /* ignore */
    }
  };
  return (
    <section className="space-y-3">
      <h3 className="section-title flex items-center gap-2">
        <MonitorPlay className="size-4" /> OBS web source (spojený chat)
      </h3>
      <p className="hint">
        Odkaz vlož do OBS jako „Prohlížeč“ (Browser source), např. 500×800. Pozadí je průhledné,
        používá chaty a filtr z této předvolby.
      </p>
      <div className="flex gap-1 rounded-xl bg-muted p-1">
        {[22, 28, 36].map((f) => (
          <button
            key={f}
            className="seg"
            data-on={prefs.ovFs === f}
            onClick={() => setPrefs({ ovFs: f })}
          >
            {f === 22 ? "Malé" : f === 28 ? "Střední" : "Velké"}
          </button>
        ))}
      </div>
      <div className="flex gap-1 rounded-xl bg-muted p-1">
        {[0, 30, 60].map((f) => (
          <button
            key={f}
            className="seg"
            data-on={prefs.ovFade === f}
            onClick={() => setPrefs({ ovFade: f })}
          >
            {f ? `Zmizí po ${f} s` : "Nezmizí"}
          </button>
        ))}
      </div>
      <button onClick={() => setPrefs({ ovCmd: !prefs.ovCmd })} className="toggle-row">
        Ukázat !příkazy
        <span className="toggle-track" data-on={prefs.ovCmd}>
          <span className="toggle-knob" />
        </span>
      </button>
      <p className="code-box">{url}</p>
      <div className="flex gap-2">
        <button className="btn-soft flex-1" onClick={copy}>
          {copied ? <Check /> : <Copy />} {copied ? "Zkopírováno" : "Kopírovat"}
        </button>
        <a className="btn-soft flex-1" href={url} target="_blank" rel="noreferrer">
          <ExternalLink /> Otevřít
        </a>
      </div>
    </section>
  );
}

/* ---------------- Accounts for writing ---------------- */
function WriteAccounts() {
  const [acc, setAcc] = useState<Accounts>({});
  const [tw, setTw] = useState("");
  const [kid, setKid] = useState(""),
    [ksec, setKsec] = useState("");
  const [msg, setMsg] = useState("");
  useEffect(() => {
    const a = loadAccounts();
    setAcc(a);
    setKid(a.kick?.clientId ?? "");
    setKsec(a.kick?.clientSecret ?? "");
  }, []);
  const put = (a: Accounts) => {
    saveAccounts(a);
    setAcc(a);
  };
  const addTwitch = async () => {
    const token = tw.trim().replace(/^oauth:/, "");
    const login = await twitchValidate(token).catch(() => null);
    if (!login) {
      setMsg("Twitch token neplatí.");
      return;
    }
    put({ ...acc, twitch: { token, login } });
    setTw("");
    setMsg(`Twitch: přihlášen jako ${login}`);
  };
  const kickLogin = () => {
    if (!kid.trim() || !ksec.trim()) {
      setMsg("Vyplň Kick Client ID i Secret.");
      return;
    }
    put({ ...acc, kick: { clientId: kid.trim(), clientSecret: ksec.trim() } });
    void startKickLogin(kid.trim());
  };
  const { kick: _k, ...noKick } = acc;
  const { twitch: _t, ...noTw } = acc;
  return (
    <section className="space-y-3">
      <h3 className="section-title">Psaní do chatu</h3>
      <p className="hint">
        Účty se ukládají jen v tomto telefonu. Příkazy pro bota (!b, !fix…) jdou vždy do Kick chatu.
      </p>
      <div className="space-y-2 rounded-xl border border-border p-3">
        <p className="font-bold">
          <span className="plat-tag" data-p="kick">
            K
          </span>
          Kick {acc.kick?.access ? "· propojeno ✓" : ""}
        </p>
        {acc.kick?.access ? (
          <button className="btn-soft w-full" onClick={() => put(noKick)}>
            <Trash2 /> Odpojit Kick
          </button>
        ) : (
          <>
            <input
              className="field text-sm"
              placeholder="Client ID"
              value={kid}
              onChange={(e) => setKid(e.target.value)}
              autoCapitalize="off"
              autoCorrect="off"
            />
            <input
              className="field text-sm"
              placeholder="Client Secret"
              type="password"
              value={ksec}
              onChange={(e) => setKsec(e.target.value)}
              autoCapitalize="off"
              autoCorrect="off"
            />
            <button className="btn-main w-full" onClick={kickLogin}>
              Přihlásit Kick
            </button>
            <p className="hint">
              Vytvoř si aplikaci na kick.com → Settings → Developer, zapni scope „chat:write“ a jako
              Redirect URL vlož:
            </p>
            <p className="code-box">{typeof window === "undefined" ? "" : kickRedirect()}</p>
          </>
        )}
      </div>
      <div className="space-y-2 rounded-xl border border-border p-3">
        <p className="font-bold">
          <span className="plat-tag" data-p="twitch">
            T
          </span>
          Twitch {acc.twitch ? `· ${acc.twitch.login} ✓` : ""}
        </p>
        {acc.twitch ? (
          <button className="btn-soft w-full" onClick={() => put(noTw)}>
            <Trash2 /> Odpojit Twitch
          </button>
        ) : (
          <>
            <input
              className="field text-sm"
              type="password"
              placeholder="oauth token (chat:edit)"
              value={tw}
              onChange={(e) => setTw(e.target.value)}
              autoCapitalize="off"
              autoCorrect="off"
            />
            <button
              className="btn-main w-full"
              disabled={!tw.trim()}
              onClick={() => void addTwitch()}
            >
              Uložit Twitch
            </button>
            <p className="hint">
              Token s oprávněním chat:edit získáš např. na twitchtokengenerator.com.
            </p>
          </>
        )}
      </div>
      <p className="hint">YouTube zatím jen čte.</p>
      {msg && <p className="text-sm text-accent">{msg}</p>}
    </section>
  );
}
