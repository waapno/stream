import { afterEach, describe, expect, it, vi } from "vitest";
import worker from "../../cloudflare/worker";

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("Kick token relay", () => {
  it("forwards valid authorization-code exchanges to Kick", async () => {
    const fetchMock = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      expect(String(input)).toBe("https://id.kick.com/oauth/token");
      expect(init?.method).toBe("POST");
      const form = new URLSearchParams(String(init?.body));
      expect(form.get("grant_type")).toBe("authorization_code");
      expect(form.get("code")).toBe("test-code");
      expect(form.get("client_secret")).toBe("test-secret");
      return new Response(JSON.stringify({ access_token: "test-access-token" }), {
        status: 200,
        headers: { "Content-Type": "application/json" },
      });
    });
    vi.stubGlobal("fetch", fetchMock);

    const response = await worker.fetch(
      new Request("https://relay.example/api/kick-token", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          grant_type: "authorization_code",
          code: "test-code",
          code_verifier: "test-verifier",
          redirect_uri: "https://app.example/",
          client_id: "test-client",
          client_secret: "test-secret",
        }),
      }),
    );

    expect(response.status).toBe(200);
    expect(response.headers.get("Access-Control-Allow-Origin")).toBe("*");
    expect(response.headers.get("Access-Control-Allow-Methods")).toContain("POST");
    expect(response.headers.get("Cache-Control")).toBe("no-store");
    await expect(response.json()).resolves.toEqual({ access_token: "test-access-token" });
    expect(fetchMock).toHaveBeenCalledOnce();
  });

  it("rejects incomplete token requests without contacting Kick", async () => {
    const fetchMock = vi.fn();
    vi.stubGlobal("fetch", fetchMock);

    const response = await worker.fetch(
      new Request("https://relay.example/api/kick-token", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ grant_type: "authorization_code" }),
      }),
    );

    expect(response.status).toBe(400);
    expect(fetchMock).not.toHaveBeenCalled();
  });
});
