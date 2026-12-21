"use client";

import { Canvas, useFrame, useThree } from "@react-three/fiber";
import { Grid, PerformanceMonitor } from "@react-three/drei";
import { Bloom, EffectComposer, Noise, Vignette } from "@react-three/postprocessing";
import { easing } from "maath";
import { useEffect, useMemo, useRef, useState } from "react";
import * as THREE from "three";
import { CATEGORIES, type Category } from "@/lib/categories";
import { useHud } from "@/lib/hud-store";

const CYAN = new THREE.Color("#5ad7ff");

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
  const hot = useMemo(() => glow("#5ad7ff", 1.8), []);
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
      <pointsMaterial size={0.025} color={glow("#9fe6ff", 1.4)} toneMapped={false} transparent opacity={0.7} sizeAttenuation depthWrite={false} />
    </points>
  );
}

/* ───────────── glifos de cada categoría ───────────── */
function GlyphGeometry({ id }: { id: Category["id"] }) {
  const geo = useMemo(() => {
    if (id === "guardia") return new THREE.EdgesGeometry(new THREE.IcosahedronGeometry(0.95, 1));
    if (id === "pasajes") {
      const a = new THREE.TorusGeometry(0.78, 0.16, 6, 28);
      const b = a.clone().rotateY(Math.PI / 2).rotateX(Math.PI / 5);
      const ea = new THREE.EdgesGeometry(a, 1);
      const eb = new THREE.EdgesGeometry(b, 1);
      const pos = new Float32Array([...(ea.attributes.position.array as Float32Array), ...(eb.attributes.position.array as Float32Array)]);
      const g = new THREE.BufferGeometry();
      g.setAttribute("position", new THREE.BufferAttribute(pos, 3));
      return g;
    }
    return new THREE.EdgesGeometry(new THREE.OctahedronGeometry(1.05, 0));
  }, [id]);
  return <primitive object={geo} attach="geometry" />;
}

function Glyph({ cat, speed }: { cat: Category; speed: number }) {
  const { hover, focus, mode, setHover, enter } = useHud();
  const group = useRef<THREE.Group>(null!);
  const spin = useRef<THREE.Group>(null!);
  const lineMat = useRef<THREE.LineBasicMaterial>(null!);
  const beam = useRef<THREE.MeshBasicMaterial>(null!);
  const scan = useRef<THREE.Mesh>(null!);
  const base = useMemo(() => new THREE.Color(cat.color), [cat.color]);

  const isFocus = focus === cat.id && mode === "category";
  const active = hover === cat.id || isFocus;
  const hidden = mode === "category" && focus !== cat.id;

  useFrame((state, dt) => {
    const t = state.clock.elapsedTime;
    spin.current.rotation.y += dt * (active ? 0.9 : 0.35) * speed;
    spin.current.rotation.x = Math.sin(t * 0.4 + cat.position[0]) * 0.25 * speed;
    group.current.position.y = cat.position[1] + Math.sin(t * 0.8 + cat.position[0]) * 0.08 * speed;
    const s = hidden ? 0.001 : isFocus ? 1.7 : active ? 1.18 : 1;
    easing.damp3(group.current.scale, [s, s, s], 0.35, dt);
    easing.dampC(lineMat.current.color, base.clone().multiplyScalar(active ? 3.2 : 1.5), 0.25, dt);
    const k = (t * 0.45 * Math.max(speed, 0.2) + cat.position[0] * 0.1) % 1;
    scan.current.position.y = -1.4 + k * 2.6;
    const sc = 1 - Math.abs(k - 0.5) * 0.5;
    scan.current.scale.setScalar(sc);
    beam.current.opacity = (active ? 0.9 : 0.35) * Math.sin(k * Math.PI);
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
      <group ref={spin}>
        <lineSegments>
          <GlyphGeometry id={cat.id} />
          <lineBasicMaterial ref={lineMat} toneMapped={false} transparent opacity={0.95} />
        </lineSegments>
        <mesh scale={0.55}>
          <icosahedronGeometry args={[1, 2]} />
          <meshBasicMaterial color={base} transparent opacity={0.06} toneMapped={false} />
        </mesh>
      </group>
      {/* peana */}
      <group position={[0, -1.45, 0]} rotation-x={-Math.PI / 2}>
        <mesh>
          <ringGeometry args={[0.9, 0.93, 96]} />
          <meshBasicMaterial color={glow(cat.color, 1.6)} toneMapped={false} transparent opacity={0.8} />
        </mesh>
        <mesh>
          <ringGeometry args={[1.08, 1.2, 96, 1, 0, Math.PI * 0.6]} />
          <meshBasicMaterial color={base} toneMapped={false} transparent opacity={0.5} />
        </mesh>
        <mesh>
          <circleGeometry args={[0.88, 64]} />
          <meshBasicMaterial color={base} transparent opacity={0.05} toneMapped={false} />
        </mesh>
      </group>
      {/* anillo de escaneo que recorre el holograma */}
      <mesh ref={scan} rotation-x={-Math.PI / 2}>
        <ringGeometry args={[1.12, 1.16, 96]} />
        <meshBasicMaterial ref={beam} color={glow(cat.color, 2)} transparent opacity={0.1} side={THREE.DoubleSide} depthWrite={false} blending={THREE.AdditiveBlending} toneMapped={false} />
      </mesh>
      {/* hitbox invisible para el hover */}
      <mesh visible={false}>
        <sphereGeometry args={[1.3, 12, 12]} />
      </mesh>
    </group>
  );
}

/* ───────────── escena ───────────── */
function Scene() {
  const reduced = useReducedMotion();
  const mode = useHud((s) => s.mode);
  const speed = reduced ? 0.12 : mode === "editor" ? 0.35 : 1;
  return (
    <>
      <color attach="background" args={["#020a12"]} />
      <fog attach="fog" args={["#020a12", 9, 26]} />
      <CameraRig calm={reduced} />
      <Core speed={speed} />
      <Dust speed={speed} />
      {CATEGORIES.map((c) => (
        <Glyph key={c.id} cat={c} speed={speed} />
      ))}
      <Grid
        position={[0, -1.6, 0]}
        args={[60, 60]}
        cellSize={0.5}
        cellThickness={0.5}
        cellColor="#0f3a52"
        sectionSize={2.5}
        sectionThickness={1}
        sectionColor="#1d6f94"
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
  return (
    <div className={`holo-canvas ${mode === "editor" ? "is-dim" : ""}`} aria-hidden>
      <Canvas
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
