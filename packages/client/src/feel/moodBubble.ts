/**
 * El globo de ánimo sobre la cabeza, animado según el ánimo (puro y solo en función del tiempo):
 * - Radiante: dorado, late como un corazón, flota y gira.
 * - Contenta: verde, da saltitos y se aplasta al caer.
 * - Triste: amarillo apagado, cuelga bajo, alicaído, y se mece despacio.
 * - Enfadada: nube de tormenta que tiembla y se hincha.
 * - Furiosa: nube negra que relampaguea y tiembla mucho.
 * Al cambiar de ánimo, el globo aparece de golpe con un rebote (`since`: segundos desde el cambio).
 */
import { moodCloudOf } from '../render/creatureStyle';
import type { RGB } from '../render/palette';

/** Tamaño del globo: el de antes (0,22) es un 115 % mayor que el nuevo. */
export const MOOD_BUBBLE_SIZE = 0.22 / 2.15;

export interface MoodBubble {
  color: RGB;
  /** Escala en x, y, z (sobre `MOOD_BUBBLE_SIZE`). */
  sx: number;
  sy: number;
  sz: number;
  /** Desplazamiento sobre su sitio, en las mismas unidades que el tamaño (se multiplica por la escala del juego). */
  x: number;
  y: number;
  /** Giro en y (radianes). */
  spin: number;
}

/** Rebote al aparecer: crece desde nada en 0,12 s, se pasa y vuelve a su tamaño en medio segundo. */
export function moodPop(since: number): number {
  if (since < 0) return 1;
  const grow = Math.min(1, since / 0.12);
  return grow * (1 + 0.45 * Math.exp(-since * 7) * Math.sin(since * 16));
}

export function moodBubble(band: string, t: number, phase: number, since: number): MoodBubble {
  const base = moodCloudOf(band, t);
  const w = t + phase;
  let sx = base.scale.x;
  let sy = base.scale.y;
  let sz = base.scale.x;
  let x = 0;
  let y = 0;
  let spin = 0;
  let color: RGB = base.color;
  switch (band) {
    case 'radiant': {
      // Latido doble (pum-pum) y un brillo que sube con él.
      const beat =
        Math.max(0, Math.sin(w * 4.4)) ** 6 + 0.6 * Math.max(0, Math.sin(w * 4.4 - 0.9)) ** 6;
      const k = 1 + 0.22 * beat;
      sx *= k;
      sy *= k;
      sz *= k;
      y = 0.03 * Math.sin(w * 1.8);
      spin = w * 1.5;
      color = [base.color[0] * (1 + 0.3 * beat), base.color[1] * (1 + 0.3 * beat), base.color[2]];
      break;
    }
    case 'happy': {
      // Saltitos: arriba en el aire redondo, abajo se aplasta.
      const hop = Math.abs(Math.sin(w * 3.2));
      const squash = (1 - hop) ** 4;
      y = 0.08 * hop;
      sy *= 1 - 0.28 * squash;
      sx *= 1 + 0.18 * squash;
      sz *= 1 + 0.18 * squash;
      break;
    }
    case 'unhappy': {
      // Alicaído: más bajo, chafado como una gota, y se mece despacio.
      y = -0.04 + 0.015 * Math.sin(w * 0.9);
      x = 0.035 * Math.sin(w * 1.2);
      sy *= 0.8;
      sx *= 1.08;
      sz *= 1.08;
      const dim = 0.85 + 0.1 * Math.sin(w * 0.9);
      color = [base.color[0] * dim, base.color[1] * dim, base.color[2] * dim];
      break;
    }
    case 'angry': {
      // Nube que tiembla y se hincha a golpes.
      x = 0.014 * Math.sin(w * 31);
      const puff = 1 + 0.1 * Math.max(0, Math.sin(w * 5)) ** 2;
      sx *= puff;
      sz *= puff;
      y = 0.01 * Math.sin(w * 2);
      break;
    }
    case 'furious': {
      x = 0.028 * Math.sin(w * 43);
      y = 0.012 * Math.sin(w * 29);
      const puff = 1 + 0.12 * Math.max(0, Math.sin(w * 7)) ** 2;
      sx *= puff;
      sz *= puff;
      break;
    }
    default:
      break;
  }
  const pop = moodPop(since);
  return { color, sx: sx * pop, sy: sy * pop, sz: sz * pop, x, y, spin };
}
