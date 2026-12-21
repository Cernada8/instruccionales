"use client";
import { Handle, Position, type NodeProps, type Node } from "@xyflow/react";
import { memo, useEffect, useLayoutEffect, useRef, useState } from "react";
import { tagColor, TAGS } from "@/lib/categories";
import { isStepList, stepsOf } from "@/lib/tree";
import type { TreeNode } from "@/lib/types";
import { formatTime, thumbnail } from "@/lib/video";
import { Play } from "@/components/ui/icons";
import { useEditor } from "./context";

export type HoloNodeData = {
  node: TreeNode;
  depth: number;
  childCount: number;
  hiddenChildren: number;
  accent: string;
  side: "root" | "right" | "left";
};
export type HoloFlowNode = Node<HoloNodeData, "holo">;

function EditField({ id, initial, seed }: { id: string; initial: string; seed: string | null }) {
  const api = useEditor();
  const [value, setValue] = useState(seed ?? initial);
  const ref = useRef<HTMLTextAreaElement>(null);
  const done = useRef(false);

  const fit = () => {
    const el = ref.current;
    if (!el) return;
    el.style.height = "0px";
    el.style.height = el.scrollHeight + "px";
  };
  useLayoutEffect(fit, [value]);
  useEffect(() => {
    // React Flow oculta el nodo hasta medirlo: reintenta el foco unos frames
    let tries = 0;
    let raf = 0;
    const tryFocus = () => {
      const el = ref.current;
      if (!el) return;
      el.focus({ preventScroll: true });
      if (document.activeElement === el) {
        const extra = api.takeTypeAhead();
        if (extra) {
          const v = (seed === null ? "" : el.value) + extra;
          el.value = v;
          el.setSelectionRange(v.length, v.length);
          setValue(v);
        } else if (seed === null) el.select();
        else el.setSelectionRange(el.value.length, el.value.length);
      } else if (tries++ < 90) raf = requestAnimationFrame(tryFocus);
    };
    tryFocus();
    return () => cancelAnimationFrame(raf);
  }, [seed]);

  const finish = (after: "none" | "child" | "sibling") => {
    if (done.current) return;
    done.current = true;
    api.commitTitle(id, value.trim(), after);
  };

  return (
    <textarea
      ref={ref}
      className="hnode-edit nodrag nopan nowheel"
      value={value}
      rows={1}
      aria-label="Título del nodo"
      placeholder="Escribe el paso o detalle"
      onChange={(e) => setValue(e.target.value)}
      onBlur={() => finish("none")}
      onKeyDown={(e) => {
        e.stopPropagation();
        if (e.key === "Enter" && !e.shiftKey) {
          e.preventDefault();
          finish(e.metaKey || e.ctrlKey ? "child" : "none");
        } else if (e.key === "Tab") {
          e.preventDefault();
          finish("child");
        } else if (e.key === "Escape") {
          done.current = true;
          api.cancelEdit();
        }
      }}
    />
  );
}

function Steps({ text }: { text: string }) {
  const steps = stepsOf(text);
  const shown = steps.slice(0, 12);
  return (
    <ol className="hnode-steps">
      {shown.map((s, i) => (
        <li key={i}>{s}</li>
      ))}
      {steps.length > shown.length && <li className="more">+{steps.length - shown.length} pasos más</li>}
    </ol>
  );
}

function HoloNodeImpl({ data, selected }: NodeProps<HoloFlowNode>) {
  const api = useEditor();
  const { node, depth, childCount, hiddenChildren, accent, side } = data;
  const editing = api.editingId === node.id;
  const color = accent;
  const tagLabel = TAGS.find((t) => t.id === node.tag)?.label;
  const shown = node.videos.slice(0, 3);

  return (
    <div className={`node-shell side-${side}`}>
      <Handle id="t-l" type="target" position={Position.Left} isConnectable={false} />
      <Handle id="t-r" type="target" position={Position.Right} isConnectable={false} />
      <div
        className={`hnode ${depth === 0 ? "is-root" : ""} ${selected ? "is-selected" : ""} ${api.dropId === node.id ? "is-drop" : ""}`}
        style={{ ["--c" as string]: color }}
        onDoubleClick={(e) => {
          e.stopPropagation();
          api.startEdit(node.id);
        }}
      >
        <div className="hnode-glow" aria-hidden />
        {node.tag !== "none" && (
          <span className="hnode-tag" style={{ ["--t" as string]: tagColor(node.tag) }}>
            {tagLabel}
          </span>
        )}
        {editing ? (
          <EditField id={node.id} initial={node.title} seed={api.seed} />
        ) : (
          <div className={`hnode-title ${node.title ? "" : "placeholder"}`}>{node.title || "Sin título"}</div>
        )}
        {node.notes && !editing && (isStepList(node.notes) ? <Steps text={node.notes} /> : <div className="hnode-notes">{node.notes.split("\n")[0]}</div>)}
        {shown.length > 0 && (
          <div className="hnode-videos">
            {shown.map((v) => {
              const thumb = thumbnail(v.url);
              return (
                <button
                  key={v.id}
                  className="vchip nodrag"
                  onClick={(e) => {
                    e.stopPropagation();
                    api.play(v);
                  }}
                  title={`Ver ${v.label || "vídeo"}${v.start ? ` desde ${formatTime(v.start)}` : ""}`}
                >
                  <span className="vchip-thumb" style={thumb ? { backgroundImage: `url(${thumb})` } : undefined}>
                    <Play />
                  </span>
                  <span className="vchip-label">{v.label || "Vídeo"}</span>
                  {v.start > 0 && <span className="vchip-time">{formatTime(v.start)}</span>}
                </button>
              );
            })}
            {node.videos.length > 3 && <span className="more-videos">+{node.videos.length - 3} vídeos más</span>}
          </div>
        )}
      </div>
      <div className="node-tools nodrag">
        {childCount > 0 && (
          <button
            className="collapse-btn"
            onClick={(e) => {
              e.stopPropagation();
              api.toggleCollapse(node.id);
            }}
            aria-label={node.collapsed ? `Desplegar ${hiddenChildren} nodos` : "Plegar rama"}
            title={node.collapsed ? "Desplegar rama (Espacio)" : "Plegar rama (Espacio)"}
          >
            {node.collapsed ? hiddenChildren : "–"}
          </button>
        )}
        <button
          className="add-child"
          aria-label="Añadir nodo hijo"
          title="Añadir hijo (Tab)"
          onClick={(e) => {
            e.stopPropagation();
            api.addChild(node.id);
          }}
        >
          +
        </button>
      </div>
      {depth > 0 && (
        <button
          className="add-sibling nodrag"
          aria-label="Añadir nodo debajo"
          title="Añadir debajo (Enter)"
          onClick={(e) => {
            e.stopPropagation();
            api.addSibling(node.id);
          }}
        >
          +
        </button>
      )}
      <Handle id="s-r" type="source" position={Position.Right} isConnectable={false} />
      <Handle id="s-l" type="source" position={Position.Left} isConnectable={false} />
    </div>
  );
}

export default memo(HoloNodeImpl);
