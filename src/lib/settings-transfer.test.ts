import { describe, expect, it } from "vitest";
import { createSettingsExport, parseSettingsExport } from "./settings-transfer";
import { DEFAULT_PREFS, type State } from "./profiles";
import type { Accounts } from "./send";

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

const accounts: Accounts = {
  twitch: { token: "twitch-token-secret", login: "streamer" },
  kick: {
    clientId: "kick-client-id",
    clientSecret: "kick-client-secret",
    access: "kick-access-token",
    refresh: "kick-refresh-token",
  },
};

describe("encrypted settings transfer", () => {
  it("omits authorization unless it is explicitly included", async () => {
    const exported = await createSettingsExport(state);
    const imported = await parseSettingsExport(exported, false);

    expect(exported).not.toContain("kick-client-secret");
    expect(exported).not.toContain("twitch-token-secret");
    expect(imported).toEqual({ state, hasAuth: false });
  });

  it("encrypts authorization and restores it with the passphrase", async () => {
    const passphrase = "a-private-passphrase";
    const exported = await createSettingsExport(state, accounts, passphrase);

    expect(exported).not.toContain("kick-client-secret");
    expect(exported).not.toContain("kick-access-token");
    expect(exported).not.toContain("twitch-token-secret");
    await expect(parseSettingsExport(exported, true, passphrase)).resolves.toEqual({
      state,
      hasAuth: true,
      accounts,
    });
  });

  it("rejects short passphrases and malformed encrypted envelopes", async () => {
    await expect(createSettingsExport(state, accounts, "too-short")).rejects.toThrow(
      "alespoň 12 znaků",
    );

    const exported = await createSettingsExport(state, accounts, "a-private-passphrase");
    const bundle = JSON.parse(exported) as {
      auth: { salt: string };
    };
    bundle.auth.salt = "invalid";

    await expect(
      parseSettingsExport(JSON.stringify(bundle), true, "a-private-passphrase"),
    ).rejects.toThrow("poškozená nebo nepodporovaná");
  });

  it("rejects a wrong passphrase and leaves opted-out imports without auth", async () => {
    const exported = await createSettingsExport(state, accounts, "a-private-passphrase");

    await expect(parseSettingsExport(exported, true, "wrong-passphrase")).rejects.toThrow(
      "Heslo nesouhlasí",
    );
    await expect(parseSettingsExport(exported, false)).resolves.toEqual({
      state,
      hasAuth: true,
    });
  });

  it("continues to import older unencrypted settings bundles", async () => {
    const legacy = JSON.stringify({
      format: "stream-chat-settings",
      version: 1,
      state: {
        ...state,
        profiles: state.profiles.map(({ prefs, ...profile }) => {
          const {
            showFlashlightShortcut: _flashlight,
            showShortcuts: _showShortcuts,
            quickCommands: _quickCommands,
            sendTarget: _sendTarget,
            commandTarget: _commandTarget,
            showStreamPreview: _showStreamPreview,
            ...oldPrefs
          } = prefs;
          return { ...profile, prefs: oldPrefs };
        }),
      },
    });

    const imported = await parseSettingsExport(legacy, true);

    expect(imported.hasAuth).toBe(false);
    expect(imported.state.profiles[0]?.prefs.showFlashlightShortcut).toBe(false);
    expect(imported.state.profiles[0]?.prefs.showShortcuts).toBe(true);
    expect(imported.state.profiles[0]?.prefs.quickCommands).toEqual([]);
    expect(imported.state.profiles[0]?.prefs.sendTarget).toBe("");
    expect(imported.state.profiles[0]?.prefs.commandTarget).toBe("");
    expect(imported.state.profiles[0]?.prefs.showStreamPreview).toBe(false);
  });
});
