import { describe, expect, it } from "vitest";
import { isIgnored, makeDedupe, parseRules } from "./filter";

describe("filter", () => {
  it("ignores a bot only on the platform it is scoped to", () => {
    const r = parseRules("twitch:StreamElements, botrix");
    expect(isIgnored({ p: "twitch", user: "streamelements" }, r)).toBe(true);
    expect(isIgnored({ p: "kick", user: "StreamElements" }, r)).toBe(false);
    expect(isIgnored({ p: "kick", user: "BotRix" }, r)).toBe(true);
  });
  it("drops the same message from the same user on a second platform", () => {
    const d = makeDedupe(8000);
    expect(d({ p: "kick", user: "StreamElements", text: "Follow!", ts: 1000 })).toBe(false);
    expect(d({ p: "twitch", user: "streamelements", text: "follow!", ts: 3000 })).toBe(true);
    expect(d({ p: "twitch", user: "streamelements", text: "follow!", ts: 20000 })).toBe(false);
  });
});
