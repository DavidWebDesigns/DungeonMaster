import type { Turn } from './anim';
import type { AttackPose } from './attackAnim';

/**
 * Reacción al golpe: al recibir un golpe, la criatura se encoge, echa la cabeza y el cuerpo hacia atrás (o hacia un
 * lado, según de dónde venga el golpe), sube los brazos para cubrirse y retrocede un paso; luego se recupera. Se suma
 * a la postura que lleve (andar, guardia, golpe…), sin cortarla.
 */
export const HIT_REACT_SECONDS = 0.42;
/** Lo que tarda en llegar al máximo (el golpe es seco) antes de recuperarse despacio. */
const PEAK = 0.05;

export interface HitReact {
  /** Inclinación (x) y ladeo (z) que se suman al cuerpo. */
  lean: number;
  roll: number;
  /** Encogimiento (escala alta) y retroceso, en fracciones de la altura del modelo, alejándose del golpe. */
  sy: number;
  push: number;
  head: Turn;
  armL: Turn;
  armR: Turn;
}

const ease = (x: number) => {
  const k = Math.max(0, Math.min(1, x));
  return k * k * (3 - 2 * k);
};

/** Fuerza de la reacción `age` segundos después del golpe: sube de golpe y baja suave. 0 antes y después. */
export function hitEnvelope(age: number): number {
  if (age < 0 || age >= HIT_REACT_SECONDS) return 0;
  if (age < PEAK) return ease(age / PEAK);
  return 1 - ease((age - PEAK) / (HIT_REACT_SECONDS - PEAK));
}

/**
 * Reacción `age` segundos después del golpe. `rel` es de dónde viene el golpe respecto a donde mira la criatura
 * (0: de frente, π/2: por su derecha, −π/2: por su izquierda, π: por la espalda).
 */
export function hitReactPose(age: number, rel: number): HitReact {
  const e = hitEnvelope(age);
  const front = Math.cos(rel);
  const right = Math.sin(rel);
  return {
    // De frente se echa atrás; por la espalda, se le va el cuerpo hacia delante.
    lean: -0.32 * front * e,
    // Por la derecha se ladea a la izquierda (ladeo positivo: la cabeza hacia su izquierda), y al revés.
    roll: 0.28 * right * e,
    sy: 1 - 0.09 * e,
    push: 0.1 * e,
    // La cabeza se va hacia atrás con el golpe y se gira algo hacia fuera.
    head: [0.45 * front * e, -0.3 * right * e, 0.2 * right * e],
    // Los brazos suben delante para cubrirse, algo abiertos.
    armL: [-0.75 * e, 0, -0.25 * e],
    armR: [-0.75 * e, 0, 0.25 * e],
  };
}

const addTurn = (a: Turn, b: Turn): Turn => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];

/** La postura `pose` con la reacción sumada (el retroceso lo aplica quien dibuja, porque va en el mundo). */
export function addHitReact(pose: AttackPose, r: HitReact): AttackPose {
  return {
    ...pose,
    lean: pose.lean + r.lean,
    roll: pose.roll + r.roll,
    sy: pose.sy * r.sy,
    limbs: {
      ...pose.limbs,
      head: addTurn(pose.limbs.head, r.head),
      armL: addTurn(pose.limbs.armL, r.armL),
      armR: addTurn(pose.limbs.armR, r.armR),
    },
  };
}

/**
 * De dónde viene el golpe respecto a la criatura: `heading` es hacia donde mira (como `rotation.y`: delante es
 * (sin, cos) en x, z) y (`dx`, `dz`), hacia el atacante. Sin dirección (una trampa, por ejemplo), de frente.
 */
export function relativeHitAngle(heading: number, dx: number, dz: number): number {
  if (Math.hypot(dx, dz) < 1e-6) return 0;
  const front = dx * Math.sin(heading) + dz * Math.cos(heading);
  const right = dx * Math.cos(heading) - dz * Math.sin(heading);
  return Math.atan2(right, front);
}

/** Golpes recibidos por criatura: cuándo y desde dónde (posición estimada del atacante, o null). */
export class HitBoard {
  private readonly hits = new Map<number, { at: number; from: { x: number; y: number } | null }>();

  hit(id: number, now: number, from: { x: number; y: number } | null): void {
    this.hits.set(id, { at: now, from });
  }

  /** El golpe en curso (edad y de dónde vino) o null si ya pasó la reacción. */
  get(id: number, now: number): { age: number; from: { x: number; y: number } | null } | null {
    const h = this.hits.get(id);
    if (!h) return null;
    const age = now - h.at;
    if (age >= HIT_REACT_SECONDS) {
      this.hits.delete(id);
      return null;
    }
    return { age, from: h.from };
  }

  forget(id: number): void {
    this.hits.delete(id);
  }
}
