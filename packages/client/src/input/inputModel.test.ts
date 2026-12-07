import { describe, expect, it } from 'vitest';
import type { Command, CommandResult } from '@dm/shared';
import { loadGameData } from '../data/loadGameData';
import { LOCAL_PLAYER, Sandbox } from '../sandbox/sandbox';
import { InputModel, sameTool, wantsFloor } from './inputModel';
import { keyAction, menuOfTool, parentMenu } from './keymap';
import { newCreature, rulesOf } from '@dm/shared';
import { errorMessage } from './messages';

const data = loadGameData();
const pt = (x: number, y: number) => ({ x, y });

function setup() {
  const sandbox = new Sandbox(data, 1);
  const sent: Array<{ cmd: Command; res: CommandResult }> = [];
  const host = {
    state: sandbox.state,
    data,
    player: LOCAL_PLAYER,
    send: (cmd: Command) => sandbox.send(cmd),
  };
  const input = new InputModel(host, (cmd, res) => sent.push({ cmd, res }));
  return { sandbox, input, sent };
}

describe('excavar arrastrando', () => {
  it('arrastrar un rectángulo envía un dig con todos sus tiles', () => {
    const { input, sent } = setup();
    input.pointerDown(pt(11, 4), 0);
    input.pointerMove(pt(13, 4));
    input.pointerUp(pt(13, 4));
    expect(sent).toHaveLength(1);
    expect(sent[0]!.cmd).toEqual({ type: 'dig', tiles: [pt(11, 4), pt(12, 4), pt(13, 4)] });
    expect(sent[0]!.res).toEqual({ ok: true, accepted: 3 });
  });

  it('un clic simple marca un solo tile', () => {
    const { input, sent } = setup();
    input.pointerDown(pt(11, 4), 0);
    input.pointerUp(pt(11, 4));
    expect(sent[0]!.cmd).toEqual({ type: 'dig', tiles: [pt(11, 4)] });
  });

  it('Mayús+arrastrar deshace las marcas', () => {
    const { input, sent, sandbox } = setup();
    input.pointerDown(pt(11, 4), 0);
    input.pointerUp(pt(12, 4));
    sandbox.advance(100);
    input.pointerDown(pt(11, 4), 0, true);
    input.pointerUp(pt(12, 4));
    expect(sent[1]!.cmd.type).toBe('cancelDig');
    expect(sent[1]!.res.ok).toBe(true);
  });

  it('hacer clic sobre un tile ya marcado lo desmarca', () => {
    const { input, sent, sandbox } = setup();
    input.pointerDown(pt(11, 4), 0);
    input.pointerUp(pt(12, 4));
    sandbox.advance(100);
    expect(sandbox.state.tasks.filter((k) => k.kind === 'dig')).toHaveLength(2);
    input.pointerDown(pt(11, 4), 0);
    input.pointerUp(pt(11, 4));
    expect(sent[1]!.cmd).toEqual({ type: 'cancelDig', tiles: [pt(11, 4)] });
    expect(sent[1]!.res.ok).toBe(true);
    sandbox.advance(100);
    const left = sandbox.state.tasks.filter((k) => k.kind === 'dig').map((k) => k.tile);
    expect(left).toEqual([4 * sandbox.state.width + 12]);
  });

  it('arrastrar desde un tile marcado desmarca el rectángulo y la vista previa lo avisa', () => {
    const { input, sent, sandbox } = setup();
    input.pointerDown(pt(11, 4), 0);
    input.pointerUp(pt(13, 4));
    sandbox.advance(100);
    input.pointerDown(pt(11, 4), 0);
    input.pointerMove(pt(13, 4));
    const p = input.preview();
    expect(p).toMatchObject({ kind: 'tiles', action: 'cancelDig' });
    input.pointerUp(pt(13, 4));
    expect(sent[1]!.cmd.type).toBe('cancelDig');
    sandbox.advance(100);
    expect(sandbox.state.tasks.filter((k) => k.kind === 'dig')).toHaveLength(0);
  });

  it('un clic sobre un tile sin marcar sigue marcándolo', () => {
    const { input, sent } = setup();
    input.pointerDown(pt(11, 4), 0);
    input.pointerUp(pt(11, 4));
    expect(sent[0]!.cmd.type).toBe('dig');
  });

  it('sin tocar la simulación mientras se arrastra: solo se envía al soltar', () => {
    const { input, sent } = setup();
    input.pointerDown(pt(11, 4), 0);
    input.pointerMove(pt(15, 6));
    expect(sent).toHaveLength(0);
    expect(input.dragging).toBe(true);
  });

  it('soltar fuera del mapa usa la última posición conocida; sin ninguna, no hace nada', () => {
    const { input, sent } = setup();
    input.pointerDown(pt(11, 4), 0);
    input.pointerMove(pt(12, 4));
    input.pointerUp(null);
    expect(sent[0]!.cmd).toEqual({ type: 'dig', tiles: [pt(11, 4), pt(12, 4)] });
  });

  it('una selección de más de 64 tiles se manda en trozos, uno por tick', () => {
    const { input, sent, sandbox } = setup();
    // 12 x 9 = 108 tiles de tierra pegados a la base.
    input.pointerDown(pt(11, 2), 0);
    input.pointerUp(pt(22, 10));
    expect(sent).toHaveLength(1);
    expect(input.pending).toBe(1);
    input.pump(); // todavía en el mismo tick: no se envía
    expect(input.pending).toBe(1);
    sandbox.advance(100);
    input.pump();
    expect(input.pending).toBe(0);
    expect(sent).toHaveLength(2);
    const sizes = sent.map((s) => (s.cmd as { tiles: unknown[] }).tiles.length);
    expect(sizes).toEqual([64, 44]);
  });

  it('los trozos siguientes fallidos no molestan con avisos de error', () => {
    const { input, sent, sandbox } = setup();
    input.pointerDown(pt(20, 40), 0); // tierra lejos de todo suelo: nada es alcanzable
    input.pointerUp(pt(32, 48));
    expect(sent[0]!.res.ok).toBe(false);
    sandbox.advance(100);
    input.pump();
    expect(sent).toHaveLength(1);
  });
});

describe('herramientas', () => {
  it('Reforzar II envía el comando con level 2', () => {
    const { input, sent } = setup();
    input.setTool({ kind: 'reinforce', level: 2 });
    input.pointerDown(pt(11, 4), 0);
    input.pointerUp(pt(11, 5));
    expect(sent[0]!.cmd).toMatchObject({ type: 'reinforce', level: 2 });
    // El nivel 1 no lleva level.
    input.setTool({ kind: 'reinforce' });
    input.pointerDown(pt(11, 4), 0);
    input.pointerUp(pt(11, 4));
    expect('level' in sent[1]!.cmd).toBe(false);
  });

  it('reclamar y reforzar usan su propio comando', () => {
    const { input, sent } = setup();
    input.setTool({ kind: 'reinforce' });
    input.pointerDown(pt(11, 4), 0);
    input.pointerUp(pt(11, 5));
    expect(sent[0]!.cmd.type).toBe('reinforce');
    input.setTool({ kind: 'claim' });
    input.pointerDown(pt(11, 4), 0);
    input.pointerUp(pt(11, 4));
    expect(sent[1]!.cmd.type).toBe('claim');
  });

  it('el clic derecho cancela un arrastre y, si no hay, vuelve a excavar', () => {
    const { input, sent } = setup();
    input.pointerDown(pt(11, 4), 0);
    input.pointerDown(null, 2);
    expect(input.dragging).toBe(false);
    input.pointerUp(pt(12, 4));
    expect(sent).toHaveLength(0);
    input.setTool({ kind: 'claim' });
    input.pointerDown(null, 2);
    expect(input.tool).toEqual({ kind: 'dig' });
  });

  it('cambiar de herramienta suelta lo que se arrastraba', () => {
    const { input } = setup();
    input.pointerDown(pt(11, 4), 0);
    input.setTool({ kind: 'claim' });
    expect(input.dragging).toBe(false);
  });
});

describe('construir salas', () => {
  it('un clic construye una Guarida de 1 tile (nivel 1) y se cobra tras el tick', () => {
    const { input, sent, sandbox } = setup();
    input.setTool({ kind: 'build', room: 'lair' });
    input.pointerDown(pt(6, 2), 0);
    input.pointerUp(pt(6, 2));
    expect(sent[0]!.cmd).toEqual({
      type: 'buildRoom',
      room: 'lair',
      rect: { x: 6, y: 2, w: 1, h: 1 },
    });
    expect(sent[0]!.res.ok).toBe(true);
    sandbox.advance(100);
    expect(sandbox.state.rooms.some((r) => r.type === 'lair')).toBe(true);
  });

  it('se mantiene en modo construir para poner más salas', () => {
    const { input } = setup();
    input.setTool({ kind: 'build', room: 'lair' });
    input.pointerDown(pt(6, 2), 0);
    input.pointerUp(pt(6, 2));
    expect(input.tool).toEqual({ kind: 'build', room: 'lair' });
  });

  it('el fantasma sigue al ratón y marca válida o inválida', () => {
    const { input } = setup();
    input.setTool({ kind: 'build', room: 'lair' });
    expect(input.preview()).toEqual({ kind: 'none' });
    input.pointerMove(pt(6, 2));
    const ok = input.preview();
    expect(ok).toMatchObject({ kind: 'room', room: { valid: true, cost: 300 } });
    input.pointerMove(pt(5, 5));
    expect(input.preview()).toMatchObject({
      kind: 'room',
      room: { valid: false, error: 'INVALID_TARGET' },
    });
  });

  it('sin oro el fantasma avisa NO_GOLD y la orden se rechaza con ese código', () => {
    const { input, sent, sandbox } = setup();
    sandbox.state.players[0]!.gold = 0;
    input.setTool({ kind: 'build', room: 'lair' });
    input.pointerMove(pt(6, 2));
    expect(input.preview()).toMatchObject({ room: { valid: false, error: 'NO_GOLD' } });
    input.pointerDown(pt(6, 2), 0);
    input.pointerUp(pt(6, 2));
    expect(sent[0]!.res).toEqual({ ok: false, error: 'NO_GOLD' });
  });
});

describe('vender y hechizos', () => {
  it('vender con un clic sobre una sala propia', () => {
    const { input, sent, sandbox } = setup();
    input.setTool({ kind: 'build', room: 'lair' });
    input.pointerDown(pt(6, 2), 0);
    input.pointerUp(pt(6, 2));
    sandbox.advance(100);
    input.setTool({ kind: 'sell' });
    input.pointerMove(pt(6, 2));
    expect(input.preview()).toEqual({ kind: 'target', tile: pt(6, 2), ok: true });
    input.pointerDown(pt(6, 2), 0);
    expect(sent.at(-1)!.cmd).toEqual({ type: 'sellRoom', tile: pt(6, 2) });
    expect(sent.at(-1)!.res.ok).toBe(true);
  });

  it('no se puede vender el Corazón: el cursor lo marca inválido', () => {
    const { input } = setup();
    input.setTool({ kind: 'sell' });
    input.pointerMove(pt(6, 6));
    expect(input.preview()).toMatchObject({ kind: 'target', ok: false });
  });

  it('Crear Imp con un clic en suelo propio', () => {
    const { input, sent, sandbox } = setup();
    input.setTool({ kind: 'spell', spell: 'createImp' });
    input.pointerDown(pt(3, 8), 0);
    expect(sent[0]!.res.ok).toBe(true);
    sandbox.advance(100);
    expect(sandbox.state.imps).toHaveLength(5);
  });

  it('Crear Imp fuera de tu territorio da INVALID_TARGET', () => {
    const { input, sent } = setup();
    input.setTool({ kind: 'spell', spell: 'createImp' });
    input.pointerDown(pt(30, 30), 0);
    expect(sent[0]!.res).toEqual({ ok: false, error: 'INVALID_TARGET' });
  });
});

describe('vista previa de tiles', () => {
  it('pinta en verde la tierra y en rojo lo que no se puede excavar', () => {
    const { input } = setup();
    input.pointerDown(pt(10, 4), 0);
    input.pointerMove(pt(12, 4));
    const p = input.preview();
    expect(p.kind).toBe('tiles');
    if (p.kind === 'tiles') {
      expect(p.valid).toEqual([pt(11, 4), pt(12, 4)]);
      expect(p.invalid).toEqual([pt(10, 4)]);
    }
  });

  it('sin arrastrar, resalta solo el tile bajo el ratón', () => {
    const { input } = setup();
    input.pointerMove(pt(11, 4));
    expect(input.preview()).toMatchObject({ kind: 'tiles', valid: [pt(11, 4)], invalid: [] });
    input.pointerMove(null);
    expect(input.preview()).toEqual({ kind: 'none' });
  });
});

describe('hechizos con el ratón', () => {
  it('Acelerar y Curar se lanzan sobre la criatura propia bajo el cursor', () => {
    const { input, sent, sandbox } = setup();
    sandbox.state.players[0]!.mana = 5000;
    const c = newCreature(sandbox.state, rulesOf(data), 1, 'goblin', 9 * 64 + 9);
    sandbox.state.creatures.push(c);
    input.setTool({ kind: 'spell', spell: 'haste' });
    input.pointerMove(pt(9, 9), c.id);
    input.pointerDown(pt(9, 9), 0, false, c.id);
    expect(sent[0]!.cmd).toEqual({ type: 'castSpell', spell: 'haste', creature: c.id });
    expect(sent[0]!.res.ok).toBe(true);
    // Sin criatura debajo, el hechizo se rechaza con INVALID_TARGET.
    input.setTool({ kind: 'spell', spell: 'heal' });
    input.pointerDown(pt(3, 8), 0);
    expect(sent[1]!.res).toEqual({ ok: false, error: 'INVALID_TARGET' });
  });

  it('Rayo y Llamada a las armas se lanzan sobre un tile', () => {
    const { input, sent, sandbox } = setup();
    sandbox.state.players[0]!.mana = 5000;
    input.setTool({ kind: 'spell', spell: 'lightning' });
    input.pointerDown(pt(5, 8), 0);
    expect(sent[0]!.cmd).toEqual({ type: 'castSpell', spell: 'lightning', target: pt(5, 8) });
    expect(sent[0]!.res.ok).toBe(true);
    input.setTool({ kind: 'spell', spell: 'callToArms' });
    input.pointerDown(pt(8, 4), 0);
    expect(sent[1]!.cmd).toEqual({ type: 'castSpell', spell: 'callToArms', target: pt(8, 4) });
    expect(sent[1]!.res.ok).toBe(true);
  });

  it('el cursor marca en rojo un Rayo fuera de la vista y en verde uno dentro', () => {
    const { input, sandbox } = setup();
    sandbox.state.players[0]!.mana = 5000;
    input.setTool({ kind: 'spell', spell: 'lightning' });
    input.pointerMove(pt(5, 8));
    expect(input.preview()).toMatchObject({ kind: 'target', ok: true });
    input.pointerMove(pt(40, 40));
    expect(input.preview()).toMatchObject({ kind: 'target', ok: false });
  });
});

describe('atajos de teclado', () => {
  it('Q abre Construir, y 1 2 3 sus grupos (salas, trampas y estructuras); E los hechizos y R las órdenes', () => {
    expect(keyAction('q', data)).toEqual({ type: 'menu', menu: 'build' });
    expect(keyAction('E', data)).toEqual({ type: 'menu', menu: 'spells' });
    expect(keyAction('r', data)).toEqual({ type: 'menu', menu: 'orders' });
    expect(keyAction('1', data, { menu: 'build' })).toEqual({ type: 'menu', menu: 'rooms' });
    expect(keyAction('2', data, { menu: 'build' })).toEqual({ type: 'menu', menu: 'traps' });
    expect(keyAction('3', data, { menu: 'build' })).toEqual({ type: 'menu', menu: 'structures' });
    expect(keyAction('4', data, { menu: 'build' })).toBeNull();
    // La tecla de la categoría abierta la cierra; desde un grupo de Construir, Q vuelve a Construir.
    expect(keyAction('q', data, { menu: 'build' })).toEqual({ type: 'menu', menu: null });
    expect(keyAction('q', data, { menu: 'rooms' })).toEqual({ type: 'menu', menu: 'build' });
    expect(keyAction('e', data, { menu: 'spells' })).toEqual({ type: 'menu', menu: null });
    expect(keyAction('e', data, { menu: 'rooms' })).toEqual({ type: 'menu', menu: 'spells' });
    expect(keyAction('r', data, { menu: 'orders' })).toEqual({ type: 'menu', menu: null });
    // Sin menú abierto, los números no hacen nada.
    expect(keyAction('1', data)).toBeNull();
  });

  it('dentro de cada menú, las mismas teclas 1 a 9 y 0 eligen la opción, en el orden de los datos', () => {
    const rooms = [
      'lair',
      'hatchery',
      'treasury',
      'trainingRoom',
      'library',
      'tortureChamber',
      'workshop',
      'graveyard',
      'temple',
    ];
    rooms.forEach((room, i) => {
      expect(keyAction(String(i + 1), data, { menu: 'rooms' })).toEqual({
        type: 'tool',
        tool: { kind: 'build', room },
      });
    });
    expect(keyAction('0', data, { menu: 'rooms' })).toEqual({
      type: 'tool',
      tool: { kind: 'build', room: 'casino' },
    });
    ['spikeTrap', 'boulderTrap', 'crushingWalls', 'frostTrap', 'fireTrap', 'lightningTrap'].forEach(
      (trap, n) =>
        expect(keyAction(String(n + 1), data, { menu: 'traps' })).toEqual({
          type: 'tool',
          tool: { kind: 'trap', trap },
        }),
    );
    expect(keyAction('0', data, { menu: 'traps' })).toEqual({
      type: 'tool',
      tool: { kind: 'trap', trap: 'poisonCloud' },
    });
    // Estructuras: los dos refuerzos de muro y luego las puertas y los muros.
    expect(keyAction('1', data, { menu: 'structures' })).toEqual({
      type: 'tool',
      tool: { kind: 'reinforce' },
    });
    expect(keyAction('2', data, { menu: 'structures' })).toEqual({
      type: 'tool',
      tool: { kind: 'reinforce', level: 2 },
    });
    ['basicDoor', 'reinforcedDoor', 'stoneWall', 'obsidianWall', 'spikedWall'].forEach((trap, n) =>
      expect(keyAction(String(n + 3), data, { menu: 'structures' })).toEqual({
        type: 'tool',
        tool: { kind: 'trap', trap },
      }),
    );
    ['createImp', 'callToArms', 'haste', 'heal', 'lightning', 'quake'].forEach((spell, n) =>
      expect(keyAction(String(n + 1), data, { menu: 'spells' })).toEqual({
        type: 'tool',
        tool: { kind: 'spell', spell },
      }),
    );
    (['dig', 'claim', 'cancelDig', 'sell', 'upgradeTrap'] as const).forEach((kind, n) =>
      expect(keyAction(String(n + 1), data, { menu: 'orders' })).toEqual({
        type: 'tool',
        tool: { kind },
      }),
    );
  });

  it('la Llamada a las armas en marcha se cancela con su tecla del menú o con Y', () => {
    expect(keyAction('2', data, { menu: 'spells', rallyActive: true })).toEqual({
      type: 'cancelRally',
    });
    expect(keyAction('y', data, { rallyActive: true })).toEqual({ type: 'cancelRally' });
    expect(keyAction('y', data)).toBeNull();
    // Los demás hechizos se eligen igual.
    expect(keyAction('1', data, { menu: 'spells', rallyActive: true })).toEqual({
      type: 'tool',
      tool: { kind: 'spell', spell: 'createImp' },
    });
  });

  it('las letras de antes (trampas, puertas, hechizos) ya no hacen nada', () => {
    for (const k of ['g', 'j', 'k', 'o', 'i', ',', '.', '-', 't', 'ñ'])
      expect(keyAction(k, data), k).toBeNull();
  });

  it('N, L y H pliegan o despliegan el minimapa, la lista y los atajos', () => {
    expect(keyAction('n', data)).toEqual({ type: 'dock', dock: 'minimap' });
    expect(keyAction('L', data)).toEqual({ type: 'dock', dock: 'list' });
    expect(keyAction('h', data)).toEqual({ type: 'dock', dock: 'help' });
  });

  it('menuOfTool dice en qué menú está cada herramienta, y Esc vuelve de un grupo a Construir', () => {
    expect(menuOfTool({ kind: 'build', room: 'lair' }, data)).toBe('rooms');
    expect(menuOfTool({ kind: 'trap', trap: 'spikeTrap' }, data)).toBe('traps');
    expect(menuOfTool({ kind: 'trap', trap: 'basicDoor' }, data)).toBe('structures');
    expect(menuOfTool({ kind: 'reinforce', level: 2 }, data)).toBe('structures');
    expect(menuOfTool({ kind: 'spell', spell: 'heal' }, data)).toBe('spells');
    expect(menuOfTool({ kind: 'sell' }, data)).toBe('orders');
    expect(parentMenu('traps')).toBe('build');
    expect(parentMenu('build')).toBeNull();
    expect(parentMenu('spells')).toBeNull();
  });

  it('W A S D (y sus mayúsculas) no llevan ningún atajo: mueven la cámara', () => {
    for (const k of ['w', 'a', 's', 'd', 'W', 'A', 'S', 'D']) {
      expect(keyAction(k, data), k).toBeNull();
      expect(keyAction(k, data, { rallyActive: true }), k).toBeNull();
    }
  });

  it('el resto de atajos (los directos siguen valiendo con cualquier menú)', () => {
    expect(keyAction('F', data, { menu: 'spells' })).toEqual({
      type: 'tool',
      tool: { kind: 'reinforce' },
    });
    expect(keyAction('F', data)).toEqual({ type: 'tool', tool: { kind: 'reinforce' } });
    expect(keyAction('c', data)).toEqual({ type: 'tool', tool: { kind: 'claim' } });
    expect(keyAction('u', data)).toEqual({ type: 'tool', tool: { kind: 'cancelDig' } });
    expect(keyAction('Delete', data)).toEqual({ type: 'tool', tool: { kind: 'sell' } });
    expect(keyAction('Escape', data)).toEqual({ type: 'cancel' });
    expect(keyAction(' ', data)).toEqual({ type: 'center' });
    expect(keyAction('z', data)).toEqual({ type: 'rotate', step: -1 });
    expect(keyAction('x', data)).toEqual({ type: 'rotate', step: 1 });
    expect(keyAction('v', data)).toEqual({ type: 'tool', tool: { kind: 'reinforce', level: 2 } });
    expect(keyAction('ñ', data)).toBeNull();
  });
});

describe('mensajes de la mano', () => {
  const ctx = (type: 'drop' | 'pickUp') => {
    const sb = new Sandbox(data, 1);
    const cmd = type === 'drop' ? { type, tile: { x: 1, y: 1 } } : { type, id: 5 };
    return { cmd, data, state: sb.state, player: LOCAL_PLAYER } as Parameters<
      typeof errorMessage
    >[1];
  };
  it('cancelar la llamada sin ninguna activa avisa', () => {
    const sb = new Sandbox(data, 1);
    const ctx = {
      cmd: { type: 'cancelRally' },
      data,
      state: sb.state,
      player: LOCAL_PLAYER,
    } as Parameters<typeof errorMessage>[1];
    expect(errorMessage('INVALID_TARGET', ctx)).toBe('No hay ninguna Llamada a las armas activa.');
  });

  it('soltar fuera de tu territorio y coger criaturas ajenas tienen su texto', () => {
    expect(errorMessage('NOT_OWNER', ctx('drop'))).toContain('ya reclamados como tuyos');
    expect(errorMessage('INVALID_TARGET', ctx('drop'))).toContain('ya reclamados como tuyos');
    expect(errorMessage('NOT_OWNER', ctx('pickUp'))).toContain('otro jugador');
  });
});

describe('mensajes', () => {
  it('todos los códigos de error tienen texto en español', () => {
    for (const code of [
      'NO_GOLD',
      'NO_MANA',
      'INVALID_TARGET',
      'OUT_OF_RANGE',
      'COOLDOWN',
      'NOT_OWNER',
      'RATE_LIMIT',
      'LIMIT_REACHED',
      'INVALID_COMMAND',
    ] as const) {
      expect(errorMessage(code).length).toBeGreaterThan(5);
    }
  });
});

describe('la mano', () => {
  function withCreature() {
    const ctx = setup();
    const c = newCreature(ctx.sandbox.state, rulesOf(data), 1, 'goblin', 9 * 64 + 9);
    ctx.sandbox.state.creatures.push(c);
    return { ...ctx, c };
  }

  it('un clic sobre una criatura propia con la herramienta de excavar la recoge', () => {
    const { input, sent, sandbox, c } = withCreature();
    input.pointerDown(pt(9, 9), 0, false, c.id);
    expect(sent[0]!.cmd).toEqual({ type: 'pickUp', id: c.id });
    expect(sent[0]!.res.ok).toBe(true);
    sandbox.advance(100);
    expect(c.held).toBe(true);
    expect(input.handSize).toBe(1);
  });

  it('un clic sobre una criatura propia la recoge con cualquier herramienta, también la de construir', () => {
    const { input, sent, c } = withCreature();
    for (const tool of [
      { kind: 'build', room: 'lair' },
      { kind: 'claim' },
      { kind: 'reinforce' },
      { kind: 'sell' },
    ] as const) {
      sent.length = 0;
      input.setTool(tool);
      input.pointerDown(pt(9, 9), 0, false, c.id);
      expect(sent[0]!.cmd, tool.kind).toEqual({ type: 'pickUp', id: c.id });
      input.pointerUp(pt(9, 9));
      c.held = false;
      input.pointerDown(pt(9, 9), 2); // sin nada en la mano solo cancela
    }
  });

  it('con un hechizo activo el clic no recoge: lanza el hechizo', () => {
    const { input, sent, c } = withCreature();
    input.setTool({ kind: 'spell', spell: 'haste' });
    input.pointerDown(pt(9, 9), 0, false, c.id);
    expect(sent[0]!.cmd.type).toBe('castSpell');
  });

  it('el clic derecho con criaturas en la mano las suelta donde está el cursor', () => {
    const { input, sent, sandbox, c } = withCreature();
    input.pointerDown(pt(9, 9), 0, false, c.id);
    sandbox.advance(100);
    input.pointerDown(pt(3, 8), 2);
    expect(sent.at(-1)!.cmd).toEqual({ type: 'drop', tile: pt(3, 8) });
    expect(sent.at(-1)!.res.ok).toBe(true);
    sandbox.advance(100);
    expect(c.held).toBe(false);
    expect([Math.floor(c.x), Math.floor(c.y)]).toEqual([3, 8]);
    // Con la mano vacía, el clic derecho vuelve a excavar.
    input.setTool({ kind: 'claim' });
    input.pointerDown(pt(3, 8), 2);
    expect(input.tool).toEqual({ kind: 'dig' });
  });

  it('el clic derecho suelta todas las criaturas de la mano en el tile bajo el cursor', () => {
    const { input, sent, sandbox } = withCreature();
    const crew = [0, 1, 2].map(() => {
      const k = newCreature(sandbox.state, rulesOf(data), 1, 'goblin', 9 * 64 + 9);
      sandbox.state.creatures.push(k);
      return k;
    });
    for (const k of crew) input.pointerDown(pt(9, 9), 0, false, k.id);
    sandbox.advance(100);
    expect(input.handSize).toBe(3);
    sent.length = 0;
    input.pointerDown(pt(3, 8), 2);
    expect(sent.map((s) => s.cmd.type)).toEqual(['drop', 'drop', 'drop']);
    sandbox.advance(100);
    expect(input.handSize).toBe(0);
    expect(crew.every((k) => !k.held && Math.floor(k.x) === 3 && Math.floor(k.y) === 8)).toBe(true);
  });

  it('con la mano llena el cursor muestra si se puede soltar ahí', () => {
    const { input, sandbox, c } = withCreature();
    input.pointerDown(pt(9, 9), 0, false, c.id);
    sandbox.advance(100);
    input.pointerMove(pt(3, 8));
    expect(input.preview()).toEqual({ kind: 'target', tile: pt(3, 8), ok: true });
    input.pointerMove(pt(11, 4));
    expect(input.preview()).toEqual({ kind: 'target', tile: pt(11, 4), ok: false });
  });

  it('B abofetea a la criatura bajo el cursor y respeta el enfriamiento', () => {
    const { input, sent, sandbox, c } = withCreature();
    input.slapHovered(); // sin criatura bajo el cursor: no hace nada
    expect(sent).toHaveLength(0);
    input.pointerMove(pt(9, 9), c.id);
    input.slapHovered();
    expect(sent[0]!.cmd).toEqual({ type: 'slap', id: c.id });
    sandbox.advance(100);
    expect(c.mood).toBe(57);
    input.slapHovered();
    expect(sent[1]!.res).toEqual({ ok: false, error: 'COOLDOWN' });
  });

  it('el atajo B es la bofetada', () => {
    expect(keyAction('b', data)).toEqual({ type: 'slap' });
  });
});

describe('trampas e Imps con el ratón', () => {
  function withTorture() {
    const ctx = setup();
    const { sandbox } = ctx;
    const claimed = data.terrain.findIndex((t) => t.id === 'claimedFloor');
    for (let y = 11; y < 20; y++)
      for (let x = 2; x < 11; x++) {
        sandbox.state.terrain[y * 64 + x] = claimed;
        sandbox.state.owner[y * 64 + x] = 1;
      }
    sandbox.state.mapVersion++;
    sandbox.state.players[0]!.gold = 9000;
    // Taller y Sala de entrenamiento ya construidos (sus requisitos).
    for (const [i, type] of ['trainingRoom', 'workshop'].entries())
      sandbox.state.rooms.push({
        id: 90 + i,
        type,
        owner: 1,
        tiles: [],
        timer: 0,
        stock: 0,
        piglets: 0,
        pigletTimer: 0,
      });
    sandbox.advance(100);
    ctx.sent.length = 0;
    return ctx;
  }

  it('sin Taller la trampa se rechaza con REQUIRES_ROOM', () => {
    const { input, sent } = setup();
    input.setTool({ kind: 'trap', trap: 'spikeTrap' });
    input.pointerDown(pt(3, 8), 0);
    expect(sent[0]!.res).toEqual({ ok: false, error: 'REQUIRES_ROOM' });
  });

  it('con el Taller, un clic coloca la trampa y el fantasma lo anuncia en verde o rojo', () => {
    const { input, sent, sandbox } = withTorture();
    input.setTool({ kind: 'trap', trap: 'spikeTrap' });
    input.pointerMove(pt(9, 12));
    expect(input.preview()).toEqual({ kind: 'target', tile: pt(9, 12), ok: true });
    input.pointerMove(pt(11, 4));
    expect(input.preview()).toMatchObject({ kind: 'target', ok: false });
    input.pointerDown(pt(9, 12), 0);
    expect(sent[0]!.cmd).toEqual({ type: 'buildTrap', trap: 'spikeTrap', tile: pt(9, 12) });
    expect(sent[0]!.res.ok).toBe(true);
    sandbox.advance(100);
    expect(sandbox.state.traps).toHaveLength(1);
  });

  it('con la herramienta de vender, un clic sobre una trampa propia la desmonta', () => {
    const { input, sent, sandbox } = withTorture();
    input.setTool({ kind: 'trap', trap: 'spikeTrap' });
    input.pointerDown(pt(9, 12), 0);
    sandbox.advance(100);
    sent.length = 0;
    input.setTool({ kind: 'sell' });
    input.pointerDown(pt(9, 12), 0);
    expect(sent[0]!.cmd).toEqual({ type: 'sellTrap', tile: pt(9, 12) });
    sandbox.advance(100);
    expect(sandbox.state.traps).toHaveLength(0);
  });

  it('un clic sobre un Imp propio lo recoge y el clic derecho lo suelta en el tile del cursor', () => {
    const { input, sent, sandbox } = setup();
    const imp = sandbox.state.imps[0]!;
    input.pointerDown(pt(6, 3), 0, false, { kind: 'imp', id: imp.id });
    expect(sent[0]!.cmd).toEqual({ type: 'pickUp', id: imp.id, kind: 'imp' });
    sandbox.advance(100);
    expect(imp.held).toBe(true);
    expect(input.handSize).toBe(1);
    input.pointerDown(pt(4, 9), 2);
    sandbox.advance(100);
    expect(imp.held).toBe(false);
    expect([Math.floor(imp.x), Math.floor(imp.y)]).toEqual([4, 9]);
  });

  it('B también abofetea a los Imps (con su tipo, para que no se confunda con una criatura)', () => {
    const { input, sent, sandbox } = setup();
    const id = sandbox.state.imps[0]!.id;
    input.pointerMove(pt(6, 3), { kind: 'imp', id });
    input.slapHovered();
    expect(sent).toHaveLength(1);
    expect(sent[0]!.cmd).toEqual({ type: 'slap', id, kind: 'imp' });
  });
});

describe('atajos de partida local', () => {
  it('P pausa y [ ] cambian la velocidad', () => {
    const data = loadGameData();
    expect(keyAction('p', data)).toEqual({ type: 'pause' });
    expect(keyAction(']', data)).toEqual({ type: 'speed', step: 1 });
    expect(keyAction('[', data)).toEqual({ type: 'speed', step: -1 });
  });

  it('Tab salta a la siguiente criatura propia', () => {
    expect(keyAction('Tab', loadGameData())).toEqual({ type: 'cycleCreature', step: 1 });
  });

  it('M silencia o activa el sonido', () => {
    expect(keyAction('m', loadGameData())).toEqual({ type: 'mute' });
  });

  it('F9 y F10 son trampas de pruebas', () => {
    const data = loadGameData();
    expect(keyAction('F9', data)).toEqual({ type: 'debug', what: 'resources' });
    expect(keyAction('F10', data)).toEqual({ type: 'debug', what: 'reveal' });
  });
});

describe('bofetada con B', () => {
  it('sobre un Imp envía la bofetada de Imp y sobre una criatura, la de criatura', () => {
    const { input, sent, sandbox } = setup();
    const imp = sandbox.state.imps.find((i) => i.owner === LOCAL_PLAYER)!;
    input.pointerMove(null, { kind: 'imp', id: imp.id });
    input.slapHovered();
    expect(sent[0]!.cmd).toEqual({ type: 'slap', id: imp.id, kind: 'imp' });
    expect(sent[0]!.res.ok).toBe(true);
    input.pointerMove(null, { kind: 'creature', id: 7 });
    input.slapHovered();
    expect(sent[1]!.cmd).toEqual({ type: 'slap', id: 7 });
    input.pointerMove(null, null);
    input.slapHovered();
    expect(sent).toHaveLength(2);
  });
});

describe('cancelar la Llamada a las armas', () => {
  it('envía la orden y, con una llamada activa, la quita', () => {
    const { input, sent, sandbox } = setup();
    expect(input.cancelRally()).toBeUndefined();
    expect(sent.at(-1)!.cmd).toEqual({ type: 'cancelRally' });
    expect(sent.at(-1)!.res).toEqual({ ok: false, error: 'INVALID_TARGET' });
    sandbox.state.players[0]!.mana = 5000;
    input.setTool({ kind: 'spell', spell: 'callToArms' });
    input.pointerDown({ x: 8, y: 4 }, 0);
    sandbox.advance(200);
    expect(sandbox.state.players[0]!.rallyTile).toBeGreaterThanOrEqual(0);
    input.cancelRally();
    expect(sent.at(-1)!.res.ok).toBe(true);
    sandbox.advance(200);
    expect(sandbox.state.players[0]!.rallyTile).toBe(-1);
  });
});

describe('recoger Imps desde la lista', () => {
  it('un Imp propio se recoge y pasa a la mano; uno rival o ya cogido, no', () => {
    const { input, sent, sandbox } = setup();
    const mine = sandbox.state.imps.find((i) => i.owner === LOCAL_PLAYER)!;
    const theirs = sandbox.state.imps.find((i) => i.owner !== LOCAL_PLAYER);
    if (theirs) expect(input.pickUpImp(theirs.id)).toBe(false);
    expect(sent).toEqual([]);
    expect(input.pickUpImp(mine.id)).toBe(true);
    expect(sent.map((s) => s.cmd)).toEqual([{ type: 'pickUp', id: mine.id, kind: 'imp' }]);
    sandbox.advance(100);
    expect(mine.held).toBe(true);
    expect(input.pickUpImp(mine.id)).toBe(false);
    expect(input.handSize).toBe(1);
  });
});

describe('recoger criaturas desde la lista', () => {
  const addCreature = (sandbox: ReturnType<typeof setup>['sandbox'], owner: number) => {
    const c = newCreature(sandbox.state, rulesOf(data), owner, 'goblin', 6 * 64 + 6);
    sandbox.state.creatures.push(c);
    return c;
  };

  it('una criatura propia se recoge y pasa a la mano', () => {
    const { input, sent, sandbox } = setup();
    const mine = addCreature(sandbox, LOCAL_PLAYER);
    expect(input.pickUpCreature(mine.id)).toBe(true);
    expect(sent.map((s) => s.cmd)).toEqual([{ type: 'pickUp', id: mine.id }]);
    expect(sent[0]!.res.ok).toBe(true);
    sandbox.advance(100);
    expect(mine.held).toBe(true);
    expect(input.handSize).toBe(1);
  });

  it('las de otro jugador no se pueden coger: no se envía ni una orden', () => {
    const { input, sent, sandbox } = setup();
    const theirs = addCreature(sandbox, 2);
    expect(input.pickUpCreature(theirs.id)).toBe(false);
    expect(sent).toEqual([]);
    expect(theirs.held).toBe(false);
  });

  it('una que ya está en la mano, o que no existe, tampoco', () => {
    const { input, sent, sandbox } = setup();
    const mine = addCreature(sandbox, LOCAL_PLAYER);
    mine.held = true;
    expect(input.pickUpCreature(mine.id)).toBe(false);
    expect(input.pickUpCreature(99999)).toBe(false);
    expect(sent).toEqual([]);
  });
});

describe('herramientas de suelo y de muro (para apuntar a la cara de un muro)', () => {
  it('excavar, reforzar y quitar marca van al muro; lo demás y soltar lo de la mano, al suelo', () => {
    for (const kind of ['dig', 'reinforce', 'cancelDig'] as const)
      expect(wantsFloor({ kind }, 0), kind).toBe(false);
    expect(wantsFloor({ kind: 'build', room: 'lair' }, 0)).toBe(true);
    expect(wantsFloor({ kind: 'trap', trap: 'basicDoor' }, 0)).toBe(true);
    expect(wantsFloor({ kind: 'claim' }, 0)).toBe(true);
    expect(wantsFloor({ kind: 'spell', spell: 'callToArms' }, 0)).toBe(true);
    expect(wantsFloor({ kind: 'dig' }, 2)).toBe(true);
  });
});

describe('modo teléfono: tocar roca excavable la marca', () => {
  it('con una sala elegida, tocar roca excava y la herramienta sigue siendo la sala', () => {
    const { input, sent, sandbox } = setup();
    input.tapDigsRock = true;
    input.setTool({ kind: 'build', room: 'lair' });
    input.pointerDown(pt(11, 4), 0);
    input.pointerUp(pt(11, 4));
    expect(sent[0]!.cmd).toEqual({ type: 'dig', tiles: [pt(11, 4)] });
    expect(input.tool).toEqual({ kind: 'build', room: 'lair' });
    sandbox.advance(100);
    // Volver a tocarla la desmarca; en suelo propio la sala se construye como siempre.
    input.pointerDown(pt(11, 4), 0);
    input.pointerUp(pt(11, 4));
    expect(sent[1]!.cmd).toEqual({ type: 'cancelDig', tiles: [pt(11, 4)] });
    input.pointerDown(pt(6, 2), 0);
    input.pointerUp(pt(6, 2));
    expect(sent[2]!.cmd.type).toBe('buildRoom');
  });

  it('sin el modo teléfono, la sala sobre roca no excava', () => {
    const { input, sent } = setup();
    input.setTool({ kind: 'build', room: 'lair' });
    input.pointerDown(pt(11, 4), 0);
    input.pointerUp(pt(11, 4));
    expect(sent[0]?.cmd.type).not.toBe('dig');
  });
});

describe('pulsar otra vez la herramienta elegida', () => {
  it('reconoce la misma herramienta (y no otra del mismo tipo)', () => {
    expect(sameTool({ kind: 'build', room: 'lair' }, { kind: 'build', room: 'lair' })).toBe(true);
    expect(sameTool({ kind: 'build', room: 'lair' }, { kind: 'build', room: 'hatchery' })).toBe(
      false,
    );
    expect(sameTool({ kind: 'dig' }, { kind: 'dig' })).toBe(true);
    expect(sameTool({ kind: 'dig' }, { kind: 'claim' })).toBe(false);
  });
});

describe('modo teléfono: tocar abofetea; Agarrar coge y suelta', () => {
  it('tocar una criatura o un Imp propio lo abofetea en vez de cogerlo', () => {
    const { input, sent, sandbox } = setup();
    const c = newCreature(sandbox.state, rulesOf(data), 1, 'goblin', 9 * 64 + 9);
    sandbox.state.creatures.push(c);
    const imp = sandbox.state.imps[0]!;
    input.tapSlaps = true;
    input.pointerDown(pt(9, 9), 0, false, c.id);
    expect(sent[0]!.cmd).toEqual({ type: 'slap', id: c.id });
    sandbox.advance(100);
    input.pointerDown(pt(6, 3), 0, false, { kind: 'imp', id: imp.id });
    expect(sent.at(-1)!.cmd).toEqual({ type: 'slap', id: imp.id, kind: 'imp' });
    expect(input.handSize).toBe(0);
  });

  it('con Agarrar, tocar coge (también en el teléfono) y tocar el suelo suelta lo que hay en la mano', () => {
    const { input, sent, sandbox } = setup();
    const imp = sandbox.state.imps[0]!;
    input.tapSlaps = true;
    input.setTool({ kind: 'grab' });
    input.pointerDown(pt(6, 3), 0, false, { kind: 'imp', id: imp.id });
    expect(sent[0]!.cmd).toEqual({ type: 'pickUp', id: imp.id, kind: 'imp' });
    sandbox.advance(100);
    expect(input.handSize).toBe(1);
    input.pointerMove(pt(4, 9));
    expect(input.preview().kind).toBe('target'); // con algo en la mano, el cursor marca dónde soltar
    input.pointerDown(pt(4, 9), 0);
    expect(sent.at(-1)!.cmd).toEqual({ type: 'drop', tile: pt(4, 9) });
    sandbox.advance(100);
    expect(input.handSize).toBe(0);
    // Con la mano vacía, Agarrar sobre el suelo no hace nada.
    const before = sent.length;
    input.pointerDown(pt(4, 9), 0);
    expect(sent.length).toBe(before);
    expect(input.preview().kind).toBe('none');
  });

  it('Agarrar es la sexta orden (tecla 6)', () => {
    expect(keyAction('6', data, { menu: 'orders' })).toEqual({
      type: 'tool',
      tool: { kind: 'grab' },
    });
  });
});
