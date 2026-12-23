"use client";
import Link from "next/link";
import { useParams, useSearchParams } from "next/navigation";
import { Suspense, useEffect, useState } from "react";
import Editor from "@/components/editor/Editor";
import TopBar from "@/components/ui/TopBar";
import { getCategory } from "@/lib/categories";
import { useHud } from "@/lib/hud-store";
import { cachedSchema, getDraft, putSchema, trash, useLibrary } from "@/lib/library";
import { friendlyError, getSchema, isCloud, isNetworkError, withTimeout } from "@/lib/repo";
import { openSaver, saverFor, type Saver } from "@/lib/saver";
import type { Schema } from "@/lib/types";

type State = { kind: "loading" } | { kind: "missing" } | { kind: "error"; message: string } | { kind: "trashed"; schema: Schema } | { kind: "ok"; schema: Schema; saver: Saver };

/** Se abre al instante lo que hay en el dispositivo (con lo que quedara sin subir) y después se pone al día. */
async function load(id: string): Promise<State> {
  const live = saverFor(id);
  let known = await cachedSchema(id);
  if (!known) {
    try {
      known = await withTimeout(getSchema(id));
    } catch (e) {
      if (!isNetworkError(e)) throw e;
      return { kind: "error", message: "No hay conexión y este esquema no está guardado en este dispositivo." };
    }
    if (known) putSchema(known);
  }
  if (!known) return { kind: "missing" };
  if (known.deleted_at) return { kind: "trashed", schema: known };
  const draft = await getDraft(id);
  if (!draft) return { kind: "ok", schema: known, saver: openSaver(id, known.version, known) };
  const saver = live?.busy ? live : openSaver(id, draft.base, draft.from ?? null);
  // si la nube ha cambiado desde el borrador, el guardado lo junta o pregunta
  if (!live?.busy) saver.change(draft.doc);
  return { kind: "ok", schema: { ...known, ...draft.doc }, saver };
}

export default function SchemaPage() {
  return (
    <Suspense>
      <Open />
    </Suspense>
  );
}

function Open() {
  const params = useParams<{ cat?: string; id?: string }>();
  // sin conexión la página llega genérica (/abrir) y el esquema se lee de la dirección
  const [cat = "", id = ""] = params.id ? [params.cat, params.id] : typeof window === "undefined" ? [] : window.location.pathname.slice(1).split("/");
  const focus = useSearchParams().get("n");
  const category = getCategory(cat);
  const setScene = useHud((s) => s.setScene);
  const [state, setState] = useState<State>({ kind: "loading" });
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    let alive = true;
    setScene("editor", category?.id ?? null);
    setState({ kind: "loading" });
    load(id)
      .catch((e): State => ({ kind: "error", message: friendlyError(e) }))
      .then(async (s) => {
        if (!alive) return;
        setState(s);
        if (s.kind !== "ok" || !isCloud) return;
        const server = await getSchema(id).catch(() => undefined);
        if (!alive || server === undefined || s.saver.busy) return;
        if (!server) return setState({ kind: "missing" });
        if (server.deleted_at) return setState({ kind: "trashed", schema: server });
        if (server.version > s.saver.version) putSchema(server);
      });
    return () => {
      alive = false;
    };
  }, [id, category, setScene, attempt]);

  if (state.kind === "ok" && category) return <Editor key={id} schema={state.schema} saver={state.saver} focus={focus} />;

  const box = !category || state.kind === "missing"
    ? { title: "Este esquema no existe o se ha eliminado", text: "Vuelve a la lista para abrir otro." }
    : state.kind === "trashed"
      ? { title: "Este esquema está en la papelera", text: "Recupéralo para abrirlo." }
      : state.kind === "error"
        ? { title: "No se ha podido abrir", text: state.message }
        : null;
  return (
    <>
      <TopBar crumbs={[{ label: category?.name ?? "Inicio", href: category ? `/${cat}` : "/" }]} />
      {box && (
        <main className="login">
          <div className="hud-panel empty">
            <h3>{box.title}</h3>
            <p style={{ marginBottom: 16 }}>{box.text}</p>
            <div className="empty-actions">
              {state.kind === "trashed" && (
                <button className="btn primary" onClick={() => void trash(state.schema.id, false).then(() => setAttempt((n) => n + 1), () => {})}>
                  Recuperar
                </button>
              )}
              {state.kind === "error" && (
                <button className="btn primary" onClick={() => setAttempt((n) => n + 1)}>
                  Reintentar
                </button>
              )}
              <Link className="btn" href={category ? `/${cat}` : "/"}>
                Volver
              </Link>
            </div>
          </div>
        </main>
      )}
    </>
  );
}
