import { z } from 'zod';
import { Fraction, Id, NonNegativeInt, PositiveInt, PositiveNumber, Seconds } from './common';

/** A qué se puede apuntar un hechizo. */
export const SpellTarget = z.enum(['ownClaimedTile', 'visibleTile', 'ownCreature']);

/** Efectos de hechizo del MVP (sección 6.12). Cada uno con sus propios parámetros. */
export const SpellEffect = z.discriminatedUnion('type', [
  z.strictObject({ type: z.literal('spawnImp') }),
  /** Poseer: el jugador controla a la criatura en primera persona hasta salir (sim/possession.ts). */
  z.strictObject({ type: z.literal('possess') }),
  z.strictObject({ type: z.literal('rallyPoint'), durationSeconds: PositiveNumber }),
  /**
   * Retirada: las criaturas propias a `radius` tiles o menos del punto dejan de combatir y vuelven al Corazón; la
   * retirada acaba al llegar o pasados `durationSeconds`. Cancela la Llamada a las armas en marcha.
   */
  z.strictObject({
    type: z.literal('retreat'),
    radius: PositiveNumber,
    durationSeconds: PositiveNumber,
  }),
  z.strictObject({
    type: z.literal('haste'),
    moveSpeedBonus: PositiveNumber,
    attackSpeedBonus: PositiveNumber,
    durationSeconds: PositiveNumber,
  }),
  z.strictObject({
    type: z.literal('heal'),
    maxHpFraction: Fraction,
    overSeconds: PositiveNumber,
  }),
  /**
   * Temblor: durante `durationSeconds`, las estructuras enemigas (trampas, puertas y muros) en `radius` tiles pierden
   * poco a poco hasta `maxHpFraction` de su vida máxima. No toca salas ni el Corazón.
   */
  z.strictObject({
    type: z.literal('quake'),
    radius: PositiveNumber,
    durationSeconds: PositiveNumber,
    maxHpFraction: Fraction,
  }),
  z.strictObject({
    type: z.literal('areaDamage'),
    damage: PositiveInt,
    radius: PositiveNumber,
    damagesHeart: z.boolean(),
    damagesRooms: z.boolean(),
  }),
]);
export type SpellEffect = z.infer<typeof SpellEffect>;

/** Una entrada de spells.json. */
export const SpellDef = z.strictObject({
  id: Id,
  name: z.string().min(1),
  mana: NonNegativeInt,
  /** Crear Imp: maná extra por cada Imp que ya tiene el jugador (el coste es `mana` + `manaPerImp` × Imps). */
  manaPerImp: NonNegativeInt.optional(),
  cooldownSeconds: Seconds,
  target: SpellTarget,
  effect: SpellEffect,
  /** En MVP-1 todos están disponibles desde el inicio. */
  availableFromStart: z.boolean(),
  /** Pide además una sala de ese tipo con al menos ese nivel (Poseer: Templo de nivel 10). */
  requiresRoomLevel: z.strictObject({ room: Id, minLevel: PositiveInt }).optional(),
});
export type SpellDef = z.infer<typeof SpellDef>;

export const SpellsFile = z.array(SpellDef).min(1);
export type SpellsFile = z.infer<typeof SpellsFile>;
