import { cardsOf, mastery, reviewKey } from "./study";
import type { CategoryId, Review, Schema } from "./types";

/** Lo que enseñan las cápsulas y las pantallas del laboratorio: siempre datos tuyos, nunca adorno. */
export interface LabStats {
  byCategory: Record<CategoryId, { schemas: number; total: number; known: number }>;
  week: { label: string; n: number }[];
}
export function labStats(schemas: Schema[], reviews: Record<string, Review>, now = new Date()): LabStats {
  const byCategory: LabStats["byCategory"] = { guardia: { schemas: 0, total: 0, known: 0 }, pasajes: { schemas: 0, total: 0, known: 0 }, derribos: { schemas: 0, total: 0, known: 0 } };
  const today = new Date(now);
  today.setHours(0, 0, 0, 0);
  const week = Array.from({ length: 7 }, (_, i) => {
    const d = new Date(today);
    d.setDate(d.getDate() + i);
    return { label: i ? d.toLocaleDateString("es-ES", { weekday: "short" }).replace(".", "") : "hoy", n: 0 };
  });
  for (const s of schemas) {
    const c = byCategory[s.category];
    c.schemas++;
    for (const card of cardsOf(s)) {
      c.total++;
      const r = reviews[reviewKey(s.id, card.nodeId)];
      if (!r) continue;
      if (mastery(r) >= 2) c.known++;
      const due = new Date(r.due_at);
      due.setHours(0, 0, 0, 0);
      const day = Math.max(0, Math.round((+due - +today) / 86400000));
      if (day < 7) week[day].n++;
    }
  }
  return { byCategory, week };
}
