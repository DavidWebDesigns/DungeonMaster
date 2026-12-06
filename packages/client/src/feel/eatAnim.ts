/**
 * Escena de comer en el Criadero (solo dibujo): la criatura se agacha, atrapa al cerdito, se lo sube a la boca, le da
 * unos mordiscos (el bocado encoge con cada uno), traga, se palmea la barriga y suelta un eructo. Cada tipo come a su
 * manera (glotón, fiera sin manos, fino con una mano o normal con las dos). Dura lo mismo que en la simulación
 * (`economy.eatSeconds`): las fases se reparten en proporción. Puro: solo depende del tiempo.
 */
import type { Turn } from './anim';
import { mixPose, type AttackPose } from './attackAnim';
import type { Effect } from './effects';
import type { RGB } from '../render/palette';

export type EatStyle = 'glutton' | 'beast' | 'dainty' | 'normal';

const STYLE_OF_TYPE: Readonly<Record<string, EatStyle>> = {
  troll: 'glutton',
  bileDemon: 'glutton',
  executioner: 'glutton',
  salamander: 'beast',
  warlock: 'dainty',
  witch: 'dainty',
  torturer: 'dainty',
  fallenAngel: 'dainty',
  darkKnight: 'dainty',
  goblin: 'normal',
  bandit: 'normal',
  banditArcher: 'normal',
  assassin: 'normal',
};

/** Cómo come cada tipo (las que no estén, con las dos manos). */
export function eatStyleOf(type: string): EatStyle {
  return STYLE_OF_TYPE[type] ?? 'normal';
}

/** Tipos con estilo propio (para comprobar que toda criatura que come tiene el suyo). */
export const EAT_STYLED_TYPES: readonly string[] = Object.keys(STYLE_OF_TYPE);

/** Duración de referencia de las fases (s); se escala a la duración real de la comida. */
const BASE_SECONDS = 3;

/** Dónde va el bocado: aún no lo tiene, en la mano derecha o en la boca (la fiera, sin manos). */
export type FoodAt = 'none' | 'hand' | 'mouth';

export interface EatFrame {
  pose: AttackPose;
  /** Dónde está el bocado, su tamaño (1 entero, 0 comido) y cuánto aletea todavía (0 a 1). */
  food: { at: FoodAt; scale: number; flap: number };
}

const Z: Turn = [0, 0, 0];

function pose(p: Partial<Omit<AttackPose, 'limbs'>> & Partial<AttackPose['limbs']>): AttackPose {
  return {
    limbs: {
      head: p.head ?? Z,
      armL: p.armL ?? Z,
      armR: p.armR ?? Z,
      legL: p.legL ?? Z,
      legR: p.legR ?? Z,
    },
    lean: p.lean ?? 0,
    roll: p.roll ?? 0,
    yaw: p.yaw ?? 0,
    sx: p.sx ?? 1,
    sy: p.sy ?? 1,
    lift: p.lift ?? 0,
    lunge: p.lunge ?? 0,
  };
}

interface Plan {
  rest: AttackPose;
  /** Fotogramas fijos: agacharse, atraparlo y subirlo. */
  reach: AttackPose;
  grab: AttackPose;
  raise: AttackPose;
  /** Boca cerrada (mordisco) y abierta, alternando. */
  bite: AttackPose;
  open: AttackPose;
  swallow: AttackPose;
  pat: AttackPose;
  bites: number;
  food: FoodAt;
}

const STANCE = { legL: [-0.12, 0, -0.08] as Turn, legR: [0.1, 0, 0.08] as Turn };
const REST = pose({ ...STANCE, armR: [-0.25, 0, 0.15], armL: [-0.25, 0, -0.15] });

const PLANS: Readonly<Record<EatStyle, Plan>> = {
  // Con las dos manos: lo coge del suelo, se lo acerca a la boca y muerde cinco veces.
  normal: {
    rest: REST,
    reach: pose({
      legL: [-0.5, 0, -0.1],
      legR: [0.4, 0, 0.1],
      armR: [-1.35, 0, -0.1],
      armL: [-1.35, 0, 0.1],
      head: [0.45, 0, 0],
      lean: 0.45,
      sy: 0.93,
    }),
    grab: pose({
      legL: [-0.5, 0, -0.1],
      legR: [0.4, 0, 0.1],
      armR: [-1.15, 0, -0.25],
      armL: [-1.15, 0, 0.25],
      head: [0.4, 0, 0],
      lean: 0.4,
      sy: 0.9,
    }),
    raise: pose({
      ...STANCE,
      armR: [-2.05, 0, -0.35],
      armL: [-2.05, 0, 0.35],
      head: [-0.2, 0, 0],
      lean: -0.04,
      sy: 1.03,
    }),
    bite: pose({
      ...STANCE,
      armR: [-2.15, 0, -0.38],
      armL: [-2.15, 0, 0.38],
      head: [0.18, 0, 0],
      lean: 0.08,
      sx: 1.03,
      sy: 0.95,
    }),
    open: pose({
      ...STANCE,
      armR: [-1.95, 0, -0.33],
      armL: [-1.95, 0, 0.33],
      head: [-0.22, 0, 0],
      lean: -0.03,
      sy: 1.02,
    }),
    swallow: pose({
      ...STANCE,
      armR: [-0.4, 0, 0.1],
      armL: [-0.4, 0, -0.1],
      head: [-0.4, 0, 0],
      lean: -0.1,
      sy: 1.07,
    }),
    pat: pose({
      ...STANCE,
      armR: [-0.75, 0, -0.55],
      armL: [-0.75, 0, 0.55],
      head: [-0.1, 0, 0],
      lean: -0.06,
      sx: 1.05,
      lift: 0.04,
    }),
    bites: 5,
    food: 'hand',
  },
  // Glotón: lo levanta en alto, dos bocados enormes y la barriga se hincha.
  glutton: {
    rest: REST,
    reach: pose({
      legL: [-0.6, 0, -0.15],
      legR: [0.45, 0, 0.15],
      armR: [-1.4, 0, -0.05],
      armL: [-1.4, 0, 0.05],
      head: [0.5, 0, 0],
      lean: 0.55,
      sy: 0.9,
    }),
    grab: pose({
      legL: [-0.6, 0, -0.15],
      legR: [0.45, 0, 0.15],
      armR: [-1.2, 0, -0.3],
      armL: [-1.2, 0, 0.3],
      head: [0.45, 0, 0],
      lean: 0.5,
      sy: 0.88,
    }),
    raise: pose({
      ...STANCE,
      armR: [-2.6, 0, -0.3],
      armL: [-2.6, 0, 0.3],
      head: [-0.5, 0, 0],
      lean: -0.15,
      sy: 1.06,
    }),
    bite: pose({
      ...STANCE,
      armR: [-2.2, 0, -0.4],
      armL: [-2.2, 0, 0.4],
      head: [0.3, 0, 0],
      lean: 0.18,
      sx: 1.08,
      sy: 0.9,
    }),
    open: pose({
      ...STANCE,
      armR: [-2.5, 0, -0.32],
      armL: [-2.5, 0, 0.32],
      head: [-0.45, 0, 0],
      lean: -0.12,
      sy: 1.05,
    }),
    swallow: pose({
      ...STANCE,
      armR: [-0.35, 0, 0.2],
      armL: [-0.35, 0, -0.2],
      head: [-0.5, 0, 0],
      lean: -0.18,
      sx: 1.12,
      sy: 1.04,
    }),
    pat: pose({
      ...STANCE,
      armR: [-0.55, 0, -0.6],
      armL: [-0.55, 0, 0.6],
      head: [-0.2, 0, 0],
      lean: -0.1,
      sx: 1.12,
      lift: 0.05,
    }),
    bites: 2,
    food: 'hand',
  },
  // Fino: con una mano, la otra en la cadera, y mordiscos pequeños.
  dainty: {
    rest: REST,
    reach: pose({
      legL: [-0.35, 0, -0.08],
      legR: [0.28, 0, 0.08],
      armR: [-1.3, 0, -0.1],
      armL: [-0.3, 0, -0.45],
      head: [0.35, 0, 0],
      lean: 0.35,
      sy: 0.95,
    }),
    grab: pose({
      legL: [-0.35, 0, -0.08],
      legR: [0.28, 0, 0.08],
      armR: [-1.15, 0, -0.2],
      armL: [-0.3, 0, -0.45],
      head: [0.3, 0, 0],
      lean: 0.3,
      sy: 0.94,
    }),
    raise: pose({
      ...STANCE,
      armR: [-2.0, 0, -0.45],
      armL: [-0.3, 0, -0.45],
      head: [-0.12, 0.1, 0],
      lean: -0.02,
    }),
    bite: pose({
      ...STANCE,
      armR: [-2.08, 0, -0.48],
      armL: [-0.3, 0, -0.45],
      head: [0.1, 0.1, 0],
      lean: 0.04,
      sy: 0.98,
    }),
    open: pose({
      ...STANCE,
      armR: [-1.95, 0, -0.44],
      armL: [-0.3, 0, -0.45],
      head: [-0.12, 0.1, 0],
      sy: 1.01,
    }),
    swallow: pose({
      ...STANCE,
      armR: [-0.5, 0, 0.1],
      armL: [-0.3, 0, -0.45],
      head: [-0.3, 0, 0],
      lean: -0.05,
      sy: 1.04,
    }),
    pat: pose({
      ...STANCE,
      armR: [-0.9, 0, -0.35],
      armL: [-0.3, 0, -0.45],
      head: [-0.05, 0, 0],
      lift: 0.02,
    }),
    bites: 5,
    food: 'hand',
  },
  // Fiera sin manos (Salamandra): se lanza al suelo, lo atrapa con la boca y lo sacude.
  beast: {
    rest: REST,
    reach: pose({
      legL: [-0.6, 0, -0.1],
      legR: [0.5, 0, 0.1],
      head: [0.65, 0, 0],
      lean: 0.6,
      sy: 0.9,
      lunge: 0.12,
    }),
    grab: pose({
      legL: [-0.55, 0, -0.1],
      legR: [0.45, 0, 0.1],
      head: [0.55, 0, 0],
      lean: 0.5,
      sy: 0.92,
      lunge: 0.1,
    }),
    raise: pose({ ...STANCE, head: [-0.45, 0, 0], lean: -0.12, sy: 1.05 }),
    bite: pose({ ...STANCE, head: [0.15, 0.35, 0.2], yaw: 0.25, lean: 0.1, sy: 0.96 }),
    open: pose({ ...STANCE, head: [-0.25, -0.35, -0.2], yaw: -0.25, lean: 0.02, sy: 1.02 }),
    swallow: pose({ ...STANCE, head: [-0.55, 0, 0], lean: -0.15, sy: 1.08 }),
    pat: pose({ ...STANCE, head: [-0.15, 0, 0], lean: -0.05, sx: 1.04, lift: 0.03 }),
    bites: 4,
    food: 'mouth',
  },
};

/** Tiempos de referencia (de 3 s) de cada fase. */
const T = { reach: 0.28, grab: 0.42, raise: 0.72, chewEnd: 2.35, swallow: 2.55, pat: 2.8, end: 3 };

const smooth = (t: number) => {
  const k = Math.max(0, Math.min(1, t));
  return k * k * (3 - 2 * k);
};

/** Instantes (segundos de referencia) de cada mordisco: repartidos entre subirlo y tragar. */
function biteTimes(plan: Plan): number[] {
  const span = (T.chewEnd - T.raise) / plan.bites;
  return Array.from({ length: plan.bites }, (_, k) => T.raise + span * (k + 0.5));
}

/** Postura y bocado `age` segundos después de empezar a comer una comida de `seconds` segundos. */
export function eatFrame(style: EatStyle, age: number, seconds = BASE_SECONDS): EatFrame {
  const plan = PLANS[style];
  const t = (Math.max(0, age) * BASE_SECONDS) / Math.max(0.001, seconds);
  const none = { at: 'none' as FoodAt, scale: 1, flap: 1 };
  if (t <= 0) return { pose: plan.rest, food: none };
  if (t >= T.end) return { pose: plan.rest, food: { at: 'none', scale: 0, flap: 0 } };
  const seg = (a: AttackPose, b: AttackPose, t0: number, t1: number) =>
    mixPose(a, b, smooth((t - t0) / (t1 - t0)));
  const times = biteTimes(plan);
  const bitesDone = times.filter((b) => t >= b).length;
  const held = { at: plan.food, scale: Math.max(0, 1 - bitesDone / plan.bites), flap: 0 };
  if (t < T.reach) return { pose: seg(plan.rest, plan.reach, 0, T.reach), food: none };
  if (t < T.grab)
    return { pose: seg(plan.reach, plan.grab, T.reach, T.grab), food: { ...held, flap: 1 } };
  if (t < T.raise)
    return { pose: seg(plan.grab, plan.raise, T.grab, T.raise), food: { ...held, flap: 1 } };
  if (t < T.chewEnd) {
    // Cada mordisco: de boca abierta a cerrada justo en su instante, y vuelta a abrir.
    const span = (T.chewEnd - T.raise) / plan.bites;
    const u = (t - T.raise) / span;
    const k = Math.floor(u);
    const f = u - k; // 0..1 dentro del mordisco; cierra en 0,5
    const close = f < 0.5 ? smooth(f / 0.5) : 1 - smooth((f - 0.5) / 0.5);
    const base = k === 0 && f < 0.5 ? mixPose(plan.raise, plan.open, smooth(f / 0.5)) : plan.open;
    const flap = Math.max(0, 1 - (t - T.raise) / (span * 1.5));
    return { pose: mixPose(base, plan.bite, close), food: { ...held, flap } };
  }
  const gone = { at: 'none' as FoodAt, scale: 0, flap: 0 };
  if (t < T.swallow)
    return { pose: seg(plan.open, plan.swallow, T.chewEnd, T.swallow), food: gone };
  if (t < T.pat) return { pose: seg(plan.swallow, plan.pat, T.swallow, T.pat), food: gone };
  return { pose: seg(plan.pat, plan.rest, T.pat, T.end), food: gone };
}

/** Momentos de la comida que piden un efecto, entre `from` y `to` segundos (sin incluir `from`). */
export function eatBeats(
  style: EatStyle,
  from: number,
  to: number,
  seconds = BASE_SECONDS,
): Array<'grab' | 'bite' | 'swallow' | 'burp'> {
  const k = BASE_SECONDS / Math.max(0.001, seconds);
  const a = from * k;
  const b = to * k;
  const out: Array<'grab' | 'bite' | 'swallow' | 'burp'> = [];
  const hit = (at: number) => at > a && at <= b;
  if (hit(T.grab)) out.push('grab');
  for (const bt of biteTimes(PLANS[style])) if (hit(bt)) out.push('bite');
  if (hit(T.swallow)) out.push('swallow');
  if (hit((T.pat + T.end) / 2)) out.push('burp');
  return out;
}

/** Comidas en curso: empiezan al ver a la criatura comiendo y se olvidan cuando deja de comer. */
export class EatClock {
  private readonly started = new Map<number, number>();

  /** Apunta si la criatura come ahora; devuelve cuántos segundos lleva comiendo (o null si no come). */
  track(id: number, eating: boolean, now: number): number | null {
    if (!eating) {
      this.started.delete(id);
      return null;
    }
    let at = this.started.get(id);
    if (at === undefined) this.started.set(id, (at = now));
    return now - at;
  }

  forget(id: number): void {
    this.started.delete(id);
  }
}

/** Segundo en que la criatura atrapa el bocado (antes, el cerdito vuela del corral hacia su mano). */
export function eatGrabAt(seconds = BASE_SECONDS): number {
  return (T.grab * seconds) / BASE_SECONDS;
}

/** Segundo en que el bocado llega a la boca. */
export function eatRaiseAt(seconds = BASE_SECONDS): number {
  return (T.raise * seconds) / BASE_SECONDS;
}

/** Qué comida es: el cerdito alado que cura o la comida del Criadero (el mismo cerdito, sin alas). */
export type Meal = 'piglet' | 'food';

/** Un momento de la comida a la vista, donde está el bocado (en el mundo). */
export interface EatCue {
  beat: 'grab' | 'bite' | 'swallow' | 'burp';
  meal: Meal;
  x: number;
  y: number;
  z: number;
}

const FEATHER: RGB = [0.97, 0.97, 0.95];
const CRUMB: RGB = [0.9, 0.55, 0.6];
const HEAL: RGB = [0.45, 0.95, 0.55];
const FULL: RGB = [0.95, 0.85, 0.5];

/** Partículas y sonidos de cada momento: plumas al atraparlo, migas al morder, destello al tragar y el eructo. */
export function eatCueEffects(cue: EatCue): Effect[] {
  const { x, y, z } = cue;
  const burst = (color: RGB, count: number, speed: number, up: number, size: number): Effect => ({
    type: 'burst',
    x,
    y,
    z,
    color,
    count,
    speed,
    up,
    size,
  });
  switch (cue.beat) {
    case 'grab':
      return cue.meal === 'piglet'
        ? [burst(FEATHER, 8, 1.2, 1.4, 0.05), { type: 'sound', sound: 'squeal', volume: 0.6 }]
        : [{ type: 'sound', sound: 'pickup', volume: 0.4 }];
    case 'bite':
      return [
        burst(CRUMB, 4, 0.8, 1.1, 0.035),
        ...(cue.meal === 'piglet' ? [burst(FEATHER, 2, 0.7, 1.2, 0.04)] : []),
        { type: 'sound', sound: 'chomp', volume: 0.5 },
      ];
    case 'swallow':
      return [
        burst(cue.meal === 'piglet' ? HEAL : FULL, 8, 1.2, 2, 0.07),
        { type: 'sound', sound: 'gulp', volume: 0.55 },
      ];
    case 'burp':
      return [{ type: 'sound', sound: 'burp', volume: 0.5 }];
  }
}
