import { afterEach, describe, expect, it, vi } from "vitest";
import worker from "../../cloudflare/worker";

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("Kick chat relay", () => {
  it("forwards valid messages to Kick's public chat API", async () => {
    const fetchMock = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      expect(String(input)).toBe("https://api.kick.com/public/v1/chat");
      expect(init?.method).toBe("POST");
      expect(init?.headers).toEqual({
        Authorization: "Bearer test-token",
        "Content-Type": "application/json",
        Accept: "application/json",
      });
      expect(JSON.parse(String(init?.body))).toEqual({
        broadcaster_user_id: 123,
        content: "hello",
        type: "user",
      });
      return new Response(JSON.stringify({ data: { is_sent: true } }), {
        status: 200,
        headers: { "Content-Type": "application/json" },
      });
    });
    vi.stubGlobal("fetch", fetchMock);

    const response = await worker.fetch(
      new Request("https://relay.example/api/kick-send", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          token: "test-token",
          broadcaster_user_id: 123,
          content: "hello",
        }),
      }),
    );

    expect(response.status).toBe(200);
    expect(response.headers.get("Access-Control-Allow-Origin")).toBe("*");
    await expect(response.json()).resolves.toEqual({ data: { is_sent: true } });
    expect(fetchMock).toHaveBeenCalledOnce();
  });

  it("rejects invalid messages without contacting Kick", async () => {
    const fetchMock = vi.fn();
    vi.stubGlobal("fetch", fetchMock);

    const response = await worker.fetch(
      new Request("https://relay.example/api/kick-send", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          token: "test-token",
          broadcaster_user_id: 0,
          content: "hello",
        }),
      }),
    );

    expect(response.status).toBe(400);
    expect(fetchMock).not.toHaveBeenCalled();
  });
});
