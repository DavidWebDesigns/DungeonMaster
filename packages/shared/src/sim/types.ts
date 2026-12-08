/** Tipos del estado de la simulación. Todo es plano y serializable: sin clases ni referencias a los datos. */
import type { Point, StatusKind } from '../schemas';

export type PlayerId = number;

/** Algo que el jugador lleva en la mano. */
export interface HandItem {
  kind: 'creature' | 'imp';
  id: number;
}

export interface PlayerState {
  id: PlayerId;
  /** Esquina del mapa que ocupa (índice en map.bases). */
  slot: number;
  gold: number;
  mana: number;
  heartHp: number;
  eliminated: boolean;
  /** Tick a partir del cual se puede volver a lanzar cada hechizo. */
  cooldowns: Record<string, number>;
  /** Límite de comandos por segundo. */
  rateSecond: number;
  rateCount: number;
  /** Criaturas e Imps que lleva en la mano, en orden de recogida. */
  hand: HandItem[];
  /** Tick a partir del cual se puede volver a abofetear. */
  slapReadyTick: number;
  /** Punto de Llamada a las armas (tile) y hasta qué tick vale; -1 si no hay. */
  rallyTile: number;
  rallyUntil: number;
  /** Tiles que ha llegado a ver alguna vez (1) o no (0): el terreno visto queda recordado. */
  seen: number[];
  /** Esqueletos que se le han levantado en sus Cementerios (cada cierto número, un Vampiro). */
  skeletonsRaised: number;
  /**
   * Criaturas que ya invocó el Cementerio (Vampiros). Se le deben `floor(skeletonsRaised / summonEveryRisen)`: si al
   * tocarle no hay cama libre, la invocación espera y sale en cuanto la haya (antes se perdía).
   */
  graveSummons: number;
  /** Criatura que posee ahora (0 = ninguna) y lo que manda: [avanzar, de lado, girar], cada uno −1, 0 o 1. */
  possessId: number;
  possessInput: number[];
}

export type TaskKind =
  | 'dig'
  | 'claim'
  | 'reinforce'
  | 'buildTrap'
  | 'repairTrap'
  /** Llevar una criatura derrotada a la Guarida (si es propia) o a la Cámara de tortura (si es enemiga). */
  | 'rescue'
  /** Llevar un cadáver al Cementerio. */
  | 'bury';

export interface Task {
  id: number;
  owner: PlayerId;
  kind: TaskKind;
  /** Índice del tile (y * width + x). */
  tile: number;
  /** Id del Imp que la tiene reservada, 0 si está libre. Una tarea por tile. */
  reservedBy: number;
  /** Versión de mapa en la que se comprobó que no hay ruta. */
  blockedVersion: number;
  /** Creada sola por un Imp ocioso (reclamar suelo cercano), no marcada por el jugador. */
  auto: boolean;
  /** Rescatar o enterrar: id de la criatura derrotada o del cadáver al que se refiere. */
  bodyId?: number;
}

export type ImpMode = 'idle' | 'needPath' | 'moving' | 'working';
/** `loaf`: pasea sin trabajo mientras holgazanea. */
export type ImpGoal = 'none' | 'task' | 'haul' | 'loaf' | 'carry';

export interface Imp {
  id: number;
  owner: PlayerId;
  /** Posición en tiles; el centro del tile (tx, ty) es (tx + 0,5, ty + 0,5). */
  x: number;
  y: number;
  carry: number;
  mode: ImpMode;
  goal: ImpGoal;
  taskId: number;
  /** Tiles que quedan por recorrer (sin incluir el tile actual). */
  path: number[];
  pathVersion: number;
  /** Segundos de trabajo acumulados en la tarea actual. */
  work: number;
  /** Versión de mapa en que no se encontró ruta a la Tesorería. */
  haulBlockedVersion: number;
  /** Versión de mapa en que no se encontró nada que reclamar por su cuenta. */
  autoBlockedVersion: number;
  hp: number;
  /** Está en la mano del jugador. */
  held: boolean;
  /** Hasta qué tick trabaja más rápido por una bofetada (0 = nunca). */
  slapUntil: number;
  /** Lo que lleva en brazos: una criatura derrotada o un cadáver (`none` = nada). */
  carryKind: 'none' | 'creature' | 'corpse';
  carryId: number;
  /** Hasta qué tick holgazanea sin coger trabajo (0 = no holgazanea). Una bofetada lo despierta. */
  loafUntil: number;
  /** Tile al que pasea mientras holgazanea o sin objetivo (-1 = ninguno). */
  loafTile: number;
  /** Hasta qué tick descansa quieto entre dos paseos cuando no tiene nada que hacer. */
  restUntil: number;
  /** Criatura que lo atacó la última vez (0 = nadie) y cuándo. */
  attackedBy: number;
  attackedTick: number;
  /** Nivel (1 a `imps.leveling.maxLevel`) y experiencia dentro del nivel: suben trabajando. */
  level: number;
  xp: number;
  /** Aturdido (lo arrastró una inundación de agua) hasta este tick: no se mueve ni trabaja. */
  stunUntil: number;
}

/** El cuerpo sin vida de una criatura (suyo o ajeno): los Imps lo llevan al Cementerio y, enterrado, se levanta Esqueleto. */
export interface Corpse {
  id: number;
  type: string;
  level: number;
  /** Jugador al que pertenecía la criatura. */
  origin: PlayerId;
  x: number;
  y: number;
  /** Imp que lo lleva en brazos (0 = nadie). */
  carriedBy: number;
  /** Sala del Cementerio donde está enterrado (0 = sin enterrar). */
  buriedIn: number;
  /** Tick en que, ya enterrado, se levanta como Esqueleto. */
  riseAt: number;
  /** Tick en que murió (para que desaparezca solo si nadie lo entierra). */
  born: number;
}

export interface Room {
  id: number;
  type: string;
  owner: PlayerId;
  tiles: number[];
  /** Ticks desde el último intento de atraer (Portal) o de producir pollos (Criadero). */
  timer: number;
  /** Pollos listos para comer (Criadero). */
  stock: number;
  /** Cerditos listos para devorar y curar a una criatura herida (Criadero). */
  piglets: number;
  /** Ticks desde el último cerdito criado (Criadero). */
  pigletTimer: number;
}

/** Qué está haciendo o a dónde va una criatura. */
export type CreatureGoal =
  | 'none'
  | 'portal'
  | 'hatchery'
  /** Va a devorar un cerdito del Criadero para curarse. */
  | 'piglet'
  | 'bed'
  | 'treasury'
  | 'training'
  /** Warlock o Bruja soltada en la Biblioteca: investiga (gana experiencia sin gastar oro). */
  | 'research'
  /** Soltada en el Templo: reza y da maná a su dueño. */
  | 'pray'
  /** Va a gastar parte de su sueldo al Casino y a divertirse. */
  | 'casino'
  | 'wander'
  /** Persigue y ataca a un enemigo. */
  | 'combat'
  /** Va a golpear una sala o el Corazón enemigo. */
  | 'siege'
  /** Huye herida a su cama. */
  | 'flee'
  /** Acude al punto de Llamada a las armas. */
  | 'rally'
  /** Se retira al Corazón (hechizo Retirada) sin combatir. */
  | 'retreat'
  /** Ángel caído: va a quitarle el veneno a una criatura aliada (targetId). */
  | 'dispel'
  /** Va al tile que le mandó el jugador (orden de mover) y lo defiende un rato. */
  | 'order';
export type CreatureMode = 'idle' | 'needPath' | 'moving' | 'acting';

/** Un estado temporal en una criatura (inmovilizada, ralentizada, aturdida, debilitada). */
export interface Status {
  kind: StatusKind;
  /** Tick en que termina. */
  until: number;
  /** Intensidad: ralentizar y debilitar usan un valor negativo (−0,4 = −40 %); atar y aturdir, 0. */
  value: number;
}

/** Una criatura que murió y volverá a la vida en `at` (Vampiro con Cementerio). */
export interface Revive {
  owner: PlayerId;
  type: string;
  /** Nivel con el que vuelve. */
  level: number;
  at: number;
}

/** Una criatura que llegó por el Portal (no incluye a los Imps). */
export interface Creature {
  id: number;
  type: string;
  owner: PlayerId;
  x: number;
  y: number;
  level: number;
  /** Experiencia dentro del nivel actual. */
  xp: number;
  hp: number;
  /** Ánimo de 0 a 100. */
  mood: number;
  /** Hambre y sueño de 0 a 100. */
  hunger: number;
  sleep: number;
  /** Satisfacción por el sueldo, de -1 a +1. */
  wageSat: number;
  /** Tiles de su cama en una Guarida (vacío = sin cama). */
  beds: number[];
  /** Hay día de pago y aún no ha cobrado. */
  payPending: boolean;
  /** Oro del último sueldo cobrado que aún lleva encima (lo gasta en el Casino). */
  purse: number;
  /** Hasta qué tick entrena con el bono de experiencia del Casino (0 = sin bono). */
  funUntil: number;
  /** Oro gastado en la visita actual al Casino. */
  gambled: number;
  goal: CreatureGoal;
  mode: CreatureMode;
  /** Sala a la que va a entrenar. */
  targetRoom: number;
  /** Tile al que va a pasear. */
  wanderTile: number;
  path: number[];
  pathVersion: number;
  /** Segundos de descanso en la cama acumulados. */
  actTimer: number;
  /** Ticks de pausa antes de volver a pasear. */
  pauseTicks: number;
  /** Segundos seguidos en la banda Furioso. */
  furiousSeconds: number;
  /** Banda de ánimo actual (id de mood.json). */
  band: string;
  /** Está en la mano del jugador. */
  held: boolean;
  /** Hasta qué tick dura el empujón de la bofetada. */
  slapUntil: number;
  /** Este segundo ignora sus necesidades y va hacia el Portal (Enfadado). */
  ignoring: boolean;
  /** Por tipo de objetivo: versión de mapa en la que no se encontró ruta. */
  blocked: Record<string, number>;
  /** Hasta qué tick está derrotada y aturdida (0 = no lo está). Con la vida a 0, un Imp puede llevársela. */
  downedUntil: number;
  /** Muerta en el acto (piedra rodante): no queda derrotada, muere y deja cadáver. */
  slain?: boolean;
  /** Imp que la lleva en brazos (0 = nadie). */
  carriedBy: number;
  /** Tile de la puerta enemiga que le corta el paso y que va a atacar hasta romperla (-1 = ninguna). */
  doorTarget: number;
  /** A quién ataca: una criatura, un Imp o un tile de sala (índice) / el Corazón (tile del Corazón). */
  targetKind: 'none' | 'creature' | 'imp' | 'structure';
  targetId: number;
  /** Tick a partir del cual puede volver a golpear. */
  attackReadyTick: number;
  /** Objetivo de asalto: al soltarla con la mano va al enemigo visible más cercano al punto de suelta. */
  assaultKind: 'none' | 'creature' | 'imp' | 'structure';
  assaultId: number;
  /** Orden de mover: tile al que va (-1 o sin definir = ninguna). */
  orderTile?: number;
  /** Tick hasta el que defiende ese tile tras llegar (0 = aún va de camino). */
  orderUntil?: number;
  /**
   * Sala propia en la que la soltó la mano (0 o sin definir = ninguna): hace lo que da esa sala (comer, dormir, jugar,
   * entrenar, investigar o rezar). Comer, dormir y jugar se hacen una vez; entrenar, investigar y rezar siguen mientras
   * se pueda (entre medias come, duerme y cobra). Se olvida al cogerla o al darle otra orden.
   */
  dropRoom?: number;
  /** Acelerada hasta este tick. */
  hasteUntil: number;
  /** En retirada (hechizo Retirada) hasta este tick: vuelve al Corazón sin combatir; 0 = no. */
  retreatUntil: number;
  /** Curación en marcha: ticks que quedan y cuánta vida por tick. */
  healTicksLeft: number;
  healPerTick: number;
  /** Quién la atacó por última vez: tipo, id y tick. */
  attackedByKind: 'none' | 'creature' | 'imp';
  attackedBy: number;
  attackedTick: number;
  /** Estados temporales activos (como mucho uno por tipo, ordenados por tipo). */
  statuses: Status[];
  /** Tick a partir del cual puede volver a usar cada habilidad activa (por id). */
  abilityReady: Record<string, number>;
  /** Ticks seguidos sin moverse (Guardia). */
  stillTicks: number;
  /** Ya se rearmó en esta vida (Rearmarse solo funciona una vez). */
  reassembled: boolean;
  /**
   * Envenenada desde este tick (-1 = no lo está): pierde vida cada cierto tiempo hasta que duerme en su cama o un
   * Ángel caído se lo quita.
   */
  poisonedSince: number;
  /**
   * Prisionera en la Cámara de tortura de este jugador (0 = no lo está). Sigue derrotada hasta `downedUntil`; entonces se
   * convierte en aliada o muere (sim/bodies.ts).
   */
  prisonerOf: PlayerId;
  /** Rumbo en radianes (adelante = (sen, cos)): lo usa la posesión para moverla y para la cámara en primera persona. */
  facing: number;
}

export interface MatchResult {
  /** Jugadores que ganan (varios si hay empate). */
  winners: PlayerId[];
  reason: 'lastStanding' | 'draw' | 'timeout';
  tick: number;
}

/** Una trampa colocada en un tile propio. La construyen los Imps; hasta entonces no se dispara. */
export interface Trap {
  id: number;
  type: string;
  owner: PlayerId;
  tile: number;
  built: boolean;
  /** Tick a partir del cual puede volver a dispararse. */
  readyAt: number;
  /** Vida que le queda (se desgasta al disparar las físicas y la dañan los enemigos una vez revelada). */
  hp: number;
  /** Elementales: usos que le quedan. */
  usesLeft: number;
  /** Se ha disparado alguna vez: desde entonces los rivales la ven (si tienen el tile a la vista) y pueden atacarla. */
  revealed: boolean;
  /** Nivel: 2 si se mejoró con el Taller de nivel 10 (más vida). Sin él, 1. */
  level?: number;
  /** Última criatura enemiga que la golpeó y en qué tick (para contraatacar, `retaliateSeconds`). */
  hitBy?: number;
  hitTick?: number;
}

/** Un tile recién excavado junto a agua o lava que se inundará en `at`. */
export interface Flood {
  tile: number;
  liquid: 'water' | 'lava';
  at: number;
}

/** Un Temblor en marcha: daña poco a poco las estructuras enemigas de un círculo hasta `until`. */
export interface Quake {
  owner: PlayerId;
  x: number;
  y: number;
  radius: number;
  until: number;
  /** Fracción de la vida máxima que quita en cada tick. */
  perTick: number;
}

export interface QueuedCommand {
  playerId: PlayerId;
  cmd: Command;
}

export interface CommandRecord {
  tick: number;
  playerId: PlayerId;
  cmd: Command;
}

export interface MatchState {
  tick: number;
  seed: number;
  /** Estado del generador mulberry32. */
  rng: number;
  /** Sube con cada cambio de terreno, dueño o sala. Las rutas se recalculan si cambia. */
  mapVersion: number;
  width: number;
  height: number;
  /** Índice en data.terrain por tile. */
  terrain: number[];
  /** Dueño por tile (0 = nadie). */
  owner: number[];
  /** Oro que queda en cada veta (0 donde no hay). */
  goldLeft: number[];
  /** Id de la sala que cubre cada tile (0 = ninguna). */
  roomAt: number[];
  /** Cadáveres sin vida (sueltos, en brazos de un Imp o enterrados). */
  corpses: Corpse[];
  nextCorpseId: number;
  /** Dueño de la puerta construida en cada tile (0 = no hay): una puerta solo deja pasar a su dueño (sim/doors.ts). */
  doorAt: number[];
  players: PlayerState[];
  imps: Imp[];
  creatures: Creature[];
  tasks: Task[];
  rooms: Room[];
  traps: Trap[];
  nextTrapId: number;
  /** Temblores en marcha, por orden de lanzamiento. */
  quakes: Quake[];
  /** Pozos de agua o lava sin descubrir (parecen tierra), en orden ascendente de tile. */
  hiddenPools: number[];
  /** Inundaciones pendientes, por orden de excavación. */
  floods: Flood[];
  /** Tick en que aparece la próxima veta de oro (0 = aún queda oro en el mapa). */
  goldRespawnAt: number;
  nextImpId: number;
  nextCreatureId: number;
  /** Tick del próximo día de pago. */
  nextPayTick: number;
  nextTaskId: number;
  nextRoomId: number;
  /** Criaturas muertas que volverán a la vida (Inmortal), por orden de aparición. */
  revives: Revive[];
  /** Daño recibido por cada tile de sala (la sala pierde el tile al llegar a roomTileHp). */
  tileDamage: number[];
  /** La partida sigue en juego o ya terminó. */
  status: 'playing' | 'ended';
  result: MatchResult | null;
  queue: QueuedCommand[];
  /** Todos los comandos que pasaron el límite de ritmo, para reproducir la partida. No entra en el hash. */
  log: CommandRecord[];
}

/* ---------- Comandos (sección 6.6, solo los de la fase 1) ---------- */

export type Command =
  | { type: 'dig'; tiles: Point[] }
  | { type: 'cancelDig'; tiles: Point[] }
  | { type: 'claim'; tiles: Point[] }
  /** `level` es el nivel de muro al que se quiere llegar (1 si falta). */
  | { type: 'reinforce'; tiles: Point[]; level?: number }
  | { type: 'buildRoom'; room: string; rect: { x: number; y: number; w: number; h: number } }
  | { type: 'sellRoom'; tile: Point }
  | { type: 'castSpell'; spell: string; target?: Point; creature?: number }
  | { type: 'surrender' }
  | { type: 'pickUp'; id: number; kind?: 'creature' | 'imp' }
  | { type: 'buildTrap'; trap: string; tile: Point }
  | { type: 'sellTrap'; tile: Point }
  /** Mejora una trampa propia construida a nivel 2 (pide el Taller de nivel 10). */
  | { type: 'upgradeTrap'; tile: Point }
  /** Poseída: avanzar (1) o retroceder (−1), de lado (derecha 1) y girar (derecha 1). */
  | { type: 'possessMove'; forward: number; strafe: number; turn: number }
  /** Poseída: golpe (0) o habilidad activa número `slot`. */
  | { type: 'possessAct'; slot: number }
  | { type: 'unpossess' }
  | { type: 'drop'; tile: Point }
  /** Cancela la Llamada a las armas activa: las criaturas vuelven a lo que hacían. */
  | { type: 'cancelRally' }
  /** Las criaturas propias `ids` van a `tile` y lo defienden un rato. */
  | { type: 'orderMove'; ids: number[]; tile: Point }
  /** Las criaturas propias `ids` atacan a un enemigo visible (criatura, Imp o el tile de una sala, trampa o puerta). */
  | {
      type: 'orderAttack';
      ids: number[];
      target: { kind: 'creature' | 'imp' | 'structure'; id: number };
    }
  | { type: 'slap'; id: number; kind?: 'creature' | 'imp' };

export type ErrorCode =
  | 'NO_GOLD'
  | 'NO_MANA'
  | 'INVALID_TARGET'
  | 'OUT_OF_RANGE'
  | 'COOLDOWN'
  | 'NOT_OWNER'
  | 'RATE_LIMIT'
  /** Se alcanzó un máximo (Imps). [PROPUESTO] */
  | 'LIMIT_REACHED'
  /** Falta construir la sala que pide esa trampa. [PROPUESTO] */
  | 'REQUIRES_ROOM'
  /** La criatura está en combate: el jugador no puede retirarla del mapa. [PROPUESTO] */
  | 'IN_COMBAT'
  /** La unidad está sobre suelo reclamado por otro jugador: no se puede coger. [PROPUESTO] */
  | 'ENEMY_GROUND'
  /** Comando mal formado o no disponible todavía. [PROPUESTO] */
  | 'INVALID_COMMAND';

export type CommandResult = { ok: true; accepted: number } | { ok: false; error: ErrorCode };

/* ---------- Eventos para el cliente (no forman parte del estado) ---------- */

export type SimEvent =
  | { type: 'tileChanged'; tile: number }
  /** Se descubrió un pozo de agua o lava (se excavó a su lado). */
  | { type: 'poolRevealed'; tile: number; liquid: 'water' | 'lava' }
  /** Un tile excavado junto a agua o lava se inundó. */
  | { type: 'tileFlooded'; tile: number; liquid: 'water' | 'lava' }
  /** La lava se tragó a una criatura. */
  | { type: 'creatureBurned'; playerId: PlayerId; creatureId: number; tile: number }
  /** Sin oro en el mapa: apareció una veta nueva. */
  | { type: 'goldAppeared'; tile: number }
  | { type: 'goldDeposited'; playerId: PlayerId; impId: number; amount: number }
  | { type: 'impSpawned'; playerId: PlayerId; impId: number }
  | { type: 'roomBuilt'; playerId: PlayerId; roomId: number }
  | { type: 'roomSold'; playerId: PlayerId; roomId: number }
  | { type: 'commandRejected'; playerId: PlayerId; error: ErrorCode }
  | { type: 'creatureArrived'; playerId: PlayerId; creatureId: number; creature: string }
  /** El Portal no atrajo a nadie: `reason` dice qué falta. */
  | {
      type: 'portalIdle';
      playerId: PlayerId;
      reason: 'noLair' | 'noRoom' | 'noSlots' | 'noLevel' | 'full';
    }
  | { type: 'payday'; tick: number }
  | { type: 'pigletEaten'; playerId: PlayerId; creatureId: number; healed: number }
  | { type: 'rallyCancelled'; playerId: PlayerId }
  /** Una criatura cae derrotada: queda aturdida `seconds` segundos antes de morir. */
  | {
      type: 'creatureDowned';
      playerId: PlayerId;
      creatureId: number;
      x: number;
      y: number;
      seconds: number;
    }
  /** Un Imp deja a una criatura derrotada en la Guarida y se recupera. */
  | { type: 'creatureRescued'; playerId: PlayerId; creatureId: number; x: number; y: number }
  /** Una criatura enemiga derrotada pasa por la Cámara de tortura y se convierte en aliada (`playerId` es su nuevo dueño). */
  | {
      type: 'creatureConverted';
      playerId: PlayerId;
      victimOwner: PlayerId;
      creatureId: number;
      x: number;
      y: number;
    }
  /** Una criatura enemiga derrotada muere en la Cámara de tortura y su dueño actual cobra su oro. */
  | {
      type: 'creatureTortured';
      playerId: PlayerId;
      victimOwner: PlayerId;
      creatureId: number;
      x: number;
      y: number;
      gold: number;
    }
  | { type: 'corpseBuried'; playerId: PlayerId; corpseId: number; x: number; y: number }
  /** Una criatura enemiga derrotada queda prisionera en la Cámara de tortura (`playerId` es el captor). */
  | {
      type: 'creatureImprisoned';
      playerId: PlayerId;
      victimOwner: PlayerId;
      creatureId: number;
      x: number;
      y: number;
      seconds: number;
    }
  /** Tras cierto número de Esqueletos, el Cementerio invoca una criatura (el Vampiro). */
  | { type: 'creatureSummoned'; playerId: PlayerId; creatureId: number; x: number; y: number }
  /** Al Cementerio le toca invocar (`creature`), pero falta una cama libre en la Guarida: espera. */
  | { type: 'summonWaiting'; playerId: PlayerId; creature: string }
  | { type: 'impLevelUp'; playerId: PlayerId; impId: number; level: number; x: number; y: number }
  | { type: 'possessed'; playerId: PlayerId; creatureId: number }
  | { type: 'unpossessed'; playerId: PlayerId; creatureId: number }
  /** Una sala de nivel alto (Tesorería, Casino) da su oro. */
  | { type: 'roomGold'; playerId: PlayerId; roomId: number; amount: number; x: number; y: number }
  | { type: 'skeletonRose'; playerId: PlayerId; creatureId: number; x: number; y: number }
  /** Una criatura con Huesos frágiles cae y estalla: no queda derrotada ni deja cadáver. */
  | { type: 'creatureShattered'; playerId: PlayerId; creatureId: number; x: number; y: number }
  | { type: 'gambled'; playerId: PlayerId; creatureId: number; amount: number }
  | { type: 'paid'; playerId: PlayerId; creatureId: number; amount: number; ok: boolean }
  | { type: 'moodBand'; playerId: PlayerId; creatureId: number; band: string }
  | { type: 'levelUp'; playerId: PlayerId; creatureId: number; level: number }
  | { type: 'creatureLeft'; playerId: PlayerId; creatureId: number }
  | {
      type: 'creatureDied';
      playerId: PlayerId;
      creatureId: number;
      cause: 'starvation' | 'combat' | 'spell' | 'eliminated' | 'tortured' | 'lava';
    }
  | { type: 'impDied'; playerId: PlayerId; impId: number }
  | { type: 'trapPlaced'; playerId: PlayerId; trapId: number; trap: string; tile: number }
  | { type: 'trapBuilt'; playerId: PlayerId; trapId: number; trap: string; tile: number }
  | { type: 'trapTriggered'; playerId: PlayerId; trap: string; x: number; y: number }
  /** La piedra rodante sale de (x, y) y rueda `tiles` tiles en la dirección (dx, dy) hasta chocar con un muro. */
  | {
      type: 'boulderRolled';
      playerId: PlayerId;
      x: number;
      y: number;
      dx: number;
      dy: number;
      tiles: number;
    }
  | { type: 'trapSold'; playerId: PlayerId; trap: string; tile: number }
  | { type: 'trapUpgraded'; playerId: PlayerId; trap: string; tile: number }
  /** Una criatura queda envenenada, o se cura del veneno (durmiendo, o un Ángel caído: `by` es su id; 0 si durmiendo). */
  | { type: 'poisoned'; playerId: PlayerId; creatureId: number; x: number; y: number }
  | {
      type: 'poisonCured';
      playerId: PlayerId;
      creatureId: number;
      by: number;
      x: number;
      y: number;
    }
  /** La trampa desaparece: destruida o, con `spent`, gastada (agotó sus usos). */
  | {
      type: 'trapDestroyed';
      playerId: PlayerId;
      trap: string;
      tile: number;
      x: number;
      y: number;
      spent?: boolean;
    }
  | { type: 'wallBreached'; playerId: PlayerId; tile: number }
  | {
      type: 'hit';
      attackerOwner: PlayerId;
      targetOwner: PlayerId;
      targetKind: 'creature' | 'imp' | 'room' | 'heart' | 'trap';
      damage: number;
      x: number;
      y: number;
    }
  | { type: 'tileDestroyed'; tile: number; owner: PlayerId }
  | { type: 'spellCast'; playerId: PlayerId; spell: string; x: number; y: number }
  | {
      type: 'abilityUsed';
      playerId: PlayerId;
      creatureId: number;
      ability: string;
      x: number;
      y: number;
    }
  | { type: 'eliminated'; playerId: PlayerId }
  | { type: 'gameOver'; result: MatchResult }
  | { type: 'slapped'; playerId: PlayerId; creatureId: number }
  | { type: 'impSlapped'; playerId: PlayerId; impId: number }
  | { type: 'ate'; playerId: PlayerId; creatureId: number };
