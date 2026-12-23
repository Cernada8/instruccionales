import type { Schema } from "./types";
import { getRoot, pathOf } from "./tree";
import { TAGS } from "./categories";

export interface Hit {
  schemaId: string;
  nodeId: string;
  category: Schema["category"];
  title: string;
  path: string;
  isSchema: boolean;
  videos: number;
  /** trozo de las notas donde aparece lo buscado */
  snippet?: string;
}
interface Entry extends Hit {
  t: string;
  p: string;
  n: string;
  notes: string;
}

export const fold = (s: string) => s.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase();

export function buildIndex(schemas: Schema[]): Entry[] {
  return schemas.flatMap((s) => {
    const byId = new Map(s.nodes.map((n) => [n.id, n]));
    const root = getRoot(s.nodes);
    return s.nodes.map((n) => {
      const isSchema = n.id === root.id;
      const path = isSchema ? s.description : pathOf(byId, n.id).map((x) => x.title).join(" › ");
      const tag = n.tag === "none" ? "" : TAGS.find((t) => t.id === n.tag)!.label;
      return {
        schemaId: s.id, nodeId: n.id, category: s.category, title: n.title || "Sin título", path, isSchema, videos: n.videos.length,
        notes: n.notes, t: fold(n.title), p: fold(path), n: fold(`${n.notes} ${tag} ${n.videos.map((v) => v.label).join(" ")}`),
      };
    });
  });
}

export function search(index: Entry[], q: string, limit = 40): Hit[] {
  const words = fold(q).split(/\s+/).filter(Boolean);
  if (!words.length) return index.filter((e) => e.isSchema).slice(0, 12);
  const scored: [number, Entry][] = [];
  for (const e of index) {
    let score = 0;
    for (const w of words) {
      const at = e.t.indexOf(w);
      if (at === 0) score += 12;
      else if (at > 0) score += e.t[at - 1] === " " ? 9 : 5;
      else if (e.n.includes(w)) score += 3;
      else if (e.p.includes(w)) score += 2;
      else {
        score = -1;
        break;
      }
    }
    if (score <= 0) continue;
    // que lo encontrado sea del propio nodo y no solo de su rama
    if (!words.some((w) => e.t.includes(w) || e.n.includes(w))) score -= 1;
    scored.push([score + (e.isSchema ? 2 : 0) - Math.min(e.t.length, 60) / 60, e]);
  }
  return scored
    .sort((a, b) => b[0] - a[0])
    .slice(0, limit)
    .map(([, e]) => {
      const w = words.find((x) => !e.t.includes(x) && fold(e.notes).includes(x));
      if (!w) return e;
      const line = e.notes.split("\n").find((l) => fold(l).includes(w));
      return { ...e, snippet: line?.replace(/^\s*[-*•·]\s*/, "").slice(0, 140) };
    });
}
