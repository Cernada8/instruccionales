import type { CategoryId, NodeTag } from "./types";

export interface Category {
  id: CategoryId;
  name: string;
  blurb: string;
  color: string;
  /** posición de su glifo en la escena 3D */
  position: [number, number, number];
}

export const CATEGORIES: Category[] = [
  {
    id: "guardia",
    name: "Guardia",
    blurb: "Barridos, sumisiones y retenciones desde abajo",
    color: "#4ff0b8",
    position: [-3.95, 0, 0],
  },
  {
    id: "pasajes",
    name: "Pasajes",
    blurb: "Romper la guardia y llegar al control",
    color: "#6cc4ff",
    position: [0, 0, -0.9],
  },
  {
    id: "derribos",
    name: "Derribos",
    blurb: "Entradas, proyecciones y defensas de pie",
    color: "#ffbe5c",
    position: [3.95, 0, 0],
  },
];

export const getCategory = (id: string) => CATEGORIES.find((c) => c.id === id);

export const TAGS: { id: NodeTag; label: string; color: string }[] = [
  { id: "none", label: "Sin etiqueta", color: "#7fa6bb" },
  { id: "paso", label: "Paso", color: "#5ad7ff" },
  { id: "clave", label: "Detalle clave", color: "#7dffb2" },
  { id: "error", label: "Error común", color: "#ff6b8a" },
  { id: "contra", label: "Contra", color: "#ffbe5c" },
];

export const tagColor = (t: NodeTag) => TAGS.find((x) => x.id === t)?.color ?? "#7fa6bb";

/** Colores de rama: cada hijo directo de la raíz tiene uno y sus descendientes lo heredan. */
export const BRANCH_COLORS = [
  "#5fe3d0", // turquesa
  "#ffb45c", // ámbar
  "#a99bff", // violeta
  "#6cc4ff", // azul cielo
  "#ff8f7a", // coral
  "#c3ee6a", // lima
  "#ff86c8", // rosa
  "#f5dd6b", // amarillo
];
