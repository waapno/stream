import { createFileRoute } from "@tanstack/react-router";

// Exchanges / refreshes the user's own Kick OAuth tokens (id.kick.com has no browser CORS).
const CORS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "Content-Type",
  "Content-Type": "application/json",
};
const ALLOWED = [
  "grant_type",
  "code",
  "code_verifier",
  "redirect_uri",
  "client_id",
  "client_secret",
  "refresh_token",
];

export const Route = createFileRoute("/api/kick-token")({
  server: {
    handlers: {
      OPTIONS: async () => new Response(null, { headers: CORS }),
      POST: async ({ request }) => {
        const b = (await request.json().catch(() => null)) as Record<string, unknown> | null;
        if (!b || (b["grant_type"] !== "authorization_code" && b["grant_type"] !== "refresh_token"))
          return new Response('{"error":"bad request"}', { status: 400, headers: CORS });
        const form = new URLSearchParams();
        for (const k of ALLOWED) {
          const v = b[k];
          if (typeof v === "string" && v.length < 2000) form.set(k, v);
        }
        const r = await fetch("https://id.kick.com/oauth/token", {
          method: "POST",
          headers: { "Content-Type": "application/x-www-form-urlencoded" },
          body: form,
        });
        return new Response(await r.text(), { status: r.status, headers: CORS });
      },
    },
  },
});
