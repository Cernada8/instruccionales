"use client";
import { ConflictError, GoneError, friendlyError, isNetworkError, saveSchema } from "./repo";
import { delDraft, putSchema, setDraft, useLibrary } from "./library";
import { mergeDocs } from "./merge";
import type { Schema, SchemaDoc } from "./types";

const docOf = ({ title, description, nodes }: SchemaDoc): SchemaDoc => ({ title, description, nodes });

export type SaveStatus = "saved" | "saving" | "offline" | "conflict" | "error";
export interface SaveState {
  status: SaveStatus;
  message: string | null;
  conflict: Schema | null;
}

const DEBOUNCE = 700;
const DRAFT_DELAY = 120;
const RETRY = [2000, 5000, 15000, 30000];

/**
 * Guarda un esquema sin perder nada: cada cambio se apunta primero en el dispositivo y
 * luego se sube, de uno en uno y en orden. Vive fuera de React, así que salir de la
 * página a medio guardar no cancela nada.
 */
export class Saver {
  state: SaveState = { status: "saved", message: null, conflict: null };
  private pending: SchemaDoc | null = null;
  private sending: Promise<void> | null = null;
  private timer: ReturnType<typeof setTimeout> | undefined;
  private draftTimer: ReturnType<typeof setTimeout> | undefined;
  private tries = 0;
  private listeners = new Set<() => void>();

  /** El editor abierto se apunta aquí para recibir lo que llega de otro dispositivo. */
  onRemote: ((base: SchemaDoc | null, server: Schema) => void) | null = null;

  constructor(
    readonly id: string,
    public version: number,
    /** contenido de `version`: con él se sabe quién cambió qué */
    private base: SchemaDoc | null = null,
  ) {}

  /** Hay una versión más nueva en la nube y aquí no hay nada a medias: el editor se pone al día. */
  receive(server: Schema) {
    if (this.busy || this.state.status === "conflict" || server.version <= this.version) return;
    const from = this.base;
    this.version = server.version;
    this.base = docOf(server);
    this.onRemote?.(from, server);
  }

  subscribe = (fn: () => void) => {
    this.listeners.add(fn);
    return () => void this.listeners.delete(fn);
  };
  snapshot = () => this.state;
  private emit(status: SaveStatus, extra: Partial<SaveState> = {}) {
    this.state = { status, message: null, conflict: null, ...extra };
    this.listeners.forEach((fn) => fn());
  }

  get busy() {
    return Boolean(this.pending || this.sending);
  }

  change(doc: SchemaDoc) {
    this.pending = doc;
    clearTimeout(this.draftTimer);
    this.draftTimer = setTimeout(() => this.writeDraft(), DRAFT_DELAY);
    if (this.state.status === "conflict") return;
    if (this.state.status !== "saving") this.emit("saving");
    this.arm(DEBOUNCE);
  }

  private writeDraft() {
    if (!this.pending) return;
    void setDraft({ id: this.id, base: this.version, doc: this.pending, from: this.base ?? undefined });
    const s = useLibrary.getState().schemas[this.id];
    if (s && this.state.status !== "conflict") putSchema({ ...s, ...this.pending });
  }
  dispose() {
    clearTimeout(this.timer);
    clearTimeout(this.draftTimer);
    this.pending = null;
  }
  private arm(ms: number) {
    clearTimeout(this.timer);
    this.timer = setTimeout(() => void this.flush(), ms);
  }

  /** Sube ya lo que haya pendiente. */
  async flush(): Promise<void> {
    clearTimeout(this.timer);
    this.writeDraft();
    if (this.sending) {
      await this.sending;
      return this.pending && this.state.status === "saving" ? this.flush() : undefined;
    }
    if (!this.pending || this.state.status === "conflict") return;
    this.sending = this.send(this.pending).finally(() => (this.sending = null));
    await this.sending;
    // si se siguió escribiendo mientras subía, va otra vuelta
    if (this.pending && this.state.status === "saving") this.arm(DEBOUNCE);
  }

  private async send(doc: SchemaDoc) {
    this.pending = null;
    try {
      const r = await saveSchema(this.id, doc, this.version);
      this.version = r.version;
      this.base = doc;
      this.tries = 0;
      const s = useLibrary.getState().schemas[this.id];
      if (s) putSchema({ ...s, ...(this.pending ?? doc), version: r.version, updated_at: r.updated_at });
      if (this.pending) return void this.writeDraft();
      clearTimeout(this.draftTimer);
      await delDraft(this.id);
      if (!this.pending) this.emit("saved");
    } catch (e) {
      this.pending ??= doc;
      this.writeDraft();
      if (e instanceof ConflictError && this.merge(e.server)) return;
      if (e instanceof ConflictError) return this.emit("conflict", { conflict: e.server });
      if (e instanceof GoneError) return this.emit("error", { message: "Este esquema se ha borrado en otro dispositivo. Copia lo que necesites antes de salir." });
      const net = isNetworkError(e);
      this.emit(net ? "offline" : "error", { message: net ? null : friendlyError(e) });
      this.arm(RETRY[Math.min(this.tries++, RETRY.length - 1)]);
    }
  }

  /** Si cada dispositivo tocó cosas distintas se juntan solas, sin preguntar. */
  private merge(server: Schema): boolean {
    const both = this.base && this.pending && mergeDocs(this.base, this.pending, server);
    if (!both) return false;
    const from = this.base;
    this.version = server.version;
    this.base = docOf(server);
    this.pending = both;
    this.writeDraft();
    this.emit("saving");
    this.onRemote?.(from, server);
    return true;
  }

  /** "Quedarme con la mía": quien llama ya ha guardado la otra como copia. */
  async overwrite() {
    if (!this.state.conflict) return;
    this.version = this.state.conflict.version;
    this.base = docOf(this.state.conflict);
    this.emit("saving");
    await this.flush();
  }
  /** "Usar la otra": se descarta lo pendiente de aquí. */
  async adopt(server: Schema) {
    this.pending = null;
    clearTimeout(this.draftTimer);
    this.version = server.version;
    this.base = docOf(server);
    await delDraft(this.id);
    putSchema(server);
    this.emit("saved");
  }

}

const open = new Map<string, Saver>();
export const saverFor = (id: string) => open.get(id);
export function openSaver(id: string, version: number, base: SchemaDoc | null): Saver {
  const cur = open.get(id);
  if (cur?.busy) return cur;
  const s = new Saver(id, version, base && docOf(base));
  open.set(id, s);
  return s;
}
export const flushAll = () => Promise.all([...open.values()].map((s) => s.flush()));
export const anyBusy = () => [...open.values()].some((s) => s.busy);
/** Al cambiar de cuenta no puede quedar nada del usuario anterior en memoria. */
export const resetSavers = () => {
  open.forEach((s) => s.dispose());
  open.clear();
};

if (typeof window !== "undefined") {
  window.addEventListener("online", () => void flushAll());
  // en el móvil esta es la última oportunidad antes de que el sistema congele la página
  document.addEventListener("visibilitychange", () => document.hidden && void flushAll());
  window.addEventListener("beforeunload", (e) => {
    if (!anyBusy()) return;
    void flushAll();
    e.preventDefault();
  });
}
