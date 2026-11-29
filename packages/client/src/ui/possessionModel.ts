/**
 * Posesión en el cliente: qué movimiento mandan las teclas y qué enseña la barra de habilidades. Funciones puras.
 */
import {
  attackIntervalTicks,
  rulesOf,
  unlockedAbilities,
  type DataSet,
  type MatchState,
} from '@dm/shared';
import { unitPanelModel, type UnitPanelModel } from './unitPanel';

/** Movimiento de la criatura poseída: avanzar (W/S), de lado (Q/E) y girar (A/D), cada uno −1, 0 o 1. */
export interface PossessMove {
  forward: number;
  strafe: number;
  turn: number;
}

/** Movimiento según las teclas pulsadas (en minúscula). Pulsar las dos de un par se anula. */
export function possessMoveFromKeys(held: ReadonlySet<string>): PossessMove {
  const axis = (minus: string, plus: string) =>
    (held.has(plus) ? 1 : 0) - (held.has(minus) ? 1 : 0);
  return { forward: axis('s', 'w'), strafe: axis('q', 'e'), turn: axis('a', 'd') };
}

export const sameMove = (a: PossessMove, b: PossessMove): boolean =>
  a.forward === b.forward && a.strafe === b.strafe && a.turn === b.turn;

export interface AbilitySlot {
  /** Hueco para el comando `possessAct` (0 = golpe). */
  slot: number;
  /** Tecla: 1 para el golpe, 2 en adelante para las habilidades. */
  key: string;
  name: string;
  /** Segundos que faltan para poder usarla, y su enfriamiento total (para la barra de recarga). */
  cooldownLeft: number;
  cooldownTotal: number;
}

export interface PossessionModel {
  unit: UnitPanelModel;
  abilities: AbilitySlot[];
}

/** Lo que enseña la interfaz de la posesión, o null si el jugador no posee a nadie. */
export function possessionModel(
  state: MatchState,
  data: DataSet,
  playerId: number,
): PossessionModel | null {
  const me = state.players.find((p) => p.id === playerId);
  if (!me?.possessId) return null;
  const c = state.creatures.find((k) => k.id === me.possessId);
  const unit = unitPanelModel(state, data, playerId, { kind: 'creature', id: me.possessId });
  if (!c || !unit) return null;
  const rules = rulesOf(data);
  const rate = data.global.tickRate;
  const left = (until: number) => Math.max(0, (until - state.tick) / rate);
  const attackTotal = attackIntervalTicks(state, rules, c) / rate;
  const abilities: AbilitySlot[] = [
    {
      slot: 0,
      key: '1',
      name: 'Golpe',
      cooldownLeft: left(c.attackReadyTick),
      cooldownTotal: attackTotal,
    },
    ...unlockedAbilities(rules, c)
      .filter((a) => a.kind === 'active')
      .map((a, i) => ({
        slot: i + 1,
        key: String(i + 2),
        name: a.name,
        cooldownLeft: Math.max(left(c.abilityReady[a.id] ?? 0), left(c.attackReadyTick)),
        cooldownTotal: a.cooldownSeconds ?? attackTotal,
      })),
  ];
  return { unit, abilities };
}
