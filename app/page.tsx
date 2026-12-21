"use client";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useState } from "react";
import TopBar from "@/components/ui/TopBar";
import { CATEGORIES } from "@/lib/categories";
import { useHud } from "@/lib/hud-store";
import { countByCategory } from "@/lib/repo";
import type { CategoryId } from "@/lib/types";

export default function Home() {
  const router = useRouter();
  const { hover, setHover, setScene, setEnter } = useHud();
  const [counts, setCounts] = useState<Record<CategoryId, number> | null>(null);

  useEffect(() => {
    setScene("home");
    countByCategory().then(setCounts).catch(() => setCounts(null));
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
          <h1 className="home-title">KUZUSHI</h1>
          <p className="home-sub">Tus instruccionales, convertidos en mapas que se leen de un vistazo. Elige por dónde empezar.</p>
        </div>
        <div />
        <nav className="portals" aria-label="Categorías">
          {CATEGORIES.map((c) => {
            const n = counts?.[c.id];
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
        <p className="home-foot">También puedes pulsar sobre cada holograma</p>
      </main>
    </>
  );
}
