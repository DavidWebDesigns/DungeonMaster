/**
 * Lo que cuelga de la mano y lo que cae de ella: un péndulo amortiguado que se balancea cuando la mano se mueve (más
 * lento y con más retraso cuanto más pesa lo que lleva), la caída al soltar con aplastamiento y rebote, y la vuelta
 * que da un Imp abofeteado. Puro y solo dibujo.
 */

/** Gravedad del dibujo (tiles por segundo²). */
export const DRAW_GRAVITY = 32;

/**
 * Péndulo de lo que cuelga de la mano, en dos ejes (x y z del mundo). `angleX` inclina hacia +x y `angleZ` hacia +z
 * (radianes). Se empuja con la aceleración de la mano: si la mano acelera hacia +x, lo que cuelga se queda atrás (−x).
 */
export class HangSpring {
  angleX = 0;
  angleZ = 0;
  private velX = 0;
  private velZ = 0;

  /**
   * Un paso de `dt` segundos. `ax`, `az`: aceleración de la mano (tiles/s²). `weight`: de 0 (ligero, un Imp) en
   * adelante; con más peso, el péndulo es más largo (oscila más lento) y se amortigua menos de golpe.
   */
  step(dt: number, ax: number, az: number, weight: number): void {
    if (!(dt > 0)) return;
    const length = 0.6 + 0.35 * Math.min(3, Math.max(0, weight));
    const w2 = DRAW_GRAVITY / length;
    const damping = 3.2 / (1 + 0.35 * Math.min(3, Math.max(0, weight)));
    // Varios pasos pequeños para que no se dispare con un fotograma largo.
    const steps = Math.min(8, Math.max(1, Math.ceil(dt / (1 / 120))));
    const h = dt / steps;
    for (let i = 0; i < steps; i++) {
      const accX =
        -w2 * Math.sin(this.angleX) - damping * this.velX - (ax / length) * Math.cos(this.angleX);
      const accZ =
        -w2 * Math.sin(this.angleZ) - damping * this.velZ - (az / length) * Math.cos(this.angleZ);
      this.velX += accX * h;
      this.velZ += accZ * h;
      this.angleX = clampAngle(this.angleX + this.velX * h);
      this.angleZ = clampAngle(this.angleZ + this.velZ * h);
    }
  }

  reset(): void {
    this.angleX = 0;
    this.angleZ = 0;
    this.velX = 0;
    this.velZ = 0;
  }
}

/** Nunca más de 70° (que no dé la vuelta por encima de la mano con un tirón brusco). */
const clampAngle = (a: number): number => Math.max(-1.2, Math.min(1.2, a));

/** Lo que hay que sumar al dibujo de algo que cae de la mano: altura extra y escalas. */
export interface Fall {
  /** Altura sobre su sitio en el suelo (tiles). */
  lift: number;
  sx: number;
  sy: number;
  /** Cuánto del camino horizontal desde donde se soltó lleva hecho (0 a 1). */
  travel: number;
  done: boolean;
}

const LANDED: Fall = { lift: 0, sx: 1, sy: 1, travel: 1, done: true };

/** Segundos que tarda en caer desde `height` (tiles) con la gravedad del dibujo. */
export function fallSeconds(height: number): number {
  return Math.sqrt((2 * Math.max(0, height)) / DRAW_GRAVITY);
}

/** Segundos del aplastamiento y el rebote al tocar el suelo. */
export const BOUNCE_SECONDS = 0.42;

/**
 * Cae desde `height` (tiles sobre su sitio), estirándose un poco al caer; al tocar el suelo se aplasta, rebota una vez
 * (un saltito de un 12 % de la caída, como mucho 0,25) y se asienta.
 */
export function dropFall(age: number, height: number): Fall {
  if (age < 0) return { lift: height, sx: 1, sy: 1, travel: 0, done: false };
  const tf = fallSeconds(height);
  if (age < tf) {
    const lift = height - 0.5 * DRAW_GRAVITY * age * age;
    const stretch = 1 + 0.12 * (age / Math.max(tf, 1e-6));
    return {
      lift: Math.max(0, lift),
      sx: 1 / Math.sqrt(stretch),
      sy: stretch,
      travel: age / tf,
      done: false,
    };
  }
  const b = age - tf;
  if (b >= BOUNCE_SECONDS) return LANDED;
  const u = b / BOUNCE_SECONDS;
  // Aplastado al llegar, que se recupera oscilando (se estira un poco al saltar y se vuelve a asentar).
  const squash = 0.34 * Math.exp(-u * 5) * Math.cos(u * Math.PI * 3);
  const hop =
    Math.min(0.25, 0.12 * height) *
    (u > 0.12 && u < 0.62 ? Math.sin(((u - 0.12) / 0.5) * Math.PI) : 0);
  const fade = 1 - u;
  return { lift: hop, sx: 1 + squash * fade, sy: 1 - squash * fade, travel: 1, done: false };
}

/** Segundos de la vuelta de un Imp abofeteado. */
export const SPIN_SECONDS = 0.6;

/** Giro extra (radianes) de un Imp abofeteado `age` segundos después: una vuelta entera, rápida al principio. */
export function slapSpin(age: number): number {
  if (age <= 0) return 0;
  if (age >= SPIN_SECONDS) return Math.PI * 2;
  const u = age / SPIN_SECONDS;
  return Math.PI * 2 * (1 - Math.pow(1 - u, 3));
}

/** Saltito del Imp mientras gira (tiles, en altos de Imp). */
export function slapHop(age: number): number {
  if (age <= 0 || age >= SPIN_SECONDS) return 0;
  return 0.35 * Math.sin((age / SPIN_SECONDS) * Math.PI);
}
