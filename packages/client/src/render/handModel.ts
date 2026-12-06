/**
 * Modelo de la mano de esqueleto, hecho en código: cada hueso es un perfil torneado (cabezas anchas, caña estrecha,
 * algo aplastado de arriba abajo, como los huesos de verdad) con colores por vértice (marfil, más oscuro en las
 * articulaciones y con manchas de edad). Los huesos van colgados de nodos articulados para poder doblar cada falange.
 *
 * Espacio de la mano: la muñeca en el origen, los dedos hacia +z, la palma hacia −y y el pulgar en −x. Un largo de
 * mano (de la muñeca a la punta del dedo corazón) es ~1.
 */
import { Color3 } from '@babylonjs/core/Maths/math.color';
import { StandardMaterial } from '@babylonjs/core/Materials/standardMaterial';
import { FresnelParameters } from '@babylonjs/core/Materials/fresnelParameters';
import { Mesh } from '@babylonjs/core/Meshes/mesh';
import { VertexData } from '@babylonjs/core/Meshes/mesh.vertexData';
import { TransformNode } from '@babylonjs/core/Meshes/transformNode';
import type { Scene } from '@babylonjs/core/scene';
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

const IVORY: RGB = [0.83, 0.78, 0.66];
const JOINT: RGB = [0.56, 0.5, 0.4];
const IRON: RGB = [0.3, 0.27, 0.26];
const RIVET: RGB = [0.62, 0.55, 0.42];

/** Ruido barato y fijo (sin aleatoriedad): manchas de edad en el hueso. */
function stain(x: number, y: number, z: number): number {
  const s =
    Math.sin(x * 41.3 + y * 17.1) * Math.sin(z * 29.7 - x * 11.9) +
    Math.sin((x + z) * 63.1 + y * 37.3) * 0.5;
  return 0.5 + 0.5 * Math.max(-1, Math.min(1, s));
}

interface Geo {
  positions: number[];
  normals: number[];
  colors: number[];
  indices: number[];
}

const newGeo = (): Geo => ({ positions: [], normals: [], colors: [], indices: [] });

/**
 * Un hueso torneado de `from` a `to` (en el espacio del nodo): `radius(s)` da el radio a lo largo (s de 0 a 1) y
 * `color(s)` su color. Sección algo aplastada (más ancha que alta) y extremos cerrados y redondeados.
 */
function lathe(
  g: Geo,
  from: V3,
  to: V3,
  radius: (s: number) => number,
  color: (s: number, x: number, y: number, z: number) => RGB,
  opts: { sides?: number; rings?: number; flat?: number } = {},
): void {
  const sides = opts.sides ?? 9;
  const rings = opts.rings ?? 12;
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
  // Anillos: el primero y el último, de radio 0 (tapas redondeadas un poco más allá de cada punta).
  const ring: Array<{ s: number; r: number; along: number }> = [];
  for (let i = 0; i <= rings; i++) {
    const s = i / rings;
    ring.push({ s, r: radius(s), along: s * len });
  }
  const capR0 = ring[0]!.r;
  const capR1 = ring[rings]!.r;
  const all = [
    { s: 0, r: 0, along: -capR0 * 0.7 },
    { s: 0, r: capR0 * 0.75, along: -capR0 * 0.45 },
    ...ring,
    { s: 1, r: capR1 * 0.75, along: len + capR1 * 0.45 },
    { s: 1, r: 0, along: len + capR1 * 0.7 },
  ];
  for (let i = 0; i < all.length; i++) {
    const { s, r, along } = all[i]!;
    // Pendiente del radio para las normales (aprox.).
    const prev = all[Math.max(0, i - 1)]!;
    const next = all[Math.min(all.length - 1, i + 1)]!;
    const dr = next.r - prev.r;
    const da = next.along - prev.along || 1e-6;
    const slope = -dr / da;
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

/** Una bola algo aplastada (huesecillos del carpo, remaches, la gema). */
function blob(
  g: Geo,
  c: V3,
  r: V3,
  color: (x: number, y: number, z: number) => RGB,
  seg = 7,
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

/** Nodos articulados de un dedo: base (metacarpiano), nudillo, falange media y punta. */
export interface FingerRig {
  base: TransformNode;
  knuckle: TransformNode;
  middle: TransformNode;
  tip: TransformNode;
  /** Giro de reposo del dedo hacia el meñique (+x), para sumar la separación de la postura. */
  restYaw: number;
}

export interface ThumbRig {
  /** Orientación de reposo del pulgar (fija). */
  root: TransformNode;
  /** Oposición (gira bajo la palma) y separación. */
  meta: TransformNode;
  proximal: TransformNode;
  tip: TransformNode;
}

export interface HandModel {
  /** Nodo de arriba: posición en el mundo, giro hacia donde mira la cámara y escala. */
  root: TransformNode;
  /** La muñeca: inclinación y ladeo de la postura. */
  wrist: TransformNode;
  fingers: readonly [FingerRig, FingerRig, FingerRig, FingerRig];
  thumb: ThumbRig;
  /** Punto bajo la palma del que cuelga lo que se lleva. */
  grip: TransformNode;
  /** Punta del índice (para señalar). */
  indexTip: TransformNode;
  meshes: Mesh[];
  mat: StandardMaterial;
  gemMat: StandardMaterial;
}

/** Medidas de los cuatro dedos (índice a meñique). */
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

function meshOf(
  scene: Scene,
  name: string,
  g: Geo,
  mat: StandardMaterial,
  parent: TransformNode,
): Mesh {
  const m = new Mesh(name, scene);
  const vd = new VertexData();
  vd.positions = g.positions;
  vd.normals = g.normals;
  vd.colors = g.colors;
  vd.indices = g.indices;
  vd.applyToMesh(m);
  m.material = mat;
  m.parent = parent;
  m.isPickable = false;
  m.renderingGroupId = HAND_RENDER_GROUP;
  m.alwaysSelectAsActiveMesh = true;
  return m;
}

export function buildHandModel(scene: Scene, ownerColor: RGB): HandModel {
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

  const meshes: Mesh[] = [];
  const root = new TransformNode('hand', scene);
  const wrist = new TransformNode('handWrist', scene);
  wrist.parent = root;

  // Antebrazo (radio y cúbito), carpo y brazalete: todo cuelga de la muñeca.
  const arm = newGeo();
  lathe(
    arm,
    X([-0.055, 0.02, 0.02]),
    X([-0.032, 0.06, -0.62]),
    shaftProfile(0.05, 0.034),
    boneColor,
    {
      sides: 10,
    },
  );
  lathe(arm, X([0.05, 0.0, 0.0]), X([0.038, 0.05, -0.62]), shaftProfile(0.042, 0.03), boneColor, {
    sides: 10,
  });
  // Apófisis estiloides: los bultos de la muñeca a cada lado.
  blob(arm, X([-0.075, 0.015, 0.02]), [0.03, 0.026, 0.03], (x, y, z) => boneColor(0, x, y, z));
  blob(arm, X([0.07, 0.0, 0.0]), [0.026, 0.024, 0.026], (x, y, z) => boneColor(0, x, y, z));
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
  for (const [c, r] of carpals) blob(arm, X(c), r, (x, y, z) => boneColor(0.5, x, y, z), 6);
  meshes.push(meshOf(scene, 'handArm', arm, mat, wrist));

  // Brazalete de hierro con remaches y una gema del color del jugador.
  const cuff = newGeo();
  const iron = (_s: number, x: number, y: number, z: number): RGB => {
    const k = 0.85 + 0.3 * stain(x * 2, y * 2, z * 2);
    return [IRON[0] * k, IRON[1] * k, IRON[2] * k];
  };
  lathe(
    cuff,
    [0, 0.03, -0.26],
    [0, 0.045, -0.42],
    (s) => 0.088 + 0.01 * Math.exp(-((s / 0.12) ** 2)) + 0.01 * Math.exp(-(((1 - s) / 0.12) ** 2)),
    iron,
    { sides: 14, rings: 6, flat: 0.78 },
  );
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * Math.PI * 2 + 0.3;
    for (const t of [0.12, 0.88]) {
      const cx = Math.cos(a) * 0.094;
      const cy = Math.sin(a) * 0.094 * 0.78;
      blob(
        cuff,
        [cx, 0.03 + 0.015 * t + cy, -0.26 - 0.16 * t],
        [0.011, 0.011, 0.011],
        () => RIVET,
        4,
      );
    }
  }
  meshes.push(meshOf(scene, 'handCuff', cuff, mat, wrist));
  const gem = newGeo();
  blob(gem, [0, 0.108, -0.34], [0.026, 0.02, 0.034], () => [1, 1, 1], 6);
  meshes.push(meshOf(scene, 'handGem', gem, gemMat, wrist));

  // Dedos: el metacarpiano cuelga de la base; cada falange, de su articulación.
  const fingerRigs = FINGERS.map((f, i) => {
    const base = new TransformNode(`handF${i}`, scene);
    base.parent = wrist;
    base.position.set(f.base[0], f.base[1], f.base[2]);
    const dx = f.knuckle[0] - f.base[0];
    const dy = f.knuckle[1] - f.base[1];
    const dz = f.knuckle[2] - f.base[2];
    const metaLen = Math.hypot(dx, dy, dz);
    const restYaw = Math.atan2(dx, dz);
    // El metacarpiano sube un poco hacia el nudillo (el dorso de la mano está arqueado).
    base.rotation.set(-Math.asin(dy / metaLen), restYaw, 0);
    const meta = newGeo();
    lathe(
      meta,
      [0, 0, 0],
      [0, 0, metaLen],
      shaftProfile(f.radius * 0.95, f.radius * 0.88),
      boneColor,
    );
    meshes.push(meshOf(scene, `handF${i}m`, meta, mat, base));

    const knuckle = new TransformNode(`handF${i}k`, scene);
    knuckle.parent = base;
    knuckle.position.set(0, 0, metaLen);
    const prox = newGeo();
    lathe(
      prox,
      [0, 0, 0.012],
      [0, 0, f.lengths[0]],
      shaftProfile(f.radius * 0.9, f.radius * 0.72),
      boneColor,
    );
    meshes.push(meshOf(scene, `handF${i}p`, prox, mat, knuckle));

    const middle = new TransformNode(`handF${i}n`, scene);
    middle.parent = knuckle;
    middle.position.set(0, 0, f.lengths[0]);
    const mid = newGeo();
    lathe(
      mid,
      [0, 0, 0.01],
      [0, 0, f.lengths[1]],
      shaftProfile(f.radius * 0.72, f.radius * 0.6),
      boneColor,
    );
    meshes.push(meshOf(scene, `handF${i}n`, mid, mat, middle));

    const tip = new TransformNode(`handF${i}t`, scene);
    tip.parent = middle;
    tip.position.set(0, 0, f.lengths[1]);
    const dist = newGeo();
    lathe(dist, [0, 0, 0.008], [0, 0, f.lengths[2]], tipProfile(f.radius * 0.6), boneColor, {
      rings: 10,
    });
    meshes.push(meshOf(scene, `handF${i}t`, dist, mat, tip));
    return { base, knuckle, middle, tip, restYaw, tipLen: f.lengths[2] };
  });

  // Pulgar: sale del carpo hacia fuera y algo hacia abajo, girado para doblarse hacia la palma.
  const thumbRoot = new TransformNode('handThumb', scene);
  thumbRoot.parent = wrist;
  thumbRoot.position.set(-0.075 * HAND_SIDE, -0.01, 0.075);
  thumbRoot.rotation.set(0.25, -0.55 * HAND_SIDE, 0.95 * HAND_SIDE);
  const meta = new TransformNode('handThumbM', scene);
  meta.parent = thumbRoot;
  const tm = newGeo();
  lathe(tm, [0, 0, 0], [0, 0, 0.19], shaftProfile(0.038, 0.034), boneColor);
  meshes.push(meshOf(scene, 'handThumbM', tm, mat, meta));
  const proximal = new TransformNode('handThumbP', scene);
  proximal.parent = meta;
  proximal.position.set(0, 0, 0.19);
  const tp = newGeo();
  lathe(tp, [0, 0, 0.012], [0, 0, 0.14], shaftProfile(0.034, 0.028), boneColor);
  meshes.push(meshOf(scene, 'handThumbP', tp, mat, proximal));
  const ttip = new TransformNode('handThumbT', scene);
  ttip.parent = proximal;
  ttip.position.set(0, 0, 0.14);
  const tt = newGeo();
  lathe(tt, [0, 0, 0.008], [0, 0, 0.105], tipProfile(0.026), boneColor, { rings: 10 });
  meshes.push(meshOf(scene, 'handThumbT', tt, mat, ttip));

  const grip = new TransformNode('handGrip', scene);
  grip.parent = wrist;
  grip.position.set(0, -0.2, 0.5);
  const indexTip = new TransformNode('handIndexTip', scene);
  indexTip.parent = fingerRigs[0]!.tip;
  indexTip.position.set(0, 0, fingerRigs[0]!.tipLen);

  const fingers = fingerRigs.map(({ base, knuckle, middle, tip, restYaw }) => ({
    base,
    knuckle,
    middle,
    tip,
    restYaw,
  })) as unknown as readonly [FingerRig, FingerRig, FingerRig, FingerRig];
  return {
    root,
    wrist,
    fingers,
    thumb: { root: thumbRoot, meta, proximal, tip: ttip },
    grip,
    indexTip,
    meshes,
    mat,
    gemMat,
  };
}
