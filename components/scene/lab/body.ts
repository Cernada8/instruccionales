import * as THREE from "three";
import type { BodyInfo } from "./rig";

export interface Body {
  info: BodyInfo;
  /** malla con piel: position, normal, belt, skinIndex, skinWeight */
  mesh: THREE.BufferGeometry;
}
let cache: Promise<Body> | null = null;

export const BODY_URL = "/lab/cuerpo-v1.bin";
/** El cuerpo se modela con scripts/cuerpo.py y pesa unos 200 KB comprimido. */
export function loadBody(): Promise<Body> {
  cache ??= fetch(BODY_URL)
    .then((r) => (r.ok ? r.arrayBuffer() : Promise.reject(new Error("cuerpo"))))
    .then(parseBody)
    .catch((e) => {
      cache = null;
      throw e;
    });
  return cache;
}
export function parseBody(buf: ArrayBuffer): Body {
  const n = new DataView(buf).getUint32(0, true);
  const head = JSON.parse(new TextDecoder().decode(new Uint8Array(buf, 4, n))) as BodyInfo & { v: number; i: number };
  let o = 4 + n;
  const pos = new Int16Array(buf, o, head.v * 4);
  o += head.v * 8;
  const nor = new Int8Array(buf, o, head.v * 4);
  o += head.v * 4;
  const idx = new Uint8Array(buf, o, head.v * 4);
  o += head.v * 4;
  const wei = new Uint8Array(buf, o, head.v * 4);
  o += head.v * 4;
  const g = new THREE.BufferGeometry();
  const p = new Float32Array(head.v * 3), belt = new Float32Array(head.v);
  for (let i = 0; i < head.v; i++) {
    for (let k = 0; k < 3; k++) p[i * 3 + k] = (pos[i * 4 + k] / 32767) * 2;
    belt[i] = pos[i * 4 + 3] > 0 ? 1 : 0;
  }
  g.setAttribute("position", new THREE.BufferAttribute(p, 3));
  g.setAttribute("normal", new THREE.BufferAttribute(nor, 4, true));
  g.setAttribute("belt", new THREE.BufferAttribute(belt, 1));
  g.setAttribute("bones", new THREE.BufferAttribute(idx, 4));
  g.setAttribute("weights", new THREE.BufferAttribute(wei, 4, true));
  g.setIndex(new THREE.BufferAttribute(new Uint16Array(buf, o, head.i), 1));
  return { info: { bones: head.bones, joints: head.joints }, mesh: g };
}
