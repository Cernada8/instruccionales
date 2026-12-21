"use client";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import type { CategoryId, Schema, SchemaSummary, TreeNode } from "./types";
import { LIMITS, newNode, sanitizeNode } from "./tree";

const URL_ = process.env.NEXT_PUBLIC_SUPABASE_URL;
const KEY = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;

export const isCloud = Boolean(URL_ && KEY);

/** Traduce los errores de Supabase a mensajes que entiende cualquiera. */
export function friendlyError(e: unknown): string {
  const msg = (e as { message?: string })?.message ?? String(e);
  if (/máximo de 500/.test(msg)) return "Has llegado al máximo de 500 esquemas. Borra alguno para crear más.";
  if (/schemas_nodes_size|too large|payload/i.test(msg)) return "Este esquema es demasiado grande para guardarlo. Divide la rama en otro esquema.";
  if (/JWT|session|not authenticated|401/i.test(msg)) return "Tu sesión ha caducado. Vuelve a entrar.";
  if (/Failed to fetch|NetworkError|network/i.test(msg)) return "Sin conexión. Los cambios se guardarán cuando vuelvas a tener internet.";
  return "No se ha podido guardar. Inténtalo de nuevo en unos segundos.";
}

let _sb: SupabaseClient | null = null;
export function supabase(): SupabaseClient {
  if (!isCloud) throw new Error("Supabase no está configurado");
  if (!_sb) _sb = createClient(URL_!, KEY!, { auth: { persistSession: true, autoRefreshToken: true } });
  return _sb;
}

const summarize = (s: Schema): SchemaSummary => {
  const { nodes, ...rest } = s;
  return {
    ...rest,
    nodeCount: nodes.length,
    videoCount: nodes.reduce((a, n) => a + n.videos.length, 0),
  };
};

/* ─────────────── almacenamiento local (sin Supabase) ─────────────── */
const LS_KEY = "laboratorio.schemas.v1";
const readLocal = (): Schema[] => {
  if (typeof window === "undefined") return [];
  try {
    return JSON.parse(localStorage.getItem(LS_KEY) || "[]");
  } catch {
    return [];
  }
};
const writeLocal = (all: Schema[]) => localStorage.setItem(LS_KEY, JSON.stringify(all));

/* ─────────────── API ─────────────── */
export async function listSchemas(category: CategoryId): Promise<SchemaSummary[]> {
  if (!isCloud) {
    return readLocal()
      .filter((s) => s.category === category)
      .sort((a, b) => b.updated_at.localeCompare(a.updated_at))
      .map(summarize);
  }
  const { data, error } = await supabase()
    .from("schemas")
    .select("id, category, title, description, nodes, created_at, updated_at")
    .eq("category", category)
    .order("updated_at", { ascending: false });
  if (error) throw error;
  return (data as Schema[]).map(summarize);
}

export async function countByCategory(): Promise<Record<CategoryId, number>> {
  const out: Record<CategoryId, number> = { guardia: 0, pasajes: 0, derribos: 0 };
  if (!isCloud) {
    readLocal().forEach((s) => (out[s.category] += 1));
    return out;
  }
  const { data, error } = await supabase().from("schemas").select("category");
  if (error) throw error;
  (data as { category: CategoryId }[]).forEach((r) => (out[r.category] += 1));
  return out;
}

export async function getSchema(id: string): Promise<Schema | null> {
  if (!isCloud) return readLocal().find((s) => s.id === id) ?? null;
  const { data, error } = await supabase().from("schemas").select("*").eq("id", id).maybeSingle();
  if (error) throw error;
  return data as Schema | null;
}

export async function createSchema(
  category: CategoryId,
  title = "Nuevo esquema",
  nodes?: TreeNode[],
  description = "",
): Promise<Schema> {
  title = title.slice(0, LIMITS.title) || "Nuevo esquema";
  const initial = (nodes ?? [newNode(null, title)]).slice(0, LIMITS.nodes).map(sanitizeNode);
  if (!isCloud) {
    const now = new Date().toISOString();
    const s: Schema = { id: crypto.randomUUID(), category, title, description, nodes: initial, created_at: now, updated_at: now };
    writeLocal([s, ...readLocal()]);
    return s;
  }
  const { data, error } = await supabase()
    .from("schemas")
    .insert({ category, title, description, nodes: initial })
    .select("*")
    .single();
  if (error) throw error;
  return data as Schema;
}

export async function saveSchema(input: Pick<Schema, "id" | "title" | "description" | "nodes">): Promise<void> {
  const s = {
    id: input.id,
    title: input.title.slice(0, LIMITS.title) || "Sin título",
    description: input.description.slice(0, 2000),
    nodes: input.nodes.slice(0, LIMITS.nodes).map(sanitizeNode),
  };
  if (!isCloud) {
    const all = readLocal();
    const i = all.findIndex((x) => x.id === s.id);
    if (i >= 0) all[i] = { ...all[i], ...s, updated_at: new Date().toISOString() };
    writeLocal(all);
    return;
  }
  const { error } = await supabase()
    .from("schemas")
    .update({ title: s.title, description: s.description, nodes: s.nodes })
    .eq("id", s.id);
  if (error) throw error;
}

export async function deleteSchema(id: string): Promise<void> {
  if (!isCloud) {
    writeLocal(readLocal().filter((s) => s.id !== id));
    return;
  }
  const { error } = await supabase().from("schemas").delete().eq("id", id);
  if (error) throw error;
}

export async function duplicateSchema(id: string): Promise<Schema | null> {
  const s = await getSchema(id);
  if (!s) return null;
  return createSchema(s.category, `${s.title} (copia)`, s.nodes, s.description);
}
