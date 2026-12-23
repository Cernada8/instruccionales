"use client";
import {
  Background,
  BackgroundVariant,
  Controls,
  MiniMap,
  ReactFlow,
  ReactFlowProvider,
  useReactFlow,
  type NodeChange,
  type OnNodeDrag,
} from "@xyflow/react";
import { AnimatePresence } from "motion/react";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";
import ImportModal from "@/components/ui/ImportModal";
import TopBar from "@/components/ui/TopBar";
import { Brain, Center, Child, Download, Fold, List, Map_, More, Panel, Redo, Restore, Share, Sibling, Trash, Undo, Unfold, Upload } from "@/components/ui/icons";
import { BRANCH_COLORS, getCategory } from "@/lib/categories";
import { download, fileName } from "@/lib/download";
import { createSchema, trash, useLibrary } from "@/lib/library";
import { mergeDocs } from "@/lib/merge";
import { friendlyError } from "@/lib/repo";
import type { SaveState, Saver } from "@/lib/saver";
import { cardsOf, mastery as masteryOf, reviewKey } from "@/lib/study";
import {
  childrenMap, cloneBranch, descendants, estimateHeight, exportBranch, exportMarkdown, getRoot, importMarkdown, layoutTree, LIMITS, moveAmongSiblings, moveNode, newNode, nodeWidth, pathOf, sanitizeNode, sameDoc, settleBranches, uid, type Size,
} from "@/lib/tree";
import type { NodeLink, Schema, SchemaDoc, TreeNode, VideoLink } from "@/lib/types";
import { dialogOpen, nodeHref, openPalette, toast } from "@/lib/ui-store";
import { parseVideo, safeUrl } from "@/lib/video";
import { combo, DEL } from "@/lib/keys";
import { exportXmind } from "@/lib/xmind";
import { ConflictDialog, HelpDialog, HistoryDialog, ShareDialog } from "./Dialogs";
import HoloEdge, { type HoloFlowEdge } from "./HoloEdge";
import HoloNode, { type HoloFlowNode, type HoloNodeData } from "./HoloNode";
import Inspector from "./Inspector";
import Outline from "./Outline";
import Player from "./Player";
import { EditorCtx, type AfterEdit, type DropAt, type EditorApi } from "./context";
import { useAnimatedLayout, type Pt } from "./useAnimatedLayout";

const nodeTypes = { holo: HoloNode };
const edgeTypes = { holo: HoloEdge };

interface History {
  past: TreeNode[][];
  present: TreeNode[];
  future: TreeNode[][];
  lastKey: string | null;
  lastAt: number;
}

/** Con "reducir movimiento" activado, el mapa salta en vez de deslizarse. */
const ms = (n: number) => (window.matchMedia("(prefers-reduced-motion: reduce)").matches ? 0 : n);
const frameKey = (id: string) => `laboratorio.encuadre.${id}`;

const seenKey = (id: string) => `laboratorio.visto.${id}`;
/** Un mapa grande se abre plegado, para ver todas las ramas y leer desde el principio, hasta que despliegues o cambies algo: desde ahí manda lo que tú dejes. */
function firstLook(schema: Schema, focus: string | null): TreeNode[] {
  const all = settleBranches(schema.nodes);
  if (all.length <= 25 || focus || all.some((n) => n.collapsed) || window.matchMedia(NARROW).matches || localStorage.getItem(VIEW_KEY) === "list" || localStorage.getItem(seenKey(schema.id))) return all;
  const kids = childrenMap(all);
  return all.map((n) => (n.parentId && kids.get(n.id)?.length ? { ...n, collapsed: true } : n));
}

const isTyping = (el: EventTarget | null) =>
  el instanceof HTMLElement && (el.isContentEditable || ["INPUT", "TEXTAREA", "SELECT"].includes(el.tagName));

const noSub = () => () => {};
const idle = () => IDLE;
const NARROW = "(max-width: 860px)";
const UNTITLED = "Esquema importado";
const VIEW_KEY = "laboratorio.vista";
const CLIP = "application/x-laboratorio";
const IDLE: SaveState = { status: "saved", message: null, conflict: null };
const STATUS = { saved: "Guardado", saving: "Guardando", offline: "Guardado aquí", conflict: "Dos versiones", error: "Sin guardar" } as const;

interface Props {
  schema: Schema;
  saver?: Saver;
  /** nodo que hay que enseñar al abrir (viene del buscador o de una conexión) */
  focus?: string | null;
  readOnly?: boolean;
  actions?: React.ReactNode;
}

function EditorInner({ schema, saver, focus = null, readOnly = false, actions }: Props) {
  const router = useRouter();
  const rf = useReactFlow<HoloFlowNode, HoloFlowEdge>();
  const category = getCategory(schema.category)!;

  const [hist, setHist] = useState<History>(() => ({ past: [], present: firstLook(schema, focus), future: [], lastKey: null, lastAt: 0 }));
  const nodes = hist.present;
  const histRef = useRef(nodes);
  histRef.current = nodes;
  const [description, setDescription] = useState(schema.description);
  // Selección y edición viven también en refs: una tecla que llega antes de repintar tiene que ver ya el estado nuevo
  const [selectedId, paintSelected] = useState<string | null>(null);
  const selectedRef = useRef<string | null>(null);
  const setSelectedId = useCallback((v: string | null | ((cur: string | null) => string | null)) => {
    selectedRef.current = typeof v === "function" ? v(selectedRef.current) : v;
    paintSelected(selectedRef.current);
  }, []);
  const [editingId, paintEditing] = useState<string | null>(null);
  const editingRef = useRef<string | null>(null);
  const setEditingId = useCallback((v: string | null) => {
    editingRef.current = v;
    paintEditing(v);
  }, []);
  const [seed, setSeed] = useState<string | null>(null);
  const [view, setView] = useState<"map" | "list">(() => {
    const saved = localStorage.getItem(VIEW_KEY);
    return saved === "map" || saved === "list" ? saved : window.matchMedia(NARROW).matches ? "list" : "map";
  });
  const [drop, setDrop] = useState<{ id: string; at: DropAt } | null>(null);
  const [drag, setDrag] = useState<{ id: string; dx: number; dy: number } | null>(null);
  const [inspectorOpen, setInspectorOpen] = useState(() => !readOnly && !window.matchMedia(NARROW).matches);
  const [touch] = useState(() => window.matchMedia("(pointer: coarse)").matches);
  /** nodos recién creados que aún no tienen título */
  const fresh = useRef(new Set<string>());
  const [playing, setPlaying] = useState<{ nodeId: string; videoId: string } | null>(null);
  const [dialog, setDialog] = useState<"import" | "share" | "history" | "help" | null>(null);
  const [menu, setMenu] = useState(false);
  const [hideConflict, setHideConflict] = useState(false);
  const [resolving, setResolving] = useState(false);
  const save = useSyncExternalStore(saver?.subscribe ?? noSub, saver?.snapshot ?? idle, idle);
  const reviews = useLibrary((l) => l.reviews);
  const mastery = useCallback((id: string) => (readOnly ? 0 : masteryOf(reviews[reviewKey(schema.id, id)])), [reviews, schema.id, readOnly]);
  const [measureTick, setMeasureTick] = useState(0);
  const measured = useRef(new Map<string, Size>());
  const pendingFocus = useRef<string | null>(null);
  const firstFit = useRef(false);
  /** teclas pulsadas mientras el campo del nodo nuevo aún no está listo: se aplican en orden, sin perder ninguna */
  const keys = useRef<string[]>([]);
  const drain = useRef<(() => void) | null>(null);
  const mainRef = useRef<HTMLElement>(null);
  const zoomRef = useRef("");

  const root = getRoot(nodes);
  const byId = useMemo(() => new Map(nodes.map((n) => [n.id, n])), [nodes]);
  const kids = useMemo(() => childrenMap(nodes), [nodes]);

  // Color de rama: cada hijo directo de la raíz recibe uno fijo y lo heredan sus descendientes
  const branchColor = useMemo(() => {
    const m = new Map<string, string>();
    const r = getRoot(nodes);
    if (!r) return m;
    m.set(r.id, "#e6fbf7");
    (kids.get(r.id) ?? []).forEach((c, i) => {
      const col = BRANCH_COLORS[(c.color ?? i) % BRANCH_COLORS.length];
      const walk = (id: string) => {
        m.set(id, col);
        (kids.get(id) ?? []).forEach((k) => walk(k.id));
      };
      walk(c.id);
    });
    return m;
  }, [nodes, kids, category.color]);

  /* ───────── historia ───────── */
  const update = useCallback((fn: (prev: TreeNode[]) => TreeNode[], coalesce?: string) => {
    setHist((h) => {
      const raw = fn(h.present);
      if (raw === h.present) return h;
      const next = settleBranches(raw);
      if (next.length > LIMITS.nodes && next.length > h.present.length) {
        queueMicrotask(() => toast(`Un esquema admite hasta ${LIMITS.nodes} nodos. Divide esta parte en otro.`, { tone: "error" }));
        return h;
      }
      const now = Date.now();
      if (coalesce && h.lastKey === coalesce && now - h.lastAt < 1200) {
        return { ...h, present: next, future: [], lastAt: now };
      }
      return { past: [...h.past.slice(-150), h.present], present: next, future: [], lastKey: coalesce ?? null, lastAt: now };
    });
  }, []);
  const undo = useCallback(
    () => setHist((h) => (h.past.length ? { past: h.past.slice(0, -1), present: h.past[h.past.length - 1], future: [h.present, ...h.future], lastKey: null, lastAt: 0 } : h)),
    [],
  );
  const redo = useCallback(
    () => setHist((h) => (h.future.length ? { past: [...h.past, h.present], present: h.future[0], future: h.future.slice(1), lastKey: null, lastAt: 0 } : h)),
    [],
  );
  const patchNode = useCallback(
    (id: string, patch: Partial<TreeNode>, coalesce?: string) => update((prev) => prev.map((n) => (n.id === id ? { ...n, ...patch } : n)), coalesce),
    [update],
  );

  /* ───────── guardado ───────── */
  const lastDoc = useRef({ nodes, description });
  useEffect(() => {
    if (!saver || (lastDoc.current.nodes === nodes && lastDoc.current.description === description)) return;
    lastDoc.current = { nodes, description };
    localStorage.setItem(seenKey(saver.id), "1");
    saver.change({ title: getRoot(nodes)?.title || "Sin título", description, nodes });
  }, [nodes, description, saver]);
  // salir de la página sube lo que quede; el guardado sigue aunque el editor ya no exista
  useEffect(() => () => void saver?.flush(), [saver]);

  const loadDoc = useCallback((d: SchemaDoc, undoable: boolean) => {
    setDescription(d.description);
    setHist((h) => ({ past: undoable ? [...h.past, h.present] : [], present: settleBranches(d.nodes), future: [], lastKey: null, lastAt: 0 }));
    setSelectedId(null);
    setEditingId(null);
  }, []);
  // lo que llega de otro dispositivo entra en el mapa abierto, junto con lo que haya aquí
  const remote = useLibrary((l) => l.schemas[schema.id]);
  useEffect(() => {
    if (saver && remote && remote.version > saver.version) saver.receive(remote);
  }, [saver, remote, save.status]);
  const descRef = useRef(description);
  descRef.current = description;
  useEffect(() => {
    if (!saver) return;
    saver.onRemote = (base, server) => {
      const mine: SchemaDoc = { title: getRoot(histRef.current)?.title || "Sin título", description: descRef.current, nodes: histRef.current };
      const both = base ? mergeDocs(base, mine, server) : server;
      if (!both) return;
      // cada uno conserva sus ramas plegadas
      const folded = new Map(histRef.current.map((n) => [n.id, n.collapsed]));
      const present = settleBranches(both.nodes.map((n) => (folded.has(n.id) ? { ...n, collapsed: folded.get(n.id) } : n)));
      if (sameDoc({ ...both, nodes: present.map((n) => ({ ...n, collapsed: undefined })) }, { ...server, nodes: server.nodes.map((n) => ({ ...n, collapsed: undefined })) }))
        lastDoc.current = { nodes: present, description: both.description };
      setDescription(both.description);
      setHist({ past: [], present, future: [], lastKey: null, lastAt: 0 });
      setSelectedId((id) => (id && present.some((n) => n.id === id) ? id : null));
    };
    return () => void (saver.onRemote = null);
  }, [saver]);
  const settle = async (keep: "mine" | "theirs") => {
    const other = save.conflict;
    if (!other || !saver) return;
    setResolving(true);
    try {
      const mine: SchemaDoc = { title: getRoot(nodes).title, description, nodes };
      const spare = keep === "mine" ? other : mine;
      const title = `${spare.title || "Sin título"} (otra versión)`;
      await createSchema(schema.category, { ...spare, title, nodes: spare.nodes.map((n) => (n.parentId === null ? { ...n, title } : n)) });
      if (keep === "mine") await saver.overwrite();
      else {
        await saver.adopt(other);
        lastDoc.current = { nodes: other.nodes, description: other.description };
        loadDoc(other, false);
      }
      toast(`La otra versión está guardada como «${title}»`);
    } catch (e) {
      toast(friendlyError(e), { tone: "error" });
    } finally {
      setResolving(false);
    }
  };

  /* ───────── layout ───────── */
  const placed = useMemo(() => layoutTree(nodes, measured.current), [nodes, measureTick]); // eslint-disable-line react-hooks/exhaustive-deps
  const dragSet = useMemo(() => (drag ? new Set([drag.id, ...descendants(nodes, drag.id)]) : null), [drag, nodes]);

  const targets = useMemo(() => new Map<string, Pt>(placed.map((p) => [p.node.id, { x: p.x, y: p.y }])), [placed]);
  const parents = useMemo(() => new Map(placed.map((p) => [p.node.id, p.node.parentId])), [placed]);
  const animated = useAnimatedLayout(targets, parents, Boolean(drag));

  // Reutiliza el objeto data de cada nodo si nada cambió → React Flow no vuelve a pintar ese nodo
  const dataCache = useRef(new Map<string, HoloNodeData>());
  const dataFor = (p: (typeof placed)[number]): HoloNodeData => {
    const childCount = kids.get(p.node.id)?.length ?? 0;
    const prev = dataCache.current.get(p.node.id);
    const accent = branchColor.get(p.node.id) ?? category.color;
    const level = mastery(p.node.id);
    const edit = editingId === p.node.id ? seed : undefined;
    const dropAt = drop?.id === p.node.id ? drop.at : null;
    if (prev && prev.node === p.node && prev.depth === p.depth && prev.childCount === childCount && prev.hiddenChildren === p.hiddenChildren && prev.accent === accent && prev.side === p.side && prev.mastery === level && prev.seed === edit && prev.drop === dropAt) return prev;
    const d: HoloNodeData = { node: p.node, depth: p.depth, childCount, hiddenChildren: p.hiddenChildren, accent, side: p.side, mastery: level, seed: edit, drop: dropAt, readOnly };
    dataCache.current.set(p.node.id, d);
    return d;
  };

  // Mismo objeto si el nodo no ha cambiado ni se ha movido: React Flow se salta todo su trabajo
  const flowCache = useRef(new Map<string, HoloFlowNode>());
  const flowNodes: HoloFlowNode[] = placed.map((p) => {
    const moving = dragSet?.has(p.node.id);
    const m = measured.current.get(p.node.id);
    const pos = animated.get(p.node.id) ?? { x: p.x, y: p.y };
    const w = nodeWidth(p.depth, p.node);
    const x = pos.x + (moving ? drag!.dx : 0), y = pos.y + (moving ? drag!.dy : 0);
    const mw = m?.w ?? w, mh = m?.h ?? estimateHeight(p.node, p.depth);
    const data = dataFor(p);
    const selected = p.node.id === selectedId;
    // con el dedo se arrastra solo lo seleccionado: así deslizar mueve el mapa y no los nodos
    const draggable = !readOnly && p.depth > 0 && editingId !== p.node.id && (!touch || selected);
    const was = flowCache.current.get(p.node.id);
    if (was && was.data === data && was.selected === selected && was.draggable === draggable && was.position.x === x && was.position.y === y && was.measured!.width === mw && was.measured!.height === mh && Boolean(was.className) === Boolean(moving)) return was;
    const made: HoloFlowNode = {
      id: p.node.id,
      type: "holo",
      // estimación inicial: así React Flow pinta el nodo nuevo al instante (sin esperar a medirlo)
      measured: { width: mw, height: mh },
      position: { x, y },
      data,
      selected,
      draggable,
      className: moving ? "dragging" : undefined,
      style: { width: w },
      zIndex: moving ? 10 : 0,
    };
    flowCache.current.set(p.node.id, made);
    return made;
  });

  const flowEdges: HoloFlowEdge[] = useMemo(
    () =>
      placed
        .filter((p) => p.node.parentId)
        .map((p) => ({
          id: `e-${p.node.id}`,
          source: p.node.parentId!,
          target: p.node.id,
          type: "holo",
          sourceHandle: p.side === "left" ? "s-l" : "s-r",
          targetHandle: p.side === "left" ? "t-r" : "t-l",
          data: { color: branchColor.get(p.node.id) ?? category.color, depth: p.depth },
        })),
    [placed, branchColor, category.color],
  );

  /* medidas reales del DOM → relayout */
  const onNodesChange = useCallback((changes: NodeChange<HoloFlowNode>[]) => {
    let changed = false;
    for (const c of changes) {
      if (c.type === "dimensions" && c.dimensions) {
        const prev = measured.current.get(c.id);
        if (!prev || Math.abs(prev.h - c.dimensions.height) > 1 || Math.abs(prev.w - c.dimensions.width) > 1) {
          measured.current.set(c.id, { w: c.dimensions.width, h: c.dimensions.height });
          changed = true;
        }
      }
    }
    if (changed) setMeasureTick((t) => t + 1);
  }, []);

  /* encuadre inicial y seguimiento del nodo nuevo */
  const placedRef = useRef(placed);
  placedRef.current = placed;
  const sizeOf = (p: (typeof placed)[number]) => measured.current.get(p.node.id) ?? { w: nodeWidth(p.depth, p.node), h: estimateHeight(p.node, p.depth) };
  const centerOn = useCallback(
    (id: string, zoom: number, duration = 500) => {
      const p = placedRef.current.find((x) => x.node.id === id);
      if (!p) return;
      const z = Math.max(zoom, rf.getZoom());
      const panel = window.innerWidth > 860 ? 200 : 0;
      void rf.setCenter(p.x + nodeWidth(p.depth, p.node) / 2 + panel / z, p.y + 40, { zoom: z, duration: ms(duration) });
    },
    [rf],
  );
  // por si el navegador no llegara a medir los nodos, el mapa se enseña igualmente
  useEffect(() => {
    const t = setTimeout(() => mainRef.current && (mainRef.current.dataset.framed = "1"), 2500);
    return () => clearTimeout(t);
  }, [view]);
  const wanted = useRef(focus);
  useEffect(() => {
    if (view !== "map") {
      firstFit.current = false;
      delete mainRef.current?.dataset.framed;
      return;
    }
    if (firstFit.current || measureTick === 0) return;
    const t = setTimeout(() => {
      firstFit.current = true;
      // el mapa aparece ya encuadrado: nunca se ve descolocado y luego deslizarse
      requestAnimationFrame(() => mainRef.current && (mainRef.current.dataset.framed = "1"));
      const target = wanted.current ?? selectedRef.current;
      wanted.current = null;
      if (target && placedRef.current.some((p) => p.node.id === target)) return centerOn(target, 0.9, 0);
      // vuelve a donde lo dejaste, si desde ahí se ve algo
      try {
        const v = JSON.parse(localStorage.getItem(frameKey(schema.id)) ?? "null") as { x: number; y: number; zoom: number } | null;
        const visible = v && placedRef.current.some((p) => {
          const x = p.x * v.zoom + v.x, y = p.y * v.zoom + v.y;
          return x > 0 && x < window.innerWidth - 200 && y > 80 && y < window.innerHeight - 120;
        });
        if (visible) return void rf.setViewport(v);
      } catch {
        /* se encuadra como siempre */
      }
      let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
      for (const p of placedRef.current) {
        const sz = sizeOf(p);
        minX = Math.min(minX, p.x); minY = Math.min(minY, p.y);
        maxX = Math.max(maxX, p.x + sz.w); maxY = Math.max(maxY, p.y + sz.h);
      }
      const W = window.innerWidth, H = window.innerHeight - 160;
      const fit = Math.min(W / (maxX - minX + 160), H / (maxY - minY + 80));
      if (fit >= 0.8) return void rf.fitView({ padding: 0.2, maxZoom: 1.05 });
      // Mapa grande: que se vean al menos todas las ramas principales, sin alejar hasta que no se lea
      const r = placedRef.current.find((p) => p.depth === 0);
      const tops = placedRef.current.filter((p) => p.depth <= 1);
      const spanY = 2 * Math.max(200, ...tops.map((p) => Math.abs(p.y - (r?.y ?? 0)) + 60));
      const z = Math.min(0.95, Math.max(0.8, Math.min(H / spanY, W / 1100)));
      if (r) void rf.setViewport({ x: W / 2 - (r.x + 140) * z, y: 80 + H / 2 - (r.y + 40) * z, zoom: z });
    }, 60);
    return () => clearTimeout(t);
  }, [measureTick, rf, view, centerOn, schema.id]);

  useEffect(() => {
    const id = pendingFocus.current;
    if (!id || view !== "map") return;
    const p = placed.find((x) => x.node.id === id);
    if (!p) return;
    pendingFocus.current = null;
    const w = nodeWidth(p.depth, p.node);
    const a = rf.flowToScreenPosition({ x: p.x, y: p.y });
    const b = rf.flowToScreenPosition({ x: p.x + w, y: p.y + Math.min(sizeOf(p).h, 260) });
    const right = window.innerWidth - 40 - (inspectorOpen && selectedId && window.innerWidth > 860 ? 420 : 0);
    if (a.x < 40 || b.x > right || a.y < 90 || b.y > window.innerHeight - 100) {
      const z = rf.getZoom();
      void rf.setCenter(p.x + w / 2 + (window.innerWidth - 40 - right) / 2 / z, p.y + 30, { zoom: z, duration: ms(450) });
    }
  }, [placed, rf, inspectorOpen, selectedId, view]);

  /** Enseña un nodo esté donde esté: despliega lo que lo tape, lo selecciona y lo centra. */
  const reveal = useCallback(
    (id: string) => {
      const map = new Map(histRef.current.map((n) => [n.id, n]));
      if (!map.has(id)) return;
      const folded = new Set(pathOf(map, id).filter((n) => n.collapsed).map((n) => n.id));
      if (folded.size) update((prev) => prev.map((n) => (folded.has(n.id) ? { ...n, collapsed: false } : n)));
      setEditingId(null);
      setSelectedId(id);
      if (firstFit.current) setTimeout(() => centerOn(id, 0.9), 380);
      else wanted.current = id;
    },
    [update, centerOn],
  );
  useEffect(() => {
    if (!focus) return;
    reveal(focus);
    // se limpia la dirección para poder volver a saltar al mismo nodo más tarde
    window.history.replaceState(null, "", window.location.pathname);
  }, [focus, reveal]);

  /* ───────── operaciones ───────── */
  const beginNew = useCallback(
    (id: string) => {
      setSelectedId(id);
      setSeed(null);
      pendingFocus.current = id;
      fresh.current.add(id);
      setEditingId(id);
    },
    [],
  );
  const addChild = useCallback(
    (parentId: string) => {
      if (histRef.current.length >= LIMITS.nodes) return update((p) => p.concat(newNode(parentId)));
      const n = newNode(parentId);
      update((prev) => prev.map((x) => (x.id === parentId && x.collapsed ? { ...x, collapsed: false } : x)).concat(n));
      beginNew(n.id);
    },
    [update, beginNew],
  );

  const addSibling = useCallback(
    (id: string) => {
      const ref = byId.get(id);
      if (!ref) return;
      if (!ref.parentId || histRef.current.length >= LIMITS.nodes) return addChild(ref.parentId ?? id);
      const n = newNode(ref.parentId);
      update((prev) => {
        const i = prev.findIndex((x) => x.id === id);
        return [...prev.slice(0, i + 1), n, ...prev.slice(i + 1)];
      });
      beginNew(n.id);
    },
    [byId, update, addChild, beginNew],
  );

  const removeNode = useCallback(
    (id: string) => {
      const n = byId.get(id);
      if (!n || !n.parentId) return;
      const gone = descendants(nodes, id);
      gone.add(id);
      const siblings = (kids.get(n.parentId) ?? []).filter((s) => s.id !== id);
      const idx = (kids.get(n.parentId) ?? []).findIndex((s) => s.id === id);
      const next = siblings[idx] ?? siblings[idx - 1] ?? byId.get(n.parentId);
      update((prev) => prev.filter((x) => !gone.has(x.id)));
      setSelectedId(next?.id ?? null);
      setEditingId(null);
      if (gone.size > 1) toast(`Rama borrada: ${gone.size} nodos`, { action: { label: "Deshacer", run: undo } });
    },
    [byId, nodes, kids, update, undo],
  );

  const commitTitle = useCallback(
    (id: string, text: string, after: AfterEdit) => {
      setEditingId(null);
      setSeed(null);
      const n = byId.get(id);
      if (n && n.title !== text) patchNode(id, { title: text }, `title-${id}`);
      const isNew = fresh.current.delete(id);
      if (after === "enter" && isNew && view === "list") {
        // en la lista, Intro encadena pasos; con el título vacío se termina
        if (text) after = "sibling";
        else if (n && !n.videos.length && !n.notes) return removeNode(id);
      }
      if (after === "out") {
        const parent = n?.parentId;
        if (parent) {
          update((prev) => moveNode(prev, id, parent, "after"));
          if (text) setSelectedId(id);
          else beginNew(id);
        }
      } else if (after === "child") addChild(id);
      else if (after === "sibling") addSibling(id);
      // lo que se tecleó después de confirmar
      while (keys.current.length && !editingRef.current) {
        const key = keys.current.shift()!;
        if (key === "\t") addChild(id);
        else if (key === "\n") addSibling(id);
        else if (key !== "\b") {
          setSelectedId(id);
          setSeed(key);
          setEditingId(id);
        }
      }
    },
    [byId, patchNode, addChild, addSibling, removeNode, update, beginNew, view],
  );

  const toggleCollapse = useCallback(
    (id: string) => {
      const n = byId.get(id);
      if (!n) return;
      patchNode(id, { collapsed: !n.collapsed }, "fold");
      // al desplegar, la rama entera queda a la vista
      if (n.collapsed && view === "map")
        setTimeout(() => {
          const show = [id, ...(kids.get(id) ?? []).map((k) => k.id)].map((x) => ({ id: x }));
          const side = inspectorOpen && selectedRef.current && window.innerWidth > 860 ? "450px" : "40px";
          void rf.fitView({ nodes: show, padding: { top: "90px", bottom: "110px", left: "40px", right: side }, minZoom: 0.8, maxZoom: Math.max(0.8, Math.min(1.05, rf.getZoom())), duration: ms(400) });
        }, 380);
      if (!n.collapsed && selectedId && descendants(nodes, id).has(selectedId)) setSelectedId(id);
    },
    [byId, patchNode, selectedId, nodes, kids, rf, view, inspectorOpen],
  );

  /** Cuelga nodos ya preparados de `parentId` y selecciona el primero. */
  const attach = useCallback(
    (parentId: string, fresh: TreeNode[], after?: string) => {
      if (!fresh.length) return;
      update((prev) => {
        const open = prev.map((x) => (x.id === parentId && x.collapsed ? { ...x, collapsed: false } : x));
        const i = after ? open.findIndex((x) => x.id === after) + 1 : open.length;
        return [...open.slice(0, i), ...fresh, ...open.slice(i)];
      });
      setSelectedId(fresh[0].id);
      pendingFocus.current = fresh[0].id;
    },
    [update],
  );
  const attachDoc = (parentId: string, doc: { nodes: TreeNode[] }) => {
    const r = getRoot(doc.nodes);
    // un texto sin título propio cuelga directamente sus ramas, sin un nodo de relleno
    const tops = r.title === UNTITLED ? doc.nodes.filter((n) => n.parentId === r.id) : [r];
    attach(parentId, tops.flatMap((t) => cloneBranch(doc.nodes, t.id, parentId)));
  };
  const duplicate = useCallback(
    (id: string) => {
      const n = byId.get(id);
      if (n?.parentId) attach(n.parentId, cloneBranch(histRef.current, id, n.parentId), id);
    },
    [byId, attach],
  );
  const canFold = placed.some((p) => p.depth === 1 && kids.get(p.node.id)?.length);
  const allFolded = canFold && placed.every((p) => p.depth === 0 || p.depth > 1 || p.node.collapsed || !kids.get(p.node.id)?.length);
  const foldAll = () => {
    const top = root.id;
    update((prev) => prev.map((n) => (n.id !== top && kids.get(n.id)?.length && Boolean(n.collapsed) === allFolded ? { ...n, collapsed: !allFolded } : n)));
    setSelectedId(null);
    setTimeout(() => void rf.fitView({ padding: 0.2, maxZoom: 1.05, duration: ms(450) }), 380);
  };
  const openLink = (l: NodeLink) => {
    if (l.schemaId === schema.id) return byId.has(l.nodeId) ? reveal(l.nodeId) : toast("Esa técnica ya no está en este esquema.", { tone: "error" });
    const s = useLibrary.getState().schemas[l.schemaId];
    if (!s || s.deleted_at || !s.nodes.some((n) => n.id === l.nodeId)) return toast("Esa técnica ya no existe. Quita la conexión en el panel.", { tone: "error" });
    router.push(nodeHref(s.category, l));
  };

  const ops = { commitTitle, addChild, addSibling, toggleCollapse, openLink };
  const opsRef = useRef(ops);
  opsRef.current = ops;
  const api: EditorApi = useMemo(
    () => ({
      select: setSelectedId,
      startEdit: (id, s = null) => {
        setSelectedId(id);
        setSeed(s);
        setEditingId(id);
      },
      commitTitle: (...a) => opsRef.current.commitTitle(...a),
      cancelEdit: () => {
        keys.current = [];
        setEditingId(null);
        setSeed(null);
      },
      addChild: (id) => opsRef.current.addChild(id),
      addSibling: (id) => opsRef.current.addSibling(id),
      toggleCollapse: (id) => opsRef.current.toggleCollapse(id),
      play: (nodeId, videoId) => setPlaying({ nodeId, videoId }),
      openLink: (l) => opsRef.current.openLink(l),
      nextKey: () => keys.current.shift(),
      onKeys: (fn) => {
        drain.current = fn;
        return () => {
          if (drain.current === fn) drain.current = null;
        };
      },
    }),
    [],
  );

  /* ───────── arrastrar: reordenar o cambiar de padre ───────── */
  const dragStart = useRef<{ x: number; y: number } | null>(null);
  const onNodeDragStart: OnNodeDrag<HoloFlowNode> = useCallback((_, node) => {
    const p = placed.find((x) => x.node.id === node.id);
    dragStart.current = p ? { x: p.x, y: p.y } : { x: node.position.x, y: node.position.y };
    setSelectedId(node.id);
  }, [placed]);

  /** Dónde caería según el puntero: centro del nodo = dentro; borde de arriba o de abajo = antes o después. */
  const dropAt = useCallback(
    (e: MouseEvent | TouchEvent | React.MouseEvent | React.TouchEvent, id: string): { id: string; at: DropAt } | null => {
      const pt = "changedTouches" in e ? e.changedTouches[0] : e;
      if (!pt) return null;
      const { x, y } = rf.screenToFlowPosition({ x: pt.clientX, y: pt.clientY });
      const blocked = descendants(histRef.current, id).add(id);
      let best: { id: string; at: DropAt; d: number } | null = null;
      for (const p of placedRef.current) {
        const { w, h } = sizeOf(p);
        // sobre su propio hueco no pasa nada
        if (p.node.id === id && x > p.x - 20 && x < p.x + w + 20 && y > p.y && y < p.y + h) return null;
        if (blocked.has(p.node.id) || x < p.x - 60 || x > p.x + w + 60) continue;
        const d = y < p.y ? p.y - y : y > p.y + h ? y - p.y - h : 0;
        if (d > 90 || (best && best.d <= d)) continue;
        const edge = Math.min(h * 0.27, 22);
        best = { id: p.node.id, d, at: p.depth === 0 ? "in" : y < p.y + edge ? "before" : y > p.y + h - edge ? "after" : "in" };
      }
      return best && { id: best.id, at: best.at };
    },
    [rf], // eslint-disable-line react-hooks/exhaustive-deps
  );

  const onNodeDrag: OnNodeDrag<HoloFlowNode> = useCallback(
    (e, node) => {
      if (!dragStart.current) return;
      setDrag({ id: node.id, dx: node.position.x - dragStart.current.x, dy: node.position.y - dragStart.current.y });
      const next = dropAt(e, node.id);
      setDrop((cur) => (cur?.id === next?.id && cur?.at === next?.at ? cur : next));
    },
    [dropAt],
  );

  const onNodeDragStop: OnNodeDrag<HoloFlowNode> = useCallback(
    (e, node) => {
      const target = dragStart.current ? dropAt(e, node.id) : null;
      setDrag(null);
      setDrop(null);
      dragStart.current = null;
      pendingFocus.current = node.id;
      if (target) return update((prev) => moveNode(prev, node.id, target.id, target.at));
      // una rama principal soltada en el hueco del otro lado de la raíz se cambia de lado
      const p = placedRef.current.find((x) => x.node.id === node.id);
      const r = placedRef.current.find((x) => x.depth === 0);
      if (!p || !r || p.depth !== 1) return;
      const side = node.position.x + nodeWidth(1, p.node) / 2 < r.x + nodeWidth(0) / 2 ? "l" : "r";
      if (side !== p.node.side) patchNode(node.id, { side });
    },
    [dropAt, update, patchNode],
  );

  /* ───────── teclado ───────── */
  useLayoutEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (dialogOpen()) return;
      const mod = e.metaKey || e.ctrlKey;
      if (e.key === "Escape" && menu) return setMenu(false);
      if (!readOnly && mod && e.key.toLowerCase() === "z") {
        if (isTyping(e.target)) return;
        e.preventDefault();
        if (e.shiftKey) redo();
        else undo();
        return;
      }
      if (!readOnly && mod && e.key.toLowerCase() === "y") {
        if (isTyping(e.target)) return;
        e.preventDefault();
        redo();
        return;
      }
      if (editingRef.current && !isTyping(e.target) && !mod) {
        const key = e.key.length === 1 ? e.key : ({ Tab: "\t", Enter: "\n", Backspace: "\b" } as Record<string, string>)[e.key];
        if (key === undefined) return;
        e.preventDefault();
        keys.current.push(key);
        drain.current?.();
        return;
      }
      // con el foco en un botón o enlace, las teclas son suyas
      if (isTyping(e.target) || editingId || (e.target as HTMLElement).closest?.("button, a, [role=menu]")) return;
      if (e.key === "?") {
        e.preventDefault();
        setDialog("help");
        return;
      }
      const sel = selectedRef.current ? byId.get(selectedRef.current) : null;

      if (!sel) {
        if (["ArrowRight", "ArrowLeft", "ArrowUp", "ArrowDown", "Enter"].includes(e.key) && root) {
          e.preventDefault();
          setSelectedId(root.id);
        }
        return;
      }
      const siblings = (kids.get(sel.parentId) ?? []).filter((s) => s.side === sel.side);
      const idx = siblings.findIndex((s) => s.id === sel.id);
      const edits = ["Tab", "Enter", "F2", "Delete", "Backspace"].includes(e.key) || (e.key.length === 1 && e.key !== " ");
      if (readOnly && (edits || e.altKey)) return;
      if (mod && e.key.toLowerCase() === "d") {
        e.preventDefault();
        return duplicate(sel.id);
      }
      if (mod) return;
      if (e.altKey && (e.key === "ArrowUp" || e.key === "ArrowDown")) {
        e.preventDefault();
        pendingFocus.current = sel.id;
        return update((prev) => moveAmongSiblings(prev, sel.id, e.key === "ArrowUp" ? -1 : 1), `move-${sel.id}`);
      }
      switch (e.key) {
        case "Tab":
          e.preventDefault();
          addChild(sel.id);
          break;
        case "Enter":
          e.preventDefault();
          addSibling(sel.id);
          break;
        case "F2":
          e.preventDefault();
          api.startEdit(sel.id);
          break;
        case "Delete":
        case "Backspace":
          e.preventDefault();
          removeNode(sel.id);
          break;
        case "ArrowLeft":
        case "ArrowRight": {
          e.preventDefault();
          const side = placed.find((p) => p.node.id === sel.id)?.side ?? "right";
          // "hacia fuera" depende del lado del mapa en que esté el nodo
          const outward = side === "left" ? "ArrowLeft" : "ArrowRight";
          if (e.key === outward || (side === "root" && e.key === "ArrowRight")) {
            const ch = (kids.get(sel.id) ?? []).filter((c) => side !== "root" || placed.find((p) => p.node.id === c.id)?.side === "right");
            if (sel.collapsed) toggleCollapse(sel.id);
            else if (ch[0]) setSelectedId(ch[0].id);
          } else if (side === "root") {
            const leftKid = (kids.get(sel.id) ?? []).find((c) => placed.find((p) => p.node.id === c.id)?.side === "left");
            if (leftKid) setSelectedId(leftKid.id);
          } else if (sel.parentId) setSelectedId(sel.parentId);
          break;
        }
        case "ArrowUp":
          e.preventDefault();
          if (idx > 0) setSelectedId(siblings[idx - 1].id);
          break;
        case "ArrowDown":
          e.preventDefault();
          if (idx < siblings.length - 1) setSelectedId(siblings[idx + 1].id);
          break;
        case "Escape":
          if (!playing) setSelectedId(null);
          break;
        case " ":
          e.preventDefault();
          if ((kids.get(sel.id)?.length ?? 0) > 0) toggleCollapse(sel.id);
          break;
        default:
          // Alt escribe símbolos en teclados españoles de Mac, así que también vale
          if (e.key.length === 1) {
            e.preventDefault();
            api.startEdit(sel.id, e.key);
          }
      }
      if (["ArrowLeft", "ArrowRight", "ArrowUp", "ArrowDown"].includes(e.key)) {
        setTimeout(() => {
          const id = selectedRef.current;
          if (id) pendingFocus.current = id;
        }, 0);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [selectedId, editingId, menu, readOnly, byId, kids, root, addChild, addSibling, removeNode, duplicate, update, toggleCollapse, undo, redo, api, playing, placed]);

  /* ───────── portapapeles ───────── */
  useEffect(() => {
    const ignore = (e: ClipboardEvent) => dialogOpen() || editingId !== null || isTyping(e.target) || !selectedRef.current;
    const onCopy = (e: ClipboardEvent) => {
      if (ignore(e) || !e.clipboardData || String(window.getSelection() ?? "")) return;
      const id = selectedRef.current!;
      const cut = e.type === "cut";
      if (cut && (readOnly || !byId.get(id)?.parentId)) return;
      e.preventDefault();
      const nodes = histRef.current;
      e.clipboardData.setData("text/plain", exportBranch(nodes, id));
      e.clipboardData.setData(CLIP, JSON.stringify({ root: id, nodes: nodes.filter((n) => n.id === id || descendants(nodes, id).has(n.id)) }));
      if (cut) removeNode(id);
      toast(cut ? "Rama cortada" : "Rama copiada");
    };
    const onPaste = (e: ClipboardEvent) => {
      if (readOnly || ignore(e) || !e.clipboardData) return;
      const id = selectedRef.current!;
      const own = e.clipboardData.getData(CLIP);
      const text = e.clipboardData.getData("text/plain").trim();
      if (!own && !text) return;
      e.preventDefault();
      if (own) {
        try {
          const { root, nodes } = JSON.parse(own) as { root: string; nodes: TreeNode[] };
          return attach(id, cloneBranch(nodes.map(sanitizeNode), root, id));
        } catch {
          /* se intenta como texto */
        }
      }
      const url = /^\S+$/.test(text) ? safeUrl(text) : null;
      if (url) {
        const n = byId.get(id)!;
        if (n.videos.length >= LIMITS.videos) return toast(`Máximo ${LIMITS.videos} vídeos por nodo.`, { tone: "error" });
        patchNode(id, { videos: [...n.videos, { id: uid(), url, label: "", start: parseVideo(url).start }] });
        return toast("Vídeo añadido al nodo");
      }
      if (/\n|^#|^[-*] /.test(text)) attachDoc(id, importMarkdown(text.slice(0, 2_000_000), UNTITLED));
      else attach(id, [newNode(id, text.slice(0, LIMITS.title))]);
    };
    window.addEventListener("copy", onCopy);
    window.addEventListener("cut", onCopy);
    window.addEventListener("paste", onPaste);
    return () => {
      window.removeEventListener("copy", onCopy);
      window.removeEventListener("cut", onCopy);
      window.removeEventListener("paste", onPaste);
    };
  });

  const sel = selectedId ? byId.get(selectedId) ?? null : null;
  const title = root?.title || "Sin título";
  const panel = !readOnly && inspectorOpen && Boolean(sel) && !drag; // al arrastrar no puede tapar dónde soltar
  const playNode = playing ? byId.get(playing.nodeId) : null;
  const video = playNode?.videos.find((v) => v.id === playing!.videoId) ?? null;
  const setVideo = (nodeId: string, videoId: string, patch: Partial<VideoLink>) =>
    update((prev) => prev.map((n) => (n.id === nodeId ? { ...n, videos: n.videos.map((v) => (v.id === videoId ? { ...v, ...patch } : v)) } : n)), `clip-${videoId}`);
  const lastCapture = useRef<{ id: string; parent: string } | null>(null);
  const capture = (at: number) => {
    // capturas seguidas cuelgan del mismo sitio, no unas de otras
    const prev = lastCapture.current;
    const parent = (prev && sel?.id === prev.id ? byId.get(prev.parent) : null) ?? sel ?? playNode!;
    const n: TreeNode = { ...newNode(parent.id), videos: [{ id: uid(), url: video!.url, label: "", start: at }] };
    update((prev) => prev.map((x) => (x.id === parent.id && x.collapsed ? { ...x, collapsed: false } : x)).concat(n));
    lastCapture.current = { id: n.id, parent: parent.id };
    beginNew(n.id);
  };
  const hasCards = useMemo(() => !readOnly && cardsOf({ ...schema, nodes }).length > 0, [schema, nodes, readOnly]);
  const pick = (fn: () => void) => () => {
    setMenu(false);
    fn();
  };
  const switchView = () => {
    const next = view === "map" ? "list" : "map";
    localStorage.setItem(VIEW_KEY, next);
    setEditingId(null);
    setView(next);
  };
  // tras pulsar un botón con el ratón, el teclado vuelve al esquema
  const releaseFocus = (e: React.MouseEvent) => e.detail > 0 && (document.activeElement as HTMLElement | null)?.closest("button")?.blur();

  return (
    <EditorCtx.Provider value={api}>
      <TopBar guest={readOnly} crumbs={readOnly ? [{ label: title }] : [{ label: category.name, href: `/${category.id}` }, { label: title }]}>
        {actions}
        {saver && (
          <button
            className={`status-pill is-${save.status}`}
            aria-live="polite"
            disabled={save.status === "saved" || save.status === "saving"}
            onClick={() => (save.status === "conflict" ? setHideConflict(false) : void saver.flush())}
            title={save.message ?? (save.status === "offline" ? "Sin conexión: tus cambios están en este dispositivo y se subirán solos" : undefined)}
          >
            <i className={`dot ${save.status}`} />
            <span>{STATUS[save.status]}</span>
          </button>
        )}
      </TopBar>

      <main ref={mainRef} className={`editor-root is-${view}`} style={{ ["--accent" as string]: category.color }} onClick={releaseFocus}>
        {view === "list" ? (
          <Outline root={root} kids={kids} color={branchColor} mastery={mastery} selectedId={selectedId} editing={editingId ? { id: editingId, seed } : null} onOpen={() => !readOnly && setInspectorOpen(true)} />
        ) : (
        <ReactFlow<HoloFlowNode, HoloFlowEdge>
          nodes={flowNodes}
          edges={flowEdges}
          nodeTypes={nodeTypes}
          edgeTypes={edgeTypes}
          onNodesChange={onNodesChange}
          onNodeClick={(_, n) => {
            if (editingId && editingId !== n.id) setEditingId(null);
            if (n.id !== selectedRef.current) pendingFocus.current = n.id;
            setSelectedId(n.id);
            // si el panel lo va a tapar, el mapa se aparta
          }}
          onPaneClick={() => {
            setSelectedId(null);
            setEditingId(null);
          }}
          onMove={(_, v) => {
            // los botones + y – no encogen con el mapa
            const z = String(Math.round(v.zoom * 20) / 20);
            if (zoomRef.current !== z) mainRef.current?.style.setProperty("--z", (zoomRef.current = z));
          }}
          onMoveEnd={(_, v) => firstFit.current && !readOnly && localStorage.setItem(frameKey(schema.id), JSON.stringify(v))}
          ariaLabelConfig={{ "controls.ariaLabel": "Zoom", "controls.zoomIn.ariaLabel": "Acercar", "controls.zoomOut.ariaLabel": "Alejar", "minimap.ariaLabel": "Vista general del mapa" }}
          onNodeDragStart={onNodeDragStart}
          onNodeDrag={onNodeDrag}
          onNodeDragStop={onNodeDragStop}
          nodesConnectable={false}
          nodesFocusable={false}
          edgesFocusable={false}
          elementsSelectable
          selectNodesOnDrag={false}
          deleteKeyCode={null}
          selectionKeyCode={null}
          multiSelectionKeyCode={null}
          panOnScroll
          zoomOnPinch
          zoomOnDoubleClick={false}
          minZoom={0.15}
          maxZoom={2}
          proOptions={{ hideAttribution: true }}
          onlyRenderVisibleElements={nodes.length > 150}
        >
          <Background variant={BackgroundVariant.Dots} gap={26} size={1.2} color="#1c5573" />
          <MiniMap
            pannable
            zoomable
            position="bottom-right"
            nodeColor={(n) => (n.id === selectedId ? "#ffffff" : branchColor.get(n.id) ?? "#2a6e8f")}
            maskColor="rgba(2, 10, 18, 0.6)"
            style={{ width: 160, height: 100, marginRight: panel ? 430 : 16 }}
          />
          <Controls showInteractive={false} showFitView={false} position="bottom-left" />
        </ReactFlow>
        )}
      </main>
      <div className="sr-only" aria-live="polite">{sel && !editingId ? `${sel.title || "Sin título"}, ${kids.get(sel.id)?.length ?? 0} dentro` : ""}</div>

      <div className={`tool-dock hud-panel ${panel ? "with-panel" : ""}`} role="toolbar" aria-label="Herramientas del esquema" onClick={releaseFocus}>
        {!readOnly && (
          <>
            <button className="btn icon ghost" disabled={!sel} onClick={() => sel && addChild(sel.id)} title="Añadir dentro (Tab)" aria-label="Añadir un nodo dentro">
              <Child />
            </button>
            <button className="btn icon ghost" disabled={!sel} onClick={() => sel && addSibling(sel.id)} title="Añadir debajo (Enter)" aria-label="Añadir un nodo debajo">
              <Sibling />
            </button>
            <button className="btn icon ghost danger" disabled={!sel?.parentId} onClick={() => sel && removeNode(sel.id)} title={`Eliminar (${DEL})`} aria-label="Eliminar el nodo">
              <Trash />
            </button>
            <span className="divider" />
            <button className="btn icon ghost" disabled={!hist.past.length} onClick={undo} title={`Deshacer (${combo("Z")})`} aria-label="Deshacer">
              <Undo />
            </button>
            <button className="btn icon ghost" disabled={!hist.future.length} onClick={redo} title={`Rehacer (${combo("Mayús+Z")})`} aria-label="Rehacer">
              <Redo />
            </button>
            <span className="divider" />
          </>
        )}
        <button className="btn icon ghost" onClick={switchView} title={view === "map" ? "Ver como lista" : "Ver como mapa"} aria-label={view === "map" ? "Ver como lista" : "Ver como mapa"}>
          {view === "map" ? <List /> : <Map_ />}
        </button>
        <button className="btn icon ghost" disabled={!canFold} onClick={foldAll} title={allFolded ? "Desplegar todo" : "Plegar todo"} aria-label={allFolded ? "Desplegar todo" : "Plegar todo"}>
          {allFolded ? <Unfold /> : <Fold />}
        </button>
        {view === "map" && (
          <button className="btn icon ghost only-wide" onClick={() => void rf.fitView({ padding: 0.2, duration: ms(500), maxZoom: 1.1 })} title="Encuadrar todo" aria-label="Encuadrar todo">
            <Center />
          </button>
        )}
        {!readOnly && (
          <>
            <button className="btn icon ghost" aria-pressed={inspectorOpen} disabled={!sel} onClick={() => setInspectorOpen((v) => !v)} title="Detalles del nodo" aria-label="Mostrar u ocultar los detalles del nodo">
              <Panel />
            </button>
            <span className="divider" />
            {hasCards && (
              <button className="btn study-btn" onClick={() => router.push(`/repaso?esquema=${schema.id}`)} title="Repasar las técnicas de este esquema">
                <Brain /> <span>Repasar</span>
              </button>
            )}
            <button className="btn icon ghost" aria-haspopup="menu" aria-expanded={menu} onClick={() => setMenu((v) => !v)} title="Más opciones" aria-label="Más opciones">
              <More />
            </button>
          </>
        )}
      </div>

      {menu && (
        <>
          <div className="menu-shade" onClick={() => setMenu(false)} />
          <div className={`menu ${panel ? "with-panel" : ""}`} role="menu" aria-label="Más opciones">
            <button role="menuitem" autoFocus onClick={pick(() => setDialog("share"))}><Share /> Compartir</button>
            <button role="menuitem" onClick={pick(() => setDialog("history"))}><Restore /> Versiones anteriores</button>
            <button role="menuitem" onClick={pick(() => setDialog("import"))}><Upload /> Importar dentro de este</button>
            {view === "map" && (kids.get(root.id)?.length ?? 0) > 1 && (
              <button role="menuitem" onClick={pick(() => update((prev) => settleBranches(prev, { rebalance: measured.current })))}><Center /> Equilibrar los dos lados</button>
            )}
            <button role="menuitem" onClick={pick(() => download(fileName(title, "xmind"), exportXmind(nodes), "application/octet-stream"))}><Download /> Descargar para XMind</button>
            <button role="menuitem" onClick={pick(() => download(fileName(title, "md"), exportMarkdown(nodes), "text/markdown;charset=utf-8"))}><Download /> Descargar en Markdown</button>
            <button role="menuitem" onClick={pick(() => setDialog("help"))}><span className="menu-q">?</span> Atajos y trucos</button>
            <button
              role="menuitem"
              className="is-danger"
              onClick={pick(() => {
                void (async () => {
                  try {
                    await saver?.flush();
                    await trash(schema.id);
                    toast(`«${title}» está en la papelera`, { action: { label: "Deshacer", run: () => void trash(schema.id, false).catch(() => {}) } });
                    router.push(`/${category.id}`);
                  } catch (e) {
                    toast(friendlyError(e), { tone: "error" });
                  }
                })();
              })}
            >
              <Trash /> Mover a la papelera
            </button>
          </div>
        </>
      )}

      <AnimatePresence>
        {panel && sel && (
          <Inspector
            key="inspector"
            node={sel}
            isRoot={!sel.parentId}
            description={description}
            onDescription={setDescription}
            onChange={(patch, key) => patchNode(sel.id, patch, key)}
            onPlay={(v) => setPlaying({ nodeId: sel.id, videoId: v.id })}
            onDelete={() => removeNode(sel.id)}
            onClose={() => setInspectorOpen(false)}
            onConnect={() =>
              openPalette({
                exclude: sel.id,
                pick: (l) => {
                  const cur = histRef.current.find((n) => n.id === sel.id);
                  if (cur && !cur.links?.some((x) => x.nodeId === l.nodeId && x.schemaId === l.schemaId)) patchNode(sel.id, { links: [...(cur.links ?? []), l] });
                },
              })
            }
          />
        )}
      </AnimatePresence>

      <AnimatePresence>
        {video && (
          <Player
            key={video.id}
            video={video}
            onClose={() => setPlaying(null)}
            onChange={readOnly ? undefined : (patch) => setVideo(playing!.nodeId, video.id, patch)}
            onCapture={readOnly ? undefined : capture}
          />
        )}
      </AnimatePresence>

      {save.status === "conflict" && save.conflict && !hideConflict && (
        <ConflictDialog when={save.conflict.updated_at} busy={resolving} onMine={() => void settle("mine")} onTheirs={() => void settle("theirs")} onClose={() => setHideConflict(true)} />
      )}
      {dialog === "help" && <HelpDialog onClose={() => setDialog(null)} />}
      {dialog === "share" && <ShareDialog id={schema.id} onClose={() => setDialog(null)} />}
      {dialog === "history" && (
        <HistoryDialog
          id={schema.id}
          onClose={() => setDialog(null)}
          onRestore={(d) => {
            setDialog(null);
            loadDoc(d, true);
            toast("Versión recuperada", { action: { label: "Deshacer", run: undo } });
          }}
        />
      )}
      {dialog === "import" && (
        <ImportModal
          multiple={false}
          onClose={() => setDialog(null)}
          onImport={(docs) => {
            setDialog(null);
            docs.forEach((d) => attachDoc(sel?.id ?? root.id, d));
          }}
        />
      )}
    </EditorCtx.Provider>
  );
}

export default function Editor(props: Props) {
  return (
    <ReactFlowProvider>
      <EditorInner {...props} />
    </ReactFlowProvider>
  );
}
