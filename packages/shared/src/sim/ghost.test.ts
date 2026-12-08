import { describe, expect, it } from 'vitest';
import { adjustDamage, walkableFor } from './abilities';
import { applyCommand } from './applyCommand';
import { chooseTarget } from './combat';
import { tileIndex } from './grid';
import { attractionCandidates, slotCapacity } from './portal';
import { rulesOf } from './rules';
import { step } from './step';
import { buildRooms, duel, matchAtCorner0, run, spawn } from './testUtils';
import type { Command } from './types';

const PORTAL_TILE = 9 * 64 + 9;

/** Partida con Guarida (y, si se pide, una Prisión de 6 tiles), sin llegadas por el Portal. */
function world(prison: boolean) {
  const m = matchAtCorner0();
  m.data.global.portal.attractIntervalSeconds = 100000;
  buildRooms(m.state, m.data, ['lair']);
  if (prison) {
    const res = applyCommand(m.state, m.data, 1, {
      type: 'buildRoom',
      room: 'prison',
      rect: { x: 9, y: 11, w: 2, h: 3 },
    });
    if (!res.ok) throw new Error(`no se pudo construir la Prisión: ${res.error}`);
    step(m.state, m.data);
  }
  return m;
}

describe('Fantasma', () => {
  it('lo atrae la Prisión: con Guarida y Prisión puede llegar; sin Prisión, no', () => {
    const without = world(false);
    const types = (m: ReturnType<typeof world>) =>
      attractionCandidates(m.state, rulesOf(m.data), 1, PORTAL_TILE).candidates.map((c) => c.type);
    expect(types(without)).not.toContain('ghost');
    expect(types(world(true))).toContain('ghost');
  });

  it('tiene un cupo por cada 3 tiles de Prisión', () => {
    const { state, data } = world(true);
    const tiles = state.rooms
      .filter((r) => r.owner === 1 && r.type === 'prison')
      .reduce((n, r) => n + r.tiles.length, 0);
    const ghost = data.creatures.find((c) => c.id === 'ghost')!;
    expect(tiles).toBe(6);
    expect(slotCapacity(state, 1, ghost)).toBe(Math.floor(tiles / 3));
  });

  it('no come pero duerme y cobra; sus habilidades se abren a los niveles 1, 1, 3 y 5', () => {
    const { data } = matchAtCorner0();
    const ghost = data.creatures.find((c) => c.id === 'ghost')!;
    expect(ghost.needs).toEqual({ eats: false, sleeps: true, paid: true, hasMood: true });
    const levels = (ghost.abilities ?? []).map(
      (id) => data.abilities.find((a) => a.id === id)!.unlockLevel,
    );
    expect(levels).toEqual([1, 1, 3, 5]);
    const incorporeal = data.abilities.find((a) => a.id === 'ghostIncorporeal')!;
    expect(incorporeal.effect).toEqual({
      type: 'immunity',
      to: ['fear', 'poison', 'physical', 'traps'],
    });
  });

  it('atraviesa muros de 1 tile con suelo al otro lado; los de 2 tiles y los que no dan a suelo, no', () => {
    const { state, data } = duel();
    const rules = rulesOf(data);
    const id = (name: string) => data.terrain.findIndex((t) => t.id === name);
    const [rock, earth, floor] = [id('solidRock'), id('earth'), id('neutralFloor')];
    for (let y = 14; y <= 26; y++)
      for (let x = 16; x <= 32; x++) state.terrain[tileIndex(state, x, y)] = rock;
    // Fila 20: suelo, tierra, suelo, tierra, tierra, suelo, tierra y roca hasta el final del bloque.
    const pattern = [floor, earth, floor, earth, earth, floor, earth];
    pattern.forEach((t, i) => (state.terrain[tileIndex(state, 20 + i, 20)] = t));
    state.mapVersion++;
    const ghost = spawn(state, data, 1, 'ghost', 20.5, 20.5);
    const goblin = spawn(state, data, 1, 'goblin', 20.5, 20.5);
    const canGhost = walkableFor(state, rules, ghost);
    const canGoblin = walkableFor(state, rules, goblin);
    const at = (x: number) => tileIndex(state, x, 20);
    expect(canGhost(at(21))).toBe(true); // muro de 1 tile entre dos suelos
    expect(canGoblin(at(21))).toBe(false);
    expect(canGhost(at(23))).toBe(false); // muro de 2 tiles
    expect(canGhost(at(24))).toBe(false);
    expect(canGhost(at(26))).toBe(false); // al otro lado no hay suelo
    expect(canGhost(at(20)) && canGoblin(at(20))).toBe(true);
  });

  it('cruza de verdad el muro al ir a un sitio del otro lado', () => {
    const { state, data } = duel();
    const id = (name: string) => data.terrain.findIndex((t) => t.id === name);
    for (let y = 14; y <= 26; y++)
      for (let x = 16; x <= 32; x++) state.terrain[tileIndex(state, x, y)] = id('solidRock');
    for (const [x, t] of [
      [20, 'neutralFloor'],
      [21, 'earth'],
      [22, 'neutralFloor'],
    ] as const)
      state.terrain[tileIndex(state, x, 20)] = id(t);
    state.mapVersion++;
    const g = spawn(state, data, 1, 'ghost', 20.5, 20.5, { mood: 50 });
    const res = applyCommand(state, data, 1, {
      type: 'orderMove',
      ids: [g.id],
      tile: { x: 22, y: 20 },
    } as Command);
    expect(res.ok).toBe(true);
    run(state, data, 40);
    expect(Math.floor(g.x)).toBe(22);
  });

  it('solo le hacen daño Warlock, Bruja y Ángel caído; los demás no lo eligen de objetivo', () => {
    for (const type of ['goblin', 'troll', 'darkKnight', 'skeleton', 'vampire']) {
      const { state, data } = duel();
      const rules = rulesOf(data);
      const a = spawn(state, data, 1, type, 4.5, 8.5, { mood: 50 });
      const g = spawn(state, data, 2, 'ghost', 5.5, 8.5, { mood: 50 });
      expect(adjustDamage(state, rules, a, g, 100)).toBe(0);
      expect(chooseTarget(state, rules, a)).toBeNull();
      const hp = g.hp;
      run(state, data, 60);
      expect(g.hp).toBe(hp);
    }
    for (const type of ['warlock', 'witch', 'fallenAngel']) {
      const { state, data } = duel();
      const rules = rulesOf(data);
      const a = spawn(state, data, 1, type, 4.5, 8.5, { mood: 50 });
      const g = spawn(state, data, 2, 'ghost', 5.5, 8.5, { mood: 50 });
      expect(adjustDamage(state, rules, a, g, 100)).toBeGreaterThan(0);
      expect(chooseTarget(state, rules, a)?.id).toBe(g.id);
    }
  });

  it('un golpe normal no le quita vida en combate', () => {
    const { state, data } = duel();
    spawn(state, data, 1, 'troll', 4.5, 8.5, { mood: 50 });
    const g = spawn(state, data, 2, 'ghost', 5.5, 8.5, { mood: 50 });
    const hp = g.hp;
    run(state, data, 100);
    expect(g.hp).toBe(hp);
  });

  it('una orden de atacar al Fantasma no la siguen quienes no pueden dañarlo', () => {
    const { state, data } = duel();
    const t = spawn(state, data, 1, 'troll', 4.5, 8.5, { mood: 50 });
    const w = spawn(state, data, 1, 'warlock', 4.5, 9.5, { mood: 50 });
    const g = spawn(state, data, 2, 'ghost', 8.5, 8.5, { mood: 50 });
    applyCommand(state, data, 1, {
      type: 'orderAttack',
      ids: [t.id, w.id],
      target: { kind: 'creature', id: g.id },
    } as Command);
    step(state, data);
    expect(t.assaultId).not.toBe(g.id);
    expect(w.assaultId).toBe(g.id);
  });

  it('no dispara las trampas ni recibe su daño', () => {
    const { state, data } = duel();
    buildRooms(state, data, ['trainingRoom', 'workshop']);
    state.players[0]!.gold = 9000;
    applyCommand(state, data, 1, {
      type: 'buildTrap',
      trap: 'spikeTrap',
      tile: { x: 9, y: 12 },
    } as Command);
    step(state, data);
    state.traps[0]!.built = true;
    state.tasks = [];
    const g = spawn(state, data, 2, 'ghost', 9.5, 12.5, { mood: 50 });
    const hp = g.hp;
    const events = run(state, data, 5);
    expect(events.some((e) => e.type === 'trapTriggered')).toBe(false);
    expect(g.hp).toBe(hp);
    // Un Goblin en el mismo tile sí la dispara.
    spawn(state, data, 2, 'goblin', 9.5, 12.5, { mood: 50 });
    expect(run(state, data, 1).some((e) => e.type === 'trapTriggered')).toBe(true);
  });
});
