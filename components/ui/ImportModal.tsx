"use client";
import { useEffect, useRef, useState } from "react";
import { importMarkdown } from "@/lib/tree";
import { importXmind } from "@/lib/xmind";
import type { TreeNode } from "@/lib/types";

export interface ImportedDoc {
  title: string;
  nodes: TreeNode[];
}

export default function ImportModal({
  onClose,
  onImport,
  multiple = true,
}: {
  onClose: () => void;
  onImport: (docs: ImportedDoc[]) => Promise<void> | void;
  multiple?: boolean;
}) {
  const [text, setText] = useState("");
  const [files, setFiles] = useState<{ name: string; docs: ImportedDoc[] }[]>([]);
  const [fileError, setFileError] = useState<string | null>(null);
  const [over, setOver] = useState(false);
  const [busy, setBusy] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);
  const areaRef = useRef<HTMLTextAreaElement>(null);

  useEffect(() => {

    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  const readFiles = async (list: FileList | null) => {
    if (!list) return;
    setFileError(null);
    const arr: { name: string; docs: ImportedDoc[] }[] = [];
    for (const f of Array.from(list).slice(0, 50)) {
      try {
        if (/\.xmind$/i.test(f.name)) {
          arr.push({ name: f.name, docs: await importXmind(f) });
        } else if (/\.(md|markdown|txt)$/i.test(f.name)) {
          if (f.size > 2 * 1024 * 1024) throw new Error(`${f.name} pesa más de 2 MB.`);
          arr.push({ name: f.name, docs: [importMarkdown(await f.text(), f.name.replace(/\.(md|markdown|txt)$/i, ""))] });
        } else {
          throw new Error(`${f.name}: solo se admiten archivos .xmind o .md.`);
        }
      } catch (e) {
        setFileError((e as Error).message || `No se ha podido leer ${f.name}.`);
      }
    }
    setFiles((prev) => (multiple ? [...prev, ...arr] : arr.slice(0, 1)));
  };

  const docs: ImportedDoc[] = [
    ...files.flatMap((f) => f.docs),
    ...(text.trim() ? [importMarkdown(text.slice(0, 2 * 1024 * 1024), "Esquema importado")] : []),
  ];

  const submit = async () => {
    if (!docs.length) return;
    setBusy(true);
    await onImport(docs);
    setBusy(false);
  };

  return (
    <div className="modal-back" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div className="modal hud-panel" role="dialog" aria-modal="true" aria-labelledby="imp-title">
        <h2 id="imp-title">Importar desde XMind</h2>
        <p>
          Arrastra tus archivos <b>.xmind</b> tal cual (o .md). Cada rama se convierte en un nodo, los temas «VIDEO» con enlace se pegan
          a su técnica y las listas de pasos se muestran numeradas.
        </p>
        <div
          className={`drop-zone ${over ? "is-over" : ""}`}
          onClick={() => inputRef.current?.click()}
          onDragOver={(e) => {
            e.preventDefault();
            setOver(true);
          }}
          onDragLeave={() => setOver(false)}
          onDrop={(e) => {
            e.preventDefault();
            setOver(false);
            readFiles(e.dataTransfer.files);
          }}
          role="button"
          tabIndex={0}
          onKeyDown={(e) => (e.key === "Enter" || e.key === " ") && inputRef.current?.click()}
        >
          {files.length
            ? files.map((f) => f.name).join(", ")
            : multiple
              ? "Arrastra aquí uno o varios .xmind, o pulsa para elegirlos"
              : "Arrastra aquí un .xmind o .md, o pulsa para elegirlo"}
          <input
            ref={inputRef}
            type="file"
            accept=".xmind,.md,.markdown,.txt"
            multiple={multiple}
            hidden
            onChange={(e) => readFiles(e.target.files)}
          />
        </div>
        {fileError && (
          <p className="err" role="alert">
            {fileError}
          </p>
        )}
        <details className="paste-md">
          <summary>O pega texto en Markdown</summary>
        <textarea
          ref={areaRef}
          className="textarea"
          placeholder={"# Half guard sweep\n## Entrada\n- Underhook profundo [▶ vídeo](https://www.bilibili.com/video/BV...) (04:12)\n- ⚠️ No dejar el brazo lejos"}
          value={text}
          onChange={(e) => setText(e.target.value)}
        />
        </details>
        <div className="modal-actions">
          <span style={{ flex: 1, alignSelf: "center", color: "var(--mist)", fontSize: 14 }}>
            {docs.length ? `${docs.length} esquema${docs.length > 1 ? "s" : ""} · ${docs.reduce((a, d) => a + d.nodes.length, 0)} nodos` : ""}
          </span>
          <button className="btn ghost" onClick={onClose}>
            Cancelar
          </button>
          <button className="btn primary" onClick={submit} disabled={!docs.length || busy}>
            {busy ? "Importando…" : "Importar"}
          </button>
        </div>
      </div>
    </div>
  );
}
