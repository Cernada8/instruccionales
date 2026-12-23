"use client";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { Suspense, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { AnimatePresence } from "motion/react";
import Player from "@/components/editor/Player";
import TopBar from "@/components/ui/TopBar";
import VideoChip from "@/components/ui/VideoChip";
import { getCategory, tagColor, TAGS } from "@/lib/categories";
import { useHud } from "@/lib/hud-store";
import { activeSchemas, grade, useLibrary } from "@/lib/library";
import { buildSession, INTERVALS, mastery, nextStage, MASTERY_LABEL, type Card, type Grade } from "@/lib/study";
import type { VideoLink } from "@/lib/types";
import { dialogOpen, nodeHref } from "@/lib/ui-store";

const GRADES: { id: Grade; label: string; key: string }[] = [
  { id: "no", label: "No me sale", key: "1" },
  { id: "dudas", label: "Con dudas", key: "2" },
  { id: "sale", label: "Me sale", key: "3" },
];
const when = (d: number) => (d === 0 ? "luego" : d === 1 ? "mañana" : `en ${d} días`);

export default function ReviewPage() {
  return (
    <Suspense>
      <Review />
    </Suspense>
  );
}

function Review() {
  const only = useSearchParams().get("esquema") ?? undefined;
  const { schemas, reviews, ready } = useLibrary();
  const setScene = useHud((s) => s.setScene);
  const [round, setRound] = useState(0);
  const [queue, setQueue] = useState<Card[] | null>(null);
  const [total, setTotal] = useState(0);
  const [shown, setShown] = useState(0);
  const [results, setResults] = useState<Record<string, Grade>>({});
  const [video, setVideo] = useState<VideoLink | null>(null);
  const heading = useRef<HTMLHeadingElement>(null);

  // La sesión se decide una vez al empezar: no cambia bajo tus pies mientras respondes
  useEffect(() => {
    if (!ready) return;
    const { schemas, reviews } = useLibrary.getState();
    const s = buildSession(activeSchemas({ schemas }), reviews, { schemaId: only });
    const cards = [...s.due, ...s.fresh];
    setQueue(cards);
    setTotal(cards.length);
    setShown(0);
    setResults({});
  }, [ready, only, round]);

  const card = queue?.[0];
  const open = card ? shown >= card.answer.length : false;
  useEffect(() => {
    setScene("editor", card?.category ?? null);
  }, [card?.category, setScene]);
  useEffect(() => {
    heading.current?.focus({ preventScroll: true });
    setVideo(null);
  }, [card]);

  const answer = useCallback(
    (g: Grade) => {
      if (!card) return;
      grade(card, g);
      setResults((r) => ({ ...r, [card.key]: r[card.key] === "no" || g === "no" ? "no" : g }));
      setShown(0);
      // lo que no sale vuelve a salir un poco más tarde en esta misma sesión
      setQueue((q) => {
        const [c, ...rest] = q ?? [];
        return g === "no" && c ? [...rest.slice(0, 4), c, ...rest.slice(4)] : rest;
      });
    },
    [card],
  );

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (!card || dialogOpen() || e.metaKey || e.ctrlKey || e.altKey) return;
      const el = e.target as HTMLElement;
      if (["INPUT", "TEXTAREA"].includes(el.tagName)) return;
      if ((e.key === " " || e.key === "Enter") && !el.closest("button, a")) {
        e.preventDefault();
        if (!open) setShown((n) => n + 1);
      } else if (open) {
        const g = GRADES.find((x) => x.key === e.key);
        if (g) answer(g.id);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [card, open, answer]);

  const done = Object.keys(results).length;
  const failed = Object.values(results).filter((g) => g === "no").length;
  const title = only ? schemas[only]?.title : undefined;
  const crumbs = [...(title && schemas[only!] ? [{ label: title, href: `/${schemas[only!].category}/${only}` }] : []), { label: "Repasar" }];
  const more = useMemo(() => (queue && !queue.length ? buildSession(activeSchemas({ schemas }), reviews, { schemaId: only }).fresh.length : 0), [queue, schemas, reviews, only]);

  return (
    <>
      <TopBar crumbs={crumbs} />
      <main className="study">
        {queue && !card && (
          <section className="study-end">
            {done > 0 ? (
              <>
                <h1>Repaso terminado</h1>
                <p>
                  {done === 1 ? "Has repasado 1 técnica." : `Has repasado ${done} técnicas.`}{" "}
                  {failed ? (failed === 1 ? "Una se te ha resistido y volverá mañana." : `${failed} se te han resistido y volverán mañana.`) : done === 1 ? "Te ha salido." : "Te han salido todas."}
                </p>
              </>
            ) : (
              <>
                <h1>{activeSchemas({ schemas }).length ? "Nada pendiente por hoy" : "Aún no hay nada que repasar"}</h1>
                <p>
                  {activeSchemas({ schemas }).length
                    ? "Cada técnica vuelve a salir justo antes de que se te olvide."
                    : "Crea o importa un esquema. Las técnicas con notas, pasos o vídeo se convierten solas en preguntas."}
                </p>
              </>
            )}
            <div className="study-actions">
              {more > 0 && (
                <button className="btn primary" onClick={() => setRound((n) => n + 1)}>
                  Aprender {more} más
                </button>
              )}
              <Link className="btn" href={only && schemas[only] ? `/${schemas[only].category}/${only}` : "/"}>
                {only ? "Volver al esquema" : "Volver al inicio"}
              </Link>
            </div>
          </section>
        )}

        {card && (
          <article className="study-card" key={card.key + queue!.length} style={{ ["--accent" as string]: getCategory(card.category)!.color }}>
            <div className="study-progress" role="progressbar" aria-valuemin={0} aria-valuemax={total} aria-valuenow={total - queue!.length} aria-label="Progreso del repaso">
              <i style={{ width: `${((total - queue!.length) / Math.max(1, total)) * 100}%` }} />
            </div>
            <p className="study-path">{(card.cue.length ? card.path.slice(0, -1) : card.path).join(" › ")}</p>
            <h1 ref={heading} tabIndex={-1}>
              {card.cue.length ? card.path.at(-1) : card.title}
            </h1>
            <p className="study-meta">
              {reviews[card.key] ? MASTERY_LABEL[mastery(reviews[card.key])] : "Nueva"}
              {card.answer.length > 1 && !open && `, ${card.answer.length} pasos${card.cue.length ? " más" : ""}`}
            </p>

            <ol className={`study-steps ${card.cue.length ? "is-cue" : ""}`}>
              {card.cue.map((t, i) => (
                <li key={i}>{t}</li>
              ))}
            </ol>
            {shown === 0 && !open && <p className="study-ask">{card.cue.length ? "¿Cómo sigue? Repásalo mentalmente antes de mirar." : "Repásalo mentalmente antes de mirar: ¿qué haces primero?"}</p>}
            <ol className="study-steps" aria-live="polite" style={{ counterReset: `s ${card.cue.length}` }}>
              {card.answer.slice(0, shown).map((a, i) => (
                <li key={i}>
                  {a.text}
                  {a.tag && a.tag !== "none" && a.tag !== "paso" && (
                    <span className="hnode-tag" style={{ ["--t" as string]: tagColor(a.tag) }}>
                      {TAGS.find((t) => t.id === a.tag)!.label}
                    </span>
                  )}
                </li>
              ))}
            </ol>

            {open && card.videos.length > 0 && (
              <div className="study-videos">
                {card.videos.map((v) => (
                  <VideoChip key={v.id} video={v} onPlay={() => setVideo(v)} />
                ))}
              </div>
            )}

            <div className="study-actions">
              {!open ? (
                <>
                  <button className="btn primary" onClick={() => setShown((n) => n + 1)}>
                    {shown === 0 ? (card.answer.length > 1 ? (card.cue.length ? "Ver el siguiente paso" : "Ver el primer paso") : "Ver la respuesta") : "Siguiente paso"}
                  </button>
                  {card.answer.length - shown > 1 && (
                    <button className="btn ghost" onClick={() => setShown(card.answer.length)}>
                      Ver todo
                    </button>
                  )}
                </>
              ) : (
                <div className="grades" role="group" aria-label="¿Te sale?">
                  {GRADES.map((g) => {
                    const stage = nextStage(reviews[card.key], g.id);
                    return (
                      <button key={g.id} className={`grade is-${g.id}`} onClick={() => answer(g.id)}>
                        <strong>{g.label}</strong>
                        <small>{when(INTERVALS[stage])}</small>
                        <kbd>{g.key}</kbd>
                      </button>
                    );
                  })}
                </div>
              )}
            </div>
            <Link className="link-btn study-open" href={nodeHref(card.category, card)}>
              Abrir en el mapa
            </Link>
          </article>
        )}
      </main>
      <AnimatePresence>{video && <Player key={video.id} video={video} onClose={() => setVideo(null)} />}</AnimatePresence>
    </>
  );
}
