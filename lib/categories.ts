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
    color: "#5ad7ff",
    position: [-3.4, 0, 0],
  },
  {
    id: "pasajes",
    name: "Pasajes",
    blurb: "Romper la guardia y llegar al control",
    color: "#8f9bff",
    position: [0, 0.35, -0.6],
  },
  {
    id: "derribos",
    name: "Derribos",
    blurb: "Entradas, proyecciones y defensas de pie",
    color: "#ffbe5c",
    position: [3.4, 0, 0],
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
