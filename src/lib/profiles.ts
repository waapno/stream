import type { KeepAlive } from "./keepalive";
import type { Platform } from "./twitch";

export type AlertMode = "off" | "mentions" | "all";
export type Link = { label: string; url: string };
export type QuickCommand = { label: string; command: string };
/** Everything that's saved per channel preset. */
export type Prefs = {
  alert: AlertMode;
  vibrate: boolean;
  sound: boolean;
  big: boolean;
  showFlashlightShortcut: boolean;
  showShortcuts: boolean;
  keywords: string;
  shortcuts: Link[];
  quickCommands: QuickCommand[];
  sendTarget: string;
  commandTarget: string;
  showStreamPreview: boolean;
  overlays: Link[];
  showOverlays: boolean;
  keepAlive: KeepAlive;
  /** Users hidden everywhere ("name" or "twitch:name"), NOALBS scene names, OBS overlay options. */
  ignore: string;
  scenes: string;
  ovCmd: boolean;
  ovFs: number;
  ovFade: number;
};
export type Profile = { id: string; name: string; chats: string[]; prefs: Prefs };
export type State = { active: string | null; profiles: Profile[]; relay: string };

export const DEFAULT_PREFS: Prefs = {
  alert: "mentions",
  vibrate: true,
  sound: true,
  big: true,
  showFlashlightShortcut: false,
  showShortcuts: true,
  keywords: "",
  shortcuts: [
    { label: "OBS Blade", url: "intent://#Intent;package=com.kounex.obs_blade;end" },
    { label: "Kick", url: "https://dashboard.kick.com" },
  ],
  quickCommands: [],
  sendTarget: "",
  commandTarget: "",
  showStreamPreview: false,
  overlays: [],
  showOverlays: false,
  keepAlive: "tab",
  ignore: "",
  scenes: "LIVE, LOW, BRB",
  ovCmd: false,
  ovFs: 28,
  ovFade: 0,
};
export const EMPTY: State = { active: null, profiles: [], relay: "" };
export const STORE = "scc.state.v2";
const LEGACY = "scc.cfg.v1";
const SHARE_FORMAT = "stream-chat-settings";
const SHARE_VERSION = 1;

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null && !Array.isArray(value);

function isSafeLinkUrl(value: string) {
  const scheme = value.match(/^\s*([a-z][a-z\d+.-]*):/i)?.[1]?.toLowerCase();
  return !scheme || !["javascript", "data", "vbscript", "file", "blob"].includes(scheme);
}

function isLinkList(value: unknown): value is Link[] {
  return (
    Array.isArray(value) &&
    value.length <= 20 &&
    value.every(
      (item) =>
        isRecord(item) &&
        typeof item["label"] === "string" &&
        item["label"].length <= 200 &&
        typeof item["url"] === "string" &&
        item["url"].length <= 4000 &&
        isSafeLinkUrl(item["url"]),
    )
  );
}

function isQuickCommandList(value: unknown): value is QuickCommand[] {
  return (
    Array.isArray(value) &&
    value.length <= 20 &&
    value.every(
      (item) =>
        isRecord(item) &&
        typeof item["label"] === "string" &&
        item["label"].length <= 80 &&
        typeof item["command"] === "string" &&
        item["command"].length <= 500,
    )
  );
}

function isPrefs(value: unknown): value is Prefs {
  if (!isRecord(value)) return false;
  return (
    (value["alert"] === "off" || value["alert"] === "mentions" || value["alert"] === "all") &&
    typeof value["vibrate"] === "boolean" &&
    typeof value["sound"] === "boolean" &&
    typeof value["big"] === "boolean" &&
    typeof value["showFlashlightShortcut"] === "boolean" &&
    typeof value["showShortcuts"] === "boolean" &&
    typeof value["keywords"] === "string" &&
    isLinkList(value["shortcuts"]) &&
    isQuickCommandList(value["quickCommands"]) &&
    typeof value["sendTarget"] === "string" &&
    value["sendTarget"].length <= 500 &&
    typeof value["commandTarget"] === "string" &&
    value["commandTarget"].length <= 500 &&
    typeof value["showStreamPreview"] === "boolean" &&
    isLinkList(value["overlays"]) &&
    typeof value["showOverlays"] === "boolean" &&
    (value["keepAlive"] === "off" || value["keepAlive"] === "tab" || value["keepAlive"] === "bt") &&
    typeof value["ignore"] === "string" &&
    typeof value["scenes"] === "string" &&
    typeof value["ovCmd"] === "boolean" &&
    typeof value["ovFs"] === "number" &&
    Number.isFinite(value["ovFs"]) &&
    typeof value["ovFade"] === "number" &&
    Number.isFinite(value["ovFade"])
  );
}

export function serializeSettingsBundle(state: State): string {
  const prefKeys = Object.keys(DEFAULT_PREFS) as (keyof Prefs)[];
  return JSON.stringify(
    {
      format: SHARE_FORMAT,
      version: SHARE_VERSION,
      state: {
        active: state.active,
        relay: state.relay,
        profiles: state.profiles.map((profile) => ({
          id: profile.id,
          name: profile.name,
          chats: profile.chats,
          prefs: Object.fromEntries(prefKeys.map((key) => [key, profile.prefs[key]])),
        })),
      },
    },
    null,
    2,
  );
}

export function parseSettingsBundle(contents: string): State {
  let bundle: unknown;
  try {
    bundle = JSON.parse(contents);
  } catch {
    throw new Error("Soubor nemá platný formát JSON.");
  }
  if (!isRecord(bundle) || bundle["format"] !== SHARE_FORMAT || bundle["version"] !== SHARE_VERSION)
    throw new Error("Soubor není podporovaný export nastavení.");

  const rawState = bundle["state"];
  if (
    !isRecord(rawState) ||
    !Array.isArray(rawState["profiles"]) ||
    rawState["profiles"].length > 100 ||
    typeof rawState["relay"] !== "string" ||
    rawState["relay"].length > 2000 ||
    (rawState["active"] !== null && typeof rawState["active"] !== "string")
  ) {
    throw new Error("Soubor nastavení je poškozený.");
  }

  const prefKeys = Object.keys(DEFAULT_PREFS) as (keyof Prefs)[];
  const profiles = rawState["profiles"].map((item): Profile => {
    if (
      !isRecord(item) ||
      typeof item["id"] !== "string" ||
      !item["id"] ||
      item["id"].length > 128 ||
      typeof item["name"] !== "string" ||
      item["name"].length > 200 ||
      !Array.isArray(item["chats"]) ||
      item["chats"].length > 100 ||
      !item["chats"].every((chat) => typeof chat === "string" && chat.length <= 500)
    ) {
      throw new Error("Soubor obsahuje neplatný profil.");
    }

    const rawPrefs = item["prefs"];
    if (!isRecord(rawPrefs)) throw new Error("Soubor obsahuje neplatný profil.");
    const prefs = {
      ...DEFAULT_PREFS,
      ...Object.fromEntries(
        prefKeys.filter((key) => key in rawPrefs).map((key) => [key, rawPrefs[key]]),
      ),
    };
    if (!isPrefs(prefs)) throw new Error("Soubor obsahuje neplatné předvolby.");

    return {
      id: item["id"],
      name: item["name"],
      chats: [...new Set(item["chats"])],
      prefs,
    };
  });
  if (new Set(profiles.map((profile) => profile.id)).size !== profiles.length)
    throw new Error("Soubor obsahuje duplicitní profily.");

  const active = rawState["active"];
  return {
    active:
      typeof active === "string" && profiles.some((profile) => profile.id === active)
        ? active
        : (profiles[0]?.id ?? null),
    profiles,
    relay: rawState["relay"],
  };
}

/** Chat key: "twitch:name" | "kick:slug:chatroomId:channelId" | "youtube:@handle|videoId". */
export function decode(key: string): { p: Platform; name: string; room: number; cid: number } {
  const [a, b = "", c, d] = key.split(":");
  if (a === "kick") return { p: "kick", name: b, room: Number(c), cid: Number(d ?? c) };
  if (a === "youtube") return { p: "youtube", name: key.slice(8), room: 0, cid: 0 };
  if (a === "twitch") return { p: "twitch", name: b, room: 0, cid: 0 };
  return { p: "twitch", name: key, room: 0, cid: 0 };
}
export const PLATFORM_LABEL: Record<Platform, string> = {
  twitch: "Twitch",
  kick: "Kick",
  youtube: "YouTube",
};

const uid = () => Math.random().toString(36).slice(2, 10);
export const newProfile = (
  name: string,
  chats: string[],
  prefs: Prefs = DEFAULT_PREFS,
): Profile => ({ id: uid(), name, chats, prefs: structuredClone(prefs) });

/** Load saved state; converts the old single-config format (one preset per saved channel). */
export function load(get: (k: string) => string | null): State {
  try {
    const s = get(STORE);
    if (s) {
      const j = JSON.parse(s) as State;
      return {
        ...EMPTY,
        ...j,
        profiles: (j.profiles ?? []).map((p) => ({
          ...p,
          prefs: { ...DEFAULT_PREFS, ...p.prefs },
        })),
      };
    }
    const old = get(LEGACY);
    if (old) {
      const o = JSON.parse(old) as Partial<Prefs> & { channel?: string; saved?: string[] };
      const prefs: Prefs = { ...DEFAULT_PREFS };
      for (const k of Object.keys(DEFAULT_PREFS) as (keyof Prefs)[])
        if (o[k] !== undefined) (prefs as Record<string, unknown>)[k] = o[k];
      const keys = [...new Set([...(o.channel ? [o.channel] : []), ...(o.saved ?? [])])];
      const profiles = keys.map((k) => newProfile(decode(k).name, [k], prefs));
      return { active: profiles[0]?.id ?? null, profiles, relay: "" };
    }
  } catch {
    /* corrupted storage -> start clean */
  }
  return EMPTY;
}
