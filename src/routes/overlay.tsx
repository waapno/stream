import { createFileRoute } from "@tanstack/react-router";
import { ChatOverlay } from "@/components/ChatOverlay";
import { type OverlaySearch } from "@/lib/overlay";

export const Route = createFileRoute("/overlay")({
  validateSearch: (s: Record<string, unknown>): OverlaySearch => ({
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

function Overlay() {
  const q = Route.useSearch();
  return <ChatOverlay search={q} />;
}
