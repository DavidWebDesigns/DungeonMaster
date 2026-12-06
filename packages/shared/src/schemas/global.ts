import { z } from 'zod';
import {
  Fraction,
  NonNegativeInt,
  NonNegativeNumber,
  PositiveInt,
  PositiveNumber,
  Seconds,
} from './common';

/** global.json: parámetros de partida (sección 6.1 del plan). */
export const GlobalConfig = z.strictObject({
  tickRate: PositiveInt,
  /** Mapa por defecto (el que se carga junto al resto de datos). */
  map: z.strictObject({ id: z.string().min(1), width: PositiveInt, height: PositiveInt }),
  /** Tamaños de mapa que se pueden elegir al crear una partida; uno de ellos es el mapa por defecto. */
  maps: z.array(z.strictObject({ id: z.string().min(1), name: z.string().min(1) })).min(1),
  players: z.strictObject({
    min: PositiveInt,
    max: PositiveInt,
    /** Qué esquinas (slots del mapa) se usan según el número de jugadores. */
    cornersByPlayerCount: z.record(z.string().regex(/^\d+$/), z.array(NonNegativeInt).min(1)),
  }),
  match: z.strictObject({
    maxMinutes: PositiveNumber,
    countdownSeconds: Seconds,
    endedCloseSeconds: Seconds,
    roomCodeLength: PositiveInt,
  }),
  startingGold: NonNegativeInt,
  mana: z.strictObject({
    max: PositiveInt,
    start: NonNegativeInt,
    regenBasePerSecond: NonNegativeNumber,
    regenPerClaimedTilePerSecond: NonNegativeNumber,
    regenCapPerSecond: PositiveNumber,
  }),
  imps: z.strictObject({
    start: NonNegativeInt,
    max: PositiveInt,
    /**
     * Holgazanería: al terminar una tarea (o entregar oro) un Imp tiene esta probabilidad de quedarse un rato sin coger
     * trabajo (paseando despacio). Una bofetada lo despierta. `chance` 0 = nunca.
     */
    loaf: z.strictObject({
      chance: Fraction,
      minSeconds: Seconds,
      maxSeconds: Seconds,
      /** Fracción de la velocidad normal con la que pasea mientras holgazanea. */
      speedFactor: PositiveNumber,
    }),
    /**
     * Niveles de los Imps: ganan `xpPerWorkSecond` de experiencia por segundo de trabajo; para pasar del nivel N al
     * N+1 necesitan `xpPerLevel` × N. Cada nivel por encima del 1 les da `hpPerLevel` más de vida máxima.
     */
    leveling: z.strictObject({
      maxLevel: PositiveInt,
      hpPerLevel: NonNegativeNumber,
      /** Velocidad al andar y al trabajar (excavar, minar, reclamar, reparar...) que ganan por cada nivel. */
      speedPerLevel: NonNegativeNumber,
      workPerLevel: NonNegativeNumber,
      xpPerWorkSecond: PositiveNumber,
      xpPerLevel: PositiveNumber,
    }),
  }),
  maxCreaturesPerPlayer: PositiveInt,
  heart: z.strictObject({ hp: PositiveInt, size: PositiveInt }),
  roomTileHp: PositiveInt,
  portal: z.strictObject({
    attractIntervalSeconds: PositiveNumber,
  }),
  work: z.strictObject({
    claimSeconds: PositiveNumber,
    enemyClaimSeconds: PositiveNumber,
    enemyClaimBlockRadius: NonNegativeInt,
    reinforceSeconds: PositiveNumber,
    /** Radio (en tiles) en que un Imp ocioso busca suelo sin dueño que reclamar por su cuenta. */
    autoClaimRadius: PositiveInt,
    /** Radio en el que un Imp sin trabajo busca muros de tierra que reforzar (0: no lo hace). */
    autoReinforceRadius: NonNegativeInt,
    /** Vida que un Imp devuelve por segundo a una trampa dañada. */
    trapRepairHpPerSecond: PositiveNumber,
  }),
  connection: z.strictObject({
    reconnectSeconds: Seconds,
    inactivitySurrenderSeconds: Seconds,
    /** Mensajes de red por segundo y por jugador (de cualquier tipo); el exceso se descarta. */
    maxMessagesPerSecond: PositiveInt,
    /** Tamaño máximo de un mensaje del cliente al servidor, en bytes. */
    maxPayloadBytes: PositiveInt,
    /** Salas abiertas a la vez en un servidor (más allá, crear una sala falla). */
    maxRooms: PositiveInt,
  }),
  commands: z.strictObject({
    maxPerSecond: PositiveInt,
    maxTilesPerCommand: PositiveInt,
  }),
  hand: z.strictObject({ capacity: PositiveInt }),
  /**
   * Órdenes a un grupo de criaturas seleccionadas: tras llegar a donde se las mandó, se quedan allí `holdSeconds`
   * (defendiendo el sitio) antes de volver a lo suyo. `maxUnits`: criaturas por orden como mucho.
   */
  orders: z.strictObject({ holdSeconds: PositiveNumber, maxUnits: PositiveInt }),
  slap: z.strictObject({
    cooldownSeconds: Seconds,
    workSpeedBonus: NonNegativeNumber,
    durationSeconds: Seconds,
    /** El Imp abofeteado busca la tarea de más prioridad a esta distancia (en tiles) o menos. */
    taskRadiusTiles: PositiveNumber,
  }),
  /**
   * Veneno (trampa de nube venenosa): la criatura envenenada pierde `maxHpFraction` de su vida máxima cada
   * `intervalSeconds` hasta que duerme en su cama (o un Ángel caído se lo quita).
   */
  poison: z.strictObject({ maxHpFraction: Fraction, intervalSeconds: PositiveNumber }),
  /**
   * Mejora de trampas a nivel 2: pide una sala de cierto nivel (el Taller de nivel 10), cuesta `goldCostFraction` del
   * precio de la trampa y multiplica su vida máxima por `hpMultiplier`.
   */
  /**
   * Pozos de agua y lava: cuántos de cada uno (1 tile, ocultos bajo tierra, uno por cada parte del mapa), a qué
   * distancia mínima de las bases y entre sí, cuánto tarda en inundarse un tile excavado a su lado y cuánto queda
   * aturdido quien estaba en un tile que inunda el agua.
   */
  pools: z.strictObject({
    water: NonNegativeInt,
    lava: NonNegativeInt,
    minDistanceFromBase: PositiveInt,
    minSpacing: PositiveInt,
    floodDelaySeconds: Seconds,
    waterStunSeconds: Seconds,
  }),
  /** Cuando no queda oro en el mapa, cada `intervalSeconds` una tierra al azar se vuelve veta de oro. */
  goldRespawn: z.strictObject({ intervalSeconds: PositiveNumber }),
  /** Poseer: lo que gira por segundo la criatura poseída y su radio para no meterse en los muros. */
  possession: z.strictObject({ turnDegreesPerSecond: PositiveNumber, bodyRadius: PositiveNumber }),
  trapUpgrade: z.strictObject({
    hpMultiplier: PositiveNumber,
    goldCostFraction: NonNegativeNumber,
    requires: z.strictObject({ room: z.string().min(1), minLevel: PositiveInt }),
  }),
  vision: z.strictObject({
    creatureRadius: PositiveNumber,
    heartRadius: PositiveNumber,
    ownTileRadius: NonNegativeNumber,
  }),
  pathfinding: z.strictObject({
    maxPerTickPerPlayer: PositiveInt,
    straightCost: PositiveNumber,
    diagonalCost: PositiveNumber,
  }),
  combat: z.strictObject({
    aggroRadius: PositiveNumber,
    meleeReach: PositiveNumber,
    damageRandomMin: PositiveNumber,
    damageRandomMax: PositiveNumber,
    fleeHpFraction: Fraction,
    /** Una criatura que huyó a su cama vuelve a la acción al recuperar esta fracción de su vida. */
    recoverHpFraction: Fraction,
    /** Distancia (en tiles, al borde del tile) a la que una criatura puede golpear una sala o el Corazón enemigo. */
    structureReach: PositiveNumber,
    /** Segundos que una criatura recuerda a quien la atacó y le da prioridad como objetivo. */
    retaliationSeconds: PositiveNumber,
    /** Fracción del alcance a la que se coloca para atacar (menos de 1: se queda un poco dentro del alcance). */
    standoffFactor: Fraction,
    /**
     * En suelo enemigo, con un tile del Corazón enemigo a esta distancia (en tiles) o menos y sin haber recibido un golpe
     * en los últimos `retaliationSeconds`, la criatura va a por el Corazón antes que a por los defensores.
     */
    heartSiegeRadius: NonNegativeNumber,
    /** Ventana tras un golpe en la que una criatura dormida se considera atacada y se despierta. */
    wakeOnAttackSeconds: PositiveNumber,
  }),
  /**
   * Una criatura derrotada no muere al instante: queda aturdida `seconds` segundos. En ese tiempo un Imp puede llevarla a
   * la Guarida (si es tuya, y se recupera con `reviveHpFraction` de su vida) o a la Cámara de tortura (si es enemiga). Si
   * nadie la salva muere y deja un cadáver, que desaparece solo a los `corpseDecaySeconds` si nadie lo entierra.
   */
  downed: z.strictObject({
    seconds: Seconds,
    reviveHpFraction: Fraction,
    corpseDecaySeconds: PositiveNumber,
  }),
  tiebreak: z.array(z.enum(['heartHpFraction', 'creaturePower', 'gold'])).min(1),
});
export type GlobalConfig = z.infer<typeof GlobalConfig>;
