"use client";
import { create } from "zustand";
import type { CategoryId } from "./types";

export type SceneMode = "home" | "category" | "editor";

interface HudState {
  mode: SceneMode;
  focus: CategoryId | null;
  hover: CategoryId | null;
  /** esquema señalado en la lista: su vial se ilumina en la peana */
  vial: number | null;
  /** true mientras la cámara vuela hacia un portal */
  warping: boolean;
  setScene: (mode: SceneMode, focus?: CategoryId | null) => void;
  setHover: (h: CategoryId | null) => void;
  setWarping: (w: boolean) => void;
  /** lo registra la portada: entrar en una categoría desde el 3D */
  enter: ((id: CategoryId) => void) | null;
  setEnter: (fn: ((id: CategoryId) => void) | null) => void;
}

export const useHud = create<HudState>((set) => ({
  mode: "home",
  focus: null,
  hover: null,
  vial: null,
  warping: false,
  setScene: (mode, focus = null) => set({ mode, focus, warping: false, vial: null }),
  setHover: (hover) => set({ hover }),
  setWarping: (warping) => set({ warping }),
  enter: null,
  setEnter: (enter) => set({ enter }),
}));
