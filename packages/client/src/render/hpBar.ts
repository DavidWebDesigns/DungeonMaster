/**
 * Barra de vida sobre una criatura o una trampa: fondo, relleno y, si hace falta, marco (y un halo suave). Todas las
 * piezas cuelgan de un nodo que siempre mira a la cámara, así el relleno se acorta hacia la izquierda en pantalla y
 * nunca se sale del marco, gire como gire el cuerpo.
 */
import { Color3 } from '@babylonjs/core/Maths/math.color';
import { StandardMaterial } from '@babylonjs/core/Materials/standardMaterial';
import { CreatePlane } from '@babylonjs/core/Meshes/Builders/planeBuilder';
import type { Mesh } from '@babylonjs/core/Meshes/mesh';
import { TransformNode } from '@babylonjs/core/Meshes/transformNode';
import type { Scene } from '@babylonjs/core/scene';
import type { RGB } from './palette';

/** Escala y desplazamiento del relleno para una fracción de vida: queda pegado a la izquierda del fondo. */
export function hpFillLayout(frac: number, width: number): { scaleX: number; offsetX: number } {
  const f = Math.max(0.001, Math.min(1, frac));
  return { scaleX: f, offsetX: (-width / 2) * (1 - f) };
}

export interface HpBar {
  root: TransformNode;
  setVisible(on: boolean): void;
  /** Vida (0 a 1) y color del relleno. */
  set(frac: number, fill: RGB): void;
  /** Marco del color dado (null = sin marco) y, con `glow`, un halo suave alrededor. */
  setFrame(color: RGB | null, glow: boolean): void;
  dispose(): void;
}

function flat(scene: Scene, name: string, color: RGB, alpha = 1): StandardMaterial {
  const m = new StandardMaterial(name, scene);
  m.disableLighting = true;
  m.emissiveColor = new Color3(...color);
  m.alpha = alpha;
  return m;
}

export function makeHpBar(
  scene: Scene,
  name: string,
  width: number,
  height: number,
  parent: TransformNode,
  y: number,
): HpBar {
  const root = new TransformNode(`${name}Root`, scene);
  root.parent = parent;
  root.position.y = y;
  root.billboardMode = TransformNode.BILLBOARDMODE_ALL;
  const pad = height * 0.6;
  const plane = (n: string, w: number, h: number, group: number, mat: StandardMaterial): Mesh => {
    const m = CreatePlane(`${name}${n}`, { width: w, height: h }, scene);
    m.material = mat;
    m.parent = root;
    m.renderingGroupId = group;
    m.isPickable = false;
    return m;
  };
  const glowMat = flat(scene, `${name}GlowMat`, [1, 1, 1], 0.28);
  const glow = plane('Glow', width + pad * 5, height + pad * 5, 1, glowMat);
  const frameMat = flat(scene, `${name}FrameMat`, [1, 1, 1]);
  const frame = plane('Frame', width + pad * 2, height + pad * 2, 1, frameMat);
  plane('Back', width, height, 2, flat(scene, `${name}BackMat`, [0.08, 0.06, 0.1]));
  const fillMat = flat(scene, `${name}FillMat`, [0, 1, 0]);
  const fill = plane('Fill', width, height, 3, fillMat);
  let visible = true;
  let framed = false;
  let glowing = false;
  const sync = () => {
    root.setEnabled(visible);
    frame.setEnabled(framed);
    glow.setEnabled(framed && glowing);
  };
  sync();
  return {
    root,
    setVisible(on) {
      visible = on;
      sync();
    },
    set(frac, color) {
      const l = hpFillLayout(frac, width);
      fill.scaling.x = l.scaleX;
      fill.position.x = l.offsetX;
      fillMat.emissiveColor = new Color3(...color);
    },
    setFrame(color, withGlow) {
      framed = color !== null;
      glowing = withGlow;
      if (color) frameMat.emissiveColor = new Color3(...color);
      sync();
    },
    dispose() {
      root.dispose(false, true);
    },
  };
}
