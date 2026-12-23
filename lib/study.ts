import type { CategoryId, Review, Schema, TreeNode, VideoLink } from "./types";
import { childrenMap, isStepList, stepsOf } from "./tree";

/** Días hasta el siguiente repaso según la fase en la que está la técnica. */
export const INTERVALS = [0, 1, 3, 7, 16, 35, 80, 180] as const;
export const NEW_PER_DAY = 10;

export type Grade = "no" | "dudas" | "sale";

export const reviewKey = (schemaId: string, nodeId: string) => `${schemaId}:${nodeId}`;

export interface Card {
  key: string;
  schemaId: string;
  nodeId: string;
  category: CategoryId;
  schemaTitle: string;
  path: string[];
  title: string;
  /** lo que hay que recordar, en orden */
  answer: { text: string; tag?: TreeNode["tag"] }[];
  videos: VideoLink[];
}

/**
 * Qué nodos son "una técnica que se puede preguntar": los que tienen notas, los que
 * agrupan pasos sueltos y las hojas que solo tienen un vídeo.
 */
export function cardsOf(schema: Pick<Schema, "id" | "category" | "title" | "nodes">): Card[] {
  const kids = childrenMap(schema.nodes);
  const out: Card[] = [];
  const isPlainLeaf = (n: TreeNode) => !kids.get(n.id)?.length && !n.notes.trim();

  const walk = (n: TreeNode, path: string[]) => {
    const ch = kids.get(n.id) ?? [];
    const notes = n.notes.trim();
    const answer: Card["answer"] = [];
    const videos = [...n.videos];
    if (notes) {
      (isStepList(notes) ? stepsOf(notes) : notes.split("\n").map((l) => l.trim()).filter(Boolean)).forEach((text) => answer.push({ text }));
    }
    const groupsSteps = ch.length > 0 && ch.every(isPlainLeaf);
    if (groupsSteps) {
      ch.forEach((c) => {
        if (c.title.trim()) answer.push({ text: c.title, tag: c.tag });
        videos.push(...c.videos);
      });
    }
    const loneVideo = !ch.length && !notes && n.videos.length > 0;
    if (n.parentId !== null && n.title.trim() && (answer.length > 0 || loneVideo)) {
      out.push({
        key: reviewKey(schema.id, n.id),
        schemaId: schema.id,
        nodeId: n.id,
        category: schema.category,
        schemaTitle: schema.title,
        path,
        title: n.title,
        answer,
        videos,
      });
    }
    const next = [...path, n.title];
    // si agrupa pasos, sus hijos ya son la respuesta: no se preguntan aparte
    if (!groupsSteps || n.parentId === null) ch.forEach((c) => walk(c, next));
  };
  kids.get(null)?.forEach((r) => walk(r, []));
  return out;
}

/** El día empieza a las 4:00, para que repasar después de entrenar por la noche cuente como hoy. */
function dueInDays(now: Date, days: number): Date {
  const d = new Date(now);
  if (d.getHours() < 4) d.setDate(d.getDate() - 1);
  d.setHours(4, 0, 0, 0);
  d.setDate(d.getDate() + days);
  return d;
}

export function schedule(prev: Review | undefined, card: Pick<Card, "schemaId" | "nodeId">, grade: Grade, now = new Date()): Review {
  const stage0 = prev?.stage ?? 0;
  const isNew = !prev;
  const stage = grade === "no" ? 0 : grade === "dudas" ? Math.max(1, stage0) : isNew ? 2 : Math.min(INTERVALS.length - 1, stage0 + 1);
  return {
    schema_id: card.schemaId,
    node_id: card.nodeId,
    stage,
    reps: (prev?.reps ?? 0) + 1,
    lapses: (prev?.lapses ?? 0) + (grade === "no" ? 1 : 0),
    due_at: (grade === "no" ? now : dueInDays(now, INTERVALS[stage])).toISOString(),
    last_at: now.toISOString(),
  };
}

export const daysUntil = (r: Review, now = new Date()) => Math.max(0, Math.round((+new Date(r.due_at) - +dueInDays(now, 0)) / 86400000));

/** 0 sin repasar · 1 aprendiendo · 2 afianzando · 3 dominada */
export function mastery(r: Review | undefined): 0 | 1 | 2 | 3 {
  if (!r) return 0;
  return r.stage >= 5 ? 3 : r.stage >= 3 ? 2 : 1;
}
export const MASTERY_LABEL = ["Sin repasar", "Aprendiendo", "Afianzando", "Dominada"] as const;

/**
 * Sesión: primero lo que toca hoy (lo más atrasado antes) y después técnicas nuevas,
 * con un tope diario para que no se acumulen repasos.
 */
export function buildSession(schemas: Schema[], reviews: Record<string, Review>, opts: { schemaId?: string; now?: Date } = {}): { due: Card[]; fresh: Card[] } {
  const now = opts.now ?? new Date();
  const pool = opts.schemaId ? schemas.filter((s) => s.id === opts.schemaId) : schemas;
  const cards = pool.flatMap(cardsOf);
  const due = cards
    .filter((c) => reviews[c.key] && +new Date(reviews[c.key].due_at) <= +now)
    .sort((a, b) => reviews[a.key].due_at.localeCompare(reviews[b.key].due_at));
  const today = +dueInDays(now, 0);
  const startedToday = Object.values(reviews).filter((r) => r.reps - r.lapses <= 1 && +new Date(r.last_at) >= today).length;
  const room = opts.schemaId ? NEW_PER_DAY : Math.max(0, NEW_PER_DAY - startedToday);
  return { due, fresh: cards.filter((c) => !reviews[c.key]).slice(0, room) };
}
