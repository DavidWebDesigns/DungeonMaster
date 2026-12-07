/**
 * La mano de esqueleto en pantalla: sigue al ratón a una altura fija sobre el suelo (con cámara ortográfica, cualquier
 * punto del rayo del ratón se ve justo bajo el puntero), mira hacia donde mira la cámara, se ladea con la velocidad y
 * pone la postura del animador (feel/handAnim.ts). Lo que lleva cuelga de un péndulo (feel/handSway.ts).
 */
import type { Scene } from '@babylonjs/core/scene';
import { Quaternion, Vector3 } from '@babylonjs/core/Maths/math.vector';
import { HandAnimator, swayTilt, type HandAction, type HandMode } from '../feel/handAnim';
import { HangSpring } from '../feel/handSway';
import { HAND_SIDE, buildHandModel, type HandModel } from './handModel';
import type { RGB } from './palette';
import { ISO } from './cameraMath';

/** Altura (tiles) a la que va la mano: por encima de los muros más altos, con lo que lleva colgando debajo. */
export const HAND_HEIGHT = 3.3;

/** Dónde va la muñeca respecto al origen de la mano (en largos de mano). */
const WRIST_BACK = 0.55;
/** Cuánto se levanta la mano para mirar a la cámara (lo que le falta a su inclinación para ir de frente, al 70 %). */
const FACE_CAMERA = (Math.PI / 2 - (ISO.elevationDeg * Math.PI) / 180) * 0.7;
/** De lado, como una flecha de puntero: girada en la pantalla con los dedos hacia arriba a la izquierda... */
export const HAND_SCREEN_TILT = 0.62;
/** ...y algo vuelta sobre el eje de los dedos, enseñando el canto del pulgar. */
export const HAND_EDGE_TURN = 0.5;
/** Rapidez (1/s) con la que la mano se recoloca para dejar la punta del índice bajo el puntero (rápida pero suave,
 * para que un toque con el dedo se vea bajar y volver). */
const TIP_FOLLOW = 9;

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

export class HandView {
  private readonly model: HandModel;
  private readonly anim = new HandAnimator();
  readonly spring = new HangSpring();
  private last: { x: number; z: number } | null = null;
  private vel = { x: 0, z: 0 };
  private acc = { x: 0, z: 0 };
  /** Desplazamiento de la mano que pone la punta del índice bajo el puntero (suavizado). */
  private tipOffset: Vector3 | null = null;
  private readonly orient = new Quaternion();
  private shown = false;

  private readonly gem: RGB;

  constructor(scene: Scene, ownerColor: RGB) {
    this.gem = ownerColor;
    this.model = buildHandModel(scene, ownerColor);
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
    const p = this.model.grip.getAbsolutePosition();
    return { x: p.x, y: p.y, z: p.z };
  }

  update(f: HandFrame): void {
    const { model } = this;
    const show = f.visible && f.at !== null;
    if (show !== this.shown) {
      model.root.setEnabled(show);
      this.shown = show;
      if (!show) {
        this.last = null;
        this.tipOffset = null;
        this.spring.reset();
      }
    }
    if (!show || !f.at) return;
    const at = f.at;
    // Velocidad y aceleración suavizadas (para ladearse y para el péndulo).
    if (this.last && f.dt > 0) {
      const k = 1 - Math.exp(-f.dt * 14);
      const vx = (at.x - this.last.x) / f.dt;
      const vz = (at.z - this.last.z) / f.dt;
      const nx = this.vel.x + (vx - this.vel.x) * k;
      const nz = this.vel.z + (vz - this.vel.z) * k;
      const ka = 1 - Math.exp(-f.dt * 10);
      this.acc.x += ((nx - this.vel.x) / f.dt - this.acc.x) * ka;
      this.acc.z += ((nz - this.vel.z) / f.dt - this.acc.z) * ka;
      this.vel = { x: nx, z: nz };
    } else {
      this.vel = { x: 0, z: 0 };
      this.acc = { x: 0, z: 0 };
    }
    this.last = { x: at.x, z: at.z };
    this.spring.step(f.dt, this.acc.x, this.acc.z, f.weight);

    this.anim.setMode(f.mode, f.now);
    const p = this.anim.sample(f.now);

    const flen = Math.hypot(f.forward.x, f.forward.z) || 1;
    const fx = f.forward.x / flen;
    const fz = f.forward.z / flen;
    // Velocidad vista desde la cámara: a la derecha de la pantalla y hacia arriba de la pantalla.
    const right = this.vel.x * fz - this.vel.z * fx;
    const ahead = this.vel.x * fx + this.vel.z * fz;
    const tilt = swayTilt(right, ahead);

    model.root.position.set(at.x, HAND_HEIGHT + p.lift * f.scale, at.z);
    // El dorso mira a la cámara, con los dedos hacia arriba de la pantalla y algo de perspectiva; de lado, como una
    // flecha de puntero: girada en la pantalla (en torno a la normal del dorso) y vuelta sobre los dedos.
    Quaternion.RotationYawPitchRollToRef(
      Math.atan2(fx, fz) + p.yaw * HAND_SIDE,
      -FACE_CAMERA,
      0,
      this.orient,
    );
    this.orient.multiplyInPlace(
      Quaternion.RotationAxis(Vector3.Up(), HAND_SCREEN_TILT * HAND_SIDE),
    );
    this.orient.multiplyInPlace(
      Quaternion.RotationAxis(Vector3.Forward(), HAND_EDGE_TURN * HAND_SIDE),
    );
    model.root.rotationQuaternion = this.orient;
    model.root.scaling.setAll(f.scale);
    model.wrist.position.set(0, 0, -WRIST_BACK);
    model.wrist.rotation.set(p.pitch + tilt.pitch, 0, (p.roll + tilt.roll) * HAND_SIDE);
    model.fingers.forEach((rig, i) => {
      const fp = p.fingers[i]!;
      rig.knuckle.rotation.set(fp.curl[0], fp.spread * HAND_SIDE, 0);
      rig.middle.rotation.set(fp.curl[1], 0, 0);
      rig.tip.rotation.set(fp.curl[2], 0, 0);
    });
    model.thumb.meta.rotation.set(p.thumb.curl[0] * 0.9, -p.thumb.spread * HAND_SIDE, 0);
    model.thumb.proximal.rotation.set(p.thumb.curl[1], 0, 0);
    model.thumb.tip.rotation.set(p.thumb.curl[2], 0, 0);
    // La gema del brazalete late despacio.
    const g = 1.15 + 0.35 * Math.sin(f.now * 2.6);
    model.gemMat.emissiveColor.set(this.gem[0] * g, this.gem[1] * g, this.gem[2] * g);
    // La punta del índice, justo bajo el puntero: se mide dónde queda y se mueve la mano entera para ponerla ahí
    // (con cámara ortográfica, cualquier punto del rayo del ratón cae bajo el puntero, así que vale la altura de la
    // mano). Se sigue suave para que los dedos que se mueven no la hagan temblar.
    const base = model.root.position.clone();
    this.computeAll();
    const want = new Vector3(at.x, HAND_HEIGHT, at.z).subtract(
      model.indexTip.getAbsolutePosition(),
    );
    if (!this.tipOffset) this.tipOffset = want;
    else
      this.tipOffset.addInPlace(
        want.subtract(this.tipOffset).scale(1 - Math.exp(-f.dt * TIP_FOLLOW)),
      );
    model.root.position.copyFrom(base.add(this.tipOffset));
    this.computeAll();
  }

  private computeAll(): void {
    const { model } = this;
    model.root.computeWorldMatrix(true);
    model.wrist.computeWorldMatrix(true);
    for (const rig of model.fingers) {
      rig.base.computeWorldMatrix(true);
      rig.knuckle.computeWorldMatrix(true);
      rig.middle.computeWorldMatrix(true);
      rig.tip.computeWorldMatrix(true);
    }
    model.indexTip.computeWorldMatrix(true);
    model.grip.computeWorldMatrix(true);
  }
}
