import { createFileRoute } from "@tanstack/react-router";
import { KickAuthCallback } from "@/components/KickAuthCallback";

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
  component: KickAuthCallback,
});
