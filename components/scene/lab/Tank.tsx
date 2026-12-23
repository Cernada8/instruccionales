"use client";
import { useFrame } from "@react-three/fiber";
import { easing } from "maath";
import { useEffect, useMemo, useRef, useState } from "react";
import * as THREE from "three";
import { CATEGORIES, type Category } from "@/lib/categories";
import { useHud } from "@/lib/hud-store";
import { loadBody, type Body } from "./body";
import { TECHNIQUES } from "./poses";
import { Rig } from "./rig";
import { restShape } from "./shapes";
import { beamMaterial, bodyMaterial, bubbleMaterial, glassMaterial, liquidMaterial, stageMaterial, STAGE, surfaceMaterial, swarmMaterial, TANK, world } from "./shaders";

const ICE = new THREE.Color("#cfe4f2");
const SCALE = 1.36;
/** Centro de cada postura en el suelo: así llenan la cápsula sin tocar el cristal. */
const CENTER: Record<string, [number, number][]> = {
  guardia: [[0.13, 0], [0.1, 0], [0.15, 0]],
  pasajes: [[0.14, 0.1], [0.07, -0.13], [0.06, -0.45]],
  derribos: [[0, 0], [0.06, 0], [0.09, 0], [0.16, -0.1]],
};
const MID = STAGE + TANK.h / 2;

/** Muestra puntos repartidos por la superficie del cuerpo, mitad en cada luchador. */
function sampleBody(body: Body, home: Float32Array): THREE.BufferGeometry {
  const n = home.length / 3, g = body.mesh, ix = g.index!.array, pos = g.attributes.position.array, nor = g.attributes.normal.array, bo = g.attributes.bones.array, we = g.attributes.weights.array;
  const tris = ix.length / 3, acc = new Float32Array(tris);
  const a = new THREE.Vector3(), b = new THREE.Vector3(), c = new THREE.Vector3();
  let sum = 0;
  for (let t = 0; t < tris; t++) {
    a.fromArray(pos, ix[t * 3] * 3);
    b.fromArray(pos, ix[t * 3 + 1] * 3).sub(a);
    c.fromArray(pos, ix[t * 3 + 2] * 3).sub(a);
    acc[t] = sum += b.cross(c).length();
  }
  const P = new Float32Array(n * 3), N = new Float32Array(n * 3), B = new Uint8Array(n * 4), W = new Uint8Array(n * 4), R = new Float32Array(n * 4);
  for (let i = 0; i < n; i++) {
    const x = Math.random() * sum;
    let lo = 0, hi = tris - 1;
    while (lo < hi) {
      const m = (lo + hi) >> 1;
      if (acc[m] < x) lo = m + 1;
      else hi = m;
    }
    let u = Math.random(), w = Math.random();
    if (u + w > 1) [u, w] = [1 - u, 1 - w];
    const q = [1 - u - w, u, w], who = i % 2, near = q.indexOf(Math.max(...q)), v = ix[lo * 3 + near];
    for (let k = 0; k < 3; k++) {
      for (let j = 0; j < 3; j++) P[i * 3 + k] += pos[ix[lo * 3 + j] * 3 + k] * q[j];
      N[i * 3 + k] = nor[v * 4 + k] / 127;
    }
    for (let k = 0; k < 4; k++) {
      B[i * 4 + k] = bo[v * 4 + k] + who * 16;
      W[i * 4 + k] = we[v * 4 + k];
    }
    R.set([Math.random(), Math.random(), Math.random(), who], i * 4);
  }
  const out = new THREE.BufferGeometry();
  out.setAttribute("position", new THREE.BufferAttribute(P, 3));
  out.setAttribute("normal", new THREE.BufferAttribute(N, 3));
  out.setAttribute("bones", new THREE.BufferAttribute(B, 4));
  out.setAttribute("weights", new THREE.BufferAttribute(W, 4, true));
  out.setAttribute("rnd", new THREE.BufferAttribute(R, 4));
  out.setAttribute("home", new THREE.BufferAttribute(home, 3));
  return out;
}
const sphere = new THREE.Sphere(new THREE.Vector3(0, 1, 0), 1.9);
const smooth = (x: number) => x * x * x * (x * (x * 6 - 15) + 10);

function Loose({ cat, color, count, shared, size }: { cat: Category; color: THREE.Color; count: number; shared: Shared; size: { value: number } }) {
  const kit = useMemo(() => {
    const g = new THREE.BufferGeometry(), home = restShape(cat.id, count), zeros = () => new Float32Array(count * 4);
    g.setAttribute("position", new THREE.BufferAttribute(new Float32Array(count * 3), 3));
    g.setAttribute("normal", new THREE.BufferAttribute(new Float32Array(count * 3).fill(1), 3));
    g.setAttribute("bones", new THREE.BufferAttribute(zeros(), 4));
    g.setAttribute("weights", new THREE.BufferAttribute(zeros().fill(0.25), 4));
    g.setAttribute("rnd", new THREE.BufferAttribute(zeros().map(() => Math.random()), 4));
    g.setAttribute("home", new THREE.BufferAttribute(home, 3));
    g.boundingSphere = sphere;
    return { g, m: swarmMaterial(color, ICE, Array.from({ length: 32 }, () => new THREE.Matrix4()), shared, size) };
  }, [cat.id, color, count, shared, size]);
  useFrame((_, dt) => void (shared.uSpin.value += Math.min(dt, 0.05) * 0.35));
  return <points raycast={() => null} geometry={kit.g} material={kit.m} position-y={STAGE + 0.02} scale={SCALE} />;
}

/** Los dos luchadores y el enjambre de partículas del que salen. */
function Specimen({ cat, index, shared, count, still, size }: { cat: Category; index: number; shared: Shared; count: number; still: boolean; size: { value: number } }) {
  const [body, setBody] = useState<Body | null>(null);
  // sin el modelo (sin red la primera vez) la muestra se queda en su forma de partículas
  const [alone, setAlone] = useState(false);
  useEffect(() => {
    let alive = true;
    loadBody().then((b) => alive && setBody(b), () => alive && setAlone(true));
    return () => {
      alive = false;
    };
  }, []);
  const color = useMemo(() => new THREE.Color(cat.color), [cat.color]);
  const kit = useMemo(() => {
    if (!body) return null;
    const rigs = [new Rig(body.info), new Rig(body.info)];
    const swarm = sampleBody(body, restShape(cat.id, count));
    swarm.boundingSphere = sphere;
    body.mesh.boundingSphere = sphere;
    return {
      rigs,
      swarm,
      mats: [bodyMaterial(color, rigs[0].matrices, shared), bodyMaterial(ICE, rigs[1].matrices, shared)],
      swarmMat: swarmMaterial(color, ICE, [...rigs[0].matrices, ...rigs[1].matrices], shared, size),
    };
  }, [body, cat.id, color, count, shared, size]);
  useEffect(() => () => {
    kit?.swarm.dispose();
    kit?.mats.forEach((m) => m.dispose());
    kit?.swarmMat.dispose();
  }, [kit]);

  // reloj propio: reposo → se forman → técnica → se deshacen
  const clock = useRef({ phase: "rest" as "rest" | "form" | "act" | "melt", t: -index * 2.6 - 1.5, key: 0 });
  const meshes = useRef<THREE.Group>(null), place = useRef<THREE.Group>(null);
  useFrame((_, dt) => {
    if (!kit) return;
    const s = clock.current, keys = TECHNIQUES[cat.id], active = shared.uActive.value > 0.35, form = shared.uForm;
    const d = Math.min(dt, 0.05);
    let from = keys[s.key], to = from, k = 0, next = s.key;
    if (still) {
      form.value = 1;
      from = to = keys[(s.key = next = keys.length - 1)];
    } else {
      s.t += d;
      if (s.phase === "rest") {
        form.value = Math.max(0, form.value - d);
        if (s.t > (active ? 0.35 : 4.6)) Object.assign(s, { phase: "form", t: 0, key: 0 });
      } else if (s.phase === "form") {
        form.value = smooth(Math.min(1, s.t / 1.9));
        if (s.t > 2.1) Object.assign(s, { phase: "act", t: 0, key: 0 });
      } else if (s.phase === "act") {
        form.value = 1;
        const cur = keys[s.key], last = s.key === keys.length - 1;
        if (last && s.t > cur.hold) Object.assign(s, { phase: "melt", t: 0 });
        else if (!last && s.t > cur.hold) {
          to = keys[(next = s.key + 1)];
          k = smooth(Math.min(1, (s.t - cur.hold) / cur.move));
          if (s.t > cur.hold + cur.move) {
            Object.assign(s, { t: 0, key: s.key + 1 });
            from = to;
            k = 0;
          }
        }
      } else {
        form.value = 1 - smooth(Math.min(1, s.t / 1.5));
        if (s.t > 1.5) Object.assign(s, { phase: "rest", t: 0, key: 0 });
      }
    }
    const br = Math.sin(world.uTime.value * 1.9 + index);
    kit.rigs[0].pose(from.a, to.a, k, br);
    kit.rigs[1].pose(from.b, to.b, k, -br);
    shared.uSpin.value += d * 0.35;
    shared.uScan.value = -0.2 + (Math.sin(world.uTime.value * 0.8 + index * 2) * 0.5 + 0.5) * 2;
    if (meshes.current) meshes.current.visible = form.value > 0.1;
    const c0 = CENTER[cat.id][Math.min(s.key, next)], c1 = CENTER[cat.id][next];
    place.current?.position.set(-(c0[0] + (c1[0] - c0[0]) * k) * SCALE, STAGE + 0.02, -(c0[1] + (c1[1] - c0[1]) * k) * SCALE);
  });
  if (alone) return <Loose cat={cat} color={color} count={count} shared={shared} size={size} />;
  if (!kit || !body) return null;
  return (
    <group ref={place} position-y={STAGE + 0.02} scale={SCALE}>
      <group ref={meshes}>
        <mesh geometry={body.mesh} material={kit.mats[0]} raycast={() => null} />
        <mesh geometry={body.mesh} material={kit.mats[1]} raycast={() => null} />
      </group>
      <points geometry={kit.swarm} material={kit.swarmMat} raycast={() => null} />
    </group>
  );
}

const lathe = (pts: [number, number][]) => new THREE.LatheGeometry(pts.map(([x, y]) => new THREE.Vector2(x, y)), 72);
const PEDESTAL = lathe([
  [0, 0], [2.02, 0], [2.02, 0.1], [1.94, 0.16], [1.94, 0.2], [1.72, 0.24], [1.68, 0.3], [1.68, 0.62], [1.62, 0.66], [1.62, 0.7], [1.7, 0.74], [1.7, 0.86], [1.62, 0.94], [1.6, 1.02], [1.52, 1.05], [1.42, 1.05], [1.42, 1.02], [0, 1.02],
]);
const CAP = lathe([
  [0, 0.02], [1.42, 0.02], [1.42, 0], [1.53, 0], [1.62, 0.05], [1.64, 0.2], [1.56, 0.28], [1.56, 0.34], [1.36, 0.42], [1.3, 0.56], [0.78, 0.66], [0.72, 0.84], [0, 0.84],
]);
const GLASS = new THREE.CylinderGeometry(TANK.r, TANK.r, TANK.h, 72, 1, true);
const LIQUID = new THREE.CylinderGeometry(TANK.r * 0.965, TANK.r * 0.965, TANK.h, 48, 1, false);
const DISC = new THREE.CircleGeometry(TANK.r * 0.965, 64);
const BEAM = new THREE.CylinderGeometry(0.5, 1.5, 4.2, 40, 1, true);
const RING = (r: number, w: number) => new THREE.TorusGeometry(r, w, 8, 96);
const RINGS = [RING(1.69, 0.016), RING(1.955, 0.014), RING(1.625, 0.016)];
const SCANNER = RING(1.555, 0.02);
/** bridas verticales que sujetan el cristal */
const CLAMP = new THREE.BoxGeometry(0.1, 0.34, 0.16);
const VIAL = new THREE.CapsuleGeometry(0.034, 0.13, 4, 10);
const SLOTS = 24;

export type Shared = Record<"uForm" | "uSpin" | "uScan" | "uOn" | "uActive" | "uLevel", { value: number }>;

export default function Tank({ cat, index, metal, count, still, level, vials, size }: { cat: Category; index: number; metal: THREE.Material; count: number; still: boolean; level: number; vials: number; size: { value: number } }) {
  const { hover, focus, mode, setHover, enter } = useHud();
  const vial = useHud((s) => (s.focus === cat.id ? s.vial : null));
  const color = useMemo(() => new THREE.Color(cat.color), [cat.color]);
  const shared = useMemo<Shared>(() => ({ uForm: { value: 0 }, uSpin: { value: index }, uScan: { value: 0 }, uOn: { value: 0 }, uActive: { value: 0 }, uLevel: { value: 0.05 } }), [index]);
  const mats = useMemo(
    () => ({
      glass: glassMaterial(color, shared), liquid: liquidMaterial(color, shared), surface: surfaceMaterial(color, shared), stage: stageMaterial(color, shared), beam: beamMaterial(color, shared), bubbles: bubbleMaterial(color, shared, size),
      neon: new THREE.MeshBasicMaterial({ toneMapped: false }), vial: new THREE.MeshBasicMaterial({ toneMapped: false }),
    }),
    [color, shared, size],
  );
  useEffect(() => () => Object.values(mats).forEach((m) => m.dispose()), [mats]);
  const bubbles = useMemo(() => {
    const n = 150, r = new Float32Array(n * 4).map(() => Math.random()), g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.BufferAttribute(new Float32Array(n * 3), 3));
    g.setAttribute("rnd", new THREE.BufferAttribute(r, 4));
    g.boundingSphere = new THREE.Sphere(new THREE.Vector3(), 2.2);
    return g;
  }, []);

  const clamps = useRef<THREE.InstancedMesh>(null!), racks = useRef<THREE.InstancedMesh>(null!), carousel = useRef<THREE.Group>(null!), scanner = useRef<THREE.Mesh>(null!), surface = useRef<THREE.Mesh>(null!);
  useEffect(() => {
    const o = new THREE.Object3D();
    for (let i = 0; i < 12; i++) {
      const a = ((i % 6) / 6) * Math.PI * 2 + 0.52, top = i > 5;
      o.position.set(Math.sin(a) * 1.55, top ? STAGE + TANK.h - 0.1 : STAGE + 0.1, Math.cos(a) * 1.55);
      o.rotation.set(0, a, 0);
      o.updateMatrix();
      clamps.current.setMatrixAt(i, o.matrix);
    }
    clamps.current.instanceMatrix.needsUpdate = true;
  }, []);
  useEffect(() => {
    // cada esquema es un vial encendido alrededor de la peana
    const o = new THREE.Object3D(), lit = color.clone().multiplyScalar(1.9), off = new THREE.Color("#0b2b30"), hot = color.clone().lerp(new THREE.Color("#fff"), 0.6).multiplyScalar(4);
    for (let i = 0; i < SLOTS; i++) {
      const slot = i % 2 ? (i + 1) / 2 : -i / 2, a = (slot / SLOTS) * Math.PI * 2;
      o.position.set(Math.sin(a) * 1.735, FLOOR_VIALS, Math.cos(a) * 1.735);
      o.rotation.set(0, a, 0);
      o.scale.setScalar(i === vial ? 1.5 : 1);
      o.updateMatrix();
      racks.current.setMatrixAt(i, o.matrix);
      racks.current.setColorAt(i, i === vial ? hot : i < vials ? lit : off);
    }
    racks.current.instanceMatrix.needsUpdate = true;
    if (racks.current.instanceColor) racks.current.instanceColor.needsUpdate = true;
  }, [vials, color, vial]);

  const isFocus = focus === cat.id && mode === "category";
  const active = hover === cat.id || isFocus;
  useFrame((_, dt) => {
    const t = world.uTime.value, p = world.uPower.value;
    // se encienden de una en una, con el parpadeo de un fluorescente al arrancar
    const k = THREE.MathUtils.clamp(p * 2.4 - 0.35 - index * 0.42, 0, 1);
    const flick = k > 0 && k < 1 ? (Math.sin(k * 70) > -0.2 ? k : k * 0.25) : k;
    const away = mode === "category" && !isFocus ? 0.35 : 1;
    easing.damp(shared.uOn, "value", flick * away, 0.06, dt);
    easing.damp(shared.uActive, "value", active ? 1 : 0, 0.28, dt);
    easing.damp(shared.uLevel, "value", 0.05 + (level - 0.05) * k, 0.9, dt);
    const on = shared.uOn.value;
    world.uTankOn.value[index] = on * (0.8 + 0.45 * shared.uActive.value);
    mats.neon.color.copy(color).multiplyScalar((1.35 + 0.9 * shared.uActive.value) * on + 0.02);
    mats.vial.color.setScalar(0.15 + 0.85 * on);
    surface.current.position.y = STAGE + TANK.h * shared.uLevel.value;
    scanner.current.position.y = STAGE + 0.02 + (shared.uScan.value + 0.1) * SCALE;
    scanner.current.visible = shared.uForm.value > 0.6;
    carousel.current.rotation.y = Math.sin(t * 0.18 + index) * 0.12;
  });

  return (
    <group
      position={[cat.position[0], 0, cat.position[2]]}
      onPointerOver={(e) => {
        e.stopPropagation();
        if (mode !== "home") return;
        setHover(cat.id);
        if (enter) (e.nativeEvent.target as HTMLElement).style.cursor = "pointer";
      }}
      onPointerOut={(e) => {
        (e.nativeEvent.target as HTMLElement).style.cursor = "";
        if (mode === "home") setHover(null);
      }}
      onClick={(e) => {
        e.stopPropagation();
        if (mode === "home" && enter) enter(cat.id);
      }}
    >
      <mesh geometry={PEDESTAL} material={metal} position-y={STAGE - TANK.base} />
      <mesh geometry={CAP} material={metal} position-y={STAGE + TANK.h} />
      <instancedMesh ref={clamps} args={[CLAMP, metal, 12]} raycast={() => null} />
      <mesh geometry={RINGS[0]} material={mats.neon} position-y={STAGE - 0.37} rotation-x={Math.PI / 2} raycast={() => null} />
      <mesh geometry={RINGS[1]} material={mats.neon} position-y={STAGE - 0.88} rotation-x={Math.PI / 2} raycast={() => null} />
      <mesh geometry={RINGS[2]} material={mats.neon} position-y={STAGE + TANK.h + 0.12} rotation-x={Math.PI / 2} raycast={() => null} />
      <group ref={carousel}>
        <instancedMesh ref={racks} args={[VIAL, mats.vial, SLOTS]} raycast={() => null} />
      </group>
      <mesh geometry={DISC} material={mats.stage} position-y={STAGE + 0.005} rotation-x={-Math.PI / 2} raycast={() => null} />
      <Specimen cat={cat} index={index} shared={shared} count={count} still={still} size={size} />
      <mesh ref={scanner} geometry={SCANNER} material={mats.neon} rotation-x={Math.PI / 2} raycast={() => null} />
      <mesh geometry={LIQUID} material={mats.liquid} position-y={MID} renderOrder={2} raycast={() => null} />
      <mesh ref={surface} geometry={DISC} material={mats.surface} rotation-x={-Math.PI / 2} renderOrder={3} raycast={() => null} />
      <points geometry={bubbles} material={mats.bubbles} position-y={MID} renderOrder={3} raycast={() => null} />
      <mesh geometry={GLASS} material={mats.glass} position-y={MID} renderOrder={4} />
      <mesh geometry={BEAM} material={mats.beam} position-y={STAGE + TANK.h + 2.9} renderOrder={1} raycast={() => null} />
    </group>
  );
}
const FLOOR_VIALS = STAGE - 0.57;
export const TANK_INDEX = Object.fromEntries(CATEGORIES.map((c, i) => [c.id, i]));
