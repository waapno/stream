export type PasswordRecord = {
  version: 1;
  algorithm: "PBKDF2-SHA256";
  iterations: number;
  salt: string;
  hash: string;
};

const ITERATIONS = 600_000;
const MIN_ITERATIONS = 100_000;
const MAX_ITERATIONS = 1_000_000;
const UNLOCK_STORAGE_PREFIX = "scc.password-lock.v1.";

export type UnlockStorage = Pick<Storage, "getItem" | "setItem">;

function bytesToHex(bytes: Uint8Array): string {
  return Array.from(bytes, (byte) => byte.toString(16).padStart(2, "0")).join("");
}

function hexToBytes(value: string): Uint8Array<ArrayBuffer> {
  if (!/^(?:[0-9a-f]{2})+$/i.test(value)) throw new Error("Neplatný formát hash záznamu.");
  const bytes = new Uint8Array(new ArrayBuffer(value.length / 2));
  for (let i = 0; i < bytes.length; i += 1) {
    bytes[i] = Number.parseInt(value.slice(i * 2, i * 2 + 2), 16);
  }
  return bytes;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null;
}

export function parsePasswordRecord(payload: unknown): PasswordRecord {
  const outer = isRecord(payload) ? payload : null;
  const value = outer && isRecord(outer["record"]) ? outer["record"] : outer;
  if (!value) throw new Error("JSONBin neobsahuje platný záznam hesla.");

  const { version, algorithm, iterations, salt, hash } = value;
  if (
    version !== 1 ||
    algorithm !== "PBKDF2-SHA256" ||
    typeof iterations !== "number" ||
    !Number.isInteger(iterations) ||
    iterations < MIN_ITERATIONS ||
    iterations > MAX_ITERATIONS ||
    typeof salt !== "string" ||
    !/^[0-9a-f]{32}$/i.test(salt) ||
    typeof hash !== "string" ||
    !/^[0-9a-f]{64}$/i.test(hash)
  ) {
    throw new Error("Záznam hesla v JSONBin má neplatný formát.");
  }
  return { version, algorithm, iterations, salt, hash };
}

function unlockStorageKey(binId: string): string {
  return `${UNLOCK_STORAGE_PREFIX}${encodeURIComponent(binId)}`;
}

export function isUnlockRemembered(binId: string, hash: string, storage: UnlockStorage): boolean {
  return storage.getItem(unlockStorageKey(binId)) === hash;
}

export function rememberUnlock(binId: string, hash: string, storage: UnlockStorage): void {
  storage.setItem(unlockStorageKey(binId), hash);
}

async function deriveHash(password: string, salt: string, iterations: number): Promise<string> {
  const material = await crypto.subtle.importKey(
    "raw",
    new TextEncoder().encode(password),
    "PBKDF2",
    false,
    ["deriveBits"],
  );
  const bits = await crypto.subtle.deriveBits(
    { name: "PBKDF2", hash: "SHA-256", salt: hexToBytes(salt), iterations },
    material,
    256,
  );
  return bytesToHex(new Uint8Array(bits));
}

export async function verifyPassword(password: string, record: PasswordRecord): Promise<boolean> {
  const candidate = await deriveHash(password, record.salt, record.iterations);
  let difference = 0;
  for (let i = 0; i < candidate.length; i += 1) {
    difference |= candidate.charCodeAt(i) ^ record.hash.toLowerCase().charCodeAt(i);
  }
  return difference === 0;
}

export async function createPasswordRecord(password: string): Promise<PasswordRecord> {
  const salt = bytesToHex(crypto.getRandomValues(new Uint8Array(16)));
  return {
    version: 1,
    algorithm: "PBKDF2-SHA256",
    iterations: ITERATIONS,
    salt,
    hash: await deriveHash(password, salt, ITERATIONS),
  };
}
