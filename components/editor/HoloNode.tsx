"use client";
import { Handle, Position, type NodeProps, type Node } from "@xyflow/react";
import { memo, useEffect, useLayoutEffect, useRef, useState } from "react";
import type { TreeNode } from "@/lib/types";
import { useEditor } from "./context";
import { Mastery, NodeBody, Tag } from "./NodeBody";

export type HoloNodeData = {
  node: TreeNode;
  depth: number;
  childCount: number;
  hiddenChildren: number;
  accent: string;
  side: "root" | "right" | "left";
  mastery: number;
  /** texto con el que empieza la edición; undefined si no se está editando */
  seed?: string | null;
  drop: boolean;
  readOnly: boolean;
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
  }, [seed, api]);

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

function HoloNodeImpl({ data, selected }: NodeProps<HoloFlowNode>) {
  const api = useEditor();
  const { node, depth, childCount, hiddenChildren, accent, side, mastery, seed, drop, readOnly } = data;
  const editing = seed !== undefined;

  return (
    <div className={`node-shell side-${side}`}>
      <Handle id="t-l" type="target" position={Position.Left} isConnectable={false} />
      <Handle id="t-r" type="target" position={Position.Right} isConnectable={false} />
      <div
        className={`hnode ${depth === 0 ? "is-root" : ""} ${selected ? "is-selected" : ""} ${drop ? "is-drop" : ""}`}
        style={{ ["--c" as string]: accent }}
        onDoubleClick={(e) => {
          e.stopPropagation();
          if (!readOnly) api.startEdit(node.id);
        }}
      >
        <div className="hnode-glow" aria-hidden />
        <Mastery level={mastery} />
        <Tag tag={node.tag} />
        {editing ? (
          <EditField id={node.id} initial={node.title} seed={seed} />
        ) : (
          <>
            <div className={`hnode-title ${node.title ? "" : "placeholder"}`}>{node.title || "Sin título"}</div>
            <NodeBody node={node} />
          </>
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
        {!readOnly && <button
          className="add-child"
          aria-label="Añadir nodo hijo"
          title="Añadir hijo (Tab)"
          onClick={(e) => {
            e.stopPropagation();
            api.addChild(node.id);
          }}
        >
          +
        </button>}
      </div>
      {depth > 0 && !readOnly && (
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
