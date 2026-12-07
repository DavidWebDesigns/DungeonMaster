import {
  createImpCost,
  isDoorDef,
  missingRooms,
  roomBuildCost,
  rulesOf,
  type Command,
  type DataSet,
  type ErrorCode,
  type MatchState,
} from '@dm/shared';

/** Texto del consejero para cada código de error de la simulación. */
const MESSAGES: Readonly<Record<ErrorCode, string>> = {
  NO_GOLD: 'No tienes oro suficiente.',
  NO_MANA: 'No tienes maná suficiente.',
  INVALID_TARGET: 'No se puede hacer eso ahí.',
  OUT_OF_RANGE: 'Está demasiado lejos.',
  COOLDOWN: 'Aún no está listo.',
  NOT_OWNER: 'Eso no te pertenece.',
  RATE_LIMIT: 'Vas demasiado rápido.',
  LIMIT_REACHED: 'Has alcanzado el máximo.',
  INVALID_COMMAND: 'Esa orden no es válida.',
  REQUIRES_ROOM: 'Te falta construir una sala que esto necesita.',
  IN_COMBAT: 'No puedes retirar del mapa a una criatura que está combatiendo.',
  ENEMY_GROUND: 'No puedes recoger una unidad que está en suelo de otro jugador.',
};

/** Qué orden falló y en qué partida, para que el mensaje pueda nombrar lo que falta. */
export interface ErrorContext {
  cmd: Command;
  data: DataSet;
  state: MatchState;
  player: number;
}

function listNames(names: string[]): string {
  return names.length > 1 ? `${names.slice(0, -1).join(', ')} y ${names.at(-1)}` : (names[0] ?? '');
}

/**
 * Texto del consejero para un error. Con contexto, `REQUIRES_ROOM` nombra las salas que faltan
 * ("Te falta construir: Taller y Biblioteca.") sacándolas de los datos de la sala o la trampa que se intentaba.
 */
export function errorMessage(code: ErrorCode, ctx?: ErrorContext): string {
  if (code === 'REQUIRES_ROOM' && ctx) {
    const { cmd, data, state, player } = ctx;
    const required =
      cmd.type === 'buildRoom'
        ? data.rooms.find((r) => r.id === cmd.room)?.requiresRooms
        : cmd.type === 'buildTrap'
          ? data.traps.find((t) => t.id === cmd.trap)?.requiresRooms
          : undefined;
    const names = missingRooms(state, player, required).map(
      (id) => data.rooms.find((r) => r.id === id)?.name ?? id,
    );
    if (names.length > 0) return `Te falta construir: ${listNames(names)}.`;
    // Trampas que piden una sala de cierto nivel (el Taller de nivel 10), y la mejora de trampas.
    const trap = cmd.type === 'buildTrap' ? data.traps.find((t) => t.id === cmd.trap) : undefined;
    const need =
      cmd.type === 'upgradeTrap'
        ? data.global.trapUpgrade.requires
        : trap && trap.family !== 'door'
          ? trap.requiresRoomLevel
          : undefined;
    if (need) {
      const name = data.rooms.find((r) => r.id === need.room)?.name ?? need.room;
      return `Necesitas un ${name} de nivel ${need.minLevel} (${need.minLevel} tiles conectados).`;
    }
  }
  if (ctx && (code === 'NO_GOLD' || code === 'NO_MANA')) {
    const short = shortfall(code, ctx);
    if (short > 0) return `Te faltan ${fmtNum(short)} de ${code === 'NO_GOLD' ? 'oro' : 'maná'}.`;
  }
  if (ctx && code === 'INVALID_TARGET') {
    const why = invalidTargetReason(ctx);
    if (why) return why;
  }
  if (ctx?.cmd.type === 'upgradeTrap' && code === 'INVALID_TARGET')
    return 'Haz clic en una trampa tuya ya construida que no esté mejorada.';
  // Las criaturas solo se sueltan en suelo ya reclamado como propio; y solo se recogen las propias.
  if (ctx?.cmd.type === 'drop' && (code === 'NOT_OWNER' || code === 'INVALID_TARGET'))
    return 'Solo puedes soltar criaturas en tiles ya reclamados como tuyos.';
  if (ctx?.cmd.type === 'cancelRally' && code === 'INVALID_TARGET')
    return 'No hay ninguna Llamada a las armas activa.';
  if (ctx?.cmd.type === 'pickUp' && code === 'NOT_OWNER')
    return 'No puedes coger criaturas de otro jugador.';
  return MESSAGES[code];
}

const fmtNum = (n: number) => Math.ceil(n).toLocaleString('es');

/** Cuánto oro o maná falta para la orden (0 si no se sabe). */
function shortfall(code: 'NO_GOLD' | 'NO_MANA', ctx: ErrorContext): number {
  const { cmd, data, state, player } = ctx;
  const p = state.players.find((x) => x.id === player);
  if (!p) return 0;
  if (code === 'NO_MANA' && cmd.type === 'castSpell') {
    const spell = data.spells.find((s) => s.id === cmd.spell);
    if (!spell) return 0;
    const cost =
      spell.effect.type === 'spawnImp' ? createImpCost(state, rulesOf(data), player) : spell.mana;
    return cost - p.mana;
  }
  if (code === 'NO_GOLD') {
    if (cmd.type === 'buildTrap')
      return (data.traps.find((t) => t.id === cmd.trap)?.goldCost ?? 0) - p.gold;
    if (cmd.type === 'buildRoom')
      return roomBuildCost(state, rulesOf(data), player, cmd.room, cmd.rect) - p.gold;
    return 0;
  }
  return 0;
}

/** Por qué no vale ese sitio, según la orden (null: el mensaje general). */
function invalidTargetReason(ctx: ErrorContext): string | null {
  const { cmd, data } = ctx;
  switch (cmd.type) {
    case 'buildRoom':
      return 'Las salas van en suelo tuyo reclamado y libre (sin otra sala ni trampa), y del tamaño mínimo.';
    case 'buildTrap': {
      const t = data.traps.find((x) => x.id === cmd.trap);
      if (t && isDoorDef(t))
        return 'Las puertas y los muros van en suelo tuyo reclamado, fuera de las salas y sin otra trampa.';
      return 'Las trampas van en suelo tuyo reclamado, fuera de las salas y sin otra trampa (las paredes aplastantes, en un pasillo de 1 tile).';
    }
    case 'dig':
      return 'Esa roca no se puede excavar, o no llega a tu suelo.';
    case 'claim':
      return 'Solo se reclama suelo pegado a tu territorio.';
    case 'reinforce':
      return 'Solo se refuerzan muros de tierra junto a tu suelo.';
    case 'sellRoom':
      return 'Ahí no hay ninguna sala tuya que vender.';
    case 'sellTrap':
      return 'Ahí no hay ninguna trampa tuya que vender.';
    case 'castSpell': {
      const spell = data.spells.find((s) => s.id === cmd.spell);
      if (!spell) return null;
      if (spell.target === 'ownCreature')
        return spell.effect.type === 'possess'
          ? 'Lánzalo sobre una criatura tuya en pie (los Imps no se pueden poseer).'
          : 'Lánzalo sobre una criatura tuya en pie.';
      if (spell.target === 'ownClaimedTile') return `${spell.name} va en suelo tuyo reclamado.`;
      return spell.effect.type === 'rallyPoint'
        ? 'Elige un sitio a la vista por el que se pueda andar.'
        : 'Elige un sitio que veas ahora mismo.';
    }
    default:
      return null;
  }
}
