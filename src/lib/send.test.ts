import { describe, expect, it } from "vitest";
import { getKickRedirect } from "./send";

describe("Kick OAuth redirect URL", () => {
  it("returns the application root for the static GitHub Pages build", () => {
    expect(getKickRedirect("./", true, "https://waapno.github.io/stream/?code=abc")).toBe(
      "https://waapno.github.io/stream/",
    );
  });

  it("returns the callback route for the server build", () => {
    expect(getKickRedirect("/", false, "https://stream.example/")).toBe(
      "https://stream.example/kick-auth",
    );
  });
});
