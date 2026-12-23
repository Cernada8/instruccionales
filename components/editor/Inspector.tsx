"use client";
import { startTransition, useState } from "react";
import { motion } from "motion/react";
import { TAGS } from "@/lib/categories";
import { DEL } from "@/lib/keys";
import { isGeneric, uid } from "@/lib/tree";
import type { TreeNode, VideoLink } from "@/lib/types";
import { formatTime, parseTime, parseVideo, providerName, safeUrl, thumbnail } from "@/lib/video";
import { Close, Play, Plus, Trash } from "@/components/ui/icons";

interface Props {
  node: TreeNode;
  isRoot: boolean;
  description: string;
  onDescription: (d: string) => void;
  onChange: (patch: Partial<TreeNode>, coalesce?: string) => void;
  onPlay: (v: VideoLink) => void;
  onDelete: () => void;
  onClose: () => void;
  onConnect: () => void;
}

/** Lo que escribes aparece al instante; el mapa se redibuja detrás sin frenar el teclado. */
function NotesField({ value, onText, ...rest }: { value: string; onText: (t: string) => void; placeholder: string; maxLength: number }) {
  const [text, setText] = useState(value);
  const [sent, setSent] = useState(value);
  // deshacer, o un cambio que llega de otro dispositivo
  if (value !== sent && text === sent) {
    setSent(value);
    setText(value);
  }
  return (
    <textarea
      {...rest}
      className="textarea"
      value={text}
      onChange={(e) => {
        const t = e.target.value;
        setText(t);
        startTransition(() => {
          setSent(t);
          onText(t);
        });
      }}
    />
  );
}

export default function Inspector({ node, isRoot, description, onDescription, onChange, onPlay, onDelete, onClose, onConnect }: Props) {
  const [url, setUrl] = useState("");
  const [label, setLabel] = useState("");
  const [time, setTime] = useState("");
  const parsed = url ? parseVideo(url) : null;

  const [urlError, setUrlError] = useState<string | null>(null);
  const addVideo = (e: React.FormEvent) => {
    e.preventDefault();
    const clean = safeUrl(url);
    if (!clean) {
      setUrlError("Pega un enlace que empiece por https://");
      return;
    }
    if (node.videos.length >= 30) {
      setUrlError("Máximo 30 vídeos por nodo.");
      return;
    }
    setUrlError(null);
    const p = parseVideo(clean);
    const v: VideoLink = { id: uid(), url: clean, label: label.trim().slice(0, 300), start: time ? parseTime(time) : p.start };
    onChange({ videos: [...node.videos, v] });
    setUrl("");
    setLabel("");
    setTime("");
  };

  const patchVideo = (id: string, patch: Partial<VideoLink>) =>
    onChange({ videos: node.videos.map((v) => (v.id === id ? { ...v, ...patch } : v)) }, `video-${id}`);

  return (
    <motion.aside
      className="inspector hud-panel"
      initial={{ opacity: 0, x: 40 }}
      animate={{ opacity: 1, x: 0 }}
      exit={{ opacity: 0, x: 40 }}
      transition={{ type: "spring", stiffness: 300, damping: 30 }}
      aria-label="Detalles del nodo"
      onKeyDown={(e) => e.stopPropagation()}
    >
      <header>
        <h2>{isRoot ? "Esquema" : "Nodo"}</h2>
        {!isRoot && (
          <button className="btn icon ghost danger" onClick={onDelete} aria-label="Eliminar nodo y su rama" title={`Eliminar nodo (${DEL})`}>
            <Trash />
          </button>
        )}
        <button className="btn icon ghost" onClick={onClose} aria-label="Cerrar panel">
          <Close />
        </button>
      </header>
      <div className="inspector-scroll">
        <label className="field">
          <span>{isRoot ? "Nombre del instruccional" : "Título"}</span>
          <textarea className="input title-field" rows={1} maxLength={300} value={node.title} onChange={(e) => onChange({ title: e.target.value.replace(/\n/g, " ") }, `title-${node.id}`)} />
          {!isRoot && isGeneric(node) && node.notes && <small className="hint">Ponle un nombre propio: lo encontrarás antes y al repasar te preguntará por él.</small>}
        </label>

        {isRoot ? (
          <label className="field">
            <span>Descripción (instructor, volumen…)</span>
            <input className="input" value={description} onChange={(e) => onDescription(e.target.value)} maxLength={2000} placeholder="Ej. Lachlan Giles, Half Guard Anthology" />
          </label>
        ) : (
          <div className="field">
            <span>Tipo</span>
            <div className="tag-row" role="group" aria-label="Tipo de nodo">
              {TAGS.map((t) => (
                <button key={t.id} className="tag-btn" style={{ ["--c" as string]: t.color }} aria-pressed={node.tag === t.id} onClick={() => onChange({ tag: t.id })}>
                  {t.label}
                </button>
              ))}
            </div>
          </div>
        )}

        <label className="field">
          <span>Notas</span>
          <NotesField
            key={node.id}
            value={node.notes}
            placeholder={"Detalles, grips, posición de la cadera…\nEscribe una línea por paso empezando con «-» y se verán numerados."}
            maxLength={5000}
            onText={(notes) => onChange({ notes }, `notes-${node.id}`)}
          />
        </label>

        <div className="field">
          <span>Vídeos</span>
          <div style={{ display: "grid", gap: 8 }}>
            {node.videos.map((v) => {
              const thumb = thumbnail(v.url);
              const p = parseVideo(v.url);
              return (
                <div key={v.id} className="vcard">
                  <button className="vcard-thumb" style={thumb ? { backgroundImage: `url(${thumb})` } : undefined} onClick={() => onPlay(v)} aria-label={`Reproducir ${v.label || "vídeo"}`}>
                    <Play />
                    <span className="vcard-provider">{providerName[p.provider]}</span>
                  </button>
                  <div className="vcard-info">
                    <input value={v.label} maxLength={300} placeholder="Nombre del clip" aria-label="Nombre del clip" onChange={(e) => patchVideo(v.id, { label: e.target.value })} />
                    <label className="vcard-time">
                      Minuto
                      <input
                        key={v.start}
                        defaultValue={formatTime(v.start)}
                        aria-label="Minuto de inicio"
                        onBlur={(e) => parseTime(e.target.value) !== v.start && patchVideo(v.id, { start: parseTime(e.target.value) })}
                        onKeyDown={(e) => e.key === "Enter" && (e.target as HTMLInputElement).blur()}
                      />
                      {v.end && (
                        <button type="button" className="clip-end" onClick={() => patchVideo(v.id, { end: undefined })} title="Quitar el final del clip">
                          hasta {formatTime(v.end)} ✕
                        </button>
                      )}
                    </label>
                  </div>
                  <button className="btn icon ghost danger" aria-label="Quitar vídeo" onClick={() => onChange({ videos: node.videos.filter((x) => x.id !== v.id) })}>
                    <Trash />
                  </button>
                </div>
              );
            })}
          </div>
          <form className="video-form" onSubmit={addVideo}>
            <input className="input" type="url" placeholder="Pega el enlace (YouTube, Bilibili, Vimeo…)" value={url} onChange={(e) => setUrl(e.target.value)} aria-label="Enlace del vídeo" />
            <div className="row">
              <input className="input" placeholder="Nombre del clip" value={label} onChange={(e) => setLabel(e.target.value)} aria-label="Nombre del clip" />
              <input
                className="input"
                placeholder={parsed?.start ? formatTime(parsed.start) : "mm:ss"}
                value={time}
                onChange={(e) => setTime(e.target.value)}
                aria-label="Minuto de inicio"
              />
            </div>
            {parsed && (
              <span style={{ fontSize: 13, color: "var(--mist)" }}>
                {providerName[parsed.provider]}
                {parsed.page && parsed.page > 1 ? `, parte ${parsed.page}` : ""}
                {parsed.start ? `, empieza en ${formatTime(parsed.start)}` : ""}
              </span>
            )}
            {urlError && <span className="err" role="alert">{urlError}</span>}
            <button className="btn" disabled={!url.trim()}>
              <Plus /> Añadir vídeo
            </button>
          </form>
        </div>

        <div className="field">
          <span>Conecta con</span>
          {node.links?.map((l) => (
            <div key={l.schemaId + l.nodeId} className="link-row">
              <span>{l.title}</span>
              <button
                className="btn icon ghost danger"
                aria-label={`Quitar la conexión con ${l.title}`}
                onClick={() => onChange({ links: node.links!.filter((x) => x !== l) })}
              >
                <Close />
              </button>
            </div>
          ))}
          <button className="btn ghost" onClick={onConnect} disabled={(node.links?.length ?? 0) >= 20}>
            <Plus /> Conectar con otra técnica
          </button>
        </div>
      </div>
    </motion.aside>
  );
}
