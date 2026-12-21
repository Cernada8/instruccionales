"use client";
import { useEffect, useState } from "react";
import { motion } from "motion/react";
import type { VideoLink } from "@/lib/types";
import { embedUrl, formatTime, parseVideo, providerName } from "@/lib/video";
import { Close, Expand, Link_, Shrink } from "@/components/ui/icons";

export default function Player({ video, onClose }: { video: VideoLink; onClose: () => void }) {
  const [big, setBig] = useState(false);
  const src = embedUrl(video.url, video.start);
  const p = parseVideo(video.url);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  return (
    <motion.section
      key={video.id + video.start}
      className={`player hud-panel ${big ? "is-big" : ""}`}
      initial={{ opacity: 0, y: 24, scale: 0.97 }}
      animate={{ opacity: 1, y: 0, scale: 1 }}
      transition={{ type: "spring", stiffness: 260, damping: 26 }}
      aria-label="Reproductor de vídeo"
    >
      <div className="player-bar">
        <h3>{video.label || providerName[p.provider]}</h3>
        {video.start > 0 && <span className="time">desde {formatTime(video.start)}</span>}
        <a className="btn icon ghost" href={video.url} target="_blank" rel="noreferrer" title="Abrir en su web" aria-label="Abrir el vídeo en su web">
          <Link_ />
        </a>
        <button className="btn icon ghost" onClick={() => setBig(!big)} aria-label={big ? "Reducir reproductor" : "Ampliar reproductor"}>
          {big ? <Shrink /> : <Expand />}
        </button>
        <button className="btn icon ghost" onClick={onClose} aria-label="Cerrar reproductor">
          <Close />
        </button>
      </div>
      <div className="player-frame">
        {src && p.provider === "file" ? (
          <video src={src} controls autoPlay onLoadedMetadata={(e) => (e.currentTarget.currentTime = video.start)} />
        ) : src ? (
          <iframe src={src} title={video.label || "Vídeo"} allow="autoplay; encrypted-media; picture-in-picture; fullscreen" allowFullScreen />
        ) : (
          <div className="player-fallback">
            <div>
              <p>Este enlace no se puede incrustar.</p>
              <a className="btn" href={video.url} target="_blank" rel="noreferrer">
                Abrir en una pestaña nueva
              </a>
            </div>
          </div>
        )}
      </div>
    </motion.section>
  );
}
