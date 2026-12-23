"use client";
import { createClient, isAuthRetryableFetchError, type Session, type SupabaseClient } from "@supabase/supabase-js";
import type { Review, Schema, SchemaDoc, SchemaVersion, SharedSchema } from "./types";
import { cleanDoc, sameDoc, sanitizeNode } from "./tree";

const URL_ = process.env.NEXT_PUBLIC_SUPABASE_URL;
const KEY = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;

export const isCloud = Boolean(URL_ && KEY);

/** Otro dispositivo (u otra pestaña) guardó este esquema después de que lo abrieras. */
export class ConflictError extends Error {
  constructor(public server: Schema) {
    super("conflict");
  }
}
/** El esquema ya no existe o está en la papelera. */
export class GoneError extends Error {}

export const isNetworkError = (e: unknown) =>
  (typeof navigator !== "undefined" && !navigator.onLine) || /Failed to fetch|NetworkError|Load failed|network|timed? ?out|\b50[234]\b/i.test((e as { message?: string })?.message ?? String(e));

/** Traduce los errores de Supabase a mensajes que entiende cualquiera. */
export function friendlyError(e: unknown): string {
  const msg = (e as { message?: string })?.message ?? String(e);
  if (/máximo de 500/.test(msg)) return "Has llegado al máximo de 500 esquemas. Borra alguno y vacía la papelera para crear más.";
  if (/schemas_nodes_size|too large|payload/i.test(msg)) return "Este esquema es demasiado grande para guardarlo. Divide la rama en otro esquema.";
  if (isNetworkError(e)) return "No hay conexión. Inténtalo cuando vuelvas a tener internet.";
  if (/JWT|session|not authenticated|401|permission denied/i.test(msg)) return "Tu sesión ha caducado. Vuelve a entrar.";
  return "No se ha podido completar. Inténtalo de nuevo en unos segundos.";
}

let _sb: SupabaseClient | null = null;
export function supabase(): SupabaseClient {
  if (!isCloud) throw new Error("Supabase no está configurado");
  _sb ??= createClient(URL_!, KEY!, { auth: { persistSession: true, autoRefreshToken: true } });
  return _sb;
}

/* ─────────────── sesión ─────────────── */
const UID_KEY = "laboratorio.uid";
/** Sin conexión y con la sesión caducada seguimos sabiendo quién eres, para abrir lo que hay en este dispositivo. */
export async function readSession(): Promise<{ session: Session | null; uid: string | null }> {
  if (!isCloud) return { session: null, uid: "local" };
  const { data, error } = await supabase().auth.getSession();
  if (data.session) {
    localStorage.setItem(UID_KEY, data.session.user.id);
    return { session: data.session, uid: data.session.user.id };
  }
  const offline = Boolean(error && (isAuthRetryableFetchError(error) || isNetworkError(error)));
  return { session: null, uid: offline ? localStorage.getItem(UID_KEY) : null };
}
/** Quién usó este dispositivo por última vez y sigue con sesión guardada: permite pintar antes de comprobarla. */
export function rememberedUid(): string | null {
  if (!isCloud) return "local";
  try {
    const signedIn = Object.keys(localStorage).some((key) => /^sb-.+-auth-token$/.test(key));
    return signedIn ? localStorage.getItem(UID_KEY) : null;
  } catch {
    return null;
  }
}
export const forgetUid = () => localStorage.removeItem(UID_KEY);

/* ─────────────── almacenamiento local (sin Supabase) ─────────────── */
const LS = "laboratorio.schemas.v1";
const LS_REVIEWS = "laboratorio.reviews.v1";
const LS_VERSIONS = "laboratorio.versions.v1";
function readLS<T>(key: string): T[] {
  try {
    return JSON.parse(localStorage.getItem(key) || "[]");
  } catch {
    return [];
  }
}
const writeLS = (key: string, all: unknown[]) => localStorage.setItem(key, JSON.stringify(all));
const localSchemas = () => readLS<Schema>(LS).map((s) => ({ ...s, version: s.version ?? 1, share_token: null, deleted_at: s.deleted_at ?? null }));

/* ─────────────── esquemas ─────────────── */
const COLS = "id, category, title, description, nodes, created_at, updated_at, version, share_token, deleted_at";
export type SchemaHead = Pick<Schema, "id" | "version" | "share_token" | "deleted_at">;

/** Solo identificadores y versión: con esto sabemos qué hay que descargar y qué ya tenemos. */
export async function listHeads(): Promise<SchemaHead[]> {
  if (!isCloud) return localSchemas();
  const { data, error } = await supabase().from("schemas").select("id, version, share_token, deleted_at");
  if (error) throw error;
  return data as SchemaHead[];
}

export async function getSchemas(ids: string[]): Promise<Schema[]> {
  if (!isCloud) return localSchemas().filter((s) => ids.includes(s.id));
  const out: Schema[] = [];
  for (let i = 0; i < ids.length; i += 25) {
    const { data, error } = await supabase().from("schemas").select(COLS).in("id", ids.slice(i, i + 25));
    if (error) throw error;
    out.push(...(data as Schema[]));
  }
  return out;
}

/** Con mala cobertura es mejor seguir con lo que hay aquí que esperar sin fin. */
export const withTimeout = <T,>(p: Promise<T>, ms = 8000): Promise<T> => Promise.race([p, new Promise<never>((_, no) => setTimeout(() => no(new Error("network timeout")), ms))]);

export async function getSchema(id: string): Promise<Schema | null> {
  if (!isCloud) return localSchemas().find((s) => s.id === id) ?? null;
  const { data, error } = await supabase().from("schemas").select(COLS).eq("id", id).maybeSingle();
  if (error) throw error;
  return data as Schema | null;
}

export async function insertSchema(category: Schema["category"], input: SchemaDoc, id = crypto.randomUUID() as string): Promise<Schema> {
  const doc = cleanDoc(input);
  if (!isCloud) {
    const now = new Date().toISOString();
    const s: Schema = { id, category, ...doc, created_at: now, updated_at: now, version: 1, share_token: null, deleted_at: null };
    writeLS(LS, [s, ...localSchemas()]);
    return s;
  }
  const { data, error } = await supabase().from("schemas").insert({ id, category, ...doc }).select(COLS).single();
  if (error) throw error;
  return data as Schema;
}

/** Guarda solo si nadie más ha guardado desde `base`. Devuelve la versión nueva. */
export async function saveSchema(id: string, input: SchemaDoc, base: number): Promise<{ version: number; updated_at: string }> {
  const doc = cleanDoc(input);
  if (!isCloud) {
    const all = localSchemas();
    const cur = all.find((s) => s.id === id);
    if (!cur) throw new GoneError();
    if (cur.version !== base) {
      if (sameDoc(cur, doc)) return cur;
      throw new ConflictError(cur);
    }
    const versions = readLS<SchemaVersion & { schema_id: string; doc: SchemaDoc; saved: number }>(LS_VERSIONS);
    const last = versions.filter((v) => v.schema_id === id).at(-1);
    if (!last || Date.now() - last.saved > 600000 || doc.nodes.length <= cur.nodes.length - 5) {
      versions.push({ id: Date.now(), schema_id: id, title: cur.title, node_count: cur.nodes.length, edited_at: cur.updated_at, saved: Date.now(), doc: { title: cur.title, description: cur.description, nodes: cur.nodes } });
      writeLS(LS_VERSIONS, versions.slice(-40));
    }
    const next = { ...cur, ...doc, version: base + 1, updated_at: new Date().toISOString() };
    writeLS(LS, all.map((s) => (s.id === id ? next : s)));
    return next;
  }
  const { data, error } = await supabase().from("schemas").update(doc).eq("id", id).eq("version", base).select("version, updated_at").maybeSingle();
  if (error) throw error;
  if (data) return data as { version: number; updated_at: string };
  const server = await getSchema(id);
  if (!server) throw new GoneError();
  // La vez anterior sí llegó, pero se cortó la respuesta: no hay conflicto de verdad
  if (sameDoc(server, doc)) return server;
  throw new ConflictError(server);
}

export async function patchSchema(id: string, patch: Partial<Pick<Schema, "share_token" | "deleted_at">>): Promise<void> {
  if (!isCloud) {
    writeLS(LS, localSchemas().map((s) => (s.id === id ? { ...s, ...patch } : s)));
    return;
  }
  const { error } = await supabase().from("schemas").update(patch).eq("id", id);
  if (error) throw error;
}

export async function destroySchemas(ids: string[]): Promise<void> {
  if (!ids.length) return;
  if (!isCloud) {
    writeLS(LS, localSchemas().filter((s) => !ids.includes(s.id)));
    writeLS(LS_REVIEWS, readLS<Review>(LS_REVIEWS).filter((r) => !ids.includes(r.schema_id)));
    return;
  }
  const { error } = await supabase().from("schemas").delete().in("id", ids);
  if (error) throw error;
}

/* ─────────────── historial ─────────────── */
export async function listVersions(schemaId: string): Promise<SchemaVersion[]> {
  if (!isCloud) return readLS<SchemaVersion & { schema_id: string }>(LS_VERSIONS).filter((v) => v.schema_id === schemaId).reverse();
  const { data, error } = await supabase().from("schema_versions").select("id, title, node_count, edited_at").eq("schema_id", schemaId).order("id", { ascending: false });
  if (error) throw error;
  return data as SchemaVersion[];
}
export async function getVersion(id: number): Promise<SchemaDoc> {
  if (!isCloud) return readLS<{ id: number; doc: SchemaDoc }>(LS_VERSIONS).find((v) => v.id === id)!.doc;
  const { data, error } = await supabase().from("schema_versions").select("title, description, nodes").eq("id", id).single();
  if (error) throw error;
  return cleanDoc(data as SchemaDoc);
}

/* ─────────────── repasos ─────────────── */
const PAGE = 1000;
export async function listReviews(): Promise<Review[]> {
  if (!isCloud) return readLS<Review>(LS_REVIEWS);
  const out: Review[] = [];
  for (let from = 0; ; from += PAGE) {
    const { data, error } = await supabase()
      .from("reviews")
      .select("schema_id, node_id, stage, reps, lapses, due_at, last_at")
      .order("schema_id")
      .order("node_id")
      .range(from, from + PAGE - 1);
    if (error) throw error;
    out.push(...(data as Review[]));
    if (data.length < PAGE) return out;
  }
}
export async function putReviews(rows: Review[]): Promise<void> {
  if (!rows.length) return;
  if (!isCloud) {
    const keys = new Set(rows.map((r) => `${r.schema_id}:${r.node_id}`));
    writeLS(LS_REVIEWS, [...readLS<Review>(LS_REVIEWS).filter((r) => !keys.has(`${r.schema_id}:${r.node_id}`)), ...rows]);
    return;
  }
  for (let i = 0; i < rows.length; i += 500) {
    const { error } = await supabase().from("reviews").upsert(rows.slice(i, i + 500), { onConflict: "schema_id,node_id" });
    if (error) throw error;
  }
}

/* ─────────────── compartir y cuenta ─────────────── */
export async function getShared(token: string): Promise<SharedSchema | null> {
  const { data, error } = await supabase().rpc("get_shared_schema", { token });
  if (error) {
    if (/invalid input syntax/i.test(error.message)) return null;
    throw error;
  }
  if (!data) return null;
  const s = data as SharedSchema;
  return { ...s, nodes: s.nodes.map(sanitizeNode) };
}
export async function deleteMyAccount(): Promise<void> {
  const { error } = await supabase().rpc("delete_my_account");
  if (error) throw error;
  await supabase().auth.signOut({ scope: "local" });
}
