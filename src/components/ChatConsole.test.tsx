import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ChatConsole } from "./ChatConsole";

const fullscreenEnabled = Object.getOwnPropertyDescriptor(document, "fullscreenEnabled");
const requestFullscreen = Object.getOwnPropertyDescriptor(
  document.documentElement,
  "requestFullscreen",
);

beforeEach(() => {
  vi.stubGlobal("localStorage", {
    getItem: () => null,
    setItem: vi.fn(),
    removeItem: vi.fn(),
    clear: vi.fn(),
  });
});

afterEach(() => {
  if (fullscreenEnabled) Object.defineProperty(document, "fullscreenEnabled", fullscreenEnabled);
  else Reflect.deleteProperty(document, "fullscreenEnabled");
  if (requestFullscreen)
    Object.defineProperty(document.documentElement, "requestFullscreen", requestFullscreen);
  else Reflect.deleteProperty(document.documentElement, "requestFullscreen");
  vi.unstubAllGlobals();
});

describe("ChatConsole fullscreen setting", () => {
  it("requests browser fullscreen with hidden navigation UI", async () => {
    const request = vi.fn().mockResolvedValue(undefined);
    Object.defineProperty(document, "fullscreenEnabled", { configurable: true, value: true });
    Object.defineProperty(document.documentElement, "requestFullscreen", {
      configurable: true,
      value: request,
    });

    render(<ChatConsole />);
    fireEvent.click(screen.getByRole("button", { name: "Nastavení" }));
    fireEvent.click(await screen.findByRole("button", { name: "Zapnout celou obrazovku" }));

    await waitFor(() => {
      expect(request).toHaveBeenCalledWith({ navigationUI: "hide" });
    });
  });
});
