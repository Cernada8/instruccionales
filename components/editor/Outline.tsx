"use client";
import { memo, useEffect, useRef } from "react";
import type { TreeNode } from "@/lib/types";
import { useEditor } from "./context";
import { Mastery, NodeBody, Tag } from "./NodeBody";

interface Props {
  root: TreeNode;
  kids: Map<string | null, TreeNode[]>;
  color: Map<string, string>;
  mastery: (id: string) => number;
  selectedId: string | null;
  onOpen: (id: string) => void;
}

/** El mismo esquema como lista: se lee con una mano en el móvil, junto al tatami. */
export default function Outline({ root, kids, color, mastery, selectedId, onOpen }: Props) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (selectedId) ref.current?.querySelector(`[data-id="${CSS.escape(selectedId)}"]`)?.scrollIntoView({ block: "nearest", behavior: "smooth" });
  }, [selectedId]);
  const rows: { n: TreeNode; depth: number }[] = [];
  const walk = (n: TreeNode, depth: number) => {
    rows.push({ n, depth });
    if (!n.collapsed || depth === 0) (kids.get(n.id) ?? []).forEach((k) => walk(k, depth + 1));
  };
  walk(root, 0);
  return (
    <div className="outline" ref={ref}>
      {rows.map(({ n, depth }) => (
        <Row key={n.id} node={n} depth={depth} count={kids.get(n.id)?.length ?? 0} color={color.get(n.id) ?? "#e6fbf7"} mastery={mastery(n.id)} selected={n.id === selectedId} onOpen={onOpen} />
      ))}
    </div>
  );
}

const Row = memo(function Row({ node, depth, count, color, mastery, selected, onOpen }: { node: TreeNode; depth: number; count: number; color: string; mastery: number; selected: boolean; onOpen: (id: string) => void }) {
  const api = useEditor();
  const Heading = depth === 0 ? "h1" : "div";
  return (
    <div className={`orow ${depth === 0 ? "is-root" : ""} ${selected ? "is-selected" : ""}`} data-id={node.id} style={{ ["--c" as string]: color, ["--d" as string]: Math.min(depth, 6) }}>
      {depth > 0 && count > 0 ? (
        <button className="ocaret" aria-expanded={!node.collapsed} aria-label={node.collapsed ? `Desplegar ${node.title}` : `Plegar ${node.title}`} onClick={() => api.toggleCollapse(node.id)}>
          <svg viewBox="0 0 24 24" aria-hidden>
            <path d="m9 6 6 6-6 6" />
          </svg>
        </button>
      ) : (
        <span className="ocaret" aria-hidden />
      )}
      <div className="obody">
        <Tag tag={node.tag} />
        <Heading className="otitle">
          <button onClick={() => (selected ? onOpen(node.id) : api.select(node.id))}>{node.title || "Sin título"}</button>
          <Mastery level={mastery} />
        </Heading>
        <NodeBody node={node} full />
      </div>
    </div>
  );
});
