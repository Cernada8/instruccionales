import { describe, expect, it } from "vitest";
import { existsSync, readFileSync } from "node:fs";
import { cardsOf, buildSession, daysUntil, INTERVALS, mastery, reviewKey, schedule } from "@/lib/study";
import { childrenMap, cleanDoc, cloneBranch, exportMarkdown, getRoot, importMarkdown, layoutTree, moveAmongSiblings, newNode, sameDoc, sanitizeNode } from "@/lib/tree";
import type { Review, Schema, TreeNode } from "@/lib/types";
import { parseTime, parseVideo, safeUrl, urlAt } from "@/lib/video";
import { exportXmind, importXmind } from "@/lib/xmind";

const node = (id: string, parentId: string | null, title: string, extra: Partial<TreeNode> = {}): TreeNode => ({ ...newNode(parentId, title), id, ...extra });
const BILI = "https://www.bilibili.com/video/BV1xx411c7mD?p=2";
const YT = "https://www.youtube.com/watch?v=dQw4w9WgXcQ";

const tree: TreeNode[] = [
  node("r", null, "Guardia X", { notes: "Instructor: prueba" }),
  node("a", "r", "Triángulo"),
  node("a1", "a", "Opción 1", { notes: "- Rompo postura\n- Subo cadera\n- Cierro", videos: [{ id: "v", url: BILI, label: "", start: 750 }] }),
  node("a2", "a", "Opción 2", { notes: "- Agarro manga\n- Paso la pierna", tag: "clave" }),
  node("b", "r", "Barrido", { tag: "contra", videos: [{ id: "w", url: YT, label: "Barrido completo", start: 90 }] }),
  node("b1", "b", "Agarro el talón", { tag: "paso" }),
  node("b2", "b", "No soltar la manga", { tag: "error" }),
  node("b21", "b2", "Nivel cuatro", { notes: "una nota\notra nota" }),
];
const shape = (nodes: TreeNode[]) => {
  const k = childrenMap(nodes);
  const f = (n: TreeNode): unknown => [n.title, n.notes, n.tag, n.videos.map((v) => [parseVideo(v.url).id, parseVideo(v.url).page, v.label, v.start]), (k.get(n.id) ?? []).map(f)];
  return f(getRoot(nodes));
};
const schema = (nodes: TreeNode[], id = "11111111-1111-4111-8111-111111111111"): Schema => ({ id, category: "guardia", title: "t", description: "", nodes, created_at: "", updated_at: "", version: 1, share_token: null, deleted_at: null });

describe("import / export", () => {
  it("markdown survives a round trip", () => expect(shape(importMarkdown(exportMarkdown(tree)).nodes)).toEqual(shape(tree)));
  it("xmind survives a round trip", async () => {
    const f = new File([exportXmind(tree)], "x.xmind");
    expect(shape((await importXmind(f))[0].nodes)).toEqual(shape(tree));
  });
  it.runIf(existsSync("/tmp/guardia_x.xmind"))("the real GUARDIA X map survives both", async () => {
    const [m] = await importXmind(new File([readFileSync("/tmp/guardia_x.xmind")], "GUARDIA_X.xmind"));
    expect(m.nodes.length).toBeGreaterThan(30);
    expect(shape((await importXmind(new File([exportXmind(m.nodes)], "y.xmind")))[0].nodes)).toEqual(shape(m.nodes));
    // el Markdown limpia negritas, dobles espacios y líneas en blanco; el contenido es el mismo
    const tidy = (x: unknown) => JSON.stringify(x).replace(/\*\*/g, "").replace(/ {2,}/g, " ").replace(/(\\n)+/g, "\\n");
    expect(tidy(shape(importMarkdown(exportMarkdown(m.nodes)).nodes))).toEqual(tidy(shape(m.nodes)));
    expect(cardsOf(schema(m.nodes)).length).toBeGreaterThan(15);
  });
});

describe("tree", () => {
  it("moves among siblings and stops at the ends", () => {
    const t = moveAmongSiblings(tree, "a2", -1);
    expect(childrenMap(t).get("a")!.map((n) => n.id)).toEqual(["a2", "a1"]);
    expect(moveAmongSiblings(tree, "a1", -1)).toBe(tree);
  });
  it("clones a branch with fresh ids", () => {
    const c = cloneBranch(tree, "b", "r");
    expect(c).toHaveLength(4);
    expect(c.some((n) => tree.some((o) => o.id === n.id))).toBe(false);
    expect(c[0].parentId).toBe("r");
  });
  it("lays out without overlaps", () => {
    const p = layoutTree(tree, new Map(tree.map((n) => [n.id, { w: 200, h: 80 }])));
    for (const a of p) for (const b of p) if (a !== b) expect(Math.abs(a.x - b.x) >= 200 || Math.abs(a.y - b.y) >= 80).toBe(true);
  });
  it("ignores key order when comparing, and drops unsafe data", () => {
    const d = { title: "x", description: "", nodes: tree };
    const shuffled = { ...d, nodes: tree.map((n) => Object.fromEntries(Object.entries(n).reverse()) as unknown as TreeNode) };
    expect(sameDoc(d, shuffled)).toBe(true);
    const bad = sanitizeNode({ ...tree[1], videos: [{ id: "1", url: "javascript:alert(1)", label: "", start: 0 }], links: [{ schemaId: "../x", nodeId: "1", title: "" }] });
    expect(bad.videos).toEqual([]);
    expect(bad.links).toBeUndefined();
    expect(cleanDoc({ ...d, title: "" }).title).toBe("Sin título");
  });
});

describe("study", () => {
  const cards = cardsOf(schema(tree));
  it("asks techniques, not single steps", () => {
    expect(cards.map((c) => c.title)).toEqual(["Opción 1", "Opción 2", "Nivel cuatro"]);
    expect(cards[0].path).toEqual(["Guardia X", "Triángulo"]);
    expect(cards[0].answer.map((a) => a.text)).toEqual(["Rompo postura", "Subo cadera", "Cierro"]);
  });
  it("groups loose steps under their technique", () => {
    const g = cardsOf(schema([node("r", null, "R"), node("x", "r", "Barrido"), node("1", "x", "uno"), node("2", "x", "dos", { tag: "error" })]));
    expect(g).toHaveLength(1);
    expect(g[0].answer).toEqual([{ text: "uno", tag: "none" }, { text: "dos", tag: "error" }]);
  });
  it("spaces repeats out and brings failures back", () => {
    let now = new Date(2026, 0, 10, 20, 0);
    let r: Review | undefined;
    const gaps: number[] = [];
    for (let i = 0; i < 7; i++) {
      r = schedule(r, cards[0], "sale", now);
      gaps.push(daysUntil(r, now));
      now = new Date(r.due_at);
    }
    expect(gaps).toEqual([3, 7, 16, 35, 80, 180, 180]);
    expect(mastery(r)).toBe(3);
    const f = schedule(r, cards[0], "no", now);
    expect([f.stage, f.lapses, mastery(f)]).toEqual([0, 1, 1]);
    expect(+new Date(f.due_at)).toBeLessThanOrEqual(+now);
    expect(INTERVALS[schedule(f, cards[0], "sale", now).stage]).toBe(1);
  });
  it("late-night training counts as the same day", () => {
    const r = schedule(undefined, cards[0], "dudas", new Date(2026, 0, 11, 1, 30));
    expect(new Date(r.due_at)).toEqual(new Date(2026, 0, 11, 4, 0));
  });
  it("caps new techniques per day but not reviews", () => {
    const many = [node("r", null, "R"), ...Array.from({ length: 25 }, (_, i) => node(`n${i}`, "r", `T${i}`, { notes: "x" }))];
    const s = schema(many);
    const now = new Date(2026, 0, 10, 12);
    expect(buildSession([s], {}, { now }).fresh).toHaveLength(10);
    const reviews = Object.fromEntries(Array.from({ length: 4 }, (_, i) => [reviewKey(s.id, `n${i}`), schedule(undefined, { schemaId: s.id, nodeId: `n${i}` }, "sale", now)]));
    expect(buildSession([s], reviews, { now }).fresh).toHaveLength(6);
    expect(buildSession([s], reviews, { now }).due).toHaveLength(0);
    expect(buildSession([s], reviews, { now: new Date(2026, 0, 14, 12) }).due).toHaveLength(4);
  });
});

describe("video", () => {
  it("parses times and refuses unsafe links", () => {
    expect([parseTime("1:02:03"), parseTime("2m15s"), parseTime("90"), parseTime("abc")]).toEqual([3723, 135, 90, 0]);
    expect([safeUrl("javascript:alert(1)"), safeUrl("data:text/html,x"), safeUrl("https://u:p@x.com")]).toEqual([null, null, null]);
    expect(parseVideo("https://evilyoutube.com/watch?v=dQw4w9WgXcQ").provider).toBe("link");
    expect(parseVideo(urlAt(BILI, 750))).toMatchObject({ provider: "bilibili", page: 2, start: 750 });
  });
});
