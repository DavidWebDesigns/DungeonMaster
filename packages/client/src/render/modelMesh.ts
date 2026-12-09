/**
 * Construcción de mallas de modelos hechos de piezas (render/models.ts): cada pieza es una figura simple y todas se
 * juntan en una sola malla con colores por vértice. La usan la vista de entidades y el retrato del panel de criatura.
 */
import { Color3 } from '@babylonjs/core/Maths/math.color';
import { CreateBox } from '@babylonjs/core/Meshes/Builders/boxBuilder';
import { CreateCylinder } from '@babylonjs/core/Meshes/Builders/cylinderBuilder';
import { CreateSphere } from '@babylonjs/core/Meshes/Builders/sphereBuilder';
import { CreateTorus } from '@babylonjs/core/Meshes/Builders/torusBuilder';
import { StandardMaterial } from '@babylonjs/core/Materials/standardMaterial';
import { FresnelParameters } from '@babylonjs/core/Materials/fresnelParameters';
import { VertexBuffer } from '@babylonjs/core/Buffers/buffer';
import { Mesh as BabylonMesh, type Mesh } from '@babylonjs/core/Meshes/mesh';
import type { Scene } from '@babylonjs/core/scene';
import type { BaseTexture } from '@babylonjs/core/Materials/Textures/baseTexture';
import { Skeleton } from '@babylonjs/core/Bones/skeleton';
import { Bone } from '@babylonjs/core/Bones/bone';
import { Matrix, Quaternion, Vector3 } from '@babylonjs/core/Maths/math.vector';
import { playerColor, type RGB } from './palette';
import {
  BONES,
  boneOf,
  headWeight,
  shadeByHeight,
  type BoneName,
  type ModelPart,
  type Rig,
} from './models';
import type { CreatureLook } from './creatureStyle';
import type { LimbPose } from '../feel/anim';
import { EXTRA_BONES, type ExtraBone, type ExtraPose } from '../feel/extraPose';

/** Pinta los pesos de piel de una malla: toda en el hueso `bone`, o (cápsula) mezclando cuerpo y cabeza por altura. */
function skin(mesh: Mesh, bone: number | Rig): void {
  const n = mesh.getTotalVertices();
  const idx = new Float32Array(n * 4);
  const w = new Float32Array(n * 4);
  const pos = typeof bone === 'number' ? null : mesh.getVerticesData(VertexBuffer.PositionKind);
  for (let i = 0; i < n; i++) {
    if (typeof bone === 'number') {
      idx[i * 4] = bone;
      w[i * 4] = 1;
    } else {
      const k = headWeight((pos?.[i * 3 + 1] as number | undefined) ?? 0, bone);
      idx[i * 4] = 0;
      idx[i * 4 + 1] = BONES.indexOf('head');
      w[i * 4] = 1 - k;
      w[i * 4 + 1] = k;
    }
  }
  mesh.setVerticesData(VertexBuffer.MatricesIndicesKind, idx, false, 4);
  mesh.setVerticesData(VertexBuffer.MatricesWeightsKind, w, false, 4);
}

/** Esqueleto animable de un modelo: un hueso por articulación, en reposo en su punto de giro. */
export interface ModelRig {
  skeleton: Skeleton;
  bones: Record<BoneName, Bone>;
  rig: Rig;
  /** Huesos de más (alas, aureola, arma), con su punto de giro respecto a su padre; null si no tiene. */
  extra: Partial<Record<ExtraBone, { bone: Bone; at: readonly [number, number, number] }>> | null;
}

/**
 * Índice en el esqueleto del hueso de una pieza: los seis de siempre van primero y los de más, después y en el orden
 * de `EXTRA_BONES`. Un hueso de más que el esqueleto no tiene se queda en el cuerpo.
 */
function boneIndex(name: BoneName | ExtraBone, rig: Rig): number {
  const k = (BONES as readonly string[]).indexOf(name);
  if (k >= 0) return k;
  return rig.extra?.pivots[name as ExtraBone]
    ? BONES.length + EXTRA_BONES.indexOf(name as ExtraBone)
    : 0;
}

/** Pone el movimiento de los huesos de más (feel/extraPose.ts); `height` pasa la subida a unidades del modelo. */
export function applyExtraPose(m: ModelRig, pose: ExtraPose, height: number): void {
  if (!m.extra) return;
  for (const name of EXTRA_BONES) {
    const e = m.extra[name];
    const p = pose.bones[name];
    if (!e || !p) continue;
    const [x, y, z] = p.rot;
    Quaternion.RotationYawPitchRollToRef(y, x, z, tmpQ);
    tmpV.set(e.at[0], e.at[1] + p.lift * height, e.at[2]);
    Matrix.ComposeToRef(ONE, tmpQ, tmpV, e.bone.getLocalMatrix());
    e.bone.markAsDirty();
  }
}

const ONE = new Vector3(1, 1, 1);
const TINY = new Vector3(0.001, 0.001, 0.001);
const UNSHRINK = Matrix.Scaling(1000, 1000, 1000);
const tmpQ = new Quaternion();
const tmpV = new Vector3();

/** Pone el esqueleto en una postura (giros por hueso, alrededor de su punto de giro). */
/**
 * Pone la postura en los huesos. `armsOnly` (primera persona al poseer): solo se ven los brazos y lo que llevan en las
 * manos; el tronco (y todo lo que va con él), la cabeza y las piernas se encogen a nada para no tapar la cámara. El
 * tronco se encoge con el hueso raíz y los brazos, que cuelgan de él, se compensan para quedar igual.
 */
export function applyLimbPose(m: ModelRig, pose: LimbPose, armsOnly = false): void {
  Matrix.ScalingToRef(
    armsOnly ? TINY.x : 1,
    armsOnly ? TINY.y : 1,
    armsOnly ? TINY.z : 1,
    m.bones.root.getLocalMatrix(),
  );
  m.bones.root.markAsDirty();
  for (const name of BONES) {
    if (name === 'root') continue;
    const b = m.bones[name];
    const [x, y, z] = pose[name];
    const p = m.rig.pivots[name];
    Quaternion.RotationYawPitchRollToRef(y, x, z, tmpQ);
    tmpV.set(p[0], p[1], p[2]);
    const local = b.getLocalMatrix();
    Matrix.ComposeToRef(ONE, tmpQ, tmpV, local);
    // Los brazos deshacen el encogimiento del tronco (el padre se aplica después: local · padre).
    if (armsOnly && (name === 'armL' || name === 'armR')) local.multiplyToRef(UNSHRINK, local);
    b.markAsDirty();
  }
}

/** Pinta toda una malla de un color con colores por vértice (para juntar piezas de colores en una sola malla). */
export function paint(mesh: Mesh, c: RGB): void {
  const n = mesh.getTotalVertices();
  const colors = new Float32Array(n * 4);
  for (let i = 0; i < n; i++) colors.set([c[0], c[1], c[2], 1], i * 4);
  mesh.setVerticesData(VertexBuffer.ColorKind, colors);
}

/** Malla de una pieza en su sitio (sin padre): figura de tamaño 1 escalada, o el aro con sus medidas. */
export function partMesh(scene: Scene, name: string, p: ModelPart): Mesh {
  let mesh: Mesh;
  // Cuantas menos caras mejor: las piezas pequeñas (pupilas, remaches, garras) con el mínimo, las medianas con algo
  // más y las grandes (cuerpos, cabezas) con las suficientes para verse redondas (normales suaves, sin facetas).
  const big = Math.max(p.size[0], p.size[1], p.size[2]);
  const tier = big < 0.06 ? 0 : big < 0.2 ? 1 : 2;
  switch (p.shape) {
    case 'sphere':
      mesh = CreateSphere(name, { diameter: 1, segments: [1, 3, 6][tier] }, scene);
      break;
    case 'box':
      mesh = CreateBox(name, { size: 1 }, scene);
      break;
    case 'cylinder':
      mesh = CreateCylinder(
        name,
        { diameter: 1, height: 1, tessellation: [5, 8, 12][tier] },
        scene,
      );
      break;
    case 'cone':
      mesh = CreateCylinder(
        name,
        { diameterTop: 0, diameterBottom: 1, height: 1, tessellation: [4, 6, 9][tier] },
        scene,
      );
      break;
    case 'torus':
      mesh = CreateTorus(
        name,
        { diameter: p.size[0], thickness: p.size[1], tessellation: 12 },
        scene,
      );
      break;
  }
  if (p.shape !== 'torus') mesh.scaling.set(p.size[0], p.size[1], p.size[2]);
  mesh.position.set(p.at[0], p.at[1], p.at[2]);
  if (p.rot) mesh.rotation.set(p.rot[0], p.rot[1], p.rot[2]);
  mesh.computeWorldMatrix(true);
  return mesh;
}

/** Fuerza de la textura emisiva de los modelos .glb (ver `buildModelMesh`). */
export const GLOW_LEVEL = 4;

/**
 * Junta el cuerpo (`core`, si lo hay, ya en el origen) y las piezas de un modelo en **una sola malla** con colores por
 * vértice: una llamada de dibujo por personaje en vez de una por pieza. Las piezas que brillan van en otra malla, hija
 * de la primera. Cada malla lleva su material, propio de este modelo (el del cuerpo brilla al pasar el cursor).
 */
export function buildModelMesh(
  scene: Scene,
  name: string,
  core: Mesh | null,
  coreColor: RGB,
  parts: readonly ModelPart[],
  owner: number,
  rigged?: {
    rig: Rig;
    look: CreatureLook;
    /** El cuerpo ya trae colores, piel y coordenadas de textura (modelo .glb, ver creatureModels.ts). */
    prebuilt?: { texture: BaseTexture | null; glow?: BaseTexture | null };
  },
): {
  body: Mesh;
  mat: StandardMaterial;
  glowMat: StandardMaterial | null;
  rig: ModelRig | null;
} {
  const plain: Mesh[] = [];
  const glowing: Mesh[] = [];
  if (core) {
    core.computeWorldMatrix(true);
    if (!rigged?.prebuilt) {
      paint(core, coreColor);
      if (rigged) skin(core, rigged.rig);
    }
    plain.push(core);
  }
  parts.forEach((p, i) => {
    const mesh = partMesh(scene, `${name}p${i}`, p);
    paint(
      mesh,
      p.color === 'body' ? coreColor : p.color === 'owner' ? playerColor(owner) : p.color,
    );
    if (rigged) skin(mesh, boneIndex(boneOf(p, rigged.rig, rigged.look), rigged.rig));
    ((p.glow ?? 0) > 0 ? glowing : plain).push(mesh);
  });
  const body = BabylonMesh.MergeMeshes(plain, true, true) as Mesh;
  body.name = name;
  // Sombra por altura en los colores: más oscuro a ras de suelo, algo más claro arriba.
  const positions = body.getVerticesData(VertexBuffer.PositionKind);
  const colors = body.getVerticesData(VertexBuffer.ColorKind);
  if (positions && colors) {
    const shaded = Float32Array.from(colors);
    shadeByHeight(positions, shaded);
    body.setVerticesData(VertexBuffer.ColorKind, shaded);
  }
  const mat = new StandardMaterial(`${name}Mat`, scene);
  mat.diffuseColor = new Color3(1, 1, 1);
  // Algo de brillo bajo el farol (metal, piel húmeda) y un borde de luz: el brillo propio (`emissiveColor`, que
  // pone entitiesView) se ve entero en el contorno y apenas de frente, como una luz que recorta la silueta.
  mat.specularColor = new Color3(0.24, 0.22, 0.2);
  mat.specularPower = 32;
  mat.emissiveFresnelParameters = new FresnelParameters();
  mat.emissiveFresnelParameters.leftColor = new Color3(1.5, 1.45, 1.35);
  mat.emissiveFresnelParameters.rightColor = new Color3(0.3, 0.3, 0.3);
  mat.emissiveFresnelParameters.power = 2.2;
  mat.emissiveFresnelParameters.bias = 0.05;
  if (rigged?.prebuilt?.texture) mat.diffuseTexture = rigged.prebuilt.texture;
  // Lo que brilla solo (lava, llamas): la textura emisiva del .glb, negra en lo demás. El emisivo se suma a la luz y
  // multiplica el color de la textura, así que lo emisivo se ve con su color entero aunque esté a oscuras; el nivel
  // alto compensa el fresnel del borde de luz, que lo baja de frente.
  if (rigged?.prebuilt?.glow) {
    mat.emissiveTexture = rigged.prebuilt.glow;
    mat.emissiveTexture.level = GLOW_LEVEL;
  }
  body.material = mat;
  body.isPickable = false;
  let glowMat: StandardMaterial | null = null;
  if (glowing.length > 0) {
    const glow = BabylonMesh.MergeMeshes(glowing, true, true) as Mesh;
    glow.name = `${name}Glow`;
    glowMat = new StandardMaterial(`${name}GlowMat`, scene);
    glowMat.diffuseColor = new Color3(1, 1, 1);
    glowMat.specularColor = new Color3(0, 0, 0);
    // El brillo se multiplica por el color de cada vértice: cada pieza brilla con su color.
    glowMat.emissiveColor = new Color3(0.85, 0.85, 0.85);
    glow.material = glowMat;
    glow.parent = body;
    glow.isPickable = false;
  }
  let rig: ModelRig | null = null;
  if (rigged) {
    const skeleton = new Skeleton(`${name}Skel`, `${name}Skel`, scene);
    const root = new Bone('root', skeleton, null, Matrix.Identity());
    const bones = { root } as Record<BoneName, Bone>;
    for (const b of BONES) {
      if (b === 'root') continue;
      const [x, y, z] = rigged.rig.pivots[b];
      bones[b] = new Bone(b, skeleton, root, Matrix.Translation(x, y, z));
    }
    // Los de más, todos y en su orden (los índices de la piel cuentan con ello), colgando de su padre.
    let extra: ModelRig['extra'] = null;
    const ex = rigged.rig.extra;
    if (ex) {
      extra = {};
      for (const name of EXTRA_BONES) {
        const at = ex.pivots[name];
        const parentName = ex.parent[name] ?? 'root';
        const pp = parentName === 'root' ? ([0, 0, 0] as const) : rigged.rig.pivots[parentName];
        const rel = at
          ? ([at[0] - pp[0], at[1] - pp[1], at[2] - pp[2]] as const)
          : ([0, 0, 0] as const);
        const bone = new Bone(
          name,
          skeleton,
          at ? bones[parentName] : root,
          Matrix.Translation(rel[0], rel[1], rel[2]),
        );
        if (at) extra[name] = { bone, at: rel };
      }
    }
    body.skeleton = skeleton;
    for (const child of body.getChildMeshes(true)) (child as Mesh).skeleton = skeleton;
    rig = { skeleton, bones, rig: rigged.rig, extra };
  }
  return { body, mat, glowMat, rig };
}

/** Quita un modelo con sus materiales (son suyos), pero no las texturas de un .glb, que comparten todas las copias. */
export function disposeModel(body: Mesh): void {
  for (const m of [body, ...body.getChildMeshes(false)]) {
    if (m.material instanceof StandardMaterial) {
      m.material.diffuseTexture = null;
      m.material.emissiveTexture = null;
    }
  }
  body.dispose(false, true);
}
