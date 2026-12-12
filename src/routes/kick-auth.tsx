import { createFileRoute, Link } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { kickRedirect, kickToken, loadAccounts, saveAccounts } from "@/lib/send";

export const Route = createFileRoute("/kick-auth")({
  head: () => ({
    meta: [
      { title: "Přihlášení ke Kicku – Chat Console" },
      {
        name: "description",
        content: "Dokončení přihlášení Kick účtu pro psaní do chatu z Chat Console.",
      },
      { property: "og:title", content: "Přihlášení ke Kicku – Chat Console" },
      { property: "og:description", content: "Propojení Kick účtu pro psaní do chatu." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
      { name: "robots", content: "noindex" },
    ],
  }),
  component: KickAuth,
});

function KickAuth() {
  const [msg, setMsg] = useState("Dokončuji přihlášení…");
  const [ok, setOk] = useState(false);
  useEffect(() => {
    (async () => {
      const q = new URLSearchParams(location.search);
      const pk = JSON.parse(sessionStorage.getItem("scc.kick.pkce") ?? "{}") as {
        verifier?: string;
        state?: string;
      };
      const acc = loadAccounts();
      const code = q.get("code");
      if (!code || !pk.verifier || q.get("state") !== pk.state || !acc.kick) {
        setMsg(q.get("error_description") ?? "Přihlášení se nepovedlo. Zkus to znovu z nastavení.");
        return;
      }
      const t = await kickToken({
        grant_type: "authorization_code",
        code,
        code_verifier: pk.verifier,
        redirect_uri: kickRedirect(),
        client_id: acc.kick.clientId,
        client_secret: acc.kick.clientSecret,
      });
      if (!t.access_token) {
        setMsg("Kick token se nepodařilo získat. Zkontroluj Client ID, Secret a Redirect URL.");
        return;
      }
      sessionStorage.removeItem("scc.kick.pkce");
      saveAccounts({
        ...acc,
        kick: {
          ...acc.kick,
          access: t.access_token,
          ...(t.refresh_token ? { refresh: t.refresh_token } : {}),
          exp: Date.now() + (t.expires_in ?? 3600) * 1000,
        },
      });
      setOk(true);
      setMsg("Kick účet je propojený. Můžeš psát do chatu.");
      setTimeout(() => (location.href = (import.meta.env.BASE_URL as string) || "/"), 1200);
    })().catch(() => setMsg("Přihlášení se nepovedlo."));
  }, []);
  return (
    <div className="flex h-dvh flex-col items-center justify-center gap-4 p-6 text-center">
      <p className={`text-lg font-bold ${ok ? "text-primary" : ""}`}>{msg}</p>
      <Link to="/" className="btn-main inline-flex items-center">
        Zpět do appky
      </Link>
    </div>
  );
}
