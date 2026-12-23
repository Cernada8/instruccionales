"use client";
import { strFromU8, strToU8, unzipSync, zipSync } from "fflate";
import type { NodeTag, TreeNode, VideoLink } from "./types";
import { TAGS } from "./categories";
import { childrenMap, getRoot, isStepList, LIMITS, newNode, sanitizeNode, stepsOf, uid } from "./tree";
import { parseVideo, safeUrl, urlAt } from "./video";

/** Máximo que aceptamos al descomprimir (evita "zip bombs"). */
const MAX_FILE = 25 * 1024 * 1024;
const MAX_UNZIPPED = 30 * 1024 * 1024;

interface XTopic {
  title?: string;
  href?: string;
  notes?: { plain?: { content?: string } };
  labels?: string[];
  children?: { attached?: XTopic[]; detached?: XTopic[] };
}

const VIDEO_TITLE = /^\s*(v[ií]deo|video|link|enlace|ver|clip|▶)\s*\d*\s*$/i;

function videoFrom(t: XTopic, label = ""): VideoLink | null {
  const url = safeUrl(t.href);
  if (!url) return null;
  return { id: uid(), url, label: label.slice(0, LIMITS.title), start: parseVideo(url).start };
}

function convert(rootTopic: XTopic, fallbackTitle: string): TreeNode[] {
  const out: TreeNode[] = [];

  const visit = (t: XTopic, parent: TreeNode | null, optionIndex: number): void => {
    if (out.length >= LIMITS.nodes) return;
    const raw = (t.title ?? "").replace(/\r/g, "").trim();
    const kids = [...(t.children?.attached ?? []), ...(t.children?.detached ?? [])];

    // Un tema "VIDEO" con enlace y sin hijos se pega como vídeo a su padre
    if (parent && t.href && kids.length === 0 && (raw === "" || VIDEO_TITLE.test(raw) || raw.startsWith("▶"))) {
      const v = videoFrom(t, VIDEO_TITLE.test(raw) ? "" : raw.replace(/^▶\s*/, ""));
      if (v && parent.videos.length < LIMITS.videos) parent.videos.push(v);
      return;
    }

    const node = newNode(parent?.id ?? null);
    if (isStepList(raw)) {
      node.title = parent ? `Opción ${optionIndex}` : fallbackTitle;
      node.notes = stepsOf(raw).map((s) => `- ${s}`).join("\n");
    } else {
      const [first, ...rest] = raw.split("\n");
      node.title = (first || (parent ? "Sin título" : fallbackTitle)).trim();
      const extra = rest.join("\n").trim();
      if (extra) node.notes = extra;
    }
    const plain = t.notes?.plain?.content?.trim();
    if (plain) node.notes = node.notes ? `${node.notes}\n${plain}` : plain;
    if (t.href) {
      const v = videoFrom(t);
      if (v) node.videos.push(v);
    }
    const label = TAGS.find((x) => x.id !== "none" && t.labels?.includes(x.label));
    if (label) node.tag = label.id as NodeTag;
    out.push(node);

    let opt = 0;
    for (const k of kids) {
      const isOpt = isStepList((k.title ?? "").trim());
      if (isOpt) opt++;
      visit(k, node, opt);
    }
  };

  visit(rootTopic, null, 0);
  return out.map(sanitizeNode);
}

/** XMind 8 (content.xml) */
function fromXml(xml: string): XTopic | null {
  const doc = new DOMParser().parseFromString(xml, "application/xml");
  const sheet = doc.getElementsByTagName("sheet")[0];
  const top = sheet?.getElementsByTagName("topic")[0];
  if (!top) return null;
  const read = (el: Element): XTopic => {
    const title = Array.from(el.children).find((c) => c.localName === "title")?.textContent ?? "";
    const href = el.getAttribute("xlink:href") ?? el.getAttributeNS("http://www.w3.org/1999/xlink", "href") ?? undefined;
    const notesEl = Array.from(el.children).find((c) => c.localName === "notes");
    const plain = notesEl ? Array.from(notesEl.children).find((c) => c.localName === "plain")?.textContent ?? "" : "";
    const childrenEl = Array.from(el.children).find((c) => c.localName === "children");
    const attached: XTopic[] = [];
    childrenEl?.querySelectorAll(":scope > topics > topic").forEach((c) => attached.push(read(c)));
    return { title, href: href || undefined, notes: plain ? { plain: { content: plain } } : undefined, children: { attached } };
  };
  return read(top);
}

export interface XmindSheet {
  title: string;
  nodes: TreeNode[];
}

export async function importXmind(file: File): Promise<XmindSheet[]> {
  if (file.size > MAX_FILE) throw new Error("El archivo .xmind es demasiado grande (máximo 25 MB).");
  const buf = new Uint8Array(await file.arrayBuffer());
  let total = 0;
  const entries = unzipSync(buf, {
    filter: (f) => {
      if (!/^content\.(json|xml)$/.test(f.name)) return false;
      total += f.originalSize;
      return total <= MAX_UNZIPPED;
    },
  });
  const base = file.name.replace(/\.xmind$/i, "");
  const json = entries["content.json"];
  if (json) {
    const sheets = JSON.parse(strFromU8(json)) as { title?: string; rootTopic: XTopic }[];
    return sheets.slice(0, 20).map((s, i) => {
      const title = (s.rootTopic.title || s.title || (sheets.length > 1 ? `${base} ${i + 1}` : base)).split("\n")[0].trim();
      return { title: title.slice(0, LIMITS.title), nodes: convert(s.rootTopic, title) };
    });
  }
  const xml = entries["content.xml"];
  if (xml) {
    const root = fromXml(strFromU8(xml));
    if (root) {
      const title = (root.title || base).split("\n")[0].trim();
      return [{ title, nodes: convert(root, title) }];
    }
  }
  throw new Error("No he encontrado ningún mapa dentro de este archivo .xmind.");
}

/** Genera un .xmind que se abre en XMind y que esta app vuelve a importar igual. */
export function exportXmind(nodes: TreeNode[]): Uint8Array<ArrayBuffer> {
  const kids = childrenMap(nodes);
  const root = getRoot(nodes);
  const topic = (n: TreeNode): object => {
    // "Opción 3" con pasos vuelve a ser un tema con la lista de pasos a la vista, como en los mapas originales
    const asSteps = /^Opción \d+$/.test(n.title) && isStepList(n.notes);
    const attached = [
      ...n.videos.map((v) => ({ id: uid(), class: "topic", title: v.label ? `▶ ${v.label}` : "VIDEO", href: urlAt(v.url, v.start) })),
      ...(kids.get(n.id) ?? []).map(topic),
    ];
    return {
      id: n.id,
      class: "topic",
      title: asSteps ? n.notes : n.title,
      ...(n.notes && !asSteps ? { notes: { plain: { content: n.notes } } } : {}),
      ...(n.tag !== "none" ? { labels: [TAGS.find((t) => t.id === n.tag)!.label] } : {}),
      ...(attached.length ? { children: { attached } } : {}),
    };
  };
  const content = [{ id: uid(), class: "sheet", title: root.title, rootTopic: { ...topic(root), structureClass: "org.xmind.ui.map.clockwise" } }];
  const files = {
    "content.json": strToU8(JSON.stringify(content)),
    "metadata.json": strToU8(JSON.stringify({ creator: { name: "Laboratorio", version: "2" } })),
    "manifest.json": strToU8(JSON.stringify({ "file-entries": { "content.json": {}, "metadata.json": {} } })),
  };
  return zipSync(files) as Uint8Array<ArrayBuffer>;
}
