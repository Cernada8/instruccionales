import type { CategoryId } from "@/lib/types";

const TAU = Math.PI * 2;
type P = [number, number, number];
const onSphere = (c: P, r: number): P => {
  const z = Math.random() * 2 - 1, a = Math.random() * TAU, s = Math.sqrt(1 - z * z);
  return [c[0] + Math.cos(a) * s * r, c[1] + z * r, c[2] + Math.sin(a) * s * r];
};
const onSegment = (a: P, b: P, w: number): P => {
  const t = Math.random(), j = () => (Math.random() - 0.5) * w;
  return [a[0] + (b[0] - a[0]) * t + j(), a[1] + (b[1] - a[1]) * t + j(), a[2] + (b[2] - a[2]) * t + j()];
};

/** Forma en reposo de cada muestra: molécula, doble hélice o átomo. Centro en y=1.35. */
export function restShape(id: CategoryId, n: number): Float32Array {
  const out = new Float32Array(n * 3);
  let f: () => P;
  if (id === "guardia") {
    const atoms: [P, number][] = [
      [[0, 0, 0], 0.27], [[0.62, 0.3, 0.12], 0.18], [[-0.6, 0.34, -0.14], 0.18], [[0.08, -0.62, 0.22], 0.19],
      [[0.92, -0.26, -0.32], 0.14], [[-0.96, -0.2, 0.3], 0.14], [[0.3, 0.86, -0.36], 0.15], [[-0.4, -0.88, -0.38], 0.14],
    ];
    const bonds = [[0, 1], [0, 2], [0, 3], [1, 4], [2, 5], [1, 6], [3, 7], [3, 4]];
    f = () => {
      if (Math.random() < 0.72) {
        const [c, r] = atoms[Math.floor(Math.random() * atoms.length)];
        return onSphere(c, Math.random() < 0.3 ? r * 0.45 : r);
      }
      const [a, b] = bonds[Math.floor(Math.random() * bonds.length)];
      return onSegment(atoms[a][0], atoms[b][0], 0.045);
    };
  } else if (id === "pasajes") {
    const h = 2.1, r = 0.46, turns = 1.7;
    const at = (t: number, k: number): P => [Math.cos(t * TAU * turns + k) * r, (t - 0.5) * h, Math.sin(t * TAU * turns + k) * r];
    f = () => {
      if (Math.random() < 0.62) {
        const c = at(Math.random(), Math.random() < 0.5 ? 0 : 2.4);
        return onSphere(c, 0.05 + Math.random() * 0.012);
      }
      const t = (Math.floor(Math.random() * 20) + 0.5) / 20;
      return Math.random() < 0.3 ? onSphere(at(t, Math.random() < 0.5 ? 0 : 2.4), 0.085) : onSegment(at(t, 0), at(t, 2.4), 0.03);
    };
  } else {
    const tilt = [0.25, 0.25 + TAU / 6, 0.25 - TAU / 6];
    const orbit = (i: number, a: number): P => {
      const x = Math.cos(a) * 1.05, z = Math.sin(a) * 1.05 * 0.42, c = Math.cos(tilt[i]), s = Math.sin(tilt[i]);
      return [x * c, x * s, z + 0];
    };
    const nuc = Array.from({ length: 9 }, (_, i): P => {
      const z = 1 - (2 * i + 1) / 9, a = i * 2.4, s = Math.sqrt(1 - z * z);
      return [Math.cos(a) * s * 0.15, z * 0.15, Math.sin(a) * s * 0.15];
    });
    f = () => {
      const q = Math.random(), i = Math.floor(Math.random() * 3);
      if (q < 0.4) return onSphere(nuc[Math.floor(Math.random() * 9)], 0.11);
      if (q < 0.55) return onSphere(orbit(i, i * 2.1 + 0.6), 0.075);
      const p = orbit(i, Math.random() * TAU);
      return onSphere(p, 0.014);
    };
  }
  for (let i = 0; i < n; i++) {
    const p = f();
    out[i * 3] = p[0] * 0.86;
    out[i * 3 + 1] = p[1] * 0.86 + 1.03;
    out[i * 3 + 2] = p[2] * 0.86;
  }
  return out;
}
