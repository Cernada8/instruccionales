export type VideoProvider = "youtube" | "bilibili" | "vimeo" | "file" | "link";

export interface ParsedVideo {
  provider: VideoProvider;
  id?: string;
  /** página 'p' de Bilibili (instruccionales con varias partes) */
  page?: number;
  start: number;
}

/** "1:02:03" | "2:15" | "135" | "2m15s" -> segundos */
export function parseTime(input: string | null | undefined): number {
  if (!input) return 0;
  const s = String(input).trim();
  if (/^\d+$/.test(s)) return parseInt(s, 10);
  const hms = s.match(/^(?:(\d+)h)?(?:(\d+)m)?(?:(\d+)s)?$/i);
  if (hms && (hms[1] || hms[2] || hms[3])) {
    return (+(hms[1] || 0)) * 3600 + (+(hms[2] || 0)) * 60 + +(hms[3] || 0);
  }
  const parts = s.split(":").map((p) => parseInt(p, 10));
  if (parts.some(isNaN)) return 0;
  return parts.reduce((acc, p) => acc * 60 + p, 0);
}

export function formatTime(sec: number): string {
  const s = Math.max(0, Math.floor(sec));
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const r = s % 60;
  const pad = (n: number) => String(n).padStart(2, "0");
  return h > 0 ? `${h}:${pad(m)}:${pad(r)}` : `${m}:${pad(r)}`;
}

export function parseVideo(url: string): ParsedVideo {
  let u: URL;
  try {
    u = new URL(url.trim());
  } catch {
    return { provider: "link", start: 0 };
  }
  const host = u.hostname.replace(/^www\.|^m\./, "");
  const t = u.searchParams.get("t") || u.searchParams.get("start") || u.hash.replace(/^#t=/, "");
  const start = parseTime(t);

  if (host === "youtu.be") return { provider: "youtube", id: u.pathname.slice(1), start };
  if (host.endsWith("youtube.com")) {
    const id =
      u.searchParams.get("v") ||
      u.pathname.match(/\/(?:embed|shorts|live)\/([\w-]{6,})/)?.[1] ||
      undefined;
    if (id) return { provider: "youtube", id, start };
  }
  if (host.endsWith("bilibili.com") || host === "b23.tv") {
    const bv = u.pathname.match(/(BV[\w]+)/)?.[1];
    const page = parseInt(u.searchParams.get("p") || "1", 10) || 1;
    if (bv) return { provider: "bilibili", id: bv, page, start };
  }
  if (host.endsWith("vimeo.com")) {
    const id = u.pathname.match(/\/(\d+)/)?.[1];
    if (id) return { provider: "vimeo", id, start };
  }
  if (/\.(mp4|webm|mov|m4v)$/i.test(u.pathname)) return { provider: "file", start };
  return { provider: "link", start };
}

export function embedUrl(url: string, startOverride?: number): string | null {
  const p = parseVideo(url);
  const start = Math.floor(startOverride ?? p.start);
  switch (p.provider) {
    case "youtube":
      return `https://www.youtube-nocookie.com/embed/${p.id}?autoplay=1&rel=0&modestbranding=1&start=${start}`;
    case "bilibili":
      return `https://player.bilibili.com/player.html?bvid=${p.id}&p=${p.page ?? 1}&t=${start}&autoplay=1&high_quality=1&danmaku=0`;
    case "vimeo":
      return `https://player.vimeo.com/video/${p.id}?autoplay=1#t=${start}s`;
    case "file":
      return url;
    default:
      return null;
  }
}

export function thumbnail(url: string): string | null {
  const p = parseVideo(url);
  if (p.provider === "youtube") return `https://i.ytimg.com/vi/${p.id}/mqdefault.jpg`;
  return null;
}

export const providerName: Record<VideoProvider, string> = {
  youtube: "YouTube",
  bilibili: "Bilibili",
  vimeo: "Vimeo",
  file: "Vídeo",
  link: "Enlace",
};
