"use client";
import { Environment, Lightformer } from "@react-three/drei";
import { useFrame } from "@react-three/fiber";
import { easing } from "maath";
import { useEffect, useMemo, useRef } from "react";
import * as THREE from "three";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import { CATEGORIES } from "@/lib/categories";
import { useHud } from "@/lib/hud-store";
import type { LabStats } from "@/lib/lab-stats";
import { dustMaterial, FLOOR, floorMaterial, STAGE, TANK, wallMaterial, world } from "./shaders";

const HOLO = new THREE.Color("#5fe3d0");
const TAU = Math.PI * 2;

/** Lo que se refleja en el metal: tubos de luz y los tres colores. Se calcula una sola vez. */
export function Studio() {
  return (
    <Environment frames={1} resolution={128}>
      <color attach="background" args={["#0b2126"]} />
      <Lightformer form="rect" intensity={5} color="#bff8ee" position={[0, 6, 3]} scale={[9, 0.5, 1]} rotation-x={Math.PI / 2} />
      <Lightformer form="rect" intensity={3} color="#bff8ee" position={[0, 6, -4]} scale={[9, 0.4, 1]} rotation-x={Math.PI / 2} />
      <Lightformer form="rect" intensity={2.4} color="#5fe3d0" position={[-7, 1.5, 3]} scale={[0.5, 7, 1]} rotation-y={Math.PI / 2} />
      <Lightformer form="rect" intensity={2.4} color="#8fd0ff" position={[7, 1.5, 3]} scale={[0.5, 7, 1]} rotation-y={-Math.PI / 2} />
      <Lightformer form="rect" intensity={3.2} color="#e8fffb" position={[0, 2.2, 9]} scale={[14, 0.5, 1]} />
      <Lightformer form="rect" intensity={1} color="#2a7f84" position={[0, -2, 8]} scale={[16, 3, 1]} />
    </Environment>
  );
}

export function Shell() {
  const mats = useMemo(() => ({ floor: floorMaterial(), wall: wallMaterial() }), []);
  useEffect(() => () => Object.values(mats).forEach((m) => m.dispose()), [mats]);
  return (
    <>
      <mesh material={mats.floor} position-y={FLOOR} rotation-x={-Math.PI / 2}>
        <planeGeometry args={[70, 60]} />
      </mesh>
      <mesh material={mats.wall} position={[0, 4, 3]}>
        <cylinderGeometry args={[15, 15, 14, 96, 1, true]} />
      </mesh>
    </>
  );
}

export function Dust({ count, size }: { count: number; size: { value: number } }) {
  const mat = useMemo(() => dustMaterial(size), [size]);
  const geo = useMemo(() => {
    const g = new THREE.BufferGeometry(), p = new Float32Array(count * 3), r = new Float32Array(count * 4).map(() => Math.random());
    for (let i = 0; i < count; i++) p.set([(Math.random() - 0.5) * 22, Math.random() * 8, (Math.random() - 0.5) * 16 - 1], i * 3);
    g.setAttribute("position", new THREE.BufferAttribute(p, 3));
    g.setAttribute("rnd", new THREE.BufferAttribute(r, 4));
    g.boundingSphere = new THREE.Sphere(new THREE.Vector3(), 40);
    return g;
  }, [count]);
  return <points geometry={geo} material={mat} />;
}

/* ───────── compuerta del fondo, con la retícula de microscopio ───────── */
function ring(r: number, w: number, start = 0, len = TAU) {
  return new THREE.RingGeometry(r, r + w, Math.max(16, Math.round((len / TAU) * 160)), 1, start, len);
}
function ticks(r: number, n: number, len: number, w: number, every: number) {
  const parts: THREE.BufferGeometry[] = [];
  for (let i = 0; i < n; i++) {
    const g = new THREE.PlaneGeometry(i % every === 0 ? len * 2.2 : len, w);
    g.translate(r, 0, 0);
    g.rotateZ((i / n) * TAU);
    parts.push(g);
  }
  return mergeGeometries(parts);
}
export function Gate({ metal }: { metal: THREE.Material }) {
  const a = useRef<THREE.Mesh>(null!), b = useRef<THREE.Mesh>(null!), c = useRef<THREE.Mesh>(null!), bolts = useRef<THREE.InstancedMesh>(null!);
  const kit = useMemo(() => {
    const hot = new THREE.MeshBasicMaterial({ toneMapped: false, transparent: true, side: THREE.DoubleSide });
    const dim = new THREE.MeshBasicMaterial({ toneMapped: false, transparent: true, opacity: 0.8, side: THREE.DoubleSide });
    return {
      hot, dim,
      frame: mergeGeometries([new THREE.TorusGeometry(4.35, 0.26, 14, 120), new THREE.TorusGeometry(3.95, 0.09, 10, 120), new THREE.TorusGeometry(4.75, 0.08, 8, 120)]),
      outer: mergeGeometries([ticks(3.62, 180, 0.1, 0.014, 5), ring(3.8, 0.018)]),
      mid: mergeGeometries([ring(3.08, 0.07, 0.2, 1.4), ring(3.08, 0.07, 2.4, 0.5), ring(3.08, 0.07, 3.6, 2)]),
      inner: mergeGeometries([ticks(2.45, 72, 0.16, 0.03, 6), ring(2.12, 0.16, 0.6, 0.9), ring(2.12, 0.16, 4, 1.6), ring(1.5, 0.016)]),
    };
  }, []);
  useEffect(() => {
    const o = new THREE.Object3D();
    for (let i = 0; i < 16; i++) {
      const t = ((i + 0.5) / 16) * TAU;
      o.position.set(Math.cos(t) * 4.4, Math.sin(t) * 4.4, 0.16);
      o.rotation.z = t;
      o.updateMatrix();
      bolts.current.setMatrixAt(i, o.matrix);
    }
    bolts.current.instanceMatrix.needsUpdate = true;
  }, []);
  useFrame((_, dt) => {
    const p = world.uPower.value, s = world.uSpeed;
    a.current.rotation.z += dt * 0.05 * s;
    b.current.rotation.z -= dt * 0.1 * s;
    c.current.rotation.z += dt * 0.2 * s;
    kit.hot.color.copy(HOLO).multiplyScalar(1.5 * p);
    kit.dim.color.copy(HOLO).multiplyScalar(0.42 * p);
  });
  return (
    <group position={[0, 1.75, -8.4]}>
      <mesh position-z={-0.25}>
        <circleGeometry args={[4.3, 64]} />
        <meshBasicMaterial color="#020d11" toneMapped={false} />
      </mesh>
      <mesh geometry={kit.frame} material={metal} />
      <instancedMesh ref={bolts} args={[undefined, metal as THREE.MeshStandardMaterial, 16]}>
        <boxGeometry args={[0.62, 0.3, 0.3]} />
      </instancedMesh>
      <mesh ref={a} geometry={kit.outer} material={kit.dim} />
      <mesh ref={b} geometry={kit.mid} material={kit.hot} />
      <mesh ref={c} geometry={kit.inner} material={kit.dim} />
    </group>
  );
}

/* ───────── techo: raíl, tuberías y cables hasta cada cápsula ───────── */
export function Ceiling({ metal }: { metal: THREE.Material }) {
  const geo = useMemo(() => {
    const parts: THREE.BufferGeometry[] = [];
    const tube = (pts: number[][], r: number) => parts.push(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts.map((p) => new THREE.Vector3(...(p as [number, number, number])))), 36, r, 8));
    const top = STAGE + TANK.h;
    CATEGORIES.forEach(({ position: [x, , z] }, i) => {
      const s = i === 2 ? -1 : 1;
      tube([[x - 0.95 * s, top + 0.3, z - 0.75], [x - 1.25 * s, top + 1, z - 1.3], [x - 1.1 * s, 4.1, z - 2.2], [x - 0.9 * s, 5.6, z - 2.6]], 0.13);
      tube([[x + 0.6 * s, top + 0.4, z - 0.95], [x + 1.1 * s, top + 1.3, z - 1.3], [x + 0.7 * s, 4.3, z - 1.9], [x + 1.1 * s, 5.8, z - 2.2]], 0.085);
      tube([[x + 0.8 * s, top + 0.4, z - 0.8], [x + 1.5 * s, top + 1.0, z - 1.4], [x + 1.2 * s, 4.0, z - 2.3], [x + 1.6 * s, 5.8, z - 2.4]], 0.05);
      const lamp = new THREE.CylinderGeometry(0.62, 0.95, 0.5, 40, 1, true);
      lamp.translate(x, 5.05, z);
      parts.push(lamp);
    });
    const rail = new THREE.BoxGeometry(17, 0.16, 0.3);
    rail.translate(0, 5.0, 1.05);
    parts.push(rail);
    return mergeGeometries(parts.map((g) => (g.index ? g : g)));
  }, []);
  return <mesh geometry={geo} material={metal} />;
}

/* ───────── brazos que escanean la cápsula activa ───────── */
const L1 = 1.35, L2 = 1.25;
export function Arm({ x, metal, calm }: { x: number; metal: THREE.Material; calm: boolean }) {
  const upper = useRef<THREE.Mesh>(null!), lower = useRef<THREE.Mesh>(null!), head = useRef<THREE.Group>(null!), beam = useRef<THREE.Mesh>(null!), elbow = useRef<THREE.Mesh>(null!), car = useRef<THREE.Group>(null!);
  const kit = useMemo(() => {
    const seg = (l: number, r0: number, r1: number) => {
      const g = mergeGeometries([new THREE.CylinderGeometry(r1, r0, l * 0.86, 14), new THREE.CylinderGeometry(r0 * 0.42, r0 * 0.42, l, 8).translate(r0 * 1.15, 0, 0)]);
      g.translate(0, l / 2, 0);
      return g;
    };
    const fan = new THREE.BufferGeometry();
    fan.setAttribute("position", new THREE.BufferAttribute(new Float32Array([0, 0, 0, -0.8, 0, 1, 0, 0, 1, 0, 0, 0, 0, 0, 1, 0.8, 0, 1]), 3));
    fan.setAttribute("color", new THREE.BufferAttribute(new Float32Array([1, 1, 1, 0, 0, 0, 0.14, 0.14, 0.14, 1, 1, 1, 0.14, 0.14, 0.14, 0, 0, 0]), 3));
    return {
      up: seg(L1, 0.1, 0.075), low: seg(L2, 0.075, 0.05), fan,
      ray: new THREE.MeshBasicMaterial({ toneMapped: false, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide, vertexColors: true }),
      eye: new THREE.MeshBasicMaterial({ toneMapped: false }),
      tint: HOLO.clone(), tip: new THREE.Vector3(x, 3.2, 1.6), aim: new THREE.Vector3(x, 1, 0), v: Array.from({ length: 6 }, () => new THREE.Vector3()), q: new THREE.Vector3(0, 1, 0), base: x,
    };
  }, [x]);
  useFrame((_, dt) => {
    const { hover, focus, mode } = useHud.getState();
    const id = mode === "category" ? focus : hover, i = CATEGORIES.findIndex((c) => c.id === id), t = world.uTime.value;
    const [root, tip, aim, mid, dir, n] = kit.v;
    // cada brazo atiende a la cápsula que tiene cerca; si no hay ninguna activa, vigila
    const mine = i >= 0 && Math.abs(CATEGORIES[i].position[0] - x) < 3;
    const T = i >= 0 ? CATEGORIES[i] : CATEGORIES[x < 0 ? (Math.floor(t / 9) % 2 ? 0 : 1) : Math.floor(t / 9) % 2 ? 2 : 1];
    const side = Math.sign(x - T.position[0]) || 1, wob = calm ? 0 : Math.sin(t * 0.7 + x);
    tip.set(T.position[0] + side * (i >= 0 ? 1.75 : 1.5) + wob * 0.1, (i >= 0 ? 1.75 : 2.5) + wob * 0.26, T.position[2] + (i >= 0 ? 1.95 : 1.8));
    aim.set(T.position[0], 0.5 + Math.sin(t * 0.8 + x) * 0.5, T.position[2]);
    if (i >= 0 && !mine) tip.set(x + side * 0.4, 3.3, 1.9);
    easing.damp(kit, "base", THREE.MathUtils.clamp(tip.x + side * 0.7, x - 1.1, x + 1.1), 0.7, dt);
    easing.damp3(kit.tip, tip, 0.55, dt);
    easing.damp3(kit.aim, aim, 0.4, dt);
    root.set(kit.base, 4.75, 1.05);
    dir.subVectors(kit.tip, root);
    const D = Math.min(dir.length(), (L1 + L2) * 0.995);
    dir.normalize();
    n.set(-side, 0.15, 0.6).addScaledVector(dir, -n.dot(dir)).normalize();
    const a = (L1 * L1 - L2 * L2 + D * D) / (2 * D);
    mid.copy(root).addScaledVector(dir, a).addScaledVector(n, Math.sqrt(Math.max(0, L1 * L1 - a * a)));
    tip.copy(root).addScaledVector(dir, D);
    car.current.position.copy(root);
    upper.current.position.copy(root);
    upper.current.quaternion.setFromUnitVectors(kit.q, dir.subVectors(mid, root).normalize());
    elbow.current.position.copy(mid);
    lower.current.position.copy(mid);
    lower.current.quaternion.setFromUnitVectors(kit.q, dir.subVectors(tip, mid).normalize());
    head.current.position.copy(tip);
    head.current.lookAt(kit.aim);
    const L = tip.distanceTo(kit.aim), on = world.uPower.value * (i >= 0 ? (mine ? 1 : 0) : 0.35);
    beam.current.scale.set(1, 1, L * 0.8);
    easing.dampC(kit.tint, T.color, 0.3, dt);
    kit.ray.color.copy(kit.tint).multiplyScalar(0.42 * on * (0.75 + 0.25 * Math.sin(t * 23)));
    kit.eye.color.copy(kit.tint).multiplyScalar(0.3 + 2.2 * on);
  });
  return (
    <>
      <group ref={car}>
        <mesh material={metal} position-y={0.12}>
          <boxGeometry args={[0.52, 0.26, 0.46]} />
        </mesh>
        <mesh material={metal}>
          <sphereGeometry args={[0.15, 18, 14]} />
        </mesh>
      </group>
      <mesh ref={upper} geometry={kit.up} material={metal} />
      <mesh ref={elbow} material={metal}>
        <sphereGeometry args={[0.125, 18, 14]} />
      </mesh>
      <mesh ref={lower} geometry={kit.low} material={metal} />
      <group ref={head}>
        <mesh material={metal} rotation-x={Math.PI / 2}>
          <cylinderGeometry args={[0.075, 0.12, 0.26, 18]} />
        </mesh>
        <mesh material={kit.eye} position-z={0.135} rotation-x={Math.PI / 2}>
          <torusGeometry args={[0.055, 0.014, 8, 24]} />
        </mesh>
        <mesh ref={beam} geometry={kit.fan} material={kit.ray} position-z={0.14} frustumCulled={false} />
      </group>
    </>
  );
}

/* ───────── pantallas con datos de verdad ───────── */
function drawScreen(c: HTMLCanvasElement, kind: "week" | "mastery", s: LabStats) {
  const g = c.getContext("2d")!, W = c.width, H = c.height;
  const font = getComputedStyle(document.body).getPropertyValue("--font-display").trim() || "system-ui";
  const t = (txt: string, x: number, y: number, size: number, fill: string, w = 500, align: CanvasTextAlign = "left") => {
    g.font = `${w} ${size}px ${font}, system-ui, sans-serif`;
    g.fillStyle = fill;
    g.textAlign = align;
    g.fillText(txt, x, y);
  };
  g.clearRect(0, 0, W, H);
  g.fillStyle = "rgba(6,44,50,.55)";
  g.fillRect(0, 0, W, H);
  g.strokeStyle = "rgba(95,227,208,.7)";
  g.lineWidth = 3;
  g.strokeRect(2, 2, W - 4, H - 4);
  g.fillStyle = "rgba(95,227,208,.06)";
  for (let y = 0; y < H; y += 6) g.fillRect(0, y, W, 2);
  if (kind === "week") {
    t("Repasos de la semana", 28, 50, 27, "#dffaf5");
    const max = Math.max(4, ...s.week.map((d) => d.n)), w = (W - 56) / 7;
    s.week.forEach((d, i) => {
      const h = (d.n / max) * (H - 175), x = 28 + i * w;
      g.fillStyle = "rgba(95,227,208,.16)";
      g.fillRect(x + 7, 92, w - 14, H - 160);
      g.fillStyle = i ? "#5fe3d0" : "#ffbe5c";
      g.fillRect(x + 7, H - 68 - h, w - 14, h);
      if (d.n) t(String(d.n), x + w / 2, H - 78 - h, 24, "#e6fbf7", 600, "center");
      t(d.label, x + w / 2, H - 30, 23, i ? "#94bdb8" : "#ffbe5c", 500, "center");
    });
  } else {
    t("Técnicas afianzadas", 28, 50, 27, "#dffaf5");
    CATEGORIES.forEach((cat, i) => {
      const y = 96 + i * 84, { known, total } = s.byCategory[cat.id], w = W - 56;
      t(cat.name, 28, y + 20, 25, cat.color, 600);
      t(total ? `${known} de ${total}` : "sin técnicas", W - 28, y + 20, 23, "#cfeee9", 500, "right");
      g.fillStyle = "rgba(255,255,255,.10)";
      g.fillRect(28, y + 34, w, 14);
      g.fillStyle = cat.color;
      g.fillRect(28, y + 34, total ? Math.max(4, (known / total) * w) : 0, 14);
    });
  }
}
export function Screen({ kind, stats, position, turn }: { kind: "week" | "mastery"; stats: LabStats; position: [number, number, number]; turn: number }) {
  const ref = useRef<THREE.Group>(null!);
  const kit = useMemo(() => {
    const c = document.createElement("canvas");
    c.width = 640;
    c.height = 360;
    const map = new THREE.CanvasTexture(c);
    map.colorSpace = THREE.SRGBColorSpace;
    map.anisotropy = 4;
    return { c, map, mat: new THREE.MeshBasicMaterial({ map, transparent: true, toneMapped: false, depthWrite: false, side: THREE.DoubleSide }) };
  }, []);
  useEffect(() => {
    const draw = () => {
      drawScreen(kit.c, kind, stats);
      kit.map.needsUpdate = true;
    };
    draw();
    void document.fonts?.ready.then(draw);
  }, [kit, kind, stats]);
  useFrame(() => {
    const p = THREE.MathUtils.clamp(world.uPower.value * 3 - 2, 0, 1);
    ref.current.scale.set(0.8, 0.8 * Math.max(0.001, p), 1);
    ref.current.position.y = position[1] + Math.sin(world.uTime.value * 0.6 + turn * 5) * 0.05 * world.uSpeed;
    kit.mat.color.setScalar(0.95 * p);
  });
  return (
    <group ref={ref} position={position} rotation-y={turn}>
      <mesh material={kit.mat}>
        <planeGeometry args={[2.9, 1.63]} />
      </mesh>
    </group>
  );
}
