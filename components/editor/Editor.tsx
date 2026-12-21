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
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { BRANCH_COLORS, getCategory } from "@/lib/categories";
import { friendlyError, saveSchema } from "@/lib/repo";
import { childrenMap, descendants, estimateHeight, exportMarkdown, getRoot, layoutTree, newNode, nodeWidth, uid, type Size } from "@/lib/tree";
import type { Schema, TreeNode, VideoLink } from "@/lib/types";
import TopBar from "@/components/ui/TopBar";
import ImportModal from "@/components/ui/ImportModal";
import { Center, Child, Download, Panel, Redo, Sibling, Trash, Undo, Upload } from "@/components/ui/icons";
import HoloNode, { type HoloFlowNode } from "./HoloNode";
import HoloEdge, { type HoloFlowEdge } from "./HoloEdge";
import Inspector from "./Inspector";
import Player from "./Player";
import { EditorCtx, type AfterEdit, type EditorApi } from "./context";
import { useAnimatedLayout, type Pt } from "./useAnimatedLayout";
import type { HoloNodeData } from "./HoloNode";

const nodeTypes = { holo: HoloNode };
const edgeTypes = { holo: HoloEdge };

interface History {
  past: TreeNode[][];
  present: TreeNode[];
  future: TreeNode[][];
  lastKey: string | null;
  lastAt: number;
}

const isTyping = (el: EventTarget | null) =>
  el instanceof HTMLElement && (el.isContentEditable || ["INPUT", "TEXTAREA", "SELECT"].includes(el.tagName));

function EditorInner({ schema }: { schema: Schema }) {
  const rf = useReactFlow<HoloFlowNode, HoloFlowEdge>();
  const category = getCategory(schema.category)!;

  const [hist, setHist] = useState<History>({ past: [], present: schema.nodes, future: [], lastKey: null, lastAt: 0 });
  const nodes = hist.present;
  const [description, setDescription] = useState(schema.description);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const selectedRef = useRef<string | null>(null);
  selectedRef.current = selectedId;
  const [editingId, setEditingId] = useState<string | null>(null);
  const [seed, setSeed] = useState<string | null>(null);
  const [dropId, setDropId] = useState<string | null>(null);
  const [drag, setDrag] = useState<{ id: string; dx: number; dy: number } | null>(null);
  const [inspectorOpen, setInspectorOpen] = useState(true);
  const [video, setVideo] = useState<VideoLink | null>(null);
  const [importing, setImporting] = useState(false);
  const [saveState, setSaveState] = useState<"saved" | "saving" | "error">("saved");
  const [saveError, setSaveError] = useState<string | null>(null);
  const [helpOpen, setHelpOpen] = useState(false);
  const [measureTick, setMeasureTick] = useState(0);
  const measured = useRef(new Map<string, Size>());
  const pendingFocus = useRef<string | null>(null);
  const firstFit = useRef(false);
  const typeAhead = useRef("");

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
      const col = BRANCH_COLORS[i % BRANCH_COLORS.length];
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
      const next = fn(h.present);
      if (next === h.present) return h;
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

  /* ───────── autoguardado ───────── */
  const latest = useRef({ nodes, description });
  latest.current = { nodes, description };
  const dirty = useRef(false);
  useEffect(() => {
    if (!dirty.current) {
      dirty.current = true;
      return;
    }
    setSaveState("saving");
    const t = setTimeout(async () => {
      try {
        const r = getRoot(latest.current.nodes);
        await saveSchema({ id: schema.id, title: r?.title || "Sin título", description: latest.current.description, nodes: latest.current.nodes });
        setSaveState("saved");
        setSaveError(null);
      } catch (e) {
        setSaveState("error");
        setSaveError(friendlyError(e));
      }
    }, 700);
    return () => clearTimeout(t);
  }, [nodes, description, schema.id]);
  useEffect(() => {
    const warn = (e: BeforeUnloadEvent) => {
      if (saveState === "saving") e.preventDefault();
    };
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [saveState]);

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
    if (prev && prev.node === p.node && prev.depth === p.depth && prev.childCount === childCount && prev.hiddenChildren === p.hiddenChildren && prev.accent === accent && prev.side === p.side) return prev;
    const d = { node: p.node, depth: p.depth, childCount, hiddenChildren: p.hiddenChildren, accent, side: p.side };
    dataCache.current.set(p.node.id, d);
    return d;
  };

  const flowNodes: HoloFlowNode[] = placed.map((p) => {
    const moving = dragSet?.has(p.node.id);
    const m = measured.current.get(p.node.id);
    const pos = animated.get(p.node.id) ?? { x: p.x, y: p.y };
    const w = nodeWidth(p.depth, p.node);
    return {
      id: p.node.id,
      type: "holo",
      // estimación inicial: así React Flow pinta el nodo nuevo al instante (sin esperar a medirlo)
      measured: m ? { width: m.w, height: m.h } : { width: w, height: estimateHeight(p.node, p.depth) },
      position: { x: pos.x + (moving ? drag!.dx : 0), y: pos.y + (moving ? drag!.dy : 0) },
      data: dataFor(p),
      selected: p.node.id === selectedId,
      draggable: p.depth > 0 && editingId !== p.node.id,
      className: moving ? "dragging" : undefined,
      style: { width: w },
      zIndex: moving ? 10 : 0,
    };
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
  useEffect(() => {
    if (!firstFit.current && measureTick > 0) {
      firstFit.current = true;
      requestAnimationFrame(() => {
        let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
        for (const p of placed) {
          const sz = measured.current.get(p.node.id) ?? { w: nodeWidth(p.depth, p.node), h: estimateHeight(p.node, p.depth) };
          minX = Math.min(minX, p.x); minY = Math.min(minY, p.y);
          maxX = Math.max(maxX, p.x + sz.w); maxY = Math.max(maxY, p.y + sz.h);
        }
        const W = window.innerWidth, H = window.innerHeight - 160;
        const fit = Math.min(W / (maxX - minX + 160), H / (maxY - minY + 80));
        if (fit >= 0.62) {
          rf.fitView({ padding: 0.2, maxZoom: 1.05, duration: 500 });
        } else {
          // Mapa grande: empezamos legibles junto a la raíz en vez de alejar hasta que no se lea
          const r = placed.find((p) => p.depth === 0);
          const z = 0.72;
          if (r) rf.setViewport({ x: W / 2 - (r.x + 140) * z, y: 80 + H / 2 - (r.y + 40) * z, zoom: z }, { duration: 500 });
        }
      });
    }
  }, [measureTick, rf]);

  useEffect(() => {
    const id = pendingFocus.current;
    if (!id) return;
    const p = placed.find((x) => x.node.id === id);
    if (!p) return;
    pendingFocus.current = null;
    const w = nodeWidth(p.depth, p.node);
    const screen = rf.flowToScreenPosition({ x: p.side === "left" ? p.x : p.x + w, y: p.y });
    const margin = 120;
    const inspectorW = inspectorOpen && selectedId ? 420 : 0;
    if (screen.x > window.innerWidth - margin - inspectorW || screen.y > window.innerHeight - margin || screen.y < margin || screen.x < margin) {
      rf.setCenter(p.x + w / 2 + inspectorW / 2 / rf.getZoom(), p.y + 30, { zoom: rf.getZoom(), duration: 450 });
    }
  }, [placed, rf, inspectorOpen, selectedId]);

  /* ───────── operaciones ───────── */
  const addChild = useCallback(
    (parentId: string) => {
      const n = newNode(parentId);
      update((prev) => prev.map((x) => (x.id === parentId && x.collapsed ? { ...x, collapsed: false } : x)).concat(n));
      setSelectedId(n.id);
      setSeed(null);
      typeAhead.current = "";
      setEditingId(n.id);
      pendingFocus.current = n.id;
    },
    [update],
  );

  const addSibling = useCallback(
    (id: string) => {
      const ref = byId.get(id);
      if (!ref) return;
      if (!ref.parentId) return addChild(id);
      const n = newNode(ref.parentId);
      update((prev) => {
        const i = prev.findIndex((x) => x.id === id);
        return [...prev.slice(0, i + 1), n, ...prev.slice(i + 1)];
      });
      setSelectedId(n.id);
      setSeed(null);
      setEditingId(n.id);
      pendingFocus.current = n.id;
    },
    [byId, update, addChild],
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
    },
    [byId, nodes, kids, update],
  );

  const commitTitle = useCallback(
    (id: string, text: string, after: AfterEdit) => {
      setEditingId(null);
      setSeed(null);
      const n = byId.get(id);
      if (n && n.title !== text) patchNode(id, { title: text }, `title-${id}`);
      if (after === "child") setTimeout(() => addChild(id), 0);
      if (after === "sibling") setTimeout(() => addSibling(id), 0);
    },
    [byId, patchNode, addChild, addSibling],
  );

  const toggleCollapse = useCallback(
    (id: string) => {
      const n = byId.get(id);
      if (!n) return;
      patchNode(id, { collapsed: !n.collapsed });
      if (!n.collapsed && selectedId && descendants(nodes, id).has(selectedId)) setSelectedId(id);
    },
    [byId, patchNode, selectedId, nodes],
  );

  const api: EditorApi = useMemo(
    () => ({
      editingId,
      dropId,
      seed,
      select: setSelectedId,
      startEdit: (id, s = null) => {
        setSelectedId(id);
        setSeed(s);
        setEditingId(id);
      },
      commitTitle,
      cancelEdit: () => {
        setEditingId(null);
        setSeed(null);
      },
      addChild,
      addSibling,
      toggleCollapse,
      play: setVideo,
      takeTypeAhead: () => {
        const t = typeAhead.current;
        typeAhead.current = "";
        return t;
      },
    }),
    [editingId, dropId, seed, commitTitle, addChild, addSibling, toggleCollapse],
  );

  /* ───────── arrastrar: reordenar o cambiar de padre ───────── */
  const dragStart = useRef<{ x: number; y: number } | null>(null);
  const onNodeDragStart: OnNodeDrag<HoloFlowNode> = useCallback((_, node) => {
    const p = placed.find((x) => x.node.id === node.id);
    dragStart.current = p ? { x: p.x, y: p.y } : { x: node.position.x, y: node.position.y };
    setSelectedId(node.id);
  }, [placed]);

  const onNodeDrag: OnNodeDrag<HoloFlowNode> = useCallback(
    (_, node) => {
      if (!dragStart.current) return;
      setDrag({ id: node.id, dx: node.position.x - dragStart.current.x, dy: node.position.y - dragStart.current.y });
      const blocked = descendants(nodes, node.id);
      const hit = rf
        .getIntersectingNodes(node)
        .filter((n) => n.id !== node.id && !blocked.has(n.id))
        .sort((a, b) => Math.abs(a.position.y - node.position.y) - Math.abs(b.position.y - node.position.y))[0];
      setDropId(hit?.id ?? null);
    },
    [rf, nodes],
  );

  const onNodeDragStop: OnNodeDrag<HoloFlowNode> = useCallback(
    (_, node) => {
      const target = dropId;
      const me = byId.get(node.id);
      setDrag(null);
      setDropId(null);
      dragStart.current = null;
      if (!me) return;
      if (target && target !== me.parentId) {
        update((prev) => {
          const without = prev.filter((x) => x.id !== me.id);
          return [...without.map((x) => (x.id === target ? { ...x, collapsed: false } : x)), { ...me, parentId: target }];
        });
        return;
      }
      // reordenar entre hermanos según la altura soltada
      const sibs = (kids.get(me.parentId) ?? []).filter((s) => s.id !== me.id);
      const yOf = (id: string) => placed.find((p) => p.node.id === id)?.y ?? 0;
      const before = sibs.find((s) => yOf(s.id) > node.position.y);
      update((prev) => {
        const without = prev.filter((x) => x.id !== me.id);
        const i = before ? without.findIndex((x) => x.id === before.id) : without.findIndex((x) => x.id === sibs[sibs.length - 1]?.id) + 1;
        if (i <= 0 && !before) return prev;
        const out = [...without.slice(0, i), me, ...without.slice(i)];
        return out.every((x, k) => x === prev[k]) ? prev : out;
      });
    },
    [dropId, byId, kids, placed, update],
  );

  /* ───────── teclado ───────── */
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const mod = e.metaKey || e.ctrlKey;
      if (mod && e.key.toLowerCase() === "z") {
        if (isTyping(e.target)) return;
        e.preventDefault();
        if (e.shiftKey) redo();
        else undo();
        return;
      }
      if (mod && e.key.toLowerCase() === "y") {
        if (isTyping(e.target)) return;
        e.preventDefault();
        redo();
        return;
      }
      if (editingId && !isTyping(e.target) && e.key.length === 1 && !mod) {
        e.preventDefault();
        typeAhead.current += e.key;
        return;
      }
      if (isTyping(e.target) || editingId || importing) return;
      if (e.key === "?") {
        e.preventDefault();
        setHelpOpen((v) => !v);
        return;
      }
      const sel = selectedId ? byId.get(selectedId) : null;

      if (!sel) {
        if (["ArrowRight", "ArrowLeft", "ArrowUp", "ArrowDown", "Enter", "Tab"].includes(e.key) && root) {
          e.preventDefault();
          setSelectedId(root.id);
        }
        return;
      }
      const siblings = kids.get(sel.parentId) ?? [];
      const idx = siblings.findIndex((s) => s.id === sel.id);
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
          if (!video) setSelectedId(null);
          break;
        case " ":
          e.preventDefault();
          if ((kids.get(sel.id)?.length ?? 0) > 0) toggleCollapse(sel.id);
          break;
        default:
          if (e.key.length === 1 && !mod && !e.altKey) {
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
  }, [selectedId, editingId, importing, byId, kids, root, addChild, addSibling, removeNode, toggleCollapse, undo, redo, api, video, placed]);

  /* ───────── export / import de rama ───────── */
  const download = () => {
    const md = exportMarkdown(nodes);
    const blob = new Blob([md], { type: "text/markdown;charset=utf-8" });
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = `${(root?.title || "esquema").replace(/[^\p{L}\p{N} _-]/gu, "").trim() || "esquema"}.md`;
    a.click();
    URL.revokeObjectURL(a.href);
  };

  const importBranch = (doc: { nodes: TreeNode[] }) => {
    const parentId = selectedId ?? root!.id;
    const remap = new Map(doc.nodes.map((n) => [n.id, uid()]));
    const docRoot = getRoot(doc.nodes);
    const fresh = doc.nodes.map((n) => ({
      ...n,
      id: remap.get(n.id)!,
      parentId: n.id === docRoot.id ? parentId : remap.get(n.parentId!)!,
    }));
    update((prev) => prev.map((x) => (x.id === parentId ? { ...x, collapsed: false } : x)).concat(fresh));
    setImporting(false);
    setSelectedId(fresh[0]?.id ?? null);
  };

  const sel = selectedId ? byId.get(selectedId) : null;

  return (
    <EditorCtx.Provider value={api}>
      <TopBar crumbs={[{ label: category.name, href: `/${category.id}` }, { label: root?.title || "Sin título" }]}>
        <span className="status-pill" role="status" aria-live="polite">
          <i className={`dot ${saveState === "saving" ? "saving" : saveState === "error" ? "error" : ""}`} />
          {saveState === "saving" ? "Guardando" : saveState === "error" ? "Sin guardar · reintenta" : "Guardado"}
        </span>
      </TopBar>

      <main className={`editor-root ${drag ? "" : ""}`} style={{ ["--accent" as string]: category.color }}>
        <ReactFlow<HoloFlowNode, HoloFlowEdge>
          nodes={flowNodes}
          edges={flowEdges}
          nodeTypes={nodeTypes}
          edgeTypes={edgeTypes}
          onNodesChange={onNodesChange}
          onNodeClick={(_, n) => {
            if (editingId && editingId !== n.id) setEditingId(null);
            setSelectedId(n.id);
          }}
          onPaneClick={() => {
            setSelectedId(null);
            setEditingId(null);
          }}
          onNodeDragStart={onNodeDragStart}
          onNodeDrag={onNodeDrag}
          onNodeDragStop={onNodeDragStop}
          nodesConnectable={false}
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
            style={{ width: 160, height: 100, marginRight: inspectorOpen && sel ? 430 : 16 }}
          />
          <Controls showInteractive={false} position="bottom-left" />
        </ReactFlow>
      </main>

      <div className="tool-dock hud-panel" role="toolbar" aria-label="Herramientas del esquema">
        <button className="btn icon ghost" disabled={!sel} onClick={() => sel && addChild(sel.id)} title="Añadir hijo (Tab)" aria-label="Añadir hijo">
          <Child />
        </button>
        <button className="btn icon ghost" disabled={!sel} onClick={() => sel && addSibling(sel.id)} title="Añadir hermano (Enter)" aria-label="Añadir hermano">
          <Sibling />
        </button>
        <button className="btn icon ghost danger" disabled={!sel || !sel.parentId} onClick={() => sel && removeNode(sel.id)} title="Eliminar (Supr)" aria-label="Eliminar nodo">
          <Trash />
        </button>
        <span className="divider" />
        <button className="btn icon ghost" disabled={!hist.past.length} onClick={undo} title="Deshacer (Ctrl+Z)" aria-label="Deshacer">
          <Undo />
        </button>
        <button className="btn icon ghost" disabled={!hist.future.length} onClick={redo} title="Rehacer (Ctrl+Shift+Z)" aria-label="Rehacer">
          <Redo />
        </button>
        <button className="btn icon ghost" onClick={() => rf.fitView({ padding: 0.25, duration: 500, maxZoom: 1.1 })} title="Encuadrar todo" aria-label="Encuadrar todo">
          <Center />
        </button>
        <span className="divider" />
        <button className="btn icon ghost" onClick={() => setImporting(true)} title="Importar una rama desde .xmind o .md" aria-label="Importar una rama desde XMind">
          <Upload />
        </button>
        <button className="btn icon ghost" onClick={download} title="Descargar .md (XMind)" aria-label="Descargar Markdown">
          <Download />
        </button>
        <button
          className="btn icon ghost"
          aria-pressed={inspectorOpen}
          onClick={() => setInspectorOpen((v) => !v)}
          title="Panel de detalles"
          aria-label="Mostrar u ocultar el panel de detalles"
        >
          <Panel />
        </button>
        <button className="btn ghost" onClick={() => setHelpOpen(true)} aria-label="Ver atajos y ayuda">
          ?
        </button>
        <span className="kbd-hint">
          <kbd>Tab</kbd> hijo <kbd>Enter</kbd> debajo <kbd>Espacio</kbd> plegar
        </span>
      </div>

      <AnimatePresence>
        {inspectorOpen && sel && (
          <Inspector
            key="inspector"
            node={sel}
            isRoot={!sel.parentId}
            description={description}
            onDescription={setDescription}
            onChange={(patch, key) => patchNode(sel.id, patch, key)}
            onPlay={setVideo}
            onDelete={() => removeNode(sel.id)}
            onClose={() => setInspectorOpen(false)}
          />
        )}
      </AnimatePresence>

      <AnimatePresence>{video && <Player key={video.id} video={video} onClose={() => setVideo(null)} />}</AnimatePresence>

      {saveError && (
        <div className="toast hud-panel is-error" role="alert">
          {saveError}
        </div>
      )}

      {helpOpen && (
        <div className="modal-back" onMouseDown={(e) => e.target === e.currentTarget && setHelpOpen(false)} onKeyDown={(e) => e.key === "Escape" && setHelpOpen(false)}>
          <div className="modal help hud-panel" role="dialog" aria-modal="true" aria-labelledby="help-title">
            <h2 id="help-title">Cómo se usa</h2>
            <h3>Con teclado</h3>
            <dl>
              <dt><kbd>Tab</kbd></dt><dd>Crear un nodo dentro del seleccionado</dd>
              <dt><kbd>Enter</kbd></dt><dd>Crear un nodo debajo (o terminar de escribir)</dd>
              <dt>Escribir</dt><dd>Con un nodo seleccionado, empiezas a escribir su título</dd>
              <dt><kbd>F2</kbd> o doble clic</dt><dd>Editar el título</dd>
              <dt>Flechas</dt><dd>Moverte por el esquema</dd>
              <dt><kbd>Espacio</kbd></dt><dd>Plegar o desplegar una rama</dd>
              <dt><kbd>Supr</kbd></dt><dd>Borrar el nodo y lo que cuelga de él</dd>
              <dt><kbd>Ctrl</kbd> + <kbd>Z</kbd></dt><dd>Deshacer (con <kbd>Mayús</kbd>, rehacer)</dd>
            </dl>
            <h3>Con ratón o en el móvil</h3>
            <dl>
              <dt>+ a la derecha</dt><dd>Añade un nodo dentro</dd>
              <dt>+ debajo</dt><dd>Añade un nodo al mismo nivel</dd>
              <dt>Arrastrar</dt><dd>Suéltalo sobre otro nodo para moverlo dentro, o arriba/abajo para reordenar</dd>
              <dt>Panel derecho</dt><dd>Título, tipo, notas y vídeos con su minuto</dd>
            </dl>
            <p>Escribe las notas como lista (una línea por paso empezando con «-») y se verán numeradas en el nodo.</p>
            <div className="modal-actions">
              <button className="btn primary" onClick={() => setHelpOpen(false)} autoFocus>
                Entendido
              </button>
            </div>
          </div>
        </div>
      )}

      {importing && (
        <ImportModal multiple={false} onClose={() => setImporting(false)} onImport={(docs) => docs[0] && importBranch(docs[0])} />
      )}
    </EditorCtx.Provider>
  );
}

export default function Editor({ schema }: { schema: Schema }) {
  return (
    <ReactFlowProvider>
      <EditorInner schema={schema} />
    </ReactFlowProvider>
  );
}
