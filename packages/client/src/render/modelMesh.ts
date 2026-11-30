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
import { VertexBuffer } from '@babylonjs/core/Buffers/buffer';
import { Mesh as BabylonMesh, type Mesh } from '@babylonjs/core/Meshes/mesh';
import type { Scene } from '@babylonjs/core/scene';
import { playerColor, type RGB } from './palette';
import { shadeByHeight, type ModelPart } from './models';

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
  // más y solo las grandes (cuerpos, cabezas) con las suficientes para no verse cuadradas. Estilo low-poly facetado.
  const big = Math.max(p.size[0], p.size[1], p.size[2]);
  const tier = big < 0.06 ? 0 : big < 0.2 ? 1 : 2;
  switch (p.shape) {
    case 'sphere':
      mesh = CreateSphere(name, { diameter: 1, segments: [1, 2, 4][tier] }, scene);
      break;
    case 'box':
      mesh = CreateBox(name, { size: 1 }, scene);
      break;
    case 'cylinder':
      mesh = CreateCylinder(name, { diameter: 1, height: 1, tessellation: [4, 6, 8][tier] }, scene);
      break;
    case 'cone':
      mesh = CreateCylinder(
        name,
        { diameterTop: 0, diameterBottom: 1, height: 1, tessellation: [3, 5, 6][tier] },
        scene,
      );
      break;
    case 'torus':
      mesh = CreateTorus(
        name,
        { diameter: p.size[0], thickness: p.size[1], tessellation: 8 },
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
): { body: Mesh; mat: StandardMaterial; glowMat: StandardMaterial | null } {
  const plain: Mesh[] = [];
  const glowing: Mesh[] = [];
  if (core) {
    core.computeWorldMatrix(true);
    paint(core, coreColor);
    plain.push(core);
  }
  parts.forEach((p, i) => {
    const mesh = partMesh(scene, `${name}p${i}`, p);
    paint(
      mesh,
      p.color === 'body' ? coreColor : p.color === 'owner' ? playerColor(owner) : p.color,
    );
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
  mat.specularColor = new Color3(0.14, 0.14, 0.14);
  mat.specularPower = 24;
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
  return { body, mat, glowMat };
}
