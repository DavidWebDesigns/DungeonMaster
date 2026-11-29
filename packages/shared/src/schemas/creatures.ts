import { z } from 'zod';
import { Id, NonNegativeInt, PositiveInt, PositiveNumber } from './common';

export const JobClass = z.enum(['worker', 'scout', 'fighter', 'thinker']);
export const FightStyle = z.enum(['blitzer', 'blocker', 'flanker', 'support', 'none']);
/** Género gramatical del nombre, para que el consejero hable bien ("un Verdugo", "una Torturadora"). */
export const Gender = z.enum(['m', 'f']);

export const Tier = z.enum(['common', 'elite', 'unique']);

/** Una entrada de creatures.json (secciones 6.8 y 7.1 del plan). */
export const CreatureDef = z.strictObject({
  id: Id,
  name: z.string().min(1),
  modelId: z.string().min(1),
  /** Si no se indica, masculino. */
  gender: Gender.optional(),
  tier: Tier,
  /** Amenaza de 1 a 10 (informativa: ayuda a comparar y a equilibrar criaturas). */
  threat: PositiveNumber.optional(),
  jobClass: JobClass,
  fightStyle: FightStyle,
  base: z.strictObject({
    hp: PositiveInt,
    damage: NonNegativeInt,
    /** Segundos entre golpes. */
    attackInterval: PositiveNumber,
    /** Tiles. Mayor que 1 = ataque a distancia. */
    range: PositiveNumber,
    /** Tiles por segundo. */
    speed: PositiveNumber,
    wage: NonNegativeInt,
    /** Tiles de Guarida que ocupa su cama. 0 = no necesita cama. */
    lairTiles: NonNegativeInt,
  }),
  needs: z.strictObject({
    eats: z.boolean(),
    sleeps: z.boolean(),
    paid: z.boolean(),
    hasMood: z.boolean(),
  }),
  /** null = no llega por el Portal (el Imp se crea con un hechizo). */
  attraction: z
    .strictObject({
      requires: z
        .array(
          z.strictObject({
            room: Id,
            minTiles: PositiveInt.optional(),
            /** Hace falta una sala de ese tipo de al menos este nivel (tiles conectados; el máximo es su `maxTiles`). */
            minLevel: PositiveInt.optional(),
            /**
             * Deja de llegar cuando el jugador tiene una sala de ese tipo de este nivel o más (el Bandido, que con el
             * Casino de nivel 10 da paso al Arquero bandido).
             */
            belowLevel: PositiveInt.optional(),
          }),
        )
        .min(1),
      attractWeight: PositiveNumber,
      /**
       * Cupos: cuántas criaturas vivas de esta especie puede tener el jugador. Sin `slots`, no hay límite.
       * `fromRoom`: 1 cupo por cada `tilesPerSlot` tiles de salas de ese tipo (sumando todas, así una sala de 1 tile no
       * regala cupos). `fromCreature`: 1 cupo por cada `unlockEvery` criaturas vivas de la especie base (por ejemplo, un
       * Troll por cada 10 Goblins).
       */
      slots: z
        .union([
          z.strictObject({ fromRoom: Id, tilesPerSlot: PositiveInt }),
          z.strictObject({ fromCreature: Id, unlockEvery: PositiveInt }),
        ])
        .optional(),
      /** Tope duro de criaturas vivas de esta especie por jugador, con cupos o sin ellos (por ejemplo, un solo Ángel caído). */
      maxPerPlayer: PositiveInt.optional(),
    })
    .nullable(),
  /** Ids de abilities.json de esta criatura (solo las de nivel ≤ progression.maxLevel). */
  abilities: z.array(Id).optional(),
  enemies: z.array(Id),
  flags: z.array(z.string().min(1)),
});
export type CreatureDef = z.infer<typeof CreatureDef>;

export const CreaturesFile = z.array(CreatureDef).min(1);
export type CreaturesFile = z.infer<typeof CreaturesFile>;
