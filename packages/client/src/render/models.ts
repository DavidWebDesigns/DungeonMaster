/**
 * Modelos hechos de piezas (hasta que haya .glb): cada criatura, el Imp y cada trampa son una lista de figuras simples
 * (esferas, cajas, cilindros, conos y aros) con su tamaño, posición, giro y color. Es puro y probado; `entitiesView`
 * solo las convierte en mallas (todas juntas en una, con colores por vértice y la sombra de `shadeByHeight`).
 *
 * Criaturas e Imp: posiciones relativas al centro del cuerpo (la cápsula de `lookOf`), con la cara hacia +z (el cuerpo
 * se gira hacia donde camina). Trampas, puertas y muros: relativas al centro del tile, con el suelo en y = 0.
 *
 * Giros (Babylon, mano izquierda): `rot.x` positivo inclina +y hacia +z; `rot.z` positivo inclina +y hacia −x (y +x
 * hacia +y). Un cono apunta hacia +y. Para piezas que van de un punto a otro (brazos, mangos, cuernos), `segment`.
 */
import type { RGB } from './palette';
import { lookOf, type CreatureLook } from './creatureStyle';
import { IMP_HEIGHT, IMP_RADIUS } from './scale';
import type { ExtraBone } from '../feel/extraPose';

export type PartShape = 'sphere' | 'box' | 'cylinder' | 'cone' | 'torus';

/** `body`: el color de la criatura o trampa (el mismo material que el cuerpo); `owner`: el color de su jugador. */
export type PartColor = RGB | 'body' | 'owner';

export interface ModelPart {
  shape: PartShape;
  /** Medidas en x, y, z. En el aro: diámetro, grosor y nada. */
  size: readonly [number, number, number];
  at: readonly [number, number, number];
  rot?: readonly [number, number, number];
  color: PartColor;
  /** Brillo propio (0 a 1): ojos, llamas, cristales. */
  glow?: number;
  /** Hueso que la mueve (ver `boneOf`; si falta, se deduce de dónde está). Puede ser uno de más (alas, aureola...). */
  bone?: BoneName | ExtraBone;
}

type V3 = readonly [number, number, number];

// ---------------------------------------------------------------- esqueleto

/**
 * Esqueleto de todas las criaturas y del Imp: seis huesos rígidos, pensado para animar fácil y con gracia (estilo
 * «judía con extremidades»): el cuerpo, la cabeza (la mitad de arriba de la cápsula, con la cara, el pelo y el
 * sombrero), dos brazos que giran en el hombro (con lo que lleven en la mano) y dos pies que giran en la cadera.
 */
export const BONES = ['root', 'head', 'armL', 'armR', 'legL', 'legR'] as const;
export type BoneName = (typeof BONES)[number];

export interface Rig {
  /** Punto de giro de cada hueso, en el espacio del modelo. */
  pivots: Readonly<Record<BoneName, V3>>;
  /** Altura del cuello: por encima, la cápsula es cabeza; por debajo, cuerpo (con un tramo de mezcla). */
  neckY: number;
  /** Medio ancho del tramo del cuello donde la piel pasa del cuerpo a la cabeza. */
  neckBlend: number;
  /** Huesos de más (alas, aureola, arma girada desde la mano), solo en algunas criaturas de piezas. */
  extra?: ExtraRig;
}

export interface ExtraRig {
  /** Punto de giro de cada hueso de más, en el espacio del modelo. */
  pivots: Partial<Record<ExtraBone, V3>>;
  /** De qué hueso cuelga (se mueve con él): el cuerpo, la cabeza, un brazo... */
  parent: Partial<Record<ExtraBone, BoneName>>;
}

/** Huesos de más de cada criatura que los tiene (ver feel/extraPose.ts). */
const EXTRA_RIGS: Readonly<Record<string, (l: CreatureLook) => ExtraRig>> = {
  fallenAngel: (l) => ({
    pivots: {
      wingL: angelWingRoot(l, -1),
      wingR: angelWingRoot(l, 1),
      halo: [0, l.height / 2 + l.radius * 0.3, 0],
    },
    parent: { wingL: 'root', wingR: 'root', halo: 'head' },
  }),
  executioner: (l) => ({
    pivots: { prop: executionerGrip(l) },
    parent: { prop: 'armR' },
  }),
};

/** Raíz del ala del Ángel caído, en la espalda (lado `s`). */
function angelWingRoot(l: CreatureLook, s: number): V3 {
  return [s * l.radius * 0.5, l.height * 0.18, -l.radius * 0.8];
}

/** Dónde agarra el Verdugo el mango del hacha: sobre su eje, a la altura de la mano. */
function executionerGrip(l: CreatureLook): V3 {
  return [l.radius * 1.2, armJoints(l, 1).hand[1], l.radius * 0.32];
}

/** Esqueleto de un modelo con la cápsula `l` (los hombros, donde salen los brazos de `arms`). */
export function rigOf(l: CreatureLook, type?: string): Rig {
  const r = l.radius;
  const h = l.height;
  const neckY = h / 2 - r * 1.55;
  const hipY = -h / 2 + r * 0.6;
  return {
    pivots: {
      root: [0, 0, 0],
      head: [0, neckY, 0],
      armL: armJoints(l, -1).shoulder,
      armR: armJoints(l, 1).shoulder,
      legL: [-r * 0.45, hipY, 0],
      legR: [r * 0.45, hipY, 0],
    },
    neckY,
    neckBlend: r * 0.3,
    ...(type && EXTRA_RIGS[type] ? { extra: EXTRA_RIGS[type](l) } : {}),
  };
}

/** Peso de la cabeza (0 a 1) para un punto de la cápsula a la altura `y`: suave en el cuello. */
export function headWeight(y: number, rig: Rig): number {
  const k = Math.max(0, Math.min(1, (y - rig.neckY + rig.neckBlend) / (2 * rig.neckBlend)));
  return k * k * (3 - 2 * k);
}

/** Marca unas piezas con su hueso (armas y escudos en la mano, por ejemplo). */
const on = (bone: BoneName | ExtraBone, parts: readonly ModelPart[]): ModelPart[] =>
  parts.map((p) => ({ ...p, bone }));

/**
 * Hueso de una pieza: el suyo si lo trae; si no, por dónde está. Lo que cuelga de un hombro (hombreras) se queda en el
 * cuerpo; lo que está junto a una mano va con ese brazo; lo de arriba del cuello (pelo, orejas, cuernos, sombreros),
 * con la cabeza; lo que pisa el suelo a un lado (rodilleras, pies), con ese pie; lo demás, con el cuerpo.
 */
export function boneOf(p: ModelPart, rig: Rig, l: CreatureLook): BoneName | ExtraBone {
  if (p.bone) return p.bone;
  const r = l.radius;
  const [x, y, z] = p.at;
  const near = (q: V3, d: number) => Math.hypot(x - q[0], y - q[1], z - q[2]) < d;
  const side = x < 0 ? 'L' : 'R';
  if (near(rig.pivots.armL, r * 0.35) || near(rig.pivots.armR, r * 0.35)) return 'root';
  for (const s of [-1, 1]) {
    const hand = armJoints(l, s).hand;
    if (near(hand, r * 0.3)) return s < 0 ? 'armL' : 'armR';
  }
  if (y > rig.neckY + rig.neckBlend * 0.5) return 'head';
  if (y < -l.height / 2 + r * 0.62 && Math.abs(x) > r * 0.2) return `leg${side}`;
  return 'root';
}

const HALF_PI = Math.PI / 2;

// Colores comunes.
const BONE: RGB = [0.9, 0.87, 0.78];
const IRON: RGB = [0.45, 0.47, 0.52];
const STEEL: RGB = [0.72, 0.74, 0.8];
const DARK: RGB = [0.08, 0.07, 0.09];
const WOOD: RGB = [0.42, 0.28, 0.15];
const DARK_WOOD: RGB = [0.26, 0.17, 0.09];
const LEATHER: RGB = [0.36, 0.22, 0.12];
const GOLD: RGB = [0.95, 0.78, 0.25];
const YELLOW_EYE: RGB = [1, 0.85, 0.25];
const RED_EYE: RGB = [1, 0.2, 0.15];
const PALE: RGB = [0.92, 0.88, 0.85];

const add = (a: V3, b: V3): V3 => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
const mul = (a: V3, k: number): V3 => [a[0] * k, a[1] * k, a[2] * k];

/**
 * Pieza alargada (caja, cilindro o cono) que va de `from` a `to`: el eje y de la figura queda sobre esa recta (el cono
 * apunta a `to`). `thick` es el grueso en x y z (un número para los dos).
 */
export function segment(
  shape: 'box' | 'cylinder' | 'cone',
  from: V3,
  to: V3,
  thick: number | readonly [number, number],
  color: PartColor,
  glow?: number,
): ModelPart {
  const d: V3 = [to[0] - from[0], to[1] - from[1], to[2] - from[2]];
  const len = Math.hypot(d[0], d[1], d[2]);
  const n = mul(d, 1 / len);
  // Primero se inclina en z (lleva +y hacia ∓x) y luego en x (lo lleva hacia +z): R·(0,1,0) = n.
  const az = -Math.asin(Math.max(-1, Math.min(1, n[0])));
  const ax = Math.cos(az) < 1e-9 ? 0 : Math.atan2(n[2], n[1]);
  const [tx, tz] = typeof thick === 'number' ? [thick, thick] : thick;
  const part: ModelPart = {
    shape,
    size: [tx, len, tz],
    at: mul(add(from, to), 0.5),
    rot: [ax, 0, az],
    color,
  };
  return glow ? { ...part, glow } : part;
}

const ball = (at: V3, d: number | V3, color: PartColor, glow?: number): ModelPart => {
  const size: V3 = typeof d === 'number' ? [d, d, d] : d;
  return glow ? { shape: 'sphere', size, at, color, glow } : { shape: 'sphere', size, at, color };
};

/**
 * Sombra por altura sobre los colores por vértice de un modelo ya juntado: más oscuro abajo (contacto con el suelo,
 * entre las piernas) y un poco más claro arriba (la luz viene de lo alto). Da volumen sin texturas. Pura.
 */
export function shadeByHeight(
  positions: ArrayLike<number>,
  colors: Float32Array,
  dark = 0.62,
  light = 1.08,
): void {
  const n = Math.min(Math.floor(positions.length / 3), Math.floor(colors.length / 4));
  let min = Infinity;
  let max = -Infinity;
  for (let i = 0; i < n; i++) {
    const y = positions[i * 3 + 1] as number;
    if (y < min) min = y;
    if (y > max) max = y;
  }
  const span = max - min > 1e-9 ? max - min : 1;
  for (let i = 0; i < n; i++) {
    const t = ((positions[i * 3 + 1] as number) - min) / span;
    const f = dark + (light - dark) * Math.sqrt(t);
    for (let c = 0; c < 3; c++) colors[i * 4 + c] = Math.min(1, (colors[i * 4 + c] as number) * f);
  }
}

// ---------------------------------------------------------------- cara

const eyeY = (l: CreatureLook) => l.height / 2 - l.radius * 0.85;
const mouthY = (l: CreatureLook) => l.height / 2 - l.radius * 1.3;

/** Dos ojos brillantes en la parte alta de la cara. */
function eyesParts(
  l: CreatureLook,
  color: RGB,
  glow = 0.9,
  size = 0.24,
  spread = 0.36,
): ModelPart[] {
  const r = l.radius;
  return [-1, 1].map((s) =>
    ball([s * r * spread, eyeY(l), r * 0.9], [r * size, r * size, r * size * 0.7], color, glow),
  );
}

const eyes = (...a: Parameters<typeof eyesParts>): ModelPart[] => on('head', eyesParts(...a));

/** Pupilas (o rendijas, `slit`) delante de los ojos: la mirada. */
function pupilsParts(l: CreatureLook, size = 0.24, spread = 0.36, slit = false): ModelPart[] {
  const r = l.radius;
  return [-1, 1].map((s) =>
    ball(
      [s * r * spread, eyeY(l), r * 0.9 + r * size * 0.3],
      slit
        ? [r * size * 0.18, r * size * 0.8, r * size * 0.2]
        : [r * size * 0.45, r * size * 0.45, r * size * 0.3],
      DARK,
    ),
  );
}

const pupils = (...a: Parameters<typeof pupilsParts>): ModelPart[] => on('head', pupilsParts(...a));

/** Cejas inclinadas (el extremo de dentro más bajo: cara de pocos amigos). */
function browsParts(
  l: CreatureLook,
  color: PartColor,
  spread = 0.36,
  angle = 0.35,
  width = 0.34,
): ModelPart[] {
  const r = l.radius;
  return [-1, 1].map((s) => ({
    shape: 'box' as const,
    size: [r * width, r * 0.07, r * 0.1] as const,
    at: [s * r * spread, eyeY(l) + r * 0.2, r * 0.93] as const,
    rot: [0, 0, s * angle] as const,
    color,
  }));
}

const brows = (...a: Parameters<typeof browsParts>): ModelPart[] => on('head', browsParts(...a));

/** Boca: una raja oscura. */
function mouthParts(l: CreatureLook, width = 0.5, color: PartColor = DARK, drop = 0): ModelPart {
  const r = l.radius;
  return {
    shape: 'box',
    size: [r * width, r * 0.07, r * 0.08],
    at: [0, mouthY(l) - r * drop, r * 0.97],
    color,
  };
}

const mouth = (...a: Parameters<typeof mouthParts>): ModelPart => ({
  ...mouthParts(...a),
  bone: 'head',
});

/** Colmillos que bajan (`up` = false) o suben desde la boca. */
function fangsParts(
  l: CreatureLook,
  spread: number,
  len = 0.2,
  up = false,
  color: PartColor = BONE,
): ModelPart[] {
  const r = l.radius;
  return [-1, 1].map((s): ModelPart => {
    const part: ModelPart = {
      shape: 'cone',
      size: [r * 0.09, r * len, r * 0.09],
      at: [s * r * spread, mouthY(l) + (up ? 1 : -1) * r * len * 0.45, r * 0.97],
      color,
    };
    return up ? part : { ...part, rot: [Math.PI, 0, 0] };
  });
}

const fangs = (...a: Parameters<typeof fangsParts>): ModelPart[] => on('head', fangsParts(...a));

/** Nariz que sale hacia delante (un cono) o redonda (una bola). */
function noseParts(l: CreatureLook, color: PartColor, len = 0.35, round = false): ModelPart {
  const r = l.radius;
  const y = l.height / 2 - r * 1.08;
  if (round) return ball([0, y, r * 0.98], r * len, color);
  return segment(
    'cone',
    [0, y + r * 0.05, r * 0.85],
    [0, y - r * 0.1, r * (0.9 + len)],
    r * 0.22,
    color,
  );
}

const nose = (...a: Parameters<typeof noseParts>): ModelPart => ({
  ...noseParts(...a),
  bone: 'head',
});

// ---------------------------------------------------------------- cuerpo

interface ArmJoints {
  shoulder: V3;
  elbow: V3;
  hand: V3;
}

/** Hombro, codo y mano de un lado (`s` = 1 derecha, −1 izquierda). `drop` baja la mano (brazos largos). */
function armJoints(l: CreatureLook, s: number, drop = 0): ArmJoints {
  const r = l.radius;
  const h = l.height;
  return {
    shoulder: [s * r * 0.86, h * 0.15, 0],
    elbow: [s * r * 1.2, -h * 0.01 - drop * 0.5, -r * 0.05],
    hand: [s * r * 1.12, -h * 0.08 - drop, r * 0.32],
  };
}

/**
 * Puntos de la escena de comer (espacio del modelo, de pie y en reposo): delante del pecho, donde se atrapa el bocado
 * (desde el centro del cuerpo), y delante de la boca, donde se muerde (desde el cuello). No dependen del largo del
 * brazo, que cambia mucho entre modelos .glb: las manos llegan a esos puntos por la postura.
 */
export function eatPoints(l: CreatureLook): { chest: V3; mouth: V3 } {
  const r = l.radius;
  return {
    chest: [0, l.height * 0.02, r * 1.35],
    mouth: [0, r * 0.4, r * 1.15],
  };
}

/** La mano derecha, donde van las armas. */
const rightHand = (l: CreatureLook, drop = 0) => armJoints(l, 1, drop).hand;

interface ArmStyle {
  /** Color de la mano (por defecto el del brazo). */
  hand?: PartColor;
  /** Grueso del brazo respecto al radio del cuerpo. */
  thick?: number;
  handSize?: number;
  drop?: number;
  /** Puño de la manga o brazal, del color dado. */
  cuff?: PartColor;
  /** Garras: tres conos pequeños en cada mano. */
  claws?: PartColor;
}

/** Dos brazos con hombro, codo y mano (y, si se pide, puño o garras). */
function arms(l: CreatureLook, color: PartColor, style: ArmStyle = {}): ModelPart[] {
  const r = l.radius;
  const thick = style.thick ?? 0.32;
  const handSize = style.handSize ?? 0.42;
  return [-1, 1].flatMap((s): ModelPart[] => {
    const j = armJoints(l, s, style.drop ?? 0);
    const out: ModelPart[] = [
      ball(j.shoulder, r * thick * 1.35, color),
      segment('cylinder', j.shoulder, j.elbow, r * thick, color),
      ball(j.elbow, r * thick * 1.05, color),
      segment('cylinder', j.elbow, j.hand, r * thick * 0.9, color),
      ball(j.hand, r * handSize, style.hand ?? color),
    ];
    if (style.cuff) {
      const at = add(mul(j.elbow, 0.3), mul(j.hand, 0.7));
      out.push(
        segment(
          'cylinder',
          add(at, mul(add(j.elbow, mul(j.hand, -1)), 0.12)),
          at,
          r * thick * 1.3,
          style.cuff,
        ),
      );
    }
    if (style.claws)
      for (const dx of [-0.12, 0, 0.12])
        out.push(
          segment(
            'cone',
            add(j.hand, [s * r * dx, -r * 0.05, r * 0.12]),
            add(j.hand, [s * r * dx * 1.4, -r * 0.15, r * 0.38]),
            r * 0.08,
            style.claws,
          ),
        );
    return on(s < 0 ? 'armL' : 'armR', out);
  });
}

/** Manos sueltas a los lados del cuerpo (solo el modelo de reserva). */
function hands(l: CreatureLook, color: PartColor = 'body', size = 0.42): ModelPart[] {
  const r = l.radius;
  return [-1, 1].map((s) => ({
    ...ball([s * r * 1.05, -l.height * 0.05, r * 0.2], r * size, color),
    bone: s < 0 ? ('armL' as const) : ('armR' as const),
  }));
}

/** Pies asomando por delante (solo el modelo de reserva). */
function feet(l: CreatureLook, color: PartColor = DARK): ModelPart[] {
  const r = l.radius;
  return [-1, 1].map((s) => ({
    shape: 'box' as const,
    size: [r * 0.42, r * 0.22, r * 0.6] as const,
    at: [s * r * 0.45, -l.height / 2 + r * 0.1, r * 0.35] as const,
    color,
    bone: s < 0 ? ('legL' as const) : ('legR' as const),
  }));
}

/** Botas: caña y puntera, con la suela más oscura. */
function boots(l: CreatureLook, color: PartColor, sole: PartColor = DARK, tall = 0.5): ModelPart[] {
  const r = l.radius;
  const floor = -l.height / 2;
  return [-1, 1].flatMap((s): ModelPart[] =>
    on(s < 0 ? 'legL' : 'legR', [
      {
        shape: 'cylinder',
        size: [r * 0.52, r * tall, r * 0.56],
        at: [s * r * 0.42, floor + r * tall * 0.5, r * 0.12],
        color,
      },
      {
        shape: 'box',
        size: [r * 0.46, r * 0.2, r * 0.5],
        at: [s * r * 0.42, floor + r * 0.1, r * 0.48],
        color,
      },
      {
        shape: 'box',
        size: [r * 0.5, r * 0.06, r * 0.86],
        at: [s * r * 0.42, floor + r * 0.03, r * 0.3],
        color: sole,
      },
    ]),
  );
}

/** Pies desnudos con dedos (garras opcionales). */
function bareFeet(l: CreatureLook, color: PartColor, claws?: PartColor, width = 0.5): ModelPart[] {
  const r = l.radius;
  const floor = -l.height / 2;
  return [-1, 1].flatMap((s): ModelPart[] => {
    const out: ModelPart[] = [
      ball([s * r * 0.45, floor + r * 0.14, r * 0.42], [r * width, r * 0.28, r * 0.7], color),
    ];
    if (claws)
      for (const dx of [-0.14, 0, 0.14])
        out.push(
          segment(
            'cone',
            [s * r * (0.45 + dx), floor + r * 0.1, r * 0.7],
            [s * r * (0.45 + dx * 1.3), floor + r * 0.04, r * 0.95],
            r * 0.09,
            claws,
          ),
        );
    return on(s < 0 ? 'legL' : 'legR', out);
  });
}

/** Cinturón a la altura `y` (fracción de la altura), con hebilla. */
function belt(
  l: CreatureLook,
  y: number,
  color: PartColor,
  buckle: PartColor = GOLD,
  width = 2.06,
): ModelPart[] {
  const r = l.radius;
  const at = l.height * y;
  return [
    { shape: 'cylinder', size: [r * width, r * 0.18, r * width], at: [0, at, 0], color },
    {
      shape: 'box',
      size: [r * 0.34, r * 0.26, r * 0.08],
      at: [0, at, r * width * 0.5],
      color: buckle,
    },
  ];
}

/** Falda, túnica o faldón: un cilindro más ancho abajo. */
function skirt(
  l: CreatureLook,
  color: PartColor,
  top: number,
  bottom: number,
  flare = 2.3,
): ModelPart {
  const r = l.radius;
  const yTop = l.height * top;
  const yBot = l.height * bottom;
  return {
    shape: 'cylinder',
    size: [(r * (flare + 2.06)) / 2, yTop - yBot, (r * (flare + 2.06)) / 2],
    at: [0, (yTop + yBot) / 2, 0],
    color,
  };
}

/** Capucha o sombrero puntiagudo. */
function pointedHatParts(l: CreatureLook, color: PartColor, width = 2.1, tall = 1.1): ModelPart {
  const r = l.radius;
  return {
    shape: 'cone',
    size: [r * width, r * tall, r * width],
    at: [0, l.height / 2 + r * (tall / 2 - 0.35), 0],
    color,
  };
}

const pointedHat = (...a: Parameters<typeof pointedHatParts>): ModelPart => ({
  ...pointedHatParts(...a),
  bone: 'head',
});

// ---------------------------------------------------------------- armas

/** Espada o daga en la mano (`s`): pomo, empuñadura, guarda, hoja y punta, inclinada hacia delante. */
function sword(
  l: CreatureLook,
  len: number,
  opts: {
    blade?: RGB;
    hilt?: PartColor;
    guard?: PartColor;
    tilt?: number;
    s?: number;
    glow?: number;
  } = {},
): ModelPart[] {
  const r = l.radius;
  const s = opts.s ?? 1;
  const tilt = opts.tilt ?? 0.35;
  const hand = armJoints(l, s).hand;
  const dir: V3 = [0, Math.cos(tilt), Math.sin(tilt)];
  const at = (k: number) => add(hand, mul(dir, r * k));
  const blade = opts.blade ?? STEEL;
  const end = 0.22 + len / r;
  return on(s < 0 ? 'armL' : 'armR', [
    ball(at(-0.32), r * 0.16, opts.guard ?? IRON),
    segment('cylinder', at(-0.28), at(0.18), r * 0.11, opts.hilt ?? DARK_WOOD),
    {
      shape: 'box',
      size: [r * 0.13, r * 0.08, r * 0.6],
      at: at(0.2),
      rot: [tilt, 0, 0],
      color: opts.guard ?? IRON,
    },
    segment('box', at(0.22), at(end), [r * 0.06, r * 0.24], blade, opts.glow),
    segment('cone', at(end), at(end + 0.28), [r * 0.06, r * 0.24], blade, opts.glow),
  ]);
}

type Builder = (l: CreatureLook) => ModelPart[];

const CREATURE_BUILDERS: Readonly<Record<string, Builder>> = {
  goblin: (l) => {
    const r = l.radius;
    const vest: RGB = [0.45, 0.3, 0.16];
    return [
      ...eyes(l, YELLOW_EYE),
      ...pupils(l),
      ...brows(l, [0.18, 0.4, 0.15]),
      // Orejas largas con el interior rosado.
      ...[-1, 1].flatMap((s): ModelPart[] => [
        {
          shape: 'cone',
          size: [r * 0.32, r * 0.9, r * 0.14],
          at: [s * r * 1.15, eyeY(l), 0],
          rot: [0, 0, -s * (HALF_PI - 0.35)],
          color: 'body',
        },
        {
          shape: 'cone',
          size: [r * 0.18, r * 0.6, r * 0.06],
          at: [s * r * 1.12, eyeY(l), r * 0.05],
          rot: [0, 0, -s * (HALF_PI - 0.35)],
          color: [0.85, 0.5, 0.5],
        },
      ]),
      nose(l, 'body', 0.45),
      mouth(l, 0.55, DARK, 0.1),
      ...fangs(l, 0.18, 0.18, true),
      // Chaleco de cuero, cinturón con bolsa.
      skirt(l, vest, 0.18, -0.2, 2.1),
      ...belt(l, -0.16, LEATHER, IRON),
      ball([-r * 0.75, -l.height * 0.24, r * 0.5], [r * 0.4, r * 0.45, r * 0.3], [0.55, 0.4, 0.22]),
      ...arms(l, 'body', { claws: DARK, cuff: LEATHER }),
      // Hombreras de cuero con remaches.
      ...[-1, 1].flatMap((side): ModelPart[] => {
        const sh = armJoints(l, side).shoulder;
        return [
          ball(add(sh, [side * r * 0.05, r * 0.12, 0]), [r * 0.62, r * 0.3, r * 0.55], vest),
          ball(add(sh, [side * r * 0.2, r * 0.22, r * 0.18]), r * 0.09, IRON),
        ];
      }),
      // Mechón de pelo atado en lo alto y un aro en la oreja.
      segment(
        'cone',
        [0, l.height / 2 - r * 0.15, -r * 0.2],
        [0, l.height / 2 + r * 0.45, -r * 0.45],
        r * 0.28,
        DARK,
      ),
      ball([0, l.height / 2 - r * 0.08, -r * 0.22], r * 0.16, LEATHER),
      {
        shape: 'cylinder',
        size: [r * 0.2, r * 0.04, r * 0.2],
        at: [-r * 1.3, eyeY(l) - r * 0.2, r * 0.05],
        rot: [0, 0, HALF_PI],
        color: GOLD,
      },
      // Escudo redondo pequeño en el brazo izquierdo, con su tachón.
      ...on('armL', [
        {
          shape: 'cylinder',
          size: [r * 0.95, r * 0.08, r * 0.95],
          at: add(armJoints(l, -1).elbow, [-r * 0.22, -r * 0.05, r * 0.15]),
          rot: [0, 0, HALF_PI],
          color: DARK_WOOD,
        },
        {
          shape: 'cylinder',
          size: [r * 1.0, r * 0.04, r * 1.0],
          at: add(armJoints(l, -1).elbow, [-r * 0.24, -r * 0.05, r * 0.15]),
          rot: [0, 0, HALF_PI],
          color: IRON,
        },
        ball(add(armJoints(l, -1).elbow, [-r * 0.3, -r * 0.05, r * 0.15]), r * 0.2, STEEL),
      ]),
      // Rodilleras.
      ...[-1, 1].map((side) =>
        ball(
          [side * r * 0.45, -l.height / 2 + r * 0.62, r * 0.18],
          [r * 0.3, r * 0.22, r * 0.2],
          LEATHER,
        ),
      ),
      ...boots(l, WOOD, DARK, 0.4),
      ...sword(l, r * 0.85, { hilt: LEATHER }),
    ];
  },
  troll: (l) => {
    const r = l.radius;
    const dark: RGB = [0.4, 0.4, 0.46];
    const h = l.height;
    const hand = rightHand(l, h * 0.15);
    const dir: V3 = [0, Math.cos(0.6), Math.sin(0.6)];
    const clubHead = add(hand, mul(dir, r * 1.5));
    return [
      ...eyes(l, [1, 0.55, 0.15], 0.8, 0.2),
      ...pupils(l, 0.2),
      // Ceja única, pesada.
      {
        shape: 'box',
        size: [r * 1.2, r * 0.2, r * 0.32],
        at: [0, eyeY(l) + r * 0.22, r * 0.82],
        rot: [-0.25, 0, 0],
        color: dark,
      },
      nose(l, 'body', 0.42, true),
      mouth(l, 0.7, DARK, 0.15),
      ...[-1, 1].map((s) =>
        segment(
          'cone',
          [s * r * 0.3, mouthY(l) - r * 0.15, r * 0.92],
          [s * r * 0.36, mouthY(l) + r * 0.32, r * 1.05],
          r * 0.16,
          BONE,
        ),
      ),
      // Verrugas.
      ...(
        [
          [0.5, 0.25, 0.8],
          [-0.7, 0.05, 0.7],
          [0.2, -0.2, 0.98],
        ] as const
      ).map(([x, y, z]) => ball([r * x, h * y, r * z], r * 0.16, dark)),
      // Joroba y hombros anchos.
      ball([0, h * 0.18, -r * 0.7], [r * 1.5, r * 1.1, r * 0.9], 'body'),
      ...[-1, 1].map((s) =>
        ball([s * r * 0.95, h * 0.12, 0], [r * 0.75, r * 0.65, r * 0.75], 'body'),
      ),
      ...arms(l, 'body', { thick: 0.42, handSize: 0.58, drop: h * 0.15, claws: BONE }),
      // Taparrabos con cuerda.
      {
        shape: 'torus',
        size: [r * 2.05, r * 0.1, 0],
        at: [0, -h * 0.14, 0],
        color: [0.6, 0.5, 0.3],
      },
      {
        shape: 'box',
        size: [r * 0.9, h * 0.22, r * 0.1],
        at: [0, -h * 0.25, r * 0.98],
        color: LEATHER,
      },
      {
        shape: 'box',
        size: [r * 0.9, h * 0.2, r * 0.1],
        at: [0, -h * 0.25, -r * 0.98],
        color: LEATHER,
      },
      ...bareFeet(l, 'body', BONE, 0.6),
      // Garrote con clavos.
      ...on('armR', [
        segment('cylinder', add(hand, mul(dir, -r * 0.3)), clubHead, r * 0.2, WOOD),
        ball(clubHead, [r * 0.55, r * 0.7, r * 0.55], WOOD),
        ...[-1, 1].map((s) =>
          segment(
            'cone',
            add(clubHead, [s * r * 0.2, 0, 0]),
            add(clubHead, [s * r * 0.48, r * 0.05, 0]),
            r * 0.1,
            IRON,
          ),
        ),
        segment(
          'cone',
          add(clubHead, [0, r * 0.1, r * 0.2]),
          add(clubHead, [0, r * 0.15, r * 0.45]),
          r * 0.1,
          IRON,
        ),
      ]),
    ];
  },
  warlock: (l) => {
    const r = l.radius;
    const h = l.height;
    const robe: RGB = [0.28, 0.18, 0.5];
    const beard: RGB = [0.85, 0.85, 0.88];
    const staffX = r * 1.15;
    return [
      ...eyes(l, [0.8, 0.5, 1], 1, 0.22),
      ...pupils(l, 0.22),
      ...brows(l, beard, 0.36, -0.15),
      nose(l, PALE, 0.3),
      // Barba larga y bigote.
      segment(
        'cone',
        [0, mouthY(l) + r * 0.1, r * 0.92],
        [0, -h * 0.12, r * 1.08],
        r * 0.75,
        beard,
      ),
      ...[-1, 1].map((s) =>
        segment(
          'box',
          [0, mouthY(l) + r * 0.05, r * 1.0],
          [s * r * 0.45, mouthY(l) - r * 0.12, r * 0.98],
          [r * 0.1, r * 0.1],
          beard,
        ),
      ),
      // Sombrero con ala y cinta dorada.
      pointedHat(l, robe, 2.1, 1.3),
      {
        shape: 'cylinder',
        size: [r * 2.6, r * 0.07, r * 2.6],
        at: [0, h / 2 - r * 0.32, 0],
        color: robe,
      },
      { shape: 'torus', size: [r * 1.95, r * 0.1, 0], at: [0, h / 2 - r * 0.22, 0], color: GOLD },
      // Túnica larga con ribete, faja y estrellas.
      skirt(l, robe, -0.1, -0.5, 2.5),
      { shape: 'torus', size: [r * 2.3, r * 0.09, 0], at: [0, -h * 0.47, 0], color: GOLD },
      ...belt(l, -0.08, GOLD, [0.6, 0.4, 1]),
      ...(
        [
          [0.6, 0.0],
          [-0.5, -0.25],
        ] as const
      ).map(([x, y]) => ball([r * x, h * y, r * 0.92], r * 0.14, GOLD, 0.6)),
      ...arms(l, robe, { hand: PALE, cuff: GOLD }),
      // Bastón con anillos, garras y orbe.
      ...on('armR', [
        {
          shape: 'cylinder',
          size: [r * 0.12, h * 1.05, r * 0.12],
          at: [staffX, 0, r * 0.32],
          color: WOOD,
        },
        ...[0.2, 0.42].map((y): ModelPart => ({
          shape: 'torus',
          size: [r * 0.2, r * 0.06, 0],
          at: [staffX, h * y, r * 0.32],
          color: GOLD,
        })),
        ...[-1, 1].map((s) =>
          segment(
            'cone',
            [staffX + s * r * 0.08, h * 0.48, r * 0.32],
            [staffX + s * r * 0.24, h * 0.62, r * 0.32],
            r * 0.07,
            GOLD,
          ),
        ),
        ball([staffX, h * 0.56, r * 0.32], r * 0.42, [0.6, 0.4, 1], 1),
      ]),
    ];
  },
  bileDemon: (l) => {
    const r = l.radius;
    const h = l.height;
    const belly: RGB = [0.75, 0.8, 0.35];
    const spot: RGB = [0.42, 0.5, 0.12];
    return [
      ...eyes(l, RED_EYE, 0.9, 0.2, 0.3),
      ...pupils(l, 0.2, 0.3, true),
      ...brows(l, spot, 0.3, 0.45, 0.3),
      nose(l, 'body', 0.3, true),
      // Boca enorme con dientes.
      {
        shape: 'box',
        size: [r * 0.9, r * 0.16, r * 0.1],
        at: [0, mouthY(l), r * 0.95],
        color: DARK,
      },
      ...[-0.3, -0.1, 0.1, 0.3].map((x): ModelPart => ({
        shape: 'box',
        size: [r * 0.12, r * 0.1, r * 0.06],
        at: [r * x, mouthY(l) + r * 0.04, r * 1.0],
        color: BONE,
      })),
      // Cuernos curvos, de dos tramos.
      ...[-1, 1].flatMap((s): ModelPart[] => {
        const base: V3 = [s * r * 0.45, h / 2 - r * 0.3, r * 0.1];
        const mid: V3 = [s * r * 0.75, h / 2 + r * 0.1, r * 0.05];
        return [
          segment('cylinder', base, mid, r * 0.22, BONE),
          segment('cone', mid, [s * r * 0.7, h / 2 + r * 0.5, r * 0.3], r * 0.2, BONE),
        ];
      }),
      // Barriga enorme con ombligo, manchas y pinchos en la espalda.
      ball([0, -h * 0.1, r * 0.45], [r * 1.7, r * 1.5, r * 1.1], belly),
      ball([0, -h * 0.12, r * 1.0], r * 0.14, spot),
      ...(
        [
          [0.75, 0.15, -0.5],
          [-0.6, -0.15, -0.7],
          [0.2, 0.3, -0.9],
        ] as const
      ).map(([x, y, z]) => ball([r * x, h * y, r * z], [r * 0.35, r * 0.3, r * 0.2], spot)),
      ...[0.28, 0.08, -0.12].map((y) =>
        segment('cone', [0, h * y, -r * 0.9], [0, h * y + r * 0.1, -r * 1.3], r * 0.2, BONE),
      ),
      ...arms(l, 'body', { thick: 0.38, handSize: 0.5, claws: BONE }),
      ...[-1, 1].map((s): ModelPart => ({
        shape: 'cylinder',
        size: [r * 0.5, r * 0.45, r * 0.5],
        at: [s * r * 0.5, -h / 2 + r * 0.22, r * 0.15],
        color: 'body',
      })),
      ...bareFeet(l, 'body', BONE, 0.55),
    ];
  },
  executioner: (l) => {
    const r = l.radius;
    const h = l.height;
    const skin: RGB = [0.62, 0.46, 0.4];
    const haftX = r * 1.2;
    const bladeY = h * 0.4;
    return [
      // Capucha negra con punta y agujeros rojos.
      ball([0, h / 2 - r * 0.85, 0], [r * 2.05, r * 1.7, r * 2.05], DARK),
      segment(
        'cone',
        [0, h / 2 - r * 0.2, -r * 0.2],
        [0, h / 2 + r * 0.45, -r * 0.55],
        r * 0.7,
        DARK,
      ),
      ...eyes(l, RED_EYE, 1, 0.24).map((p) => ({
        ...p,
        at: [p.at[0], p.at[1], r * 1.02] as const,
      })),
      // Pecho desnudo, correas cruzadas y cinturón.
      ball([0, h * 0.08, r * 0.55], [r * 1.6, r * 1.1, r * 0.95], skin),
      segment(
        'box',
        [-r * 0.9, h * 0.25, r * 0.6],
        [r * 0.9, -h * 0.08, r * 0.6],
        [r * 0.2, r * 0.12],
        LEATHER,
      ),
      ...belt(l, -0.1, WOOD, IRON, 2.1),
      skirt(l, [0.18, 0.15, 0.2], -0.1, -0.35, 2.2),
      ...arms(l, skin, { thick: 0.4, handSize: 0.48, cuff: LEATHER }),
      ...boots(l, LEATHER, DARK, 0.6),
      // Hacha enorme de doble hoja.
      ...on('prop', [
        {
          shape: 'cylinder',
          size: [r * 0.14, h * 1.1, r * 0.14],
          at: [haftX, 0, r * 0.32],
          color: WOOD,
        },
        ...[-0.25, -0.05].map((y): ModelPart => ({
          shape: 'torus',
          size: [r * 0.2, r * 0.05, 0],
          at: [haftX, h * y, r * 0.32],
          color: LEATHER,
        })),
        {
          shape: 'box',
          size: [r * 0.1, r * 0.95, r * 0.75],
          at: [haftX, bladeY, r * 0.72],
          color: STEEL,
        },
        {
          shape: 'box',
          size: [r * 0.08, r * 0.7, r * 0.45],
          at: [haftX, bladeY, -r * 0.05],
          color: STEEL,
        },
        {
          shape: 'box',
          size: [r * 0.16, r * 0.3, r * 0.3],
          at: [haftX, bladeY, r * 0.32],
          color: IRON,
        },
        segment(
          'cone',
          [haftX, h * 0.55, r * 0.32],
          [haftX, h * 0.55 + r * 0.35, r * 0.32],
          r * 0.1,
          IRON,
        ),
      ]),
    ];
  },
  torturer: (l) => {
    const r = l.radius;
    const h = l.height;
    return [
      ...eyes(l, [1, 0.4, 0.7], 0.9),
      ...pupils(l),
      // Máscara de hierro con remaches y rejilla en la boca.
      { shape: 'box', size: [r * 1.2, r * 0.35, r * 0.2], at: [0, eyeY(l), r * 0.92], color: IRON },
      ...[-0.5, 0.5].map((x) => ball([r * x, eyeY(l) + r * 0.12, r * 1.03], r * 0.08, STEEL)),
      ...[-0.2, 0, 0.2].map((x): ModelPart => ({
        shape: 'box',
        size: [r * 0.05, r * 0.3, r * 0.06],
        at: [r * x, mouthY(l), r * 0.98],
        color: IRON,
      })),
      // Hombreras con dos pinchos cada una.
      ...[-1, 1].flatMap((s): ModelPart[] => [
        ball([s * r * 0.85, h * 0.15, 0], [r * 0.7, r * 0.45, r * 0.7], IRON),
        segment(
          'cone',
          [s * r * 0.85, h * 0.15 + r * 0.15, r * 0.12],
          [s * r * 1.0, h * 0.15 + r * 0.55, r * 0.15],
          r * 0.16,
          STEEL,
        ),
        segment(
          'cone',
          [s * r * 0.85, h * 0.15 + r * 0.15, -r * 0.15],
          [s * r * 1.0, h * 0.15 + r * 0.5, -r * 0.2],
          r * 0.14,
          STEEL,
        ),
      ]),
      // Delantal de cuero con manchas.
      {
        shape: 'box',
        size: [r * 1.4, h * 0.42, r * 0.08],
        at: [0, -h * 0.15, r * 1.0],
        color: LEATHER,
      },
      ball([r * 0.3, -h * 0.2, r * 1.04], [r * 0.3, r * 0.25, r * 0.04], [0.5, 0.08, 0.1]),
      ...belt(l, 0.0, LEATHER, IRON),
      // Cadena colgando del cinturón.
      ...[0, 1, 2].map((i): ModelPart => ({
        shape: 'torus',
        size: [r * 0.22, r * 0.05, 0],
        at: [r * 0.9, -h * (0.06 + i * 0.07), r * 0.3],
        rot: [0, 0, HALF_PI * (i % 2)],
        color: STEEL,
      })),
      ...arms(l, 'body', { cuff: IRON }),
      ...boots(l, DARK, IRON),
      // Látigo enrollado en la izquierda y cuchillo en la derecha.
      ...on('armL', [
        {
          shape: 'torus',
          size: [r * 0.6, r * 0.1, 0],
          at: [-r * 1.15, -h * 0.12, r * 0.3],
          rot: [0, 0, HALF_PI],
          color: WOOD,
        },
        segment(
          'cylinder',
          [-r * 1.12, -h * 0.08, r * 0.32],
          [-r * 1.12, -h * 0.2, r * 0.45],
          r * 0.1,
          DARK_WOOD,
        ),
      ]),
      ...sword(l, r * 0.55, { tilt: 0.6, hilt: DARK, guard: IRON }),
    ];
  },
  salamander: (l) => {
    const r = l.radius;
    const h = l.height;
    const scale: RGB = [1, 0.75, 0.2];
    const belly: RGB = [1, 0.86, 0.45];
    const t0: V3 = [0, -h * 0.25, -r * 0.8];
    const t1: V3 = [0, -h * 0.38, -r * 1.5];
    const t2: V3 = [0, -h * 0.3, -r * 2.2];
    const tip: V3 = [0, -h * 0.12, -r * 2.55];
    return [
      ...eyes(l, [1, 0.9, 0.3], 1, 0.26, 0.45),
      ...pupils(l, 0.26, 0.45, true),
      // Hocico con fosas y boca ancha.
      ball([0, mouthY(l) + r * 0.1, r * 0.72], [r * 1.2, r * 0.6, r * 0.7], 'body'),
      ...[-1, 1].map((s) => ball([s * r * 0.18, mouthY(l) + r * 0.3, r * 1.06], r * 0.08, DARK)),
      mouth(l, 0.8, DARK, -0.02),
      // Panza clara.
      ball([0, -h * 0.08, r * 0.62], [r * 1.25, h * 0.6, r * 0.6], belly),
      // Cola en tres tramos, con la punta en llamas.
      segment('cylinder', t0, t1, r * 0.6, 'body'),
      segment('cylinder', t1, t2, r * 0.42, 'body'),
      segment('cone', t2, tip, r * 0.3, 'body'),
      ball(tip, r * 0.45, [1, 0.55, 0.1], 1),
      segment('cone', tip, add(tip, [0, r * 0.5, 0]), r * 0.3, [1, 0.85, 0.25], 1),
      // Cresta de pinchos por la cabeza y la espalda.
      ...[0.45, 0.3, 0.12, -0.06, -0.22].map((y, i) =>
        segment(
          'cone',
          [0, h * y, -r * (0.85 + i * 0.03)],
          [0, h * y + r * 0.2, -r * (1.3 + i * 0.03)],
          r * 0.22,
          scale,
        ),
      ),
      ...[-1, 1].map((s): ModelPart => ({
        shape: 'box',
        size: [r * 0.6, r * 0.08, r * 0.3],
        at: [s * r * 0.75, h * 0.0, -r * 0.6],
        rot: [0, s * 0.6, 0],
        color: scale,
      })),
      ...arms(l, 'body', { thick: 0.3, handSize: 0.36, claws: DARK }),
      ...bareFeet(l, 'body', DARK),
    ];
  },
  skeleton: (l) => {
    const r = l.radius;
    const h = l.height;
    const shade: RGB = [0.55, 0.52, 0.45];
    const rust: RGB = [0.55, 0.42, 0.32];
    return [
      // Cuencas vacías con una brasa al fondo.
      ...eyes(l, DARK, 0, 0.36, 0.38),
      ...[-1, 1].map((s) => ball([s * r * 0.38, eyeY(l), r * 0.96], r * 0.08, [1, 0.3, 0.2], 1)),
      {
        shape: 'cone',
        size: [r * 0.16, r * 0.22, r * 0.08],
        at: [0, eyeY(l) - r * 0.3, r * 0.97],
        rot: [Math.PI, 0, 0],
        color: DARK,
      },
      // Mandíbula con dientes.
      {
        shape: 'box',
        size: [r * 0.95, r * 0.28, r * 0.5],
        at: [0, mouthY(l) - r * 0.1, r * 0.62],
        color: BONE,
      },
      ...[-0.3, -0.1, 0.1, 0.3].map((x): ModelPart => ({
        shape: 'box',
        size: [r * 0.03, r * 0.2, r * 0.04],
        at: [r * x, mouthY(l) - r * 0.05, r * 0.88],
        color: DARK,
      })),
      // Costillas, esternón, columna y pelvis.
      ...[0.14, 0.04, -0.06, -0.16].map((y, i): ModelPart => ({
        shape: 'torus',
        size: [r * (2.06 - i * 0.08), r * 0.12, 0],
        at: [0, h * y, 0],
        color: shade,
      })),
      {
        shape: 'box',
        size: [r * 0.22, h * 0.32, r * 0.1],
        at: [0, -h * 0.01, r * 1.0],
        color: BONE,
      },
      { shape: 'cylinder', size: [r * 0.3, h * 0.5, r * 0.3], at: [0, 0, -r * 0.95], color: BONE },
      { shape: 'torus', size: [r * 1.8, r * 0.2, 0], at: [0, -h * 0.25, 0], color: BONE },
      ...arms(l, BONE, { thick: 0.2, handSize: 0.34, cuff: shade }),
      ...bareFeet(l, BONE, undefined, 0.42),
      ...sword(l, r * 1.2, { blade: [0.6, 0.6, 0.62], hilt: rust, guard: rust }),
      // Escudo redondo con el color del dueño, borde y umbo.
      ...on('armL', [
        {
          shape: 'cylinder',
          size: [r * 1.0, r * 0.1, r * 1.0],
          at: [-r * 1.2, -h * 0.05, r * 0.3],
          rot: [0, 0, HALF_PI],
          color: 'owner',
        },
        {
          shape: 'torus',
          size: [r * 1.0, r * 0.1, 0],
          at: [-r * 1.2, -h * 0.05, r * 0.3],
          rot: [0, 0, HALF_PI],
          color: rust,
        },
        ball([-r * 1.28, -h * 0.05, r * 0.3], r * 0.24, IRON),
      ]),
    ];
  },
  witch: (l) => {
    const r = l.radius;
    const h = l.height;
    const hat: RGB = [0.16, 0.08, 0.22];
    const skin: RGB = [0.6, 0.7, 0.45];
    const hair: RGB = [0.82, 0.82, 0.86];
    const tipBase: V3 = [0, h / 2 + r * 1.1, -r * 0.25];
    return [
      ...eyes(l, YELLOW_EYE, 0.9),
      ...pupils(l, 0.24, 0.36, true),
      ...brows(l, hair, 0.36, 0.25),
      // Nariz ganchuda con verruga y sonrisa torcida.
      segment(
        'cone',
        [0, eyeY(l) - r * 0.15, r * 0.9],
        [0, eyeY(l) - r * 0.55, r * 1.35],
        r * 0.2,
        skin,
      ),
      ball([r * 0.06, eyeY(l) - r * 0.38, r * 1.12], r * 0.08, [0.4, 0.5, 0.3]),
      {
        shape: 'box',
        size: [r * 0.45, r * 0.06, r * 0.08],
        at: [r * 0.05, mouthY(l) - r * 0.08, r * 0.97],
        rot: [0, 0, 0.2],
        color: DARK,
      },
      // Pelo canoso a los lados.
      ...[-1, 1].map((s) =>
        segment(
          'box',
          [s * r * 0.75, h / 2 - r * 0.4, -r * 0.1],
          [s * r * 0.9, h * 0.12, -r * 0.3],
          [r * 0.3, r * 0.5],
          hair,
        ),
      ),
      // Sombrero de ala ancha, cinta, hebilla y la punta doblada.
      {
        shape: 'cylinder',
        size: [r * 2.7, r * 0.08, r * 2.7],
        at: [0, h / 2 - r * 0.25, 0],
        color: hat,
      },
      segment('cone', [0, h / 2 - r * 0.2, -r * 0.05], tipBase, [r * 1.4, r * 1.4], hat),
      segment(
        'cone',
        add(tipBase, [0, -r * 0.2, r * 0.1]),
        add(tipBase, [0, r * 0.15, -r * 0.55]),
        r * 0.45,
        hat,
      ),
      {
        shape: 'torus',
        size: [r * 1.4, r * 0.1, 0],
        at: [0, h / 2 - r * 0.12, -r * 0.05],
        color: [0.55, 0.15, 0.5],
      },
      {
        shape: 'box',
        size: [r * 0.3, r * 0.26, r * 0.06],
        at: [0, h / 2 - r * 0.12, r * 0.68],
        color: GOLD,
      },
      // Vestido largo con bajo de picos y faja.
      skirt(l, 'body', -0.05, -0.5, 2.6),
      ...[0, 1, 2, 3, 4, 5].map((i): ModelPart => {
        const a = (i / 6) * Math.PI * 2;
        return segment(
          'cone',
          [Math.sin(a) * r * 1.1, -h * 0.42, Math.cos(a) * r * 1.1],
          [Math.sin(a) * r * 1.22, -h * 0.5, Math.cos(a) * r * 1.22],
          r * 0.35,
          hat,
        );
      }),
      ...belt(l, -0.04, [0.55, 0.15, 0.5], GOLD),
      // Frasco de poción al cinto.
      ball([-r * 0.9, -h * 0.14, r * 0.5], r * 0.36, [0.4, 1, 0.4], 0.8),
      segment(
        'cylinder',
        [-r * 0.9, -h * 0.1, r * 0.5],
        [-r * 0.9, -h * 0.02, r * 0.5],
        r * 0.12,
        [0.8, 0.85, 0.9],
      ),
      ...arms(l, 'body', { hand: skin, claws: DARK }),
      // Escoba con atadura.
      ...on('armR', [
        segment(
          'cylinder',
          [r * 1.15, -h * 0.42, r * 0.2],
          [r * 1.15, h * 0.5, r * 0.36],
          r * 0.1,
          WOOD,
        ),
        {
          shape: 'cone',
          size: [r * 0.6, r * 0.75, r * 0.6],
          at: [r * 1.15, -h * 0.47, r * 0.18],
          color: [0.75, 0.6, 0.3],
        },
        {
          shape: 'torus',
          size: [r * 0.35, r * 0.07, 0],
          at: [r * 1.15, -h * 0.36, r * 0.2],
          color: [0.55, 0.15, 0.5],
        },
      ]),
    ];
  },
  vampire: (l) => {
    const r = l.radius;
    const h = l.height;
    const cloak: RGB = [0.15, 0.03, 0.06];
    const hair: RGB = [0.06, 0.05, 0.07];
    return [
      // Cara pálida, pelo negro en pico.
      ball([0, h / 2 - r * 1.0, r * 0.55], [r * 1.45, r * 1.3, r * 0.8], PALE),
      ball([0, h / 2 - r * 0.62, -r * 0.05], [r * 2.08, r * 1.05, r * 2.05], hair),
      segment(
        'cone',
        [0, h / 2 - r * 0.35, r * 0.75],
        [0, eyeY(l) + r * 0.12, r * 0.98],
        [r * 0.4, r * 0.12],
        hair,
      ),
      ...eyes(l, RED_EYE, 1, 0.22),
      ...pupils(l, 0.22, 0.36, true),
      ...brows(l, hair, 0.36, 0.4, 0.3),
      nose(l, PALE, 0.25),
      mouth(l, 0.4, [0.45, 0.05, 0.08]),
      ...fangs(l, 0.12, 0.2),
      // Capa con el forro del color del dueño y cuello alto.
      {
        shape: 'box',
        size: [r * 2.1, h * 0.85, r * 0.14],
        at: [0, -h * 0.05, -r * 1.0],
        color: cloak,
      },
      {
        shape: 'box',
        size: [r * 1.9, h * 0.8, r * 0.05],
        at: [0, -h * 0.05, -r * 0.92],
        color: 'owner',
      },
      ...[-1, 1].map((s): ModelPart => ({
        shape: 'box',
        size: [r * 0.9, r * 0.75, r * 0.1],
        at: [s * r * 0.6, h / 2 - r * 1.25, -r * 0.6],
        rot: [-0.35, s * 0.5, 0],
        color: cloak,
      })),
      // Chaleco con botones, medallón y la gema roja.
      {
        shape: 'box',
        size: [r * 0.9, h * 0.38, r * 0.1],
        at: [0, -h * 0.02, r * 0.97],
        color: [0.3, 0.06, 0.1],
      },
      ...[-0.1, -0.02, 0.06].map((y) => ball([0, h * y - h * 0.08, r * 1.04], r * 0.08, GOLD)),
      {
        shape: 'torus',
        size: [r * 1.1, r * 0.05, 0],
        at: [0, h * 0.18, r * 0.45],
        rot: [1.1, 0, 0],
        color: GOLD,
      },
      ball([0, h * 0.1, r * 1.02], r * 0.24, [1, 0.1, 0.15], 0.9),
      ...arms(l, cloak, { hand: PALE, cuff: [0.92, 0.9, 0.9], handSize: 0.36 }),
      ...boots(l, DARK, DARK, 0.6),
    ];
  },
  darkKnight: (l) => {
    const r = l.radius;
    const h = l.height;
    const plate: RGB = [0.28, 0.3, 0.38];
    const trim: RGB = [0.55, 0.5, 0.35];
    const top = h / 2 + r * 0.2;
    return [
      // Yelmo con cúpula, rendija roja, carrilleras y penacho del color del dueño.
      {
        shape: 'cylinder',
        size: [r * 1.95, r * 1.2, r * 1.95],
        at: [0, h / 2 - r * 0.75, 0],
        color: plate,
      },
      ball([0, h / 2 - r * 0.25, 0], [r * 1.95, r * 0.9, r * 1.95], plate),
      {
        shape: 'box',
        size: [r * 0.12, r * 1.1, r * 0.12],
        at: [0, h / 2 - r * 0.6, r * 1.0],
        color: trim,
      },
      {
        shape: 'box',
        size: [r * 1.1, r * 0.12, r * 0.2],
        at: [0, h / 2 - r * 0.8, r * 0.95],
        color: RED_EYE,
        glow: 1,
      },
      ...[-0.3, 0, 0.3].map((x): ModelPart => ({
        shape: 'box',
        size: [r * 0.06, r * 0.3, r * 0.06],
        at: [r * x, h / 2 - r * 1.15, r * 0.99],
        color: DARK,
      })),
      ...[0, 1, 2].map((i) =>
        segment(
          'cone',
          [0, top - r * 0.1, -r * (0.1 + i * 0.25)],
          [0, top + r * (0.6 - i * 0.12), -r * (0.35 + i * 0.35)],
          [r * 0.26, r * 0.5],
          'owner',
        ),
      ),
      // Peto con el emblema, faldones y cinturón.
      {
        shape: 'box',
        size: [r * 1.5, h * 0.36, r * 0.25],
        at: [0, h * 0.04, r * 0.9],
        color: plate,
      },
      {
        shape: 'box',
        size: [r * 0.5, r * 0.5, r * 0.06],
        at: [0, h * 0.06, r * 1.04],
        rot: [0, 0, Math.PI / 4],
        color: 'owner',
      },
      ...belt(l, -0.15, DARK, trim, 2.1),
      ...[-0.55, 0, 0.55].map((x): ModelPart => ({
        shape: 'box',
        size: [r * 0.5, h * 0.16, r * 0.1],
        at: [r * x, -h * 0.25, r * 0.98],
        color: plate,
      })),
      // Hombreras con ribete.
      ...[-1, 1].flatMap((s): ModelPart[] => [
        ball([s * r * 0.9, h * 0.15, 0], [r * 0.75, r * 0.55, r * 0.75], plate),
        {
          shape: 'torus',
          size: [r * 0.7, r * 0.08, 0],
          at: [s * r * 0.9, h * 0.12, 0],
          color: trim,
        },
      ]),
      ...arms(l, IRON, { thick: 0.38, handSize: 0.44, cuff: plate }),
      ...boots(l, IRON, DARK, 0.65),
      // Escudo del color del dueño con borde y umbo, y espada.
      ...on('armL', [
        {
          shape: 'box',
          size: [r * 0.14, r * 1.25, r * 1.0],
          at: [-r * 1.22, -h * 0.05, r * 0.3],
          color: 'owner',
        },
        {
          shape: 'box',
          size: [r * 0.12, r * 1.35, r * 1.1],
          at: [-r * 1.19, -h * 0.05, r * 0.3],
          color: trim,
        },
        ball([-r * 1.32, -h * 0.05, r * 0.3], r * 0.3, IRON),
      ]),
      ...sword(l, r * 1.5, { guard: trim, hilt: DARK }),
    ];
  },
  // El Arquero bandido: el Bandido con un arco largo en la mano y una aljaba de flechas a la espalda.
  banditArcher: (l) => {
    const r = l.radius;
    const h = l.height;
    const hx = -r * 1.25;
    const hy = -h * 0.02;
    const hz = r * 0.45;
    return [
      ...(CREATURE_BUILDERS['bandit'] as Builder)(l),
      // Arco: tres tramos curvados y la cuerda.
      ...on('armL', [
        segment(
          'cylinder',
          [hx, hy + h * 0.32, hz - r * 0.15],
          [hx, hy + h * 0.12, hz + r * 0.12],
          r * 0.1,
          WOOD,
        ),
        segment(
          'cylinder',
          [hx, hy + h * 0.12, hz + r * 0.12],
          [hx, hy - h * 0.12, hz + r * 0.12],
          r * 0.11,
          WOOD,
        ),
        segment(
          'cylinder',
          [hx, hy - h * 0.12, hz + r * 0.12],
          [hx, hy - h * 0.32, hz - r * 0.15],
          r * 0.1,
          WOOD,
        ),
        segment(
          'cylinder',
          [hx, hy + h * 0.32, hz - r * 0.15],
          [hx, hy - h * 0.32, hz - r * 0.15],
          r * 0.025,
          [0.9, 0.88, 0.8],
        ),
      ]),
      // Aljaba con plumas.
      segment(
        'cylinder',
        [r * 0.55, h * 0.05, -r * 0.95],
        [r * 0.75, h * 0.42, -r * 1.05],
        r * 0.32,
        DARK_WOOD,
      ),
      ...[-0.12, 0, 0.12].map((o) =>
        segment(
          'cone',
          [r * (0.75 + o), h * 0.42, -r * 1.05],
          [r * (0.8 + o), h * 0.55, -r * 1.1],
          r * 0.12,
          [0.85, 0.3, 0.25],
        ),
      ),
    ];
  },
  bandit: (l) => {
    const r = l.radius;
    const h = l.height;
    const hat: RGB = [0.35, 0.22, 0.12];
    const skin: RGB = [0.8, 0.62, 0.45];
    const sack: RGB = [0.75, 0.62, 0.4];
    return [
      ...eyes(l, YELLOW_EYE, 0.8, 0.22),
      ...pupils(l, 0.22),
      ...brows(l, DARK, 0.36, 0.3),
      // Pañuelo del color del dueño con nudo, y sombrero con cinta.
      {
        shape: 'box',
        size: [r * 1.9, r * 0.45, r * 0.3],
        at: [0, mouthY(l), r * 0.82],
        color: 'owner',
      },
      segment(
        'cone',
        [0, mouthY(l), -r * 0.95],
        [0, mouthY(l) - r * 0.5, -r * 1.2],
        [r * 0.4, r * 0.12],
        'owner',
      ),
      {
        shape: 'cylinder',
        size: [r * 2.5, r * 0.08, r * 2.5],
        at: [0, h / 2 - r * 0.2, 0],
        color: hat,
      },
      {
        shape: 'cylinder',
        size: [r * 1.4, r * 0.55, r * 1.4],
        at: [0, h / 2 + r * 0.05, 0],
        color: hat,
      },
      {
        shape: 'cylinder',
        size: [r * 1.45, r * 0.12, r * 1.45],
        at: [0, h / 2 - r * 0.1, 0],
        color: DARK,
      },
      // Saco de botín a la espalda, con nudo y monedas asomando.
      ball([0, h * 0.02, -r * 1.05], [r * 1.2, r * 1.3, r * 0.9], sack),
      ball([0, h * 0.02 + r * 0.7, -r * 1.05], [r * 0.4, r * 0.3, r * 0.4], sack),
      ...(
        [
          [0.25, 0.6],
          [-0.2, 0.55],
        ] as const
      ).map(([x, y]) => ({
        shape: 'cylinder' as const,
        size: [r * 0.24, r * 0.05, r * 0.24] as const,
        at: [r * x, h * 0.02 + r * y, -r * 0.75] as const,
        rot: [0.6, 0, 0] as const,
        color: GOLD,
      })),
      segment(
        'box',
        [-r * 0.8, h * 0.25, r * 0.5],
        [r * 0.8, -h * 0.1, r * 0.6],
        [r * 0.18, r * 0.1],
        LEATHER,
      ),
      // Chaleco y cinturón.
      {
        shape: 'box',
        size: [r * 1.7, h * 0.35, r * 0.12],
        at: [0, h * 0.0, r * 0.94],
        color: [0.3, 0.32, 0.22],
      },
      ...belt(l, -0.16, LEATHER, GOLD),
      ...arms(l, [0.5, 0.35, 0.22], { hand: skin, cuff: LEATHER }),
      ...boots(l, LEATHER, DARK, 0.7),
      ...sword(l, r * 0.8, { hilt: LEATHER }),
    ];
  },
  assassin: (l) => {
    const r = l.radius;
    const h = l.height;
    const cloth: RGB = [0.12, 0.09, 0.16];
    return [
      // Capucha con esclavina, máscara y ojos rojos.
      {
        shape: 'cone',
        size: [r * 2.15, r * 1.6, r * 2.15],
        at: [0, h / 2 - r * 0.05, -r * 0.1],
        color: cloth,
      },
      { shape: 'cylinder', size: [r * 2.5, r * 0.4, r * 2.5], at: [0, h * 0.2, 0], color: cloth },
      {
        shape: 'box',
        size: [r * 1.3, r * 0.5, r * 0.2],
        at: [0, mouthY(l), r * 0.88],
        color: DARK,
      },
      ...eyes(l, RED_EYE, 1, 0.2, 0.3),
      ...pupils(l, 0.2, 0.3, true),
      // Bufanda del color del dueño con la cola al viento.
      {
        shape: 'torus',
        size: [r * 2.0, r * 0.22, 0],
        at: [0, h / 2 - r * 1.45, 0],
        color: 'owner',
      },
      segment(
        'box',
        [r * 0.3, h / 2 - r * 1.5, -r * 0.9],
        [r * 0.6, h * 0.0, -r * 1.4],
        [r * 0.3, r * 0.06],
        'owner',
      ),
      // Correas cruzadas con cuchillos arrojadizos.
      segment(
        'box',
        [-r * 0.9, h * 0.2, r * 0.6],
        [r * 0.9, -h * 0.12, r * 0.6],
        [r * 0.16, r * 0.08],
        LEATHER,
      ),
      segment(
        'box',
        [r * 0.9, h * 0.2, r * 0.6],
        [-r * 0.9, -h * 0.12, r * 0.6],
        [r * 0.16, r * 0.08],
        LEATHER,
      ),
      ...[-0.35, 0, 0.35].map((x) =>
        segment(
          'cone',
          [r * x, h * 0.04 - x * h * 0.1, r * 0.98],
          [r * x, h * 0.04 - x * h * 0.1 + r * 0.35, r * 1.0],
          [r * 0.05, r * 0.14],
          STEEL,
        ),
      ),
      ...belt(l, -0.15, LEATHER, IRON),
      skirt(l, cloth, -0.15, -0.38, 2.25),
      ...arms(l, cloth, { hand: [0.2, 0.16, 0.24], handSize: 0.36, cuff: LEATHER }),
      ...boots(l, DARK, DARK, 0.7),
      // Dos dagas.
      ...sword(l, r * 0.75, { hilt: DARK }),
      ...sword(l, r * 0.75, { hilt: DARK, s: -1 }),
    ];
  },
  fallenAngel: (l) => {
    const r = l.radius;
    const h = l.height;
    const wing: RGB = [0.22, 0.2, 0.26];
    const feather: RGB = [0.32, 0.29, 0.38];
    const hair: RGB = [0.85, 0.85, 0.92];
    const robe: RGB = [0.85, 0.82, 0.92];
    return [
      ...eyes(l, [0.95, 0.95, 1], 1, 0.22),
      ...brows(l, hair, 0.36, 0.2),
      nose(l, PALE, 0.2),
      mouth(l, 0.35, [0.45, 0.4, 0.5]),
      // Melena plateada que cae por la espalda.
      ball([0, h / 2 - r * 0.6, -r * 0.15], [r * 2.08, r * 1.0, r * 2.06], hair),
      segment(
        'box',
        [0, h / 2 - r * 0.7, -r * 0.8],
        [0, h * 0.05, -r * 1.05],
        [r * 1.4, r * 0.3],
        hair,
      ),
      // Alas oscuras: hueso del ala y tres capas de plumas.
      ...[-1, 1].flatMap((s): ModelPart[] => {
        const root: V3 = angelWingRoot(l, s);
        const elbow: V3 = [s * r * 1.5, h * 0.45, -r * 1.2];
        return on(s < 0 ? 'wingL' : 'wingR', [
          segment('cylinder', root, elbow, r * 0.18, wing),
          ...[0, 1, 2].map((i): ModelPart => ({
            shape: 'sphere',
            size: [r * (2.0 - i * 0.35), h * (0.5 - i * 0.08), r * 0.12],
            at: [s * r * (1.25 - i * 0.08), h * (0.2 - i * 0.1), -r * (0.82 + i * 0.07)],
            rot: [0, -s * 0.35, s * (0.45 - i * 0.12)],
            color: i === 1 ? feather : wing,
          })),
        ]);
      }),
      // Aureola rota con esquirlas flotando (giran con ella).
      ...on('halo', [
        {
          shape: 'torus',
          size: [r * 1.3, r * 0.1, 0],
          at: [0, h / 2 + r * 0.3, 0],
          rot: [0.25, 0, 0],
          color: GOLD,
          glow: 0.8,
        },
        ...[-1, 1].map((s): ModelPart => ({
          shape: 'box',
          size: [r * 0.12, r * 0.12, r * 0.12],
          at: [s * r * 0.85, h / 2 + r * 0.55, r * 0.1],
          rot: [0.6, 0.6, 0],
          color: GOLD,
          glow: 0.8,
        })),
      ]),
      // Túnica con ribete y cinturón dorado.
      skirt(l, robe, -0.12, -0.5, 2.4),
      { shape: 'torus', size: [r * 2.2, r * 0.08, 0], at: [0, -h * 0.47, 0], color: GOLD },
      ...belt(l, -0.1, GOLD, [0.6, 0.55, 0.9]),
      segment(
        'box',
        [-r * 0.85, h * 0.22, r * 0.62],
        [r * 0.6, -h * 0.08, r * 0.7],
        [r * 0.25, r * 0.08],
        robe,
      ),
      ...arms(l, robe, { hand: PALE, handSize: 0.38, cuff: GOLD }),
      ...sword(l, r * 1.6, { blade: [0.85, 0.85, 0.95], guard: GOLD, hilt: DARK, glow: 0.35 }),
    ];
  },
  ghost: (l) => {
    const r = l.radius;
    const h = l.height;
    const robe: RGB = [0.62, 0.72, 0.84];
    const shade: RGB = [0.04, 0.05, 0.08];
    const rust: RGB = [0.5, 0.28, 0.16];
    const cloth: RGB = [0.58, 0.6, 0.62];
    const cyan: RGB = [0.35, 0.95, 1];
    const top = h / 2;
    return [
      // Capucha en punta con la cara en sombra y una calavera dentro.
      pointedHat(l, robe, 2.25, 1.5),
      ball([0, top - r * 0.9, r * 0.35], [r * 1.5, r * 1.45, r * 1.1], shade),
      ball([0, top - r * 0.95, r * 0.62], [r * 1.0, r * 1.15, r * 0.7], BONE),
      ...eyes(l, cyan, 1, 0.26, 0.3),
      mouth(l, 0.4, shade, 0.05),
      // Capa por los hombros y túnica rota que se deshace en una cola de humo.
      segment('cone', [0, top - r * 1.6, 0], [0, top - r * 2.6, 0], r * 2.6, robe),
      skirt(l, robe, 0.05, -0.32, 1.8),
      ...[-1, 0, 1].map((s): ModelPart =>
        segment(
          'cone',
          [s * r * 0.45, -h * 0.3, s * r * 0.1],
          [s * r * 0.8, -h * 0.5, -r * 0.35],
          r * 0.55,
          robe,
        ),
      ),
      // Brazos largos y huesudos con garras, grilletes oxidados y cadenas colgando.
      ...arms(l, robe, {
        thick: 0.26,
        drop: r * 0.5,
        hand: PALE,
        handSize: 0.34,
        cuff: rust,
        claws: PALE,
      }),
      ...[-1, 1].flatMap((s): ModelPart[] => {
        const hand = armJoints(l, s, r * 0.5).hand;
        return on(
          s < 0 ? 'armL' : 'armR',
          [0, 1, 2].map((k) => ({
            shape: 'torus' as const,
            size: [r * 0.22, r * 0.06, 0] as const,
            at: [
              hand[0] + s * r * 0.12,
              hand[1] + r * 0.25 - k * r * 0.22,
              hand[2] - r * 0.25,
            ] as const,
            rot: [0, 0, k % 2 ? Math.PI / 2 : 0] as const,
            color: rust,
          })),
        );
      }),
      // Venda gris enrollada en el brazo y cinta del color del dueño al cuello.
      ...[-1, 1].map((s): ModelPart => ({
        shape: 'torus',
        size: [r * 0.5, r * 0.07, 0],
        at: [s * r * 1.05, h * 0.07, 0],
        rot: [0.3, 0, s * 0.5],
        color: cloth,
        bone: s < 0 ? 'armL' : 'armR',
      })),
      { shape: 'torus', size: [r * 1.5, r * 0.12, 0], at: [0, top - r * 1.75, 0], color: 'owner' },
    ];
  },
};

/** Para un tipo sin modelo propio: ojos, manos y pies sobre la cápsula. */
const FALLBACK_BUILDER: Builder = (l) => [...eyes(l, YELLOW_EYE), ...hands(l), ...feet(l)];

/** ¿Tiene esta criatura un modelo propio? */
export const hasCreatureModel = (type: string): boolean => type in CREATURE_BUILDERS;

/** Piezas de una criatura, alrededor de su cápsula (`lookOf`). */
export function creatureParts(type: string): ModelPart[] {
  return (CREATURE_BUILDERS[type] ?? FALLBACK_BUILDER)(lookOf(type));
}

/** Piezas del Imp: cuernos, orejas, ojos con pupilas, sonrisa, brazos, bolsa, cola con punta y pico. El cuerpo es del color de su jugador. */
export function impParts(): ModelPart[] {
  const l: CreatureLook = { color: [0, 0, 0], radius: IMP_RADIUS, height: IMP_HEIGHT };
  const r = IMP_RADIUS;
  const top = IMP_HEIGHT / 2;
  const hand = rightHand(l);
  const dir: V3 = [0, Math.cos(0.4), Math.sin(0.4)];
  const pickTop = add(hand, mul(dir, r * 1.1));
  const tailBase: V3 = [0, -top + r * 0.7, -r * 0.8];
  const tailMid: V3 = [0, -top + r * 0.35, -r * 1.5];
  const tailTip: V3 = [0, -top + r * 0.8, -r * 2.0];
  return [
    ...eyes(l, YELLOW_EYE, 1, 0.3, 0.4),
    ...pupils(l, 0.3, 0.4),
    nose(l, 'owner', 0.3, true),
    {
      shape: 'box',
      size: [r * 0.6, r * 0.08, r * 0.08],
      at: [0, mouthY(l) - r * 0.05, r * 0.97],
      rot: [0, 0, 0],
      color: DARK,
    },
    ...fangs(l, 0.18, 0.18),
    ...[-1, 1].map((s) =>
      segment(
        'cone',
        [s * r * 0.4, top - r * 0.25, 0],
        [s * r * 0.62, top + r * 0.35, -r * 0.1],
        r * 0.28,
        DARK,
      ),
    ),
    ...[-1, 1].map((s): ModelPart => ({
      shape: 'cone',
      size: [r * 0.3, r * 0.8, r * 0.12],
      at: [s * r * 1.1, top - r * 0.75, 0],
      rot: [0, 0, -s * (HALF_PI - 0.3)],
      color: 'owner',
    })),
    // Brazos flacos, cinturón con bolsa.
    ...arms(l, 'owner', { thick: 0.28, handSize: 0.4, claws: DARK }),
    ...belt(l, -0.12, LEATHER, IRON),
    ball([-r * 0.8, -IMP_HEIGHT * 0.2, r * 0.45], [r * 0.4, r * 0.45, r * 0.3], [0.55, 0.4, 0.22]),
    ...bareFeet(l, 'owner', DARK),
    // Mechón despeinado entre los cuernos.
    ...[-0.12, 0.05, 0.18].map((dx, k) =>
      segment(
        'cone',
        [r * dx, top - r * 0.12, -r * 0.1],
        [r * dx * 2.2, top + r * (0.32 + 0.08 * k), -r * 0.35],
        r * 0.16,
        DARK,
      ),
    ),
    // Taparrabos de cuero y rodilleras de trabajo.
    {
      shape: 'box',
      size: [r * 0.55, r * 0.5, r * 0.08],
      at: [0, -IMP_HEIGHT * 0.22, r * 0.92],
      rot: [0.12, 0, 0],
      color: LEATHER,
    },
    ...[-1, 1].map((s) =>
      ball([s * r * 0.4, -top + r * 0.55, r * 0.22], [r * 0.3, r * 0.22, r * 0.2], LEATHER),
    ),
    // Saco de herramientas a la espalda, atado con una correa.
    ball(
      [r * 0.1, IMP_HEIGHT * 0.02, -r * 0.95],
      [r * 0.85, r * 0.95, r * 0.55],
      [0.5, 0.38, 0.22],
    ),
    ball([r * 0.1, IMP_HEIGHT * 0.02 + r * 0.5, -r * 0.95], [r * 0.4, r * 0.18, r * 0.4], LEATHER),
    segment(
      'box',
      [-r * 0.55, top - r * 0.6, r * 0.6],
      [r * 0.6, -IMP_HEIGHT * 0.1, r * 0.75],
      [r * 0.12, r * 0.05],
      LEATHER,
    ),
    // Cola con punta de flecha.
    segment('cylinder', tailBase, tailMid, r * 0.2, DARK),
    segment('cylinder', tailMid, tailTip, r * 0.16, DARK),
    segment('cone', tailTip, add(tailTip, [0, r * 0.35, -r * 0.15]), [r * 0.4, r * 0.12], DARK),
    // Pico de dos puntas.
    ...on('armR', [
      segment('cylinder', add(hand, mul(dir, -r * 0.4)), pickTop, r * 0.14, WOOD),
      segment(
        'cone',
        add(pickTop, [0, 0, -r * 0.05]),
        add(pickTop, [0, -r * 0.2, r * 0.7]),
        r * 0.16,
        IRON,
      ),
      segment(
        'cone',
        add(pickTop, [0, 0, r * 0.05]),
        add(pickTop, [0, -r * 0.2, -r * 0.55]),
        r * 0.14,
        IRON,
      ),
      ball(pickTop, r * 0.2, IRON),
    ]),
  ];
}

export interface TrapModel {
  parts: ModelPart[];
  /** Altura total (para poner encima la barra de vida). */
  height: number;
  /** Losa que se gira para cruzar el pasillo (puertas). */
  crossesCorridor: boolean;
}

/** Cuatro pinchos en cada lado de un bloque de `w` de ancho y `h` de alto, con su base de hierro. */
function sideSpikes(w: number, h: number, color: PartColor): ModelPart[] {
  const out: ModelPart[] = [];
  const len = 0.22;
  const d = w / 2 + len / 2 - 0.03;
  for (const y of [h * 0.3, h * 0.72])
    for (const o of [-w * 0.25, w * 0.25]) {
      const size = [0.1, len, 0.1] as const;
      const base = [0.15, 0.04, 0.15] as const;
      const b = w / 2 + 0.01;
      out.push(
        { shape: 'cone', size, at: [d, y, o], rot: [0, 0, -HALF_PI], color },
        { shape: 'cone', size, at: [-d, y, o], rot: [0, 0, HALF_PI], color },
        { shape: 'cone', size, at: [o, y, d], rot: [HALF_PI, 0, 0], color },
        { shape: 'cone', size, at: [o, y, -d], rot: [-HALF_PI, 0, 0], color },
        { shape: 'cylinder', size: base, at: [b, y, o], rot: [0, 0, -HALF_PI], color: IRON },
        { shape: 'cylinder', size: base, at: [-b, y, o], rot: [0, 0, HALF_PI], color: IRON },
        { shape: 'cylinder', size: base, at: [o, y, b], rot: [HALF_PI, 0, 0], color: IRON },
        { shape: 'cylinder', size: base, at: [o, y, -b], rot: [-HALF_PI, 0, 0], color: IRON },
      );
    }
  return out;
}

/**
 * Bloque de muro: el bloque, tres hiladas de piedra con las juntas verticales al tresbolillo en las cuatro caras,
 * una albardilla arriba y un zócalo abajo.
 */
function wallBlock(joint: RGB): ModelPart[] {
  const parts: ModelPart[] = [
    { shape: 'box', size: [0.96, 0.9, 0.96], at: [0, 0.45, 0], color: 'body' },
    { shape: 'box', size: [1.0, 0.08, 1.0], at: [0, 0.04, 0], color: joint },
    ...[0.3, 0.6].map((y): ModelPart => ({
      shape: 'box',
      size: [0.98, 0.035, 0.98],
      at: [0, y, 0],
      color: joint,
    })),
    { shape: 'box', size: [1.0, 0.06, 1.0], at: [0, 0.92, 0], color: 'body' },
  ];
  // Juntas verticales de cada hilada, desplazadas una de otra.
  const courses: Array<[number, number[]]> = [
    [0.15, [-0.16, 0.24]],
    [0.45, [0.05, -0.32, 0.38]],
    [0.75, [-0.2, 0.18]],
  ];
  for (const [y, offs] of courses)
    for (const o of offs) {
      parts.push(
        { shape: 'box', size: [0.035, 0.29, 0.98], at: [o, y, 0], color: joint },
        { shape: 'box', size: [0.98, 0.29, 0.035], at: [0, y, -o], color: joint },
      );
    }
  return parts;
}

/** Puerta: marco con dintel, hoja de tablones, bandas, bisagras, aldaba y (reforzada) tachuelas. */
function door(frame: RGB, bands: RGB, studs: boolean): ModelPart[] {
  const parts: ModelPart[] = [
    ...[-1, 1].map((s): ModelPart => ({
      shape: 'box',
      size: [0.1, 0.95, 0.28],
      at: [s * 0.45, 0.475, 0],
      color: frame,
    })),
    { shape: 'box', size: [1.04, 0.12, 0.32], at: [0, 0.95, 0], color: frame },
    ...[-1, 1].map((s) => ball([s * 0.45, 0.95, 0], 0.14, frame)),
    { shape: 'box', size: [0.8, 0.86, 0.12], at: [0, 0.45, 0], color: 'body' },
    // Juntas entre tablones.
    ...[-0.2, 0, 0.2].map((x): ModelPart => ({
      shape: 'box',
      size: [0.02, 0.84, 0.13],
      at: [x, 0.45, 0],
      color: DARK,
    })),
    ...[0.22, 0.66].map((y): ModelPart => ({
      shape: 'box',
      size: [0.82, 0.07, 0.15],
      at: [0, y, 0],
      color: bands,
    })),
    // Bisagras y aldaba.
    ...[0.22, 0.66].map((y) => ball([-0.36, y, 0.08], [0.1, 0.1, 0.06], bands)),
    {
      shape: 'torus',
      size: [0.12, 0.025, 0],
      at: [0.25, 0.4, 0.09],
      rot: [HALF_PI, 0, 0],
      color: GOLD,
    },
    ball([0.25, 0.46, 0.08], 0.05, GOLD),
  ];
  if (studs)
    for (const x of [-0.27, 0, 0.27])
      for (const y of [0.22, 0.44, 0.66])
        parts.push(ball([x, y, 0.08], 0.06, STEEL), ball([x, y, -0.08], 0.06, STEEL));
  return parts;
}

const TRAP_MODELS: Readonly<Record<string, () => TrapModel>> = {
  spikeTrap: () => ({
    parts: [
      { shape: 'cylinder', size: [0.72, 0.06, 0.72], at: [0, 0.03, 0], color: IRON },
      { shape: 'torus', size: [0.72, 0.05, 0], at: [0, 0.05, 0], color: [0.3, 0.3, 0.34] },
      ...[0, 1, 2, 3, 4, 5].map((i) => {
        const a = (i / 6) * Math.PI * 2;
        return ball([Math.sin(a) * 0.3, 0.07, Math.cos(a) * 0.3], 0.05, STEEL);
      }),
      ...[
        [0, 0, 0.36],
        [0.2, 0.2, 0.3],
        [-0.2, 0.2, 0.28],
        [0.2, -0.2, 0.28],
        [-0.2, -0.2, 0.3],
        [0, 0.24, 0.22],
        [0, -0.24, 0.22],
        [0.24, 0, 0.22],
        [-0.24, 0, 0.22],
      ].flatMap(([x, z, len]): ModelPart[] => [
        {
          shape: 'cylinder',
          size: [0.09, 0.04, 0.09],
          at: [x!, 0.08, z!],
          color: [0.3, 0.3, 0.34],
        },
        { shape: 'cone', size: [0.1, len!, 0.1], at: [x!, 0.06 + len! / 2, z!], color: 'body' },
      ]),
    ],
    height: 0.45,
    crossesCorridor: false,
  }),
  boulderTrap: () => ({
    parts: [
      // Raíles de madera con traviesas.
      ...[-0.14, 0.14].map((z): ModelPart => ({
        shape: 'box',
        size: [0.9, 0.05, 0.06],
        at: [0, 0.03, z],
        color: WOOD,
      })),
      ...[-0.3, 0, 0.3].map((x): ModelPart => ({
        shape: 'box',
        size: [0.08, 0.03, 0.42],
        at: [x, 0.015, 0],
        color: DARK_WOOD,
      })),
      ball([0, 0.3, 0], [0.56, 0.52, 0.56], 'body'),
      // Bultos y grietas de la roca.
      ...(
        [
          [0.2, 0.42, 0.12, 0.2],
          [-0.18, 0.36, -0.15, 0.18],
          [0.05, 0.5, -0.12, 0.16],
        ] as const
      ).map(([x, y, z, d]) => ball([x, y, z], d, 'body')),
      segment('box', [-0.12, 0.5, 0.2], [0.1, 0.32, 0.27], [0.03, 0.03], DARK),
      segment('box', [0.1, 0.32, 0.27], [0.2, 0.16, 0.22], [0.03, 0.03], DARK),
      ball([0.32, 0.08, 0.22], [0.14, 0.1, 0.14], 'body'),
      ball([-0.3, 0.07, -0.25], [0.1, 0.08, 0.1], 'body'),
    ],
    height: 0.6,
    crossesCorridor: false,
  }),
  crushingWalls: () => ({
    parts: [-1, 1].flatMap((s): ModelPart[] => [
      { shape: 'box', size: [0.12, 0.55, 0.82], at: [s * 0.38, 0.275, 0], color: 'body' },
      { shape: 'box', size: [0.14, 0.06, 0.86], at: [s * 0.38, 0.03, 0], color: DARK },
      { shape: 'box', size: [0.14, 0.06, 0.86], at: [s * 0.38, 0.52, 0], color: IRON },
      ...[-0.3, 0.3].map((z) => ball([s * 0.31, 0.45, z], 0.05, STEEL)),
      ...[-0.25, 0, 0.25].flatMap((z): ModelPart[] =>
        [0.18, 0.36].map((y): ModelPart => ({
          shape: 'cone',
          size: [0.08, 0.16, 0.08],
          at: [s * 0.27, y, z],
          rot: [0, 0, s * HALF_PI],
          color: STEEL,
        })),
      ),
      // Pistón detrás de cada pared.
      {
        shape: 'cylinder',
        size: [0.1, 0.1, 0.1],
        at: [s * 0.48, 0.28, 0],
        rot: [0, 0, HALF_PI],
        color: IRON,
      },
    ]),
    height: 0.6,
    crossesCorridor: false,
  }),
  frostTrap: () => ({
    parts: [
      { shape: 'cylinder', size: [0.6, 0.04, 0.6], at: [0, 0.02, 0], color: [0.85, 0.95, 1] },
      { shape: 'torus', size: [0.6, 0.04, 0], at: [0, 0.04, 0], color: [0.7, 0.85, 0.95] },
      { shape: 'cone', size: [0.2, 0.55, 0.2], at: [0, 0.3, 0], color: 'body', glow: 0.5 },
      ...(
        [
          [0.15, 0.18, 0.05, 0, -0.5, 0.14, 0.36],
          [-0.12, 0.15, -0.1, 0.3, 0.55, 0.12, 0.3],
          [0.02, 0.13, 0.16, 0.5, 0.1, 0.1, 0.26],
          [-0.05, 0.12, -0.18, -0.5, -0.15, 0.1, 0.24],
          [0.2, 0.08, -0.15, -0.3, -0.7, 0.08, 0.18],
        ] as const
      ).map(([x, y, z, rx, rz, d, len]): ModelPart => ({
        shape: 'cone',
        size: [d, len, d],
        at: [x, y, z],
        rot: [rx, 0, rz],
        color: 'body',
        glow: 0.5,
      })),
      // Escarcha alrededor.
      ...[0, 1, 2, 3].map((i) => {
        const a = (i / 4) * Math.PI * 2 + 0.4;
        return ball(
          [Math.sin(a) * 0.24, 0.04, Math.cos(a) * 0.24],
          [0.1, 0.03, 0.1],
          [0.92, 0.97, 1],
        );
      }),
    ],
    height: 0.6,
    crossesCorridor: false,
  }),
  fireTrap: () => ({
    parts: [
      // Brasero de tres patas con su cuenco y las brasas.
      ...[0, 1, 2].map((i) => {
        const a = (i / 3) * Math.PI * 2;
        return segment(
          'cylinder',
          [Math.sin(a) * 0.24, 0, Math.cos(a) * 0.24],
          [Math.sin(a) * 0.14, 0.16, Math.cos(a) * 0.14],
          0.05,
          IRON,
        );
      }),
      { shape: 'cylinder', size: [0.46, 0.14, 0.46], at: [0, 0.2, 0], color: [0.22, 0.2, 0.2] },
      { shape: 'torus', size: [0.48, 0.05, 0], at: [0, 0.27, 0], color: IRON },
      ...[0, 1, 2, 3].map((i) => {
        const a = (i / 4) * Math.PI * 2;
        return ball([Math.sin(a) * 0.1, 0.27, Math.cos(a) * 0.1], 0.1, [1, 0.35, 0.05], 0.8);
      }),
      { shape: 'cone', size: [0.32, 0.36, 0.32], at: [0, 0.44, 0], color: 'body', glow: 0.9 },
      {
        shape: 'cone',
        size: [0.16, 0.24, 0.16],
        at: [0.06, 0.52, 0.04],
        rot: [0.2, 0, -0.3],
        color: 'body',
        glow: 0.9,
      },
      { shape: 'cone', size: [0.16, 0.24, 0.16], at: [0, 0.42, 0], color: [1, 0.9, 0.3], glow: 1 },
    ],
    height: 0.66,
    crossesCorridor: false,
  }),
  lightningTrap: () => ({
    parts: [
      { shape: 'cylinder', size: [0.4, 0.08, 0.4], at: [0, 0.04, 0], color: IRON },
      ...[0, 1, 2, 3].map((i) => {
        const a = (i / 4) * Math.PI * 2 + Math.PI / 4;
        return ball([Math.sin(a) * 0.16, 0.09, Math.cos(a) * 0.16], 0.05, STEEL);
      }),
      { shape: 'cylinder', size: [0.12, 0.5, 0.12], at: [0, 0.3, 0], color: [0.25, 0.25, 0.3] },
      // Bobina de cobre.
      ...[0.18, 0.25, 0.32, 0.39].map((y): ModelPart => ({
        shape: 'torus',
        size: [0.17, 0.035, 0],
        at: [0, y, 0],
        color: [0.8, 0.5, 0.25],
      })),
      { shape: 'torus', size: [0.3, 0.04, 0], at: [0, 0.5, 0], color: STEEL },
      // Púas que reciben el rayo.
      ...[0, 1, 2].map((i) => {
        const a = (i / 3) * Math.PI * 2;
        return segment(
          'cone',
          [Math.sin(a) * 0.12, 0.5, Math.cos(a) * 0.12],
          [Math.sin(a) * 0.2, 0.66, Math.cos(a) * 0.2],
          0.04,
          STEEL,
        );
      }),
      ball([0, 0.62, 0], 0.22, 'body', 1),
    ],
    height: 0.75,
    crossesCorridor: false,
  }),
  arrowTrap: () => ({
    parts: [
      // Peana de piedra con la ballesta encima (cuerpo de madera, arco de acero, cuerda y un virote cargado).
      { shape: 'cylinder', size: [0.5, 0.12, 0.5], at: [0, 0.06, 0], color: [0.34, 0.33, 0.31] },
      { shape: 'torus', size: [0.5, 0.04, 0], at: [0, 0.12, 0], color: IRON },
      { shape: 'cylinder', size: [0.1, 0.2, 0.1], at: [0, 0.22, 0], color: IRON },
      { shape: 'box', size: [0.12, 0.08, 0.6], at: [0, 0.34, 0], color: 'body' },
      { shape: 'box', size: [0.14, 0.03, 0.1], at: [0, 0.39, -0.22], color: DARK_WOOD },
      segment('box', [0, 0.36, 0.22], [0.3, 0.36, 0.12], [0.04, 0.05], STEEL),
      segment('box', [0, 0.36, 0.22], [-0.3, 0.36, 0.12], [0.04, 0.05], STEEL),
      segment('cylinder', [0.3, 0.36, 0.12], [0, 0.37, -0.12], 0.012, [0.85, 0.82, 0.7]),
      segment('cylinder', [-0.3, 0.36, 0.12], [0, 0.37, -0.12], 0.012, [0.85, 0.82, 0.7]),
      segment('cylinder', [0, 0.4, -0.18], [0, 0.4, 0.34], 0.025, DARK_WOOD),
      {
        shape: 'cone',
        size: [0.06, 0.1, 0.06],
        at: [0, 0.4, 0.38],
        rot: [HALF_PI, 0, 0],
        color: STEEL,
      },
      // Aljaba de virotes de repuesto.
      { shape: 'cylinder', size: [0.1, 0.18, 0.1], at: [0.2, 0.21, -0.12], color: DARK_WOOD },
      ...[-0.02, 0.02].map((o) =>
        segment('cylinder', [0.2 + o, 0.28, -0.12 + o], [0.2 + o, 0.36, -0.12 + o], 0.012, WOOD),
      ),
    ],
    height: 0.5,
    crossesCorridor: false,
  }),
  flameThrower: () => ({
    parts: [
      // Depósito de aceite con sus aros, la boquilla de bronce y una llama piloto.
      { shape: 'cylinder', size: [0.42, 0.06, 0.42], at: [0, 0.03, 0], color: IRON },
      { shape: 'cylinder', size: [0.3, 0.34, 0.3], at: [0, 0.23, -0.04], color: [0.3, 0.27, 0.25] },
      ...[0.12, 0.32].map((y): ModelPart => ({
        shape: 'torus',
        size: [0.31, 0.03, 0],
        at: [0, y, -0.04],
        color: [0.7, 0.5, 0.25],
      })),
      ball([0, 0.42, -0.04], [0.3, 0.12, 0.3], [0.3, 0.27, 0.25]),
      segment('cylinder', [0, 0.3, 0.1], [0, 0.34, 0.38], 0.07, [0.72, 0.5, 0.24]),
      {
        shape: 'cone',
        size: [0.13, 0.1, 0.13],
        at: [0, 0.345, 0.42],
        rot: [HALF_PI, 0, 0],
        color: [0.72, 0.5, 0.24],
      },
      {
        shape: 'cone',
        size: [0.08, 0.14, 0.08],
        at: [0, 0.35, 0.5],
        rot: [HALF_PI, 0, 0],
        color: 'body',
        glow: 0.9,
      },
      ball([0, 0.35, 0.46], 0.05, [1, 0.9, 0.3], 1),
      // Manómetro.
      {
        shape: 'cylinder',
        size: [0.08, 0.02, 0.08],
        at: [0.15, 0.3, -0.04],
        rot: [0, 0, HALF_PI],
        color: [0.9, 0.88, 0.8],
      },
    ],
    height: 0.55,
    crossesCorridor: false,
  }),
  glueTrap: () => ({
    parts: [
      // Cuba de madera con aros, rebosando pegamento, y el cañón que lo lanza.
      { shape: 'cylinder', size: [0.4, 0.3, 0.4], at: [0, 0.15, 0], color: WOOD },
      ...[0.06, 0.24].map((y): ModelPart => ({
        shape: 'torus',
        size: [0.41, 0.03, 0],
        at: [0, y, 0],
        color: IRON,
      })),
      { shape: 'cylinder', size: [0.36, 0.04, 0.36], at: [0, 0.3, 0], color: 'body', glow: 0.25 },
      ball([0.17, 0.24, 0.06], [0.08, 0.14, 0.08], 'body', 0.25),
      ball([-0.12, 0.2, -0.15], [0.07, 0.12, 0.07], 'body', 0.25),
      segment('cylinder', [0, 0.32, 0], [0, 0.48, 0.24], 0.09, IRON),
      {
        shape: 'torus',
        size: [0.1, 0.03, 0],
        at: [0, 0.49, 0.25],
        rot: [-0.6, 0, 0],
        color: STEEL,
      },
      ball([0, 0.5, 0.27], 0.06, 'body', 0.3),
      // Charco pegajoso alrededor.
      ball([0.22, 0.01, -0.2], [0.2, 0.02, 0.14], 'body', 0.2),
    ],
    height: 0.55,
    crossesCorridor: false,
  }),
  poisonCloud: () => ({
    parts: [
      // Caldero de hierro sobre tres patas, con el veneno burbujeando y una nube encima.
      ...[0, 1, 2].map((i) => {
        const a = (i / 3) * Math.PI * 2;
        return segment(
          'cylinder',
          [Math.sin(a) * 0.22, 0, Math.cos(a) * 0.22],
          [Math.sin(a) * 0.15, 0.14, Math.cos(a) * 0.15],
          0.04,
          IRON,
        );
      }),
      ball([0, 0.22, 0], [0.42, 0.26, 0.42], [0.18, 0.17, 0.17]),
      { shape: 'torus', size: [0.36, 0.04, 0], at: [0, 0.32, 0], color: IRON },
      { shape: 'cylinder', size: [0.32, 0.03, 0.32], at: [0, 0.32, 0], color: 'body', glow: 0.7 },
      ...(
        [
          [0.07, 0.36, 0.05, 0.06],
          [-0.08, 0.35, -0.04, 0.05],
          [0.02, 0.37, -0.09, 0.04],
        ] as const
      ).map(([x, y, z, d]) => ball([x, y, z], d, 'body', 0.8)),
      ...(
        [
          [0, 0.56, 0, 0.2],
          [0.1, 0.5, 0.06, 0.14],
          [-0.1, 0.52, -0.05, 0.15],
          [0.03, 0.66, -0.04, 0.12],
        ] as const
      ).map(([x, y, z, d]) => ball([x, y, z], d, 'body', 0.45)),
      // Calavera de aviso en el caldero.
      ball([0, 0.22, 0.21], [0.08, 0.08, 0.04], [0.9, 0.88, 0.8]),
    ],
    height: 0.75,
    crossesCorridor: false,
  }),
  basicDoor: () => ({ parts: door(WOOD, IRON, false), height: 1.02, crossesCorridor: true }),
  reinforcedDoor: () => ({ parts: door(IRON, STEEL, true), height: 1.02, crossesCorridor: true }),
  stoneWall: () => ({ parts: wallBlock([0.34, 0.33, 0.31]), height: 0.95, crossesCorridor: false }),
  obsidianWall: () => ({
    parts: [
      ...wallBlock([0.55, 0.25, 0.85]).map((p) => (p.color === 'body' ? p : { ...p, glow: 0.8 })),
      ...(
        [
          [-0.25, -0.15, 0.3],
          [0.2, 0.12, 0.34],
          [0.05, -0.3, 0.2],
          [-0.3, 0.28, 0.18],
        ] as const
      ).map(([x, z, len]): ModelPart => ({
        shape: 'cone',
        size: [0.16, len, 0.16],
        at: [x, 0.95 + len / 2, z],
        color: 'body',
      })),
    ],
    height: 1.2,
    crossesCorridor: false,
  }),
  spikedWall: () => ({
    parts: [...wallBlock([0.18, 0.15, 0.14]), ...sideSpikes(0.96, 0.9, STEEL)],
    height: 0.95,
    crossesCorridor: false,
  }),
};

/** ¿Tiene esta trampa un modelo propio? */
export const hasTrapModel = (type: string): boolean => type in TRAP_MODELS;

/** Modelo de una trampa, puerta o muro (si no tiene, unos pinchos). */
export function trapModelOf(type: string): TrapModel {
  return (TRAP_MODELS[type] ?? (TRAP_MODELS['spikeTrap'] as () => TrapModel))();
}
