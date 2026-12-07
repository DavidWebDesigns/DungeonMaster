import { describe, expect, it } from 'vitest';
import { applyCommand } from './applyCommand';
import { DROP_ACTION_ROOMS } from './behavior';
import { findAssaultTarget } from './combat';
import { creatureMaxHp, creatureWage } from './creatureStats';
import { rulesOf } from './rules';
import { step } from './step';
import { buildRooms, matchAtCorner0, ROOM_SPOTS, run, spawn } from './testUtils';
import type { Creature, MatchState } from './types';
import type { DataSet } from '../data';

/** Todas las salas, sin Portal, día de pago, hambre ni sueño que distraigan a la criatura. */
function world(mutate?: (d: DataSet) => void) {
  const m = matchAtCorner0();
  m.data.global.portal.attractIntervalSeconds = 100000;
  m.data.economy.paydayIntervalSeconds = 100000;
  m.data.economy.hunger.risePerSecond = 0.0001;
  m.data.economy.sleep.risePerSecond = 0.0001;
  mutate?.(m.data);
  buildRooms(
    m.state,
    m.data,
    [
      'lair',
      'hatchery',
      'trainingRoom',
      'library',
      'tortureChamber',
      'graveyard',
      'temple',
      'casino',
      'combatPit',
    ],
    200000,
  );
  state0Gold(m.state);
  m.state.imps = m.state.imps.filter((i) => i.owner !== 1);
  return m;
}

/** Experiencia que pide pasar del nivel `level` al siguiente. */
const xpForLevel = (data: DataSet, level: number) => data.progression.xpToNextLevel[level - 1]!;

/** Oro de sobra para que entrenar no se pare por falta de oro (y que no lo limite la Tesorería). */
function state0Gold(state: MatchState) {
  state.players[0]!.gold = 50000;
}

const at = (state: MatchState, x: number, y: number) => y * state.width + x;
/** Un tile del centro de la sala de ese tipo (de ROOM_SPOTS). */
const inRoom = (state: MatchState, type: keyof typeof ROOM_SPOTS) => {
  const r = ROOM_SPOTS[type];
  return at(state, r.x + Math.floor(r.w / 2), r.y + Math.floor(r.h / 2));
};

/** Criatura de nivel `level` con la vida llena (si no, con la vida del nivel 1 huiría a su cama). */
function veteran(
  state: MatchState,
  data: DataSet,
  type: string,
  x: number,
  y: number,
  level: number,
) {
  const c = spawn(state, data, 1, type, x, y, { level });
  c.hp = creatureMaxHp(rulesOf(data), c);
  return c;
}

/** La coge con la mano y la suelta en `tile`; devuelve los sucesos del tick en que cae. */
function dropAt(state: MatchState, data: DataSet, c: Creature, tile: number) {
  expect(applyCommand(state, data, 1, { type: 'pickUp', id: c.id }).ok).toBe(true);
  step(state, data);
  const res = applyCommand(state, data, 1, {
    type: 'drop',
    tile: { x: tile % state.width, y: Math.floor(tile / state.width) },
  });
  expect(res.ok).toBe(true);
  return step(state, data);
}

const roomOf = (state: MatchState, type: string) =>
  state.rooms.find((r) => r.type === type && r.owner === 1)!;

describe('soltar una criatura en una sala la pone a hacer lo de esa sala', () => {
  it('en el Criadero come aunque no tenga hambre, y luego lo olvida', () => {
    const { state, data } = world();
    roomOf(state, 'hatchery').stock = 3;
    const c = spawn(state, data, 1, 'goblin', 9.5, 9.5);
    // Cae dentro del Criadero: come en el mismo tick.
    const events = [...dropAt(state, data, c, inRoom(state, 'hatchery')), ...run(state, data, 30)];
    expect(events.some((e) => e.type === 'ate' && e.creatureId === c.id)).toBe(true);
    expect(c.dropRoom).toBe(0);
  });

  it('en la Guarida se echa a dormir en su cama y, al despertar, lo olvida', () => {
    const { state, data } = world();
    const c = spawn(state, data, 1, 'goblin', 9.5, 9.5);
    run(state, data, 5); // le dan cama
    expect(c.beds.length).toBeGreaterThan(0);
    dropAt(state, data, c, inRoom(state, 'lair'));
    run(state, data, 60);
    expect(c.goal).toBe('bed');
    expect(c.mode).toBe('acting');
    run(state, data, Math.ceil(data.economy.sleep.restSeconds * data.global.tickRate) + 10);
    expect(c.dropRoom).toBe(0);
    expect(c.goal).not.toBe('bed');
  });

  it('en el Casino juega; con el bolsillo vacío no sale divertida, con sueldo sí', () => {
    const { state, data } = world();
    const poor = spawn(state, data, 1, 'goblin', 9.5, 9.5);
    dropAt(state, data, poor, inRoom(state, 'casino'));
    run(state, data, 20);
    expect(poor.goal).toBe('casino');
    const stay = rulesOf(data).roomDefs['casino']!.casinoStaySeconds!;
    run(state, data, Math.ceil(stay * data.global.tickRate) + 5);
    expect(poor.dropRoom).toBe(0);
    expect(poor.funUntil).toBe(0);
    const rich = spawn(state, data, 1, 'goblin', 9.5, 9.5, {
      purse: creatureWage(rulesOf(data), poor),
    });
    dropAt(state, data, rich, inRoom(state, 'casino'));
    run(state, data, Math.ceil(stay * data.global.tickRate) + 25);
    expect(rich.funUntil).toBeGreaterThan(state.tick);
  });

  it('en la Biblioteca investiga un Warlock (sin gastar oro); un Goblin no', () => {
    const { state, data } = world();
    const warlock = spawn(state, data, 1, 'warlock', 9.5, 9.5);
    const goblin = spawn(state, data, 1, 'goblin', 9.5, 9.5);
    dropAt(state, data, warlock, inRoom(state, 'library'));
    dropAt(state, data, goblin, inRoom(state, 'library'));
    const gold = state.players[0]!.gold;
    run(state, data, 100);
    expect(warlock.goal).toBe('research');
    expect(warlock.xp).toBeGreaterThan(0);
    expect(goblin.goal).not.toBe('research');
    expect(goblin.dropRoom).toBe(0);
    // Investigar no cuesta oro (el Goblin, que se fue a entrenar, sí gasta: se mide sin él).
    expect(goblin.goal === 'training' || state.players[0]!.gold === gold).toBe(true);
  });

  it('en el Templo reza y da maná', () => {
    const run2 = (pray: boolean) => {
      const { state, data } = world();
      state.players[0]!.mana = 0;
      const c = veteran(state, data, 'goblin', 9.5, 9.5, 15);
      dropAt(state, data, c, pray ? inRoom(state, 'temple') : at(state, 9, 9));
      run(state, data, 100);
      return { mana: state.players[0]!.mana, goal: c.goal };
    };
    const praying = run2(true);
    const idle = run2(false);
    expect(praying.goal).toBe('pray');
    expect(praying.mana).toBeGreaterThan(idle.mana);
  });

  it('con un enemigo a la vista lejos, soltarla en una sala propia hace lo de la sala, no un asalto', () => {
    const { state, data } = world();
    roomOf(state, 'hatchery').stock = 3;
    // Un enemigo visible en el otro extremo de la base: antes, cualquier enemigo a la vista (aunque estuviera lejos)
    // convertía la suelta en un asalto y la sala no se hacía nunca en una partida de verdad.
    const far = spawn(state, data, 2, 'goblin', 3.5, 19.5);
    far.mode = 'acting';
    far.actTimer = 100000;
    expect(findAssaultTarget(state, rulesOf(data), 1, inRoom(state, 'hatchery'))).not.toBeNull();
    const c = spawn(state, data, 1, 'goblin', 9.5, 9.5);
    const events = [...dropAt(state, data, c, inRoom(state, 'hatchery')), ...run(state, data, 30)];
    expect(c.assaultKind).toBe('none');
    expect(events.some((e) => e.type === 'ate' && e.creatureId === c.id)).toBe(true);
  });

  it('soltada fuera de sus salas, sigue yendo al asalto del enemigo a la vista', () => {
    const { state, data } = world();
    const far = spawn(state, data, 2, 'goblin', 3.5, 19.5);
    far.mode = 'acting';
    far.actTimer = 100000;
    const c = spawn(state, data, 1, 'goblin', 9.5, 9.5);
    dropAt(state, data, c, at(state, 9, 9)); // en el Corazón, que no tiene nada que hacer al soltar
    expect(c.assaultKind).toBe('creature');
    expect(c.assaultId).toBe(far.id);
  });

  it('las salas con algo que hacer al soltar son las que sabe hacer la criatura', () => {
    expect([...DROP_ACTION_ROOMS].sort()).toEqual(
      ['casino', 'combatPit', 'hatchery', 'lair', 'library', 'temple', 'trainingRoom'].sort(),
    );
  });

  it('cogerla con la mano o darle otra orden olvida la sala', () => {
    const { state, data } = world();
    const c = spawn(state, data, 1, 'warlock', 9.5, 9.5);
    dropAt(state, data, c, inRoom(state, 'library'));
    expect(c.dropRoom).toBeGreaterThan(0);
    applyCommand(state, data, 1, { type: 'orderMove', ids: [c.id], tile: { x: 9, y: 9 } });
    step(state, data);
    expect(c.dropRoom).toBe(0);
  });
});

describe('Foso de combate: los niveles 11 a 15', () => {
  it('la Sala de entrenamiento sube hasta el nivel 10 y ahí se para', () => {
    const { state, data } = world();
    const c = veteran(state, data, 'goblin', 3.5, 15.5, 9);
    c.xp = xpForLevel(data, 9) - 1;
    dropAt(state, data, c, inRoom(state, 'trainingRoom'));
    run(state, data, 200);
    expect(c.level).toBe(10);
    expect(c.targetRoom === roomOf(state, 'trainingRoom').id && c.goal === 'training').toBe(false);
  });

  it('una de nivel 10 entrena en el Foso; soltada en la Sala de entrenamiento no se queda', () => {
    const { state, data } = world();
    const c = veteran(state, data, 'goblin', 9.5, 9.5, 10);
    dropAt(state, data, c, inRoom(state, 'trainingRoom'));
    run(state, data, 100);
    expect(c.goal).toBe('training');
    expect(c.targetRoom).toBe(roomOf(state, 'combatPit').id);
    const xp = c.xp;
    run(state, data, 50);
    expect(c.xp).toBeGreaterThan(xp);
  });

  it('una de nivel bajo soltada en el Foso no entrena allí (va a la Sala de entrenamiento)', () => {
    const { state, data } = world();
    const c = spawn(state, data, 1, 'goblin', 9.5, 9.5, { level: 3 });
    dropAt(state, data, c, at(state, 3, 13));
    run(state, data, 100);
    expect(c.goal).toBe('training');
    expect(c.targetRoom).toBe(roomOf(state, 'trainingRoom').id);
  });

  it('el Foso sube hasta el nivel máximo (15)', () => {
    const { state, data } = world();
    const pit = rulesOf(data).roomDefs['combatPit']!;
    const c = veteran(state, data, 'goblin', 3.5, 13.5, pit.trainingMaxLevel! - 1);
    c.xp = xpForLevel(data, c.level) - 1;
    run(state, data, 200);
    expect(c.level).toBe(pit.trainingMaxLevel);
    expect(c.goal).not.toBe('training');
  });

  it('pide una Sala de entrenamiento antes de construirse', () => {
    const m = matchAtCorner0();
    buildRooms(m.state, m.data, []);
    expect(
      applyCommand(m.state, m.data, 1, {
        type: 'buildRoom',
        room: 'combatPit',
        rect: { ...ROOM_SPOTS.combatPit },
      }),
    ).toEqual({ ok: false, error: 'REQUIRES_ROOM' });
  });
});
