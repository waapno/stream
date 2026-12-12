// Static (GitHub Pages) entry: same chat console, no server. Kick + YouTube go through VITE_RELAY_URL.
import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { SecureChatConsole } from "@/components/SecureChatConsole";
import { ChatOverlay } from "@/components/ChatOverlay";
import { KickAuthCallback } from "@/components/KickAuthCallback";
import { parseOverlaySearch } from "@/lib/overlay";
import "@/styles.css";

const params = new URLSearchParams(location.search);
const isKickCallback = params.has("code") || params.has("error") || params.has("error_description");
const isOverlay = params.get("view") === "overlay";

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    {isKickCallback ? (
      <KickAuthCallback />
    ) : isOverlay ? (
      <ChatOverlay search={parseOverlaySearch(params)} />
    ) : (
      <SecureChatConsole />
    )}
  </StrictMode>,
);
