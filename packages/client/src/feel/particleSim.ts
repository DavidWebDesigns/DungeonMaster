/**
 * Simulación de partículas (chispas, polvo, monedas). Solo efecto visual: nunca influye en el juego,
 * así que tiene su propio generador y no toca el de la partida.
 */
import { nextFloat } from '@dm/shared';
import type { RGB } from '../render/palette';

export interface Particle {
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  life: number;
  maxLife: number;
  size: number;
  color: RGB;
  /** Cuánto le afecta la gravedad (1 por defecto; las motas de polvo flotan con 0). */
  gravity?: number;
}

/** Motas de polvo que flotan en el aire de la mazmorra (ambiente). */
export const MOTES = {
  perSecond: 10,
  minLife: 3,
  maxLife: 5.5,
  size: 0.035,
  color: [1, 0.9, 0.72] as RGB,
} as const;

export interface BurstSpec {
  x: number;
  y: number;
  z: number;
  color: RGB;
  count: number;
  /** Velocidad horizontal máxima, en tiles por segundo. */
  speed: number;
  /** Velocidad vertical inicial máxima. */
  up: number;
  size: number;
}

export const PARTICLES = {
  gravity: 9,
  life: 0.7,
  /** Tope de partículas vivas: si se llena, las nuevas se descartan. */
  max: 600,
} as const;

export class ParticleSim {
  readonly particles: Particle[] = [];
  private readonly rng: { rng: number };

  constructor(seed = 12345) {
    this.rng = { rng: seed | 0 };
  }

  burst(s: BurstSpec): void {
    for (let i = 0; i < s.count && this.particles.length < PARTICLES.max; i++) {
      const a = nextFloat(this.rng) * Math.PI * 2;
      const r = nextFloat(this.rng) * s.speed;
      const life = PARTICLES.life * (0.6 + 0.8 * nextFloat(this.rng));
      this.particles.push({
        x: s.x,
        y: s.y,
        z: s.z,
        vx: Math.cos(a) * r,
        vy: s.up * (0.5 + 0.5 * nextFloat(this.rng)),
        vz: Math.sin(a) * r,
        life,
        maxLife: life,
        size: s.size * (0.7 + 0.6 * nextFloat(this.rng)),
        color: s.color,
      });
    }
  }

  /** Una mota de polvo en (x, y, z): deriva despacio, sube un poco y no cae. */
  mote(x: number, y: number, z: number): void {
    if (this.particles.length >= PARTICLES.max) return;
    const life = MOTES.minLife + nextFloat(this.rng) * (MOTES.maxLife - MOTES.minLife);
    this.particles.push({
      x,
      y,
      z,
      vx: (nextFloat(this.rng) - 0.5) * 0.3,
      vy: 0.04 + nextFloat(this.rng) * 0.1,
      vz: (nextFloat(this.rng) - 0.5) * 0.3,
      life,
      maxLife: life,
      size: MOTES.size * (0.6 + 0.8 * nextFloat(this.rng)),
      color: MOTES.color,
      gravity: 0,
    });
  }

  /** Motas que tocan por `dt` segundos alrededor de (cx, cz), en un círculo de `radius` y entre 0,3 y 2,2 de altura. */
  ambient(cx: number, cz: number, radius: number, dt: number): void {
    this.moteDebt += MOTES.perSecond * dt;
    while (this.moteDebt >= 1) {
      this.moteDebt -= 1;
      const a = nextFloat(this.rng) * Math.PI * 2;
      const r = Math.sqrt(nextFloat(this.rng)) * radius;
      this.mote(cx + Math.cos(a) * r, 0.3 + nextFloat(this.rng) * 1.9, cz + Math.sin(a) * r);
    }
  }

  private moteDebt = 0;

  /** Avanza `dt` segundos: gravedad, rebote en el suelo y desaparición al acabar su vida. */
  step(dt: number): void {
    let w = 0;
    for (const p of this.particles) {
      p.life -= dt;
      if (p.life <= 0) continue;
      p.vy -= PARTICLES.gravity * (p.gravity ?? 1) * dt;
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.z += p.vz * dt;
      if (p.y < 0.05) {
        p.y = 0.05;
        p.vy = Math.abs(p.vy) * 0.35;
        p.vx *= 0.6;
        p.vz *= 0.6;
      }
      this.particles[w++] = p;
    }
    this.particles.length = w;
  }
}
