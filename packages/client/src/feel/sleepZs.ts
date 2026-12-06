/**
 * «ZzZz…» sobre un Imp holgazán: letras que salen de su cabeza, suben haciendo eses, crecen y se desvanecen, una tras
 * otra en bucle. Solo dibujo; las medidas van en múltiplos de la escala de las unidades.
 */

/** Cuántas zetas hay en el aire a la vez. */
export const SLEEP_Z_COUNT = 4;
/** Segundos que tarda cada zeta en subir y desaparecer. */
export const SLEEP_Z_PERIOD = 2.4;

export interface SleepZ {
  /** Desplazamiento lateral y altura sobre la cabeza. */
  x: number;
  y: number;
  /** Tamaño de la letra. */
  size: number;
  /** Opacidad (0 a 1). */
  alpha: number;
}

const frac = (v: number) => v - Math.floor(v);

/** Las zetas en el instante `t` (segundos); `phase` desfasa a cada Imp para que no vayan todos a la par. */
export function sleepZs(t: number, phase = 0): SleepZ[] {
  const out: SleepZ[] = [];
  for (let k = 0; k < SLEEP_Z_COUNT; k++) {
    const u = frac((t + phase) / SLEEP_Z_PERIOD + k / SLEEP_Z_COUNT);
    const alpha = u < 0.15 ? u / 0.15 : u > 0.7 ? Math.max(0, (1 - u) / 0.3) : 1;
    out.push({
      x: 0.18 * u + 0.06 * Math.sin(u * Math.PI * 3),
      y: 0.75 * u,
      size: 0.1 + 0.16 * u,
      alpha,
    });
  }
  return out;
}

/**
 * Píxeles RGBA (de arriba abajo) de una «Z» blanca con borde oscuro sobre fondo transparente, para la textura de las
 * zetas: barra de arriba, barra de abajo y la diagonal que las une.
 */
export function zGlyphPixels(size = 64): Uint8Array {
  const px = new Uint8Array(size * size * 4);
  const lo = size * 0.18;
  const hi = size * 0.82;
  const bar = size * 0.13;
  const stroke = size * 0.075;
  /** Distancia (en píxeles) del punto a la letra: 0 dentro. */
  const dist = (x: number, y: number): number => {
    const inX = x >= lo && x <= hi;
    const top = inX && y >= lo && y <= lo + bar ? 0 : Infinity;
    const bottom = inX && y >= hi - bar && y <= hi ? 0 : Infinity;
    // Diagonal de (hi, lo + bar) a (lo, hi - bar).
    const ax = hi;
    const ay = lo + bar;
    const bx = lo;
    const by = hi - bar;
    const dx = bx - ax;
    const dy = by - ay;
    const t = Math.max(0, Math.min(1, ((x - ax) * dx + (y - ay) * dy) / (dx * dx + dy * dy)));
    const diag = Math.max(0, Math.hypot(x - (ax + t * dx), y - (ay + t * dy)) - stroke);
    const box = (y0: number, y1: number) =>
      Math.hypot(Math.max(lo - x, 0, x - hi), Math.max(y0 - y, 0, y - y1));
    return Math.min(top, bottom, diag, box(lo, lo + bar), box(hi - bar, hi));
  };
  const outline = size * 0.06;
  for (let y = 0; y < size; y++)
    for (let x = 0; x < size; x++) {
      const d = dist(x + 0.5, y + 0.5);
      const i = (y * size + x) * 4;
      if (d <= 0.5) px.set([242, 240, 255, 255], i);
      else if (d <= outline) px.set([20, 16, 40, 230], i);
    }
  return px;
}
