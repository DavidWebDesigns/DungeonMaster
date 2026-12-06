import type { ActivityPose, LimbPose } from './anim';
import { mixPose, type AttackPose } from './attackAnim';

/**
 * Mezcla entre posturas: al pasar de una actividad a otra (andar, quieta, pelear, comer, dormir, derrotada…) la
 * postura no salta de golpe, sino que va de la última que se dibujó a la nueva en `BLEND_SECONDS`, con entrada y
 * salida suaves. Dentro de una misma actividad no mezcla nada: los golpes y los pasos siguen igual de secos.
 */
export const BLEND_SECONDS = 0.22;

/** Postura completa (cuerpo y extremidades) de una actividad, en la forma de las de golpe (sin torsión ni avance). */
export function fullPose(body: ActivityPose, limbs: LimbPose): AttackPose {
  return {
    limbs,
    lean: body.lean,
    roll: body.roll,
    yaw: 0,
    sx: body.sx,
    sy: body.sy,
    lift: body.lift,
    lunge: 0,
  };
}

const ease = (x: number) => {
  const k = Math.max(0, Math.min(1, x));
  return k * k * (3 - 2 * k);
};

interface Track {
  key: string;
  /** Postura desde la que se mezcla (null: ya no mezcla). */
  from: AttackPose | null;
  since: number;
  last: AttackPose;
}

/** Mezclador de posturas por unidad (`id`). Cada fotograma: `blend` con la postura de su actividad (`key`). */
export class PoseBlend {
  private readonly tracks = new Map<number, Track>();

  constructor(private readonly seconds = BLEND_SECONDS) {}

  /**
   * La postura que se dibuja: `target` si la actividad `key` sigue igual y ya acabó la mezcla; si la actividad acaba
   * de cambiar, la mezcla desde la última postura dibujada (aunque estuviera a medio mezclar) hasta `target`.
   */
  blend(id: number, key: string, target: AttackPose, now: number): AttackPose {
    const t = this.tracks.get(id);
    if (!t) {
      this.tracks.set(id, { key, from: null, since: now, last: target });
      return target;
    }
    if (t.key !== key) {
      t.from = t.last;
      t.key = key;
      t.since = now;
    }
    let out = target;
    if (t.from) {
      const k = (now - t.since) / this.seconds;
      if (k >= 1) t.from = null;
      else out = mixPose(t.from, target, ease(k));
    }
    t.last = out;
    return out;
  }

  forget(id: number): void {
    this.tracks.delete(id);
  }
}
