import { expect, test, type Page } from '@playwright/test';
import { openMenu, pick } from './menu';

/** Lo que las pruebas necesitan del juego (gancho de depuración en window.__dm). */
interface DmHook {
  sandbox: {
    state: {
      tick: number;
      players: Array<{ gold: number; mana: number }>;
      rooms: Array<{ type: string; tiles: number[] }>;
      imps: unknown[];
      terrain: number[];
      owner: number[];
      mapVersion: number;
      width: number;
    };
    advance(ms: number): void;
  };
  data: { terrain: Array<{ id: string }> };
  camera: unknown;
  fps: number;
  notice: { text: string } | null;
  input: { tool: { kind: string; room?: string } };
  tileToScreen(x: number, y: number, height?: number): { x: number; y: number };
}

const hook = (page: Page) =>
  page.evaluateHandle(() => (window as unknown as { __dm: DmHook }).__dm);

async function terrainAt(page: Page, x: number, y: number): Promise<string> {
  return page.evaluate(
    ([tx, ty]) => {
      const g = (window as unknown as { __dm: DmHook }).__dm;
      return g.data.terrain[g.sandbox.state.terrain[ty! * g.sandbox.state.width + tx!] as number]!
        .id;
    },
    [x, y] as const,
  );
}

/** Avanza la simulación `seconds` segundos de juego sin esperar al reloj real. */
async function fastForward(page: Page, seconds: number) {
  await page.evaluate((s) => {
    const g = (window as unknown as { __dm: DmHook }).__dm;
    for (let i = 0; i < s; i++) g.sandbox.advance(1000);
  }, seconds);
}

/** Arrastra entre dos tiles de muro: se apunta a su cara superior (altura 1). */
async function drag(page: Page, from: [number, number], to: [number, number]) {
  const a = await page.evaluate(
    ([x, y]) => (window as unknown as { __dm: DmHook }).__dm.tileToScreen(x!, y!, 1),
    from,
  );
  const b = await page.evaluate(
    ([x, y]) => (window as unknown as { __dm: DmHook }).__dm.tileToScreen(x!, y!, 1),
    to,
  );
  await page.mouse.move(a.x, a.y);
  await page.mouse.down();
  await page.mouse.move((a.x + b.x) / 2, (a.y + b.y) / 2, { steps: 4 });
  await page.mouse.move(b.x, b.y, { steps: 4 });
  await page.mouse.up();
}

test.beforeEach(async ({ page }) => {
  await page.goto('/?mode=solo');
  await page.waitForFunction(() => (window as unknown as { __dm?: unknown }).__dm !== undefined);
  await hook(page);
  await page.waitForTimeout(300);
});

test('arrastrar con el ratón excava un pasillo y los Imps lo abren', async ({ page }) => {
  expect(await terrainAt(page, 12, 4)).toBe('earth');
  await drag(page, [11, 4], [13, 4]);
  await fastForward(page, 15);
  expect(['neutralFloor', 'claimedFloor']).toContain(await terrainAt(page, 12, 4));
});

test('llega a la veta, mina y el oro sube', async ({ page }) => {
  const gold0 = await page.evaluate(
    () => (window as unknown as { __dm: DmHook }).__dm.sandbox.state.players[0]!.gold,
  );
  await drag(page, [11, 4], [14, 4]);
  await fastForward(page, 90);
  const gold1 = await page.evaluate(
    () => (window as unknown as { __dm: DmHook }).__dm.sandbox.state.players[0]!.gold,
  );
  expect(gold1).toBeGreaterThan(gold0 + 500);
  await page.screenshot({ path: 'test-results/mined.png' });
});

test('las 5 salas se construyen con las teclas 1 a 5', async ({ page }) => {
  // Hueco libre: ampliamos el territorio desde la propia simulación para tener sitio.
  await page.evaluate(() => {
    const g = (window as unknown as { __dm: DmHook }).__dm;
    const s = g.sandbox.state;
    const claimed = g.data.terrain.findIndex((t) => t.id === 'claimedFloor');
    for (let y = 11; y < 20; y++)
      for (let x = 2; x < 11; x++) {
        s.terrain[y * s.width + x] = claimed;
        s.owner[y * s.width + x] = 1;
      }
    s.mapVersion++;
    s.players[0]!.gold = 20000;
    // El HUD (9 salas en dos filas) tapa la parte baja del mapa: se centra la cámara en la zona de construcción.
    (g as unknown as { camera: { targetX: number; targetZ: number } }).camera = {
      ...(g as unknown as { camera: { targetX: number; targetZ: number } }).camera,
      targetX: 6,
      targetZ: 14,
    };
  });
  const spots: Array<[string, string, [number, number]]> = [
    ['1', 'lair', [2, 11]],
    ['2', 'hatchery', [5, 11]],
    ['3', 'treasury', [2, 15]],
    ['4', 'trainingRoom', [5, 15]],
    ['5', 'library', [8, 15]],
  ];
  for (const [key, room, [x, y]] of spots) {
    await pick(page, 'rooms', key);
    const p = await page.evaluate(
      ([tx, ty]) => (window as unknown as { __dm: DmHook }).__dm.tileToScreen(tx!, ty!),
      [x, y] as const,
    );
    await page.mouse.move(p.x, p.y);
    await page.mouse.click(p.x, p.y);
    await fastForward(page, 1);
    const types = await page.evaluate(() =>
      (window as unknown as { __dm: DmHook }).__dm.sandbox.state.rooms.map((r) => r.type),
    );
    expect(types, `falta ${room}`).toContain(room);
  }
  await page.screenshot({ path: 'test-results/rooms.png' });
});

test('construir sin oro avisa y no cambia nada', async ({ page }) => {
  await page.evaluate(() => {
    (window as unknown as { __dm: DmHook }).__dm.sandbox.state.players[0]!.gold = 0;
  });
  await pick(page, 'rooms', '1');
  const p = await page.evaluate(() =>
    (window as unknown as { __dm: DmHook }).__dm.tileToScreen(6, 2),
  );
  await page.mouse.move(p.x, p.y);
  await page.mouse.click(p.x, p.y);
  await fastForward(page, 1);
  const notice = await page.evaluate(
    () => (window as unknown as { __dm: DmHook }).__dm.notice?.text,
  );
  expect(notice).toContain('oro');
  const rooms = await page.evaluate(
    () =>
      (window as unknown as { __dm: DmHook }).__dm.sandbox.state.rooms.filter(
        (r) => r.type === 'lair',
      ).length,
  );
  expect(rooms).toBe(0);
});

test('Esc y clic derecho vuelven a excavar', async ({ page }) => {
  await pick(page, 'rooms', '2');
  expect(
    await page.evaluate(() => (window as unknown as { __dm: DmHook }).__dm.input.tool.kind),
  ).toBe('build');
  await page.keyboard.press('Escape');
  expect(
    await page.evaluate(() => (window as unknown as { __dm: DmHook }).__dm.input.tool.kind),
  ).toBe('dig');
  await pick(page, 'rooms', '3');
  await page.mouse.click(600, 400, { button: 'right' });
  expect(
    await page.evaluate(() => (window as unknown as { __dm: DmHook }).__dm.input.tool.kind),
  ).toBe('dig');
});

test('Crear Imp con E 1 y un clic en suelo propio', async ({ page }) => {
  await pick(page, 'spells', '1');
  const p = await page.evaluate(() =>
    (window as unknown as { __dm: DmHook }).__dm.tileToScreen(3, 8),
  );
  await page.mouse.move(p.x, p.y);
  await page.mouse.click(p.x, p.y);
  await fastForward(page, 1);
  expect(
    await page.evaluate(
      () => (window as unknown as { __dm: DmHook }).__dm.sandbox.state.imps.length,
    ),
  ).toBe(5);
});

test('rotar la cámara con Z y X sigue apuntando al mismo tile', async ({ page }) => {
  // El tile bajo el punto de mira, con la cámara centrada justo en él (si no, el trozo que lo separa del centro gira con
  // la cámara y, con los tiles grandes, ya mueve el punto más de lo que se tolera).
  const focus = await page.evaluate(() => {
    const g = window as unknown as { __dm: { camera: { targetX: number; targetZ: number } } };
    const f = { x: Math.floor(g.__dm.camera.targetX), y: Math.floor(g.__dm.camera.targetZ) };
    g.__dm.camera = { ...g.__dm.camera, targetX: f.x + 0.5, targetZ: f.y + 0.5 };
    return f;
  });
  await page.waitForTimeout(100);
  const before = await page.evaluate(
    (f) => (window as unknown as { __dm: DmHook }).__dm.tileToScreen(f.x, f.y),
    focus,
  );
  await page.keyboard.press('x');
  await page.waitForTimeout(100);
  const after = await page.evaluate(
    (f) => (window as unknown as { __dm: DmHook }).__dm.tileToScreen(f.x, f.y),
    focus,
  );
  // El tile del centro no se mueve de sitio al girar alrededor de él.
  expect(Math.abs(before.x - after.x)).toBeLessThan(40);
  expect(Math.abs(before.y - after.y)).toBeLessThan(40);
});

test('sin errores en consola', async ({ page }) => {
  // Una página nueva y limpia, con los avisos puestos antes de cargar: así se ven también los errores del arranque.
  // (Recargar la de la prueba a veces no llegaba a darse por terminada en la tanda completa con la máquina cargada.)
  const context = page.context();
  // Primero se cierra la de la prueba: dos juegos a la vez (dos contextos WebGL por software) no llegaban a montarse.
  await page.close();
  const fresh = await context.newPage();
  const errors: string[] = [];
  fresh.on('console', (m) => m.type() === 'error' && errors.push(m.text()));
  fresh.on('pageerror', (e) => errors.push(String(e)));
  await fresh.goto('/?mode=solo', { waitUntil: 'commit' });
  await fresh.waitForFunction(
    () => (window as unknown as { __dm?: unknown }).__dm !== undefined,
    undefined,
    {
      timeout: 60_000,
    },
  );
  await fresh.waitForTimeout(1200);
  expect(errors).toEqual([]);
  await fresh.close();
});

test('el HUD muestra oro, maná y salas, y sus botones eligen la herramienta', async ({ page }) => {
  await expect(page.locator('.bar.gold')).toContainText('Oro 5000 / 9000');
  await expect(page.locator('.bar.mana')).toContainText('Maná');
  await expect(page.locator('.chip').first()).toContainText('Imps 4/15');
  await openMenu(page, 'rooms');
  await expect(page.locator('.panel.rooms .btn')).toHaveCount(12);

  await page.getByRole('button', { name: /Guarida/ }).click();
  expect(
    await page.evaluate(() => (window as unknown as { __dm: DmHook }).__dm.input.tool),
  ).toEqual({
    kind: 'build',
    room: 'lair',
  });
  await expect(page.locator('.panel.rooms .btn.active')).toContainText('Guarida');

  await openMenu(page, 'structures');
  await page
    .locator('.panel.doors .btn', { hasText: /^Reforzar/ })
    .first()
    .click();
  expect(
    (await page.evaluate(() => (window as unknown as { __dm: DmHook }).__dm.input.tool)).kind,
  ).toBe('reinforce');
  await page.screenshot({ path: 'test-results/hud.png' });
});

test('un clic en el HUD no marca nada en el mapa', async ({ page }) => {
  await openMenu(page, 'orders');
  await page.getByRole('button', { name: /Quitar marca/ }).click();
  const log = await page.evaluate(
    () =>
      (window as unknown as { __dm: { sandbox: { state: { log: unknown[] } } } }).__dm.sandbox.state
        .log.length,
  );
  expect(log).toBe(0);
});

test('arrastrar 12 tiles de Biblioteca da una sala de nivel 10 y otra de nivel 2; el texto lo anuncia', async ({
  page,
}) => {
  await page.evaluate(() => {
    const g = (window as unknown as { __dm: DmHook }).__dm;
    const s = g.sandbox.state;
    const claimed = g.data.terrain.findIndex((t) => t.id === 'claimedFloor');
    for (let y = 11; y < 20; y++)
      for (let x = 2; x < 11; x++) {
        s.terrain[y * s.width + x] = claimed;
        s.owner[y * s.width + x] = 1;
      }
    s.mapVersion++;
    s.players[0]!.gold = 20000;
    (g as unknown as { camera: { targetX: number; targetZ: number } }).camera = {
      ...(g as unknown as { camera: { targetX: number; targetZ: number } }).camera,
      targetX: 6,
      targetZ: 14,
    };
  });
  await pick(page, 'rooms', '5'); // Biblioteca
  const at = (x: number, y: number) =>
    page.evaluate(
      ([tx, ty]) => (window as unknown as { __dm: DmHook }).__dm.tileToScreen(tx!, ty!),
      [x, y] as const,
    );
  const a = await at(2, 11);
  const b = await at(7, 12); // 6 × 2 = 12 tiles
  await page.mouse.move(a.x, a.y);
  await page.mouse.down();
  await page.mouse.move(b.x, b.y, { steps: 6 });
  await expect(page.locator('.infoline')).toContainText(
    'sala nueva de nivel 10 + sala nueva de nivel 2',
  );
  await page.screenshot({ path: 'test-results/room-levels.png' });
  await page.mouse.up();
  await fastForward(page, 1);
  const levels = await page.evaluate(() =>
    (window as unknown as { __dm: DmHook }).__dm.sandbox.state.rooms
      .filter((r) => r.type === 'library')
      .map((r) => r.tiles.length)
      .sort((x, y) => y - x),
  );
  expect(levels).toEqual([10, 2]);
  // Con el cursor sobre la sala llena, la tarjeta muestra su nivel.
  await page.keyboard.press('Escape');
  await page.mouse.move(a.x, a.y);
  await expect(page.locator('.infoline')).toContainText('Biblioteca · nivel 10/10 (completa)');
});

test('V mejora un muro reforzado a nivel 2 cuando hay un Taller de nivel 10', async ({ page }) => {
  // Un muro de nivel 1 propio junto a la base y un Taller de 10 tiles (puesto por el estado, sin pasar por las salas previas).
  await page.evaluate(() => {
    const g = (window as unknown as { __dm: DmHook }).__dm;
    const s = g.sandbox.state;
    const i = 4 * s.width + 11;
    s.terrain[i] = g.data.terrain.findIndex((t) => t.id === 'reinforcedWall');
    (s as unknown as { owner: number[] }).owner[i] = 1;
    (s.rooms as unknown as Array<Record<string, unknown>>).push({
      id: 999,
      type: 'workshop',
      owner: 1,
      tiles: Array.from({ length: 10 }, (_, k) => 30 * s.width + k),
      timer: 0,
      stock: 0,
      piglets: 0,
      pigletTimer: 0,
    });
    s.mapVersion++;
  });
  await page.waitForTimeout(300);
  await openMenu(page, 'structures');
  await expect(page.locator('.panel.doors .btn', { hasText: 'Reforzar II' })).not.toHaveClass(
    /locked/,
  );
  await page.keyboard.press('v');
  await drag(page, [11, 4], [11, 4]);
  await fastForward(page, 40);
  const id = await page.evaluate(() => {
    const g = (window as unknown as { __dm: DmHook }).__dm;
    return g.data.terrain[g.sandbox.state.terrain[4 * g.sandbox.state.width + 11] as number]?.id;
  });
  expect(id).toBe('reinforcedWall2');
});

test('un Imp que holgazanea se anuncia en el HUD y B lo despierta', async ({ page }) => {
  await page.evaluate(() => {
    const g = (window as unknown as { __dm: DmHook }).__dm;
    const s = g.sandbox.state as unknown as {
      tick: number;
      imps: Array<{ owner: number; loafUntil: number }>;
    };
    for (const i of s.imps.filter((k) => k.owner === 1).slice(0, 2)) i.loafUntil = s.tick + 600;
  });
  await expect(page.locator('.chip').first()).toContainText('2 holgazanean');
  const woke = await page.evaluate(() => {
    const g = (window as unknown as { __dm: DmHook }).__dm;
    const s = g.sandbox.state as unknown as {
      tick: number;
      imps: Array<{ id: number; owner: number; loafUntil: number }>;
    };
    const imp = s.imps.find((k) => k.owner === 1 && k.loafUntil > s.tick)!;
    (g.sandbox as unknown as { send(c: unknown): unknown }).send({
      type: 'slap',
      id: imp.id,
      kind: 'imp',
    });
    g.sandbox.advance(200);
    return imp.loafUntil;
  });
  expect(woke).toBe(0);
  await expect(page.locator('.chip').first()).toContainText('1 holgazanean');
});

test('Construir › Estructuras › 3 coloca una puerta básica: los Imps la construyen y cierra el paso a los enemigos', async ({
  page,
}) => {
  await page.evaluate(() => {
    const g = (window as unknown as { __dm: DmHook }).__dm;
    const s = g.sandbox.state;
    const claimed = g.data.terrain.findIndex((t) => t.id === 'claimedFloor');
    for (let y = 11; y < 20; y++)
      for (let x = 2; x < 11; x++) {
        s.terrain[y * s.width + x] = claimed;
        (s as unknown as { owner: number[] }).owner[y * s.width + x] = 1;
      }
    s.mapVersion++;
    s.players[0]!.gold = 5000;
    (g as unknown as { camera: { targetX: number; targetZ: number } }).camera = {
      ...(g as unknown as { camera: { targetX: number; targetZ: number } }).camera,
      targetX: 9,
      targetZ: 17,
    };
  });
  await page.waitForTimeout(300);
  await pick(page, 'structures', '3');
  const p = await page.evaluate(() =>
    (window as unknown as { __dm: DmHook }).__dm.tileToScreen(5, 15),
  );
  await page.mouse.move(p.x, p.y);
  await page.mouse.click(p.x, p.y);
  await fastForward(page, 60);
  const door = await page.evaluate(() => {
    const g = (window as unknown as { __dm: DmHook }).__dm;
    const s = g.sandbox.state as unknown as {
      traps: Array<{ type: string; built: boolean; tile: number }>;
      doorAt: number[];
      width: number;
    };
    const t = s.traps.find((k) => k.type === 'basicDoor');
    return t ? { built: t.built, owner: s.doorAt[t.tile] } : null;
  });
  expect(door).toEqual({ built: true, owner: 1 });
  await expect(page.locator('.panel.doors .btn', { hasText: 'Puerta básica' })).toBeVisible();
  await page.screenshot({ path: 'test-results/door.png' });
});

test('Construir › Estructuras › 5 coloca un muro de piedra: los Imps lo construyen y no lo cruza nadie, ni su dueño', async ({
  page,
}) => {
  await page.evaluate(() => {
    const g = (window as unknown as { __dm: DmHook }).__dm;
    const s = g.sandbox.state;
    const claimed = g.data.terrain.findIndex((t) => t.id === 'claimedFloor');
    for (let y = 11; y < 20; y++)
      for (let x = 2; x < 11; x++) {
        s.terrain[y * s.width + x] = claimed;
        (s as unknown as { owner: number[] }).owner[y * s.width + x] = 1;
      }
    s.mapVersion++;
    s.players[0]!.gold = 5000;
    (g as unknown as { camera: { targetX: number; targetZ: number } }).camera = {
      ...(g as unknown as { camera: { targetX: number; targetZ: number } }).camera,
      targetX: 9,
      targetZ: 17,
    };
  });
  await page.waitForTimeout(300);
  await pick(page, 'structures', '5');
  const p = await page.evaluate(() =>
    (window as unknown as { __dm: DmHook }).__dm.tileToScreen(5, 15),
  );
  await page.mouse.move(p.x, p.y);
  await page.mouse.click(p.x, p.y);
  await fastForward(page, 90);
  const wall = await page.evaluate(() => {
    const g = (window as unknown as { __dm: DmHook }).__dm;
    const s = g.sandbox.state as unknown as {
      traps: Array<{ type: string; built: boolean; tile: number }>;
      doorAt: number[];
      players: Array<{ gold: number }>;
    };
    const t = s.traps.find((k) => k.type === 'stoneWall');
    return t ? { built: t.built, doorAt: s.doorAt[t.tile] } : null;
  });
  // Construido y cerrado para todos (en doorAt, un muro es el dueño en negativo).
  expect(wall).toEqual({ built: true, doorAt: -1 });
  await expect(page.locator('.panel.doors .btn', { hasText: 'Muro de piedra' })).toBeVisible();
  // Bloqueado: el botón solo enseña el candado y el requisito va en su ayuda.
  await expect(page.locator('.panel.doors .btn', { hasText: 'Muro de obsidiana' })).toHaveAttribute(
    'title',
    /Taller/,
  );
  // Bloqueado: el botón solo enseña el candado y el requisito va en su ayuda.
  await expect(page.locator('.panel.doors .btn', { hasText: 'Muro de pinchos' })).toHaveAttribute(
    'title',
    /Taller/,
  );
  await page.screenshot({ path: 'test-results/wall.png' });
});

test('Construir › Salas › 0 construye el Casino (décima sala) cuando ya hay una Sala de entrenamiento', async ({
  page,
}) => {
  await page.evaluate(() => {
    const g = (window as unknown as { __dm: DmHook }).__dm;
    const s = g.sandbox.state;
    const claimed = g.data.terrain.findIndex((t) => t.id === 'claimedFloor');
    for (let y = 11; y < 20; y++)
      for (let x = 2; x < 11; x++) {
        s.terrain[y * s.width + x] = claimed;
        (s as unknown as { owner: number[] }).owner[y * s.width + x] = 1;
      }
    (s.rooms as unknown as Array<Record<string, unknown>>).push({
      id: 998,
      type: 'trainingRoom',
      owner: 1,
      tiles: [30 * s.width + 2],
      timer: 0,
      stock: 0,
      piglets: 0,
      pigletTimer: 0,
    });
    s.mapVersion++;
    s.players[0]!.gold = 5000;
    (g as unknown as { camera: { targetX: number; targetZ: number } }).camera = {
      ...(g as unknown as { camera: { targetX: number; targetZ: number } }).camera,
      targetX: 6,
      targetZ: 14,
    };
  });
  await page.waitForTimeout(300);
  await openMenu(page, 'rooms');
  await expect(page.locator('.panel.rooms .btn', { hasText: 'Casino' })).not.toHaveClass(/locked/);
  await page.keyboard.press('0');
  expect(
    await page.evaluate(() => (window as unknown as { __dm: DmHook }).__dm.input.tool),
  ).toEqual({ kind: 'build', room: 'casino' });
  const at = (x: number, y: number) =>
    page.evaluate(
      ([tx, ty]) => (window as unknown as { __dm: DmHook }).__dm.tileToScreen(tx!, ty!),
      [x, y] as const,
    );
  const a = await at(4, 14);
  const b = await at(6, 15);
  await page.mouse.move(a.x, a.y);
  await page.mouse.down();
  await page.mouse.move(b.x, b.y, { steps: 6 });
  await page.mouse.up();
  await fastForward(page, 1);
  const tiles = await page.evaluate(
    () =>
      (window as unknown as { __dm: DmHook }).__dm.sandbox.state.rooms.find(
        (r) => r.type === 'casino',
      )?.tiles.length ?? 0,
  );
  expect(tiles).toBe(6);
  await page.screenshot({ path: 'test-results/casino.png' });
});

test('el coste se ve en vivo al pasar el cursor y un tile que conecta dos salas se paga sobre el total', async ({
  page,
}) => {
  await page.evaluate(() => {
    const g = (window as unknown as { __dm: DmHook }).__dm;
    const s = g.sandbox.state;
    const claimed = g.data.terrain.findIndex((t) => t.id === 'claimedFloor');
    for (let y = 11; y < 20; y++)
      for (let x = 2; x < 11; x++) {
        s.terrain[y * s.width + x] = claimed;
        (s as unknown as { owner: number[] }).owner[y * s.width + x] = 1;
      }
    s.mapVersion++;
    s.players[0]!.gold = 50000;
    const send = (g.sandbox as unknown as { send(c: unknown): unknown }).send.bind(g.sandbox);
    send({ type: 'buildRoom', room: 'library', rect: { x: 2, y: 11, w: 4, h: 1 } });
    send({ type: 'buildRoom', room: 'library', rect: { x: 7, y: 11, w: 3, h: 1 } });
    g.sandbox.advance(300);
    (g as unknown as { camera: { targetX: number; targetZ: number } }).camera = {
      ...(g as unknown as { camera: { targetX: number; targetZ: number } }).camera,
      targetX: 9,
      targetZ: 16,
    };
  });
  await page.waitForTimeout(300);
  await pick(page, 'rooms', '5'); // Biblioteca
  const at = (x: number, y: number) =>
    page.evaluate(
      ([tx, ty]) => (window as unknown as { __dm: DmHook }).__dm.tileToScreen(tx!, ty!),
      [x, y] as const,
    );
  // El tile del hueco que une las dos bibliotecas (4 + 3 + 1 = 8): se paga como el tile n.º 8.
  // El dibujo tiene que ir al día con el suelo que la prueba acaba de reclamar a mano (con la máquina cargada, el
  // primer fotograma puede tardar): si no, el ratón aún «ve» los muros de antes.
  await page.waitForFunction(
    () =>
      ((
        window as unknown as { __dm: { renderer: { tileHeight(x: number, y: number): number } } }
      ).__dm.renderer.tileHeight(6, 11) ?? 1) < 0.5,
  );
  const gap = await at(6, 11);
  await page.mouse.move(gap.x, gap.y);
  await expect(page.locator('.buildtag')).toContainText('tile n.º 8');
  await expect(page.locator('.buildtag')).toContainText('une 2 salas');
  await expect(page.locator('.panel.rooms .btn.active .cost.live')).toContainText('896');
  // Lejos de ambas, el precio vuelve a ser el del primer tile (250).
  const far = await at(5, 17);
  await page.mouse.move(far.x, far.y);
  await expect(page.locator('.buildtag')).toContainText('precio base');
  await expect(page.locator('.panel.rooms .btn.active .cost.live')).toContainText('250');
  // Construirlo une las dos salas en una de nivel 8.
  await page.mouse.move(gap.x, gap.y);
  await page.mouse.down();
  await page.mouse.up();
  await fastForward(page, 1);
  const levels = await page.evaluate(() =>
    (window as unknown as { __dm: DmHook }).__dm.sandbox.state.rooms
      .filter((r) => r.type === 'library')
      .map((r) => r.tiles.length),
  );
  expect(levels).toEqual([8]);
});

test('la Llamada a las armas se puede cancelar con el botón o con Y', async ({ page }) => {
  await page.evaluate(() => {
    (window as unknown as { __dm: DmHook }).__dm.sandbox.state.players[0]!.mana = 5000;
  });
  const rally = () =>
    page.evaluate(() => {
      const p = (window as unknown as { __dm: DmHook }).__dm.sandbox.state
        .players[0] as unknown as { rallyTile: number };
      return p.rallyTile;
    });
  const cast = async () => {
    await pick(page, 'spells', '2'); // Llamada a las armas
    // Se espera a que el HUD marque el hechizo antes de hacer clic (con la página cargada, el clic podía llegar antes).
    await expect(page.locator('.panel.spells .btn.active')).toContainText('Llamada a las armas');
    const at = await page.evaluate(() =>
      (window as unknown as { __dm: DmHook }).__dm.tileToScreen(6, 6),
    );
    await page.mouse.move(at.x, at.y);
    await page.mouse.click(at.x, at.y);
    await fastForward(page, 1);
  };
  await cast();
  await expect.poll(rally).toBeGreaterThanOrEqual(0);
  await expect(page.locator('.cancel-rally')).toBeVisible();
  await page.keyboard.press('y');
  await fastForward(page, 1);
  expect(await rally()).toBe(-1);
  await expect(page.locator('.cancel-rally')).toHaveCount(0);
  // Con el botón: la llamada tiene enfriamiento, así que se vuelve a poner por el estado.
  await page.evaluate(() => {
    const p = (window as unknown as { __dm: DmHook }).__dm.sandbox.state.players[0] as unknown as {
      rallyTile: number;
      rallyUntil: number;
    };
    const s = (window as unknown as { __dm: DmHook }).__dm.sandbox.state as unknown as {
      tick: number;
    };
    p.rallyTile = 6 * 64 + 6;
    p.rallyUntil = s.tick + 300;
  });
  await expect(page.locator('.cancel-rally')).toBeVisible();
  await page.locator('.cancel-rally').click();
  await fastForward(page, 1);
  expect(await rally()).toBe(-1);
});
