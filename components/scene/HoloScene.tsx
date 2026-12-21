"use client";

import { Canvas, useFrame, useThree } from "@react-three/fiber";
import { Grid, PerformanceMonitor } from "@react-three/drei";
import { Bloom, EffectComposer, Noise, Vignette } from "@react-three/postprocessing";
import { easing } from "maath";
import { useEffect, useMemo, useRef, useState } from "react";
import * as THREE from "three";
import { CATEGORIES, type Category } from "@/lib/categories";
import { useHud } from "@/lib/hud-store";

const CYAN = new THREE.Color("#5fe3d0");

function useReducedMotion() {
  const [r, setR] = useState(false);
  useEffect(() => {
    const mq = window.matchMedia("(prefers-reduced-motion: reduce)");
    setR(mq.matches);
    const on = () => setR(mq.matches);
    mq.addEventListener("change", on);
    return () => mq.removeEventListener("change", on);
  }, []);
  return r;
}

/** color HDR para que el bloom lo haga brillar */
const glow = (hex: string, k = 2.2) => new THREE.Color(hex).multiplyScalar(k);

/* ───────────── cámara ───────────── */
function CameraRig({ calm }: { calm: boolean }) {
  const { mode, focus, warping } = useHud();
  const look = useRef(new THREE.Vector3(0, 0, 0));
  const { camera, pointer, size } = useThree();

  useFrame((_, dt) => {
    const cat = CATEGORIES.find((c) => c.id === focus);
    const p = new THREE.Vector3();
    const l = new THREE.Vector3();
    if (warping && cat) {
      l.set(...cat.position);
      p.set(cat.position[0], cat.position[1] + 0.1, cat.position[2] + 1.6);
    } else if (mode === "category" && cat) {
      const narrow = size.width / size.height < 0.8;
      l.set(cat.position[0] - (narrow ? 0 : 2.4), cat.position[1] + (narrow ? -2.2 : 0.2), cat.position[2]);
      p.set(l.x, l.y + 0.9, l.z + (narrow ? 9 : 6.4));
    } else if (mode === "editor") {
      l.set(0, -0.6, -2);
      p.set(0, 5.5, 11);
    } else if (size.width / size.height < 0.8) {
      // móvil en vertical: alejar y subir los hologramas por encima de las tarjetas
      l.set(0, -2.6, -0.5);
      p.set(0, 0.6, 14.5);
    } else {
      l.set(0, 0.15, -0.5);
      p.set(0, 1.25, 8.6);
    }
    const par = calm ? 0 : mode === "editor" ? 0.15 : 0.55;
    p.x += pointer.x * par;
    p.y += pointer.y * par * 0.5;
    const speed = warping ? 0.55 : 0.9;
    easing.damp3(camera.position, p, speed, dt);
    easing.damp3(look.current, l, speed, dt);
    camera.lookAt(look.current);
    const pc = camera as THREE.PerspectiveCamera;
    easing.damp(pc, "fov", warping ? 70 : 42, 0.5, dt);
    pc.updateProjectionMatrix();
  });
  return null;
}

/* ───────────── núcleo: anillos HUD al fondo ───────────── */
function Ticks({ radius, count, size, color }: { radius: number; count: number; size: [number, number]; color: THREE.Color }) {
  const ref = useRef<THREE.InstancedMesh>(null!);
  useEffect(() => {
    const m = new THREE.Object3D();
    for (let i = 0; i < count; i++) {
      const a = (i / count) * Math.PI * 2;
      m.position.set(Math.cos(a) * radius, Math.sin(a) * radius, 0);
      m.rotation.z = a;
      const long = i % 6 === 0 ? 2.2 : 1;
      m.scale.set(long, 1, 1);
      m.updateMatrix();
      ref.current.setMatrixAt(i, m.matrix);
    }
    ref.current.instanceMatrix.needsUpdate = true;
  }, [radius, count]);
  return (
    <instancedMesh ref={ref} args={[undefined, undefined, count]}>
      <planeGeometry args={size} />
      <meshBasicMaterial color={color} toneMapped={false} transparent opacity={0.8} />
    </instancedMesh>
  );
}

function Arc({ r, w, start, len, color, opacity = 1 }: { r: number; w: number; start: number; len: number; color: THREE.Color; opacity?: number }) {
  return (
    <mesh>
      <ringGeometry args={[r, r + w, 128, 1, start, len]} />
      <meshBasicMaterial color={color} toneMapped={false} transparent opacity={opacity} side={THREE.DoubleSide} />
    </mesh>
  );
}

function Core({ speed }: { speed: number }) {
  const a = useRef<THREE.Group>(null!);
  const b = useRef<THREE.Group>(null!);
  const c = useRef<THREE.Group>(null!);
  const dim = useMemo(() => CYAN.clone().multiplyScalar(0.55), []);
  const hot = useMemo(() => glow("#5fe3d0", 1.8), []);
  useFrame((_, dt) => {
    a.current.rotation.z += dt * 0.06 * speed;
    b.current.rotation.z -= dt * 0.11 * speed;
    c.current.rotation.z += dt * 0.22 * speed;
  });
  return (
    <group position={[0, 0.15, -6.5]} scale={1.2}>
      <group ref={a}>
        <Ticks radius={3.6} count={180} size={[0.09, 0.012]} color={dim} />
        <Arc r={3.85} w={0.02} start={0} len={Math.PI * 2} color={dim} opacity={0.5} />
      </group>
      <group ref={b}>
        <Arc r={3.0} w={0.06} start={0.2} len={1.4} color={hot} />
        <Arc r={3.0} w={0.06} start={2.4} len={0.5} color={hot} />
        <Arc r={3.0} w={0.06} start={3.6} len={2.0} color={hot} />
        <Arc r={2.86} w={0.012} start={0} len={Math.PI * 2} color={dim} opacity={0.6} />
      </group>
      <group ref={c}>
        <Ticks radius={2.35} count={60} size={[0.16, 0.03]} color={dim} />
        <Arc r={2.1} w={0.14} start={0.6} len={0.9} color={dim} opacity={0.55} />
        <Arc r={2.1} w={0.14} start={4.0} len={1.6} color={dim} opacity={0.55} />
      </group>
    </group>
  );
}

/* ───────────── partículas ───────────── */
function Dust({ speed }: { speed: number }) {
  const ref = useRef<THREE.Points>(null!);
  const positions = useMemo(() => {
    const n = 1400;
    const arr = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) {
      const r = 2 + Math.random() * 14;
      const a = Math.random() * Math.PI * 2;
      arr[i * 3] = Math.cos(a) * r;
      arr[i * 3 + 1] = -1.6 + Math.random() * 7;
      arr[i * 3 + 2] = Math.sin(a) * r - 3;
    }
    return arr;
  }, []);
  useFrame((_, dt) => {
    ref.current.rotation.y += dt * 0.012 * speed;
    const p = ref.current.geometry.attributes.position as THREE.BufferAttribute;
    for (let i = 0; i < p.count; i++) {
      let y = p.getY(i) + dt * 0.08 * speed;
      if (y > 5.4) y = -1.6;
      p.setY(i, y);
    }
    p.needsUpdate = true;
  });
  return (
    <points ref={ref}>
      <bufferGeometry>
        <bufferAttribute attach="attributes-position" args={[positions, 3]} />
      </bufferGeometry>
      <pointsMaterial size={0.025} color={glow("#a6f5ea", 1.4)} toneMapped={false} transparent opacity={0.7} sizeAttenuation depthWrite={false} />
    </points>
  );
}

/* ───────────── especímenes de cada categoría ───────────── */
function useLineGeometry(points: THREE.Vector3[]) {
  return useMemo(() => new THREE.BufferGeometry().setFromPoints(points), [points]);
}

/** Guardia: molécula (átomos enlazados) */
function Molecule({ color }: { color: THREE.Color }) {
  const atoms = useMemo(
    () =>
      [
        [0, 0, 0], [0.62, 0.32, 0.1], [-0.6, 0.36, -0.12], [0.08, -0.66, 0.2],
        [0.98, -0.28, -0.3], [-1.0, -0.22, 0.28], [0.32, 0.95, -0.35], [-0.42, -0.98, -0.4],
      ].map(([x, y, z]) => new THREE.Vector3(x, y, z)),
    [],
  );
  const bonds = useMemo(() => [[0, 1], [0, 2], [0, 3], [1, 4], [2, 5], [1, 6], [3, 7], [3, 4]], []);
  const pts = useMemo(() => bonds.flatMap(([a, b]) => [atoms[a], atoms[b]]), [atoms, bonds]);
  const geo = useLineGeometry(pts);
  const hot = useMemo(() => color.clone().multiplyScalar(2.4), [color]);
  return (
    <group scale={0.82}>
      <lineSegments geometry={geo}>
        <lineBasicMaterial color={hot} toneMapped={false} transparent opacity={0.9} />
      </lineSegments>
      {atoms.map((a, i) => (
        <group key={i} position={a}>
          <mesh>
            <icosahedronGeometry args={[i === 0 ? 0.2 : 0.13, 1]} />
            <meshBasicMaterial color={hot} wireframe toneMapped={false} />
          </mesh>
          <mesh>
            <sphereGeometry args={[i === 0 ? 0.11 : 0.07, 16, 16]} />
            <meshBasicMaterial color={hot} toneMapped={false} />
          </mesh>
        </group>
      ))}
    </group>
  );
}

/** Pasajes: doble hélice de ADN */
function Helix({ color }: { color: THREE.Color }) {
  const { a, b, rungs } = useMemo(() => {
    const a: THREE.Vector3[] = [];
    const b: THREE.Vector3[] = [];
    const rungs: THREE.Vector3[] = [];
    const turns = 2.2, n = 120, r = 0.42, h = 2.1;
    for (let i = 0; i <= n; i++) {
      const t = (i / n) * Math.PI * 2 * turns;
      const y = (i / n) * h - h / 2;
      const p1 = new THREE.Vector3(Math.cos(t) * r, y, Math.sin(t) * r);
      const p2 = new THREE.Vector3(Math.cos(t + Math.PI) * r, y, Math.sin(t + Math.PI) * r);
      a.push(p1);
      b.push(p2);
      if (i % 6 === 0) rungs.push(p1, p2);
    }
    return { a, b, rungs };
  }, []);
  const ga = useLineGeometry(a);
  const gb = useLineGeometry(b);
  const gr = useLineGeometry(rungs);
  const hot = useMemo(() => color.clone().multiplyScalar(2.4), [color]);
  const soft = useMemo(() => color.clone().multiplyScalar(1.1), [color]);
  const strands = useMemo(() => {
    const m = new THREE.LineBasicMaterial({ color: hot, toneMapped: false });
    return [new THREE.Line(ga, m), new THREE.Line(gb, m)];
  }, [ga, gb, hot]);
  return (
    <group>
      <primitive object={strands[0]} />
      <primitive object={strands[1]} />
      <lineSegments geometry={gr}>
        <lineBasicMaterial color={soft} toneMapped={false} transparent opacity={0.75} />
      </lineSegments>
      <points geometry={gr}>
        <pointsMaterial size={0.07} color={hot} toneMapped={false} />
      </points>
    </group>
  );
}

/** Derribos: átomo con órbitas y electrones */
function Atom({ color, speed }: { color: THREE.Color; speed: number }) {
  const electrons = useRef<THREE.Group[]>([]);
  const hot = useMemo(() => color.clone().multiplyScalar(2.4), [color]);
  const orbits = useMemo(() => [0, Math.PI / 3, -Math.PI / 3], []);
  useFrame((state) => {
    const t = state.clock.elapsedTime * Math.max(speed, 0.15);
    electrons.current.forEach((g, i) => {
      if (!g) return;
      const a = t * (1.4 + i * 0.35) + i * 2;
      g.position.set(Math.cos(a) * 0.95, Math.sin(a) * 0.38, 0);
    });
  });
  return (
    <group>
      {[[0, 0, 0], [0.1, 0.08, 0.05], [-0.09, 0.06, -0.06], [0.02, -0.1, 0.08], [-0.05, -0.05, -0.1]].map((p, i) => (
        <mesh key={i} position={p as [number, number, number]}>
          <icosahedronGeometry args={[0.1, 1]} />
          <meshBasicMaterial color={hot} wireframe toneMapped={false} />
        </mesh>
      ))}
      {orbits.map((rot, i) => (
        <group key={i} rotation={[Math.PI / 2.4, 0, rot]}>
          <group rotation-x={Math.PI / 2}>
            <mesh scale={[1, 0.4, 1]}>
              <torusGeometry args={[0.95, 0.008, 6, 120]} />
              <meshBasicMaterial color={hot} toneMapped={false} transparent opacity={0.8} />
            </mesh>
          </group>
          <group rotation-x={Math.PI / 2}>
            <group ref={(g) => { if (g) electrons.current[i] = g; }}>
              <mesh>
                <sphereGeometry args={[0.055, 12, 12]} />
                <meshBasicMaterial color={hot} toneMapped={false} />
              </mesh>
            </group>
          </group>
        </group>
      ))}
    </group>
  );
}

/** Cámara de muestras: tubo de cristal con líquido y burbujas */
function Chamber({ color, speed, active }: { color: THREE.Color; speed: number; active: boolean }) {
  const bubbles = useRef<THREE.Points>(null!);
  const glass = useRef<THREE.MeshBasicMaterial>(null!);
  const R = 1.15, H = 2.9;
  const struts = useMemo(() => {
    const pts: THREE.Vector3[] = [];
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * Math.PI * 2;
      pts.push(new THREE.Vector3(Math.cos(a) * R, -H / 2, Math.sin(a) * R), new THREE.Vector3(Math.cos(a) * R, H / 2, Math.sin(a) * R));
    }
    return new THREE.BufferGeometry().setFromPoints(pts);
  }, []);
  const bubblePos = useMemo(() => {
    const n = 70;
    const arr = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) {
      const r = Math.sqrt(Math.random()) * (R - 0.15);
      const a = Math.random() * Math.PI * 2;
      arr[i * 3] = Math.cos(a) * r;
      arr[i * 3 + 1] = -H / 2 + Math.random() * H * 0.78;
      arr[i * 3 + 2] = Math.sin(a) * r;
    }
    return arr;
  }, []);
  useFrame((state, dt) => {
    const p = bubbles.current.geometry.attributes.position as THREE.BufferAttribute;
    for (let i = 0; i < p.count; i++) {
      let y = p.getY(i) + dt * (0.18 + (i % 5) * 0.05) * speed;
      if (y > H * 0.3) y = -H / 2;
      p.setY(i, y);
      p.setX(i, p.getX(i) + Math.sin(state.clock.elapsedTime * 2 + i) * 0.0008 * speed);
    }
    p.needsUpdate = true;
    easing.damp(glass.current, "opacity", active ? 0.06 : 0.028, 0.3, dt);
  });
  const rim = useMemo(() => color.clone().multiplyScalar(1.8), [color]);
  return (
    <group>
      <mesh>
        <cylinderGeometry args={[R, R, H, 48, 1, true]} />
        <meshBasicMaterial ref={glass} color={color} transparent opacity={0.05} side={THREE.DoubleSide} depthWrite={false} blending={THREE.AdditiveBlending} toneMapped={false} />
      </mesh>
      {/* líquido */}
      <mesh position={[0, -H / 2 + H * 0.4, 0]}>
        <cylinderGeometry args={[R * 0.97, R * 0.97, H * 0.8, 48, 1, true]} />
        <meshBasicMaterial color={color} transparent opacity={0.022} side={THREE.DoubleSide} depthWrite={false} blending={THREE.AdditiveBlending} toneMapped={false} />
      </mesh>
      <mesh position={[0, -H / 2 + H * 0.8, 0]} rotation-x={-Math.PI / 2}>
        <ringGeometry args={[R * 0.9, R * 0.97, 64]} />
        <meshBasicMaterial color={rim} transparent opacity={0.45} side={THREE.DoubleSide} toneMapped={false} />
      </mesh>
      <lineSegments geometry={struts}>
        <lineBasicMaterial color={color} transparent opacity={0.28} toneMapped={false} />
      </lineSegments>
      {[-H / 2, H / 2].map((y) => (
        <mesh key={y} position={[0, y, 0]} rotation-x={Math.PI / 2}>
          <torusGeometry args={[R, 0.022, 6, 64]} />
          <meshBasicMaterial color={rim} toneMapped={false} />
        </mesh>
      ))}
      <points ref={bubbles}>
        <bufferGeometry>
          <bufferAttribute attach="attributes-position" args={[bubblePos, 3]} />
        </bufferGeometry>
        <pointsMaterial size={0.035} color={rim} toneMapped={false} transparent opacity={0.8} depthWrite={false} />
      </points>
    </group>
  );
}

function Specimen({ cat, speed }: { cat: Category; speed: number }) {
  const { hover, focus, mode, setHover, enter } = useHud();
  const group = useRef<THREE.Group>(null!);
  const spin = useRef<THREE.Group>(null!);
  const color = useMemo(() => new THREE.Color(cat.color), [cat.color]);

  const isFocus = focus === cat.id && mode === "category";
  const active = hover === cat.id || isFocus;
  const hidden = (mode === "category" && focus !== cat.id) || mode === "editor";

  useFrame((state, dt) => {
    const t = state.clock.elapsedTime;
    spin.current.rotation.y += dt * (active ? 0.8 : 0.3) * speed;
    spin.current.position.y = 0.15 + Math.sin(t * 0.9 + cat.position[0]) * 0.07 * speed;
    const s = hidden ? 0.001 : isFocus ? 1.55 : active ? 1.1 : 1;
    easing.damp3(group.current.scale, [s, s, s], 0.35, dt);
  });

  return (
    <group
      ref={group}
      position={cat.position}
      onPointerOver={(e) => {
        e.stopPropagation();
        if (mode === "home") setHover(cat.id);
      }}
      onPointerOut={() => mode === "home" && setHover(null)}
      onClick={(e) => {
        e.stopPropagation();
        if (mode === "home" && enter) enter(cat.id);
      }}
    >
      <Chamber color={color} speed={speed} active={active} />
      <group ref={spin}>
        {cat.id === "guardia" && <Molecule color={color} />}
        {cat.id === "pasajes" && <Helix color={color} />}
        {cat.id === "derribos" && <Atom color={color} speed={speed} />}
      </group>
      {/* peana */}
      <group position={[0, -1.5, 0]} rotation-x={-Math.PI / 2}>
        <mesh>
          <ringGeometry args={[1.25, 1.3, 96]} />
          <meshBasicMaterial color={glow(cat.color, 1.6)} toneMapped={false} transparent opacity={0.75} />
        </mesh>
        <mesh>
          <ringGeometry args={[1.42, 1.5, 96, 1, 0, Math.PI * 0.55]} />
          <meshBasicMaterial color={color} toneMapped={false} transparent opacity={0.5} />
        </mesh>
      </group>
      <mesh visible={false}>
        <cylinderGeometry args={[1.25, 1.25, 3, 12]} />
      </mesh>
    </group>
  );
}

/* ───────────── retícula de microscopio al fondo ───────────── */
function Reticle() {
  const geo = useMemo(() => {
    const pts: THREE.Vector3[] = [];
    const L = 4.6;
    pts.push(new THREE.Vector3(-L, 0, 0), new THREE.Vector3(-1.2, 0, 0), new THREE.Vector3(1.2, 0, 0), new THREE.Vector3(L, 0, 0));
    pts.push(new THREE.Vector3(0, -L, 0), new THREE.Vector3(0, -1.2, 0), new THREE.Vector3(0, 1.2, 0), new THREE.Vector3(0, L, 0));
    for (let i = -8; i <= 8; i++) {
      if (i === 0) continue;
      const k = i * 0.45, len = i % 4 === 0 ? 0.16 : 0.07;
      pts.push(new THREE.Vector3(k, -len, 0), new THREE.Vector3(k, len, 0));
      pts.push(new THREE.Vector3(-len, k, 0), new THREE.Vector3(len, k, 0));
    }
    return new THREE.BufferGeometry().setFromPoints(pts);
  }, []);
  return (
    <lineSegments geometry={geo} position={[0, 0.15, -6.5]} scale={1.2}>
      <lineBasicMaterial color={CYAN.clone().multiplyScalar(0.5)} transparent opacity={0.55} toneMapped={false} />
    </lineSegments>
  );
}

/* ───────────── escena ───────────── */
function Scene() {
  const reduced = useReducedMotion();
  const mode = useHud((s) => s.mode);
  const speed = reduced ? 0.12 : mode === "editor" ? 0.35 : 1;
  return (
    <>
      <color attach="background" args={["#020c10"]} />
      <fog attach="fog" args={["#020c10", 9, 26]} />
      <CameraRig calm={reduced} />
      <Core speed={speed} />
      <Dust speed={speed} />
      <Reticle />
      {CATEGORIES.map((c) => (
        <Specimen key={c.id} cat={c} speed={speed} />
      ))}
      <Grid
        position={[0, -1.6, 0]}
        args={[60, 60]}
        cellSize={0.5}
        cellThickness={0.5}
        cellColor="#0d3a3c"
        sectionSize={2.5}
        sectionThickness={1}
        sectionColor="#1b7377"
        fadeDistance={24}
        fadeStrength={1.4}
        infiniteGrid
      />
      <EffectComposer multisampling={0}>
        <Bloom mipmapBlur intensity={1.15} luminanceThreshold={0.25} luminanceSmoothing={0.2} radius={0.7} />
        <Noise opacity={0.035} />
        <Vignette eskil={false} offset={0.2} darkness={0.85} />
      </EffectComposer>
    </>
  );
}

export default function HoloScene() {
  const [dpr, setDpr] = useState<number | [number, number]>([1, 1.75]);
  const mode = useHud((s) => s.mode);
  // En el editor el 3D queda de fondo: tras la transición se congela para dejar la GPU al esquema
  const [frozen, setFrozen] = useState(false);
  useEffect(() => {
    if (mode !== "editor") {
      setFrozen(false);
      return;
    }
    const t = setTimeout(() => setFrozen(true), 1400);
    return () => clearTimeout(t);
  }, [mode]);
  // Pausa también cuando la pestaña no está visible
  const [hidden, setHidden] = useState(false);
  useEffect(() => {
    const on = () => setHidden(document.hidden);
    document.addEventListener("visibilitychange", on);
    return () => document.removeEventListener("visibilitychange", on);
  }, []);
  return (
    <div className={`holo-canvas ${mode === "editor" ? "is-dim" : ""}`} aria-hidden>
      <Canvas
        frameloop={frozen || hidden ? "never" : "always"}
        dpr={mode === "editor" ? 1 : dpr}
        camera={{ position: [0, 1.25, 12], fov: 42, near: 0.1, far: 80 }}
        gl={{ antialias: false, powerPreference: "high-performance", alpha: false }}
        flat
      >
        <PerformanceMonitor onDecline={() => setDpr(1)} onIncline={() => setDpr([1, 1.75])} flipflops={3} onFallback={() => setDpr(1)} />
        <Scene />
      </Canvas>
    </div>
  );
}
