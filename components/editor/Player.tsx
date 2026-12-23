"use client";
import { useCallback, useEffect, useRef, useState } from "react";
import { motion } from "motion/react";
import type { VideoLink } from "@/lib/types";
import { embedUrl, formatTime, parseTime, parseVideo, providerName, safeUrl, urlAt } from "@/lib/video";
import { Close, Expand, Link_, Loop, Plus, Shrink } from "@/components/ui/icons";

interface Props {
  video: VideoLink;
  onClose: () => void;
  /** si se puede editar: ajustar inicio y fin del clip */
  onChange?: (patch: Partial<VideoLink>) => void;
  /** crea un nodo con el vídeo en este segundo */
  onCapture?: (at: number) => void;
}

const YT = "https://www.youtube-nocookie.com";
const SPEEDS = [0.5, 0.75, 1];

export default function Player({ video, onClose, onChange, onCapture }: Props) {
  const [big, setBig] = useState(false);
  const p = parseVideo(video.url);
  const live = p.provider === "youtube" || p.provider === "file";
  // YouTube y los .mp4 se controlan sin recargar; los demás reproductores solo entienden el minuto de la dirección
  const [reloadAt, setReloadAt] = useState(video.start);
  const src = embedUrl(video.url, live ? undefined : reloadAt);
  const firstSrc = useRef(embedUrl(video.url, video.start));
  const frame = useRef<HTMLIFrameElement>(null);
  const media = useRef<HTMLVideoElement>(null);
  const [now, setNow] = useState<number | null>(null);
  const [speed, setSpeed] = useState(1);
  const [loop, setLoop] = useState(Boolean(video.end));
  const clip = useRef({ start: video.start, end: video.end, loop });
  clip.current = { start: video.start, end: video.end, loop };
  const lastSeek = useRef(0);

  const yt = useCallback((func: string, args: unknown[] = []) => frame.current?.contentWindow?.postMessage(JSON.stringify({ event: "command", func, args }), YT), []);
  const seek = useCallback(
    (t: number) => {
      if (media.current) media.current.currentTime = t;
      else yt("seekTo", [t, true]);
    },
    [yt],
  );
  const tick = useCallback(
    (t: number) => {
      setNow(t);
      const c = clip.current;
      if (c.loop && c.end && c.end > c.start && t >= c.end && Date.now() - lastSeek.current > 600) {
        lastSeek.current = Date.now();
        seek(c.start);
      }
    },
    [seek],
  );

  useEffect(() => {
    if (p.provider !== "youtube") return;
    let heard = false;
    const hello = setInterval(() => {
      if (heard) return clearInterval(hello);
      frame.current?.contentWindow?.postMessage(JSON.stringify({ event: "listening", id: 1, channel: "widget" }), YT);
    }, 400);
    const onMsg = (e: MessageEvent) => {
      if (e.origin !== YT || e.source !== frame.current?.contentWindow || typeof e.data !== "string") return;
      try {
        const t = JSON.parse(e.data)?.info?.currentTime;
        heard = true;
        if (typeof t === "number") tick(t);
      } catch {
        /* no es un mensaje del reproductor */
      }
    };
    window.addEventListener("message", onMsg);
    return () => {
      clearInterval(hello);
      window.removeEventListener("message", onMsg);
    };
  }, [p.provider, tick]);

  useEffect(() => {
    if (media.current) media.current.playbackRate = speed;
    else if (p.provider === "youtube") yt("setPlaybackRate", [speed]);
  }, [speed, p.provider, yt]);

  // al ajustar el minuto a mano, espera a que termines de pulsar antes de recargar
  useEffect(() => {
    if (live) return;
    const t = setTimeout(() => setReloadAt(video.start), 700);
    return () => clearTimeout(t);
  }, [video.start, live]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && !document.querySelector("dialog[open]") && onClose();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  const href = safeUrl(video.url) && urlAt(video.url, video.start);
  const nudge = (d: number) => onChange?.({ start: Math.max(0, video.start + d) });
  const known = now !== null;

  return (
    <motion.section
      className={`player hud-panel ${big ? "is-big" : ""}`}
      initial={{ opacity: 0, y: 24 }}
      animate={{ opacity: 1, y: 0 }}
      exit={{ opacity: 0, y: 16 }}
      transition={{ type: "spring", stiffness: 260, damping: 28 }}
      aria-label="Reproductor de vídeo"
      onKeyDown={(e) => e.key !== "Escape" && e.stopPropagation()}
    >
      <div className="player-bar">
        <h3>{video.label || providerName[p.provider]}</h3>
        {href && (
          <a className="btn icon ghost" href={href} target="_blank" rel="noopener noreferrer" title="Abrir en su web" aria-label="Abrir el vídeo en su web">
            <Link_ />
          </a>
        )}
        <button className="btn icon ghost" onClick={() => setBig(!big)} aria-label={big ? "Reducir reproductor" : "Ampliar reproductor"}>
          {big ? <Shrink /> : <Expand />}
        </button>
        <button className="btn icon ghost" onClick={onClose} aria-label="Cerrar reproductor">
          <Close />
        </button>
      </div>
      <div className="player-frame">
        {src && p.provider === "file" ? (
          <video
            ref={media}
            src={src}
            controls
            autoPlay
            playsInline
            onLoadedMetadata={(e) => (e.currentTarget.currentTime = video.start)}
            onTimeUpdate={(e) => tick(e.currentTarget.currentTime)}
          />
        ) : src ? (
          <iframe
            ref={frame}
            key={live ? "live" : src}
            src={live ? firstSrc.current! : src}
            title={video.label || "Vídeo"}
            allow="autoplay; encrypted-media; picture-in-picture; fullscreen"
            allowFullScreen
            referrerPolicy="strict-origin-when-cross-origin"
            sandbox="allow-scripts allow-same-origin allow-presentation allow-popups allow-popups-to-escape-sandbox"
          />
        ) : (
          <div className="player-fallback">
            <div>
              <p>Este enlace no se puede ver aquí dentro.</p>
              {href && (
                <a className="btn" href={href} target="_blank" rel="noopener noreferrer">
                  Abrir en una pestaña nueva
                </a>
              )}
            </div>
          </div>
        )}
      </div>

      {src && live && (
        <div className="player-tools">
          <div className="speeds" role="group" aria-label="Velocidad">
            {SPEEDS.map((s) => (
              <button key={s} aria-pressed={speed === s} onClick={() => setSpeed(s)}>
                {s === 1 ? "1×" : `${String(s).replace(".", ",")}×`}
              </button>
            ))}
          </div>
          <button className="btn ghost" onClick={() => seek(video.start)}>
            Desde {formatTime(video.start)}
          </button>
          {video.end && (
            <button className="btn ghost" aria-pressed={loop} onClick={() => setLoop(!loop)} title="Repetir el clip en bucle">
              <Loop /> Bucle
            </button>
          )}
          {onChange && (
            <>
              <button className="btn ghost" disabled={!known} onClick={() => onChange({ start: Math.floor(now!), ...(video.end && video.end <= now! ? { end: undefined } : {}) })}>
                Empieza aquí
              </button>
              <button
                className="btn ghost"
                disabled={!known || now! <= video.start + 1}
                onClick={() => {
                  onChange({ end: Math.ceil(now!) });
                  setLoop(true);
                }}
              >
                Acaba aquí
              </button>
            </>
          )}
          {onCapture && (
            <button className="btn" disabled={!known} onClick={() => onCapture(Math.floor(now!))} title="Crea un nodo dentro del seleccionado con el vídeo en este momento">
              <Plus /> Nodo en {known ? formatTime(now!) : "…"}
            </button>
          )}
        </div>
      )}
      {src && !live && onChange && (
        <div className="player-tools">
          <span className="player-label">Empieza en</span>
          {[-10, -1].map((d) => (
            <button key={d} className="btn ghost" onClick={() => nudge(d)} disabled={video.start === 0} aria-label={`${-d} segundos antes`}>
              −{-d}
            </button>
          ))}
          <input
            key={video.start}
            className="input time-input"
            defaultValue={formatTime(video.start)}
            aria-label="Minuto de inicio"
            onBlur={(e) => onChange({ start: parseTime(e.target.value) })}
            onKeyDown={(e) => e.key === "Enter" && e.currentTarget.blur()}
          />
          {[1, 10].map((d) => (
            <button key={d} className="btn ghost" onClick={() => nudge(d)} aria-label={`${d} segundos después`}>
              +{d}
            </button>
          ))}
          <small>{providerName[p.provider]} no deja leer por dónde va el vídeo: ajusta el minuto aquí.</small>
        </div>
      )}
    </motion.section>
  );
}
