import type { ChatMsg, Platform } from "./twitch";

/** Filter rules: "name" = every platform, "twitch:name" / "kick:name" / "youtube:name" = only there. */
export type Rule = { p: Platform | null; name: string };
export function parseRules(raw: string): Rule[] {
  return raw
    .split(/[,\n]/)
    .map((s) => s.trim().toLowerCase().replace(/^@/, ""))
    .filter(Boolean)
    .map((s) => {
      const m = s.match(/^(twitch|kick|youtube):(.+)$/);
      return m ? { p: m[1] as Platform, name: m[2]!.replace(/^@/, "") } : { p: null, name: s };
    });
}
export const isIgnored = (m: Pick<ChatMsg, "p" | "user">, rules: Rule[]) => {
  const u = m.user.toLowerCase().replace(/^@/, "");
  return rules.some((r) => r.name === u && (r.p === null || r.p === m.p));
};
export const isCommand = (text: string) => /^\s*!\w/.test(text);

/**
 * Same bot/user posting the same text on several platforms (e.g. StreamElements on Kick + Twitch)
 * within `windowMs` -> keep only the first copy.
 */
export function makeDedupe(windowMs = 8000) {
  const recent = new Map<string, number>();
  return (m: Pick<ChatMsg, "p" | "user" | "text" | "ts">) => {
    const key = `${m.user.toLowerCase()}|${m.text.trim().toLowerCase()}`;
    const prev = recent.get(key);
    for (const [k, t] of recent) if (m.ts - t > windowMs) recent.delete(k);
    if (prev !== undefined && m.ts - prev <= windowMs) return true;
    recent.set(key, m.ts);
    return false;
  };
}
