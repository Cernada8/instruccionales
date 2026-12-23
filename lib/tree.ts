import type { NodeTag, SchemaDoc, TreeNode, VideoLink } from "./types";
import { formatTime, parseTime, parseVideo, safeUrl } from "./video";

export const LIMITS = { title: 300, notes: 5000, videos: 30, nodes: 3000, links: 20, description: 2000 } as const;

export const uid = () =>
  (typeof crypto !== "undefined" && "randomUUID" in crypto
    ? crypto.randomUUID()
    : Math.random().toString(36).slice(2) + Date.now().toString(36)
  ).slice(0, 12);

export const newNode = (parentId: string | null, title = ""): TreeNode => ({
  id: uid(),
  parentId,
  title,
  notes: "",
  tag: "none",
  videos: [],
});

export function childrenMap(nodes: TreeNode[]) {
  const map = new Map<string | null, TreeNode[]>();
  for (const n of nodes) {
    const arr = map.get(n.parentId) ?? [];
    arr.push(n);
    map.set(n.parentId, arr);
  }
  return map;
}

export function getRoot(nodes: TreeNode[]) {
  return nodes.find((n) => n.parentId === null) ?? nodes[0];
}

export function descendants(nodes: TreeNode[], id: string): Set<string> {
  const map = childrenMap(nodes);
  const out = new Set<string>();
  const walk = (pid: string) => {
    for (const c of map.get(pid) ?? []) {
      out.add(c.id);
      walk(c.id);
    }
  };
  walk(id);
  return out;
}

export function depthOf(nodes: TreeNode[], id: string) {
  const byId = new Map(nodes.map((n) => [n.id, n]));
  let d = 0;
  let cur = byId.get(id);
  while (cur?.parentId) {
    d++;
    cur = byId.get(cur.parentId);
  }
  return d;
}

/* ───────────────────────── layout (logic chart, izquierda → derecha) ───────────────────────── */

export interface Size {
  w: number;
  h: number;
}
const STEP_LINE = /^\s*(?:[-*•·]|\d+[.)])\s+/;
/** Notas escritas como lista ("- paso") → se muestran como pasos numerados dentro del nodo */
export const isStepList = (text: string) => text.split("\n").filter((l) => STEP_LINE.test(l)).length >= 2;
export function stepsOf(text: string): string[] {
  return text
    .split("\n")
    .map((l) => l.trim())
    .filter(Boolean)
    .map((l) => l.replace(STEP_LINE, "").replace(/\*\*(.+?)\*\*/g, "$1").trim());
}

export type Side = "root" | "right" | "left";
export interface Placed {
  node: TreeNode;
  x: number;
  y: number;
  depth: number;
  side: Side;
  hiddenChildren: number;
}

export const H_GAP = 100;
export const V_GAP = 22;

export function nodeWidth(depth: number, n?: TreeNode) {
  if (n && isStepList(n.notes)) return 340;
  // los títulos que son frases enteras necesitan más ancho para leerse sin cortar
  return depth === 0 || (n && n.title.length > 70) ? 320 : depth === 1 ? 260 : 240;
}

/** Altura estimada antes de que el DOM la mida. */
export function estimateHeight(n: TreeNode, depth: number) {
  const w = nodeWidth(depth, n) - 32;
  const charW = depth === 0 ? 11 : 8;
  const lines = Math.min(9, Math.max(1, Math.ceil(((n.title.length || 8) * charW) / w)));
  let h = 26 + lines * (depth === 0 ? 26 : 20);
  if (n.notes && isStepList(n.notes)) {
    const steps = stepsOf(n.notes).slice(0, 12);
    h += 12 + steps.reduce((a, st) => a + 18 * Math.max(1, Math.ceil((st.length * 7.2) / (w - 26))), 0) + steps.length * 4;
  } else if (n.notes) h += 22;
  if (n.videos.length) h += 10 + Math.min(n.videos.length, 3) * 30;
  return h;
}

/**
 * Mapa mental equilibrado: la raíz en el centro y sus ramas repartidas a derecha
 * e izquierda según la altura que ocupa cada una (como XMind). Así el mapa crece
 * a lo ancho en vez de a lo alto.
 */
export function layoutTree(nodes: TreeNode[], measured: Map<string, Size>): Placed[] {
  const root = getRoot(nodes);
  if (!root) return [];
  const map = childrenMap(nodes);
  const sizeOf = (n: TreeNode, d: number): Size => measured.get(n.id) ?? { w: nodeWidth(d, n), h: estimateHeight(n, d) };

  const subtreeH = new Map<string, number>();
  const measure = (n: TreeNode, d: number): number => {
    const kids = n.collapsed ? [] : map.get(n.id) ?? [];
    const own = sizeOf(n, d).h;
    if (!kids.length) {
      subtreeH.set(n.id, own);
      return own;
    }
    const sum = kids.reduce((a, k) => a + measure(k, d + 1), 0) + V_GAP * (kids.length - 1);
    const h = Math.max(own, sum);
    subtreeH.set(n.id, h);
    return h;
  };
  measure(root, 0);

  const out: Placed[] = [];
  const stackH = (list: TreeNode[]) => list.reduce((a, k) => a + subtreeH.get(k.id)!, 0) + V_GAP * Math.max(0, list.length - 1);

  // x = borde izquierdo del nodo. En el lado izquierdo los hijos se colocan hacia -x.
  const place = (n: TreeNode, d: number, x: number, top: number, side: Side) => {
    const size = sizeOf(n, d);
    const h = subtreeH.get(n.id)!;
    const y = top + h / 2 - size.h / 2;
    out.push({ node: n, x, y, depth: d, side, hiddenChildren: n.collapsed ? descendantsFrom(map, n.id) : 0 });
    if (n.collapsed) return;
    const kids = map.get(n.id) ?? [];
    let cursor = top + h / 2 - stackH(kids) / 2;
    for (const k of kids) {
      const kw = sizeOf(k, d + 1).w;
      const kx = side === "left" ? x - H_GAP - kw : x + size.w + H_GAP;
      place(k, d + 1, kx, cursor, side);
      cursor += subtreeH.get(k.id)! + V_GAP;
    }
  };

  // Raíz y reparto de sus ramas entre los dos lados
  const rootSize = sizeOf(root, 0);
  const kids = root.collapsed ? [] : map.get(root.id) ?? [];
  const sides = kids.every((k) => k.side) ? null : splitSides(kids, (k) => subtreeH.get(k.id)! + V_GAP);
  const isLeft = (k: TreeNode, i: number) => (sides ? sides[i] : k.side) === "l";
  const right = kids.filter((k, i) => !isLeft(k, i));
  const left = kids.filter(isLeft);
  const blockH = Math.max(rootSize.h, stackH(right), stackH(left));
  const rootY = blockH / 2 - rootSize.h / 2;
  out.push({ node: root, x: 0, y: rootY, depth: 0, side: "root", hiddenChildren: root.collapsed ? descendantsFrom(map, root.id) : 0 });
  const center = rootY + rootSize.h / 2;
  let cursor = center - stackH(right) / 2;
  for (const k of right) {
    place(k, 1, rootSize.w + H_GAP, cursor, "right");
    cursor += subtreeH.get(k.id)! + V_GAP;
  }
  cursor = center - stackH(left) / 2;
  for (const k of left) {
    place(k, 1, -H_GAP - sizeOf(k, 1).w, cursor, "left");
    cursor += subtreeH.get(k.id)! + V_GAP;
  }
  return out;
}

/** Reparto inicial: las dos columnas quedan lo más parecidas posible y la primera rama va a la derecha. */
function splitSides(kids: TreeNode[], height: (n: TreeNode) => number): ("l" | "r")[] {
  if (kids.length < 2) return kids.map(() => "r");
  const hs = kids.map(height);
  let bestMask = 0;
  if (kids.length <= 14) {
    let best = Infinity;
    const full = 1 << kids.length;
    for (let mask = 1; mask < full - 1; mask += 2) {
      let r = 0, l = 0;
      for (let i = 0; i < kids.length; i++) (mask >> i) & 1 ? (r += hs[i]) : (l += hs[i]);
      const score = Math.max(r, l) + Math.abs(r - l) * 0.01;
      if (score < best - 0.5) {
        best = score;
        bestMask = mask;
      }
    }
    return kids.map((_, i) => ((bestMask >> i) & 1 ? "r" : "l"));
  }
  const out: ("l" | "r")[] = kids.map(() => "l");
  let r = 0, l = 0;
  kids.map((_, i) => i).sort((x, y) => hs[y] - hs[x]).forEach((i) => {
    if (r <= l) { r += hs[i]; out[i] = "r"; } else l += hs[i];
  });
  return out;
}

export const COLORS = 8;
/**
 * Cada rama principal se queda para siempre con su lado y su color. Aquí solo se reparten
 * las que aún no los tienen; las demás no se mueven, salvo que un lado se quede vacío.
 */
export function settleBranches(nodes: TreeNode[], opts: { rebalance?: Map<string, Size> } = {}): TreeNode[] {
  const root = getRoot(nodes);
  if (!root) return nodes;
  const map = childrenMap(nodes);
  const kids = map.get(root.id) ?? [];
  const height = (n: TreeNode, d = 1): number => {
    const ch = n.collapsed ? [] : map.get(n.id) ?? [];
    return Math.max(opts.rebalance?.get(n.id)?.h ?? estimateHeight(n, d), ch.reduce((a, k) => a + height(k, d + 1), 0) + V_GAP * Math.max(0, ch.length - 1));
  };
  const side = new Map<string, "l" | "r">();
  if (opts.rebalance || kids.every((k) => !k.side)) splitSides(kids, (k) => height(k) + V_GAP).forEach((v, i) => side.set(kids[i].id, v));
  else {
    kids.forEach((k) => k.side && side.set(k.id, k.side));
    const sum = (v: "l" | "r") => kids.reduce((a, k) => a + (side.get(k.id) === v ? height(k) + V_GAP : 0), 0);
    kids.forEach((k) => side.has(k.id) || side.set(k.id, sum("r") <= sum("l") ? "r" : "l"));
    if (kids.length > 1 && new Set(side.values()).size === 1) side.set(kids[kids.length - 1].id, side.get(kids[0].id) === "r" ? "l" : "r");
  }
  const used = Array.from({ length: COLORS }, (_, c) => kids.filter((k) => k.color === c).length);
  const color = new Map<string, number>();
  for (const k of kids) {
    let c = k.color ?? -1;
    if (c < 0) used[(c = used.indexOf(Math.min(...used)))]++;
    color.set(k.id, c);
  }
  let changed = false;
  const out = nodes.map((n) => {
    const s = side.get(n.id), c = color.get(n.id);
    if (n.side === s && n.color === c) return n;
    changed = true;
    const { side: _s, color: _c, ...rest } = n;
    return s ? { ...rest, side: s, color: c } : rest;
  });
  return changed ? out : nodes;
}

/** Lo que se ve de un nodo: "Opción 2" no dice nada, así que se añade su primer paso. */
export const isGeneric = (n: Pick<TreeNode, "title">) => /^(opci[oó]n \d+|sin t[ií]tulo)?$/i.test(n.title.trim());
export function labelOf(n: Pick<TreeNode, "title" | "notes">): string {
  const title = n.title.trim() || "Sin título";
  const first = isGeneric(n) ? stepsOf(n.notes)[0] : undefined;
  return first ? `${title}: ${first}` : title;
}

function descendantsFrom(map: Map<string | null, TreeNode[]>, id: string): number {
  let c = 0;
  for (const k of map.get(id) ?? []) c += 1 + descendantsFrom(map, k.id);
  return c;
}

/* ───────────────────────── Markdown (XMind) import / export ───────────────────────── */

const LINK_RE = /\[([^\]]*)\]\((https?:\/\/[^)\s]+)\)|(https?:\/\/[^\s)>\]]+)/g;
const TIME_RE = /(?:\(|\[|@|\bmin\.?\s*|\bminuto\s*)(\d{1,2}:\d{2}(?::\d{2})?)\)?\]?/i;
const VIDEO_WORD_RE = /^(v[ií]deo|video|link|enlace|ver|clip)\b[:\s-]*/i;

function detectTag(text: string, ordered: boolean): { tag: NodeTag; text: string } {
  const rules: [RegExp, NodeTag][] = [
    [/^(⚠️?|❌|error( común)?:|errores?:|no hacer:)\s*/i, "error"],
    [/^(🔑|⭐|clave:|detalle( clave)?:|key:)\s*/i, "clave"],
    [/^(🔁|contra:|counter:|contraataque:)\s*/i, "contra"],
    [/^👣\s*/u, "paso"],
    [/^(paso\s*\d+[:.)-]?)\s*/i, "paso"],
  ];
  let found: NodeTag | null = null;
  let t = text;
  for (let pass = 0; pass < 2; pass++) {
    for (const [re, tag] of rules) {
      if (re.test(t)) {
        found = found ?? tag;
        if (tag !== "paso" || t.startsWith("👣")) t = t.replace(re, "");
        break;
      }
    }
  }
  return { tag: found ?? (ordered ? "paso" : "none"), text: t.trim() };
}

function extractLinks(text: string): { rest: string; videos: VideoLink[] } {
  const videos: VideoLink[] = [];
  const timeMatch = text.match(TIME_RE);
  const lineStart = timeMatch ? parseTime(timeMatch[1]) : 0;
  const rest = text.replace(LINK_RE, (_m, label: string | undefined, url1: string | undefined, url2: string | undefined) => {
    const url = safeUrl(url1 || url2);
    if (!url) return "";
    const p = parseVideo(url);
    if (videos.length >= LIMITS.videos) return "";
    videos.push({
      id: uid(),
      url,
      label: (label || "").replace(/^▶\s*/, "").replace(/^v[ií]deo$/i, "").trim().slice(0, LIMITS.title),
      start: p.start || lineStart,
    });
    return "";
  });
  let cleaned = rest;
  if (videos.length && timeMatch) cleaned = cleaned.replace(timeMatch[0], "");
  cleaned = cleaned.replace(/\*\*|__|`/g, "").replace(/\s{2,}/g, " ").replace(/[\s:–-]+$/, "").trim();
  return { rest: cleaned, videos };
}

export function importMarkdown(md: string, fallbackTitle = "Esquema importado"): { title: string; nodes: TreeNode[] } {
  const lines = md.replace(/\r/g, "").split("\n");
  const nodes: TreeNode[] = [];
  const stack: TreeNode[] = []; // stack[d] = último nodo a profundidad d
  let headingDepth = -1;
  let last: TreeNode | null = null;
  let root: TreeNode | null = null;
  let inFence = false;

  const push = (depth: number, raw: string, ordered: boolean) => {
    const { rest, videos } = extractLinks(raw);
    const isVideoOnly = videos.length > 0 && (rest === "" || VIDEO_WORD_RE.test(rest) && rest.replace(VIDEO_WORD_RE, "").length < 40);
    if (isVideoOnly && last) {
      const label = rest.replace(VIDEO_WORD_RE, "").trim();
      videos.forEach((v) => (v.label = v.label || label));
      // vídeo suelto bajo un nodo: se adjunta al nodo de contexto
      const ctx = stack[Math.min(depth - 1, stack.length - 1)] ?? last;
      ctx.videos.push(...videos);
      return;
    }
    if (!root) {
      const asRoot = depth === 0;
      root = { ...newNode(null, (asRoot && rest) || fallbackTitle), videos: asRoot ? videos : [] };
      nodes.push(root);
      stack[0] = root;
      last = root;
      if (asRoot) return;
      depth = 1;
    }
    const d = Math.max(1, Math.min(depth, stack.length));
    const parent = stack[d - 1] ?? root;
    const { tag, text } = detectTag(rest, ordered);
    const n: TreeNode = { ...newNode(parent.id, text || "Sin título"), tag, videos };
    nodes.push(n);
    stack[d] = n;
    stack.length = d + 1;
    last = n;
  };

  for (const line of lines) {
    if (/^\s*```/.test(line)) {
      inFence = !inFence;
      continue;
    }
    if (inFence || !line.trim() || /^\s*(---|\*\*\*)\s*$/.test(line)) continue;
    const h = line.match(/^(#{1,6})\s+(.*)$/);
    if (h) {
      const lvl = h[1].length - 1;
      headingDepth = root ? Math.max(1, lvl) : 0;
      push(root ? headingDepth : 0, h[2].trim(), false);
      continue;
    }
    const li = line.match(/^(\s*)([-*+]|\d+[.)])\s+(.*)$/);
    if (li) {
      const indent = li[1].replace(/\t/g, "  ").length;
      const base = Math.max(1, headingDepth + 1);
      push(base + Math.floor(indent / 2), li[3].trim(), /\d/.test(li[2]));
      continue;
    }
    // texto suelto → notas del último nodo (o vídeo si es solo un enlace)
    const { rest, videos } = extractLinks(line.trim().replace(/^>\s*/, ""));
    const L = last as TreeNode | null;
    if (!L) {
      push(0, line.trim(), false);
      continue;
    }
    if (videos.length) L.videos.push(...videos.map((v) => ({ ...v, label: v.label || rest.replace(VIDEO_WORD_RE, "") })));
    if (rest && !(videos.length && VIDEO_WORD_RE.test(rest))) L.notes = L.notes ? `${L.notes}\n${rest}` : rest;
  }

  if (!root) {
    root = newNode(null, fallbackTitle);
    nodes.push(root);
  }
  const clean = nodes.slice(0, LIMITS.nodes).map(sanitizeNode);
  const ids = new Set(clean.map((n) => n.id));
  const safe = clean.filter((n) => n.parentId === null || ids.has(n.parentId));
  return { title: (root as TreeNode).title.slice(0, LIMITS.title), nodes: safe };
}

const videoMd = (v: VideoLink) => {
  const t = v.start ? ` (${formatTime(v.start)})` : "";
  const url = v.url.replace(/\(/g, "%28").replace(/\)/g, "%29");
  return `[▶ ${v.label.replace(/[[\]]/g, "") || "Vídeo"}](${url})${t}`;
};
/** Las notas van como cita: si no, una lista de pasos se reimportaría como nodos sueltos. */
const quote = (notes: string, ind = "") => notes.split("\n").filter((l) => l.trim()).map((l) => `${ind}> ${l}`);

export function exportMarkdown(nodes: TreeNode[]): string {
  const root = getRoot(nodes);
  return root ? exportBranch(nodes, root.id) : "";
}

/** Una rama suelta: es lo que se copia al portapapeles con Ctrl+C. */
export function exportBranch(nodes: TreeNode[], id: string): string {
  const map = childrenMap(nodes);
  const root = nodes.find((n) => n.id === id);
  if (!root) return "";
  const out: string[] = [];
  const tagPrefix: Record<NodeTag, string> = { none: "", paso: "👣 ", clave: "🔑 ", error: "⚠️ ", contra: "🔁 " };
  const walk = (n: TreeNode, d: number) => {
    const title = tagPrefix[n.tag] + n.title;
    if (d <= 2) {
      out.push("", `${"#".repeat(d + 1)} ${title}`);
      if (n.notes) out.push(...quote(n.notes));
      n.videos.forEach((v) => out.push(`- ${videoMd(v)}`));
    } else {
      const ind = "  ".repeat(d - 3);
      const vids = n.videos.map((v) => " " + videoMd(v)).join("");
      out.push(`${ind}- ${title}${vids}`);
      if (n.notes) out.push(...quote(n.notes, `${ind}  `));
    }
    for (const c of map.get(n.id) ?? []) walk(c, d + 1);
  };
  walk(root, 0);
  return out.join("\n").trim() + "\n";
}

/** Recorta y normaliza un nodo antes de guardarlo (la base de datos también limita tamaños). */
export function sanitizeNode(n: TreeNode): TreeNode {
  const tags = ["none", "paso", "clave", "error", "contra"] as const;
  const links = (Array.isArray(n.links) ? n.links : [])
    .filter((l) => UUID.test(String(l?.schemaId)) && l.nodeId)
    .slice(0, LIMITS.links)
    .map((l) => ({ schemaId: String(l.schemaId), nodeId: String(l.nodeId).slice(0, 40), title: String(l.title ?? "").slice(0, LIMITS.title) }));
  return {
    id: String(n.id).slice(0, 40),
    parentId: n.parentId === null ? null : String(n.parentId).slice(0, 40),
    title: String(n.title ?? "").slice(0, LIMITS.title),
    notes: String(n.notes ?? "").slice(0, LIMITS.notes),
    tag: (tags as readonly string[]).includes(n.tag) ? n.tag : "none",
    collapsed: Boolean(n.collapsed) || undefined,
    videos: (Array.isArray(n.videos) ? n.videos : [])
      .map((v) => ({ ...v, url: safeUrl(v.url) ?? "" }))
      .filter((v) => v.url)
      .slice(0, LIMITS.videos)
      .map((v) => ({
        id: String(v.id).slice(0, 40),
        url: v.url,
        label: String(v.label ?? "").slice(0, LIMITS.title),
        start: clampTime(v.start),
        ...(clampTime(v.end) > clampTime(v.start) ? { end: clampTime(v.end) } : {}),
      })),
    ...(links.length ? { links } : {}),
    ...(n.side === "l" || n.side === "r" ? { side: n.side } : {}),
    ...(Number.isInteger(n.color) && n.color! >= 0 && n.color! < COLORS ? { color: n.color } : {}),
  };
}

const clampTime = (t: unknown) => Math.max(0, Math.min(172800, Math.floor(Number(t) || 0)));
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** Mismo contenido, sin importar el orden de las claves (Postgres las reordena en jsonb). */
export const sameDoc = (a: SchemaDoc, b: SchemaDoc) =>
  a.title === b.title && a.description === b.description && JSON.stringify(a.nodes.map(sanitizeNode)) === JSON.stringify(b.nodes.map(sanitizeNode));

export function cleanDoc(d: SchemaDoc): SchemaDoc {
  return {
    title: d.title.slice(0, LIMITS.title) || "Sin título",
    description: d.description.slice(0, LIMITS.description),
    nodes: d.nodes.slice(0, LIMITS.nodes).map(sanitizeNode),
  };
}

/** Copia con ids nuevos; `parentId` es de dónde colgará la raíz de la copia. */
export function cloneBranch(nodes: TreeNode[], rootId: string, parentId: string | null): TreeNode[] {
  const ids = descendants(nodes, rootId).add(rootId);
  const remap = new Map([...ids].map((id) => [id, uid()]));
  return nodes
    .filter((n) => ids.has(n.id))
    .map(({ side: _s, color: _c, ...n }) => ({ ...n, id: remap.get(n.id)!, parentId: n.id === rootId ? parentId : remap.get(n.parentId!)!, videos: n.videos.map((v) => ({ ...v, id: uid() })) }));
}

/** Mueve un nodo un puesto arriba (-1) o abajo (+1) entre sus hermanos. */
export function moveAmongSiblings(nodes: TreeNode[], id: string, dir: -1 | 1): TreeNode[] {
  const me = nodes.find((n) => n.id === id);
  if (!me?.parentId) return nodes;
  const sibs = nodes.filter((n) => n.parentId === me.parentId && n.side === me.side);
  const other = sibs[sibs.indexOf(me) + dir];
  if (!other) return nodes;
  return nodes.map((n) => (n === me ? other : n === other ? me : n));
}

/** Coloca un nodo (con su rama) dentro, antes o después de otro. */
export function moveNode(nodes: TreeNode[], id: string, target: string, where: "in" | "before" | "after"): TreeNode[] {
  const me = nodes.find((n) => n.id === id);
  const t = nodes.find((n) => n.id === target);
  if (!me?.parentId || !t || t.id === id || descendants(nodes, id).has(target)) return nodes;
  if (where === "in" || !t.parentId) {
    if (me.parentId === t.id) return nodes;
    return [...nodes.filter((n) => n.id !== id).map((n) => (n.id === target && n.collapsed ? { ...n, collapsed: false } : n)), { ...me, parentId: t.id, side: undefined, color: undefined }];
  }
  const moved: TreeNode = { ...me, parentId: t.parentId, side: t.side, color: me.parentId === t.parentId ? me.color : undefined };
  const rest = nodes.filter((n) => n.id !== id);
  const i = rest.findIndex((n) => n.id === target) + (where === "after" ? 1 : 0);
  const out = [...rest.slice(0, i), moved, ...rest.slice(i)];
  const order = (l: TreeNode[]) => l.filter((n) => n.parentId === t.parentId).map((n) => n.id + n.side).join();
  return order(out) === order(nodes) ? nodes : out;
}

export function pathOf(byId: Map<string, TreeNode>, id: string): TreeNode[] {
  const out: TreeNode[] = [];
  let cur = byId.get(id);
  while (cur?.parentId && out.length < 200) {
    cur = byId.get(cur.parentId);
    if (cur) out.unshift(cur);
  }
  return out;
}
