"use client";
import { create } from "zustand";
import type { NodeLink } from "./types";

export interface ToastMsg {
  id: number;
  text: string;
  tone: "ok" | "error";
  action?: { label: string; run: () => void };
}
interface Ui {
  toast: ToastMsg | null;
  /** buscador global; si `pick` existe, elegir un resultado lo devuelve en vez de abrirlo */
  palette: { pick?: (l: NodeLink) => void; exclude?: string } | null;
}
export const useUi = create<Ui>(() => ({ toast: null, palette: null }));

let n = 0;
export const toast = (text: string, opts: Partial<Pick<ToastMsg, "tone" | "action">> = {}) => useUi.setState({ toast: { id: ++n, text, tone: "ok", ...opts } });
export const openPalette = (p: Ui["palette"] = {}) => useUi.setState({ palette: p });
export const closePalette = () => useUi.setState({ palette: null });
export const dialogOpen = () => Boolean(document.querySelector("dialog[open]"));
export const nodeHref = (category: string, l: Pick<NodeLink, "schemaId" | "nodeId">) => `/${category}/${l.schemaId}?n=${encodeURIComponent(l.nodeId)}`;
