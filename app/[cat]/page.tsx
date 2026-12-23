"use client";
import Link from "next/link";
import { notFound, useParams, useRouter } from "next/navigation";
import { useEffect, useMemo, useState } from "react";
import TopBar from "@/components/ui/TopBar";
import ImportModal from "@/components/ui/ImportModal";
import { Copy, Plus, Trash, Upload } from "@/components/ui/icons";
import { getCategory } from "@/lib/categories";
import { useHud } from "@/lib/hud-store";
import { activeSchemas, createSchema, duplicateSchema, trash, useLibrary } from "@/lib/library";
import { friendlyError } from "@/lib/repo";
import { SAMPLE } from "@/lib/sample";
import { fold } from "@/lib/search";
import { cardsOf, mastery } from "@/lib/study";
import { importMarkdown } from "@/lib/tree";
import type { Schema } from "@/lib/types";
import { toast } from "@/lib/ui-store";

const fmtDate = (iso: string) =>
  new Date(iso).toLocaleDateString("es-ES", { day: "numeric", month: "short", year: "numeric" });

export default function CategoryPage() {
  const { cat } = useParams<{ cat: string }>();
  const category = getCategory(cat);
  const router = useRouter();
  const setScene = useHud((s) => s.setScene);
  const { schemas, reviews, ready } = useLibrary();
  const [q, setQ] = useState("");
  const [importing, setImporting] = useState(false);

  useEffect(() => {
    if (category) setScene("category", category.id);
  }, [category, setScene]);

  const items = useMemo(
    () =>
      activeSchemas({ schemas })
        .filter((s) => s.category === category?.id)
        .map((s) => {
          const cards = cardsOf(s);
          return { s, videos: s.nodes.reduce((a, n) => a + n.videos.length, 0), cards: cards.length, known: cards.filter((c) => mastery(reviews[c.key]) >= 2).length };
        }),
    [schemas, reviews, category],
  );
  const filtered = useMemo(() => {
    const w = fold(q.trim());
    return w ? items.filter(({ s }) => fold(`${s.title} ${s.description}`).includes(w)) : items;
  }, [items, q]);

  if (!category) notFound();

  const attempt = async (fn: () => Promise<void>) => {
    try {
      await fn();
    } catch (e) {
      toast(friendlyError(e), { tone: "error" });
    }
  };
  const open = (s: Schema) => router.push(`/${category.id}/${s.id}`);
  const create = () => attempt(async () => open(await createSchema(category.id)));
  const createSample = () => attempt(async () => open(await createSchema(category.id, importMarkdown(SAMPLE, "Ejemplo"))));
  const duplicate = (s: Schema) => attempt(async () => void (await duplicateSchema(s.id)));
  const remove = (s: Schema) =>
    attempt(async () => {
      await trash(s.id);
      toast(`«${s.title}» está en la papelera`, { action: { label: "Deshacer", run: () => void attempt(() => trash(s.id, false)) } });
    });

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
            {items.length > 3 && (
              <input className="search" type="search" placeholder="Buscar esquema" aria-label="Buscar esquema" value={q} onChange={(e) => setQ(e.target.value)} />
            )}
          </div>

          {ready && items.length === 0 && (
            <div className="hud-panel empty">
              <h3>Aún no hay esquemas de {category.name.toLowerCase()}</h3>
              <p>Importa tus mapas de XMind tal cual o empieza uno desde cero.</p>
              <ol>
                <li>Cada nodo es un paso o un detalle. Tócalo y pulsa + para colgar otro dentro.</li>
                <li>Pega enlaces de YouTube o Bilibili en los detalles del nodo y elige el minuto exacto.</li>
                <li>Todo se guarda solo. Después, «Repasar» te pregunta las técnicas para que se te queden.</li>
              </ol>
              <div className="empty-actions">
                <button className="btn" onClick={createSample}>
                  Abrir un ejemplo
                </button>
              </div>
            </div>
          )}

          <ul className="schema-list">
            {filtered.map(({ s, videos, cards, known }, i) => (
              <li key={s.id} className="schema-card hud-panel" onMouseEnter={() => useHud.setState({ vial: i })} onMouseLeave={() => useHud.setState({ vial: null })} onClick={() => router.push(`/${category.id}/${s.id}`)}>
                <h3>
                  <Link href={`/${category.id}/${s.id}`} onClick={(e) => e.stopPropagation()}>
                    {s.title}
                  </Link>
                </h3>
                {s.description && <p>{s.description}</p>}
                <div className="schema-stats">
                  <span>
                    <b>{s.nodes.length}</b> nodos
                  </span>
                  <span>
                    <b>{videos}</b> {videos === 1 ? "vídeo" : "vídeos"}
                  </span>
                  <span>{fmtDate(s.updated_at)}</span>
                </div>
                {known > 0 && (
                  <div className="known" role="img" aria-label={`Te sabes ${known} de ${cards} técnicas`} title={`Te sabes ${known} de ${cards} técnicas`}>
                    <i style={{ width: `${(known / cards) * 100}%` }} />
                  </div>
                )}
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
          onImport={(docs) =>
            attempt(async () => {
              const made: Schema[] = [];
              for (const d of docs) made.push(await createSchema(category.id, d));
              setImporting(false);
              if (made.length === 1) open(made[0]);
              else toast(`${made.length} esquemas importados`);
            })
          }
        />
      )}
    </>
  );
}
