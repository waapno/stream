import { describe, expect, it } from "vitest";
import {
  DEFAULT_PREFS,
  parseSettingsBundle,
  serializeSettingsBundle,
  type State,
} from "./profiles";

const state: State = {
  active: "live",
  relay: "https://relay.example",
  profiles: [
    {
      id: "live",
      name: "Live",
      chats: ["kick:streamer:1:2"],
      prefs: { ...DEFAULT_PREFS, keywords: "sub, donate" },
    },
  ],
};

describe("settings transfer", () => {
  it("round-trips profiles and relay settings", () => {
    expect(parseSettingsBundle(serializeSettingsBundle(state))).toEqual(state);
  });

  it("round-trips shortcut visibility, custom commands, routing and stream preview", () => {
    const updatedState: State = {
      ...state,
      profiles: [
        {
          ...state.profiles[0]!,
          prefs: {
            ...state.profiles[0]!.prefs,
            showShortcuts: false,
            quickCommands: [{ label: "Upozornění", command: "!notice" }],
            sendTarget: "kick:streamer:1:2",
            commandTarget: "kick:streamer:1:2",
            showStreamPreview: true,
          },
        },
      ],
    };

    expect(parseSettingsBundle(serializeSettingsBundle(updatedState))).toEqual(updatedState);
  });

  it("exports only profile settings, never account credentials", () => {
    const withExtraCredentials = {
      ...state,
      accounts: { kick: { clientSecret: "test-secret", access: "test-token" } },
    } as State;

    const bundle = serializeSettingsBundle(withExtraCredentials);

    expect(bundle).not.toContain("test-secret");
    expect(bundle).not.toContain("test-token");
    expect(JSON.parse(bundle).state.profiles[0].name).toBe("Live");
  });

  it("rejects malformed or unsupported import files", () => {
    expect(() => parseSettingsBundle("not json")).toThrow("platný formát JSON");
    expect(() => parseSettingsBundle('{"format":"other","version":1}')).toThrow(
      "podporovaný export",
    );
  });

  it("rejects executable URLs in imported links", () => {
    const profile = state.profiles[0];
    if (!profile) throw new Error("Missing test profile");
    const unsafe: State = {
      ...state,
      profiles: [
        {
          ...profile,
          prefs: {
            ...profile.prefs,
            overlays: [{ label: "unsafe", url: "javascript:alert(1)" }],
          },
        },
      ],
    };

    expect(() => parseSettingsBundle(serializeSettingsBundle(unsafe))).toThrow(
      "neplatné předvolby",
    );
  });
});
