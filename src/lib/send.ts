import { relayUrl } from "./relay";
import { resolveKick } from "./kick";

/** Accounts used for writing. Stored only in this browser. */
export type Accounts = {
  twitch?: { token: string; login: string };
  kick?: {
    clientId: string;
    clientSecret: string;
    access?: string;
    refresh?: string;
    exp?: number;
    name?: string;
  };
};
const KEY = "scc.accounts.v1";
export const loadAccounts = (): Accounts => {
  try {
    return JSON.parse(localStorage.getItem(KEY) ?? "{}") as Accounts;
  } catch {
    return {};
  }
};
export const saveAccounts = (a: Accounts) => localStorage.setItem(KEY, JSON.stringify(a));

/* ---------- Twitch: authenticated IRC socket, opened on demand ---------- */
let tws: WebSocket | null = null,
  tReady: Promise<void> | null = null,
  tTok = "";
function twitchSocket(token: string, login: string) {
  if (tws && tws.readyState === WebSocket.OPEN && tTok === token) return Promise.resolve();
  if (tReady && tTok === token) return tReady;
  tTok = token;
  tReady = new Promise<void>((res, rej) => {
    const ws = new WebSocket("wss://irc-ws.chat.twitch.tv:443");
    const to = setTimeout(() => rej(new Error("Twitch neodpovídá")), 8000);
    ws.onopen = () => {
      ws.send(`PASS oauth:${token.replace(/^oauth:/, "")}`);
      ws.send(`NICK ${login}`);
    };
    ws.onmessage = (e) => {
      const s = String(e.data);
      if (s.startsWith("PING")) ws.send("PONG :tmi.twitch.tv");
      if (s.includes(" 001 ")) {
        clearTimeout(to);
        res();
      }
      if (/Login authentication failed|Improperly formatted auth/i.test(s)) {
        clearTimeout(to);
        rej(new Error("Twitch token je neplatný"));
      }
    };
    ws.onclose = () => {
      tws = null;
      tReady = null;
    };
    tws = ws;
  });
  return tReady;
}
export async function twitchValidate(token: string): Promise<string | null> {
  const r = await fetch("https://id.twitch.tv/oauth2/validate", {
    headers: { Authorization: `OAuth ${token.replace(/^oauth:/, "")}` },
  });
  if (!r.ok) return null;
  const j = (await r.json()) as { login?: string; scopes?: string[] };
  return j.login ?? null;
}
export async function sendTwitch(
  acc: NonNullable<Accounts["twitch"]>,
  channel: string,
  text: string,
) {
  await twitchSocket(acc.token, acc.login);
  tws!.send(`PRIVMSG #${channel} :${text.replace(/[\r\n]+/g, " ")}`);
}

/* ---------- Kick: official API with OAuth (user's own Kick app) ---------- */
const b64url = (b: ArrayBuffer | Uint8Array) =>
  btoa(String.fromCharCode(...new Uint8Array(b)))
    .replace(/\+/g, "-")
    .replace(/\//g, "_")
    .replace(/=+$/, "");
export const getKickRedirect = (baseUrl: string, isStatic: boolean, currentUrl: string) => {
  const appUrl = new URL(baseUrl, currentUrl);
  return isStatic ? appUrl.href : new URL("kick-auth", appUrl).href;
};
export const kickRedirect = () =>
  getKickRedirect(
    import.meta.env.BASE_URL as string,
    import.meta.env["VITE_STATIC"] === "1",
    location.href,
  );
export const kickAppUrl = () => new URL(import.meta.env.BASE_URL as string, location.href).href;
export async function startKickLogin(clientId: string) {
  const verifier = b64url(crypto.getRandomValues(new Uint8Array(32)));
  const challenge = b64url(
    await crypto.subtle.digest("SHA-256", new TextEncoder().encode(verifier)),
  );
  const state = b64url(crypto.getRandomValues(new Uint8Array(12)));
  sessionStorage.setItem("scc.kick.pkce", JSON.stringify({ verifier, state }));
  const q = new URLSearchParams({
    response_type: "code",
    client_id: clientId,
    redirect_uri: kickRedirect(),
    scope: "user:read chat:write",
    code_challenge: challenge,
    code_challenge_method: "S256",
    state,
  });
  location.href = `https://id.kick.com/oauth/authorize?${q}`;
}
type Tok = {
  access_token?: string;
  refresh_token?: string;
  expires_in?: number;
  error?: string;
  error_description?: string;
};
export async function kickToken(body: Record<string, string>): Promise<Tok> {
  const r = await fetch(relayUrl("/api/kick-token"), {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
  return (await r.json().catch(() => ({ error: "bad response" }))) as Tok;
}
async function kickAccess(acc: Accounts): Promise<string> {
  const k = acc.kick;
  if (!k?.access) throw new Error("Kick účet není přihlášený");
  if (k.exp && Date.now() < k.exp - 60000) return k.access;
  if (!k.refresh) return k.access;
  const t = await kickToken({
    grant_type: "refresh_token",
    refresh_token: k.refresh,
    client_id: k.clientId,
    client_secret: k.clientSecret,
  });
  if (!t.access_token) throw new Error("Kick přihlášení vypršelo – přihlas se znovu");
  const next = {
    ...acc,
    kick: {
      ...k,
      access: t.access_token,
      refresh: t.refresh_token ?? k.refresh,
      exp: Date.now() + (t.expires_in ?? 3600) * 1000,
    },
  };
  saveAccounts(next);
  return t.access_token;
}
const kickUsers = new Map<string, number>();
export async function sendKick(acc: Accounts, slug: string, text: string) {
  const token = await kickAccess(acc);
  let uid = kickUsers.get(slug);
  if (!uid) {
    const r = await resolveKick(slug);
    if (!r?.userId) throw new Error("Kick kanál nenalezen");
    uid = r.userId;
    kickUsers.set(slug, uid);
  }
  const r = await fetch(relayUrl("/api/kick-send"), {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ token, broadcaster_user_id: uid, content: text }),
  });
  if (!r.ok)
    throw new Error(
      r.status === 401
        ? "Kick přihlášení neplatí – přihlas se znovu"
        : `Kick odmítl zprávu (${r.status})`,
    );
}
