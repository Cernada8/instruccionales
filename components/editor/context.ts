"use client";
import { createContext, useContext } from "react";
import type { NodeLink } from "@/lib/types";

export type AfterEdit = "none" | "enter" | "child" | "sibling" | "out";
/** dónde caería lo que se está arrastrando */
export type DropAt = "in" | "before" | "after";

/** Acciones estables: no cambian nunca, así que usarlas no vuelve a pintar los nodos. */
export interface EditorApi {
  select: (id: string) => void;
  startEdit: (id: string, seed?: string | null) => void;
  commitTitle: (id: string, text: string, after: AfterEdit) => void;
  cancelEdit: () => void;
  addChild: (id: string) => void;
  addSibling: (id: string) => void;
  toggleCollapse: (id: string) => void;
  play: (nodeId: string, videoId: string) => void;
  openLink: (l: NodeLink) => void;
  /** siguiente tecla pendiente de escribir */
  nextKey: () => string | undefined;
  /** avisa cuando llegan teclas y el campo aún no tiene el foco */
  onKeys: (fn: () => void) => () => void;
}

export const EditorCtx = createContext<EditorApi | null>(null);
export const useEditor = () => {
  const v = useContext(EditorCtx);
  if (!v) throw new Error("EditorCtx missing");
  return v;
};
