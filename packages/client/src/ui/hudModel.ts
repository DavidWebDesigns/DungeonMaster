/**
 * Lo que muestra el HUD, calculado a partir del estado de la simulación. Función pura y probada;
 * los componentes solo lo pintan.
 */
import {
  apparentTerrain,
  createImpCost,
  creatureMaxHp,
  graveSummonsOwed,
  impCount,
  impMaxHp,
  isInCombat,
  pigletCap,
  pigletCount,
  manaRegenPerSecond,
  manaMax,
  manaRegenBonus,
  missingRoomLevel,
  roomBonus,
  spellCooldownReduction,
  maxRoomLevel,
  missingRooms,
  populationOf,
  rulesOf,
  treasuryCapacity,
  type DataSet,
  type MatchState,
} from '@dm/shared';
import type { Tool } from '../input/inputModel';
import { slotKey } from '../input/keymap';
import {
  activityLabel,
  hpFraction,
  impActivityLabel,
  moodIconOf,
  type ImpTaskKind,
} from '../render/creatureStyle';
import type { Notice } from './notices';
import { roomCardSections, type RoomCardSections } from './roomCard';
import { spellHint, trapBenefits } from './catalog';

export interface ToolButton {
  id: string;
  label: string;
  hotkey: string;
  tool: Tool;
  active: boolean;
  hint: string;
  /** Falta algo para usarla (por ejemplo, el Taller de nivel 10 del Reforzar II). */
  locked?: boolean;
}

/** "A", "A y B", "A, B y C". */
function joinNames(names: string[]): string {
  return names.length > 1 ? `${names.slice(0, -1).join(', ')} y ${names.at(-1)}` : (names[0] ?? '');
}

export interface RoomButton {
  id: string;
  name: string;
  hotkey: string;
  costPerTile: number;
  /** Cuánto sube el precio cada tile extra de la misma sala (20 = +20 %). */
  growthPercent: number;
  /** Coste de la sala más pequeña posible. */
  minCost: number;
  minSize: string;
  /** Tiles máximos por sala (su nivel máximo). */
  maxTiles: number;
  affordable: boolean;
  /** Nombres de las salas que faltan por construir antes de poder construir esta (vacío si ninguna). */
  requires: string;
  /** Ya se cumplen sus requisitos de salas. */
  available: boolean;
  active: boolean;
  /** Su tarjeta al pasar el cursor: qué hace, qué gana con nivel y a quién atrae. */
  card: RoomCardSections;
}

export interface TrapButton {
  id: string;
  name: string;
  hotkey: string;
  cost: number;
  /** Nombre de la sala que hay que tener construida para colocarla. */
  requires: string;
  /** El jugador ya tiene esa sala. */
  available: boolean;
  affordable: boolean;
  active: boolean;
  /** Lo que hace, para su tarjeta al pasar el cursor. */
  benefits: string[];
}

export interface SpellButton {
  id: string;
  name: string;
  hotkey: string;
  /** A qué se apunta: un tile o una criatura propia. */
  target: 'tile' | 'creature';
  hint: string;
  cost: number;
  affordable: boolean;
  /** Segundos que faltan para poder volver a lanzarlo (0 si está listo). */
  cooldownLeft: number;
  active: boolean;
  /** Falta la sala de cierto nivel que pide (Poseer: Templo de nivel 10): texto de lo que falta, o vacío. */
  requires: string;
}

export interface CreatureRow {
  id: number;
  name: string;
  level: number;
  band: string;
  bandName: string;
  glyph: string;
  mood: number;
  hp: number;
  hpFraction: number;
  activity: string;
  held: boolean;
  /** Está en combate: no se puede retirar del mapa. */
  inCombat: boolean;
  /** Derrotada y aturdida: segundos que le quedan antes de morir (`null` si no lo está). */
  downedSeconds: number | null;
  /** Lo que le pasa, como iconos (hambrienta, sin cobrar, enfadada, herida, envenenada), con su texto. */
  needs: ReadonlyArray<{ icon: string; label: string }>;
  /** Cuánto necesita que la atiendas (más, antes en la lista): derrotada 4, muy herida 3, en combate o enfadada 2... */
  urgency: number;
}

/** Un Imp propio en la lista del HUD (pestaña Imps). */
export interface ImpRow {
  id: number;
  /** Qué hace: su tarea, si holgazanea, si lleva oro... */
  activity: string;
  hp: number;
  hpFraction: number;
  held: boolean;
  loafing: boolean;
  /** Oro que lleva encima (0 si nada). */
  carry: number;
  /** Nivel (sube trabajando). */
  level: number;
}

export interface GameOverInfo {
  outcome: 'victory' | 'defeat' | 'draw';
  title: string;
  detail: string;
}

export interface HudModel {
  gold: number;
  goldCapacity: number;
  goldFull: boolean;
  mana: number;
  manaMax: number;
  manaRegen: number;
  /** Vida del Corazón de la mazmorra (barra roja arriba). */
  heartHp: number;
  heartMaxHp: number;
  /** De dónde sale el maná por segundo (tooltip de la barra). */
  manaHint: string;
  imps: number;
  impsMax: number;
  /** Imps propios que holgazanean ahora (sin hacer nada hasta que se les abofetee). */
  impsLoafing: number;
  /** Criaturas vivas y máximo actual (camas, Portal y tope global). */
  population: { count: number; max: number; full: boolean; hint: string };
  /** Cerditos de los Criaderos (`null` si no tienes Criadero). */
  piglets: { count: number; cap: number; hint: string } | null;
  clock: string;
  /** Órdenes a los Imps (menú R): excavar, reclamar, quitar marcas, vender. */
  tools: ToolButton[];
  /** Refuerzos de muro (nivel 1 y 2), al principio del grupo Estructuras. */
  walls: ToolButton[];
  rooms: RoomButton[];
  traps: TrapButton[];
  /** Puertas (se construyen como trampas pero no se disparan). */
  doors: TrapButton[];
  spells: SpellButton[];
  creatures: CreatureRow[];
  /** Si no hay criaturas, por qué y qué hacer (null si las hay). */
  creaturesEmptyHint: string | null;
  /** Imps propios con su estado y su tarea (pestaña Imps de la lista). */
  impList: ImpRow[];
  /** Resultado de la partida si ya terminó, desde el punto de vista del jugador local. */
  gameOver: GameOverInfo | null;
  /** Se puede mostrar el botón de rendirse (hay rival y la partida sigue). */
  canSurrender: boolean;
  /** Criaturas en la mano y su capacidad. */
  hand: { count: number; capacity: number };
  /** Segundos que faltan para el próximo día de pago. */
  payday: number;
  /** Llamada a las armas en marcha: segundos que le quedan (`null` si no hay). */
  rally: { secondsLeft: number } | null;
  notices: string[];
}

/** Cuánto dura un aviso en pantalla, en segundos de juego, y cuántos se ven a la vez. */
export const NOTICE_SECONDS = 5;
export const NOTICES_VISIBLE = 3;

const sameTool = (a: Tool, b: Tool) => JSON.stringify(a) === JSON.stringify(b);

/** Texto de fin de partida para el jugador local. */
export function gameOverInfo(
  state: MatchState,
  playerId: number,
  tickRate: number,
): GameOverInfo | null {
  const r = state.result;
  if (!r) return null;
  const minutes = formatClock(r.tick, tickRate);
  if (r.winners.length > 1) {
    return {
      outcome: 'draw',
      title: 'Empate',
      detail: `La partida terminó en empate a los ${minutes}.`,
    };
  }
  if (r.winners[0] === playerId) {
    const how =
      r.reason === 'timeout'
        ? 'Ganaste por desempate al agotarse el tiempo.'
        : 'Eres el último Corazón en pie.';
    return { outcome: 'victory', title: '¡Victoria!', detail: `${how} Duración: ${minutes}.` };
  }
  return {
    outcome: 'defeat',
    title: 'Derrota',
    detail: `Tu Corazón ha caído. Duración: ${minutes}.`,
  };
}

export function formatClock(tick: number, tickRate: number): string {
  const total = Math.floor(tick / tickRate);
  const m = Math.floor(total / 60);
  const s = total % 60;
  return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
}

const pct = (f: number) => `${Math.round(f * 1000) / 10}`.replace('.', ',');

/** "Maná por segundo 12,1 (Templo +7,5 %). Máximo 1.800 (Cementerio +300). Hechizos −6 % de espera (Biblioteca)." */
function manaHint(state: MatchState, rules: ReturnType<typeof rulesOf>, playerId: number): string {
  const regen = manaRegenPerSecond(state, rules, playerId);
  const temple = manaRegenBonus(state, rules, playerId);
  const graveyard = roomBonus(state, rules, playerId, 'graveyard', 'manaMaxBonus');
  const library = spellCooldownReduction(state, rules, playerId);
  const parts = [
    `Maná por segundo: ${regen.toFixed(1)}${temple > 0 ? ` (Templo +${pct(temple)} %)` : ''}.`,
    `Máximo: ${manaMax(state, rules, playerId).toLocaleString('es')}${
      graveyard > 0 ? ` (Cementerio +${graveyard.toLocaleString('es')})` : ''
    }.`,
  ];
  if (library > 0) parts.push(`Hechizos −${pct(library)} % de espera (Biblioteca).`);
  return parts.join(' ');
}

/** Cerditos para el HUD: cuántos hay, el tope y qué hacen. */
function pigletsModel(
  state: MatchState,
  rules: ReturnType<typeof rulesOf>,
  playerId: number,
): HudModel['piglets'] {
  const def = rules.roomDefs['hatchery'];
  if (
    !def?.pigletIntervalSeconds ||
    !state.rooms.some((r) => r.owner === playerId && r.type === 'hatchery')
  )
    return null;
  const heal = Math.round((def.pigletHealFraction ?? 0) * 100);
  const below = Math.round((def.pigletEatBelowHpFraction ?? 0) * 100);
  return {
    count: pigletCount(state, playerId),
    cap: pigletCap(state, rules, playerId),
    hint: `Cerditos alados del Criadero: cada tile cría uno cada ${def.pigletIntervalSeconds} s (hasta ${def.pigletCapPerMaxCreature} por criatura de la población máxima). Una criatura con menos del ${below} % de vida se come uno y recupera el ${heal} % de su vida máxima.`,
  };
}

/** Población para el HUD: "6/9" y de dónde sale el máximo. */
export function populationModel(
  state: MatchState,
  rules: ReturnType<typeof rulesOf>,
  playerId: number,
): HudModel['population'] {
  const p = populationOf(state, rules, playerId);
  const parts = [`camas de Guarida ${p.beds}`, `libres ${p.freeBeds}`, `tope ${p.globalCap}`];
  const limit =
    p.max < p.globalCap
      ? 'El máximo son las camas de Guarida: construye más Guarida para que el Portal invoque más.'
      : 'Limita el tope global.';
  return {
    count: p.count,
    max: p.max,
    full: p.count >= p.max,
    hint: `Criaturas ${p.count} de ${p.max} (${parts.join(' · ')}). ${limit}`,
  };
}

export function buildHudModel(
  state: MatchState,
  data: DataSet,
  playerId: number,
  tool: Tool,
  notices: readonly Notice[],
): HudModel {
  const rules = rulesOf(data);
  const player = state.players.find((p) => p.id === playerId);
  if (!player) throw new Error(`No existe el jugador ${playerId}`);
  const capacity = treasuryCapacity(state, rules, playerId);

  // Datos de los muros reforzados (tiempos y requisito), para no escribir números en los textos.
  const wall1 = data.terrain.find((t) => t.wallLevel === 1) ?? { digSeconds: 0 };
  const wall2 = data.terrain.find((t) => t.wallLevel === 2);
  const wall2Need = data.terrain.find((t) => t.becomesOnReinforce === wall2?.id)?.reinforceRequires;
  const wall2Name = data.rooms.find((r) => r.id === wall2Need?.room)?.name ?? '';
  const wall2Locked =
    wall2Need !== undefined && maxRoomLevel(state, playerId, wall2Need.room) < wall2Need.minLevel;
  const wall2Req = wall2Need ? `${wall2Name} de nivel ${wall2Need.minLevel}` : '';
  // Mejorar trampas: pide el Taller de cierto nivel.
  const up = data.global.trapUpgrade;
  const upgradeLocked = maxRoomLevel(state, playerId, up.requires.room) < up.requires.minLevel;
  const upgradeReq = `${data.rooms.find((r) => r.id === up.requires.room)?.name ?? up.requires.room} de nivel ${up.requires.minLevel}`;
  const toolDefs: Array<{
    id: string;
    label: string;
    hotkey: string;
    tool: Tool;
    hint: string;
    locked?: boolean;
  }> = [
    {
      id: 'dig',
      label: 'Excavar',
      hotkey: slotKey(0),
      tool: { kind: 'dig' },
      hint: 'Arrastra sobre la tierra o las vetas de oro',
    },
    {
      id: 'claim',
      label: 'Reclamar',
      hotkey: slotKey(1),
      tool: { kind: 'claim' },
      hint: 'Convierte el suelo en tuyo (atajo directo: C)',
    },
    {
      id: 'reinforce',
      label: 'Reforzar',
      hotkey: slotKey(0),
      tool: { kind: 'reinforce' },
      hint: `Muro reforzado I: un rival tarda ${wall1.digSeconds ?? 0} s por Imp en derribarlo (atajo directo: F)`,
    },
    {
      id: 'reinforce2',
      label: 'Reforzar II',
      hotkey: slotKey(1),
      tool: { kind: 'reinforce', level: 2 },
      hint: wall2Locked
        ? `Mejora un muro reforzado a nivel 2 (${wall2?.digSeconds ?? 0} s por Imp para derribarlo). Pide ${wall2Req}. Atajo directo: V.`
        : `Mejora un muro reforzado a nivel 2: un rival tarda ${wall2?.digSeconds ?? 0} s por Imp en derribarlo (atajo directo: V)`,
      locked: wall2Locked,
    },
    {
      id: 'cancelDig',
      label: 'Quitar marca',
      hotkey: slotKey(2),
      tool: { kind: 'cancelDig' },
      hint: 'Cancela las excavaciones marcadas (atajo directo: U)',
    },
    {
      id: 'sell',
      label: 'Vender',
      hotkey: slotKey(3),
      tool: { kind: 'sell' },
      hint: 'Devuelve el 50 % del coste (atajo directo: Supr)',
    },
    {
      id: 'upgradeTrap',
      label: 'Mejorar trampa',
      hotkey: slotKey(4),
      tool: { kind: 'upgradeTrap' },
      hint: upgradeLocked
        ? `Mejora una trampa construida a nivel 2 (+${Math.round((up.hpMultiplier - 1) * 100)} % de vida). Pide ${upgradeReq}.`
        : `Clic en una trampa tuya construida: pasa a nivel 2 con +${Math.round((up.hpMultiplier - 1) * 100)} % de vida, por el ${Math.round(up.goldCostFraction * 100)} % de su precio`,
      locked: upgradeLocked,
    },
    {
      id: 'grab',
      label: 'Agarrar',
      hotkey: slotKey(5),
      tool: { kind: 'grab' },
      hint: 'Toca una criatura o un Imp tuyo para cogerlo y el suelo para soltarlo (en el teléfono, tocar abofetea; mantener pulsado también coge)',
    },
  ];

  // Cementerio: cuántos Esqueletos lleva y cuándo toca el próximo Vampiro (o si espera cama).
  const withGraveProgress = (card: RoomCardSections): RoomCardSections => {
    const g = data.rooms.find((x) => x.id === 'graveyard');
    if (!g?.summonEveryRisen || !g.summonCreature) return card;
    const who = data.creatures.find((c) => c.id === g.summonCreature)?.name ?? g.summonCreature;
    const raised = player.skeletonsRaised;
    const owed = graveSummonsOwed(rulesOf(data), player);
    const next = (Math.floor(raised / g.summonEveryRisen) + 1) * g.summonEveryRisen;
    const progress =
      owed > 0
        ? `Tu ${who} espera una cama libre en la Guarida para salir.`
        : `Llevas ${raised} Esqueleto${raised === 1 ? '' : 's'} levantado${raised === 1 ? '' : 's'}: el próximo ${who}, con el ${next}.º.`;
    return { ...card, note: card.note ? `${progress} ${card.note}` : progress };
  };
  const buildable = data.rooms.filter((r) => r.buildable);
  const rooms: RoomButton[] = buildable.map((r, i) => {
    const minTiles = r.minSize.w * r.minSize.h;
    const missing = missingRooms(state, playerId, r.requiresRooms);
    return {
      id: r.id,
      name: r.name,
      hotkey: slotKey(i),
      costPerTile: r.goldPerTile,
      growthPercent: Math.round((data.economy.roomCostGrowthPerTile - 1) * 100),
      minCost: r.goldPerTile * minTiles,
      minSize: `${r.minSize.w}×${r.minSize.h}`,
      maxTiles: r.maxTiles ?? 0,
      affordable: player.gold >= r.goldPerTile * minTiles,
      requires: joinNames(missing.map((id) => data.rooms.find((x) => x.id === id)?.name ?? id)),
      available: missing.length === 0,
      active: tool.kind === 'build' && tool.room === r.id,
      card:
        r.id === 'graveyard'
          ? withGraveProgress(roomCardSections(data, r.id))
          : roomCardSections(data, r.id),
    };
  });

  const trapButton = (t: DataSet['traps'][number], hotkey: string): TrapButton => {
    const missing = missingRooms(state, playerId, t.requiresRooms).map(
      (id) => data.rooms.find((r) => r.id === id)?.name ?? id,
    );
    // Las del Taller de nivel 10: si falta el nivel (y no la sala entera), se nombra la sala con su nivel.
    const need = t.family === 'door' ? undefined : t.requiresRoomLevel;
    const lacksLevel = missingRoomLevel(state, playerId, t);
    if (lacksLevel && need) {
      const name = data.rooms.find((r) => r.id === need.room)?.name ?? need.room;
      const k = missing.indexOf(name);
      if (k >= 0) missing.splice(k, 1);
      missing.push(`${name} de nivel ${need.minLevel}`);
    }
    return {
      id: t.id,
      name: t.name,
      hotkey,
      cost: t.goldCost,
      requires: joinNames(missing),
      available: missing.length === 0,
      affordable: player.gold >= t.goldCost,
      active: tool.kind === 'trap' && tool.trap === t.id,
      benefits: trapBenefits(data, t.id),
    };
  };
  const armed = data.traps.filter((t) => t.family !== 'door');
  const doorDefs = data.traps.filter((t) => t.family === 'door');
  const traps: TrapButton[] = armed.map((t, i) => trapButton(t, slotKey(i)));
  // En Estructuras van primero los dos refuerzos de muro (1 y 2) y luego las puertas y los muros.
  const doors: TrapButton[] = doorDefs.map((t, i) => trapButton(t, slotKey(i + 2)));

  const spells: SpellButton[] = data.spells.map((sp, i) => {
    const cost = sp.effect.type === 'spawnImp' ? createImpCost(state, rules, playerId) : sp.mana;
    const readyAt = player.cooldowns[sp.id] ?? 0;
    return {
      id: sp.id,
      name: sp.name,
      hotkey: slotKey(i),
      target: sp.target === 'ownCreature' ? 'creature' : 'tile',
      hint: spellHint(data, sp.id) || sp.name,
      cost,
      affordable: player.mana >= cost,
      cooldownLeft: Math.max(0, (readyAt - state.tick) / data.global.tickRate),
      active: tool.kind === 'spell' && tool.spell === sp.id,
      requires:
        sp.requiresRoomLevel &&
        maxRoomLevel(state, playerId, sp.requiresRoomLevel.room) < sp.requiresRoomLevel.minLevel
          ? `${data.rooms.find((r) => r.id === sp.requiresRoomLevel?.room)?.name ?? ''} de nivel ${sp.requiresRoomLevel.minLevel}`
          : '',
    };
  });

  const economy = data.economy;
  const rows: CreatureRow[] = state.creatures
    .filter((c) => c.owner === playerId)
    .map((c) => {
      const band = rules.bands.find((b) => b.id === c.band);
      const def = rules.creatureDefs[c.type];
      const frac = hpFraction(c, creatureMaxHp(rules, c));
      const downed = c.downedUntil > 0;
      const inCombat = isInCombat(state, rules, c);
      const needs: Array<{ icon: string; label: string }> = [];
      // En combate también va arriba: es lo que hay que vigilar.
      let urgency = inCombat ? 2 : 0;
      if (!downed) {
        if (frac < 0.35) {
          needs.push({ icon: '✚', label: 'Muy herida' });
          urgency = Math.max(urgency, 3);
        } else if (frac < 0.7) needs.push({ icon: '✚', label: 'Herida' });
        if (c.band === 'angry' || c.band === 'furious') {
          needs.push({ icon: '💢', label: c.band === 'furious' ? 'Furiosa' : 'Enfadada' });
          urgency = Math.max(urgency, 2);
        }
        if (def?.needs.eats && c.hunger >= economy.hunger.max) {
          needs.push({ icon: '🍖', label: 'Hambrienta: necesita un Criadero con comida' });
          urgency = Math.max(urgency, 2);
        }
        if (c.poisonedSince >= 0) {
          needs.push({ icon: '☠', label: 'Envenenada: se cura durmiendo en su cama' });
          urgency = Math.max(urgency, 2);
        }
        if (c.payPending) {
          needs.push({ icon: '💰', label: 'Sin cobrar: falta oro en la Tesorería' });
          urgency = Math.max(urgency, 1);
        }
      } else urgency = 4;
      return {
        id: c.id,
        name: def?.name ?? c.type,
        level: c.level,
        band: c.band,
        bandName: band?.name ?? '',
        glyph: moodIconOf(c.band).glyph,
        mood: Math.round(c.mood),
        hp: Math.round(c.hp),
        hpFraction: frac,
        activity: activityLabel(c),
        held: c.held,
        inCombat,
        downedSeconds: downed
          ? Math.max(0, (c.downedUntil - state.tick) / data.global.tickRate)
          : null,
        needs,
        urgency,
      };
    })
    // Primero las que necesitan algo; luego por tipo y, dentro del tipo, las de más nivel.
    .sort(
      (a, b) =>
        b.urgency - a.urgency ||
        a.name.localeCompare(b.name, 'es') ||
        b.level - a.level ||
        a.id - b.id,
    );
  const population = populationModel(state, rules, playerId);
  const creaturesEmptyHint =
    rows.length > 0
      ? null
      : population.max === 0
        ? 'Construye una Guarida: el Portal solo trae criaturas si tienen cama.'
        : population.full
          ? 'Amplía la Guarida: no quedan camas libres.'
          : 'El Portal traerá criaturas a tus camas libres. Construye salas para atraer a otras.';

  return {
    gold: Math.floor(player.gold),
    goldCapacity: capacity,
    goldFull: capacity > 0 && player.gold >= capacity - 0.5,
    mana: Math.floor(player.mana),
    manaMax: manaMax(state, rules, playerId),
    // Lo continuo más el promedio de los pulsos de las Bibliotecas de nivel alto.
    manaRegen: manaRegenPerSecond(state, rules, playerId),
    manaHint: manaHint(state, rules, playerId),
    heartHp: Math.max(0, Math.ceil(player.heartHp)),
    heartMaxHp: data.global.heart.hp,
    imps: impCount(state, playerId),
    impsMax: data.global.imps.max,
    impsLoafing: state.imps.filter((i) => i.owner === playerId && i.loafUntil > state.tick).length,
    population,
    piglets: pigletsModel(state, rules, playerId),
    clock: formatClock(state.tick, data.global.tickRate),
    tools: toolDefs
      .filter((t) => t.tool.kind !== 'reinforce')
      .map((t) => ({ ...t, active: sameTool(t.tool, tool) })),
    walls: toolDefs
      .filter((t) => t.tool.kind === 'reinforce')
      .map((t) => ({ ...t, active: sameTool(t.tool, tool) })),
    rooms,
    traps,
    doors,
    spells,
    creatures: rows,
    creaturesEmptyHint,
    impList: impRows(state, rules, playerId),
    gameOver: gameOverInfo(state, playerId, data.global.tickRate),
    canSurrender: state.players.length > 1 && state.status === 'playing' && !player.eliminated,
    hand: { count: player.hand.length, capacity: data.global.hand.capacity },
    payday: Math.max(0, (state.nextPayTick - state.tick) / data.global.tickRate),
    rally:
      player.rallyTile >= 0 && state.tick < player.rallyUntil
        ? { secondsLeft: (player.rallyUntil - state.tick) / data.global.tickRate }
        : null,
    notices: notices.map((n) => n.text),
  };
}

/** Tarea que tiene reservada un Imp, como la dice la lista (excavar una veta de oro es «minar»). */
function impTaskOf(
  state: MatchState,
  rules: ReturnType<typeof rulesOf>,
  taskId: number,
): ImpTaskKind | undefined {
  const task = taskId > 0 ? state.tasks.find((t) => t.id === taskId) : undefined;
  if (!task) return undefined;
  if (task.kind === 'dig') {
    const terrain = rules.data.terrain[apparentTerrain(state, rules, task.tile)];
    if (terrain?.goldPerTile !== undefined) return 'mine';
  }
  return task.kind;
}

/** Filas de la pestaña Imps: los Imps propios por orden de id, con su vida y lo que hacen. */
export function impRows(
  state: MatchState,
  rules: ReturnType<typeof rulesOf>,
  playerId: number,
): ImpRow[] {
  return state.imps
    .filter((i) => i.owner === playerId)
    .map((i) => ({
      id: i.id,
      level: i.level,
      activity: impActivityLabel(i, state.tick, impTaskOf(state, rules, i.taskId)),
      hp: Math.round(i.hp),
      hpFraction: hpFraction(i, impMaxHp(rules, i)),
      held: i.held,
      loafing: i.loafUntil > state.tick,
      carry: Math.floor(i.carry),
    }));
}
