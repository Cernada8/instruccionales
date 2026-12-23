"use client";

import { Canvas, useFrame, useThree } from "@react-three/fiber";
import { PerformanceMonitor } from "@react-three/drei";
import { Bloom, EffectComposer, Noise, ToneMapping, Vignette } from "@react-three/postprocessing";
import { easing } from "maath";
import { ToneMappingMode } from "postprocessing";
import { useDeferredValue, useEffect, useMemo, useRef, useState } from "react";
import * as THREE from "three";
import { CATEGORIES } from "@/lib/categories";
import { useHud } from "@/lib/hud-store";
import { labStats } from "@/lib/lab-stats";
import { activeSchemas, useLibrary } from "@/lib/library";
import { Arm, Ceiling, Dust, Gate, Screen, Shell, Studio } from "./lab/Room";
import { FOG, STAGE, world } from "./lab/shaders";
import Tank from "./lab/Tank";

function useMedia(query: string) {
  const [on, set] = useState(() => window.matchMedia(query).matches);
  useEffect(() => {
    const mq = window.matchMedia(query), f = () => set(mq.matches);
    mq.addEventListener("change", f);
    return () => mq.removeEventListener("change", f);
  }, [query]);
  return on;
}

/* ───────────── cámara ───────────── */
function CameraRig({ calm }: { calm: boolean }) {
  const look = useRef(new THREE.Vector3(0, 0.6, 0));
  const v = useRef([new THREE.Vector3(), new THREE.Vector3()]);
  const roll = useRef({ z: 0 }), tour = useRef(-1);
  useFrame(({ camera, pointer, size }, dt) => {
    const { mode, focus, warping } = useHud.getState();
    const cat = CATEGORIES.find((c) => c.id === focus);
    const [p, l] = v.current, narrow = size.width / size.height < 0.8, t = world.uTime.value;
    if (warping && cat) {
      // se atraviesa el cristal hasta quedar dentro del líquido
      l.set(cat.position[0], STAGE + 1.1, cat.position[2]);
      p.set(cat.position[0], STAGE + 1.25, cat.position[2] + 1.9);
    } else if (mode === "category" && cat) {
      const a = calm ? 0 : Math.sin(t * 0.16) * 0.26;
      l.set(cat.position[0] - (narrow ? 0 : 2.15), STAGE + (narrow ? -0.9 : 1.05), cat.position[2]);
      const d = narrow ? 9.5 : 6.6;
      p.set(cat.position[0] - (narrow ? 0 : 1.5) + Math.sin(a) * d, STAGE + (narrow ? 1.6 : 1.7) + (calm ? 0 : Math.sin(t * 0.21) * 0.18), cat.position[2] + Math.cos(a) * d);
    } else if (mode === "editor") {
      // se deja atrás las cápsulas: detrás del esquema solo queda la compuerta
      l.set(0, 1.75, -8.4);
      p.set(0, 1.9, -2.7);
    } else if (narrow) {
      // en el móvil no caben las tres: la cámara las va recorriendo y la tarjeta de cada una se enciende
      const i = calm ? 1 : Math.floor(t / 7.5) % 3, c = CATEGORIES[i].position;
      if (tour.current !== i && !calm) useHud.getState().setHover(CATEGORIES[(tour.current = i)].id);
      l.set(c[0], -1.5, c[2]);
      p.set(c[0] + 0.5, 1.3, c[2] + 13);
    } else {
      l.set(0, 0.08, 0);
      p.set(calm ? 0 : Math.sin(t * 0.11) * 0.35, 1.45, size.width / size.height > 1.85 ? 10.4 : 11.3);
    }
    const par = calm ? 0 : mode === "editor" ? 0.1 : mode === "category" ? 0.45 : 0.8;
    p.x += pointer.x * par;
    p.y += pointer.y * par * 0.4;
    const speed = warping ? 0.42 : 0.85;
    easing.damp3(camera.position, p, speed, dt);
    easing.damp3(look.current, l, speed, dt);
    camera.lookAt(look.current);
    easing.damp(roll.current, "z", warping && !calm ? 0.07 : 0, 0.4, dt);
    camera.rotateZ(roll.current.z);
    const pc = camera as THREE.PerspectiveCamera;
    if (easing.damp(pc, "fov", warping ? 74 : 40, 0.45, dt)) pc.updateProjectionMatrix();
  });
  return null;
}

/* ───────────── luz general y reloj ───────────── */
const LIT = "laboratorio.encendido";
function Power({ calm }: { calm: boolean }) {
  const start = useRef<number | null>(null);
  const quick = useRef(false);
  useEffect(() => {
    // la secuencia de encendido se ve una vez por visita
    quick.current = calm || sessionStorage.getItem(LIT) === "1";
    sessionStorage.setItem(LIT, "1");
  }, [calm]);
  useFrame((_, dt) => {
    const d = Math.min(dt, 0.05), mode = useHud.getState().mode;
    world.uTime.value += d * (calm ? 0.15 : mode === "editor" ? 0.4 : 1);
    world.uSpeed = calm ? 0.1 : 1;
    start.current = (start.current ?? 0) + d;
    const p = quick.current ? Math.min(1, start.current / 0.5) : Math.min(1, start.current / 2.3);
    world.uPower.value = mode === "editor" ? 1 : p;
  });
  return null;
}

/** Tamaño de los puntos según la altura real del lienzo: se ven igual en todas las pantallas. */
function PointSize({ size }: { size: { value: number } }) {
  const { size: s, viewport } = useThree();
  useEffect(() => {
    size.value = (s.height * viewport.dpr) / 38;
  }, [size, s.height, viewport.dpr]);
  return null;
}

/** Solo en pruebas locales: adelanta el tiempo de la escena sin esperar a que se dibuje. */
function TestHook() {
  useEffect(() => {
    if (location.hostname !== "localhost") return;
    const lab = { frames: 0, skip: (s: number) => { for (let i = 0; i < s * 20; i++) lab.step(0.05); }, step: (_: number) => {} };
    (window as unknown as { __lab: typeof lab }).__lab = lab;
  }, []);
  useFrame((state) => {
    const lab = (window as unknown as { __lab?: { frames: number; step: (d: number) => void } }).__lab;
    if (!lab) return;
    lab.frames++;
    // ejecuta los suscriptores de cada fotograma, menos los que pintan
    lab.step = (d) => state.internal.subscribers.forEach((s) => s.priority === 0 && s.ref.current(state, d));
  });
  return null;
}

/* ───────────── escena ───────────── */
function Scene({ rich, calm, bare }: { rich: boolean; calm: boolean; bare: boolean }) {
  const schemas = useDeferredValue(useLibrary((l) => l.schemas));
  const reviews = useDeferredValue(useLibrary((l) => l.reviews));
  const stats = useMemo(() => labStats(activeSchemas({ schemas }), reviews), [schemas, reviews]);
  const metal = useMemo(() => new THREE.MeshStandardMaterial({ color: "#a7bcc1", metalness: 1, roughness: 0.3, envMapIntensity: 1 }), []);
  const dark = useMemo(() => new THREE.MeshStandardMaterial({ color: "#5a7076", metalness: 1, roughness: 0.42, envMapIntensity: 1, side: THREE.DoubleSide }), []);
  const size = useMemo(() => ({ value: 20 }), []);
  const [narrow] = useState(() => window.innerWidth / window.innerHeight < 0.8);
  const wide = useThree((s) => s.size.width / s.size.height > 1.85);
  useMemo(() => {
    CATEGORIES.forEach((c, i) => {
      world.uTankPos.value[i].set(c.position[0], STAGE - 1.05, c.position[2]);
      world.uTankColor.value[i].set(c.color);
    });
  }, []);
  const lamps = useRef<(THREE.PointLight | null)[]>([]);
  useFrame(() => {
    const p = world.uPower.value;
    lamps.current.forEach((l, i) => l && (l.intensity = 9 * world.uTankOn.value[i]));
    metal.envMapIntensity = 0.15 + 1.25 * p;
    dark.envMapIntensity = 0.1 + 0.95 * p;
  });
  return (
    <>
      <color attach="background" args={[FOG]} />
      <fog attach="fog" args={[FOG, 10, 30]} />
      <Power calm={calm} />
      <TestHook />
      <CameraRig calm={calm} />
      <PointSize size={size} />
      <Studio />
      <Shell />
      <Gate metal={dark} />
      <Ceiling metal={dark} />
      {/* cada cápsula tiñe el metal que tiene alrededor */}
      {CATEGORIES.map((c, i) => (
        <pointLight key={c.id} ref={(l) => void (lamps.current[i] = l)} color={c.color} position={[c.position[0], 1.2, c.position[2] + 2.6]} distance={6} decay={1.6} intensity={0} />
      ))}
      <Dust count={rich ? 900 : 350} size={size} />
      {CATEGORIES.map((c, i) => {
        const s = stats.byCategory[c.id];
        // el líquido sube con lo que ya dominas; vacío del todo no se vería la muestra
        return <Tank key={c.id} cat={c} index={i} metal={metal} count={rich ? 9000 : 4200} still={calm} level={0.5 + 0.42 * (s.total ? s.known / s.total : 0)} vials={Math.min(24, s.schemas)} size={size} />;
      })}
      {!narrow && (
        <>
          <Arm x={-2.05} metal={metal} calm={calm} />
          <Arm x={2.05} metal={metal} calm={calm} />
          <Screen kind="week" stats={stats} position={wide ? [-8.1, 2.0, -2.6] : [-6.2, 4.15, -2.6]} turn={0.5} />
          <Screen kind="mastery" stats={stats} position={wide ? [8.1, 2.0, -2.6] : [6.2, 4.15, -2.6]} turn={-0.5} />
        </>
      )}
      {bare ? null : <EffectComposer multisampling={rich ? 4 : 0}>
        <Bloom mipmapBlur intensity={0.75} luminanceThreshold={0.62} luminanceSmoothing={0.3} radius={0.72} />
        <ToneMapping mode={ToneMappingMode.NEUTRAL} />
        <Noise opacity={0.028} />
        <Vignette eskil={false} offset={0.18} darkness={0.72} />
      </EffectComposer>}
    </>
  );
}

export default function HoloScene() {
  const coarse = useMedia("(pointer: coarse)");
  const calm = useMedia("(prefers-reduced-motion: reduce)");
  /** 2: todo · 1: sin suavizado extra · 0: menos resolución · -1: sin efectos, para equipos muy justos */
  const [tier, setTier] = useState(() => (coarse ? 1 : 2));
  const mode = useHud((s) => s.mode);
  // En el editor el 3D queda de fondo: tras la transición se congela para dejar la GPU al esquema
  const [frozen, setFrozen] = useState(false);
  useEffect(() => {
    if (mode !== "editor") {
      setFrozen(false);
      return;
    }
    const t = setTimeout(() => setFrozen(true), 1800);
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
        dpr={mode === "editor" ? 1 : tier === 2 ? [1, 1.75] : tier === 1 ? [1, 1.5] : tier === 0 ? 1 : 0.7}
        camera={{ position: [0, 1.9, 15], fov: 40, near: 0.1, far: 60 }}
        gl={{ antialias: false, powerPreference: "high-performance", alpha: false }}
        flat
      >
        <PerformanceMonitor onDecline={() => setTier((t) => Math.max(-1, t - 1))} flipflops={6} />
        <Scene rich={tier === 2} calm={calm} bare={tier < 0} />
      </Canvas>
    </div>
  );
}
