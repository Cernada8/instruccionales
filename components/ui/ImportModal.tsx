"use client";
import { useEffect, useRef, useState } from "react";
import { importMarkdown } from "@/lib/tree";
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
  const [files, setFiles] = useState<{ name: string; text: string }[]>([]);
  const [over, setOver] = useState(false);
  const [busy, setBusy] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);
  const areaRef = useRef<HTMLTextAreaElement>(null);

  useEffect(() => {
    areaRef.current?.focus();
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  const readFiles = async (list: FileList | null) => {
    if (!list) return;
    const arr = await Promise.all(
      Array.from(list)
        .filter((f) => /\.(md|markdown|txt)$/i.test(f.name))
        .map(async (f) => ({ name: f.name.replace(/\.(md|markdown|txt)$/i, ""), text: await f.text() })),
    );
    setFiles((prev) => (multiple ? [...prev, ...arr] : arr.slice(0, 1)));
  };

  const docs: ImportedDoc[] = [
    ...files.map((f) => importMarkdown(f.text, f.name)),
    ...(text.trim() ? [importMarkdown(text, "Esquema importado")] : []),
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
        <h2 id="imp-title">Importar desde Markdown</h2>
        <p>
          Pega el .md que exportas de XMind o arrastra los archivos. Los títulos (#, ##…) y las listas se convierten en ramas, y los
          enlaces de vídeo con su minuto (por ejemplo <kbd>(12:30)</kbd>) quedan listos para reproducir.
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
              ? "Arrastra aquí uno o varios .md, o pulsa para elegirlos"
              : "Arrastra aquí un .md, o pulsa para elegirlo"}
          <input
            ref={inputRef}
            type="file"
            accept=".md,.markdown,.txt"
            multiple={multiple}
            hidden
            onChange={(e) => readFiles(e.target.files)}
          />
        </div>
        <textarea
          ref={areaRef}
          className="textarea"
          placeholder={"# Half guard sweep\n## Entrada\n- Underhook profundo [▶ vídeo](https://www.bilibili.com/video/BV...) (04:12)\n- ⚠️ No dejar el brazo lejos"}
          value={text}
          onChange={(e) => setText(e.target.value)}
        />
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
