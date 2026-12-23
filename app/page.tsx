"use client";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { useCallback, useEffect, useMemo, useState } from "react";
import ImportModal from "@/components/ui/ImportModal";
import TopBar from "@/components/ui/TopBar";
import { CATEGORIES } from "@/lib/categories";
import { useHud } from "@/lib/hud-store";
import { activeSchemas, createSchema, useLibrary } from "@/lib/library";
import { labStats } from "@/lib/lab-stats";
import { friendlyError } from "@/lib/repo";
import { SAMPLE } from "@/lib/sample";
import { buildSession } from "@/lib/study";
import { importMarkdown } from "@/lib/tree";
import type { CategoryId, TreeNode } from "@/lib/types";
import { toast } from "@/lib/ui-store";

export default function Home() {
  const router = useRouter();
  const { hover, setHover, setScene, setEnter } = useHud();
  const { schemas, reviews, ready } = useLibrary();
  const list = useMemo(() => activeSchemas({ schemas }), [schemas]);
  const stats = useMemo(() => labStats(list, reviews), [list, reviews]);
  const session = useMemo(() => buildSession(list, reviews), [list, reviews]);
  const count = (id: CategoryId) => list.filter((s) => s.category === id).length;
  const due = session.due.length, fresh = session.fresh.length;

  const [importing, setImporting] = useState(false);
  const start = async (docs: { title: string; nodes: TreeNode[] }[]) => {
    try {
      let last;
      for (const d of docs) last = await createSchema("guardia", d);
      setImporting(false);
      if (last) router.push(docs.length === 1 ? `/guardia/${last.id}` : "/guardia");
    } catch (e) {
      toast(friendlyError(e), { tone: "error" });
    }
  };

  useEffect(() => {
    setScene("home");
    CATEGORIES.forEach((c) => router.prefetch(`/${c.id}`));
  }, [setScene, router]);

  const enter = useCallback(
    (id: CategoryId) => {
      const hud = useHud.getState();
      if (hud.warping) return;
      useHud.setState({ focus: id, warping: true, hover: id });
      const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
      setTimeout(() => router.push(`/${id}`), reduced ? 0 : 650);
    },
    [router],
  );

  useEffect(() => {
    setEnter(enter);
    return () => setEnter(null);
  }, [enter, setEnter]);

  return (
    <>
      <TopBar />
      <main className="home">
        <h1 className="sr-only">Laboratorio</h1>
        <div />
        <nav className="portals" aria-label="Categorías">
          {CATEGORIES.map((c) => {
            const n = ready ? count(c.id) : undefined, s = stats.byCategory[c.id];
            return (
              <button
                key={c.id}
                className={`portal hud-panel ${hover === c.id ? "is-hot" : ""}`}
                style={{ ["--c" as string]: c.color }}
                onMouseEnter={() => setHover(c.id)}
                onMouseLeave={() => setHover(null)}
                onFocus={() => setHover(c.id)}
                onBlur={() => setHover(null)}
                onClick={() => enter(c.id)}
              >
                <span className="portal-name">{c.name}</span>
                <span className="portal-blurb">{c.blurb}</span>
                <span className="portal-bar" aria-hidden>
                  <i style={{ width: `${s.total ? (s.known / s.total) * 100 : 0}%` }} />
                </span>
                <span className="portal-meta">
                  <span>{n === undefined ? "—" : n === 1 ? "1 esquema" : `${n} esquemas`}</span>
                  {s.total > 0 && <span>{s.known} de {s.total} afianzadas</span>}
                </span>
              </button>
            );
          })}
        </nav>
        <div className="home-foot">
          {ready && !list.length && (
            <>
              <button className="today is-quiet" onClick={() => void start([importMarkdown(SAMPLE, "Ejemplo")])}>
                <span>
                  <strong>Empieza con un ejemplo</strong>
                  <small>Un barrido de media guardia ya montado</small>
                </span>
              </button>
              <button className="today is-quiet" onClick={() => setImporting(true)}>
                <span>
                  <strong>Trae tus mapas de XMind</strong>
                  <small>Se guardan en Guardia</small>
                </span>
              </button>
            </>
          )}
          {due + fresh > 0 && (
            <Link className="today" href="/repaso">
              <b>{due + fresh}</b>
              <span>
                <strong>Repasar hoy</strong>
                <small>{[due && (due === 1 ? "1 técnica pendiente" : `${due} técnicas pendientes`), fresh && (fresh === 1 ? "1 nueva" : `${fresh} nuevas`)].filter(Boolean).join(" y ")}</small>
              </span>
            </Link>
          )}
          {list[0] && (
            <Link className="today is-quiet" href={`/${list[0].category}/${list[0].id}`}>
              <span>
                <strong>{list[0].title}</strong>
                <small>Seguir donde lo dejaste</small>
              </span>
            </Link>
          )}
        </div>
      </main>
      {importing && <ImportModal onClose={() => setImporting(false)} onImport={start} />}
    </>
  );
}
