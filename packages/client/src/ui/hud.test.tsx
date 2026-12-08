import { describe, expect, it } from 'vitest';
import { render } from 'preact-render-to-string';
import { applyCommand, newCreature, rulesOf, step } from '@dm/shared';
import { loadGameData } from '../data/loadGameData';
import { LOCAL_PLAYER, Sandbox } from '../sandbox/sandbox';
import type { Menu } from '../input/keymap';
import { Hud } from './Hud';
import { buildHudModel, formatClock } from './hudModel';

const data = loadGameData();
const imp = (m: ReturnType<typeof buildHudModel>) => m.spells.find((x) => x.id === 'createImp')!;
const fresh = () => new Sandbox(data, 1);
const dig = { kind: 'dig' } as const;

/** El texto que se ve, sin etiquetas. */
const textOf = (html: string) => html.replace(/<[^>]+>/g, '');

describe('buildHudModel', () => {
  it('la tarjeta del Cementerio dice cuántos Esqueletos llevas y cuándo toca el Vampiro (o que espera cama)', () => {
    const sb = fresh();
    const me = sb.state.players.find((p) => p.id === LOCAL_PLAYER)!;
    const note = () =>
      buildHudModel(sb.state, data, LOCAL_PLAYER, dig, []).rooms.find((r) => r.id === 'graveyard')!
        .card.note;
    me.skeletonsRaised = 7;
    expect(note()).toContain('Llevas 7 Esqueletos levantados: el próximo Vampiro, con el 10.º.');
    me.skeletonsRaised = 10;
    me.graveSummons = 0;
    expect(note()).toContain('Tu Vampiro espera una cama libre');
    me.graveSummons = 1;
    expect(note()).toContain('el próximo Vampiro, con el 20.º');
  });

  it('muestra el oro, la capacidad, el maná y los Imps del inicio', () => {
    const sb = fresh();
    const m = buildHudModel(sb.state, data, LOCAL_PLAYER, dig, []);
    expect(m.gold).toBe(5000);
    expect(m.goldCapacity).toBe(9000);
    expect(m.goldFull).toBe(false);
    expect(m.mana).toBe(1000);
    expect(m.manaMax).toBe(1500);
    expect(m.manaRegen).toBeCloseTo(12.1);
    expect(m.imps).toBe(4);
    expect(m.impsMax).toBe(15);
    expect(m.clock).toBe('00:00');
  });

  it('la población muestra criaturas actuales sobre el máximo y se marca llena', () => {
    const sb = fresh();
    const empty = buildHudModel(sb.state, data, 1, dig, []).population;
    // Sin Guarida ni salas de criaturas no cabe nadie: 0/0 y llena.
    expect(empty.count).toBe(0);
    expect(empty.max).toBe(0);
    expect(empty.full).toBe(true);
    expect(empty.hint).toContain('camas de Guarida 0');
    expect(empty.hint).toContain('construye más Guarida');
  });

  it('Reforzar II sale bloqueado hasta tener un Taller de nivel 10 y dice qué pide y cuánto tarda', () => {
    const sb = fresh();
    const find = () =>
      buildHudModel(sb.state, data, 1, dig, []).walls.find((t) => t.id === 'reinforce2')!;
    expect(find()).toMatchObject({
      hotkey: '2',
      locked: true,
      tool: { kind: 'reinforce', level: 2 },
    });
    expect(find().hint).toContain('Taller de nivel 10');
    sb.state.rooms.push({
      id: 999,
      type: 'workshop',
      owner: 1,
      tiles: Array.from({ length: 10 }, (_, k) => 20 * 64 + k),
      timer: 0,
      stock: 0,
      piglets: 0,
      pigletTimer: 0,
    });
    expect(find().locked).toBe(false);
    expect(find().hint).toContain('30 s');
  });

  it('cuenta los Imps propios que holgazanean', () => {
    const sb = fresh();
    expect(buildHudModel(sb.state, data, 1, dig, []).impsLoafing).toBe(0);
    const mine = sb.state.imps.filter((i) => i.owner === 1);
    mine[0]!.loafUntil = sb.state.tick + 50;
    mine[1]!.loafUntil = sb.state.tick + 50;
    mine[2]!.loafUntil = sb.state.tick - 1; // ya se le pasó
    expect(buildHudModel(sb.state, data, 1, dig, []).impsLoafing).toBe(2);
  });

  it('la lista de criaturas permite recogerlas (clic) y centrarlas (mira); la que va en la mano sale desactivada', () => {
    const sb = fresh();
    const rules = rulesOf(data);
    const a = newCreature(sb.state, rules, 1, 'troll', 9 * 64 + 9);
    const b = newCreature(sb.state, rules, 1, 'goblin', 9 * 64 + 9);
    b.held = true;
    sb.state.creatures.push(a, b);
    const out = render(<Hud model={buildHudModel(sb.state, data, 1, dig, [])} onTool={() => {}} />);
    expect(out).toContain('recogerla');
    expect(out).toContain('Ver su ficha');
    expect(out).toContain('Ya la llevas en la mano');
    expect(out.match(/class="locate"/g)).toHaveLength(2);
    expect(out).toMatch(/creature [a-z]+ held" disabled/);
  });

  it('una criatura en combate sale en la lista sin poder recogerse', () => {
    const sb = fresh();
    const rules = rulesOf(data);
    const fighting = newCreature(sb.state, rules, 1, 'troll', 9 * 64 + 9);
    fighting.goal = 'combat';
    const calm = newCreature(sb.state, rules, 1, 'goblin', 9 * 64 + 9);
    sb.state.creatures.push(fighting, calm);
    const model = buildHudModel(sb.state, data, 1, dig, []);
    expect(model.creatures.map((c) => [c.name, c.inCombat])).toEqual([
      ['Troll', true],
      ['Goblin', false],
    ]);
    const out = render(<Hud model={model} onTool={() => {}} />);
    expect(out).toContain('Está en combate: no se puede retirar del mapa');
    expect(out).toContain('recogerla'); // la tranquila sí se puede
  });

  it('el chip de comida (cerditos) solo sale con un Criadero y dice la cuenta y el tope', () => {
    const sb = fresh();
    expect(buildHudModel(sb.state, data, 1, dig, []).piglets).toBeNull();
    sb.state.rooms.push({
      id: 90,
      type: 'hatchery',
      owner: 1,
      tiles: [3 * 64 + 3, 3 * 64 + 4],
      timer: 0,
      stock: 0,
      piglets: 5,
      pigletTimer: 0,
    });
    const piglets = buildHudModel(sb.state, data, 1, dig, []).piglets!;
    expect(piglets.count).toBe(5);
    expect(piglets.cap).toBe(0); // sin Guarida no hay población máxima: no se crían más
    expect(piglets.hint).toContain('30 %');
    expect(piglets.hint).toContain('70 %');
    const out = render(<Hud model={buildHudModel(sb.state, data, 1, dig, [])} onTool={() => {}} />);
    expect(out).toContain('title="Comida: 5 de 0.');
    expect(textOf(out)).toContain('🐷5/0');
  });

  it('el botón de la sala que se coloca enseña el coste en vivo en vez del precio base', () => {
    const sb = fresh();
    const model = buildHudModel(sb.state, data, 1, { kind: 'build', room: 'library' }, []);
    const plain = render(<Hud model={model} onTool={() => {}} />);
    expect(plain).not.toContain('▸');
    const live = render(
      <Hud
        model={model}
        onTool={() => {}}
        menu="rooms"
        liveCost={{ room: 'library', cost: 896, tone: 'ok' }}
      />,
    );
    expect(live).toContain('cost live ok');
    expect(live).toContain('▸ 896');
    // Solo cambia el botón de esa sala.
    expect(live.match(/▸/g)).toHaveLength(1);
    const poor = render(
      <Hud
        model={model}
        onTool={() => {}}
        menu="rooms"
        liveCost={{ room: 'library', cost: 9999, tone: 'poor' }}
      />,
    );
    expect(poor).toContain('cost live poor');
  });

  it('con una Llamada a las armas activa sale "Cancelar llamada" con los segundos que quedan', () => {
    const sb = fresh();
    expect(buildHudModel(sb.state, data, 1, dig, []).rally).toBeNull();
    expect(
      render(<Hud model={buildHudModel(sb.state, data, 1, dig, [])} onTool={() => {}} />),
    ).not.toContain('Cancelar llamada');
    sb.state.players[0]!.rallyTile = 4 * 64 + 8;
    sb.state.players[0]!.rallyUntil = sb.state.tick + 150;
    const model = buildHudModel(sb.state, data, 1, dig, []);
    expect(model.rally).toEqual({ secondsLeft: 15 });
    const out = render(<Hud model={model} onTool={() => {}} />);
    expect(out).toContain('Cancelar llamada');
    expect(out).toContain('15 s');
    // Caducada: ya no sale.
    sb.state.tick += 200;
    expect(buildHudModel(sb.state, data, 1, dig, []).rally).toBeNull();
  });

  it('una criatura derrotada sale en la lista con su cuenta atrás y sin poder recogerse', () => {
    const sb = fresh();
    const rules = rulesOf(data);
    const c = newCreature(sb.state, rules, 1, 'goblin', 9 * 64 + 9);
    c.hp = 0;
    c.downedUntil = sb.state.tick + 450; // 45 s
    sb.state.creatures.push(c);
    const model = buildHudModel(sb.state, data, 1, dig, []);
    expect(model.creatures[0]).toMatchObject({
      downedSeconds: 45,
      activity: 'Derrotada y aturdida',
    });
    const out = render(<Hud model={model} onTool={() => {}} />);
    expect(out).toContain('Derrotada y aturdida · 45 s');
    expect(out).toContain('un Imp puede llevarla a la Guarida');
    expect(out).toMatch(/creature [a-z]+ held" disabled/);
  });

  it('avisa de Tesorería llena', () => {
    const sb = fresh();
    sb.state.players[0]!.gold = 9000;
    expect(buildHudModel(sb.state, data, 1, dig, []).goldFull).toBe(true);
  });

  it('lista las 12 salas con tecla (el Foso con - y la Prisión con =), coste mínimo y si alcanza el oro', () => {
    const sb = fresh();
    const m = buildHudModel(sb.state, data, 1, dig, []);
    expect(m.rooms.map((r) => [r.hotkey, r.id, r.minCost])).toEqual([
      ['1', 'lair', 300],
      ['2', 'hatchery', 150],
      ['3', 'treasury', 100],
      ['4', 'trainingRoom', 300],
      ['5', 'library', 250],
      ['6', 'tortureChamber', 400],
      ['7', 'workshop', 200],
      ['8', 'graveyard', 350],
      ['9', 'temple', 600],
      ['0', 'casino', 350],
      ['-', 'combatPit', 450],
      ['=', 'prison', 200],
    ]);
    // El coste mínimo es el de 1 tile: con 5.000 de oro alcanza todo.
    expect(m.rooms.every((r) => r.affordable)).toBe(true);
    sb.state.players[0]!.gold = 250;
    const poor = buildHudModel(sb.state, data, 1, dig, []).rooms;
    expect(poor.filter((r) => r.affordable).map((r) => r.id)).toEqual([
      'hatchery',
      'treasury',
      'library',
      'workshop',
      'prison',
    ]);
  });

  it('las salas con requisitos salen bloqueadas y nombran lo que falta', () => {
    const sb = fresh();
    const rooms = buildHudModel(sb.state, data, 1, dig, []).rooms;
    const by = (id: string) => rooms.find((r) => r.id === id)!;
    expect(rooms.filter((r) => !r.available).map((r) => r.id)).toEqual([
      'workshop',
      'graveyard',
      'temple',
      'casino',
      'combatPit',
    ]);
    expect(by('workshop').requires).toBe('Sala de entrenamiento');
    expect(by('casino').requires).toBe('Sala de entrenamiento');
    expect(by('graveyard').requires).toBe('Biblioteca');
    expect(by('temple').requires).toBe('Cámara de tortura y Cementerio');
    expect(by('lair').requires).toBe('');
    // Al construir el requisito, la sala se desbloquea.
    sb.state.rooms.push({
      id: 90,
      type: 'trainingRoom',
      owner: 1,
      tiles: [],
      timer: 0,
      stock: 0,
      piglets: 0,
      pigletTimer: 0,
    });
    const after = buildHudModel(sb.state, data, 1, dig, []).rooms;
    expect(after.find((r) => r.id === 'workshop')!.available).toBe(true);
    expect(after.find((r) => r.id === 'graveyard')!.available).toBe(false);
  });

  it('marca la herramienta activa', () => {
    const sb = fresh();
    const m = buildHudModel(sb.state, data, 1, { kind: 'build', room: 'lair' }, []);
    expect(m.rooms.find((r) => r.id === 'lair')!.active).toBe(true);
    expect(m.tools.some((t) => t.active)).toBe(false);
    expect(
      buildHudModel(sb.state, data, 1, { kind: 'claim' }, []).tools.find((t) => t.id === 'claim')!
        .active,
    ).toBe(true);
  });

  it('el hechizo Crear Imp muestra su coste, que sube con cada Imp extra, y su enfriamiento', () => {
    const sb = fresh();
    expect(imp(buildHudModel(sb.state, data, 1, dig, []))).toMatchObject({
      cost: 500,
      cooldownLeft: 0,
      affordable: true,
    });
    applyCommand(sb.state, data, 1, {
      type: 'castSpell',
      spell: 'createImp',
      target: { x: 3, y: 8 },
    });
    step(sb.state, data);
    const m = buildHudModel(sb.state, data, 1, dig, []);
    expect(imp(m).cost).toBe(600);
    expect(imp(m).cooldownLeft).toBeGreaterThan(1.5);
    sb.state.players[0]!.mana = 10;
    expect(imp(buildHudModel(sb.state, data, 1, dig, [])).affordable).toBe(false);
  });

  it('los avisos activos pasan al HUD en el mismo orden', () => {
    const sb = fresh();
    const notices = [
      { text: 'Primero', tick: 0 },
      { text: 'Segundo', tick: 3 },
    ];
    expect(buildHudModel(sb.state, data, 1, dig, notices).notices).toEqual(['Primero', 'Segundo']);
  });

  it('lista las criaturas propias con nivel, ánimo, vida y lo que hacen', () => {
    const sb = fresh();
    const goblin = newCreature(sb.state, rulesOf(data), 1, 'goblin', 9 * 64 + 9);
    goblin.hp = 750;
    goblin.goal = 'training';
    goblin.mode = 'acting';
    sb.state.creatures.push(goblin);
    const other = newCreature(sb.state, rulesOf(data), 2, 'troll', 9 * 64 + 9);
    sb.state.creatures.push(other);
    const m = buildHudModel(sb.state, data, 1, dig, []);
    expect(m.creatures).toHaveLength(1);
    expect(m.creatures[0]).toMatchObject({
      name: 'Goblin',
      level: 1,
      band: 'neutral',
      bandName: 'Neutral',
      activity: 'Entrenando',
      hpFraction: 0.5,
      held: false,
    });
  });

  it('cuenta la mano y los segundos que faltan para el día de pago', () => {
    const sb = fresh();
    expect(buildHudModel(sb.state, data, 1, dig, []).payday).toBe(300);
    sb.state.tick = 300;
    expect(buildHudModel(sb.state, data, 1, dig, []).payday).toBe(270);
    sb.state.players[0]!.hand = [
      { kind: 'creature', id: 1 },
      { kind: 'imp', id: 1 },
    ];
    expect(buildHudModel(sb.state, data, 1, dig, []).hand).toEqual({ count: 2, capacity: 10 });
  });

  it('el reloj da minutos y segundos de juego', () => {
    expect(formatClock(0, 10)).toBe('00:00');
    expect(formatClock(605, 10)).toBe('01:00');
    expect(formatClock(36_000, 10)).toBe('60:00');
  });

  it('un jugador que no existe es un error claro', () => {
    expect(() => buildHudModel(fresh().state, data, 9, dig, [])).toThrow(/jugador 9/);
  });
});

describe('Hud', () => {
  const html = (
    over: (m: ReturnType<typeof buildHudModel>) => void = () => {},
    menu: Menu | null = null,
    page: number | null = null,
  ) => {
    const sb = fresh();
    const model = buildHudModel(sb.state, data, 1, dig, []);
    over(model);
    return render(<Hud model={model} onTool={() => {}} menu={menu} menuPage={page} />);
  };

  it('pinta oro, maná, Imps y, con su menú abierto, las salas y los hechizos', () => {
    const out = html();
    const text = textOf(out);
    expect(text).toContain('Oro 5000/9000');
    // El maná sobre su máximo y lo que sube por segundo.
    expect(text).toMatch(/Maná 1000\/[\d.]+ \+[\d.]+\/s/);
    expect(text).toContain('⛏4/15');
    expect(out).toContain('title="Imps: 4 de 15"');
    const rooms = html(undefined, 'rooms');
    for (const name of ['Guarida', 'Criadero', 'Tesorería', 'Sala de entrenamiento', 'Biblioteca'])
      expect(rooms).toContain(name);
    expect(html(undefined, 'spells')).toContain('Crear Imp');
  });

  it('con el menú cerrado solo salen las tres categorías con su tecla, y la herramienta elegida en la suya', () => {
    const out = html();
    expect(out.match(/btn category/g)?.length).toBe(3);
    for (const label of ['Construir', 'Hechizos', 'Órdenes']) expect(out).toContain(label);
    expect(out).not.toContain('>Guarida<');
    expect(out).not.toContain('>Crear Imp<');
    expect(out).not.toContain('Trampa de pinchos');
    // Excavar es la herramienta de partida: Órdenes la nombra.
    expect(out).toContain('>Excavar<');
    const sb = fresh();
    const lair = buildHudModel(sb.state, data, 1, { kind: 'build', room: 'lair' }, []);
    expect(render(<Hud model={lair} onTool={() => {}} />)).toContain('>Guarida<');
  });

  it('Construir se abre en tres grupos y cada grupo enseña lo suyo con las teclas 1 a 9 y 0', () => {
    const build = html(undefined, 'build');
    for (const g of ['Salas', 'Trampas', 'Estructuras']) expect(build).toContain(g);
    expect(build).not.toContain('>Guarida<');
    const structures = html(undefined, 'structures');
    for (const name of ['Reforzar', 'Reforzar II', 'Puerta básica', 'Muro de pinchos'])
      expect(structures).toContain(name);
    expect(structures).toContain('Construir › Estructuras');
    expect(structures).not.toContain('Trampa de pinchos');
    const orders = html(undefined, 'orders');
    for (const name of ['Excavar', 'Reclamar', 'Quitar marca', 'Vender'])
      expect(orders).toContain(name);
  });

  it('con más de 5 opciones el menú va de 5 en 5 con flechas a los lados; con la activa, en su página', () => {
    const page0 = html(undefined, 'rooms');
    expect(page0.match(/class="menu-arrow/g)?.length).toBe(2);
    // Están todas (las teclas eligen cualquiera), pero solo 5 a la vista.
    expect(page0.match(/room-card-title/g)?.length).toBe(12);
    const visible = (out: string) =>
      [...out.matchAll(/<button class="btn has-card([^"]*)"[^>]*>.*?room-card-title">([^<]+)</g)]
        .filter((m) => !m[1]!.includes('off-page'))
        .map((m) => m[2]);
    expect(visible(page0)).toEqual([
      'Guarida',
      'Criadero',
      'Tesorería',
      'Sala de entrenamiento',
      'Biblioteca',
    ]);
    expect(visible(html(undefined, 'rooms', 2))).toEqual(['Foso de combate', 'Prisión']);
    // Sin página elegida, se ve la de la herramienta activa (el Foso, la undécima).
    const sb = fresh();
    const pit = buildHudModel(sb.state, data, 1, { kind: 'build', room: 'combatPit' }, []);
    const shown = render(<Hud model={pit} onTool={() => {}} menu="rooms" />);
    expect(visible(shown)).toEqual(['Foso de combate', 'Prisión']);
    // Construir tiene 3 grupos: sin flechas.
    expect(html(undefined, 'build')).not.toContain('menu-arrow');
  });

  it('la vida del Corazón sale arriba en una barra roja', () => {
    const out = html((m) => {
      m.heartHp = 2000;
      m.heartMaxHp = 8000;
    });
    expect(out).toContain('class="bar heart"');
    expect(out).toContain('♥ 2000');
    expect(out).toContain('width:25%');
  });

  it('muestra el aviso cuando lo hay y no cuando no', () => {
    expect(html()).not.toContain('class="notice"');
    expect(html((m) => (m.notices = ['La Tesorería está llena.']))).toContain(
      'La Tesorería está llena.',
    );
  });

  it('marca la Tesorería llena y las salas que no se pueden pagar', () => {
    expect(html((m) => (m.goldFull = true))).toContain('LLENA');
    const poor = html((m) => m.rooms.forEach((r) => (r.affordable = false)), 'rooms');
    expect(poor.match(/btn has-card poor/g)?.length).toBe(7);
  });

  it('cada criatura de la lista dice con iconos lo que le pasa, y las que necesitan algo van primero', () => {
    const sb = fresh();
    const rules = rulesOf(data);
    const ok = newCreature(sb.state, rules, 1, 'troll', 9 * 64 + 9);
    const sad = newCreature(sb.state, rules, 1, 'goblin', 9 * 64 + 10);
    sb.state.creatures.push(ok, sad);
    sad.band = 'angry';
    sad.payPending = true;
    sad.poisonedSince = 0;
    sad.hunger = data.economy.hunger.max;
    sad.hp = 1;
    const rows = buildHudModel(sb.state, data, 1, dig, []).creatures;
    expect(rows[0]!.id).toBe(sad.id);
    expect(rows[0]!.needs.map((n) => n.icon)).toEqual(['✚', '💢', '🍖', '☠', '💰']);
    expect(rows[1]!.needs).toEqual([]);
    const out = render(<Hud model={buildHudModel(sb.state, data, 1, dig, [])} onTool={() => {}} />);
    expect(out).toContain('class="cneeds"');
    expect(out).toContain('Sin cobrar');
  });

  it('sin criaturas, la lista dice por qué', () => {
    const sb = fresh();
    const m = buildHudModel(sb.state, data, 1, dig, []);
    expect(m.creatures).toEqual([]);
    expect(m.creaturesEmptyHint).toContain('Guarida');
    expect(render(<Hud model={m} onTool={() => {}} />)).toContain('class="list-empty"');
  });

  it('pinta la lista de criaturas con su actividad y el contador de pago y de la mano', () => {
    const sb = fresh();
    const c = newCreature(sb.state, rulesOf(data), 1, 'troll', 9 * 64 + 9);
    sb.state.creatures.push(c);
    sb.state.players[0]!.hand = [{ kind: 'creature', id: c.id }];
    const out = render(<Hud model={buildHudModel(sb.state, data, 1, dig, [])} onTool={() => {}} />);
    expect(textOf(out)).toContain('Criaturas (1)');
    expect(out).toContain('Troll');
    expect(out).toContain('Descansando');
    expect(out).toContain('cobran dentro de 300 s');
    expect(textOf(out)).toContain('✋1/10');
    expect(out).toContain('Criaturas en tu mano: 1 de 10');
  });

  it('sin criaturas la lista sale igual (con los Imps), pero sin contador de mano', () => {
    const out = html();
    expect(textOf(out)).toContain('Criaturas (0)');
    expect(textOf(out)).toContain('Imps (4)');
    expect(out).not.toContain('Mano ');
  });

  it('la lista tiene dos pestañas: Criaturas (por defecto) e Imps, con su estado, vida y tarea', () => {
    const sb = fresh();
    const c = newCreature(sb.state, rulesOf(data), 1, 'troll', 9 * 64 + 9);
    sb.state.creatures.push(c);
    const ownImp = sb.state.imps.find((i) => i.owner === 1)!;
    ownImp.loafUntil = sb.state.tick + 50;
    const model = buildHudModel(sb.state, data, 1, dig, []);
    const creaturesTab = render(<Hud model={model} onTool={() => {}} />);
    expect(textOf(creaturesTab)).toContain('Criaturas (1)');
    expect(creaturesTab).toContain('Troll');
    expect(creaturesTab).not.toContain('Holgazaneando');
    const impsTab = render(<Hud model={model} onTool={() => {}} listTab="imps" />);
    expect(textOf(impsTab)).toContain('Imps (4)');
    expect(impsTab).not.toContain('Troll');
    expect(impsTab).toContain('Holgazaneando');
    expect(impsTab.match(/class="creature imp/g)?.length).toBe(4);
    expect(impsTab.match(/class="hpfill"/g)?.length).toBe(4);
    expect(impsTab).toContain('list-tab active');
  });
});

describe('filas de Imps', () => {
  it('dicen qué tarea hacen (excavar, minar oro), si holgazanean, el oro que llevan y su vida', () => {
    const sb = fresh();
    const { state } = sb;
    const rules = rulesOf(data);
    const mine = state.imps.filter((i) => i.owner === 1);
    const [a, b, c] = mine as [(typeof mine)[0], (typeof mine)[0], (typeof mine)[0]];
    const gold = data.terrain.findIndex((t) => t.goldPerTile !== undefined);
    const earth = data.terrain.findIndex((t) => t.id === 'earth');
    state.terrain[3 * 64 + 3] = gold;
    state.terrain[3 * 64 + 4] = earth;
    const task = (id: number, tile: number) => ({
      id,
      owner: 1,
      kind: 'dig' as const,
      tile,
      reservedBy: 0,
      blockedVersion: -1,
      auto: false,
    });
    state.tasks.push(task(900, 3 * 64 + 3), task(901, 3 * 64 + 4));
    Object.assign(a, { goal: 'task', mode: 'working', taskId: 900 });
    Object.assign(b, { goal: 'task', mode: 'moving', taskId: 901 });
    Object.assign(c, { goal: 'haul', carry: 120, hp: rules.imp.base.hp / 2 });
    const rows = buildHudModel(state, data, 1, dig, []).impList;
    expect(rows.map((r) => r.id)).toEqual(mine.map((i) => i.id));
    expect(rows[0]!.activity).toBe('Minando oro');
    expect(rows[1]!.activity).toBe('Va a excavar');
    expect(rows[2]).toMatchObject({ activity: 'Lleva oro a la Tesorería', carry: 120 });
    expect(rows[2]!.hpFraction).toBeCloseTo(0.5);
    // Los Imps rivales no salen.
    expect(rows.every((r) => mine.some((i) => i.id === r.id))).toBe(true);
  });
});

describe('hechizos y fin de partida en el HUD', () => {
  it('lista los ocho hechizos con su tecla (1 a 8 en el menú E), su coste y a qué se apunta', () => {
    const sb = fresh();
    sb.state.players[0]!.mana = 1500;
    const m = buildHudModel(sb.state, data, 1, dig, []);
    expect(m.spells.map((x) => [x.hotkey, x.id, x.cost, x.target])).toEqual([
      ['1', 'createImp', 500, 'tile'],
      ['2', 'callToArms', 600, 'tile'],
      ['3', 'haste', 300, 'creature'],
      ['4', 'heal', 400, 'creature'],
      ['5', 'lightning', 500, 'tile'],
      ['6', 'quake', 1000, 'tile'],
      ['7', 'possess', 500, 'creature'],
      ['8', 'retreat', 300, 'tile'],
    ]);
    expect(m.spells.every((x) => x.affordable && x.cooldownLeft === 0)).toBe(true);
    // Poseer pide un Templo de nivel 10.
    expect(m.spells.find((x) => x.id === 'possess')!.requires).toBe('Templo de nivel 10');
    expect(m.spells.find((x) => x.id === 'heal')!.requires).toBe('');
    expect(m.spells.find((x) => x.id === 'quake')!.hint).toContain('30 s');
  });

  it('marca el hechizo activo y los que no se pueden pagar', () => {
    const sb = fresh();
    sb.state.players[0]!.mana = 350;
    const m = buildHudModel(sb.state, data, 1, { kind: 'spell', spell: 'heal' }, []);
    expect(m.spells.find((x) => x.id === 'heal')!.active).toBe(true);
    expect(m.spells.filter((x) => !x.affordable).map((x) => x.id)).toEqual([
      'createImp',
      'callToArms',
      'heal',
      'lightning',
      'quake',
      'possess',
    ]);
  });

  it('con un solo jugador no hay botón de rendirse ni pantalla final', () => {
    const m = buildHudModel(fresh().state, data, 1, dig, []);
    expect(m.canSurrender).toBe(false);
    expect(m.gameOver).toBeNull();
  });

  it('con rival se puede rendir; y el resultado se cuenta desde el punto de vista del jugador', () => {
    const sb = new Sandbox(data, 1, { opponent: true });
    expect(buildHudModel(sb.state, data, 1, dig, []).canSurrender).toBe(true);
    sb.state.status = 'ended';
    sb.state.result = { winners: [1], reason: 'lastStanding', tick: 6000 };
    const win = buildHudModel(sb.state, data, 1, dig, []);
    expect(win.gameOver).toMatchObject({ outcome: 'victory', title: '¡Victoria!' });
    expect(win.gameOver!.detail).toContain('10:00');
    expect(win.canSurrender).toBe(false);
    expect(buildHudModel(sb.state, data, 2, dig, []).gameOver).toMatchObject({
      outcome: 'defeat',
      title: 'Derrota',
    });
    sb.state.result = { winners: [1, 2], reason: 'draw', tick: 100 };
    expect(buildHudModel(sb.state, data, 1, dig, []).gameOver!.outcome).toBe('draw');
    sb.state.result = { winners: [1], reason: 'timeout', tick: 27000 };
    expect(buildHudModel(sb.state, data, 1, dig, []).gameOver!.detail).toContain('desempate');
  });

  it('el HUD pinta los cinco hechizos, las fichas cortas de arriba (sin rendirse) y la pantalla final', () => {
    const sb = new Sandbox(data, 1, { opponent: true });
    const model = buildHudModel(sb.state, data, 1, dig, []);
    const out = render(<Hud model={model} onTool={() => {}} menu="spells" />);
    for (const n of ['Crear Imp', 'Llamada a las armas', 'Acelerar', 'Curar', 'Rayo'])
      expect(out).toContain(n);
    // Rendirse ya no está en la barra (se pulsaba sin querer junto a los ajustes): va en Ajustes.
    expect(out).not.toContain('Rendirse');
    // Las fichas de arriba son cortas, con el texto completo en la ayuda.
    expect(out).toContain('title="Imps: ');
    expect(out).toContain('title="Día de pago: tus criaturas cobran dentro de');
    expect(out).toContain('title="Corazón de la mazmorra:');
    sb.state.status = 'ended';
    sb.state.result = { winners: [2], reason: 'lastStanding', tick: 3000 };
    const over = render(
      <Hud model={buildHudModel(sb.state, data, 1, dig, [])} onTool={() => {}} />,
    );
    expect(over).toContain('Derrota');
    expect(over).toContain('Jugar de nuevo');
    expect(over).not.toContain('Rendirse');
  });
});

describe('trampas en el HUD', () => {
  it('lista las trampas con su tecla (1 a 9 y 0 en Construir › Trampas), coste y sala que piden', () => {
    const sb = fresh();
    const m = buildHudModel(sb.state, data, 1, dig, []);
    expect(m.traps.map((t) => [t.hotkey, t.id, t.cost, t.requires, t.available])).toEqual([
      ['1', 'spikeTrap', 400, 'Taller', false],
      ['2', 'boulderTrap', 700, 'Taller', false],
      ['3', 'crushingWalls', 900, 'Taller', false],
      ['4', 'frostTrap', 550, 'Taller, Cámara de tortura y Biblioteca', false],
      ['5', 'fireTrap', 600, 'Taller, Cámara de tortura y Biblioteca', false],
      ['6', 'lightningTrap', 750, 'Taller, Cámara de tortura y Biblioteca', false],
      ['7', 'arrowTrap', 800, 'Taller de nivel 10', false],
      ['8', 'flameThrower', 1000, 'Taller de nivel 10', false],
      ['9', 'glueTrap', 600, 'Taller de nivel 10', false],
      ['0', 'poisonCloud', 900, 'Taller de nivel 10', false],
    ]);
  });

  it('las trampas del Taller de nivel 10 y la mejora de trampas se desbloquean con un Taller de 10 tiles', () => {
    const sb = fresh();
    const ws = (tiles: number) => ({
      id: 95,
      type: 'workshop',
      owner: 1,
      tiles: Array.from({ length: tiles }, (_, k) => k),
      timer: 0,
      stock: 0,
      piglets: 0,
      pigletTimer: 0,
    });
    sb.state.rooms.push(ws(9));
    let m = buildHudModel(sb.state, data, 1, dig, []);
    expect(m.traps.find((t) => t.id === 'arrowTrap')).toMatchObject({
      available: false,
      requires: 'Taller de nivel 10',
    });
    expect(m.tools.find((t) => t.id === 'upgradeTrap')).toMatchObject({
      locked: true,
      hotkey: '5',
    });
    sb.state.rooms = sb.state.rooms.filter((r) => r.id !== 95);
    sb.state.rooms.push(ws(10));
    m = buildHudModel(sb.state, data, 1, dig, []);
    expect(m.traps.find((t) => t.id === 'arrowTrap')!.available).toBe(true);
    expect(m.tools.find((t) => t.id === 'upgradeTrap')!.locked).toBe(false);
  });

  it('las puertas y muros van en Estructuras, tras los dos refuerzos (3 a 7): los que piden Taller, bloqueados', () => {
    const sb = fresh();
    const m = buildHudModel(sb.state, data, 1, dig, []);
    expect(m.walls.map((t) => [t.hotkey, t.id])).toEqual([
      ['1', 'reinforce'],
      ['2', 'reinforce2'],
    ]);
    expect(m.doors.map((t) => [t.hotkey, t.id, t.cost, t.requires, t.available])).toEqual([
      ['3', 'basicDoor', 250, '', true],
      ['4', 'reinforcedDoor', 600, 'Taller', false],
      ['5', 'stoneWall', 500, '', true],
      ['6', 'obsidianWall', 2000, 'Taller', false],
      ['7', 'spikedWall', 1000, 'Taller', false],
    ]);
    // Y no se mezclan con las trampas.
    expect(m.traps.map((t) => t.id)).not.toContain('basicDoor');
  });

  it('quedan disponibles al construir sus salas y marcan la activa y las que no se pueden pagar', () => {
    const sb = fresh();
    for (const [i, type] of ['workshop', 'tortureChamber', 'library'].entries())
      sb.state.rooms.push({
        id: 90 + i,
        type,
        owner: 1,
        tiles: [],
        timer: 0,
        stock: 0,
        piglets: 0,
        pigletTimer: 0,
      });
    sb.state.players[0]!.gold = 400;
    const m = buildHudModel(sb.state, data, 1, { kind: 'trap', trap: 'fireTrap' }, []);
    // Todas menos las que piden además el Taller de nivel 10.
    expect(m.traps.filter((t) => !t.available).map((t) => t.id)).toEqual([
      'arrowTrap',
      'flameThrower',
      'glueTrap',
      'poisonCloud',
    ]);
    expect(m.traps.find((t) => t.id === 'spikeTrap')!.affordable).toBe(true);
    expect(m.traps.find((t) => t.id === 'fireTrap')).toMatchObject({
      affordable: false,
      active: true,
    });
  });

  it('el HUD pinta las trampas y marca como bloqueadas las que aún no se pueden usar', () => {
    const sb = fresh();
    const out = render(
      <Hud model={buildHudModel(sb.state, data, 1, dig, [])} onTool={() => {}} menu="traps" />,
    );
    expect(out).toContain('Trampa de pinchos');
    expect(out).toContain('Trampa de fuego');
    expect(out).toContain('btn has-card locked');
    expect(out).toContain('Cámara de tortura');
  });
});
