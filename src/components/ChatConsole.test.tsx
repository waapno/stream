import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ChatConsole } from "./ChatConsole";
import { DEFAULT_PREFS, STORE } from "@/lib/profiles";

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
  vi.useRealTimers();
  if (fullscreenEnabled) Object.defineProperty(document, "fullscreenEnabled", fullscreenEnabled);
  else Reflect.deleteProperty(document, "fullscreenEnabled");
  if (requestFullscreen)
    Object.defineProperty(document.documentElement, "requestFullscreen", requestFullscreen);
  else Reflect.deleteProperty(document.documentElement, "requestFullscreen");
  vi.unstubAllGlobals();
});

describe("ChatConsole auto-hide panels", () => {
  it("hides both panels without reveal handles and shows them on interaction", () => {
    vi.useFakeTimers();
    render(<ChatConsole />);

    act(() => {
      vi.advanceTimersByTime(3600);
    });

    expect(screen.queryByRole("button", { name: "Zobrazit horní panel" })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Zobrazit spodní panel" })).not.toBeInTheDocument();
    expect(document.querySelector(".chat-bottom-panel")).toHaveAttribute("data-visible", "false");

    fireEvent.pointerMove(window);

    expect(document.querySelector(".chat-bottom-panel")).toHaveAttribute("data-visible", "true");
    expect(document.querySelector(".chat-topbar")).toHaveAttribute("data-visible", "true");
  });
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

  describe("ChatConsole shortcuts and custom commands", () => {
    it("keeps the top shortcut palette available independently of the bottom dock", async () => {
      const state = {
        active: "live",
        relay: "",
        profiles: [
          {
            id: "live",
            name: "Live",
            chats: [],
            prefs: {
              ...DEFAULT_PREFS,
              quickCommands: [{ label: "Upozornění", command: "!notice" }],
            },
          },
        ],
      };
      vi.stubGlobal("localStorage", {
        getItem: (key: string) => (key === STORE ? JSON.stringify(state) : null),
        setItem: vi.fn(),
        removeItem: vi.fn(),
        clear: vi.fn(),
      });

      render(<ChatConsole />);
      fireEvent.click(await screen.findByRole("button", { name: "Zkratky" }));
      expect(screen.getByRole("navigation", { name: "Rychlé zkratky" })).toBeInTheDocument();

      fireEvent.click(screen.getByRole("button", { name: "Nastavení" }));
      expect(await screen.findByDisplayValue("Upozornění")).toBeInTheDocument();
      expect(screen.getByRole("combobox", { name: "Cíl NOALBS příkazů" })).toHaveValue("");
      fireEvent.click(screen.getByRole("button", { name: "Zobrazovat stálou lištu dole" }));
      expect(screen.getByRole("button", { name: "Zobrazovat stálou lištu dole" })).toHaveAttribute(
        "aria-pressed",
        "false",
      );
      expect(screen.getByRole("navigation", { name: "Rychlé zkratky" })).toBeInTheDocument();

      fireEvent.click(screen.getByRole("button", { name: "Zavřít" }));
      fireEvent.click(screen.getByRole("button", { name: "Control panel" }));
      expect(screen.getByRole("heading", { name: "Follows a aktivita" })).toBeInTheDocument();
      expect(screen.getByTitle("StreamElements — aktivita a follows")).toHaveAttribute(
        "src",
        "https://streamelements.com/dashboard/activity",
      );
    });
  });
});
