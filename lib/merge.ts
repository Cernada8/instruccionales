import type { SchemaDoc, TreeNode } from "./types";
import { sanitizeNode } from "./tree";

const same = (a: unknown, b: unknown) => JSON.stringify(a ?? null) === JSON.stringify(b ?? null);
class Clash extends Error {}

function pick<T>(base: T | undefined, mine: T, theirs: T): T {
  if (same(mine, theirs) || same(theirs, base)) return mine;
  if (same(mine, base)) return theirs;
  // la misma frase a medio escribir en dos sitios: vale la más completa
  if (typeof mine === "string" && typeof theirs === "string") {
    if (mine.startsWith(theirs)) return mine;
    if (theirs.startsWith(mine)) return theirs;
  }
  throw new Clash();
}

const CONTENT = ["parentId", "title", "notes", "tag", "videos", "links"] as const;
const touched = (a: TreeNode, b: TreeNode) => CONTENT.some((f) => !same(a[f], b[f]));

/**
 * Junta lo que has cambiado aquí con lo que se cambió en otro dispositivo, nodo a nodo.
 * Devuelve null si los dos tocaron lo mismo: solo entonces hay que preguntar.
 */
export function mergeDocs(base: SchemaDoc, mine: SchemaDoc, theirs: SchemaDoc): SchemaDoc | null {
  const clean = (d: SchemaDoc) => d.nodes.map(sanitizeNode);
  const [bn, mn, tn] = [clean(base), clean(mine), clean(theirs)];
  const [B, M, T] = [bn, mn, tn].map((l) => new Map(l.map((n) => [n.id, n])));
  const out = new Map<string, TreeNode>();
  try {
    for (const id of new Set([...M.keys(), ...T.keys()])) {
      const [b, m, t] = [B.get(id), M.get(id), T.get(id)];
      if (m && t) {
        out.set(id, {
          ...m,
          parentId: pick(b?.parentId, m.parentId, t.parentId),
          title: pick(b?.title ?? "", m.title, t.title),
          notes: pick(b?.notes ?? "", m.notes, t.notes),
          tag: pick(b?.tag ?? "none", m.tag, t.tag),
          videos: pick(b?.videos ?? [], m.videos, t.videos),
          links: pick(b?.links, m.links, t.links),
          side: same(m.side, b?.side) ? t.side : m.side,
          color: same(m.color, b?.color) ? t.color : m.color,
        });
      } else {
        const alive = (m ?? t)!;
        // sin versión de partida es nuevo; con ella, el otro lo borró
        if (!b) out.set(id, alive);
        else if (touched(b, alive)) throw new Clash();
      }
    }
    const title = pick(base.title, mine.title, theirs.title);
    const description = pick(base.description, mine.description, theirs.description);

    // todo tiene que seguir colgando de la raíz (nadie añadió algo dentro de lo que el otro borró)
    for (const n of out.values()) {
      let cur: TreeNode | undefined = n;
      for (let i = 0; cur && cur.parentId !== null; i++) {
        if (i > out.size) return null;
        cur = out.get(cur.parentId);
      }
      if (!cur) return null;
    }

    // orden: el de quien haya movido cosas; lo nuevo del otro entra detrás de su vecino
    const order = (l: TreeNode[]) => l.filter((n) => B.has(n.id) && M.has(n.id) && T.has(n.id)).map((n) => n.id);
    const [lead, extra] = same(order(mn), order(bn)) ? [tn, mn] : [mn, tn];
    const ids = lead.map((n) => n.id).filter((id) => out.has(id));
    const has = new Set(ids);
    extra.forEach((n, i) => {
      if (has.has(n.id) || !out.has(n.id)) return;
      let at = ids.length;
      for (let j = i - 1; j >= 0; j--)
        if (extra[j].parentId === n.parentId && has.has(extra[j].id)) {
          at = ids.indexOf(extra[j].id) + 1;
          break;
        }
      ids.splice(at, 0, n.id);
      has.add(n.id);
    });
    return { title, description, nodes: ids.map((id) => sanitizeNode(out.get(id)!)) };
  } catch (e) {
    if (e instanceof Clash) return null;
    throw e;
  }
}
