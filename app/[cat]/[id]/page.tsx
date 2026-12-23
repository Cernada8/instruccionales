"use client";
import Link from "next/link";
import { useParams, useSearchParams } from "next/navigation";
import { Suspense, useEffect, useState } from "react";
import Editor from "@/components/editor/Editor";
import TopBar from "@/components/ui/TopBar";
import { getCategory } from "@/lib/categories";
import { useHud } from "@/lib/hud-store";
import { delDraft, getDraft, putSchema, syncLibrary, trash, useLibrary } from "@/lib/library";
import { friendlyError, getSchema, isNetworkError } from "@/lib/repo";
import { openSaver, saverFor, type Saver } from "@/lib/saver";
import { sameDoc } from "@/lib/tree";
import type { Schema } from "@/lib/types";

type State = { kind: "loading" } | { kind: "missing" } | { kind: "error"; message: string } | { kind: "trashed"; schema: Schema } | { kind: "ok"; schema: Schema; saver: Saver };

/** Abre la versión más reciente posible: nube, o lo guardado aquí si no hay internet, más lo que quedara sin subir. */
async function load(id: string): Promise<State> {
  await saverFor(id)?.flush();
  let server: Schema | null;
  let cached = false;
  try {
    server = await getSchema(id);
  } catch (e) {
    if (!isNetworkError(e)) throw e;
    await syncLibrary();
    cached = true;
    server = useLibrary.getState().schemas[id] ?? null;
    if (!server) return { kind: "error", message: "No hay conexión y este esquema no está guardado en este dispositivo." };
  }
  if (!server) return { kind: "missing" };
  if (server.deleted_at) return { kind: "trashed", schema: server };
  const live = saverFor(id);
  const draft = await getDraft(id);
  if (!draft) {
    putSchema(server);
    return { kind: "ok", schema: server, saver: openSaver(id, server.version) };
  }
  // La copia de este dispositivo ya lleva dentro lo pendiente: que coincidan no quiere decir que se haya subido
  if (!cached && sameDoc(draft.doc, server)) {
    if (!live?.busy) await delDraft(id);
    putSchema(server);
    return { kind: "ok", schema: server, saver: openSaver(id, server.version) };
  }
  const saver = openSaver(id, draft.base);
  const mine = { ...server, ...draft.doc };
  if (draft.base >= server.version) saver.change(draft.doc);
  else saver.conflictWith(server, draft.doc);
  return { kind: "ok", schema: mine, saver };
}

export default function SchemaPage() {
  return (
    <Suspense>
      <Open />
    </Suspense>
  );
}

function Open() {
  const { cat, id } = useParams<{ cat: string; id: string }>();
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
      .then((s) => alive && setState(s));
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
