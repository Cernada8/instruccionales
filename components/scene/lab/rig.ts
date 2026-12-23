import * as THREE from "three";

/** Postura descrita como la contaría un profesor: dónde está la cadera, hacia dónde mira el pecho, dónde van manos y pies. */
export type V3 = readonly [number, number, number];
export interface Pose {
  pelvis: V3;
  /** hacia la cabeza y hacia el ombligo */
  hipUp: V3;
  hipFwd: V3;
  chestUp: V3;
  chestFwd: V3;
  headUp: V3;
  headFwd: V3;
  handL: V3;
  handR: V3;
  footL: V3;
  footR: V3;
  /** hacia dónde apuntan codos, rodillas y dedos de los pies */
  elbowL: V3;
  elbowR: V3;
  kneeL: V3;
  kneeR: V3;
  toeL: V3;
  toeR: V3;
}
const KEYS = ["pelvis", "hipUp", "hipFwd", "chestUp", "chestFwd", "headUp", "headFwd", "handL", "handR", "footL", "footR", "elbowL", "elbowR", "kneeL", "kneeR", "toeL", "toeR"] as const;

export interface BodyInfo {
  bones: string[];
  joints: Record<string, V3>;
}

const v = (a: V3) => new THREE.Vector3(...a);
const X = new THREE.Vector3(), Y = new THREE.Vector3(), Z = new THREE.Vector3();
const m = new THREE.Matrix4();
/** base ortonormal: `a` manda y `b` se ajusta */
function basis(out: THREE.Quaternion, a: THREE.Vector3, b: THREE.Vector3) {
  Y.copy(a).normalize();
  Z.copy(b).addScaledVector(Y, -b.dot(Y));
  if (Z.lengthSq() < 1e-6) Z.set(Y.y, Y.z, Y.x).addScaledVector(Y, -(Y.y * Y.x + Y.z * Y.y + Y.x * Y.z));
  Z.normalize();
  X.crossVectors(Y, Z);
  return out.setFromRotationMatrix(m.makeBasis(X, Y, Z));
}

interface Limb {
  a: number; b: number; c: number;
  root: THREE.Vector3; mid: THREE.Vector3; end: THREE.Vector3;
  l1: number; l2: number;
  inv1: THREE.Quaternion; inv2: THREE.Quaternion; inv3: THREE.Quaternion;
}

export class Rig {
  /** una matriz por hueso, lista para el shader */
  readonly matrices: THREE.Matrix4[];
  private j: Record<string, THREE.Vector3>;
  private idx: Record<string, number>;
  private limbs: Record<string, Limb> = {};
  private cur: Record<(typeof KEYS)[number], THREE.Vector3>;
  private q = Array.from({ length: 8 }, () => new THREE.Quaternion());
  private t = Array.from({ length: 10 }, () => new THREE.Vector3());

  constructor(info: BodyInfo) {
    this.j = Object.fromEntries(Object.entries(info.joints).map(([k, p]) => [k, v(p)]));
    this.idx = Object.fromEntries(info.bones.map((b, i) => [b, i]));
    this.matrices = info.bones.map(() => new THREE.Matrix4());
    this.cur = Object.fromEntries(KEYS.map((k) => [k, new THREE.Vector3()])) as typeof this.cur;
    for (const s of ["L", "R"]) {
      const J = this.j;
      // eje de la bisagra en reposo: el codo dobla hacia delante y la rodilla hacia atrás
      this.limbs["arm" + s] = this.limb(["uarm" + s, "farm" + s, "hand" + s], [J["sho" + s], J["elb" + s], J["wri" + s], J["han" + s]], new THREE.Vector3(0, 0, 1));
      this.limbs["leg" + s] = this.limb(["thigh" + s, "shin" + s, "foot" + s], [J["hip" + s], J["kne" + s], J["ank" + s], J["toe" + s]], new THREE.Vector3(0, 0, -1));
    }
  }
  private limb(b: string[], [r, k, e, tip]: THREE.Vector3[], flex: THREE.Vector3): Limb {
    const d1 = k.clone().sub(r), d2 = e.clone().sub(k), n = new THREE.Vector3().crossVectors(d1, flex).normalize();
    return {
      a: this.idx[b[0]], b: this.idx[b[1]], c: this.idx[b[2]], root: r, mid: k, end: e, l1: d1.length(), l2: d2.length(),
      inv1: basis(new THREE.Quaternion(), d1, n).invert(), inv2: basis(new THREE.Quaternion(), d2, n).invert(), inv3: basis(new THREE.Quaternion(), tip.clone().sub(e), n).invert(),
    };
  }

  /** Mezcla dos posturas y calcula todos los huesos. */
  pose(from: Pose, to: Pose, k: number, breathe = 0) {
    for (const key of KEYS) {
      const a = from[key], b = to[key];
      this.cur[key].set(a[0] + (b[0] - a[0]) * k, a[1] + (b[1] - a[1]) * k, a[2] + (b[2] - a[2]) * k);
    }
    const c = this.cur, J = this.j, [qp, qs, qc, qh] = this.q, [ps, pc, pn, tmp] = this.t;
    c.pelvis.y += breathe * 0.006;
    basis(qp, c.hipUp, c.hipFwd);
    basis(qc, c.chestUp, c.chestFwd);
    basis(qh, c.headUp, c.headFwd);
    qs.slerpQuaternions(qp, qc, 0.5);
    ps.copy(J.spine).sub(J.pelvis).applyQuaternion(qp).add(c.pelvis);
    pc.copy(J.chest).sub(J.spine).applyQuaternion(qs).add(ps);
    pn.copy(J.neck).sub(J.chest).applyQuaternion(qc).add(pc);
    this.set(this.idx.pelvis, c.pelvis, qp, J.pelvis);
    this.set(this.idx.spine, ps, qs, J.spine);
    this.set(this.idx.chest, pc, qc, J.chest);
    this.set(this.idx.head, pn, qh, J.neck);
    for (const s of ["L", "R"] as const) {
      tmp.copy(J["sho" + s]).sub(J.chest).applyQuaternion(qc).add(pc);
      this.solve(this.limbs["arm" + s], tmp, c[`hand${s}`], c[`elbow${s}`], null);
      tmp.copy(J["hip" + s]).sub(J.pelvis).applyQuaternion(qp).add(c.pelvis);
      this.solve(this.limbs["leg" + s], tmp, c[`foot${s}`], c[`knee${s}`], c[`toe${s}`]);
    }
  }

  private solve(L: Limb, root: THREE.Vector3, target: THREE.Vector3, pole: THREE.Vector3, tip: THREE.Vector3 | null) {
    const [, , , , dir, perp, mid, end, n, d] = this.t, q = this.q[5];
    dir.copy(target).sub(root);
    const D = Math.min(Math.max(dir.length(), Math.abs(L.l1 - L.l2) + 0.06), (L.l1 + L.l2) * 0.998);
    dir.normalize();
    perp.copy(pole).addScaledVector(dir, -pole.dot(dir)).normalize();
    const a = (L.l1 * L.l1 - L.l2 * L.l2 + D * D) / (2 * D);
    const h = Math.sqrt(Math.max(0, L.l1 * L.l1 - a * a));
    mid.copy(root).addScaledVector(dir, a).addScaledVector(perp, h);
    end.copy(root).addScaledVector(dir, D);
    n.crossVectors(perp, dir).normalize();
    this.set(L.a, root, basis(q, d.copy(mid).sub(root), n).multiply(L.inv1), L.root);
    this.set(L.b, mid, basis(q, d.copy(end).sub(mid), n).multiply(L.inv2), L.mid);
    this.set(L.c, end, basis(q, tip ? d.copy(tip) : d.copy(end).sub(mid), n).multiply(L.inv3), L.end);
  }

  private set(i: number, pos: THREE.Vector3, q: THREE.Quaternion, rest: THREE.Vector3) {
    const M = this.matrices[i], p = this.t[4 + 5].copy(rest).applyQuaternion(q);
    M.makeRotationFromQuaternion(q).setPosition(pos.x - p.x, pos.y - p.y, pos.z - p.z);
  }
}
