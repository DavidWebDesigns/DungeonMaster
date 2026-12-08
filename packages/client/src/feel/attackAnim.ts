/**
 * Animación de los ataques (solo dibujo): cada criatura golpea a su manera (tajo, mazazo, puñalada, zarpazo, latigazo,
 * conjuro, flechazo o embestida) y el golpe sale en el momento en que de verdad ataca (cuando sube su
 * `attackReadyTick`), con anticipación, golpe seco y vuelta a la guardia. Entre golpe y golpe espera en guardia.
 * También da el empujón de la cámara en primera persona al poseer. Puro: solo depende del tiempo.
 */
import type { LimbPose, Turn } from './anim';

export type AttackStyle = 'slash' | 'smash' | 'stab' | 'claw' | 'whip' | 'cast' | 'shoot' | 'lunge';

/** Cómo golpea cada tipo de criatura (por su arma y su cuerpo). Las que no estén, con un tajo. */
const STYLE_OF_TYPE: Readonly<Record<string, AttackStyle>> = {
  goblin: 'slash',
  darkKnight: 'slash',
  skeleton: 'slash',
  bandit: 'slash',
  fallenAngel: 'slash',
  troll: 'smash',
  bileDemon: 'smash',
  executioner: 'smash',
  assassin: 'stab',
  vampire: 'claw',
  ghost: 'claw',
  imp: 'claw',
  torturer: 'whip',
  warlock: 'cast',
  witch: 'cast',
  banditArcher: 'shoot',
  salamander: 'lunge',
};

export function attackStyleOf(type: string): AttackStyle {
  return STYLE_OF_TYPE[type] ?? 'slash';
}

/** Postura del cuerpo entero durante un ataque: extremidades y cuerpo (lo mismo que `ActivityPose`, más el avance). */
export interface AttackPose {
  limbs: LimbPose;
  /** Inclinación hacia delante (x), giro lateral (z) y torsión del cuerpo (y), en radianes. */
  lean: number;
  roll: number;
  yaw: number;
  /** Escalas: ancho (x, z) y alto (y). */
  sx: number;
  sy: number;
  /** Salto y avance hacia delante, en fracciones de la altura del modelo. */
  lift: number;
  lunge: number;
}

type Partial3 = Partial<Omit<AttackPose, 'limbs'>> & Partial<LimbPose>;

const Z: Turn = [0, 0, 0];

function pose(p: Partial3): AttackPose {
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

/** Un fotograma clave: a los `at` segundos, esta postura; `ease` es cómo se llega a ella desde la anterior. */
interface Key {
  at: number;
  pose: AttackPose;
  ease: 'out' | 'in' | 'inOut';
}

interface Style {
  /** Guardia entre golpes. */
  ready: AttackPose;
  /** Fotogramas del golpe (el primero, a los 0 s, es la guardia); el último vuelve a ella. */
  keys: Key[];
  /** Segundos hasta el impacto (el fotograma del golpe). */
  impact: number;
}

/** Igual para los dos lados: la postura de la otra mano (zarpazos alternos). */
function mirrored(p: AttackPose): AttackPose {
  const m = (t: Turn): Turn => [t[0], -t[1], -t[2]];
  return {
    ...p,
    roll: -p.roll,
    yaw: -p.yaw,
    limbs: {
      head: m(p.limbs.head),
      armL: m(p.limbs.armR),
      armR: m(p.limbs.armL),
      legL: m(p.limbs.legR),
      legR: m(p.limbs.legL),
    },
  };
}

function style(
  ready: AttackPose,
  steps: Array<[number, AttackPose, Key['ease']]>,
  impact: number,
): Style {
  return {
    ready,
    keys: [
      { at: 0, pose: ready, ease: 'inOut' },
      ...steps.map(([at, p, ease]) => ({ at, pose: p, ease })),
    ],
    impact,
  };
}

// Convenios (los de `limbPose`): en x, negativo lleva el brazo hacia delante (−π/2 horizontal, −π arriba); en z,
// positivo abre el brazo derecho (y negativo, el izquierdo).
const STANCE = { legL: [-0.32, 0, -0.1] as Turn, legR: [0.26, 0, 0.1] as Turn };

const STYLES: Readonly<Record<AttackStyle, Style>> = (() => {
  // Tajo con el arma en la derecha: la alza por fuera y atrás y la baja cruzando por delante.
  const slashReady = pose({
    ...STANCE,
    armR: [-0.95, 0, 0.3],
    armL: [-0.7, 0, -0.35],
    head: [0.06, 0, 0],
    lean: 0.08,
  });
  const slash = style(
    slashReady,
    [
      [
        0.15,
        pose({
          ...STANCE,
          armR: [-2.7, 0, 0.75],
          armL: [-0.35, 0, -0.45],
          head: [-0.1, 0.15, 0],
          yaw: 0.4,
          lean: -0.08,
          sy: 1.04,
        }),
        'out',
      ],
      [
        0.23,
        pose({
          legL: [-0.5, 0, -0.12],
          legR: [0.38, 0, 0.12],
          armR: [-0.35, 0, -0.55],
          armL: [-0.95, 0, -0.15],
          head: [0.22, -0.1, 0],
          yaw: -0.35,
          lean: 0.34,
          sx: 1.06,
          sy: 0.92,
          lunge: 0.12,
        }),
        'in',
      ],
      [
        0.32,
        pose({
          legL: [-0.5, 0, -0.12],
          legR: [0.38, 0, 0.12],
          armR: [-0.3, 0, -0.6],
          armL: [-0.9, 0, -0.18],
          head: [0.2, -0.1, 0],
          yaw: -0.38,
          lean: 0.3,
          sx: 1.03,
          sy: 0.95,
          lunge: 0.11,
        }),
        'out',
      ],
      [0.62, slashReady, 'inOut'],
    ],
    0.23,
  );
  // Mazazo a dos manos: las alza por encima de la cabeza, se estira y lo descarga agachándose.
  const smashReady = pose({
    legL: [-0.25, 0, -0.18],
    legR: [0.2, 0, 0.18],
    armR: [-0.85, 0, 0.25],
    armL: [-0.85, 0, -0.25],
    head: [0.1, 0, 0],
    lean: 0.12,
    sy: 0.97,
  });
  const smash = style(
    smashReady,
    [
      [
        0.24,
        pose({
          legL: [-0.2, 0, -0.18],
          legR: [0.15, 0, 0.18],
          armR: [-3.0, 0, 0.12],
          armL: [-3.0, 0, -0.12],
          head: [-0.25, 0, 0],
          lean: -0.16,
          sy: 1.08,
          lift: 0.04,
        }),
        'out',
      ],
      [
        0.33,
        pose({
          legL: [-0.45, 0, -0.22],
          legR: [0.35, 0, 0.22],
          armR: [-0.55, 0, 0.18],
          armL: [-0.55, 0, -0.18],
          head: [0.32, 0, 0],
          lean: 0.48,
          sx: 1.12,
          sy: 0.84,
          lunge: 0.1,
        }),
        'in',
      ],
      [
        0.46,
        pose({
          legL: [-0.45, 0, -0.22],
          legR: [0.35, 0, 0.22],
          armR: [-0.5, 0, 0.2],
          armL: [-0.5, 0, -0.2],
          head: [0.3, 0, 0],
          lean: 0.44,
          sx: 1.08,
          sy: 0.88,
          lunge: 0.1,
        }),
        'out',
      ],
      [0.8, smashReady, 'inOut'],
    ],
    0.33,
  );
  // Puñalada: recoge el brazo y lo clava de frente con un paso largo.
  const stabReady = pose({
    ...STANCE,
    armR: [-0.6, 0, 0.15],
    armL: [-0.9, 0, -0.4],
    head: [0.1, 0, 0],
    lean: 0.15,
    sy: 0.97,
  });
  const stab = style(
    stabReady,
    [
      [
        0.1,
        pose({ ...STANCE, armR: [0.45, 0, 0.3], armL: [-1.1, 0, -0.35], yaw: 0.3, lean: 0.02 }),
        'out',
      ],
      [
        0.16,
        pose({
          legL: [-0.62, 0, -0.1],
          legR: [0.45, 0, 0.1],
          armR: [-1.65, 0, -0.08],
          armL: [-0.3, 0, -0.5],
          head: [0.15, 0, 0],
          yaw: -0.25,
          lean: 0.3,
          lunge: 0.22,
        }),
        'in',
      ],
      [
        0.24,
        pose({
          legL: [-0.62, 0, -0.1],
          legR: [0.45, 0, 0.1],
          armR: [-1.6, 0, -0.06],
          armL: [-0.3, 0, -0.5],
          head: [0.15, 0, 0],
          yaw: -0.22,
          lean: 0.28,
          lunge: 0.2,
        }),
        'out',
      ],
      [0.48, stabReady, 'inOut'],
    ],
    0.16,
  );
  // Zarpazo con la derecha (la izquierda, en espejo): la mano abierta por encima y afuera, y el arañazo cruzado.
  const clawReady = pose({
    ...STANCE,
    armR: [-1.2, 0, 0.45],
    armL: [-1.2, 0, -0.45],
    head: [0.15, 0, 0],
    lean: 0.2,
    sy: 0.96,
  });
  const claw = style(
    clawReady,
    [
      [
        0.13,
        pose({
          ...STANCE,
          armR: [-2.5, 0, 1.0],
          armL: [-1.0, 0, -0.3],
          head: [0, 0.12, 0],
          yaw: 0.3,
          lean: 0.05,
        }),
        'out',
      ],
      [
        0.2,
        pose({
          legL: [-0.5, 0, -0.1],
          legR: [0.35, 0, 0.1],
          armR: [-0.7, 0, -0.55],
          armL: [-1.3, 0, -0.4],
          head: [0.25, -0.1, 0],
          yaw: -0.3,
          lean: 0.34,
          sx: 1.05,
          sy: 0.93,
          lunge: 0.13,
        }),
        'in',
      ],
      [
        0.27,
        pose({
          legL: [-0.5, 0, -0.1],
          legR: [0.35, 0, 0.1],
          armR: [-0.6, 0, -0.6],
          armL: [-1.3, 0, -0.4],
          head: [0.22, -0.1, 0],
          yaw: -0.32,
          lean: 0.3,
          sy: 0.95,
          lunge: 0.12,
        }),
        'out',
      ],
      [0.52, clawReady, 'inOut'],
    ],
    0.2,
  );
  // Latigazo: el brazo atrás por encima de la cabeza, el chasquido delante y el brazo que sigue hasta abajo.
  const whipReady = pose({
    ...STANCE,
    armR: [-0.7, 0, 0.35],
    armL: [-0.5, 0, -0.3],
    head: [0.05, 0, 0],
    lean: 0.05,
  });
  const whip = style(
    whipReady,
    [
      [
        0.18,
        pose({
          ...STANCE,
          armR: [-3.1, 0, 0.35],
          armL: [-0.9, 0, -0.5],
          head: [-0.15, 0.2, 0],
          yaw: 0.35,
          lean: -0.14,
          sy: 1.04,
        }),
        'out',
      ],
      [
        0.24,
        pose({
          legL: [-0.45, 0, -0.1],
          legR: [0.35, 0, 0.1],
          armR: [-1.45, 0, 0.05],
          armL: [-0.5, 0, -0.4],
          head: [0.15, -0.05, 0],
          yaw: -0.15,
          lean: 0.24,
          lunge: 0.08,
        }),
        'in',
      ],
      [
        0.34,
        pose({
          legL: [-0.45, 0, -0.1],
          legR: [0.35, 0, 0.1],
          armR: [-0.25, 0, -0.45],
          armL: [-0.4, 0, -0.4],
          head: [0.18, -0.1, 0],
          yaw: -0.35,
          lean: 0.28,
          sy: 0.96,
          lunge: 0.08,
        }),
        'out',
      ],
      [0.66, whipReady, 'inOut'],
    ],
    0.24,
  );
  // Conjuro: alza el bastón y la otra mano, se estira y los empuja hacia el enemigo.
  const castReady = pose({
    ...STANCE,
    armR: [-0.9, 0, 0.1],
    armL: [-1.0, 0, -0.3],
    head: [0.05, 0, 0],
    lean: 0.05,
  });
  const cast = style(
    castReady,
    [
      [
        0.22,
        pose({
          ...STANCE,
          armR: [-2.5, 0, 0.25],
          armL: [-2.3, 0, -0.55],
          head: [-0.2, 0, 0],
          lean: -0.12,
          sy: 1.05,
          lift: 0.03,
        }),
        'out',
      ],
      [
        0.29,
        pose({
          legL: [-0.45, 0, -0.1],
          legR: [0.32, 0, 0.1],
          armR: [-1.45, 0, 0.0],
          armL: [-1.55, 0, -0.05],
          head: [0.12, 0, 0],
          lean: 0.22,
          sx: 1.04,
          sy: 0.95,
          lunge: 0.09,
        }),
        'in',
      ],
      [
        0.42,
        pose({
          legL: [-0.45, 0, -0.1],
          legR: [0.32, 0, 0.1],
          armR: [-1.4, 0, 0.02],
          armL: [-1.5, 0, -0.08],
          head: [0.1, 0, 0],
          lean: 0.2,
          sy: 0.97,
          lunge: 0.08,
        }),
        'out',
      ],
      [0.74, castReady, 'inOut'],
    ],
    0.29,
  );
  // Flechazo: el arco delante con la izquierda, tensa la cuerda con la derecha hacia la cara y la suelta.
  const shootReady = pose({
    ...STANCE,
    armL: [-1.45, 0, -0.1],
    armR: [-1.35, 0, -0.15],
    head: [0.05, 0, 0],
    lean: 0.05,
  });
  const shoot = style(
    shootReady,
    [
      [
        0.26,
        pose({
          ...STANCE,
          armL: [-1.55, 0, -0.05],
          armR: [-1.55, 0, 1.05],
          head: [0.02, 0.1, 0],
          yaw: 0.25,
          lean: 0.0,
        }),
        'out',
      ],
      [
        0.3,
        pose({
          ...STANCE,
          armL: [-1.5, 0, -0.08],
          armR: [-1.4, 0, 1.45],
          head: [0.0, 0.1, 0],
          yaw: 0.2,
          lean: -0.07,
          sy: 1.02,
        }),
        'in',
      ],
      [
        0.42,
        pose({
          ...STANCE,
          armL: [-1.45, 0, -0.1],
          armR: [-1.2, 0, 1.2],
          head: [0.02, 0.05, 0],
          yaw: 0.12,
          lean: -0.03,
        }),
        'out',
      ],
      [0.72, shootReady, 'inOut'],
    ],
    0.3,
  );
  // Embestida (y escupitajo): se encoge hacia atrás y se lanza con la cabeza por delante.
  const lungeReady = pose({
    ...STANCE,
    armR: [-0.7, 0, 0.3],
    armL: [-0.7, 0, -0.3],
    head: [0.12, 0, 0],
    lean: 0.15,
    sy: 0.96,
  });
  const lunge = style(
    lungeReady,
    [
      [
        0.14,
        pose({
          legL: [-0.1, 0, -0.12],
          legR: [0.45, 0, 0.12],
          armR: [-0.3, 0, 0.4],
          armL: [-0.3, 0, -0.4],
          head: [-0.2, 0, 0],
          lean: -0.22,
          sx: 0.96,
          sy: 1.06,
          lunge: -0.05,
        }),
        'out',
      ],
      [
        0.21,
        pose({
          legL: [-0.6, 0, -0.12],
          legR: [0.55, 0, 0.12],
          armR: [-1.3, 0, 0.35],
          armL: [-1.3, 0, -0.35],
          head: [0.38, 0, 0],
          lean: 0.4,
          sx: 1.1,
          sy: 0.9,
          lunge: 0.26,
        }),
        'in',
      ],
      [
        0.3,
        pose({
          legL: [-0.55, 0, -0.12],
          legR: [0.5, 0, 0.12],
          armR: [-1.2, 0, 0.35],
          armL: [-1.2, 0, -0.35],
          head: [0.32, 0, 0],
          lean: 0.34,
          sx: 1.06,
          sy: 0.93,
          lunge: 0.22,
        }),
        'out',
      ],
      [0.58, lungeReady, 'inOut'],
    ],
    0.21,
  );
  return { slash, smash, stab, claw, whip, cast, shoot, lunge };
})();

/** Segundos que dura el golpe de cada estilo (de la guardia a la guardia). */
export function attackSeconds(s: AttackStyle): number {
  const keys = STYLES[s].keys;
  return keys[keys.length - 1]!.at;
}

/** Segundos desde que empieza el golpe hasta el impacto. */
export function impactSeconds(s: AttackStyle): number {
  return STYLES[s].impact;
}

const ease = (k: Key['ease'], t: number) =>
  k === 'out' ? 1 - (1 - t) * (1 - t) : k === 'in' ? t * t * t : t * t * (3 - 2 * t);

const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
const lerpTurn = (a: Turn, b: Turn, t: number): Turn => [
  lerp(a[0], b[0], t),
  lerp(a[1], b[1], t),
  lerp(a[2], b[2], t),
];

export function mixPose(a: AttackPose, b: AttackPose, t: number): AttackPose {
  return {
    limbs: {
      head: lerpTurn(a.limbs.head, b.limbs.head, t),
      armL: lerpTurn(a.limbs.armL, b.limbs.armL, t),
      armR: lerpTurn(a.limbs.armR, b.limbs.armR, t),
      legL: lerpTurn(a.limbs.legL, b.limbs.legL, t),
      legR: lerpTurn(a.limbs.legR, b.limbs.legR, t),
    },
    lean: lerp(a.lean, b.lean, t),
    roll: lerp(a.roll, b.roll, t),
    yaw: lerp(a.yaw, b.yaw, t),
    sx: lerp(a.sx, b.sx, t),
    sy: lerp(a.sy, b.sy, t),
    lift: lerp(a.lift, b.lift, t),
    lunge: lerp(a.lunge, b.lunge, t),
  };
}

/**
 * Postura del golpe `age` segundos después de empezar. `left` hace el golpe con la otra mano (los zarpazos se
 * alternan). Antes de empezar y después de acabar, la guardia.
 */
export function attackPose(s: AttackStyle, age: number, left = false): AttackPose {
  const keys = STYLES[s].keys;
  const flip = (p: AttackPose) => (left ? mirrored(p) : p);
  if (age <= 0) return flip(keys[0]!.pose);
  if (age >= keys[keys.length - 1]!.at) return flip(keys[keys.length - 1]!.pose);
  for (let i = 1; i < keys.length; i++) {
    const a = keys[i - 1]!;
    const b = keys[i]!;
    if (age <= b.at)
      return flip(mixPose(a.pose, b.pose, ease(b.ease, (age - a.at) / (b.at - a.at))));
  }
  return flip(keys[keys.length - 1]!.pose);
}

/**
 * Guardia entre golpes: la postura de espera del estilo, con un vaivén de peso de un pie a otro y la respiración
 * agitada del combate. `phase` separa a unas criaturas de otras.
 */
export function readyPose(s: AttackStyle, t: number, phase: number): AttackPose {
  const r = STYLES[s].ready;
  const w = t * 3.2 + phase;
  const b = Math.sin(t * 6 + phase);
  return {
    ...r,
    limbs: {
      ...r.limbs,
      armR: [r.limbs.armR[0] + 0.06 * b, r.limbs.armR[1], r.limbs.armR[2]],
      armL: [r.limbs.armL[0] - 0.06 * b, r.limbs.armL[1], r.limbs.armL[2]],
      head: [
        r.limbs.head[0] + 0.03 * b,
        r.limbs.head[1] + 0.08 * Math.sin(w * 0.5),
        r.limbs.head[2],
      ],
    },
    roll: r.roll + 0.05 * Math.sin(w),
    sy: r.sy + 0.02 * b,
  };
}

/**
 * Empujón de la cámara en primera persona durante el golpe propio, sacado del cuerpo: avanza con la embestida,
 * cabecea con la inclinación, se tuerce con la torsión y se ladea con el giro. Distancias en tiles y ángulos en
 * radianes; en reposo, todo 0.
 */
export function firstPersonKick(
  s: AttackStyle,
  age: number,
  left = false,
): { forward: number; pitch: number; yaw: number; roll: number } {
  if (age < 0 || age >= attackSeconds(s)) return { forward: 0, pitch: 0, yaw: 0, roll: 0 };
  const p = attackPose(s, age, left);
  const r = attackPose(s, 0, left);
  return {
    forward: 0.5 * (p.lunge - r.lunge),
    pitch: 0.45 * (p.lean - r.lean),
    yaw: 0.25 * (p.yaw - r.yaw),
    roll: -0.2 * (p.yaw - r.yaw),
  };
}

/** Golpes en curso de cada criatura, detectados por la subida de su `attackReadyTick`. */
export class AttackClock {
  private readonly last = new Map<number, number>();
  private readonly started = new Map<number, { at: number; count: number }>();

  /**
   * Mira el `attackReadyTick` de la criatura; si subió, empieza un golpe (salvo que ya haya uno recién empezado, por
   * ejemplo el que se adelantó al pulsar el ataque al poseer). Devuelve si empezó uno.
   */
  note(id: number, readyTick: number, now: number): boolean {
    const before = this.last.get(id);
    this.last.set(id, readyTick);
    if (before === undefined || readyTick <= before) return false;
    const s = this.started.get(id);
    if (s && now - s.at < 0.3) return false;
    this.start(id, now);
    return true;
  }

  /** Empieza un golpe ya (al pulsar el ataque poseyendo, aunque no haya nadie a tiro). */
  start(id: number, now: number): void {
    const s = this.started.get(id);
    this.started.set(id, { at: now, count: (s?.count ?? 0) + 1 });
  }

  /** Segundos desde que empezó su último golpe (o null si nunca golpeó) y si va con la otra mano. */
  age(id: number, now: number): { age: number; left: boolean } | null {
    const s = this.started.get(id);
    return s ? { age: now - s.at, left: s.count % 2 === 0 } : null;
  }

  forget(id: number): void {
    this.last.delete(id);
    this.started.delete(id);
  }
}
