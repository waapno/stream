// Static (GitHub Pages) entry: same chat console, no server. Kick + YouTube go through VITE_RELAY_URL.
import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { ChatConsole } from "@/components/ChatConsole";
import { KickAuthCallback } from "@/components/KickAuthCallback";
import "@/styles.css";

const params = new URLSearchParams(location.search);
const isKickCallback = params.has("code") || params.has("error") || params.has("error_description");

createRoot(document.getElementById("root")!).render(
  <StrictMode>{isKickCallback ? <KickAuthCallback /> : <ChatConsole />}</StrictMode>,
);
