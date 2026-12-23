"use client";
import { Handle, Position, type NodeProps, type Node } from "@xyflow/react";
import { memo } from "react";
import type { TreeNode } from "@/lib/types";
import EditField from "./EditField";
import { useEditor, type DropAt } from "./context";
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
  drop: DropAt | null;
  readOnly: boolean;
};
export type HoloFlowNode = Node<HoloNodeData, "holo">;

function HoloNodeImpl({ data, selected }: NodeProps<HoloFlowNode>) {
  const api = useEditor();
  const { node, depth, childCount, hiddenChildren, accent, side, mastery, seed, drop, readOnly } = data;
  const editing = seed !== undefined;

  return (
    <div className={`node-shell side-${side} ${drop && drop !== "in" ? `drop-${drop}` : ""}`}>
      <Handle id="t-l" type="target" position={Position.Left} isConnectable={false} />
      <Handle id="t-r" type="target" position={Position.Right} isConnectable={false} />
      <div
        className={`hnode ${depth === 0 ? "is-root" : ""} ${selected ? "is-selected" : ""} ${drop === "in" ? "is-drop" : ""}`}
        style={{ ["--c" as string]: accent }}
        onDoubleClick={(e) => {
          e.stopPropagation();
          if (!readOnly) api.startEdit(node.id);
        }}
      >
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
            aria-label={node.collapsed ? `Desplegar «${node.title}», ${hiddenChildren} nodos` : `Plegar «${node.title}»`}
            title={node.collapsed ? "Desplegar rama (Espacio)" : "Plegar rama (Espacio)"}
          >
            {node.collapsed ? hiddenChildren : "–"}
          </button>
        )}
        {!readOnly && <button
          className="add-child"
          aria-label={`Añadir dentro de «${node.title}»`}
          tabIndex={selected ? 0 : -1}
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
          aria-label={`Añadir debajo de «${node.title}»`}
          tabIndex={selected ? 0 : -1}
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
