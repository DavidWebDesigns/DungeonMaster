/**
 * La mano de esqueleto en pantalla: sigue al ratón a una altura fija sobre el suelo (con cámara ortográfica, cualquier
 * punto del rayo del ratón se ve justo bajo el puntero), mira hacia donde mira la cámara, se ladea con la velocidad y
 * pone la postura del animador (feel/handAnim.ts). Lo que lleva cuelga de un péndulo (feel/handSway.ts).
 *
 * Barata: la postura va a los huesos (la GPU dobla la malla) y la mano se coloca con cuentas directas, sin calcular
 * matrices de nodos ni crear objetos en cada fotograma.
 */
import type { Scene } from '@babylonjs/core/scene';
import { Quaternion, Vector3 } from '@babylonjs/core/Maths/math.vector';
import { HandAnimator, modePose, swayTilt, type HandAction, type HandMode } from '../feel/handAnim';
import { HangSpring } from '../feel/handSway';
import {
  GRIP_LOCAL,
  HAND_SIDE,
  WRIST_BACK,
  buildHandModel,
  indexTipAt,
  type HandModel,
} from './handModel';
import type { RGB } from './palette';
import { ISO } from './cameraMath';

/** Altura (tiles) a la que va la mano: por encima de los muros más altos, con lo que lleva colgando debajo. */
export const HAND_HEIGHT = 3.3;

/** Tamaño de la mano respecto a la escala que pide el zoom (más pequeña que antes, para no tapar el juego). */
export const HAND_SIZE = 0.6;

/** Cuánto se levanta la mano para mirar a la cámara (lo que le falta a su inclinación para ir de frente, al 70 %). */
const FACE_CAMERA = (Math.PI / 2 - (ISO.elevationDeg * Math.PI) / 180) * 0.7;
/**
 * De lado, como una flecha de puntero que señala de derecha a izquierda: girada en la pantalla (en torno a la normal
 * del dorso) con la punta del índice arriba a la izquierda y la mano abajo a la derecha...
 */
export const HAND_SCREEN_TILT = -0.62;
/** ...y algo vuelta sobre el eje de los dedos, enseñando el canto del pulgar. */
export const HAND_EDGE_TURN = -0.5;

export interface HandFrame {
  /** Punto del rayo del ratón a `HAND_HEIGHT`, o null si el ratón no está sobre el juego. */
  at: { x: number; z: number } | null;
  /** ¿Se dibuja? (no en modo teléfono, ni al poseer). */
  visible: boolean;
  mode: HandMode;
  /** Hacia dónde mira la cámara, sobre el suelo (x, z). */
  forward: { x: number; z: number };
  /** Escala de la mano (crece al alejar la cámara, para verse siempre parecida). */
  scale: number;
  /** Peso de lo que lleva (0, nada o un Imp; más, criaturas grandes o varias). */
  weight: number;
  now: number;
  dt: number;
}

const UP = Vector3.Up();
const FORWARD = Vector3.Forward();

/**
 * Giro de la mano en el mundo: el dorso mira a la cámara, con los dedos hacia arriba de la pantalla y algo de
 * perspectiva; de lado, girada en la pantalla y vuelta sobre los dedos. `yaw` es el de la postura.
 */
export function handOrientation(
  fx: number,
  fz: number,
  yaw: number,
  out: Quaternion,
  tmp = new Quaternion(),
): Quaternion {
  Quaternion.RotationYawPitchRollToRef(Math.atan2(fx, fz) + yaw * HAND_SIDE, -FACE_CAMERA, 0, out);
  out.multiplyInPlace(Quaternion.RotationAxisToRef(UP, HAND_SCREEN_TILT * HAND_SIDE, tmp));
  out.multiplyInPlace(Quaternion.RotationAxisToRef(FORWARD, HAND_EDGE_TURN * HAND_SIDE, tmp));
  return out;
}

export class HandView {
  private readonly model: HandModel;
  private readonly anim = new HandAnimator();
  readonly spring = new HangSpring();
  private hasLast = false;
  private lastX = 0;
  private lastZ = 0;
  private velX = 0;
  private velZ = 0;
  private accX = 0;
  private accZ = 0;
  private readonly orient = new Quaternion();
  private readonly tmpQ = new Quaternion();
  private readonly wristQ = new Quaternion();
  private readonly tmpV = new Vector3();
  /** Punta del índice al señalar, en el espacio de la mano: lo que se pone justo bajo el puntero. */
  private readonly tipAnchor: Vector3;
  private readonly grip = new Vector3();
  private shown = false;
  private readonly gem: RGB;

  constructor(scene: Scene, ownerColor: RGB) {
    this.gem = ownerColor;
    this.model = buildHandModel(scene, ownerColor);
    this.model.root.rotationQuaternion = this.orient;
    this.tipAnchor = indexTipAt(this.model.geometry, modePose('point', 0));
    this.model.root.setEnabled(false);
  }

  play(action: HandAction, now: number): void {
    this.anim.play(action, now);
  }

  /** ¿Está a la vista? */
  get visible(): boolean {
    return this.shown;
  }

  /** Punto del mundo del que cuelga lo que lleva (solo si la mano está a la vista). */
  gripPoint(): { x: number; y: number; z: number } | null {
    if (!this.shown) return null;
    return { x: this.grip.x, y: this.grip.y, z: this.grip.z };
  }

  update(f: HandFrame): void {
    const { model } = this;
    const show = f.visible && f.at !== null;
    if (show !== this.shown) {
      model.root.setEnabled(show);
      this.shown = show;
      if (!show) {
        this.hasLast = false;
        this.spring.reset();
      }
    }
    if (!show || !f.at) return;
    const at = f.at;
    // Velocidad y aceleración suavizadas (para ladearse y para el péndulo).
    if (this.hasLast && f.dt > 0) {
      const k = 1 - Math.exp(-f.dt * 14);
      const nx = this.velX + ((at.x - this.lastX) / f.dt - this.velX) * k;
      const nz = this.velZ + ((at.z - this.lastZ) / f.dt - this.velZ) * k;
      const ka = 1 - Math.exp(-f.dt * 10);
      this.accX += ((nx - this.velX) / f.dt - this.accX) * ka;
      this.accZ += ((nz - this.velZ) / f.dt - this.accZ) * ka;
      this.velX = nx;
      this.velZ = nz;
    } else {
      this.velX = this.velZ = this.accX = this.accZ = 0;
    }
    this.hasLast = true;
    this.lastX = at.x;
    this.lastZ = at.z;
    this.spring.step(f.dt, this.accX, this.accZ, f.weight);

    this.anim.setMode(f.mode, f.now);
    const p = this.anim.sample(f.now);

    const flen = Math.hypot(f.forward.x, f.forward.z) || 1;
    const fx = f.forward.x / flen;
    const fz = f.forward.z / flen;
    // Velocidad vista desde la cámara: a la derecha de la pantalla y hacia arriba de la pantalla.
    const tilt = swayTilt(this.velX * fz - this.velZ * fx, this.velX * fx + this.velZ * fz);
    const scale = f.scale * HAND_SIZE;

    handOrientation(fx, fz, p.yaw, this.orient, this.tmpQ);
    model.root.scaling.setAll(scale);
    // La punta del índice (en su postura de señalar) cae justo bajo el puntero en este mismo fotograma: con cámara
    // ortográfica vale cualquier punto del rayo, así que basta con restar dónde queda la punta. Lo que mueve la postura
    // (un toque, coger, soltar) se ve, porque se mide con la postura fija; `lift` sube o baja toda la mano.
    this.tipAnchor.scaleToRef(scale, this.tmpV);
    this.tmpV.rotateByQuaternionToRef(this.orient, this.tmpV);
    model.root.position.set(
      at.x - this.tmpV.x,
      HAND_HEIGHT - this.tmpV.y + p.lift * scale,
      at.z - this.tmpV.z,
    );

    // La postura, a los huesos.
    const b = model.bones;
    const g = model.geometry;
    const wristPitch = p.pitch + tilt.pitch;
    const wristRoll = (p.roll + tilt.roll) * HAND_SIDE;
    b[g.wrist]!.setYawPitchRoll(0, wristPitch, wristRoll);
    for (let i = 0; i < 4; i++) {
      const fp = p.fingers[i]!;
      const fb = g.fingers[i]!;
      b[fb[0]]!.setYawPitchRoll(fp.spread * HAND_SIDE, fp.curl[0], 0);
      b[fb[1]]!.setYawPitchRoll(0, fp.curl[1], 0);
      b[fb[2]]!.setYawPitchRoll(0, fp.curl[2], 0);
    }
    b[g.thumb[0]]!.setYawPitchRoll(-p.thumb.spread * HAND_SIDE, p.thumb.curl[0] * 0.9, 0);
    b[g.thumb[1]]!.setYawPitchRoll(0, p.thumb.curl[1], 0);
    b[g.thumb[2]]!.setYawPitchRoll(0, p.thumb.curl[2], 0);

    // El punto de agarre: bajo la palma, en la muñeca girada, llevado al mundo.
    Quaternion.RotationYawPitchRollToRef(0, wristPitch, wristRoll, this.wristQ);
    this.grip.set(GRIP_LOCAL[0], GRIP_LOCAL[1], GRIP_LOCAL[2]);
    this.grip.rotateByQuaternionToRef(this.wristQ, this.grip);
    this.grip.z -= WRIST_BACK;
    this.grip.scaleInPlace(scale);
    this.grip.rotateByQuaternionToRef(this.orient, this.grip);
    this.grip.addInPlace(model.root.position);

    // La gema del anillo late despacio.
    const pulse = 1.15 + 0.35 * Math.sin(f.now * 2.6);
    model.gemMat.emissiveColor.set(this.gem[0] * pulse, this.gem[1] * pulse, this.gem[2] * pulse);
  }
}
