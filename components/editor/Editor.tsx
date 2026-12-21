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
import { getCategory, tagColor } from "@/lib/categories";
import { saveSchema } from "@/lib/repo";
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
  const [editingId, setEditingId] = useState<string | null>(null);
  const [seed, setSeed] = useState<string | null>(null);
  const [dropId, setDropId] = useState<string | null>(null);
  const [drag, setDrag] = useState<{ id: string; dx: number; dy: number } | null>(null);
  const [inspectorOpen, setInspectorOpen] = useState(true);
  const [video, setVideo] = useState<VideoLink | null>(null);
  const [importing, setImporting] = useState(false);
  const [saveState, setSaveState] = useState<"saved" | "saving" | "error">("saved");
  const [measureTick, setMeasureTick] = useState(0);
  const measured = useRef(new Map<string, Size>());
  const pendingFocus = useRef<string | null>(null);
  const firstFit = useRef(false);
  const typeAhead = useRef("");

  const root = getRoot(nodes);
  const byId = useMemo(() => new Map(nodes.map((n) => [n.id, n])), [nodes]);
  const kids = useMemo(() => childrenMap(nodes), [nodes]);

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
      } catch {
        setSaveState("error");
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

  const flowNodes: HoloFlowNode[] = useMemo(
    () =>
      placed.map((p) => {
        const moving = dragSet?.has(p.node.id);
        const m = measured.current.get(p.node.id);
        return {
          // estimación inicial: así React Flow pinta el nodo nuevo al instante (sin esperar a medirlo)
          measured: m ? { width: m.w, height: m.h } : { width: nodeWidth(p.depth), height: estimateHeight(p.node, p.depth) },
          id: p.node.id,
          type: "holo",
          position: { x: p.x + (moving ? drag!.dx : 0), y: p.y + (moving ? drag!.dy : 0) },
          data: { node: p.node, depth: p.depth, childCount: kids.get(p.node.id)?.length ?? 0, hiddenChildren: p.hiddenChildren, accent: category.color },
          selected: p.node.id === selectedId,
          draggable: p.depth > 0 && editingId !== p.node.id,
          className: moving ? "dragging" : undefined,
          style: { width: nodeWidth(p.depth) },
          zIndex: moving ? 10 : 0,
        };
      }),
    [placed, dragSet, drag, kids, selectedId, editingId, category.color],
  );

  const flowEdges: HoloFlowEdge[] = useMemo(
    () =>
      placed
        .filter((p) => p.node.parentId)
        .map((p) => ({
          id: `e-${p.node.id}`,
          source: p.node.parentId!,
          target: p.node.id,
          type: "holo",
          data: { color: p.node.tag !== "none" ? tagColor(p.node.tag) : p.depth === 1 ? category.color : "#3f8fb3", depth: p.depth },
        })),
    [placed, category.color],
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
      requestAnimationFrame(() => rf.fitView({ padding: 0.25, maxZoom: 1.1, duration: 600 }));
    }
  }, [measureTick, rf]);

  useEffect(() => {
    const id = pendingFocus.current;
    if (!id) return;
    const p = placed.find((x) => x.node.id === id);
    if (!p) return;
    pendingFocus.current = null;
    const w = nodeWidth(p.depth);
    const screen = rf.flowToScreenPosition({ x: p.x + w, y: p.y });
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
      toggleCollapse,
      play: setVideo,
      takeTypeAhead: () => {
        const t = typeAhead.current;
        typeAhead.current = "";
        return t;
      },
    }),
    [editingId, dropId, seed, commitTitle, addChild, toggleCollapse],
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
          e.preventDefault();
          if (sel.parentId) setSelectedId(sel.parentId);
          break;
        case "ArrowRight": {
          e.preventDefault();
          const first = kids.get(sel.id)?.[0];
          if (sel.collapsed) toggleCollapse(sel.id);
          else if (first) setSelectedId(first.id);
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
        const target =
          e.key === "ArrowLeft" ? sel.parentId : e.key === "ArrowRight" ? kids.get(sel.id)?.[0]?.id : siblings[idx + (e.key === "ArrowUp" ? -1 : 1)]?.id;
        if (target) pendingFocus.current = target;
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [selectedId, editingId, importing, byId, kids, root, addChild, addSibling, removeNode, toggleCollapse, undo, redo, api, video]);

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
          onlyRenderVisibleElements={nodes.length > 250}
        >
          <Background variant={BackgroundVariant.Dots} gap={26} size={1.2} color="#1c5573" />
          <MiniMap
            pannable
            zoomable
            position="bottom-right"
            nodeColor={(n) => (n.id === selectedId ? category.color : "#2a6e8f")}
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
        <button className="btn icon ghost" onClick={() => setImporting(true)} title="Importar rama desde .md" aria-label="Importar rama desde Markdown">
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
        <span className="kbd-hint">
          <kbd>Tab</kbd> hijo <kbd>Enter</kbd> hermano <kbd>Espacio</kbd> plegar · escribe para editar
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
