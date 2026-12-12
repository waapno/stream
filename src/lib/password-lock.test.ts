import { describe, expect, it } from "vitest";
import { createPasswordRecord, parsePasswordRecord, verifyPassword } from "./password-lock";

describe("password lock", () => {
  it("parses JSONBin records and verifies correct and incorrect passwords", async () => {
    const record = await createPasswordRecord("a-long-test-passphrase");
    const parsed = parsePasswordRecord({ record });

    await expect(verifyPassword("a-long-test-passphrase", parsed)).resolves.toBe(true);
    await expect(verifyPassword("a-different-passphrase", parsed)).resolves.toBe(false);
  });

  it("rejects malformed or excessively expensive password records", () => {
    expect(() =>
      parsePasswordRecord({
        record: {
          version: 1,
          algorithm: "PBKDF2-SHA256",
          iterations: 50_000_000,
          salt: "00".repeat(16),
          hash: "00".repeat(32),
        },
      }),
    ).toThrow("Záznam hesla v JSONBin má neplatný formát.");
  });
});
