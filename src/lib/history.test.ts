import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { clearHistory, loadHistory, saveHistory } from "./history";
import type { ChatMsg } from "./twitch";

const message = (id: string): ChatMsg => ({
  p: "kick",
  id,
  user: "viewer",
  color: "",
  text: id,
  ts: 1,
  mention: false,
});

describe("chat history", () => {
  beforeEach(() => {
    const data = new Map<string, string>();
    vi.stubGlobal("localStorage", {
      getItem: (key: string) => data.get(key) ?? null,
      setItem: (key: string, value: string) => data.set(key, value),
      removeItem: (key: string) => data.delete(key),
    });
    vi.useFakeTimers();
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  it("saves pending updates independently for each profile", () => {
    saveHistory("first", [message("one")]);
    saveHistory("second", [message("two")]);

    vi.advanceTimersByTime(400);

    expect(loadHistory("first").map((m) => m.id)).toEqual(["one"]);
    expect(loadHistory("second").map((m) => m.id)).toEqual(["two"]);
  });

  it("cancels a pending save when history is cleared", () => {
    saveHistory("first", [message("one")]);
    clearHistory("first");

    vi.advanceTimersByTime(400);

    expect(loadHistory("first")).toEqual([]);
  });
});
