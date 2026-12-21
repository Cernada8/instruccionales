"use client";
import { useEffect, useLayoutEffect, useRef, useState } from "react";

export interface Pt {
  x: number;
  y: number;
}

const DURATION = 340;
const ease = (t: number) => 1 - Math.pow(1 - t, 3);

/**
 * Interpola las posiciones del layout en cada frame para que nodos y líneas
 * se muevan juntos (una transición CSS solo movería los nodos).
 * Los nodos nuevos nacen desde la posición de su padre.
 */
export function useAnimatedLayout(targets: Map<string, Pt>, parents: Map<string, string | null>, disabled: boolean) {
  const current = useRef(new Map<string, Pt>());
  const [, force] = useState(0);
  const raf = useRef(0);
  const reduced = useRef(false);

  useEffect(() => {
    reduced.current = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  }, []);

  useLayoutEffect(() => {
    cancelAnimationFrame(raf.current);
    const cur = current.current;
    if (disabled || reduced.current || cur.size === 0) {
      current.current = new Map(targets);
      force((n) => n + 1);
      return;
    }
    const from = new Map<string, Pt>();
    let moving = false;
    targets.forEach((to, id) => {
      let f = cur.get(id);
      if (!f) {
        const pid = parents.get(id);
        f = (pid && (cur.get(pid) ?? targets.get(pid))) || to;
      }
      from.set(id, f);
      if (Math.abs(f.x - to.x) > 0.5 || Math.abs(f.y - to.y) > 0.5) moving = true;
    });
    if (!moving) {
      current.current = new Map(targets);
      force((n) => n + 1);
      return;
    }
    const t0 = performance.now();
    const step = (now: number) => {
      const k = ease(Math.min(1, (now - t0) / DURATION));
      const next = new Map<string, Pt>();
      targets.forEach((to, id) => {
        const f = from.get(id)!;
        next.set(id, { x: f.x + (to.x - f.x) * k, y: f.y + (to.y - f.y) * k });
      });
      current.current = next;
      force((n) => n + 1);
      if (k < 1) raf.current = requestAnimationFrame(step);
    };
    raf.current = requestAnimationFrame(step);
    return () => cancelAnimationFrame(raf.current);
  }, [targets, parents, disabled]);

  return current.current.size ? current.current : targets;
}
