import type { Accounts } from "./send";
import { parseSettingsBundle, serializeSettingsBundle, type State } from "./profiles";

const FORMAT = "stream-chat-settings";
const VERSION = 2;
const KDF_ITERATIONS = 310_000;
const MIN_PASSPHRASE_LENGTH = 12;

type EncryptedAccounts = {
  algorithm: "AES-256-GCM";
  kdf: "PBKDF2-SHA-256";
  iterations: number;
  salt: string;
  iv: string;
  ciphertext: string;
};

export type ImportedSettings = {
  state: State;
  hasAuth: boolean;
  accounts?: Accounts;
};

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null && !Array.isArray(value);

function toBase64(bytes: Uint8Array): string {
  let binary = "";
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary);
}

function fromBase64(encoded: string): Uint8Array<ArrayBuffer> {
  const binary = atob(encoded);
  const bytes = new Uint8Array(binary.length);
  for (let index = 0; index < binary.length; index++) bytes[index] = binary.charCodeAt(index);
  return bytes;
}

async function deriveKey(passphrase: string, salt: Uint8Array<ArrayBuffer>, usages: KeyUsage[]) {
  const material = await crypto.subtle.importKey(
    "raw",
    new TextEncoder().encode(passphrase),
    "PBKDF2",
    false,
    ["deriveKey"],
  );
  return crypto.subtle.deriveKey(
    { name: "PBKDF2", salt, iterations: KDF_ITERATIONS, hash: "SHA-256" },
    material,
    { name: "AES-GCM", length: 256 },
    false,
    usages,
  );
}

function validatedAccounts(value: unknown): Accounts {
  if (!isRecord(value)) throw new Error("Export autorizace je poškozený.");
  const accounts: Accounts = {};
  const twitch = value["twitch"];
  if (twitch !== undefined) {
    if (
      !isRecord(twitch) ||
      typeof twitch["token"] !== "string" ||
      !twitch["token"] ||
      twitch["token"].length > 5000 ||
      typeof twitch["login"] !== "string" ||
      !twitch["login"] ||
      twitch["login"].length > 200
    ) {
      throw new Error("Twitch autorizace v exportu není platná.");
    }
    accounts.twitch = { token: twitch["token"], login: twitch["login"] };
  }

  const kick = value["kick"];
  if (kick !== undefined) {
    if (
      !isRecord(kick) ||
      typeof kick["clientId"] !== "string" ||
      !kick["clientId"] ||
      kick["clientId"].length > 500 ||
      typeof kick["clientSecret"] !== "string" ||
      !kick["clientSecret"] ||
      kick["clientSecret"].length > 5000 ||
      (kick["access"] !== undefined &&
        (typeof kick["access"] !== "string" || kick["access"].length > 5000)) ||
      (kick["refresh"] !== undefined &&
        (typeof kick["refresh"] !== "string" || kick["refresh"].length > 5000)) ||
      (kick["exp"] !== undefined &&
        (typeof kick["exp"] !== "number" || !Number.isFinite(kick["exp"]))) ||
      (kick["name"] !== undefined &&
        (typeof kick["name"] !== "string" || kick["name"].length > 200))
    ) {
      throw new Error("Kick autorizace v exportu není platná.");
    }
    accounts.kick = {
      clientId: kick["clientId"],
      clientSecret: kick["clientSecret"],
      ...(typeof kick["access"] === "string" ? { access: kick["access"] } : {}),
      ...(typeof kick["refresh"] === "string" ? { refresh: kick["refresh"] } : {}),
      ...(typeof kick["exp"] === "number" ? { exp: kick["exp"] } : {}),
      ...(typeof kick["name"] === "string" ? { name: kick["name"] } : {}),
    };
  }
  return accounts;
}

async function encryptAccounts(accounts: Accounts, passphrase: string): Promise<EncryptedAccounts> {
  if (passphrase.length < MIN_PASSPHRASE_LENGTH)
    throw new Error(`Heslo pro export autorizace musí mít alespoň ${MIN_PASSPHRASE_LENGTH} znaků.`);
  const cleanAccounts = validatedAccounts(accounts);
  const salt = crypto.getRandomValues(new Uint8Array(16));
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const key = await deriveKey(passphrase, salt, ["encrypt"]);
  const ciphertext = await crypto.subtle.encrypt(
    { name: "AES-GCM", iv },
    key,
    new TextEncoder().encode(JSON.stringify(cleanAccounts)),
  );
  return {
    algorithm: "AES-256-GCM",
    kdf: "PBKDF2-SHA-256",
    iterations: KDF_ITERATIONS,
    salt: toBase64(salt),
    iv: toBase64(iv),
    ciphertext: toBase64(new Uint8Array(ciphertext)),
  };
}

async function decryptAccounts(value: unknown, passphrase: string): Promise<Accounts> {
  if (
    !isRecord(value) ||
    value["algorithm"] !== "AES-256-GCM" ||
    value["kdf"] !== "PBKDF2-SHA-256" ||
    value["iterations"] !== KDF_ITERATIONS ||
    typeof value["salt"] !== "string" ||
    value["salt"].length !== 24 ||
    typeof value["iv"] !== "string" ||
    value["iv"].length !== 16 ||
    typeof value["ciphertext"] !== "string" ||
    value["ciphertext"].length > 100_000
  ) {
    throw new Error("Šifrovaná autorizace v exportu je poškozená nebo nepodporovaná.");
  }
  if (passphrase.length < MIN_PASSPHRASE_LENGTH)
    throw new Error(`Zadej heslo k exportu (alespoň ${MIN_PASSPHRASE_LENGTH} znaků).`);

  try {
    const salt = fromBase64(value["salt"]);
    const iv = fromBase64(value["iv"]);
    if (salt.length !== 16 || iv.length !== 12) throw new Error("Invalid encrypted data.");
    const key = await deriveKey(passphrase, salt, ["decrypt"]);
    const plaintext = await crypto.subtle.decrypt(
      { name: "AES-GCM", iv },
      key,
      fromBase64(value["ciphertext"]),
    );
    return validatedAccounts(JSON.parse(new TextDecoder().decode(plaintext)));
  } catch {
    throw new Error("Heslo nesouhlasí nebo je export autorizace poškozený.");
  }
}

export async function createSettingsExport(
  state: State,
  accounts?: Accounts,
  passphrase?: string,
): Promise<string> {
  if ((accounts === undefined) !== (passphrase === undefined))
    throw new Error("Pro export autorizace je potřeba heslo.");
  const bundle = JSON.parse(serializeSettingsBundle(state)) as Record<string, unknown>;
  bundle["version"] = VERSION;
  if (accounts && passphrase) bundle["auth"] = await encryptAccounts(accounts, passphrase);
  return JSON.stringify(bundle, null, 2);
}

export async function parseSettingsExport(
  contents: string,
  includeAuth: boolean,
  passphrase = "",
): Promise<ImportedSettings> {
  let bundle: unknown;
  try {
    bundle = JSON.parse(contents);
  } catch {
    throw new Error("Soubor nemá platný formát JSON.");
  }
  if (
    !isRecord(bundle) ||
    bundle["format"] !== FORMAT ||
    (bundle["version"] !== 1 && bundle["version"] !== VERSION)
  ) {
    throw new Error("Soubor není podporovaný export nastavení.");
  }

  const state = parseSettingsBundle(
    JSON.stringify({ format: FORMAT, version: 1, state: bundle["state"] }),
  );
  const hasAuth = bundle["auth"] !== undefined;
  if (!hasAuth || !includeAuth) return { state, hasAuth };
  return { state, hasAuth, accounts: await decryptAccounts(bundle["auth"], passphrase) };
}
