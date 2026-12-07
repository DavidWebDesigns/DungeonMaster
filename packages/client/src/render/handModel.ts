/**
 * Modelo de la mano de esqueleto, hecho en código: solo la mano (carpo, metacarpianos, dedos y pulgar), sin antebrazo.
 * Cada hueso es un perfil torneado (cabezas anchas, caña estrecha, algo aplastado de arriba abajo) con colores por
 * vértice (marfil, más oscuro en las articulaciones y con manchas de edad). Un anillo de hierro con una gema del color
 * del jugador va en el dedo corazón.
 *
 * Todo es UNA malla con esqueleto en la GPU (cada vértice pegado a un hueso, sin mezclas) y otra pequeña para la gema:
 * dos llamadas de dibujo en vez de una por falange. La geometría y los huesos salen de una función pura
 * (`buildHandGeometry`), sin escena, que se puede probar.
 *
 * Espacio de la mano: la muñeca en (0, 0, −`WRIST_BACK`), los dedos hacia +z, la palma hacia −y. Un largo de mano (de
 * la muñeca a la punta del dedo corazón) es ~1.
 */
import { Color3 } from '@babylonjs/core/Maths/math.color';
import { Matrix, Quaternion, Vector3 } from '@babylonjs/core/Maths/math.vector';
import { StandardMaterial } from '@babylonjs/core/Materials/standardMaterial';
import { FresnelParameters } from '@babylonjs/core/Materials/fresnelParameters';
import { Bone } from '@babylonjs/core/Bones/bone';
import { Skeleton } from '@babylonjs/core/Bones/skeleton';
import { Mesh } from '@babylonjs/core/Meshes/mesh';
import { VertexData } from '@babylonjs/core/Meshes/mesh.vertexData';
import { TransformNode } from '@babylonjs/core/Meshes/transformNode';
import type { Scene } from '@babylonjs/core/scene';
import type { HandPose } from '../feel/handAnim';
import type { RGB } from './palette';

type V3 = readonly [number, number, number];

/**
 * Lado de la mano: con −1 es una mano derecha (vista desde el dorso, el pulgar queda a la izquierda). Todo lo que va a
 * un lado (x) y los giros alrededor de y y de z se multiplican por él.
 */
export const HAND_SIDE = -1;
const X = (v: V3): V3 => [v[0] * HAND_SIDE, v[1], v[2]];

/** Grupo de dibujo de la mano: encima de todo, como un cursor (lo que cuelga de ella va en el mismo). */
export const HAND_RENDER_GROUP = 2;

/** Dónde va la muñeca respecto al origen de la mano (en largos de mano). */
export const WRIST_BACK = 0.55;

/** Punto bajo la palma del que cuelga lo que se lleva (en el espacio de la muñeca). */
export const GRIP_LOCAL: V3 = [0, -0.2, 0.5];

const IVORY: RGB = [0.83, 0.78, 0.66];
const JOINT: RGB = [0.56, 0.5, 0.4];
const IRON: RGB = [0.3, 0.27, 0.26];

/** Lados de cada hueso torneado y anillos a lo largo (pocos: la mano es pequeña en pantalla). */
const SIDES = 7;
const RINGS = 8;

/** Ruido barato y fijo (sin aleatoriedad): manchas de edad en el hueso. */
function stain(x: number, y: number, z: number): number {
  const s =
    Math.sin(x * 41.3 + y * 17.1) * Math.sin(z * 29.7 - x * 11.9) +
    Math.sin((x + z) * 63.1 + y * 37.3) * 0.5;
  return 0.5 + 0.5 * Math.max(-1, Math.min(1, s));
}

/** Geometría con el hueso de cada vértice. */
export interface Geo {
  positions: number[];
  normals: number[];
  colors: number[];
  indices: number[];
  /** Hueso de cada vértice. */
  bones: number[];
}

const newGeo = (): Geo => ({ positions: [], normals: [], colors: [], indices: [], bones: [] });

/**
 * Un hueso torneado de `from` a `to` (en el espacio del hueso `bone`): `radius(s)` da el radio a lo largo (s de 0 a 1)
 * y `color(s)` su color. Sección algo aplastada (más ancha que alta) y extremos cerrados y redondeados.
 */
function lathe(
  g: Geo,
  bone: number,
  from: V3,
  to: V3,
  radius: (s: number) => number,
  color: (s: number, x: number, y: number, z: number) => RGB,
  opts: { sides?: number; rings?: number; flat?: number } = {},
): void {
  const sides = opts.sides ?? SIDES;
  const rings = opts.rings ?? RINGS;
  const flat = opts.flat ?? 0.8;
  const d: V3 = [to[0] - from[0], to[1] - from[1], to[2] - from[2]];
  const len = Math.hypot(d[0], d[1], d[2]);
  const ax: V3 = [d[0] / len, d[1] / len, d[2] / len];
  // Dos ejes perpendiculares: `side` en horizontal (a lo ancho de la mano) y `up`, el dorso.
  let side: V3 = [ax[2], 0, -ax[0]];
  const sl = Math.hypot(side[0], side[2]);
  side = sl > 1e-6 ? [side[0] / sl, 0, side[2] / sl] : [1, 0, 0];
  const up: V3 = [
    ax[1] * side[2] - ax[2] * side[1],
    ax[2] * side[0] - ax[0] * side[2],
    ax[0] * side[1] - ax[1] * side[0],
  ];
  const base = g.positions.length / 3;
  const ring: Array<{ s: number; r: number; along: number }> = [];
  for (let i = 0; i <= rings; i++) {
    const s = i / rings;
    ring.push({ s, r: radius(s), along: s * len });
  }
  const capR0 = ring[0]!.r;
  const capR1 = ring[rings]!.r;
  // Tapas redondeadas un poco más allá de cada punta.
  const all = [
    { s: 0, r: 0, along: -capR0 * 0.7 },
    { s: 0, r: capR0 * 0.75, along: -capR0 * 0.45 },
    ...ring,
    { s: 1, r: capR1 * 0.75, along: len + capR1 * 0.45 },
    { s: 1, r: 0, along: len + capR1 * 0.7 },
  ];
  for (let i = 0; i < all.length; i++) {
    const { s, r, along } = all[i]!;
    const prev = all[Math.max(0, i - 1)]!;
    const next = all[Math.min(all.length - 1, i + 1)]!;
    const slope = -(next.r - prev.r) / (next.along - prev.along || 1e-6);
    for (let k = 0; k <= sides; k++) {
      const a = (k / sides) * Math.PI * 2;
      const cx = Math.cos(a);
      const cy = Math.sin(a) * flat;
      const px = from[0] + ax[0] * along + (side[0] * cx + up[0] * cy) * r;
      const py = from[1] + ax[1] * along + (side[1] * cx + up[1] * cy) * r;
      const pz = from[2] + ax[2] * along + (side[2] * cx + up[2] * cy) * r;
      g.positions.push(px, py, pz);
      let nx = side[0] * cx + up[0] * (cy / flat) + ax[0] * slope;
      let ny = side[1] * cx + up[1] * (cy / flat) + ax[1] * slope;
      let nz = side[2] * cx + up[2] * (cy / flat) + ax[2] * slope;
      if (r === 0) {
        const sgn = i === 0 ? -1 : 1;
        nx = ax[0] * sgn;
        ny = ax[1] * sgn;
        nz = ax[2] * sgn;
      }
      const nl = Math.hypot(nx, ny, nz) || 1;
      g.normals.push(nx / nl, ny / nl, nz / nl);
      const c = color(s, px, py, pz);
      g.colors.push(c[0], c[1], c[2], 1);
      g.bones.push(bone);
    }
  }
  const stride = sides + 1;
  for (let i = 0; i < all.length - 1; i++)
    for (let k = 0; k < sides; k++) {
      const a = base + i * stride + k;
      const b = a + stride;
      g.indices.push(a, b, a + 1, a + 1, b, b + 1);
    }
}

/** Una bola algo aplastada (huesecillos del carpo, la gema). */
function blob(
  g: Geo,
  bone: number,
  c: V3,
  r: V3,
  color: (x: number, y: number, z: number) => RGB,
  seg = 5,
): void {
  const base = g.positions.length / 3;
  for (let i = 0; i <= seg; i++) {
    const v = (i / seg) * Math.PI;
    for (let k = 0; k <= seg * 2; k++) {
      const u = (k / (seg * 2)) * Math.PI * 2;
      const nx = Math.sin(v) * Math.cos(u);
      const ny = Math.cos(v);
      const nz = Math.sin(v) * Math.sin(u);
      const px = c[0] + nx * r[0];
      const py = c[1] + ny * r[1];
      const pz = c[2] + nz * r[2];
      g.positions.push(px, py, pz);
      const ln = Math.hypot(nx / r[0], ny / r[1], nz / r[2]) || 1;
      g.normals.push(nx / r[0] / ln, ny / r[1] / ln, nz / r[2] / ln);
      const col = color(px, py, pz);
      g.colors.push(col[0], col[1], col[2], 1);
      g.bones.push(bone);
    }
  }
  const stride = seg * 2 + 1;
  for (let i = 0; i < seg; i++)
    for (let k = 0; k < seg * 2; k++) {
      const a = base + i * stride + k;
      const b = a + stride;
      g.indices.push(a, a + 1, b, a + 1, b + 1, b);
    }
}

/** Color del hueso: marfil manchado, más oscuro y gastado cerca de las articulaciones (s = 0 y s = 1). */
function boneColor(s: number, x: number, y: number, z: number): RGB {
  const joint = Math.max(Math.exp(-((s / 0.13) ** 2)), Math.exp(-(((1 - s) / 0.13) ** 2)));
  const st = stain(x, y, z);
  const k = 0.88 + 0.16 * st;
  return [
    (IVORY[0] + (JOINT[0] - IVORY[0]) * joint * 0.8) * k,
    (IVORY[1] + (JOINT[1] - IVORY[1]) * joint * 0.8) * k * (0.98 + 0.02 * st),
    (IVORY[2] + (JOINT[2] - IVORY[2]) * joint * 0.8) * k * (0.95 + 0.04 * st),
  ];
}

/** Perfil de una falange o un metacarpiano: cabezas anchas en las dos puntas y caña estrecha (radio 1 en la base). */
function shaftProfile(r0: number, r1: number): (s: number) => number {
  return (s) => {
    const lin = r0 + (r1 - r0) * s;
    const waist = 1 - 0.34 * Math.sin(Math.PI * s) ** 0.7;
    const headA = 0.22 * Math.exp(-((s / 0.09) ** 2));
    const headB = 0.28 * Math.exp(-(((1 - s) / 0.1) ** 2));
    return lin * (waist + headA + headB);
  };
}

/** Falange de la punta: base ancha, se afila y acaba en una yema pequeña y una punta casi de garra. */
function tipProfile(r0: number): (s: number) => number {
  return (s) => {
    const body = r0 * (1 - 0.55 * s) * (1 - 0.25 * Math.sin(Math.PI * s * 0.9));
    const head = 0.22 * r0 * Math.exp(-((s / 0.1) ** 2));
    const tuft = 0.18 * r0 * Math.exp(-(((s - 0.82) / 0.08) ** 2));
    return Math.max(0.004, body + head + tuft - r0 * 0.4 * Math.max(0, s - 0.85) * 4);
  };
}

/** Medidas de los cuatro dedos (índice a meñique), en el espacio de una mano izquierda (se reflejan con `X`). */
const FINGERS: ReadonlyArray<{
  base: V3;
  knuckle: V3;
  lengths: readonly [number, number, number];
  radius: number;
}> = [
  {
    base: [-0.07, 0.005, 0.13],
    knuckle: [-0.115, 0.02, 0.45],
    lengths: [0.2, 0.12, 0.095],
    radius: 0.037,
  },
  {
    base: [-0.024, 0.01, 0.135],
    knuckle: [-0.038, 0.028, 0.465],
    lengths: [0.22, 0.14, 0.1],
    radius: 0.039,
  },
  {
    base: [0.022, 0.008, 0.13],
    knuckle: [0.038, 0.022, 0.445],
    lengths: [0.205, 0.13, 0.095],
    radius: 0.036,
  },
  {
    base: [0.064, 0, 0.12],
    knuckle: [0.104, 0.008, 0.4],
    lengths: [0.16, 0.1, 0.085],
    radius: 0.031,
  },
];

const THUMB_LENGTHS = [0.19, 0.14, 0.105] as const;

/** Un hueso del esqueleto de la mano en reposo: posición y giro (Euler, como `TransformNode.rotation`) en su padre. */
export interface HandBoneDef {
  name: string;
  /** Índice del padre en la lista, o −1. */
  parent: number;
  pos: V3;
  rot: V3;
}

/** Índices de los huesos que se mueven: nudillo, falange media y punta de cada dedo. */
export type FingerBones = readonly [number, number, number];

export interface HandGeometry {
  bones: HandBoneDef[];
  /** El hueso de la muñeca (raíz del esqueleto). */
  wrist: number;
  fingers: readonly [FingerBones, FingerBones, FingerBones, FingerBones];
  /** Metacarpiano, falange y punta del pulgar. */
  thumb: FingerBones;
  /** Punta del índice en el espacio de su hueso de la punta. */
  indexTipLocal: V3;
  /** Malla de hueso (en postura de reposo, en el espacio de la mano). */
  bone: Geo;
  /** La gema del anillo. */
  gem: Geo;
}

/** Matriz local de un hueso. */
function localMatrix(pos: V3, rot: V3, out: Matrix): Matrix {
  const q = Quaternion.RotationYawPitchRoll(rot[1], rot[0], rot[2]);
  return Matrix.ComposeToRef(Vector3.One(), q, new Vector3(pos[0], pos[1], pos[2]), out);
}

/** Matrices absolutas (en el espacio de la mano) de todos los huesos, con giros de más por hueso si se dan. */
export function boneMatrices(
  bones: readonly HandBoneDef[],
  extraRot: ReadonlyMap<number, V3> = new Map(),
): Matrix[] {
  const abs: Matrix[] = [];
  bones.forEach((b, i) => {
    const e = extraRot.get(i);
    const rot: V3 = e ? [b.rot[0] + e[0], b.rot[1] + e[1], b.rot[2] + e[2]] : b.rot;
    const local = localMatrix(b.pos, rot, new Matrix());
    abs.push(b.parent < 0 ? local : local.multiply(abs[b.parent]!));
  });
  return abs;
}

/** Pasa la geometría de cada parte (hecha en el espacio de su hueso) al espacio de la mano en reposo. */
function toBind(g: Geo, abs: readonly Matrix[]): void {
  const p = new Vector3();
  const n = new Vector3();
  for (let v = 0; v < g.bones.length; v++) {
    const m = abs[g.bones[v]!]!;
    p.set(g.positions[v * 3]!, g.positions[v * 3 + 1]!, g.positions[v * 3 + 2]!);
    Vector3.TransformCoordinatesToRef(p, m, p);
    g.positions[v * 3] = p.x;
    g.positions[v * 3 + 1] = p.y;
    g.positions[v * 3 + 2] = p.z;
    n.set(g.normals[v * 3]!, g.normals[v * 3 + 1]!, g.normals[v * 3 + 2]!);
    Vector3.TransformNormalToRef(n, m, n);
    n.normalize();
    g.normals[v * 3] = n.x;
    g.normals[v * 3 + 1] = n.y;
    g.normals[v * 3 + 2] = n.z;
  }
}

/** Huesos y geometría de la mano (puro: sin escena). */
export function buildHandGeometry(): HandGeometry {
  const bones: HandBoneDef[] = [];
  const add = (name: string, parent: number, pos: V3, rot: V3 = [0, 0, 0]): number => {
    bones.push({ name, parent, pos, rot });
    return bones.length - 1;
  };
  const geo = newGeo();
  const gem = newGeo();
  const wrist = add('wrist', -1, [0, 0, -WRIST_BACK]);

  // Carpo: dos filas de huesecillos redondeados.
  const carpals: Array<[V3, V3]> = [
    [
      [-0.06, 0.0, 0.045],
      [0.03, 0.026, 0.032],
    ],
    [
      [-0.02, 0.012, 0.04],
      [0.026, 0.026, 0.03],
    ],
    [
      [0.02, 0.01, 0.042],
      [0.025, 0.025, 0.03],
    ],
    [
      [0.056, -0.002, 0.04],
      [0.024, 0.022, 0.028],
    ],
    [
      [-0.064, 0.004, 0.1],
      [0.028, 0.025, 0.03],
    ],
    [
      [-0.024, 0.016, 0.1],
      [0.026, 0.027, 0.032],
    ],
    [
      [0.02, 0.014, 0.098],
      [0.027, 0.027, 0.03],
    ],
    [
      [0.06, 0.004, 0.092],
      [0.026, 0.024, 0.03],
    ],
  ];
  for (const [c, r] of carpals) blob(geo, wrist, X(c), r, (x, y, z) => boneColor(0.5, x, y, z));

  // Dedos: el metacarpiano en la base; cada falange, en su articulación.
  const fingers = FINGERS.map((f, i): FingerBones => {
    const b = X(f.base);
    const k = X(f.knuckle);
    const dx = k[0] - b[0];
    const dy = k[1] - b[1];
    const dz = k[2] - b[2];
    const metaLen = Math.hypot(dx, dy, dz);
    // El metacarpiano sube un poco hacia el nudillo (el dorso de la mano está arqueado).
    const base = add(`f${i}base`, wrist, b, [-Math.asin(dy / metaLen), Math.atan2(dx, dz), 0]);
    lathe(
      geo,
      base,
      [0, 0, 0],
      [0, 0, metaLen],
      shaftProfile(f.radius * 0.95, f.radius * 0.88),
      boneColor,
    );
    const knuckle = add(`f${i}knuckle`, base, [0, 0, metaLen]);
    lathe(
      geo,
      knuckle,
      [0, 0, 0.012],
      [0, 0, f.lengths[0]],
      shaftProfile(f.radius * 0.9, f.radius * 0.72),
      boneColor,
    );
    const middle = add(`f${i}middle`, knuckle, [0, 0, f.lengths[0]]);
    lathe(
      geo,
      middle,
      [0, 0, 0.01],
      [0, 0, f.lengths[1]],
      shaftProfile(f.radius * 0.72, f.radius * 0.6),
      boneColor,
    );
    const tip = add(`f${i}tip`, middle, [0, 0, f.lengths[1]]);
    lathe(geo, tip, [0, 0, 0.008], [0, 0, f.lengths[2]], tipProfile(f.radius * 0.6), boneColor);
    return [knuckle, middle, tip];
  }) as unknown as readonly [FingerBones, FingerBones, FingerBones, FingerBones];

  // Anillo de hierro en la primera falange del dedo corazón, con la gema encima (en el dorso).
  const ringBone = fingers[1][0];
  const ringR = FINGERS[1]!.radius;
  const iron = (_s: number, x: number, y: number, z: number): RGB => {
    const k = 0.85 + 0.3 * stain(x * 2, y * 2, z * 2);
    return [IRON[0] * k, IRON[1] * k, IRON[2] * k];
  };
  lathe(geo, ringBone, [0, 0, 0.045], [0, 0, 0.075], () => ringR * 0.92, iron, {
    sides: 10,
    rings: 2,
    flat: 0.85,
  });
  blob(gem, ringBone, [0, ringR * 0.95, 0.06], [0.024, 0.016, 0.026], () => [1, 1, 1], 5);

  // Pulgar: sale del carpo hacia fuera y algo hacia abajo, girado para doblarse hacia la palma.
  const thumbRoot = add('thumbRoot', wrist, X([-0.075, -0.01, 0.075]), [
    0.25,
    -0.55 * HAND_SIDE,
    0.95 * HAND_SIDE,
  ]);
  const tMeta = add('thumbMeta', thumbRoot, [0, 0, 0]);
  lathe(geo, tMeta, [0, 0, 0], [0, 0, THUMB_LENGTHS[0]], shaftProfile(0.038, 0.034), boneColor);
  const tProx = add('thumbProximal', tMeta, [0, 0, THUMB_LENGTHS[0]]);
  lathe(geo, tProx, [0, 0, 0.012], [0, 0, THUMB_LENGTHS[1]], shaftProfile(0.034, 0.028), boneColor);
  const tTip = add('thumbTip', tProx, [0, 0, THUMB_LENGTHS[1]]);
  lathe(geo, tTip, [0, 0, 0.008], [0, 0, THUMB_LENGTHS[2]], tipProfile(0.026), boneColor);

  const abs = boneMatrices(bones);
  toBind(geo, abs);
  toBind(gem, abs);
  return {
    bones,
    wrist,
    fingers,
    thumb: [tMeta, tProx, tTip],
    indexTipLocal: [0, 0, FINGERS[0]!.lengths[2]],
    bone: geo,
    gem,
  };
}

/** Giros de la postura por hueso (lo que se suma al reposo), igual que los aplica `HandView`. */
export function poseRotations(
  g: HandGeometry,
  p: HandPose,
  wristTilt = { pitch: 0, roll: 0 },
): Map<number, V3> {
  const out = new Map<number, V3>();
  out.set(g.wrist, [p.pitch + wristTilt.pitch, 0, (p.roll + wristTilt.roll) * HAND_SIDE]);
  g.fingers.forEach((f, i) => {
    const fp = p.fingers[i]!;
    out.set(f[0], [fp.curl[0], fp.spread * HAND_SIDE, 0]);
    out.set(f[1], [fp.curl[1], 0, 0]);
    out.set(f[2], [fp.curl[2], 0, 0]);
  });
  out.set(g.thumb[0], [p.thumb.curl[0] * 0.9, -p.thumb.spread * HAND_SIDE, 0]);
  out.set(g.thumb[1], [p.thumb.curl[1], 0, 0]);
  out.set(g.thumb[2], [p.thumb.curl[2], 0, 0]);
  return out;
}

/** Dónde queda la punta del índice (en el espacio de la mano) con una postura dada. */
export function indexTipAt(g: HandGeometry, p: HandPose): Vector3 {
  const abs = boneMatrices(g.bones, poseRotations(g, p));
  const t = g.indexTipLocal;
  return Vector3.TransformCoordinates(new Vector3(t[0], t[1], t[2]), abs[g.fingers[0][2]]!);
}

export interface HandModel {
  /** Nodo de arriba: posición en el mundo, giro hacia donde mira la cámara y escala. */
  root: TransformNode;
  geometry: HandGeometry;
  /** Los huesos de Babylon, en el mismo orden que `geometry.bones`. */
  bones: Bone[];
  meshes: Mesh[];
  mat: StandardMaterial;
  gemMat: StandardMaterial;
}

function skinnedMesh(
  scene: Scene,
  name: string,
  g: Geo,
  mat: StandardMaterial,
  parent: TransformNode,
  skeleton: Skeleton,
): Mesh {
  const m = new Mesh(name, scene);
  const vd = new VertexData();
  vd.positions = g.positions;
  vd.normals = g.normals;
  vd.colors = g.colors;
  vd.indices = g.indices;
  const idx: number[] = [];
  const w: number[] = [];
  for (const b of g.bones) {
    idx.push(b, 0, 0, 0);
    w.push(1, 0, 0, 0);
  }
  vd.matricesIndices = idx;
  vd.matricesWeights = w;
  vd.applyToMesh(m);
  m.skeleton = skeleton;
  m.numBoneInfluencers = 1;
  m.material = mat;
  m.parent = parent;
  m.isPickable = false;
  m.renderingGroupId = HAND_RENDER_GROUP;
  m.alwaysSelectAsActiveMesh = true;
  return m;
}

export function buildHandModel(scene: Scene, ownerColor: RGB): HandModel {
  const geometry = buildHandGeometry();
  const mat = new StandardMaterial('handBoneMat', scene);
  mat.diffuseColor = new Color3(1, 1, 1);
  mat.specularColor = new Color3(0.28, 0.26, 0.22);
  mat.specularPower = 26;
  // Un poco de brillo propio (que no se pierda en la penumbra) y un borde de luz fría que recorta la silueta.
  mat.emissiveColor = new Color3(0.2, 0.19, 0.17);
  mat.emissiveFresnelParameters = new FresnelParameters();
  mat.emissiveFresnelParameters.leftColor = new Color3(0.95, 0.9, 1.05);
  mat.emissiveFresnelParameters.rightColor = new Color3(0.18, 0.17, 0.16);
  mat.emissiveFresnelParameters.power = 2.4;
  mat.emissiveFresnelParameters.bias = 0.05;

  const gemMat = new StandardMaterial('handGemMat', scene);
  gemMat.diffuseColor = new Color3(0, 0, 0);
  gemMat.specularColor = new Color3(1, 1, 1);
  gemMat.specularPower = 64;
  gemMat.emissiveColor = new Color3(ownerColor[0] * 1.4, ownerColor[1] * 1.4, ownerColor[2] * 1.4);

  const root = new TransformNode('hand', scene);
  const skeleton = new Skeleton('handSkel', 'handSkel', scene);
  const bones: Bone[] = [];
  const tmp = new Matrix();
  for (const b of geometry.bones) {
    const parent = b.parent < 0 ? null : bones[b.parent]!;
    bones.push(new Bone(b.name, skeleton, parent, localMatrix(b.pos, b.rot, tmp).clone()));
  }
  const meshes = [
    skinnedMesh(scene, 'handBones', geometry.bone, mat, root, skeleton),
    skinnedMesh(scene, 'handGem', geometry.gem, gemMat, root, skeleton),
  ];
  return { root, geometry, bones, meshes, mat, gemMat };
}
