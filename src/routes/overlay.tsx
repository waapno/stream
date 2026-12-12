import { createFileRoute } from "@tanstack/react-router";
import { useEffect, useRef, useState } from "react";
import { connectTwitch, type ChatMsg, type Platform } from "@/lib/twitch";
import { connectKick } from "@/lib/kick";
import { connectYouTube } from "@/lib/youtube";
import { decode } from "@/lib/profiles";
import { isCommand, isIgnored, makeDedupe, parseRules } from "@/lib/filter";
import { setRelay } from "@/lib/relay";

type Search = {
  c?: string;
  ig?: string;
  cmd?: string;
  fs?: number;
  fade?: number;
  tag?: string;
  max?: number;
  relay?: string;
};

export const Route = createFileRoute("/overlay")({
  validateSearch: (s: Record<string, unknown>): Search => ({
    ...(typeof s["c"] === "string" ? { c: s["c"] } : {}),
    ...(typeof s["ig"] === "string" ? { ig: s["ig"] } : {}),
    ...(s["cmd"] !== undefined ? { cmd: String(s["cmd"]) } : {}),
    ...(s["fs"] !== undefined ? { fs: Number(s["fs"]) || 28 } : {}),
    ...(s["fade"] !== undefined ? { fade: Number(s["fade"]) || 0 } : {}),
    ...(s["tag"] !== undefined ? { tag: String(s["tag"]) } : {}),
    ...(s["max"] !== undefined ? { max: Number(s["max"]) || 30 } : {}),
    ...(typeof s["relay"] === "string" ? { relay: s["relay"] } : {}),
  }),
  head: () => ({
    meta: [
      { title: "OBS chat overlay – Chat Console" },
      {
        name: "description",
        content: "Spojený Kick, Twitch a YouTube chat jako průhledný web source pro OBS.",
      },
      { property: "og:title", content: "OBS chat overlay – Chat Console" },
      { property: "og:description", content: "Spojený chat jako web source pro OBS." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
      { name: "robots", content: "noindex" },
    ],
  }),
  component: Overlay,
});

const TAG: Record<Platform, string> = { twitch: "T", kick: "K", youtube: "Y" };
type Row = ChatMsg & { gone?: boolean };

function Overlay() {
  const q = Route.useSearch();
  const [rows, setRows] = useState<Row[]>([]);
  const max = Math.max(1, Math.min(100, Math.floor(q.max ?? 30)));
  const fade = Math.max(0, Math.min(3600, q.fade ?? 0));
  const chats = (q.c ?? "").split(",").filter(Boolean);
  const key = chats.join(",");
  const end = useRef<HTMLDivElement>(null);

  useEffect(() => {
    document.documentElement.classList.add("obs-overlay");
    if (q.relay) setRelay(q.relay);
    if (!key) return () => document.documentElement.classList.remove("obs-overlay");
    const rules = parseRules(q.ig ?? "");
    const dedupe = makeDedupe();
    const hideCmd = q.cmd !== "1";
    const onMsg = (m: ChatMsg) => {
      if (isIgnored(m, rules) || (hideCmd && isCommand(m.text)) || dedupe(m)) return;
      setRows((r) => [...r, m].slice(-max));
      if (fade > 0)
        setTimeout(
          () => setRows((r) => r.map((x) => (x.id === m.id ? { ...x, gone: true } : x))),
          fade * 1000,
        );
    };
    const noop = () => {};
    const stops = key.split(",").map((k) => {
      const ch = decode(k);
      if (ch.p === "kick") return connectKick(ch.name, ch.room, ch.cid, [], onMsg, noop);
      if (ch.p === "youtube") return connectYouTube(ch.name, [], onMsg, noop);
      return connectTwitch(ch.name, [], onMsg, noop);
    });
    return () => {
      stops.forEach((s) => s());
      document.documentElement.classList.remove("obs-overlay");
    };
  }, [key, q.ig, q.cmd, fade, max, q.relay]);

  useEffect(() => {
    end.current?.scrollIntoView({ block: "end" });
  }, [rows]);

  if (!key)
    return (
      <p className="ov-empty">
        Chybí chaty v odkazu. Vytvoř odkaz v Chat Console → OBS web source.
      </p>
    );
  return (
    <div className="ov-wrap" style={{ fontSize: `${q.fs ?? 28}px` }}>
      {rows.map((m) => (
        <div key={m.id} className="ov-msg" data-gone={m.gone ? "true" : undefined}>
          {q.tag !== "0" && (
            <span className="plat-tag" data-p={m.p}>
              {TAG[m.p]}
            </span>
          )}
          <span className="ov-user" style={m.color ? { color: m.color } : undefined}>
            {m.user}
          </span>
          <span className="ov-text">{m.text}</span>
        </div>
      ))}
      <div ref={end} />
    </div>
  );
}
