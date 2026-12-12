import { describe, expect, it } from "vitest";
import { buildOverlayUrl, parseOverlaySearch } from "./overlay";

describe("overlay URL", () => {
  it("uses the app root and overlay query for static project sites", () => {
    const params = new URLSearchParams({ c: "kick:waapno:1:2", fs: "28" });

    expect(buildOverlayUrl("./", true, "https://waapno.siphcf.eu/stream/", params)).toBe(
      "https://waapno.siphcf.eu/stream/?c=kick%3Awaapno%3A1%3A2&fs=28&view=overlay",
    );
  });

  it("uses the route path for server builds", () => {
    expect(
      buildOverlayUrl("/", false, "https://stream.example/", new URLSearchParams("c=twitch%3Ax")),
    ).toBe("https://stream.example/overlay?c=twitch%3Ax");
  });

  it("parses overlay query settings", () => {
    expect(parseOverlaySearch(new URLSearchParams("c=twitch%3Ax&fs=36&cmd=1"))).toEqual({
      c: "twitch:x",
      fs: 36,
      cmd: "1",
    });
  });
});
