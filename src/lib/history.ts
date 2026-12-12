import type { ChatMsg } from "./twitch";

/** Last messages per preset, kept in the phone's browser storage so a refresh doesn't wipe chat. */
const KEY = (id: string) => `scc.msgs.${id}`;
export const HISTORY_MAX = 150;
export function loadHistory(id: string): ChatMsg[] {
  try {
    const j = JSON.parse(localStorage.getItem(KEY(id)) ?? "[]") as ChatMsg[];
    return Array.isArray(j) ? j.slice(-HISTORY_MAX) : [];
  } catch {
    return [];
  }
}
const timers = new Map<string, ReturnType<typeof setTimeout>>();
export function saveHistory(id: string, msgs: ChatMsg[]) {
  clearTimeout(timers.get(id));
  timers.set(
    id,
    setTimeout(() => {
      timers.delete(id);
      try {
        localStorage.setItem(KEY(id), JSON.stringify(msgs.slice(-HISTORY_MAX)));
      } catch {
        /* full */
      }
    }, 400),
  );
}
export const clearHistory = (id: string) => {
  clearTimeout(timers.get(id));
  timers.delete(id);
  try {
    localStorage.removeItem(KEY(id));
  } catch {
    /* ignore */
  }
};
