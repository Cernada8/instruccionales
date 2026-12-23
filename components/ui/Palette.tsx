"use client";
import { useRouter } from "next/navigation";
import { useEffect, useMemo, useRef, useState } from "react";
import { getCategory } from "@/lib/categories";
import { activeSchemas, useLibrary } from "@/lib/library";
import { buildIndex, search, type Hit } from "@/lib/search";
import { closePalette, dialogOpen, nodeHref, openPalette, useUi } from "@/lib/ui-store";
import Dialog from "./Dialog";
import { Play, Search } from "./icons";

export default function Palette() {
  const open = useUi((s) => s.palette);
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (!(e.metaKey || e.ctrlKey) || e.key.toLowerCase() !== "k") return;
      e.preventDefault();
      if (useUi.getState().palette) closePalette();
      else if (!dialogOpen()) openPalette();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);
  return open ? <Panel /> : null;
}

function Panel() {
  const router = useRouter();
  const opts = useUi((s) => s.palette);
  const schemas = useLibrary((s) => s.schemas);
  const [q, setQ] = useState("");
  const [at, setAt] = useState(0);
  const list = useRef<HTMLUListElement>(null);
  const index = useMemo(() => buildIndex(activeSchemas({ schemas })), [schemas]);
  const hits = useMemo(() => search(index, q).filter((h) => h.nodeId !== opts?.exclude), [index, q, opts]);
  const cur = Math.min(at, hits.length - 1);

  useEffect(() => {
    list.current?.children[cur]?.scrollIntoView({ block: "nearest" });
  }, [cur]);

  const choose = (h: Hit) => {
    closePalette();
    if (opts?.pick) opts.pick({ schemaId: h.schemaId, nodeId: h.nodeId, title: h.title });
    else router.push(h.isSchema ? `/${h.category}/${h.schemaId}` : nodeHref(h.category, h));
  };

  return (
    <Dialog title={opts?.pick ? "Conectar con otra técnica" : "Buscar en todos tus esquemas"} hideTitle className="palette-host" onClose={closePalette}>
      <div className="palette-field">
        <Search />
        <input
          autoFocus
          role="combobox"
          aria-expanded
          aria-controls="palette-list"
          aria-activedescendant={hits[cur] ? `hit-${cur}` : undefined}
          aria-label="Buscar"
          placeholder={opts?.pick ? "¿Con qué técnica conecta?" : "Busca una técnica, un agarre, un detalle…"}
          value={q}
          onChange={(e) => {
            setQ(e.target.value);
            setAt(0);
          }}
          onKeyDown={(e) => {
            if (e.key === "ArrowDown" || e.key === "ArrowUp") {
              e.preventDefault();
              setAt((cur + (e.key === "ArrowDown" ? 1 : -1) + hits.length) % Math.max(1, hits.length));
            } else if (e.key === "Enter" && hits[cur]) {
              e.preventDefault();
              choose(hits[cur]);
            } else if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") {
              e.preventDefault();
              closePalette();
            }
          }}
        />
        <button className="link-btn" onClick={closePalette}>
          Cerrar
        </button>
      </div>
      <ul id="palette-list" role="listbox" aria-label="Resultados" className="palette-list" ref={list}>
        {hits.map((h, i) => (
          <li
            key={h.schemaId + h.nodeId}
            id={`hit-${i}`}
            role="option"
            aria-selected={i === cur}
            style={{ ["--c" as string]: getCategory(h.category)!.color }}
            onMouseMove={() => i !== cur && setAt(i)}
            onClick={() => choose(h)}
          >
            <span className="hit-title">{h.title}</span>
            <span className="hit-path">
              {getCategory(h.category)!.name}
              {h.path && ` › ${h.path}`}
            </span>
            {h.snippet && <span className="hit-snippet">{h.snippet}</span>}
            {h.videos > 0 && (
              <span className="hit-video" title="Tiene vídeo">
                <Play />
              </span>
            )}
          </li>
        ))}
      </ul>
      {!hits.length && <p className="palette-empty">{index.length ? `Nada con «${q}». Prueba con menos palabras.` : "Todavía no tienes esquemas donde buscar."}</p>}
    </Dialog>
  );
}
