import { useEffect, useState, type FormEvent, type ReactNode } from "react";
import { ChatConsole } from "@/components/ChatConsole";
import {
  isUnlockRemembered,
  parsePasswordRecord,
  rememberUnlock,
  verifyPassword,
  type PasswordRecord,
} from "@/lib/password-lock";

const SECURITY_MODE = String(import.meta.env["VITE_SECURITY_MODE"] ?? "");
const BIN_ID = String(import.meta.env["VITE_JSONBIN_BIN_ID"] ?? "");
const READ_KEY = String(import.meta.env["VITE_JSONBIN_READ_KEY"] ?? "");

export function SecureChatConsole() {
  if (SECURITY_MODE !== "jsonbin") return <ChatConsole />;
  return (
    <PasswordGate binId={BIN_ID} readKey={READ_KEY}>
      <ChatConsole />
    </PasswordGate>
  );
}

function PasswordGate({
  binId,
  readKey,
  children,
}: {
  binId: string;
  readKey: string;
  children: ReactNode;
}) {
  const [record, setRecord] = useState<PasswordRecord | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState("");
  const [password, setPassword] = useState("");
  const [checking, setChecking] = useState(false);
  const [loginError, setLoginError] = useState("");
  const [storageWarning, setStorageWarning] = useState("");
  const [continueWithoutRemembering, setContinueWithoutRemembering] = useState(false);
  const [retry, setRetry] = useState(0);
  const [unlocked, setUnlocked] = useState(false);

  useEffect(() => {
    const controller = new AbortController();
    setLoading(true);
    setLoadError("");
    if (!binId) {
      setLoadError("Chybí nastavení JSONBIN_BIN_ID. Aplikaci nelze ověřit.");
      setLoading(false);
      return () => controller.abort();
    }

    const headers: HeadersInit = readKey ? { "X-Access-Key": readKey } : {};
    fetch(`https://api.jsonbin.io/v3/b/${encodeURIComponent(binId)}/latest`, {
      headers,
      cache: "no-store",
      signal: controller.signal,
    })
      .then(async (response) => {
        if (!response.ok) throw new Error(`JSONBin odpověděl chybou HTTP ${response.status}.`);
        return parsePasswordRecord(await response.json());
      })
      .then((loadedRecord) => {
        setRecord(loadedRecord);
        try {
          if (isUnlockRemembered(binId, loadedRecord.hash, window.localStorage)) setUnlocked(true);
        } catch {
          setStorageWarning(
            "Prohlížeč blokuje místní ukládání. Po odemknutí bude nutné heslo po obnovení stránky zadat znovu.",
          );
        }
      })
      .catch((error: unknown) => {
        if (controller.signal.aborted) return;
        setLoadError(
          error instanceof Error ? error.message : "Záznam hesla z JSONBin se nepodařilo načíst.",
        );
      })
      .finally(() => {
        if (!controller.signal.aborted) setLoading(false);
      });

    return () => controller.abort();
  }, [binId, readKey, retry]);

  const submit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!record || checking) return;
    setChecking(true);
    setLoginError("");
    try {
      if (await verifyPassword(password, record)) {
        try {
          rememberUnlock(binId, record.hash, window.localStorage);
        } catch {
          setStorageWarning(
            "Heslo je správné, ale prohlížeč ho nemůže zapamatovat. Pokračuj bez uložení; po obnovení ho zadáš znovu.",
          );
          setContinueWithoutRemembering(true);
          setPassword("");
          return;
        }
        setStorageWarning("");
        setPassword("");
        setUnlocked(true);
        return;
      }
      setLoginError("Heslo není správné.");
      setPassword("");
    } catch (error) {
      setLoginError(
        error instanceof Error ? error.message : "Heslo se nepodařilo ověřit v tomto prohlížeči.",
      );
    } finally {
      setChecking(false);
    }
  };

  if (unlocked) return children;

  return (
    <main className="flex min-h-screen items-center justify-center bg-background p-4">
      <section className="w-full max-w-sm space-y-4 rounded-2xl border border-border bg-card p-6">
        <h1 className="text-xl font-bold">Odemknout aplikaci</h1>
        <p className="hint">
          Po prvním úspěšném odemknutí si prohlížeč zapamatuje toto zařízení. Samotné heslo se
          neukládá.
        </p>
        {loading ? (
          <p className="hint" role="status">
            Načítám ověření hesla…
          </p>
        ) : loadError ? (
          <>
            <p className="text-sm text-destructive" role="alert">
              {loadError}
            </p>
            <button className="btn-soft w-full" onClick={() => setRetry((value) => value + 1)}>
              Zkusit znovu
            </button>
          </>
        ) : (
          <form className="space-y-3" onSubmit={(event) => void submit(event)}>
            <label className="block space-y-2">
              <span className="hint">Heslo</span>
              <input
                autoComplete="current-password"
                autoFocus
                className="field"
                name="password"
                onChange={(event) => setPassword(event.target.value)}
                type="password"
                value={password}
              />
            </label>
            {loginError && (
              <p className="text-sm text-destructive" role="alert">
                {loginError}
              </p>
            )}
            {storageWarning && (
              <p className="hint" role="status">
                {storageWarning}
              </p>
            )}
            <button className="btn-main w-full" disabled={checking || !password} type="submit">
              {checking ? "Ověřuji…" : "Odemknout"}
            </button>
            {continueWithoutRemembering && (
              <button className="btn-soft w-full" onClick={() => setUnlocked(true)} type="button">
                Pokračovat bez zapamatování
              </button>
            )}
          </form>
        )}
      </section>
    </main>
  );
}
