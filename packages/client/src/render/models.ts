/**
 * Modelos hechos de piezas (hasta que haya .glb): cada criatura, el Imp y cada trampa son una lista de figuras simples
 * (esferas, cajas, cilindros, conos y aros) con su tamaño, posición, giro y color. Es puro y probado; `entitiesView`
 * solo las convierte en mallas.
 *
 * Criaturas e Imp: posiciones relativas al centro del cuerpo (la cápsula de `lookOf`), con la cara hacia +z (el cuerpo
 * se gira hacia donde camina). Trampas, puertas y muros: relativas al centro del tile, con el suelo en y = 0.
 *
 * Giros (Babylon, mano izquierda): `rot.x` positivo inclina +y hacia +z; `rot.z` positivo inclina +y hacia −x (y +x
 * hacia +y). Un cono apunta hacia +y.
 */
import type { RGB } from './palette';
import { lookOf, type CreatureLook } from './creatureStyle';
import { IMP_HEIGHT, IMP_RADIUS } from './scale';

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
}

const HALF_PI = Math.PI / 2;

// Colores comunes.
const BONE: RGB = [0.9, 0.87, 0.78];
const IRON: RGB = [0.45, 0.47, 0.52];
const STEEL: RGB = [0.72, 0.74, 0.8];
const DARK: RGB = [0.08, 0.07, 0.09];
const WOOD: RGB = [0.42, 0.28, 0.15];
const GOLD: RGB = [0.95, 0.78, 0.25];
const YELLOW_EYE: RGB = [1, 0.85, 0.25];
const RED_EYE: RGB = [1, 0.2, 0.15];

/** Dos ojos brillantes en la parte alta de la cara. */
function eyes(l: CreatureLook, color: RGB, glow = 0.9, size = 0.24, spread = 0.36): ModelPart[] {
  const r = l.radius;
  const y = l.height / 2 - r * 0.85;
  return [-1, 1].map((s) => ({
    shape: 'sphere' as const,
    size: [r * size, r * size, r * size * 0.7] as const,
    at: [s * r * spread, y, r * 0.9] as const,
    color,
    glow,
  }));
}

/** Manos a los lados del cuerpo. */
function hands(l: CreatureLook, color: PartColor = 'body', size = 0.42): ModelPart[] {
  const r = l.radius;
  return [-1, 1].map((s) => ({
    shape: 'sphere' as const,
    size: [r * size, r * size, r * size] as const,
    at: [s * r * 1.05, -l.height * 0.05, r * 0.2] as const,
    color,
  }));
}

/** Pies asomando por delante. */
function feet(l: CreatureLook, color: PartColor = DARK): ModelPart[] {
  const r = l.radius;
  return [-1, 1].map((s) => ({
    shape: 'box' as const,
    size: [r * 0.42, r * 0.22, r * 0.6] as const,
    at: [s * r * 0.45, -l.height / 2 + r * 0.1, r * 0.35] as const,
    color,
  }));
}

/** Arma corta (hoja) en la mano derecha. */
function blade(l: CreatureLook, length: number, color: RGB = STEEL): ModelPart[] {
  const r = l.radius;
  return [
    {
      shape: 'box',
      size: [r * 0.12, length, r * 0.3],
      at: [r * 1.12, -l.height * 0.05 + length / 2, r * 0.35],
      rot: [0.35, 0, 0],
      color,
    },
  ];
}

/** Capucha o sombrero puntiagudo. */
function pointedHat(l: CreatureLook, color: PartColor, width = 2.1, tall = 1.1): ModelPart {
  const r = l.radius;
  return {
    shape: 'cone',
    size: [r * width, r * tall, r * width],
    at: [0, l.height / 2 + r * (tall / 2 - 0.35), 0],
    color,
  };
}

type Builder = (l: CreatureLook) => ModelPart[];

const CREATURE_BUILDERS: Readonly<Record<string, Builder>> = {
  goblin: (l) => {
    const r = l.radius;
    return [
      ...eyes(l, YELLOW_EYE),
      ...[-1, 1].map((s): ModelPart => ({
        shape: 'cone',
        size: [r * 0.32, r * 0.9, r * 0.14],
        at: [s * r * 1.15, l.height / 2 - r * 0.8, 0],
        rot: [0, 0, -s * (HALF_PI - 0.35)],
        color: 'body',
      })),
      {
        shape: 'sphere',
        size: [r * 0.3, r * 0.3, r * 0.4],
        at: [0, l.height / 2 - r * 1.2, r * 0.95],
        color: 'body',
      },
      ...hands(l),
      ...feet(l, WOOD),
      ...blade(l, r * 0.9),
    ];
  },
  troll: (l) => {
    const r = l.radius;
    return [
      ...eyes(l, [1, 0.55, 0.15], 0.8, 0.2),
      ...[-1, 1].map((s): ModelPart => ({
        shape: 'cone',
        size: [r * 0.16, r * 0.4, r * 0.16],
        at: [s * r * 0.3, l.height / 2 - r * 1.35, r * 0.92],
        color: BONE,
      })),
      // Hombros anchos y brazos largos.
      ...[-1, 1].map((s): ModelPart => ({
        shape: 'sphere',
        size: [r * 0.75, r * 0.65, r * 0.75],
        at: [s * r * 0.95, l.height * 0.12, 0],
        color: 'body',
      })),
      ...hands(l, 'body', 0.55).map((p) => ({
        ...p,
        at: [p.at[0] * 1.1, -l.height * 0.2, p.at[2]] as const,
      })),
      ...feet(l),
      // Garrote.
      {
        shape: 'cylinder',
        size: [r * 0.22, r * 1.6, r * 0.22],
        at: [r * 1.25, -l.height * 0.05, r * 0.6],
        rot: [0.6, 0, 0],
        color: WOOD,
      },
      {
        shape: 'sphere',
        size: [r * 0.5, r * 0.5, r * 0.5],
        at: [r * 1.25, l.height * 0.12, r * 1.1],
        color: WOOD,
      },
    ];
  },
  warlock: (l) => {
    const r = l.radius;
    return [
      ...eyes(l, [0.8, 0.5, 1], 1, 0.22),
      pointedHat(l, [0.28, 0.18, 0.5], 2.1, 1.3),
      // Bajo de la túnica, más ancho.
      {
        shape: 'cylinder',
        size: [r * 2.3, r * 0.5, r * 2.3],
        at: [0, -l.height / 2 + r * 0.25, 0],
        color: [0.28, 0.18, 0.5],
      },
      ...hands(l, [0.85, 0.75, 0.7]),
      // Bastón con orbe.
      {
        shape: 'cylinder',
        size: [r * 0.12, l.height * 1.05, r * 0.12],
        at: [r * 1.15, 0, r * 0.25],
        color: WOOD,
      },
      {
        shape: 'sphere',
        size: [r * 0.45, r * 0.45, r * 0.45],
        at: [r * 1.15, l.height * 0.55, r * 0.25],
        color: [0.6, 0.4, 1],
        glow: 1,
      },
    ];
  },
  bileDemon: (l) => {
    const r = l.radius;
    return [
      ...eyes(l, RED_EYE, 0.9, 0.2, 0.3),
      // Barriga enorme.
      {
        shape: 'sphere',
        size: [r * 1.7, r * 1.5, r * 1.1],
        at: [0, -l.height * 0.1, r * 0.45],
        color: [0.75, 0.8, 0.35],
      },
      ...[-1, 1].map((s): ModelPart => ({
        shape: 'cone',
        size: [r * 0.22, r * 0.45, r * 0.22],
        at: [s * r * 0.45, l.height / 2 - r * 0.15, r * 0.1],
        rot: [0, 0, -s * 0.5],
        color: BONE,
      })),
      ...hands(l, 'body', 0.5),
      ...[-1, 1].map((s): ModelPart => ({
        shape: 'cylinder',
        size: [r * 0.45, r * 0.4, r * 0.45],
        at: [s * r * 0.5, -l.height / 2 + r * 0.15, r * 0.15],
        color: 'body',
      })),
    ];
  },
  executioner: (l) => {
    const r = l.radius;
    return [
      // Capucha negra con agujeros rojos.
      {
        shape: 'sphere',
        size: [r * 2.05, r * 1.7, r * 2.05],
        at: [0, l.height / 2 - r * 0.85, 0],
        color: DARK,
      },
      ...eyes(l, RED_EYE, 1, 0.24).map((p) => ({
        ...p,
        at: [p.at[0], p.at[1], r * 1.02] as const,
      })),
      // Cinturón.
      {
        shape: 'cylinder',
        size: [r * 2.08, r * 0.18, r * 2.08],
        at: [0, -l.height * 0.08, 0],
        color: WOOD,
      },
      ...hands(l, [0.6, 0.45, 0.4], 0.48),
      ...feet(l),
      // Hacha enorme.
      {
        shape: 'cylinder',
        size: [r * 0.14, l.height * 1.1, r * 0.14],
        at: [r * 1.2, 0, r * 0.3],
        color: WOOD,
      },
      {
        shape: 'box',
        size: [r * 0.1, r * 0.9, r * 0.8],
        at: [r * 1.2, l.height * 0.4, r * 0.7],
        color: STEEL,
      },
    ];
  },
  torturer: (l) => {
    const r = l.radius;
    return [
      ...eyes(l, [1, 0.4, 0.7], 0.9),
      // Máscara.
      {
        shape: 'box',
        size: [r * 1.2, r * 0.35, r * 0.2],
        at: [0, l.height / 2 - r * 0.85, r * 0.92],
        color: IRON,
      },
      // Hombreras con pinchos.
      ...[-1, 1].flatMap((s): ModelPart[] => [
        {
          shape: 'sphere',
          size: [r * 0.7, r * 0.45, r * 0.7],
          at: [s * r * 0.85, l.height * 0.15, 0],
          color: IRON,
        },
        {
          shape: 'cone',
          size: [r * 0.18, r * 0.4, r * 0.18],
          at: [s * r * 0.9, l.height * 0.15 + r * 0.35, 0],
          color: STEEL,
        },
      ]),
      ...hands(l),
      ...feet(l),
      // Látigo enrollado.
      {
        shape: 'torus',
        size: [r * 0.6, r * 0.1, 0],
        at: [-r * 1.1, -l.height * 0.12, r * 0.2],
        rot: [0, 0, HALF_PI],
        color: WOOD,
      },
    ];
  },
  salamander: (l) => {
    const r = l.radius;
    return [
      ...eyes(l, [1, 0.9, 0.3], 1, 0.26, 0.45),
      // Cola hacia atrás con la punta en llamas.
      {
        shape: 'cone',
        size: [r * 0.7, r * 1.9, r * 0.7],
        at: [0, -l.height * 0.28, -r * 1.6],
        rot: [-HALF_PI - 0.25, 0, 0],
        color: 'body',
      },
      {
        shape: 'sphere',
        size: [r * 0.4, r * 0.4, r * 0.4],
        at: [0, -l.height * 0.12, -r * 2.5],
        color: [1, 0.55, 0.1],
        glow: 1,
      },
      // Cresta de pinchos por la espalda.
      ...[0.3, 0.05, -0.2].map((y): ModelPart => ({
        shape: 'cone',
        size: [r * 0.25, r * 0.45, r * 0.25],
        at: [0, l.height * y, -r * 0.95],
        rot: [-HALF_PI + 0.4, 0, 0],
        color: [1, 0.75, 0.2],
      })),
      ...hands(l, 'body', 0.38),
      ...feet(l, 'body'),
    ];
  },
  skeleton: (l) => {
    const r = l.radius;
    return [
      ...eyes(l, DARK, 0, 0.36, 0.38),
      // Costillas.
      ...[0.12, -0.02, -0.16].map((y): ModelPart => ({
        shape: 'torus',
        size: [r * 2.05, r * 0.12, 0],
        at: [0, l.height * y, 0],
        color: [0.55, 0.52, 0.45],
      })),
      ...hands(l, BONE, 0.36),
      ...feet(l, BONE),
      ...blade(l, r * 1.2, [0.6, 0.6, 0.62]),
      // Escudo redondo con el color del dueño.
      {
        shape: 'cylinder',
        size: [r * 1.0, r * 0.1, r * 1.0],
        at: [-r * 1.15, -l.height * 0.02, r * 0.2],
        rot: [0, 0, HALF_PI],
        color: 'owner',
      },
    ];
  },
  witch: (l) => {
    const r = l.radius;
    const hat: RGB = [0.16, 0.08, 0.22];
    return [
      ...eyes(l, YELLOW_EYE, 0.9),
      {
        shape: 'cylinder',
        size: [r * 2.7, r * 0.08, r * 2.7],
        at: [0, l.height / 2 - r * 0.25, 0],
        color: hat,
      },
      {
        shape: 'cone',
        size: [r * 1.4, r * 1.5, r * 1.4],
        at: [0, l.height / 2 + r * 0.5, -r * 0.1],
        rot: [-0.2, 0, 0],
        color: hat,
      },
      {
        shape: 'cone',
        size: [r * 0.2, r * 0.45, r * 0.2],
        at: [0, l.height / 2 - r * 1.15, r * 1.0],
        rot: [HALF_PI - 0.3, 0, 0],
        color: [0.6, 0.7, 0.45],
      },
      ...hands(l, [0.6, 0.7, 0.45]),
      // Escoba.
      {
        shape: 'cylinder',
        size: [r * 0.1, l.height * 1.0, r * 0.1],
        at: [r * 1.15, 0, r * 0.25],
        rot: [0.15, 0, 0],
        color: WOOD,
      },
      {
        shape: 'cone',
        size: [r * 0.55, r * 0.7, r * 0.55],
        at: [r * 1.15, -l.height * 0.48, r * 0.15],
        color: [0.75, 0.6, 0.3],
      },
    ];
  },
  vampire: (l) => {
    const r = l.radius;
    return [
      ...eyes(l, RED_EYE, 1, 0.22),
      // Capa con el forro del color del dueño.
      {
        shape: 'box',
        size: [r * 2.1, l.height * 0.85, r * 0.14],
        at: [0, -l.height * 0.05, -r * 1.0],
        color: [0.15, 0.03, 0.06],
      },
      {
        shape: 'box',
        size: [r * 1.9, l.height * 0.8, r * 0.05],
        at: [0, -l.height * 0.05, -r * 0.92],
        color: 'owner',
      },
      // Cuello alto.
      ...[-1, 1].map((s): ModelPart => ({
        shape: 'box',
        size: [r * 0.9, r * 0.7, r * 0.1],
        at: [s * r * 0.55, l.height / 2 - r * 1.35, -r * 0.6],
        rot: [-0.3, s * 0.5, 0],
        color: [0.15, 0.03, 0.06],
      })),
      ...[-1, 1].map((s): ModelPart => ({
        shape: 'cone',
        size: [r * 0.08, r * 0.2, r * 0.08],
        at: [s * r * 0.14, l.height / 2 - r * 1.3, r * 0.92],
        rot: [Math.PI, 0, 0],
        color: BONE,
      })),
      ...hands(l, [0.92, 0.88, 0.85], 0.36),
      ...feet(l),
    ];
  },
  darkKnight: (l) => {
    const r = l.radius;
    return [
      // Yelmo con rendija roja y penacho.
      {
        shape: 'cylinder',
        size: [r * 1.95, r * 1.2, r * 1.95],
        at: [0, l.height / 2 - r * 0.75, 0],
        color: [0.28, 0.3, 0.38],
      },
      {
        shape: 'box',
        size: [r * 1.1, r * 0.12, r * 0.2],
        at: [0, l.height / 2 - r * 0.8, r * 0.95],
        color: RED_EYE,
        glow: 1,
      },
      {
        shape: 'cone',
        size: [r * 0.3, r * 0.9, r * 0.9],
        at: [0, l.height / 2 + r * 0.2, -r * 0.2],
        rot: [-0.4, 0, 0],
        color: 'owner',
      },
      // Hombreras.
      ...[-1, 1].map((s): ModelPart => ({
        shape: 'sphere',
        size: [r * 0.7, r * 0.5, r * 0.7],
        at: [s * r * 0.9, l.height * 0.15, 0],
        color: [0.28, 0.3, 0.38],
      })),
      ...hands(l, IRON, 0.42),
      ...feet(l, IRON),
      // Escudo del color del dueño y espada.
      {
        shape: 'box',
        size: [r * 0.14, r * 1.2, r * 0.95],
        at: [-r * 1.2, -l.height * 0.05, r * 0.25],
        color: 'owner',
      },
      ...blade(l, r * 1.5),
    ];
  },
  bandit: (l) => {
    const r = l.radius;
    return [
      ...eyes(l, YELLOW_EYE, 0.8, 0.22),
      // Pañuelo del color del dueño sobre la boca y sombrero.
      {
        shape: 'box',
        size: [r * 1.9, r * 0.45, r * 0.3],
        at: [0, l.height / 2 - r * 1.3, r * 0.82],
        color: 'owner',
      },
      {
        shape: 'cylinder',
        size: [r * 2.5, r * 0.08, r * 2.5],
        at: [0, l.height / 2 - r * 0.2, 0],
        color: [0.35, 0.22, 0.12],
      },
      {
        shape: 'cylinder',
        size: [r * 1.4, r * 0.55, r * 1.4],
        at: [0, l.height / 2 + r * 0.05, 0],
        color: [0.35, 0.22, 0.12],
      },
      // Saco de botín a la espalda.
      {
        shape: 'sphere',
        size: [r * 1.2, r * 1.3, r * 0.9],
        at: [0, l.height * 0.02, -r * 1.05],
        color: [0.75, 0.62, 0.4],
      },
      ...hands(l, [0.8, 0.62, 0.45]),
      ...feet(l),
      ...blade(l, r * 0.8),
    ];
  },
  assassin: (l) => {
    const r = l.radius;
    return [
      {
        shape: 'cone',
        size: [r * 2.15, r * 1.6, r * 2.15],
        at: [0, l.height / 2 - r * 0.05, -r * 0.1],
        color: [0.12, 0.09, 0.16],
      },
      ...eyes(l, RED_EYE, 1, 0.2, 0.3),
      // Bufanda del color del dueño.
      {
        shape: 'torus',
        size: [r * 2.0, r * 0.22, 0],
        at: [0, l.height / 2 - r * 1.45, 0],
        color: 'owner',
      },
      ...hands(l, [0.2, 0.16, 0.24], 0.36),
      ...feet(l),
      // Dos dagas.
      ...blade(l, r * 0.75),
      ...blade(l, r * 0.75).map((p) => ({ ...p, at: [-p.at[0], p.at[1], p.at[2]] as const })),
    ];
  },
  fallenAngel: (l) => {
    const r = l.radius;
    return [
      ...eyes(l, [0.95, 0.95, 1], 1, 0.22),
      // Alas oscuras, abiertas hacia arriba.
      ...[-1, 1].map((s): ModelPart => ({
        shape: 'sphere',
        size: [r * 2.0, l.height * 0.5, r * 0.14],
        at: [s * r * 1.25, l.height * 0.2, -r * 0.8],
        rot: [0, -s * 0.35, s * 0.45],
        color: [0.22, 0.2, 0.26],
      })),
      // Aureola rota.
      {
        shape: 'torus',
        size: [r * 1.3, r * 0.1, 0],
        at: [0, l.height / 2 + r * 0.3, 0],
        rot: [0.25, 0, 0],
        color: GOLD,
        glow: 0.8,
      },
      ...hands(l, [0.9, 0.88, 0.95], 0.38),
      ...blade(l, r * 1.6, [0.85, 0.85, 0.95]),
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

/** Piezas del Imp: cuernos, orejas puntiagudas, ojos, cola y pico. El cuerpo es del color de su jugador. */
export function impParts(): ModelPart[] {
  const l: CreatureLook = { color: [0, 0, 0], radius: IMP_RADIUS, height: IMP_HEIGHT };
  const r = IMP_RADIUS;
  const top = IMP_HEIGHT / 2;
  return [
    ...eyes(l, YELLOW_EYE, 1, 0.3, 0.4),
    ...[-1, 1].map((s): ModelPart => ({
      shape: 'cone',
      size: [r * 0.3, r * 0.6, r * 0.3],
      at: [s * r * 0.45, top - r * 0.05, 0],
      rot: [0, 0, -s * 0.4],
      color: DARK,
    })),
    ...[-1, 1].map((s): ModelPart => ({
      shape: 'cone',
      size: [r * 0.3, r * 0.8, r * 0.12],
      at: [s * r * 1.1, top - r * 0.75, 0],
      rot: [0, 0, -s * (HALF_PI - 0.3)],
      color: 'owner',
    })),
    {
      shape: 'cone',
      size: [r * 0.22, r * 1.3, r * 0.22],
      at: [0, -top + r * 0.6, -r * 1.25],
      rot: [-HALF_PI - 0.5, 0, 0],
      color: DARK,
    },
    // Pico.
    {
      shape: 'cylinder',
      size: [r * 0.14, r * 1.6, r * 0.14],
      at: [r * 1.1, -IMP_HEIGHT * 0.05, r * 0.35],
      rot: [0.4, 0, 0],
      color: WOOD,
    },
    {
      shape: 'box',
      size: [r * 0.16, r * 0.18, r * 1.2],
      at: [r * 1.1, IMP_HEIGHT * 0.2, r * 0.7],
      rot: [0.4, 0, 0],
      color: IRON,
    },
  ];
}

export interface TrapModel {
  parts: ModelPart[];
  /** Altura total (para poner encima la barra de vida). */
  height: number;
  /** Losa que se gira para cruzar el pasillo (puertas). */
  crossesCorridor: boolean;
}

/** Cuatro pinchos en cada lado de un bloque de `w` de ancho y `h` de alto. */
function sideSpikes(w: number, h: number, color: PartColor): ModelPart[] {
  const out: ModelPart[] = [];
  const len = 0.22;
  const d = w / 2 + len / 2 - 0.03;
  for (const y of [h * 0.3, h * 0.72])
    for (const o of [-w * 0.25, w * 0.25]) {
      const size = [0.1, len, 0.1] as const;
      out.push(
        { shape: 'cone', size, at: [d, y, o], rot: [0, 0, -HALF_PI], color },
        { shape: 'cone', size, at: [-d, y, o], rot: [0, 0, HALF_PI], color },
        { shape: 'cone', size, at: [o, y, d], rot: [HALF_PI, 0, 0], color },
        { shape: 'cone', size, at: [o, y, -d], rot: [-HALF_PI, 0, 0], color },
      );
    }
  return out;
}

/** Bloque de muro: el bloque y unas juntas más oscuras que dibujan las hiladas de piedra. */
function wallBlock(joint: RGB): ModelPart[] {
  return [
    { shape: 'box', size: [0.96, 0.9, 0.96], at: [0, 0.45, 0], color: 'body' },
    ...[0.3, 0.6].map((y): ModelPart => ({
      shape: 'box',
      size: [0.98, 0.035, 0.98],
      at: [0, y, 0],
      color: joint,
    })),
    { shape: 'box', size: [0.035, 0.3, 0.98], at: [0.15, 0.45, 0], color: joint },
    { shape: 'box', size: [0.98, 0.3, 0.035], at: [0, 0.75, -0.2], color: joint },
    { shape: 'box', size: [1.0, 0.06, 1.0], at: [0, 0.92, 0], color: 'body' },
  ];
}

/** Puerta: dos postes, la hoja y dos bandas. */
function door(frame: RGB, bands: RGB, studs: boolean): ModelPart[] {
  const parts: ModelPart[] = [
    ...[-1, 1].map((s): ModelPart => ({
      shape: 'box',
      size: [0.1, 0.95, 0.28],
      at: [s * 0.45, 0.475, 0],
      color: frame,
    })),
    { shape: 'box', size: [0.1 * 2 + 0.8, 0.1, 0.28], at: [0, 0.95, 0], color: frame },
    { shape: 'box', size: [0.8, 0.86, 0.12], at: [0, 0.45, 0], color: 'body' },
    ...[0.22, 0.66].map((y): ModelPart => ({
      shape: 'box',
      size: [0.82, 0.07, 0.15],
      at: [0, y, 0],
      color: bands,
    })),
    { shape: 'sphere', size: [0.07, 0.07, 0.07], at: [0.25, 0.45, 0.08], color: GOLD },
  ];
  if (studs)
    for (const x of [-0.27, 0, 0.27])
      for (const y of [0.22, 0.66])
        parts.push({ shape: 'sphere', size: [0.06, 0.06, 0.06], at: [x, y, 0.08], color: STEEL });
  return parts;
}

const TRAP_MODELS: Readonly<Record<string, () => TrapModel>> = {
  spikeTrap: () => ({
    parts: [
      { shape: 'cylinder', size: [0.72, 0.06, 0.72], at: [0, 0.03, 0], color: IRON },
      ...[
        [0, 0],
        [0.2, 0.2],
        [-0.2, 0.2],
        [0.2, -0.2],
        [-0.2, -0.2],
      ].map(([x, z]): ModelPart => ({
        shape: 'cone',
        size: [0.12, 0.32, 0.12],
        at: [x!, 0.22, z!],
        color: 'body',
      })),
    ],
    height: 0.4,
    crossesCorridor: false,
  }),
  boulderTrap: () => ({
    parts: [
      { shape: 'box', size: [0.8, 0.05, 0.36], at: [0, 0.025, 0], color: WOOD },
      { shape: 'sphere', size: [0.56, 0.52, 0.56], at: [0, 0.3, 0], color: 'body' },
      { shape: 'sphere', size: [0.14, 0.1, 0.14], at: [0.32, 0.08, 0.2], color: 'body' },
      { shape: 'sphere', size: [0.1, 0.08, 0.1], at: [-0.3, 0.07, -0.22], color: 'body' },
    ],
    height: 0.6,
    crossesCorridor: false,
  }),
  crushingWalls: () => ({
    parts: [-1, 1].flatMap((s): ModelPart[] => [
      { shape: 'box', size: [0.12, 0.55, 0.82], at: [s * 0.38, 0.275, 0], color: 'body' },
      ...[-0.25, 0, 0.25].map((z): ModelPart => ({
        shape: 'cone',
        size: [0.08, 0.16, 0.08],
        at: [s * 0.27, 0.3, z],
        rot: [0, 0, s * HALF_PI],
        color: STEEL,
      })),
    ]),
    height: 0.6,
    crossesCorridor: false,
  }),
  frostTrap: () => ({
    parts: [
      { shape: 'cylinder', size: [0.6, 0.04, 0.6], at: [0, 0.02, 0], color: [0.85, 0.95, 1] },
      { shape: 'cone', size: [0.2, 0.55, 0.2], at: [0, 0.3, 0], color: 'body', glow: 0.5 },
      {
        shape: 'cone',
        size: [0.14, 0.36, 0.14],
        at: [0.15, 0.18, 0.05],
        rot: [0, 0, -0.5],
        color: 'body',
        glow: 0.5,
      },
      {
        shape: 'cone',
        size: [0.12, 0.3, 0.12],
        at: [-0.12, 0.15, -0.1],
        rot: [0.3, 0, 0.55],
        color: 'body',
        glow: 0.5,
      },
    ],
    height: 0.6,
    crossesCorridor: false,
  }),
  fireTrap: () => ({
    parts: [
      { shape: 'cylinder', size: [0.46, 0.26, 0.46], at: [0, 0.13, 0], color: [0.22, 0.2, 0.2] },
      { shape: 'torus', size: [0.48, 0.05, 0], at: [0, 0.26, 0], color: IRON },
      { shape: 'cone', size: [0.32, 0.36, 0.32], at: [0, 0.42, 0], color: 'body', glow: 0.9 },
      { shape: 'cone', size: [0.16, 0.24, 0.16], at: [0, 0.4, 0], color: [1, 0.9, 0.3], glow: 1 },
    ],
    height: 0.62,
    crossesCorridor: false,
  }),
  lightningTrap: () => ({
    parts: [
      { shape: 'cylinder', size: [0.4, 0.08, 0.4], at: [0, 0.04, 0], color: IRON },
      { shape: 'cylinder', size: [0.12, 0.5, 0.12], at: [0, 0.3, 0], color: [0.25, 0.25, 0.3] },
      { shape: 'torus', size: [0.3, 0.04, 0], at: [0, 0.5, 0], color: STEEL },
      { shape: 'sphere', size: [0.22, 0.22, 0.22], at: [0, 0.62, 0], color: 'body', glow: 1 },
    ],
    height: 0.75,
    crossesCorridor: false,
  }),
  basicDoor: () => ({ parts: door(WOOD, IRON, false), height: 1, crossesCorridor: true }),
  reinforcedDoor: () => ({ parts: door(IRON, STEEL, true), height: 1, crossesCorridor: true }),
  stoneWall: () => ({ parts: wallBlock([0.34, 0.33, 0.31]), height: 0.95, crossesCorridor: false }),
  obsidianWall: () => ({
    parts: [
      ...wallBlock([0.55, 0.25, 0.85]).map((p) => (p.color === 'body' ? p : { ...p, glow: 0.8 })),
      ...[-0.25, 0.2].map((x): ModelPart => ({
        shape: 'cone',
        size: [0.16, 0.3, 0.16],
        at: [x, 1.05, x * 0.6],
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
