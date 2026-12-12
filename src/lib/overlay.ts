export type OverlaySearch = {
  c?: string;
  ig?: string;
  cmd?: string;
  fs?: number;
  fade?: number;
  tag?: string;
  max?: number;
  relay?: string;
};

export function parseOverlaySearch(params: URLSearchParams): OverlaySearch {
  const c = params.get("c");
  const ig = params.get("ig");
  const cmd = params.get("cmd");
  const fs = params.get("fs");
  const fade = params.get("fade");
  const tag = params.get("tag");
  const max = params.get("max");
  const relay = params.get("relay");

  return {
    ...(c !== null ? { c } : {}),
    ...(ig !== null ? { ig } : {}),
    ...(cmd !== null ? { cmd } : {}),
    ...(fs !== null ? { fs: Number(fs) || 28 } : {}),
    ...(fade !== null ? { fade: Number(fade) || 0 } : {}),
    ...(tag !== null ? { tag } : {}),
    ...(max !== null ? { max: Number(max) || 30 } : {}),
    ...(relay !== null ? { relay } : {}),
  };
}

export function buildOverlayUrl(
  baseUrl: string,
  isStatic: boolean,
  currentUrl: string,
  params: URLSearchParams,
): string {
  const pageUrl = new URL(isStatic ? baseUrl : "overlay", new URL(baseUrl, currentUrl));
  const search = new URLSearchParams(params);
  if (isStatic) search.set("view", "overlay");
  pageUrl.search = search.toString();
  return pageUrl.href;
}
