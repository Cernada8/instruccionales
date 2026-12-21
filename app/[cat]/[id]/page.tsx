"use client";
import Link from "next/link";
import { useParams } from "next/navigation";
import { useEffect, useState } from "react";
import Editor from "@/components/editor/Editor";
import TopBar from "@/components/ui/TopBar";
import { getCategory } from "@/lib/categories";
import { useHud } from "@/lib/hud-store";
import { getSchema } from "@/lib/repo";
import type { Schema } from "@/lib/types";

export default function SchemaPage() {
  const { cat, id } = useParams<{ cat: string; id: string }>();
  const category = getCategory(cat);
  const setScene = useHud((s) => s.setScene);
  const [schema, setSchema] = useState<Schema | null | undefined>(undefined);

  useEffect(() => {
    setScene("editor", category?.id ?? null);
    getSchema(id).then(setSchema).catch(() => setSchema(null));
  }, [id, category, setScene]);

  if (schema === undefined) return <TopBar crumbs={[{ label: category?.name ?? "…", href: `/${cat}` }]} />;
  if (schema === null || !category)
    return (
      <>
        <TopBar crumbs={[{ label: category?.name ?? "Inicio", href: category ? `/${cat}` : "/" }]} />
        <main className="login">
          <div className="hud-panel empty">
            <h3>Este esquema no existe o se ha eliminado</h3>
            <p style={{ marginBottom: 16 }}>Vuelve a la lista para abrir otro.</p>
            <Link className="btn" href={category ? `/${cat}` : "/"}>
              Volver
            </Link>
          </div>
        </main>
      </>
    );
  return <Editor schema={schema} />;
}
