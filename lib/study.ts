import type { CategoryId, Review, Schema, TreeNode, VideoLink } from "./types";
import { childrenMap, isGeneric, isStepList, labelOf, stepsOf } from "./tree";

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
  /** pasos que se enseñan ya en la pregunta cuando la técnica no tiene nombre ("Opción 2") */
  cue: string[];
  /** lo que hay que recordar, en orden */
  answer: { text: string; tag?: TreeNode["tag"] }[];
  videos: VideoLink[];
}

const linesOf = (notes: string) => (isStepList(notes) ? stepsOf(notes) : notes.split("\n").map((l) => l.trim()).filter(Boolean));

/** Los primeros pasos justos para saber cuál de las opciones hermanas es, dejando algo que recordar. */
function cueFor(n: TreeNode, siblings: TreeNode[]): string[] {
  const steps = linesOf(n.notes);
  const others = siblings.filter((s) => s.id !== n.id).map((s) => linesOf(s.notes));
  let k = 1;
  while (k < steps.length - 1 && others.some((o) => steps.slice(0, k).every((t, i) => t.toLowerCase() === o[i]?.toLowerCase()))) k++;
  return steps.length > 1 ? steps.slice(0, k) : [];
}

/**
 * Qué nodos son "una técnica que se puede preguntar": los que tienen notas, los que
 * agrupan pasos y las hojas que solo tienen un vídeo. Un paso con detalles propios
 * se pregunta aparte, pero sigue contando como paso de su técnica.
 */
export function cardsOf(schema: Pick<Schema, "id" | "category" | "title" | "nodes">): Card[] {
  const kids = childrenMap(schema.nodes);
  const out: Card[] = [];
  const isLeaf = (n: TreeNode) => !kids.get(n.id)?.length;
  const isPlain = (n: TreeNode) => isLeaf(n) && !n.notes.trim();

  const walk = (n: TreeNode, path: string[], siblings: TreeNode[]) => {
    const ch = kids.get(n.id) ?? [];
    const notes = n.notes.trim();
    const answer: Card["answer"] = notes ? linesOf(notes).map((text) => ({ text })) : [];
    const videos = [...n.videos];
    const groups = n.parentId !== null && ch.some((c) => !isGeneric(c)) && (ch.some((c) => isPlain(c) || c.tag === "paso") || (ch.length > 1 && ch.every(isLeaf)));
    if (groups)
      ch.forEach((c) => {
        if (c.title.trim()) answer.push({ text: labelOf(c), tag: c.tag });
        if (isPlain(c)) videos.push(...c.videos);
      });
    const loneVideo = !ch.length && !notes && n.videos.length > 0;
    const generic = isGeneric(n);
    if (n.parentId !== null && (answer.length > 0 || loneVideo) && (!generic || notes)) {
      const cue = generic ? cueFor(n, siblings) : [];
      out.push({
        key: reviewKey(schema.id, n.id),
        schemaId: schema.id,
        nodeId: n.id,
        category: schema.category,
        schemaTitle: schema.title,
        path,
        title: n.title.trim() || "Sin título",
        cue,
        answer: answer.slice(cue.length),
        videos,
      });
    }
    ch.forEach((c) => !(groups && isPlain(c)) && walk(c, [...path, n.title], ch));
  };
  kids.get(null)?.forEach((r) => walk(r, [], []));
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

/** "Con dudas" baja un escalón: si no, una técnica olvidada seguiría meses sin salir. */
export function nextStage(prev: Review | undefined, grade: Grade): number {
  const cur = prev?.stage ?? 0;
  if (grade === "no") return 0;
  if (grade === "dudas") return Math.max(1, cur - 1);
  return prev ? Math.min(INTERVALS.length - 1, cur + 1) : 2;
}

export function schedule(prev: Review | undefined, card: Pick<Card, "schemaId" | "nodeId">, grade: Grade, now = new Date()): Review {
  const stage = nextStage(prev, grade);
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
