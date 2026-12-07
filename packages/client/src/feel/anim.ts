/**
 * Animaciones de "game feel" de las criaturas, en funciones puras de tiempo: aplastar y estirar, destello al subir de
 * nivel, caída al morir, números flotantes y etapas de grieta al excavar. El dibujo las aplica; no cambian la partida.
 */
export type CreatureAnimKind = 'slap' | 'drop' | 'levelUp' | 'hit' | 'spawn';

export interface AnimSample {
  /** Multiplicadores de escala. Al aplastarse se ensancha (x, z) y baja (y), y al estirarse al revés. */
  sx: number;
  sy: number;
  /** 0 a 1: brillo extra (destello). */
  glow: number;
}

export const NEUTRAL_ANIM: AnimSample = { sx: 1, sy: 1, glow: 0 };

/** Fotogramas clave [segundos, sx, sy, glow]; entre ellos se interpola y al acabar vuelve a la forma normal. */
const KEYFRAMES: Readonly<
  Record<CreatureAnimKind, ReadonlyArray<readonly [number, number, number, number]>>
> = {
  // Bofetada: se aplasta de golpe y rebota estirándose.
  slap: [
    [0, 1, 1, 0],
    [0.08, 1.35, 0.6, 0],
    [0.22, 0.85, 1.25, 0],
    [0.38, 1, 1, 0],
  ],
  // Soltar: un impacto corto al caer.
  drop: [
    [0, 1.3, 0.7, 0],
    [0.18, 1, 1, 0],
  ],
  // Recibir un golpe: se encoge un instante y destella.
  hit: [
    [0, 1.12, 0.86, 0.9],
    [0.07, 1.04, 0.96, 0.5],
    [0.18, 1, 1, 0],
  ],
  // Llegar por el Portal: brota pequeña, se estira de más, rebota y se asienta, con un destello.
  spawn: [
    [0, 0.2, 0.2, 1],
    [0.16, 1.12, 1.28, 0.8],
    [0.3, 0.92, 0.88, 0.3],
    [0.46, 1, 1, 0],
  ],
  // Subir de nivel: crece un poco y destella.
  levelUp: [
    [0, 1, 1, 1],
    [0.15, 1.2, 1.2, 1],
    [0.6, 1, 1, 0],
  ],
};

export const ANIM_SECONDS: Readonly<Record<CreatureAnimKind, number>> = {
  slap: 0.38,
  drop: 0.18,
  levelUp: 0.6,
  hit: 0.18,
  spawn: 0.46,
};

/** Valores de una animación `age` segundos después de empezar. Pasado su final, la forma normal. */
export function sampleAnim(kind: CreatureAnimKind, age: number): AnimSample {
  const frames = KEYFRAMES[kind];
  const last = frames[frames.length - 1]!;
  if (age < 0 || age >= last[0]) return NEUTRAL_ANIM;
  for (let i = 1; i < frames.length; i++) {
    const a = frames[i - 1]!;
    const b = frames[i]!;
    if (age <= b[0]) {
      const t = (age - a[0]) / (b[0] - a[0]);
      return {
        sx: a[1] + (b[1] - a[1]) * t,
        sy: a[2] + (b[2] - a[2]) * t,
        glow: a[3] + (b[3] - a[3]) * t,
      };
    }
  }
  return NEUTRAL_ANIM;
}

/** Animaciones en curso de cada criatura. Si llega otra mientras hay una, la sustituye. */
export class AnimBoard {
  private readonly active = new Map<number, { kind: CreatureAnimKind; start: number }>();

  trigger(id: number, kind: CreatureAnimKind, nowSeconds: number): void {
    this.active.set(id, { kind, start: nowSeconds });
  }

  sample(id: number, nowSeconds: number): AnimSample {
    const a = this.active.get(id);
    if (!a) return NEUTRAL_ANIM;
    if (nowSeconds - a.start >= ANIM_SECONDS[a.kind]) {
      this.active.delete(id);
      return NEUTRAL_ANIM;
    }
    return sampleAnim(a.kind, nowSeconds - a.start);
  }

  forget(id: number): void {
    this.active.delete(id);
  }

  private readonly killed = new Set<number>();

  /** Anota que la criatura murió: cuando su modelo desaparezca, cae y se desvanece (si solo salió de la vista, no). */
  markKilled(id: number): void {
    this.killed.add(id);
  }

  /** ¿Murió? Se consulta una sola vez, al quitar su modelo. */
  takeKilled(id: number): boolean {
    return this.killed.delete(id);
  }
}

/** Segundos que tarda una criatura muerta en caer y desvanecerse. */
export const DEATH_SECONDS = 0.7;

export interface DeathPose {
  /** Escala vertical (se aplasta contra el suelo) y ensanchamiento. */
  sy: number;
  sx: number;
  /** Opacidad de 1 a 0. */
  alpha: number;
  /** Ya terminó: hay que quitar el modelo. */
  done: boolean;
}

export function deathPose(age: number): DeathPose {
  const t = Math.max(0, Math.min(1, age / DEATH_SECONDS));
  return { sy: 1 - 0.85 * t, sx: 1 + 0.25 * t, alpha: 1 - t, done: age >= DEATH_SECONDS };
}

export interface Floater {
  text: string;
  /** Posición en el mundo (tiles). */
  x: number;
  y: number;
  color: string;
  born: number;
}

export const FLOATER_SECONDS = 1.1;
/** Cuánto sube un número flotante en toda su vida, en píxeles. */
export const FLOATER_RISE_PX = 38;

/** Texto que sube y se desvanece (por ejemplo, "+velocidad" al abofetear). Máximo `limit` a la vez. */
export class FloaterList {
  items: Floater[] = [];
  constructor(private readonly limit = 24) {}

  add(f: Floater): void {
    this.items.push(f);
    if (this.items.length > this.limit) this.items.shift();
  }

  /** Quita los que ya terminaron. */
  prune(nowSeconds: number): void {
    this.items = this.items.filter((f) => nowSeconds - f.born < FLOATER_SECONDS);
  }
}

/** Subida en píxeles y opacidad de un flotante a su edad: sube rápido al principio y se desvanece al final. */
export function floaterPose(age: number): { rise: number; opacity: number } {
  const t = Math.max(0, Math.min(1, age / FLOATER_SECONDS));
  return {
    rise: FLOATER_RISE_PX * (1 - (1 - t) * (1 - t)),
    opacity: t < 0.6 ? 1 : 1 - (t - 0.6) / 0.4,
  };
}

/**
 * Etapa de la grieta de un muro que se excava: 0 entero, 1 primera grieta, 2 muy agrietado.
 * `work` y `total` son los segundos trabajados y los necesarios.
 */
export function crackStage(work: number, total: number): 0 | 1 | 2 {
  if (!(total > 0)) return 0;
  const f = work / total;
  return f >= 2 / 3 ? 2 : f >= 1 / 3 ? 1 : 0;
}

/** Postura que se suma al modelo cada fotograma: contoneo lateral, inclinación hacia delante y respiración. */
export interface Gait {
  /** Giro lateral (radianes, eje z del modelo). */
  roll: number;
  /** Inclinación hacia delante (radianes, eje x del modelo). */
  lean: number;
  /** Escala vertical por la respiración (1 = nada). */
  breath: number;
}

/**
 * Al andar se contonea de un pie al otro y va un poco inclinado hacia delante; quieto respira despacio. `phase` separa
 * a unas criaturas de otras para que no se muevan al unísono. Pura: solo depende del tiempo.
 */
export function gaitPose(t: number, phase: number, moving: boolean, stepsPerSecond = 1.6): Gait {
  if (moving) {
    const w = t * stepsPerSecond * Math.PI * 2 + phase;
    return { roll: 0.09 * Math.sin(w), lean: 0.1, breath: 1 };
  }
  return { roll: 0, lean: 0, breath: 1 + 0.025 * Math.sin(t * 2.2 + phase) };
}

/**
 * Inclinación extra al golpear (criatura combatiendo a tiro) o al trabajar (Imp excavando, minando...): un vaivén
 * rápido hacia delante, como quien da tajos o picotazos. 0 si no hace nada de eso.
 */
export function actionLean(t: number, phase: number, kind: 'fight' | 'work' | 'none'): number {
  if (kind === 'none') return 0;
  const speed = kind === 'fight' ? 5 : 7.5;
  const amp = kind === 'fight' ? 0.32 : 0.38;
  // Golpe seco hacia delante y vuelta más lenta: la potencia de un seno recortado.
  const s = Math.max(0, Math.sin(t * speed + phase));
  return amp * s * s * s;
}

/** Lo que está haciendo una criatura, para elegir su postura. */
export type Activity = 'idle' | 'walk' | 'fight' | 'eat' | 'sleep' | 'train' | 'cheer';

/** Postura completa de una actividad: se suma al modelo cada fotograma. */
export interface ActivityPose {
  /** Giro lateral (radianes, eje z). */
  roll: number;
  /** Inclinación hacia delante (radianes, eje x). */
  lean: number;
  /** Giro extra de la cabeza y el cuerpo (radianes, eje y): mirar alrededor. */
  yaw: number;
  /** Escalas: ancho (x, z) y alto (y). */
  sx: number;
  sy: number;
  /** Salto, en fracciones de la altura del modelo. */
  lift: number;
}

const smooth = (x: number) => {
  const k = Math.max(0, Math.min(1, x));
  return k * k * (3 - 2 * k);
};

/**
 * Postura de cada actividad, pura y solo en función del tiempo (`phase` separa a unas criaturas de otras):
 * - quieta: respira y de vez en cuando mira a un lado y a otro;
 * - andando: contoneo de un pie a otro, algo inclinada;
 * - peleando: tajo seco hacia delante que la aplasta en el golpe y la estira al recoger;
 * - comiendo: picotazos rápidos con la cabeza;
 * - durmiendo: encogida y ladeada, con respiración lenta y honda;
 * - entrenando: golpes al muñeco con saltitos;
 * - celebrando (Casino): saltos con contoneo.
 */
export function activityPose(t: number, phase: number, activity: Activity): ActivityPose {
  const pose: ActivityPose = { roll: 0, lean: 0, yaw: 0, sx: 1, sy: 1, lift: 0 };
  switch (activity) {
    case 'idle': {
      pose.sy = 1 + 0.025 * Math.sin(t * 2.2 + phase);
      // Mira alrededor solo a ratos: una ventana lenta que se abre y se cierra.
      const look = smooth((Math.sin(t * 0.31 + phase * 1.7) - 0.35) / 0.4);
      pose.yaw = look * 0.55 * Math.sin(t * 0.9 + phase);
      break;
    }
    case 'walk': {
      const g = gaitPose(t, phase, true);
      pose.roll = g.roll;
      pose.lean = g.lean;
      break;
    }
    case 'fight': {
      const s = Math.max(0, Math.sin(t * 5 + phase));
      const strike = s * s * s;
      pose.lean = 0.32 * strike;
      // En el golpe se aplasta; al recoger el brazo, se estira un poco.
      pose.sx = 1 + 0.08 * strike;
      pose.sy = 1 - 0.1 * strike + 0.04 * Math.max(0, -Math.sin(t * 5 + phase));
      break;
    }
    case 'eat': {
      const s = Math.max(0, Math.sin(t * 9 + phase));
      pose.lean = 0.12 + 0.3 * s * s;
      pose.sy = 1 - 0.04 * s;
      break;
    }
    case 'sleep': {
      const b = Math.sin(t * 1.1 + phase);
      pose.roll = 0.32;
      pose.lean = 0.18;
      pose.sx = 1.08 + 0.03 * b;
      pose.sy = 0.78 + 0.06 * b;
      break;
    }
    case 'train': {
      const w = t * 6 + phase;
      const s = Math.max(0, Math.sin(w));
      pose.lean = 0.28 * s * s;
      pose.roll = 0.08 * Math.sin(w * 0.5);
      pose.lift = 0.06 * Math.abs(Math.sin(w * 0.5));
      break;
    }
    case 'cheer': {
      const w = t * 4.2 + phase;
      pose.lift = 0.12 * Math.abs(Math.sin(w));
      pose.roll = 0.12 * Math.sin(w);
      pose.sy = 1 + 0.06 * Math.sin(w * 2);
      break;
    }
  }
  return pose;
}

/**
 * Ritmo del golpe de trabajo del Imp (radianes por segundo): el pico baja de lleno cuando `t·ritmo + fase` pasa por
 * π/2 (ver `limbPose`, caso `work`, y `feel/impWork.ts`).
 */
export const WORK_STROKE_SPEED = 7.5;

/** Giro (radianes en x, y, z, como `rotation` de Babylon) de cada articulación del esqueleto de `models.ts`. */
export type Turn = [number, number, number];

/** Giro nulo compartido por las posturas (nadie lo modifica: las mezclas crean listas nuevas). */
const ZERO_TURN: Turn = [0, 0, 0];

export interface LimbPose {
  head: Turn;
  armL: Turn;
  armR: Turn;
  legL: Turn;
  legR: Turn;
}

/**
 * Lo que hace el cuerpo para mover las extremidades: las actividades de las criaturas y, además, las del Imp
 * (`work` picando, `carry` con el oro en alto), en la mano del jugador (`held`, pataleando) y derrotada (`downed`).
 */
export type LimbActivity = Activity | 'work' | 'carry' | 'held' | 'downed';

/**
 * Postura de las extremidades, pura y solo en función del tiempo. Convenios: en x, negativo lleva el brazo o el pie
 * hacia delante (−π/2, el brazo en horizontal; −π, hacia arriba); en z, `s·z` positivo abre el lado `s` (derecho
 * +1, izquierdo −1). `stride` es la velocidad del paso (radianes por segundo, la misma que el bote al andar) y
 * `moving` hace andar los pies aunque los brazos estén ocupados (cargando oro, por ejemplo).
 * - quieta: brazos que respiran y la cabeza que mira a un lado y a otro a ratos;
 * - andando: pies que se alternan y brazos que se balancean al revés que su pie;
 * - peleando: tajo con el brazo derecho (alzado atrás y golpe seco delante), el izquierdo en guardia, pies abiertos;
 * - comiendo: las dos manos a la boca por turnos, cabeceando;
 * - durmiendo: brazos caídos, cabeza colgando de lado;
 * - entrenando: puñetazos alternos con saltitos;
 * - celebrando: brazos arriba ondeando;
 * - Imp picando: golpes con el pico; cargando: el oro sujeto con las dos manos sobre la cabeza;
 * - en la mano: patalea y agita los brazos; derrotada: despatarrada.
 */
export function limbPose(
  t: number,
  phase: number,
  activity: LimbActivity,
  moving = activity === 'walk',
  stride = 10,
  /** Fase del paso ya calculada (feel/footsteps.ts: avanza con lo andado); si no, `t·stride + phase`. */
  walk?: number,
  /** Fase del golpe de trabajo ya calculada (feel/impLevel.ts: va con su ritmo de trabajo); si no, `t·ritmo + fase`. */
  stroke?: number,
): LimbPose {
  // Cada giro se crea una sola vez (lo que no se mueve apunta al cero compartido): se llama por cada criatura en cada
  // fotograma y antes dejaba una docena de listas de basura.
  let head: Turn = ZERO_TURN;
  let armL: Turn | null = null;
  let armR: Turn | null = null;
  let legL: Turn = ZERO_TURN;
  let legR: Turn = ZERO_TURN;
  const w = walk ?? t * stride + phase;
  const breath = Math.sin(t * 2.2 + phase);
  const walking = moving && activity !== 'held' && activity !== 'downed' && activity !== 'sleep';
  if (walking) {
    legL = [-0.55 * Math.sin(w), 0, 0];
    legR = [0.55 * Math.sin(w), 0, 0];
    head = [0.05 + 0.04 * Math.sin(w * 2), 0, 0.05 * Math.sin(w)];
  }
  switch (activity) {
    case 'idle': {
      const look = smooth((Math.sin(t * 0.31 + phase * 1.7) - 0.35) / 0.4);
      head = [0.04 * breath, look * 0.7 * Math.sin(t * 0.9 + phase), 0];
      break;
    }
    case 'walk':
      armL = [0.6 * Math.sin(w), 0, -0.12];
      armR = [-0.6 * Math.sin(w), 0, 0.12];
      break;
    case 'fight': {
      const k = t * 5 + phase;
      const s = Math.max(0, Math.sin(k));
      const strike = s * s * s;
      // Recoge el brazo despacio (atrás y arriba) y lo descarga de golpe.
      armR = [-2.3 + 1.9 * strike, 0, 0.15];
      armL = [-1.0 - 0.15 * strike, 0, -0.3];
      legL = [-0.35, 0, -0.1];
      legR = [0.3, 0, 0.1];
      head = [0.12 + 0.12 * strike, 0, 0];
      break;
    }
    case 'eat': {
      const a = Math.max(0, Math.sin(t * 9 + phase));
      const b = Math.max(0, Math.sin(t * 9 + phase + Math.PI));
      armR = [-1.5 - 0.5 * a, 0, -0.35];
      armL = [-1.5 - 0.5 * b, 0, 0.35];
      head = [0.15 + 0.25 * Math.max(a, b), 0, 0];
      break;
    }
    case 'sleep': {
      armL = [0.15, 0, -0.3];
      armR = [0.15, 0, 0.3];
      head = [0.4 + 0.05 * Math.sin(t * 1.1 + phase), 0, 0.3];
      break;
    }
    case 'train': {
      const k = t * 6 + phase;
      const a = Math.max(0, Math.sin(k));
      const b = Math.max(0, -Math.sin(k));
      armR = [-0.6 - 1.0 * a * a, 0, 0.05];
      armL = [-0.6 - 1.0 * b * b, 0, -0.05];
      legL = [-0.25 * Math.abs(Math.sin(k * 0.5)), 0, 0];
      legR = [0.2 * Math.abs(Math.sin(k * 0.5)), 0, 0];
      break;
    }
    case 'cheer': {
      const k = t * 4.2 + phase;
      armL = [-2.7, 0, -0.35 - 0.3 * Math.sin(k * 2)];
      armR = [-2.7, 0, 0.35 + 0.3 * Math.sin(k * 2 + 1)];
      head = [-0.2, 0, 0.12 * Math.sin(k)];
      break;
    }
    case 'work': {
      const k = stroke ?? t * WORK_STROKE_SPEED + phase;
      const s = Math.max(0, Math.sin(k));
      armR = [-2.0 + 1.8 * s * s * s, 0, 0.1];
      armL = [-0.9, 0, -0.2];
      head = [0.2, 0, 0];
      break;
    }
    case 'carry':
      armL = [-2.75, 0, 0.25];
      armR = [-2.75, 0, -0.25];
      head = [-0.1, 0, 0];
      break;
    case 'held': {
      const k = t * 12 + phase;
      legL = [0.7 * Math.sin(k), 0, -0.2];
      legR = [-0.7 * Math.sin(k), 0, 0.2];
      armL = [-2.1 + 0.6 * Math.sin(k * 0.9 + 2), 0, -0.5];
      armR = [-2.1 + 0.6 * Math.sin(k * 0.9), 0, 0.5];
      head = [-0.15, 0, 0.2 * Math.sin(k * 0.5)];
      break;
    }
    case 'downed':
      armL = [0, 0, -1.3];
      armR = [0, 0, 1.3];
      legL = [0, 0, -0.45];
      legR = [0, 0, 0.45];
      head = [0, 0, 0.3];
      break;
  }
  // Brazos quietos: un poco abiertos y respirando.
  return {
    head,
    armL: armL ?? [0.05 * breath, 0, -(0.1 + 0.03 * breath)],
    armR: armR ?? [0.05 * breath, 0, 0.1 + 0.03 * breath],
    legL,
    legR,
  };
}
