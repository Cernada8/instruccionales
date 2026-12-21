"use client";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import type { CategoryId, Schema, SchemaSummary, TreeNode } from "./types";
import { newNode } from "./tree";

const URL_ = process.env.NEXT_PUBLIC_SUPABASE_URL;
const KEY = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;

export const isCloud = Boolean(URL_ && KEY);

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
const LS_KEY = "kuzushi.schemas.v1";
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
  const initial = nodes ?? [newNode(null, title)];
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

export async function saveSchema(s: Pick<Schema, "id" | "title" | "description" | "nodes">): Promise<void> {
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
