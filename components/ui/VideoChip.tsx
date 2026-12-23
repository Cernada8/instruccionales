import type { VideoLink } from "@/lib/types";
import { formatTime, thumbnail } from "@/lib/video";
import { Play } from "./icons";

export default function VideoChip({ video: v, onPlay }: { video: VideoLink; onPlay: () => void }) {
  const thumb = thumbnail(v.url);
  const range = v.end ? `${formatTime(v.start)}–${formatTime(v.end)}` : v.start > 0 ? formatTime(v.start) : "";
  return (
    <button
      className="vchip nodrag"
      onClick={(e) => {
        e.stopPropagation();
        onPlay();
      }}
      title={`Ver ${v.label || "vídeo"}${v.start ? ` desde ${formatTime(v.start)}` : ""}`}
    >
      <span className="vchip-thumb" style={thumb ? { backgroundImage: `url(${thumb})` } : undefined}>
        <Play />
      </span>
      <span className="vchip-label">{v.label || "Vídeo"}</span>
      {range && <span className="vchip-time">{range}</span>}
    </button>
  );
}
