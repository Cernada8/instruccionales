"use client";
import { create } from "zustand";
import * as repo from "./repo";
import { kv } from "./kv";
import { reviewKey, type Grade, type Card, schedule } from "./study";
import { mergeDocs } from "./merge";
import { cloneBranch, getRoot, newNode, sameDoc } from "./tree";
import type { CategoryId, Review, Schema, SchemaDoc } from "./types";

/**
 * Todos tus esquemas y repasos, en memoria y copiados en el dispositivo. Pintamos al
 * instante lo que hay guardado y después solo descargamos lo que ha cambiado.
 */
interface Library {
  uid: string | null;
  ready: boolean;
  offline: boolean;
  schemas: Record<string, Schema>;
  reviews: Record<string, Review>;
}
export const useLibrary = create<Library>(() => ({ uid: null, ready: false, offline: false, schemas: {}, reviews: {} }));

const get = useLibrary.getState;
const set = useLibrary.setState;
const k = {
  schema: (id: string) => `${get().uid}/schema/${id}`,
  draft: (id: string) => `${get().uid}/draft/${id}`,
  reviews: () => `${get().uid}/reviews`,
  pending: () => `${get().uid}/pending-reviews`,
};

export const activeSchemas = (l: Pick<Library, "schemas">) =>
  Object.values(l.schemas).filter((s) => !s.deleted_at).sort((a, b) => b.updated_at.localeCompare(a.updated_at));

export function putSchema(s: Schema) {
  set((l) => ({ schemas: { ...l.schemas, [s.id]: s } }));
  if (repo.isCloud) void kv.set(k.schema(s.id), s);
}
function dropSchemas(ids: string[]) {
  set((l) => ({
    schemas: Object.fromEntries(Object.entries(l.schemas).filter(([id]) => !ids.includes(id))),
    reviews: Object.fromEntries(Object.entries(l.reviews).filter(([, r]) => !ids.includes(r.schema_id))),
  }));
  ids.forEach((id) => {
    void kv.del(k.schema(id));
    void kv.del(k.draft(id));
  });
}

/** Pinta lo que hay en el dispositivo sin tocar la red: la sesión puede estar aún renovándose. */
export async function openCached(uid: string) {
  if (uid !== get().uid) set({ uid, ready: false, offline: !navigator.onLine, schemas: {}, reviews: {} });
  await loadCache();
}
async function loadCache() {
  const uid = get().uid;
  if (get().ready || !repo.isCloud) return;
  const [cached, reviews] = await Promise.all([kv.all<Schema>(`${uid}/schema/`), kv.get<Record<string, Review>>(k.reviews())]);
  if (get().uid === uid && !get().ready && cached.length) set({ ready: true, schemas: Object.fromEntries(cached.map((s) => [s.id, s])), reviews: reviews ?? {} });
}

let running: Promise<void> | null = null;
/** Sincroniza con la nube. Se puede llamar cuantas veces haga falta. */
export function syncLibrary(uid?: string | null): Promise<void> {
  if (uid !== undefined && uid !== get().uid) {
    set({ uid, ready: false, offline: false, schemas: {}, reviews: {} });
    running = null;
  }
  if (!get().uid) return Promise.resolve();
  const p = (running ??= doSync().finally(() => {
    if (running === p) running = null;
  }));
  return p;
}

async function doSync() {
  const uid = get().uid;
  const stale = () => get().uid !== uid;
  await loadCache();
  if (stale()) return;
  try {
    const heads = await repo.listHeads();
    if (stale()) return;
    // un repaso que no se puede subir nunca debe impedir que lleguen los esquemas
    await flushReviews(new Set(heads.map((h) => h.id)));
    const reviews = await repo.listReviews();
    if (stale()) return;
    const have = get().schemas;
    const need = heads.filter((h) => !have[h.id] || have[h.id].version < h.version).map((h) => h.id);
    const fresh = await repo.getSchemas(need);
    if (stale()) return;
    const alive = new Set(heads.map((h) => h.id));
    const gone = Object.keys(have).filter((id) => !alive.has(id));
    const next: Record<string, Schema> = {};
    const freshById = new Map(fresh.map((s) => [s.id, s]));
    for (const h of heads) {
      const cur = get().schemas[h.id];
      const got = freshById.get(h.id);
      const s = got && (!cur || got.version >= cur.version) ? got : cur;
      if (s) next[h.id] = { ...s, share_token: h.share_token, deleted_at: h.deleted_at };
    }
    // lo que se haya creado mientras sincronizábamos no aparece en `heads`: se conserva
    for (const [id, s] of Object.entries(get().schemas)) if (!alive.has(id) && !gone.includes(id)) next[id] = s;
    set({ ready: true, offline: false, schemas: next, reviews: { ...Object.fromEntries(reviews.map((r) => [reviewKey(r.schema_id, r.node_id), r])), ...(await pendingReviews()) } });
    if (repo.isCloud) {
      gone.forEach((id) => void kv.del(k.schema(id)));
      heads.forEach((h) => next[h.id] !== have[h.id] && void kv.set(k.schema(h.id), next[h.id]));
      void kv.set(k.reviews(), get().reviews);
    }
    const old = Object.values(next).filter((s) => s.deleted_at && Date.now() - +new Date(s.deleted_at) > TRASH_DAYS * 86400000);
    if (old.length) await destroy(old.map((s) => s.id));
  } catch (e) {
    if (stale()) return;
    set({ ready: true, offline: repo.isNetworkError(e) });
    if (!repo.isNetworkError(e)) throw e;
  }
}

/** Lo que hay de un esquema en este dispositivo, sin esperar a la red. */
export const cachedSchema = async (id: string): Promise<Schema | null> => get().schemas[id] ?? (repo.isCloud ? (await kv.get<Schema>(k.schema(id))) ?? null : null);

/* ─────────────── esquemas ─────────────── */
export const TRASH_DAYS = 30;

export async function createSchema(category: CategoryId, doc?: Partial<SchemaDoc>): Promise<Schema> {
  const title = doc?.title || "Nuevo esquema";
  const s = await repo.insertSchema(category, { title, description: doc?.description ?? "", nodes: doc?.nodes?.length ? doc.nodes : [newNode(null, title)] });
  putSchema(s);
  return s;
}
export async function duplicateSchema(id: string): Promise<Schema> {
  const s = get().schemas[id];
  const title = `${s.title} (copia)`;
  const nodes = cloneBranch(s.nodes, getRoot(s.nodes).id, null).map((n) => (n.parentId === null ? { ...n, title } : n));
  return createSchema(s.category, { title, description: s.description, nodes });
}
export async function trash(id: string, on = true) {
  const deleted_at = on ? new Date().toISOString() : null;
  await repo.patchSchema(id, { deleted_at });
  const s = get().schemas[id];
  if (s) putSchema({ ...s, deleted_at });
}
export async function destroy(ids: string[]) {
  await repo.destroySchemas(ids);
  dropSchemas(ids);
}
export async function setShare(id: string, on: boolean): Promise<string | null> {
  const share_token = on ? crypto.randomUUID() : null;
  await repo.patchSchema(id, { share_token });
  const s = get().schemas[id];
  if (s) putSchema({ ...s, share_token });
  return share_token;
}

/* ─────────────── borradores: cambios que aún no han llegado a la nube ─────────────── */
export interface Draft {
  id: string;
  base: number;
  doc: SchemaDoc;
  /** el contenido de `base`, para poder juntar cambios de dos dispositivos */
  from?: SchemaDoc;
}
export const getDraft = (id: string) => kv.get<Draft>(k.draft(id));
export const setDraft = (d: Draft) => kv.set(k.draft(d.id), d);
export const delDraft = (id: string) => kv.del(k.draft(id));
export const allDrafts = () => kv.all<Draft>(`${get().uid}/draft/`);

/** Sube lo que quedó a medias (se cerró la pestaña, no había internet…). Los conflictos se resuelven al abrir el esquema. */
export async function flushDrafts(skip: (id: string) => boolean = () => false): Promise<number> {
  let left = 0;
  for (const d of await allDrafts()) {
    if (skip(d.id)) continue;
    try {
      let doc = d.doc;
      const r = await repo.saveSchema(d.id, doc, d.base).catch((e) => {
        const both = e instanceof repo.ConflictError && d.from ? mergeDocs(d.from, d.doc, e.server) : null;
        if (!both) throw e;
        return repo.saveSchema(d.id, (doc = both), e.server.version);
      });
      const s = get().schemas[d.id];
      if (s) putSchema({ ...s, ...doc, version: r.version, updated_at: r.updated_at });
      const cur = await getDraft(d.id);
      if (cur && cur.base === d.base && sameDoc(cur.doc, d.doc)) await delDraft(d.id);
    } catch (e) {
      if (e instanceof repo.GoneError) await delDraft(d.id);
      else left++;
    }
  }
  return left;
}

/* ─────────────── repasos ─────────────── */
const pendingReviews = async () => (await kv.get<Record<string, Review>>(k.pending())) ?? {};
let chain: Promise<unknown> = Promise.resolve();
const inOrder = <T,>(fn: () => Promise<T>) => {
  const p = chain.then(fn, fn);
  chain = p.catch(() => {});
  return p;
};
/** Sube los repasos pendientes. Devuelve cuántos quedan por no tener conexión. */
export const flushReviews = (alive?: Set<string>) =>
  inOrder(async () => {
    const pend = Object.values(await pendingReviews());
    if (!pend.length) return 0;
    const known = alive ? pend.filter((r) => alive.has(r.schema_id)) : pend;
    try {
      await repo.putReviews(known);
    } catch (e) {
      if (repo.isNetworkError(e)) throw e;
      // uno malo (su esquema ya no existe) no puede tirar los demás
      for (const r of known) await repo.putReviews([r]).catch((err) => (repo.isNetworkError(err) ? Promise.reject(err) : null));
    }
    await kv.del(k.pending());
    return 0;
  });
/** ¿Queda algo de los repasos sin subir? */
export const unsentReviews = async () => {
  await flushReviews().catch(() => {});
  return Object.keys(await pendingReviews()).length;
};

export function grade(card: Card, g: Grade): Review {
  const r = schedule(get().reviews[card.key], card, g);
  set((l) => ({ reviews: { ...l.reviews, [card.key]: r } }));
  void inOrder(async () => {
    if (repo.isCloud) await kv.set(k.reviews(), get().reviews);
    try {
      await repo.putReviews([r]);
    } catch {
      await kv.set(k.pending(), { ...(await pendingReviews()), [card.key]: r });
    }
  });
  return r;
}

/* ─────────────── copia de seguridad ─────────────── */
interface Backup {
  app: "laboratorio";
  format: 2;
  exported_at: string;
  schemas: (SchemaDoc & Pick<Schema, "id" | "category">)[];
  reviews: Review[];
}
export function makeBackup(): Backup {
  const { reviews } = get();
  const list = activeSchemas(get());
  const ids = new Set(list.map((s) => s.id));
  return {
    app: "laboratorio",
    format: 2,
    exported_at: new Date().toISOString(),
    schemas: list.map(({ id, category, title, description, nodes }) => ({ id, category, title, description, nodes })),
    reviews: Object.values(reviews).filter((r) => ids.has(r.schema_id)),
  };
}
/** Restaurar siempre añade: nunca pisa lo que ya tienes. Conserva conexiones y progreso. */
export async function restoreBackup(text: string, onProgress: (done: number, total: number) => void): Promise<number> {
  let b: Backup;
  try {
    b = JSON.parse(text);
  } catch {
    throw new Error("Este archivo no es una copia de Laboratorio.");
  }
  const cats = ["guardia", "pasajes", "derribos"];
  if (b?.app !== "laboratorio" || !Array.isArray(b.schemas) || !b.schemas.every((s) => cats.includes(s?.category) && Array.isArray(s.nodes) && s.nodes.length))
    throw new Error("Este archivo no es una copia de Laboratorio.");
  const ids = new Map(b.schemas.map((s) => [s.id, crypto.randomUUID() as string]));
  let done = 0;
  for (const s of b.schemas) {
    const nodes = s.nodes.map((n) => (n.links ? { ...n, links: n.links.map((l) => ({ ...l, schemaId: ids.get(l.schemaId) ?? l.schemaId })) } : n));
    putSchema(await repo.insertSchema(s.category, { title: String(s.title), description: String(s.description ?? ""), nodes }, ids.get(s.id)));
    onProgress(++done, b.schemas.length);
  }
  const reviews = (Array.isArray(b.reviews) ? b.reviews : []).filter((r) => ids.has(r.schema_id)).map((r) => ({ ...r, schema_id: ids.get(r.schema_id)! }));
  await repo.putReviews(reviews);
  set((l) => ({ reviews: { ...l.reviews, ...Object.fromEntries(reviews.map((r) => [reviewKey(r.schema_id, r.node_id), r])) } }));
  return done;
}

/** Al salir de la cuenta no queda nada tuyo en este dispositivo. */
export async function forgetDevice() {
  const { uid } = get();
  if (uid) await kv.clear(`${uid}/`);
  repo.forgetUid();
  set({ uid: null, ready: false, schemas: {}, reviews: {} });
}
