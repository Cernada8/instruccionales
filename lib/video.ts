export type VideoProvider = "youtube" | "bilibili" | "vimeo" | "streamable" | "file" | "link";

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

/** Solo se aceptan enlaces http(s): bloquea javascript:, data:, file: y similares. */
export function safeUrl(input: string | null | undefined): string | null {
  if (!input) return null;
  const raw = String(input).trim();
  if (raw.length > 2048) return null;
  try {
    const u = new URL(raw);
    if (u.protocol !== "https:" && u.protocol !== "http:") return null;
    if (u.username || u.password) return null;
    return u.toString();
  } catch {
    return null;
  }
}

const YT_ID = /^[A-Za-z0-9_-]{11}$/;
const BV_ID = /^BV[0-9A-Za-z]{10}$/;
const VIMEO_ID = /^\d{1,12}$/;

export function parseVideo(url: string): ParsedVideo {
  const safe = safeUrl(url);
  if (!safe) return { provider: "link", start: 0 };
  const u = new URL(safe);
  const host = u.hostname.replace(/^www\.|^m\./, "");
  const t = u.searchParams.get("t") || u.searchParams.get("start") || u.hash.replace(/^#t=/, "");
  const start = parseTime(t);

  const isHost = (d: string) => host === d || host.endsWith("." + d);

  if (host === "youtu.be") {
    const id = u.pathname.slice(1).split("/")[0];
    if (YT_ID.test(id)) return { provider: "youtube", id, start };
  }
  if (isHost("youtube.com") || isHost("youtube-nocookie.com")) {
    const id = u.searchParams.get("v") || u.pathname.match(/\/(?:embed|shorts|live)\/([^/?#]+)/)?.[1] || "";
    if (YT_ID.test(id)) return { provider: "youtube", id, start };
  }
  if (isHost("bilibili.com")) {
    const bv = u.pathname.match(/(BV[0-9A-Za-z]+)/)?.[1] ?? "";
    const page = Math.min(999, Math.max(1, parseInt(u.searchParams.get("p") || "1", 10) || 1));
    if (BV_ID.test(bv)) return { provider: "bilibili", id: bv, page, start };
  }
  if (isHost("vimeo.com")) {
    const id = u.pathname.match(/\/(\d+)/)?.[1] ?? "";
    if (VIMEO_ID.test(id)) return { provider: "vimeo", id, start };
  }
  if (host === "streamable.com") {
    const id = u.pathname.match(/^\/(?:[eos]\/)?([a-z0-9]{4,12})\/?$/i)?.[1];
    if (id) return { provider: "streamable", id, start };
  }
  if (/\.(mp4|webm|mov|m4v)$/i.test(u.pathname)) return { provider: "file", start };
  return { provider: "link", start };
}

export function embedUrl(url: string, startOverride?: number): string | null {
  const p = parseVideo(url);
  const start = Math.max(0, Math.min(86400 * 2, Math.floor(startOverride ?? p.start) || 0));
  switch (p.provider) {
    case "youtube":
      return `https://www.youtube-nocookie.com/embed/${p.id}?autoplay=1&rel=0&playsinline=1&enablejsapi=1&start=${start}`;
    case "bilibili":
      return `https://player.bilibili.com/player.html?bvid=${p.id}&p=${p.page ?? 1}&t=${start}&autoplay=1&high_quality=1&danmaku=0`;
    case "vimeo":
      return `https://player.vimeo.com/video/${p.id}?autoplay=1#t=${start}s`;
    case "streamable":
      return `https://streamable.com/e/${p.id}?autoplay=1${start ? `&t=${start}` : ""}`;
    case "file":
      return safeUrl(url);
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
  streamable: "Streamable",
  file: "Vídeo",
  link: "Enlace",
};

/** Enlace a la web original que ya lleva el minuto (para exportar y abrir fuera). */
export function urlAt(url: string, start: number): string {
  const p = parseVideo(url);
  const safe = safeUrl(url) ?? url;
  if (!start || p.provider === "link" || p.provider === "file") return safe;
  const u = new URL(safe);
  if (p.provider === "vimeo") u.hash = `t=${start}s`;
  else {
    u.searchParams.delete("start");
    u.searchParams.set("t", String(start));
  }
  return u.toString();
}
