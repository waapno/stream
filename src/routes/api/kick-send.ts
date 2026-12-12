import { createFileRoute } from "@tanstack/react-router";

// Posts a chat message with the caller's own Kick token (api.kick.com blocks browser CORS).
const CORS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "Content-Type",
  "Content-Type": "application/json",
};

export const Route = createFileRoute("/api/kick-send")({
  server: {
    handlers: {
      OPTIONS: async () => new Response(null, { headers: CORS }),
      POST: async ({ request }) => {
        const b = (await request.json().catch(() => null)) as {
          token?: unknown;
          broadcaster_user_id?: unknown;
          content?: unknown;
        } | null;
        const token = typeof b?.token === "string" ? b.token : "",
          uid = Number(b?.broadcaster_user_id),
          content = typeof b?.content === "string" ? b.content.trim() : "";
        if (!token || !Number.isInteger(uid) || uid <= 0 || !content || content.length > 500)
          return new Response('{"error":"bad request"}', { status: 400, headers: CORS });
        const r = await fetch("https://api.kick.com/public/v1/chat", {
          method: "POST",
          headers: {
            Authorization: `Bearer ${token}`,
            "Content-Type": "application/json",
            Accept: "application/json",
          },
          body: JSON.stringify({ broadcaster_user_id: uid, content, type: "user" }),
        });
        return new Response(await r.text(), { status: r.status, headers: CORS });
      },
    },
  },
});
