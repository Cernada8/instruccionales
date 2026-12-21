"use client";
import { createContext, useContext } from "react";
import type { VideoLink } from "@/lib/types";

export type AfterEdit = "none" | "child" | "sibling";

export interface EditorApi {
  editingId: string | null;
  dropId: string | null;
  /** texto inicial cuando se empieza a escribir directamente sobre un nodo */
  seed: string | null;
  select: (id: string) => void;
  startEdit: (id: string, seed?: string | null) => void;
  commitTitle: (id: string, text: string, after: AfterEdit) => void;
  cancelEdit: () => void;
  addChild: (id: string) => void;
  addSibling: (id: string) => void;
  toggleCollapse: (id: string) => void;
  play: (v: VideoLink) => void;
  /** teclas pulsadas antes de que el campo de edición tuviera el foco */
  takeTypeAhead: () => string;
}

export const EditorCtx = createContext<EditorApi | null>(null);
export const useEditor = () => {
  const v = useContext(EditorCtx);
  if (!v) throw new Error("EditorCtx missing");
  return v;
};
