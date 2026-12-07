import { describe, expect, it } from 'vitest';
import type { Command } from '@dm/shared';
import { loadGameData } from '../data/loadGameData';
import { Sandbox } from '../sandbox/sandbox';
import { attractingRooms } from '../ui/advisor';
import { errorMessage } from './messages';

const data = structuredClone(loadGameData());
data.rooms.find((r) => r.id === 'trainingRoom')!.requiresRooms = ['library', 'hatchery'];

describe('errorMessage con contexto', () => {
  const sb = new Sandbox(data, 1);
  const ctx = (cmd: Command) => ({ cmd, data, state: sb.state, player: 1 });

  it('REQUIRES_ROOM de una sala nombra las salas que faltan', () => {
    const m = errorMessage(
      'REQUIRES_ROOM',
      ctx({ type: 'buildRoom', room: 'trainingRoom', rect: { x: 2, y: 14, w: 3, h: 3 } }),
    );
    expect(m).toBe('Te falta construir: Biblioteca y Criadero.');
  });

  it('REQUIRES_ROOM de una trampa nombra la sala que pide', () => {
    const m = errorMessage(
      'REQUIRES_ROOM',
      ctx({ type: 'buildTrap', trap: 'spikeTrap', tile: { x: 3, y: 3 } }),
    );
    expect(m).toBe('Te falta construir: Taller.');
  });

  it('REQUIRES_ROOM de una trampa del Taller de nivel 10 (o de la mejora) pide ese nivel', () => {
    const fresh = new Sandbox(loadGameData(), 1);
    fresh.state.rooms.push({
      id: 77,
      type: 'workshop',
      owner: 1,
      tiles: [1, 2, 3],
      timer: 0,
      stock: 0,
      piglets: 0,
      pigletTimer: 0,
    });
    const c = (cmd: Command) => ({ cmd, data: loadGameData(), state: fresh.state, player: 1 });
    expect(
      errorMessage(
        'REQUIRES_ROOM',
        c({ type: 'buildTrap', trap: 'arrowTrap', tile: { x: 3, y: 3 } }),
      ),
    ).toBe('Necesitas un Taller de nivel 10 (10 tiles conectados).');
    expect(errorMessage('REQUIRES_ROOM', c({ type: 'upgradeTrap', tile: { x: 3, y: 3 } }))).toBe(
      'Necesitas un Taller de nivel 10 (10 tiles conectados).',
    );
  });

  it('sin oro o sin maná dice cuánto falta', () => {
    const poor = new Sandbox(loadGameData(), 1);
    poor.state.players[0]!.gold = 100;
    poor.state.players[0]!.mana = 10;
    const c = (cmd: Command) => ({ cmd, data: loadGameData(), state: poor.state, player: 1 });
    const trap = loadGameData().traps.find((t) => t.id === 'spikeTrap')!;
    expect(
      errorMessage('NO_GOLD', c({ type: 'buildTrap', trap: 'spikeTrap', tile: { x: 3, y: 3 } })),
    ).toBe(`Te faltan ${(trap.goldCost - 100).toLocaleString('es')} de oro.`);
    const heal = loadGameData().spells.find((s) => s.id === 'heal')!;
    expect(errorMessage('NO_MANA', c({ type: 'castSpell', spell: 'heal', creature: 1 }))).toBe(
      `Te faltan ${(heal.mana - 10).toLocaleString('es')} de maná.`,
    );
  });

  it('un sitio que no vale dice por qué, según la orden', () => {
    const room = errorMessage(
      'INVALID_TARGET',
      ctx({ type: 'buildRoom', room: 'lair', rect: { x: 0, y: 0, w: 1, h: 1 } }),
    );
    expect(room).toContain('suelo tuyo reclamado');
    expect(
      errorMessage(
        'INVALID_TARGET',
        ctx({ type: 'buildTrap', trap: 'spikeTrap', tile: { x: 0, y: 0 } }),
      ),
    ).toContain('Las trampas van');
    expect(errorMessage('INVALID_TARGET', ctx({ type: 'dig', tiles: [{ x: 0, y: 0 }] }))).toContain(
      'no se puede excavar',
    );
    expect(
      errorMessage('INVALID_TARGET', ctx({ type: 'claim', tiles: [{ x: 0, y: 0 }] })),
    ).toContain('pegado a tu territorio');
    expect(
      errorMessage('INVALID_TARGET', ctx({ type: 'castSpell', spell: 'heal', creature: 1 })),
    ).toContain('criatura tuya');
    expect(
      errorMessage(
        'INVALID_TARGET',
        ctx({ type: 'castSpell', spell: 'createImp', target: { x: 0, y: 0 } }),
      ),
    ).toContain('suelo tuyo reclamado');
    // Ninguno es el genérico.
    expect(room).not.toBe('No se puede hacer eso ahí.');
  });

  it('sin contexto, o con otro código, da el texto genérico', () => {
    expect(errorMessage('REQUIRES_ROOM')).toContain('Te falta construir una sala');
    expect(errorMessage('NO_GOLD')).toBe('No tienes oro suficiente.');
  });
});

describe('attractingRooms', () => {
  it('lista, desde los datos, las salas (menos la Guarida) que hacen llegar criaturas', () => {
    const names = attractingRooms(loadGameData());
    expect(names).toContain('Sala de entrenamiento');
    expect(names).toContain('Biblioteca');
    expect(names).not.toContain('Guarida');
  });
});
