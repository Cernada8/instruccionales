"use client";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { useCallback, useEffect, useMemo } from "react";
import TopBar from "@/components/ui/TopBar";
import { CATEGORIES } from "@/lib/categories";
import { useHud } from "@/lib/hud-store";
import { activeSchemas, useLibrary } from "@/lib/library";
import { buildSession } from "@/lib/study";
import type { CategoryId } from "@/lib/types";

export default function Home() {
  const router = useRouter();
  const { hover, setHover, setScene, setEnter } = useHud();
  const { schemas, reviews, ready } = useLibrary();
  const list = useMemo(() => activeSchemas({ schemas }), [schemas]);
  const session = useMemo(() => buildSession(list, reviews), [list, reviews]);
  const count = (id: CategoryId) => list.filter((s) => s.category === id).length;
  const due = session.due.length, fresh = session.fresh.length;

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
        <div className="home-head">
          <h1 className="home-title">LABORATORIO</h1>
        </div>
        <div />
        <nav className="portals" aria-label="Categorías">
          {CATEGORIES.map((c) => {
            const n = ready ? count(c.id) : undefined;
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
                <span className="portal-bar" aria-hidden />
                <span className="portal-meta">
                  <span>{n === undefined ? "—" : n === 1 ? "1 esquema" : `${n} esquemas`}</span>
                  <span aria-hidden>Entrar</span>
                </span>
              </button>
            );
          })}
        </nav>
        <div className="home-foot">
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
    </>
  );
}
