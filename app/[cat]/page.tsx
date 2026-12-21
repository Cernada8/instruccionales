"use client";
import Link from "next/link";
import { notFound, useParams, useRouter } from "next/navigation";
import { useEffect, useMemo, useState } from "react";
import TopBar from "@/components/ui/TopBar";
import ImportModal from "@/components/ui/ImportModal";
import { Copy, Plus, Trash, Upload } from "@/components/ui/icons";
import { getCategory } from "@/lib/categories";
import { useHud } from "@/lib/hud-store";
import { createSchema, deleteSchema, duplicateSchema, friendlyError, listSchemas } from "@/lib/repo";
import { importMarkdown } from "@/lib/tree";

const SAMPLE = `# Ejemplo: barrido desde media guardia
## Entrada
- Underhook profundo por debajo de la axila
  - Cabeza pegada a su pecho
  - ⚠️ No dejar el codo lejos del cuerpo
## Barrido
1. Agarro su talón con la mano libre
2. Subo a rodilla y empujo con el hombro
3. 🔑 El peso va hacia su pierna atrapada
## Si me hace crossface
- 🔁 Frame en la cara y recupero la rodilla
`;
import type { SchemaSummary } from "@/lib/types";

const fmtDate = (iso: string) =>
  new Date(iso).toLocaleDateString("es-ES", { day: "numeric", month: "short", year: "numeric" });

export default function CategoryPage() {
  const { cat } = useParams<{ cat: string }>();
  const category = getCategory(cat);
  const router = useRouter();
  const setScene = useHud((s) => s.setScene);
  const [items, setItems] = useState<SchemaSummary[] | null>(null);
  const [q, setQ] = useState("");
  const [importing, setImporting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!category) return;
    setScene("category", category.id);
    listSchemas(category.id)
      .then(setItems)
      .catch((e) => {
        setError(friendlyError(e));
        setItems([]);
      });
  }, [category, setScene]);

  const filtered = useMemo(() => {
    if (!items) return [];
    const s = q.trim().toLowerCase();
    return s ? items.filter((i) => (i.title + " " + i.description).toLowerCase().includes(s)) : items;
  }, [items, q]);

  if (!category) notFound();

  const create = async () => {
    try {
      const s = await createSchema(category.id, "Nuevo esquema");
      router.push(`/${category.id}/${s.id}`);
    } catch (e) {
      setError(friendlyError(e));
    }
  };

  const createSample = async () => {
    try {
      const d = importMarkdown(SAMPLE, "Ejemplo");
      const s = await createSchema(category.id, d.title, d.nodes);
      router.push(`/${category.id}/${s.id}`);
    } catch (e) {
      setError(friendlyError(e));
    }
  };

  const remove = async (s: SchemaSummary) => {
    if (!confirm(`¿Eliminar "${s.title}"? No se puede deshacer.`)) return;
    try {
      await deleteSchema(s.id);
      setItems((prev) => prev?.filter((x) => x.id !== s.id) ?? null);
    } catch (e) {
      setError(friendlyError(e));
    }
  };

  const duplicate = async (s: SchemaSummary) => {
    try {
      await duplicateSchema(s.id);
      setItems(await listSchemas(category.id));
    } catch (e) {
      setError(friendlyError(e));
    }
  };

  return (
    <>
      <TopBar crumbs={[{ label: category.name }]} />
      <main className="cat-page" style={{ ["--accent" as string]: category.color }}>
        <div className="cat-col">
          <h1 className="cat-title">{category.name}</h1>
          <p className="cat-blurb">{category.blurb}</p>
          <div className="cat-actions">
            <button className="btn primary" onClick={create}>
              <Plus /> Nuevo esquema
            </button>
            <button className="btn" onClick={() => setImporting(true)}>
              <Upload /> Importar .xmind
            </button>
            {items && items.length > 3 && (
              <input className="search" type="search" placeholder="Buscar esquema" aria-label="Buscar esquema" value={q} onChange={(e) => setQ(e.target.value)} />
            )}
          </div>
          {error && <p className="err" role="alert">{error}</p>}

          {items && items.length === 0 && (
            <div className="hud-panel empty">
              <h3>Aún no hay esquemas de {category.name.toLowerCase()}</h3>
              <p>Importa tus mapas de XMind tal cual o empieza uno desde cero.</p>
              <ol>
                <li>Cada nodo es un paso o un detalle. Con <kbd>Tab</kbd> creas uno dentro y con <kbd>Enter</kbd> otro al lado.</li>
                <li>Pega enlaces de YouTube o Bilibili en el panel derecho y elige el minuto exacto.</li>
                <li>Todo se guarda solo y solo lo ves tú.</li>
              </ol>
              <div className="empty-actions">
                <button className="btn" onClick={createSample}>
                  Abrir un ejemplo
                </button>
              </div>
            </div>
          )}

          <ul className="schema-list">
            {filtered.map((s) => (
              <li key={s.id} className="schema-card hud-panel" onClick={() => router.push(`/${category.id}/${s.id}`)}>
                <h3>
                  <Link href={`/${category.id}/${s.id}`} onClick={(e) => e.stopPropagation()}>
                    {s.title}
                  </Link>
                </h3>
                {s.description && <p>{s.description}</p>}
                <div className="schema-stats">
                  <span>
                    <b>{s.nodeCount}</b> nodos
                  </span>
                  <span>
                    <b>{s.videoCount}</b> vídeos
                  </span>
                  <span>{fmtDate(s.updated_at)}</span>
                </div>
                <div className="card-tools" onClick={(e) => e.stopPropagation()}>
                  <button className="btn icon ghost" title="Duplicar" aria-label={`Duplicar ${s.title}`} onClick={() => duplicate(s)}>
                    <Copy />
                  </button>
                  <button className="btn icon ghost danger" title="Eliminar" aria-label={`Eliminar ${s.title}`} onClick={() => remove(s)}>
                    <Trash />
                  </button>
                </div>
              </li>
            ))}
          </ul>
        </div>
      </main>
      {importing && (
        <ImportModal
          onClose={() => setImporting(false)}
          onImport={async (docs) => {
            const created = [];
            try {
              for (const d of docs) created.push(await createSchema(category.id, d.title, d.nodes));
            } catch (e) {
              setError(friendlyError(e));
            }
            setImporting(false);
            if (created.length === 1) router.push(`/${category.id}/${created[0].id}`);
            else setItems(await listSchemas(category.id));
          }}
        />
      )}
    </>
  );
}
