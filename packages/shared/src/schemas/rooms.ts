import { z } from 'zod';
import { Fraction, Id, NonNegativeInt, PositiveInt, PositiveNumber, Size } from './common';

/**
 * Bono que crece con los tiles de una sala: cada tile da `perTile`; una sala en su nivel máximo da `max`. Varias salas
 * del mismo tipo suman, pero el total nunca pasa de `max`.
 */
export const LevelBonus = z.strictObject({ perTile: PositiveNumber, max: PositiveNumber });
export type LevelBonus = z.infer<typeof LevelBonus>;

/**
 * Una entrada de rooms.json (sección 6.7 del plan).
 * Los campos opcionales son parámetros propios de cada tipo de sala; la validación cruzada
 * (data/validateDataSet.ts) exige los que cada sala del MVP necesita.
 */
export const RoomDef = z.strictObject({
  id: Id,
  name: z.string().min(1),
  modelId: z.string().min(1),
  /** false para Corazón y Portal: vienen en el mapa y no se construyen ni venden. */
  buildable: z.boolean(),
  goldPerTile: NonNegativeInt,
  /** Salas que el jugador debe tener construidas antes de poder construir esta (progresión). */
  requiresRooms: z.array(Id).optional(),
  minSize: Size,
  /**
   * Tiles conectados máximos de una sala de este tipo = su nivel máximo. El tile siguiente abre una sala nueva de
   * nivel 1. Obligatorio en las salas construibles; el Corazón y el Portal no lo llevan.
   */
  maxTiles: PositiveInt.optional(),
  sellRefund: Fraction,
  /** Tesorería: oro que cabe por tile. */
  goldCapacityPerTile: PositiveInt.optional(),
  /** Criadero: un pollo cada N segundos por cada `tilesPerProducer` tiles. */
  chickenIntervalSeconds: PositiveNumber.optional(),
  tilesPerProducer: PositiveInt.optional(),
  maxChickensPerTile: PositiveInt.optional(),
  /**
   * Criadero, cerditos: cada tile de Criadero cría un cerdito cada `pigletIntervalSeconds`; en total, hasta
   * `pigletCapPerMaxCreature` por cada criatura de la población máxima actual. Una criatura que tenga como mucho
   * `pigletEatBelowHpFraction` de su vida se come uno y recupera `pigletHealFraction` de su vida máxima.
   */
  pigletIntervalSeconds: PositiveNumber.optional(),
  pigletCapPerMaxCreature: PositiveNumber.optional(),
  pigletHealFraction: Fraction.optional(),
  pigletEatBelowHpFraction: Fraction.optional(),
  /** Sala de entrenamiento. */
  trainingXpPerSecond: PositiveNumber.optional(),
  /** Experiencia extra al entrenar según el nivel de la sala (fracción por tile; ver LevelBonus). */
  trainingXpBonus: LevelBonus.optional(),
  trainingMaxLevel: PositiveInt.optional(),
  /** Foso de combate: solo entrenan aquí las criaturas de este nivel o más (las de menos, en la Sala de entrenamiento). */
  trainingMinLevel: PositiveInt.optional(),
  /**
   * Biblioteca: las criaturas investigadoras (flag `researcher`: Warlock y Bruja) que investigan ganan
   * `researchXpPerSecond` de experiencia, sin gastar oro, hasta el nivel `researchMaxLevel`.
   */
  researchXpPerSecond: PositiveNumber.optional(),
  researchMaxLevel: PositiveInt.optional(),
  /** Templo: cada criatura que reza en él da `prayManaPerSecond` de maná (sin pasar del máximo). */
  prayManaPerSecond: PositiveNumber.optional(),
  /** Guarida de nivel máximo: camas de más (tres tiles admiten dos criaturas) y Portal más rápido (+25 % de frecuencia). */
  extraBedsAtMaxLevel: PositiveInt.optional(),
  portalSpeedAtMaxLevel: PositiveNumber.optional(),
  trainingGoldPerSecond: NonNegativeInt.optional(),
  tilesPerTrainee: PositiveInt.optional(),
  /** Cementerio: un cadáver enterrado se convierte en Esqueleto del dueño del Cementerio a los `skeletonRiseSeconds`. */
  skeletonRiseSeconds: PositiveNumber.optional(),
  /**
   * Cámara de tortura: una criatura enemiga derrotada que un Imp lleva allí se convierte en aliada con probabilidad
   * `convertChance`; si no, muere y da su sueldo × `deathGoldWages` en oro al dueño de la Cámara.
   */
  convertChance: Fraction.optional(),
  deathGoldWages: PositiveNumber.optional(),
  /** Cámara de tortura: segundos que pasa allí la prisionera antes de convertirse o morir. */
  prisonSeconds: PositiveNumber.optional(),
  /** Prisión: presas que caben por tile (en la Prisión, `prisonSeconds` es lo que tardan en morir de hambre). */
  prisonersPerTile: PositiveNumber.optional(),
  /**
   * Cementerio: cada `summonEveryRisen` Esqueletos levantados por el jugador se invoca además una criatura
   * `summonCreature` (el Vampiro) en el Cementerio.
   */
  summonEveryRisen: PositiveInt.optional(),
  summonCreature: Id.optional(),
  /** Biblioteca: reduce el enfriamiento de los hechizos (fracción, por tile; ver LevelBonus). */
  spellCooldownBonus: LevelBonus.optional(),
  /** Templo: acelera la regeneración de maná (fracción, por tile). */
  manaRegenBonus: LevelBonus.optional(),
  /** Cementerio: maná máximo extra (por tile). */
  manaMaxBonus: LevelBonus.optional(),
  /** Con al menos `minLevel` (tiles conectados), la sala da `amount` de oro cada `seconds` (Tesorería y Casino). */
  goldPulse: z
    .strictObject({ minLevel: PositiveInt, amount: PositiveNumber, seconds: PositiveNumber })
    .optional(),
  /**
   * Casino: las criaturas con sueldo van a gastar parte de lo que cobran y salen divertidas. Un asiento por cada
   * `casinoTilesPerSeat` tiles; la visita dura `casinoStaySeconds`; gastan `casinoSpendFraction` de su sueldo, y la casa
   * (la Tesorería del jugador) se queda `casinoHouseShare` de lo gastado. Al salir, `casinoBonusSeconds` segundos de
   * entrenamiento con `casinoTrainingBonus` más de experiencia (0,5 = +50 %).
   */
  casinoTilesPerSeat: PositiveInt.optional(),
  casinoStaySeconds: PositiveNumber.optional(),
  casinoSpendFraction: Fraction.optional(),
  casinoHouseShare: Fraction.optional(),
  casinoTrainingBonus: PositiveNumber.optional(),
  casinoBonusSeconds: PositiveNumber.optional(),
});
export type RoomDef = z.infer<typeof RoomDef>;

export const RoomsFile = z.array(RoomDef).min(1);
export type RoomsFile = z.infer<typeof RoomsFile>;
