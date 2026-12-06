import { Color3 } from '@babylonjs/core/Maths/math.color';
import { CreateCylinder } from '@babylonjs/core/Meshes/Builders/cylinderBuilder';
import { CreateSphere } from '@babylonjs/core/Meshes/Builders/sphereBuilder';
import { CreateTorus } from '@babylonjs/core/Meshes/Builders/torusBuilder';
import { StandardMaterial } from '@babylonjs/core/Materials/standardMaterial';
import { VertexBuffer } from '@babylonjs/core/Buffers/buffer';
import { Mesh } from '@babylonjs/core/Meshes/mesh';
// Efecto lateral: habilita createInstance (cada cerdito es una instancia).
import '@babylonjs/core/Meshes/instancedMesh';
import type { Scene } from '@babylonjs/core/scene';
import type { RGB } from './palette';

/**
 * Cerdito alado del Criadero, hecho de piezas en código: cuerpo rosa redondo, cabeza con hocico, orejas, ojos, patas
 * con pezuñas y cola rizada, y dos alas blancas de paloma con plumas que aletean (mallas aparte con el pivote en el
 * hombro). Medidas en múltiplos de la escala de las unidades; el morro mira hacia +x.
 */

const PINK: RGB = [0.96, 0.64, 0.7];
const PINK_DARK: RGB = [0.88, 0.48, 0.57];
const HOOF: RGB = [0.45, 0.28, 0.3];
const DARK: RGB = [0.12, 0.08, 0.1];
const WHITE: RGB = [0.97, 0.97, 0.95];
const FEATHER_TIP: RGB = [0.84, 0.85, 0.9];

/** Altura (en la escala de las unidades) del hombro donde nacen las alas, y su separación del centro. */
export const WING_SHOULDER = { x: 0.02, y: 0.29, z: 0.085 };

function tint(mesh: Mesh, c: RGB): Mesh {
  const n = mesh.getTotalVertices();
  const colors = new Float32Array(n * 4);
  for (let i = 0; i < n; i++) colors.set([c[0], c[1], c[2], 1], i * 4);
  mesh.setVerticesData(VertexBuffer.ColorKind, colors);
  return mesh;
}

function place(
  mesh: Mesh,
  pos: [number, number, number],
  scale: [number, number, number] = [1, 1, 1],
  rot: [number, number, number] = [0, 0, 0],
): Mesh {
  mesh.position.set(...pos);
  mesh.scaling.set(...scale);
  mesh.rotation.set(...rot);
  return mesh;
}

function merge(name: string, parts: Mesh[], mat: StandardMaterial): Mesh {
  const m = Mesh.MergeMeshes(parts, true, true) as Mesh;
  m.name = name;
  m.convertToFlatShadedMesh();
  m.material = mat;
  m.isPickable = false;
  return m;
}

export interface PigletTemplates {
  body: Mesh;
  /** Ala izquierda (+z) y derecha (−z), con el origen en el hombro. */
  wingL: Mesh;
  wingR: Mesh;
}

/** Ala de paloma hacia el lado `side` (1: +z, −1: −z): base cubierta de plumas y cinco remeras en abanico. */
function wing(scene: Scene, name: string, side: 1 | -1, mat: StandardMaterial): Mesh {
  const parts: Mesh[] = [];
  const base = CreateSphere(`${name}Base`, { diameter: 1, segments: 6 }, scene);
  parts.push(tint(place(base, [-0.02, 0, side * 0.07], [0.12, 0.025, 0.15]), WHITE));
  for (let k = 0; k < 5; k++) {
    // De la pluma de delante (más corta, hacia fuera) a la de atrás (más larga, hacia atrás).
    const ang = 0.15 + k * 0.32;
    const len = 0.16 + k * 0.018;
    const f = CreateSphere(`${name}F${k}`, { diameter: 1, segments: 5 }, scene);
    const cx = -Math.sin(ang) * len * 0.5 - 0.02;
    const cz = side * (0.07 + Math.cos(ang) * len * 0.5);
    place(f, [cx, -0.004 * k, cz], [0.055, 0.012, len], [0, side * -ang, 0]);
    parts.push(tint(f, k % 2 === 0 ? WHITE : FEATHER_TIP));
  }
  return merge(name, parts, mat);
}

/** Plantillas del cerdito (ocultas); cada cerdito del juego es una instancia de ellas. */
export function buildPigletTemplates(scene: Scene): PigletTemplates {
  const mat = new StandardMaterial('pigletMat', scene);
  mat.diffuseColor = new Color3(1, 1, 1);
  mat.specularColor = new Color3(0.08, 0.08, 0.08);
  const p: Mesh[] = [];
  const sphere = (n: string, seg = 8) => CreateSphere(n, { diameter: 1, segments: seg }, scene);
  p.push(tint(place(sphere('pigBody', 10), [0, 0.17, 0], [0.34, 0.25, 0.26]), PINK));
  p.push(tint(place(sphere('pigHead'), [0.16, 0.22, 0], [0.2, 0.19, 0.2]), PINK));
  const snout = CreateCylinder(
    'pigSnout',
    { diameter: 0.09, height: 0.05, tessellation: 10 },
    scene,
  );
  p.push(tint(place(snout, [0.265, 0.205, 0], [1, 1, 1], [0, 0, Math.PI / 2]), PINK_DARK));
  for (const s of [1, -1]) {
    p.push(
      tint(place(sphere('pigNostril', 4), [0.29, 0.207, s * 0.017], [0.012, 0.022, 0.016]), HOOF),
    );
    p.push(tint(place(sphere('pigEye', 5), [0.225, 0.255, s * 0.06], [0.03, 0.035, 0.03]), DARK));
    const ear = CreateCylinder(
      'pigEar',
      { diameterTop: 0, diameterBottom: 0.075, height: 0.075, tessellation: 4 },
      scene,
    );
    p.push(tint(place(ear, [0.13, 0.315, s * 0.065], [1, 1, 0.5], [s * 0.55, 0, -0.5]), PINK_DARK));
    for (const fx of [0.09, -0.09]) {
      const leg = CreateCylinder(
        'pigLeg',
        { diameter: 0.065, height: 0.09, tessellation: 6 },
        scene,
      );
      p.push(tint(place(leg, [fx, 0.06, s * 0.075]), PINK));
      const hoof = CreateCylinder(
        'pigHoof',
        { diameter: 0.068, height: 0.025, tessellation: 6 },
        scene,
      );
      p.push(tint(place(hoof, [fx, 0.0125, s * 0.075]), HOOF));
    }
  }
  const tail = CreateTorus('pigTail', { diameter: 0.05, thickness: 0.014, tessellation: 8 }, scene);
  p.push(tint(place(tail, [-0.18, 0.23, 0], [1, 1, 1], [0, 0, Math.PI / 2.4]), PINK_DARK));
  const body = merge('pigletBody', p, mat);
  const wingL = wing(scene, 'pigletWingL', 1, mat);
  const wingR = wing(scene, 'pigletWingR', -1, mat);
  for (const t of [body, wingL, wingR]) t.isVisible = false;
  return { body, wingL, wingR };
}

/** Aleteo: ángulo de cada ala (alzada en positivo) en el instante `t`; rápido, con una pausa planeando. */
export function wingFlap(t: number): number {
  const beat = Math.sin(t * 14);
  const glide = 0.5 + 0.5 * Math.sin(t * 1.3);
  return 0.25 + glide * 0.55 * beat;
}
