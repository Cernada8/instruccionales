"use client";
import { memo } from "react";
import VideoChip from "@/components/ui/VideoChip";
import { tagColor, TAGS } from "@/lib/categories";
import { MASTERY_LABEL } from "@/lib/study";
import { isStepList, stepsOf } from "@/lib/tree";
import type { NodeTag, TreeNode } from "@/lib/types";
import { useEditor } from "./context";

export function Tag({ tag }: { tag: NodeTag }) {
  if (tag === "none") return null;
  return (
    <span className="hnode-tag" style={{ ["--t" as string]: tagColor(tag) }}>
      {TAGS.find((t) => t.id === tag)!.label}
    </span>
  );
}

export function Mastery({ level }: { level: number }) {
  if (!level) return null;
  return (
    <span className="mastery" role="img" aria-label={MASTERY_LABEL[level]} title={MASTERY_LABEL[level]}>
      {[1, 2, 3].map((i) => (
        <i key={i} className={i <= level ? "on" : ""} />
      ))}
    </span>
  );
}

const MAX_STEPS = 12;
const MAX_VIDEOS = 3;

/** Notas, vídeos y conexiones de un nodo: igual en el mapa y en la lista. */
export const NodeBody = memo(function NodeBody({ node, full }: { node: TreeNode; full?: boolean }) {
  const api = useEditor();
  const steps = isStepList(node.notes) ? stepsOf(node.notes) : null;
  const videos = full ? node.videos : node.videos.slice(0, MAX_VIDEOS);
  return (
    <>
      {steps ? (
        <ol className="hnode-steps">
          {(full ? steps : steps.slice(0, MAX_STEPS)).map((s, i) => (
            <li key={i}>{s}</li>
          ))}
          {!full && steps.length > MAX_STEPS && <li className="more">{steps.length - MAX_STEPS} pasos más</li>}
        </ol>
      ) : (
        node.notes && <div className={`hnode-notes ${full ? "is-full" : ""}`}>{full ? node.notes : node.notes.split("\n")[0]}</div>
      )}
      {videos.length > 0 && (
        <div className="hnode-videos">
          {videos.map((v) => (
            <VideoChip key={v.id} video={v} onPlay={() => api.play(node.id, v.id)} />
          ))}
          {node.videos.length > videos.length && <span className="more-videos">{node.videos.length - videos.length} vídeos más</span>}
        </div>
      )}
      {node.links && node.links.length > 0 && (
        <div className="hnode-links">
          {node.links.map((l) => (
            <button
              key={l.schemaId + l.nodeId}
              className="link-chip nodrag"
              title={`Ir a ${l.title}`}
              onClick={(e) => {
                e.stopPropagation();
                api.openLink(l);
              }}
            >
              {l.title}
            </button>
          ))}
        </div>
      )}
    </>
  );
});
