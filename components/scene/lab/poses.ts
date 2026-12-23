import type { CategoryId } from "@/lib/types";
import type { Pose } from "./rig";

/** a: quien hace la técnica (color de la categoría). b: el compañero. Suelo en y=0, mirando desde +z. */
export interface Key {
  a: Pose;
  b: Pose;
  /** segundos que se mantiene y que tarda en llegar a la siguiente */
  hold: number;
  move: number;
}

/* ───────── Guardia: guardia cerrada, romper la postura y triángulo ───────── */
const guardA1: Pose = {
  pelvis: [0.02, 0.15, 0], hipUp: [-1, 0.05, 0], hipFwd: [0.05, 1, 0], chestUp: [-1, 0.45, 0], chestFwd: [0.45, 1, 0], headUp: [-0.8, 0.8, 0], headFwd: [0.9, 0.6, 0],
  handL: [-0.02, 0.62, -0.14], handR: [-0.02, 0.62, 0.14], elbowL: [0, -0.4, -1], elbowR: [0, -0.4, 1],
  footL: [0.68, 0.5, 0.05], footR: [0.7, 0.58, -0.05], kneeL: [-0.2, 1, -1.1], kneeR: [-0.2, 1, 1.1], toeL: [0.4, 0.5, 0.8], toeR: [0.4, 0.5, -0.8],
};
const guardB1: Pose = {
  pelvis: [0.44, 0.42, 0], hipUp: [-0.15, 1, 0], hipFwd: [-1, -0.1, 0], chestUp: [-0.28, 1, 0], chestFwd: [-1, -0.25, 0], headUp: [-0.2, 1, 0], headFwd: [-1, -0.35, 0],
  handL: [-0.1, 0.42, 0.12], handR: [-0.1, 0.42, -0.12], elbowL: [0.3, 0.1, 1], elbowR: [0.3, 0.1, -1],
  footL: [0.72, 0.07, 0.2], footR: [0.72, 0.07, -0.2], kneeL: [-1, -0.6, 0.6], kneeR: [-1, -0.6, -0.6], toeL: [1, -0.15, 0], toeR: [1, -0.15, 0],
};
const guardA2: Pose = {
  ...guardA1, chestUp: [-1, 0.3, 0], chestFwd: [0.3, 1, 0], headUp: [-0.9, 0.5, 0], headFwd: [0.5, 0.9, 0.2],
  handL: [0.02, 0.66, 0.02], handR: [0.08, 0.6, 0.12], elbowL: [-0.4, 0.2, -1], elbowR: [-0.4, 0.2, 1], footL: [0.6, 0.62, 0.05], footR: [0.62, 0.7, -0.05],
};
const guardB2: Pose = {
  ...guardB1, pelvis: [0.46, 0.4, 0], hipUp: [-0.75, 0.75, 0], hipFwd: [-0.75, -0.75, 0], chestUp: [-1, 0.22, 0], chestFwd: [-0.22, -1, 0], headUp: [-1, 0, 0.1], headFwd: [-0.1, -1, 0],
  handL: [-0.32, 0.12, 0.3], handR: [-0.32, 0.12, -0.3], elbowL: [0.4, 0.2, 1], elbowR: [0.4, 0.2, -1],
};
const guardA3: Pose = {
  ...guardA1, pelvis: [-0.08, 0.24, 0.02], hipUp: [-0.9, -0.35, 0.15], hipFwd: [-0.3, 1, 0], chestUp: [-1, 0.1, 0.2], chestFwd: [0.1, 1, 0], headUp: [-0.9, 0.5, 0.1], headFwd: [0.5, 0.9, 0],
  handL: [0.0, 0.66, -0.05], handR: [0.02, 0.7, 0.1], elbowL: [-0.3, 0.1, -1], elbowR: [-0.3, 0.1, 1],
  footL: [0.24, 0.9, 0.26], footR: [0.42, 0.62, -0.16], kneeL: [0.1, 1, -0.7], kneeR: [0.2, 0.9, 0.9], toeL: [0.3, 0.5, 0.8], toeR: [0.5, 0.5, -0.7],
};
const guardB3: Pose = {
  ...guardB2, pelvis: [0.6, 0.44, 0], hipUp: [-0.9, 0.5, 0], hipFwd: [-0.5, -0.9, 0], chestUp: [-1, 0.12, 0], headUp: [-0.8, 0.55, 0], headFwd: [-0.55, -0.8, 0],
  handL: [-0.28, 0.46, 0.05], handR: [-0.05, 0.1, -0.42], elbowL: [0.2, -1, 0.4], elbowR: [0.3, 0.3, -1], footL: [0.92, 0.07, 0.22], footR: [0.92, 0.07, -0.22],
};

/* ───────── Pasajes: toreando hasta control lateral ───────── */
const passA1: Pose = {
  pelvis: [0.84, 0.84, 0], hipUp: [-0.45, 0.9, 0], hipFwd: [-0.9, -0.45, 0], chestUp: [-0.75, 0.7, 0], chestFwd: [-0.7, -0.75, 0], headUp: [-0.4, 0.9, 0], headFwd: [-0.95, -0.3, 0],
  handL: [0.3, 0.72, 0.17], handR: [0.3, 0.72, -0.17], elbowL: [0.3, -0.3, 1], elbowR: [0.3, -0.3, -1],
  footL: [0.72, 0.09, 0.24], footR: [1.08, 0.09, -0.2], kneeL: [-1, 0.2, 0.25], kneeR: [-1, 0.2, -0.25], toeL: [-1, -0.3, 0.2], toeR: [-1, -0.3, -0.35],
};
const passB1: Pose = {
  pelvis: [-0.1, 0.15, 0], hipUp: [-1, 0.02, 0], hipFwd: [0.02, 1, 0], chestUp: [-1, 0.22, 0], chestFwd: [0.22, 1, 0], headUp: [-0.85, 0.6, 0], headFwd: [0.6, 0.85, 0],
  handL: [0.12, 0.58, -0.18], handR: [0.12, 0.58, 0.18], elbowL: [0, -0.2, -1], elbowR: [0, -0.2, 1],
  footL: [0.44, 0.74, -0.18], footR: [0.44, 0.74, 0.18], kneeL: [-0.6, 1, -0.5], kneeR: [-0.6, 1, 0.5], toeL: [0.6, 0.8, -0.1], toeR: [0.6, 0.8, 0.1],
};
const passA2: Pose = {
  pelvis: [0.5, 0.78, 0.52], hipUp: [-0.55, 0.8, -0.3], hipFwd: [-0.7, -0.5, -0.6], chestUp: [-0.6, 0.55, -0.65], chestFwd: [-0.45, -0.8, -0.4], headUp: [-0.5, 0.8, -0.3], headFwd: [-0.7, -0.5, -0.5],
  handL: [0.16, 0.42, 0.02], handR: [0.32, 0.42, -0.2], elbowL: [-0.2, 0.3, 1], elbowR: [1, 0.2, 0.2],
  footL: [0.02, 0.09, 0.72], footR: [0.78, 0.09, 0.62], kneeL: [-1, 0.3, -0.2], kneeR: [-0.8, 0.2, -0.6], toeL: [-0.8, -0.3, -0.6], toeR: [-0.7, -0.3, -0.7],
};
const passB2: Pose = {
  ...passB1, hipUp: [-1, 0.02, 0], hipFwd: [0.02, 0.8, -0.65], chestUp: [-1, 0.2, 0], headFwd: [0.6, 0.8, 0.3],
  handL: [0.0, 0.5, 0.0], handR: [0.05, 0.55, 0.3], footL: [0.42, 0.18, -0.52], footR: [0.46, 0.34, -0.4], kneeL: [0.3, 0.6, -1], kneeR: [0.3, 1, -0.6], toeL: [0.8, 0.2, -0.5], toeR: [0.8, 0.3, -0.5],
};
const passA3: Pose = {
  pelvis: [-0.34, 0.34, 0.62], hipUp: [0, 0.12, -1], hipFwd: [0, -1, -0.12], chestUp: [-0.12, 0.06, -1], chestFwd: [0, -1, -0.06], headUp: [-0.4, 0.2, -1], headFwd: [-0.3, -1, -0.2],
  handL: [-0.72, 0.12, -0.1], handR: [-0.05, 0.14, -0.3], elbowL: [-1, 0.2, 0.1], elbowR: [1, 0.3, 0],
  footL: [-0.62, 0.08, 1.02], footR: [0.05, 0.08, 1.06], kneeL: [-0.7, -0.6, -0.5], kneeR: [0.7, -0.6, -0.5], toeL: [0, -0.6, 0.6], toeR: [0, -0.6, 0.6],
};
const passB3: Pose = {
  ...passB1, pelvis: [0.06, 0.13, 0], hipUp: [-1, 0, 0], hipFwd: [0, 1, 0.1], chestUp: [-1, 0.02, 0], chestFwd: [0, 1, 0], headUp: [-1, 0.2, 0], headFwd: [0.2, 0.9, -0.4],
  handL: [-0.3, 0.46, -0.24], handR: [-0.24, 0.44, 0.5], elbowL: [0, -0.3, -1], elbowR: [0.6, -0.2, 0.6],
  footL: [0.62, 0.09, -0.16], footR: [0.8, 0.09, 0.1], kneeL: [0.2, 1, -0.2], kneeR: [0.2, 1, 0.1], toeL: [1, -0.1, 0], toeR: [1, 0.1, 0],
};

/* ───────── Derribos: doble pierna ───────── */
const takeA1: Pose = {
  pelvis: [0.52, 0.84, 0.02], hipUp: [-0.25, 1, 0], hipFwd: [-1, -0.25, 0], chestUp: [-0.45, 0.9, 0], chestFwd: [-0.9, -0.45, 0], headUp: [-0.2, 1, 0], headFwd: [-1, -0.1, 0],
  handL: [0.0, 1.22, 0.2], handR: [0.02, 1.14, -0.2], elbowL: [0.2, -1, 0.5], elbowR: [0.2, -1, -0.5],
  footL: [0.36, 0.09, 0.2], footR: [0.86, 0.09, -0.2], kneeL: [-1, 0.2, 0.2], kneeR: [-1, 0.2, -0.2], toeL: [-1, -0.3, 0.1], toeR: [-0.9, -0.3, -0.45],
};
const takeB1: Pose = {
  pelvis: [-0.52, 0.86, 0], hipUp: [0.2, 1, 0], hipFwd: [1, -0.2, 0], chestUp: [0.32, 1, 0], chestFwd: [1, -0.32, 0], headUp: [0.1, 1, 0], headFwd: [1, -0.1, 0],
  handL: [0.02, 1.16, -0.22], handR: [0.0, 1.24, 0.18], elbowL: [-0.2, -1, -0.5], elbowR: [-0.2, -1, 0.5],
  footL: [-0.36, 0.09, -0.2], footR: [-0.86, 0.09, 0.2], kneeL: [1, 0.2, -0.2], kneeR: [1, 0.2, 0.2], toeL: [1, -0.3, -0.1], toeR: [0.9, -0.3, 0.45],
};
const takeA2: Pose = {
  pelvis: [0.2, 0.5, 0.06], hipUp: [-0.5, 0.85, 0], hipFwd: [-0.85, -0.5, 0], chestUp: [-0.7, 0.72, 0.08], chestFwd: [-0.72, -0.7, 0], headUp: [-0.35, 0.9, 0.25], headFwd: [-0.95, -0.2, 0],
  handL: [-0.62, 0.52, 0.12], handR: [-0.62, 0.5, -0.16], elbowL: [0, 0, 1], elbowR: [0, 0, -1],
  footL: [0.0, 0.09, 0.26], footR: [0.72, 0.08, -0.14], kneeL: [-0.9, 0.6, 0.4], kneeR: [-0.8, -0.8, -0.2], toeL: [-1, -0.3, 0.1], toeR: [0.5, -0.9, 0],
};
const takeB2: Pose = {
  ...takeB1, pelvis: [-0.46, 0.84, 0], hipUp: [0.3, 1, 0], hipFwd: [1, -0.3, 0], chestUp: [0.6, 0.85, 0], chestFwd: [0.85, -0.6, 0], headUp: [0.6, 0.8, -0.2], headFwd: [0.8, -0.6, 0],
  handL: [0.1, 0.92, -0.22], handR: [0.1, 0.96, 0.24], elbowL: [0, 0.2, -1], elbowR: [0, 0.2, 1], footL: [-0.34, 0.09, -0.16], footR: [-0.66, 0.09, 0.18],
};
const takeA3: Pose = {
  pelvis: [0.12, 0.84, 0.04], hipUp: [-0.12, 1, 0], hipFwd: [-1, -0.12, 0], chestUp: [-0.1, 1, 0.1], chestFwd: [-1, -0.1, 0], headUp: [0.1, 1, 0.75], headFwd: [-1, 0.1, 0.1],
  handL: [-0.34, 0.96, 0.12], handR: [-0.34, 0.94, -0.16], elbowL: [0, -0.4, 1], elbowR: [0, -0.4, -1],
  footL: [-0.1, 0.09, 0.24], footR: [0.44, 0.09, -0.18], kneeL: [-1, 0.2, 0.3], kneeR: [-1, 0.2, -0.3], toeL: [-1, -0.3, 0.2], toeR: [-0.9, -0.35, -0.4],
};
const takeB3: Pose = {
  pelvis: [-0.16, 1.1, -0.02], hipUp: [0.35, 0.95, 0], hipFwd: [0.95, -0.35, 0], chestUp: [0.95, 0.5, 0], chestFwd: [0.5, -0.95, 0], headUp: [0.9, 0.1, 0], headFwd: [0.1, -1, 0],
  handL: [0.5, 1.0, -0.26], handR: [0.5, 1.0, 0.26], elbowL: [0, 0.4, -1], elbowR: [0, 0.4, 1],
  footL: [0.02, 0.42, -0.36], footR: [-0.12, 0.38, 0.36], kneeL: [0.9, 0.3, -0.5], kneeR: [0.9, 0.3, 0.5], toeL: [0.6, -0.8, 0], toeR: [0.6, -0.8, 0],
};
const takeA4: Pose = {
  pelvis: [0.42, 0.42, 0.02], hipUp: [-0.85, 0.5, 0], hipFwd: [-0.5, -0.85, 0], chestUp: [-1, 0.2, 0.05], chestFwd: [-0.2, -1, 0], headUp: [-0.75, 0.6, 0.1], headFwd: [-0.7, -0.6, 0],
  handL: [-0.34, 0.1, 0.4], handR: [-0.34, 0.1, -0.4], elbowL: [0.2, 0.4, 1], elbowR: [0.2, 0.4, -1],
  footL: [0.8, 0.08, 0.24], footR: [0.98, 0.09, -0.2], kneeL: [-0.6, -0.9, 0.5], kneeR: [-0.5, -0.5, -0.5], toeL: [0.5, -0.8, 0], toeR: [0.4, -0.9, 0],
};
const takeB4: Pose = {
  pelvis: [0.0, 0.15, 0], hipUp: [-1, 0.02, 0], hipFwd: [0.02, 1, 0], chestUp: [-1, 0.1, 0], chestFwd: [0.1, 1, 0], headUp: [-0.9, 0.5, 0], headFwd: [0.5, 0.9, 0],
  handL: [-0.02, 0.62, -0.2], handR: [-0.02, 0.62, 0.24], elbowL: [-0.2, -0.1, -1], elbowR: [-0.2, -0.1, 1],
  footL: [0.52, 0.3, -0.42], footR: [0.52, 0.3, 0.44], kneeL: [0.1, 1, -0.7], kneeR: [0.1, 1, 0.7], toeL: [0.8, 0.3, -0.4], toeR: [0.8, 0.3, 0.4],
};

/** La misma postura vista en un espejo, para que el final quede de cara a la cámara. */
const flip = ([x, y, z]: Pose["pelvis"]): Pose["pelvis"] => [x, y, -z];
const mirror = (p: Pose): Pose => ({
  pelvis: flip(p.pelvis), hipUp: flip(p.hipUp), hipFwd: flip(p.hipFwd), chestUp: flip(p.chestUp), chestFwd: flip(p.chestFwd), headUp: flip(p.headUp), headFwd: flip(p.headFwd),
  handL: flip(p.handR), handR: flip(p.handL), footL: flip(p.footR), footR: flip(p.footL), elbowL: flip(p.elbowR), elbowR: flip(p.elbowL), kneeL: flip(p.kneeR), kneeR: flip(p.kneeL), toeL: flip(p.toeR), toeR: flip(p.toeL),
});

export const TECHNIQUES: Record<CategoryId, Key[]> = {
  guardia: [
    { a: guardA1, b: guardB1, hold: 1.6, move: 1.0 },
    { a: guardA2, b: guardB2, hold: 1.1, move: 1.2 },
    { a: guardA3, b: guardB3, hold: 2.6, move: 1 },
  ],
  pasajes: [
    { a: mirror(passA1), b: mirror(passB1), hold: 1.5, move: 0.9 },
    { a: mirror(passA2), b: mirror(passB2), hold: 0.5, move: 1.1 },
    { a: mirror(passA3), b: mirror(passB3), hold: 2.6, move: 1 },
  ],
  derribos: [
    { a: takeA1, b: takeB1, hold: 1.5, move: 0.7 },
    { a: takeA2, b: takeB2, hold: 0.5, move: 0.7 },
    { a: takeA3, b: takeB3, hold: 0.4, move: 0.8 },
    { a: takeA4, b: takeB4, hold: 2.4, move: 1 },
  ],
};
