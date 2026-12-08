import type { DataSet } from '../data';
import { tickTerrainEvents } from './terrainEvents';
import { tickAbilityState } from './abilities';
import { updateAbilities } from './abilityActions';
import { runQueuedCommands } from './applyCommand';
import { updateCreatures } from './behavior';
import { tickPayday, tickHatcheries, tickPiglets } from './creatureEconomy';
import { tickEconomy } from './economy';
import { tickCorpses, tickGraveSummons, tickPrisoners } from './bodies';
import { tickLairHealing, tickNeeds, tickPassiveRegen } from './needs';
import { updateCombat, processDeaths } from './combat';
import { updateSeen } from './fog';
import { tickPortals, tickRevives } from './portal';
import { tickQuakes, tickSpells } from './spells';
import { tickPoison } from './poison';
import { tickPossession } from './possession';
import { updateTraps } from './traps';
import { tickVictory } from './victory';
import { assignTasks, updateImps } from './imps';
import { rulesOf } from './rules';
import type { MatchState, SimEvent } from './types';

/**
 * Avanza la partida un tick (100 ms). Orden fijo (sección 6.5), en lo que existe en la fase 1:
 * 1 comandos, 2 maná, pagos, pollos y Portal, 3 asignar tareas a los Imps, 4 necesidades y ánimo,
 * 5 y 6 decisiones, rutas, movimiento y trabajo de Imps y criaturas.
 * 7 combate, 8 hechizos y temporizadores, 9 muertes, 10 victoria y 11 visibilidad.
 * Cuando la partida termina, `step` ya no avanza.
 * Devuelve los eventos del tick para el cliente; no forman parte del estado.
 */
export function step(state: MatchState, data: DataSet): SimEvent[] {
  if (state.status === 'ended') return [];
  const rules = rulesOf(data);
  const events: SimEvent[] = [];
  runQueuedCommands(state, rules, events);
  tickEconomy(state, rules, events);
  tickPayday(state, rules, events);
  tickHatcheries(state, rules);
  tickPiglets(state, rules);
  tickPortals(state, rules, events);
  tickRevives(state, rules, events);
  tickTerrainEvents(state, rules, events);
  assignTasks(state, rules);
  tickLairHealing(state, rules);
  tickPassiveRegen(state, rules);
  tickNeeds(state, rules, events);
  tickAbilityState(state);
  // Los cálculos de ruta por tick y jugador se reparten entre Imps y criaturas (los Imps primero).
  const budgets = new Map<number, number>();
  for (const p of state.players)
    budgets.set(p.id, rules.data.global.pathfinding.maxPerTickPerPlayer);
  tickPossession(state, rules, events);
  updateImps(state, rules, events, budgets);
  updateCreatures(state, rules, events, budgets);
  updateAbilities(state, rules, events);
  updateCombat(state, rules, events);
  updateTraps(state, rules, events);
  tickSpells(state, rules);
  tickQuakes(state, rules, events);
  tickPoison(state, rules, events);
  tickPrisoners(state, rules, events);
  processDeaths(state, rules, events);
  tickCorpses(state, rules, events);
  tickGraveSummons(state, rules, events);
  tickVictory(state, rules, events);
  updateSeen(state, rules);
  state.tick++;
  return events;
}
