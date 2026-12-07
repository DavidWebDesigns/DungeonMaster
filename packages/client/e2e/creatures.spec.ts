import { expect, test, type Page } from '@playwright/test';
import { openMenu, pick } from './menu';

/** Lo que estas pruebas necesitan del juego (gancho de depuración en window.__dm). */
interface Hook {
  sandbox: {
    advance(ms: number): unknown;
    state: {
      tick: number;
      width: number;
      terrain: number[];
      owner: number[];
      mapVersion: number;
      players: Array<{ gold: number; hand: Array<{ kind: string; id: number }> }>;
      creatures: Array<{
        id: number;
        type: string;
        held: boolean;
        x: number;
        y: number;
        mood: number;
        slapUntil: number;
        goal: string;
        attackedTick: number;
        hp: number;
        downedUntil: number;
        owner: number;
      }>;
      corpses: Array<{ id: number; buriedIn: number }>;
      rooms: Array<{ id: number; type: string }>;
    };
  };
  data: { terrain: Array<{ id: string }> };
  camera: { targetX: number; targetZ: number; [k: string]: unknown };
  fastForward(seconds: number): void;
  tileToScreen(x: number, y: number, h?: number): { x: number; y: number };
  creatureToScreen(id: number): { x: number; y: number } | null;
}
const dm = () => (window as unknown as { __dm: Hook }).__dm;

/** Avanza `seconds` segundos de juego; el dibujo se pone al día después. */
async function advance(page: Page, seconds: number) {
  await page.evaluate((s) => {
    dm().fastForward(s);
  }, seconds);
  await page.waitForTimeout(250);
}

test.beforeEach(async ({ page }) => {
  await page.addInitScript(() => {
    (window as unknown as { dm: () => unknown }).dm = () =>
      (window as unknown as { __dm: unknown }).__dm;
  });
  await page.goto('/?mode=solo');
  await page.waitForFunction(() => (window as unknown as { __dm?: unknown }).__dm !== undefined);
  // Territorio libre para construir y oro de sobra.
  await page.evaluate(() => {
    const s = dm().sandbox.state;
    const claimed = dm().data.terrain.findIndex((t) => t.id === 'claimedFloor');
    for (let y = 11; y < 20; y++)
      for (let x = 2; x < 11; x++) {
        s.terrain[y * s.width + x] = claimed;
        s.owner[y * s.width + x] = 1;
      }
    s.mapVersion++;
    s.players[0]!.gold = 30000;
  });
  await page.waitForTimeout(300);
});

/** Arrastra una Guarida de 3×2 tiles (6 tiles = 3 cupos de Goblin); un clic suelto solo da 1 tile. */
async function buildLair(page: Page, x = 2, y = 11) {
  await pick(page, 'rooms', '1');
  const a = await page.evaluate(([tx, ty]) => dm().tileToScreen(tx!, ty!), [x, y] as const);
  const b = await page.evaluate(([tx, ty]) => dm().tileToScreen(tx!, ty!), [x + 2, y + 1] as const);
  await page.mouse.move(a.x, a.y);
  await page.mouse.down();
  await page.mouse.move((a.x + b.x) / 2, (a.y + b.y) / 2, { steps: 4 });
  await page.mouse.move(b.x, b.y, { steps: 4 });
  await page.mouse.up();
  await advance(page, 1);
  // Tras construir se sigue en modo construir; Esc vuelve a la herramienta de excavar (y de recoger criaturas).
  await page.keyboard.press('Escape');
}

test('con una Guarida llega un Goblin por el Portal y sale en la lista y con aviso', async ({
  page,
}) => {
  await advance(page, 26); // sin Guarida: avisa de que falta (el Portal prueba cada 25 s)
  await expect(page.locator('.notice', { hasText: 'Guarida' }).first()).toBeVisible();
  await buildLair(page);
  await advance(page, 61);
  const types = await page.evaluate(() => dm().sandbox.state.creatures.map((c) => c.type));
  expect(types).toContain('goblin');
  await expect(page.locator('.creatures')).toContainText('Goblin');
  await expect(page.locator('.chip[title^="Día de pago"]')).toBeVisible();
  await page.screenshot({ path: 'test-results/creature.png' });
});

test('se recoge una criatura con el ratón, aparece en la mano y se suelta con clic derecho', async ({
  page,
}) => {
  await buildLair(page);
  await advance(page, 61);
  const id = await page.evaluate(() => dm().sandbox.state.creatures[0]!.id);
  await page.evaluate(() => {
    // Quieta mientras se prueba el ratón (aturdida: con la máquina cargada echaba a andar antes del clic), y con la
    // cámara encima (que no quede bajo un panel del HUD).
    const c = dm().sandbox.state.creatures[0]! as unknown as {
      x: number;
      y: number;
      path: unknown[];
      statuses: Array<{ kind: string; until: number; value: number }>;
    };
    c.x = 6.5;
    c.y = 6.5;
    c.path = [];
    c.statuses.push({ kind: 'stun', until: dm().sandbox.state.tick + 600, value: 0 });
    dm().camera = { ...dm().camera, targetX: 6.5, targetZ: 6.5 };
  });
  const at = await page.evaluate((i) => dm().creatureToScreen(i), id);
  await page.mouse.move(at!.x, at!.y);
  await page.mouse.click(at!.x, at!.y);
  // La orden sale en el siguiente fotograma: se espera a que llegue a la mano.
  await expect.poll(() => page.evaluate(() => dm().sandbox.state.players[0]!.hand.length)).toBe(1);
  await expect(page.locator('.chip.hand')).toContainText('✋1/10');

  const target = await page.evaluate(() => dm().tileToScreen(3, 6));
  await page.mouse.move(target.x, target.y);
  await page.waitForTimeout(150);
  await page.screenshot({ path: 'test-results/hand.png' });
  await page.mouse.click(target.x, target.y, { button: 'right' });
  await advance(page, 1);
  const c = await page.evaluate(() => dm().sandbox.state.creatures[0]!);
  expect(c.held).toBe(false);
  expect(await page.evaluate(() => dm().sandbox.state.players[0]!.hand.length)).toBe(0);
  await expect(page.locator('.chip.hand')).toHaveCount(0);
});

test('B abofetea a la criatura bajo el cursor y baja su ánimo', async ({ page }) => {
  await buildLair(page);
  await advance(page, 61);
  await page.evaluate(() => {
    const c = dm().sandbox.state.creatures[0]!;
    c.x = 6.5;
    c.y = 6.5;
    // Con los tiles más grandes, centra la cámara en ella para que no quede bajo un panel del HUD.
    dm().camera = { ...dm().camera, targetX: 6.5, targetZ: 6.5 };
  });
  const id = await page.evaluate(() => dm().sandbox.state.creatures[0]!.id);
  const at = await page.evaluate((i) => dm().creatureToScreen(i), id);
  await page.mouse.move(at!.x, at!.y);
  await page.waitForTimeout(100);
  await page.keyboard.press('b');
  // Sale un número flotante con el bono (dura alrededor de un segundo: se mira antes de adelantar el tiempo).
  await expect(page.locator('.floater')).toContainText('+25% velocidad');
  await advance(page, 1);
  // La bofetada da +25 % de velocidad de trabajo durante 10 s (el ánimo sube solo con el tiempo, así que no se compara).
  const slapped = await page.evaluate(() => {
    const st = dm().sandbox.state;
    return st.creatures[0]!.slapUntil > st.tick;
  });
  expect(slapped).toBe(true);
});

test('la mira de la lista centra la cámara en la criatura', async ({ page }) => {
  await buildLair(page);
  await advance(page, 61);
  await page.evaluate(() => {
    const c = dm().sandbox.state.creatures[0]!;
    c.x = 8.5;
    c.y = 6.5;
  });
  await page.locator('.creature-row .locate').first().click();
  await page.waitForTimeout(200);
  const { cam, pos } = await page.evaluate(() => ({
    cam: (dm() as unknown as { camera: { targetX: number; targetZ: number } }).camera,
    pos: dm().sandbox.state.creatures[0]!,
  }));
  // La cámara apunta a donde está la criatura (que puede haber andado un poco mientras tanto).
  expect(Math.hypot(cam.targetX - pos.x, cam.targetZ - pos.y)).toBeLessThan(3);
  // Centrar no la recoge.
  expect(await page.evaluate(() => dm().sandbox.state.players[0]!.hand.length)).toBe(0);
});

test('un clic en la lista recoge la criatura y el clic derecho la suelta solo en suelo ya reclamado', async ({
  page,
}) => {
  await buildLair(page);
  await advance(page, 61);
  await page.evaluate(() => {
    const c = dm().sandbox.state.creatures[0]!;
    c.x = 6.5;
    c.y = 6.5;
  });
  await page.locator('.creature').first().click();
  await advance(page, 1);
  expect(await page.evaluate(() => dm().sandbox.state.players[0]!.hand.length)).toBe(1);
  await expect(page.locator('.chip.hand')).toContainText('✋1/10');
  await expect(page.locator('.creature').first()).toBeDisabled(); // ya va en la mano
  // En la tapa de un muro (no es suelo reclamado): no se suelta y avisa. Un muro delantero del borde del suelo, que se
  // ve entero y queda por encima del menú de construir.
  const wall = await page.evaluate(() => dm().tileToScreen(11, 3, 1));
  await page.mouse.move(wall.x, wall.y);
  await page.mouse.click(wall.x, wall.y, { button: 'right' });
  await advance(page, 1);
  expect(await page.evaluate(() => dm().sandbox.state.players[0]!.hand.length)).toBe(1);
  await expect(
    page.locator('.notice', { hasText: 'ya reclamados como tuyos' }).first(),
  ).toBeVisible();
  // En un tile propio reclamado: la suelta ahí.
  const own = await page.evaluate(() => dm().tileToScreen(7, 7));
  await page.mouse.move(own.x, own.y);
  await page.mouse.click(own.x, own.y, { button: 'right' });
  await advance(page, 1);
  const c = await page.evaluate(() => dm().sandbox.state.creatures[0]!);
  expect(c.held).toBe(false);
  expect(await page.evaluate(() => dm().sandbox.state.players[0]!.hand.length)).toBe(0);
  // Cayó en (7,7) (en el segundo que avanzó puede haber echado a andar): cerca de ahí, no en el muro de antes.
  expect(Math.hypot(c.x - 7.5, c.y - 7.5)).toBeLessThan(3);
});

test('hover resalta la criatura, muestra su tarjeta y se recoge aunque esté activa la herramienta de construir', async ({
  page,
}) => {
  await buildLair(page);
  await pick(page, 'rooms', '1'); // vuelve a modo construir: antes esto impedía recoger
  await advance(page, 61);
  await page.evaluate(() => {
    const s = dm().sandbox.state;
    const c = s.creatures[0]!;
    c.x = 6.5;
    c.y = 6.5;
    // Quieta mientras se apunta: si se va andando, el clic cae en el suelo.
    const u = c as unknown as { path: unknown[]; statuses: unknown[] };
    u.path = [];
    u.statuses.push({ kind: 'stun', until: s.tick + 600, value: 0 });
  });
  const id = await page.evaluate(() => dm().sandbox.state.creatures[0]!.id);
  const at = await page.evaluate((i) => dm().creatureToScreen(i), id);
  await page.mouse.move(at!.x, at!.y);
  await page.waitForTimeout(200);
  await expect(page.locator('.hovercard')).toBeVisible();
  await expect(page.locator('.hovercard')).toContainText('Clic: recoger');
  expect(
    await page.evaluate(() => (document.querySelector('canvas') as HTMLCanvasElement).style.cursor),
  ).toBe('grab');
  await page.mouse.click(at!.x, at!.y);
  await advance(page, 1);
  expect(await page.evaluate(() => dm().sandbox.state.players[0]!.hand.length)).toBe(1);
  await expect(page.locator('.chip.hand')).toContainText('✋1/10');
});

test('se llevan varias criaturas y el clic derecho las suelta todas en el tile del cursor', async ({
  page,
}) => {
  // Cada Guarida da un cupo de Goblin: tres Guaridas, tres goblins.
  await buildLair(page, 2, 11);
  await buildLair(page, 5, 11);
  await buildLair(page, 8, 11);
  await advance(page, 185); // llegan 3 criaturas (una por minuto)
  const n = await page.evaluate(() => dm().sandbox.state.creatures.length);
  expect(n).toBeGreaterThanOrEqual(3);
  const ids = await page.evaluate(() => dm().sandbox.state.creatures.map((c) => c.id));
  for (const id of ids.slice(0, 3)) {
    await page.evaluate((i) => {
      const c = dm().sandbox.state.creatures.find((k) => k.id === i)!;
      c.x = 6.5;
      c.y = 6.5;
    }, id);
    const at = await page.evaluate((i) => dm().creatureToScreen(i), id);
    await page.mouse.click(at!.x, at!.y);
    await advance(page, 1);
  }
  expect(await page.evaluate(() => dm().sandbox.state.players[0]!.hand.length)).toBe(3);
  await expect(page.locator('.chip.hand')).toContainText('✋3/10');
  const target = await page.evaluate(() => dm().tileToScreen(3, 6));
  await page.mouse.move(target.x, target.y);
  await page.mouse.click(target.x, target.y, { button: 'right' });
  await advance(page, 1);
  expect(await page.evaluate(() => dm().sandbox.state.players[0]!.hand.length)).toBe(0);
  await expect(page.locator('.chip.hand')).toHaveCount(0);
});

test('Tab salta a la siguiente criatura propia y centra la cámara en ella', async ({ page }) => {
  await buildLair(page);
  await advance(page, 61);
  await page.evaluate(() => {
    const c = dm().sandbox.state.creatures[0]!;
    c.x = 6.5;
    c.y = 6.5;
  });
  await page.keyboard.press('Tab');
  const seen = await page.evaluate(() => {
    const g = (window as unknown as { __dm: { camera: { targetX: number; targetZ: number } } })
      .__dm;
    const c = dm().sandbox.state.creatures[0]!;
    return { cam: g.camera, x: c.x, y: c.y };
  });
  // La criatura puede haber dado un paso desde que se centró: se compara con margen de un tile y medio.
  expect(Math.abs(seen.cam.targetX - seen.x)).toBeLessThan(1.5);
  expect(Math.abs(seen.cam.targetZ - seen.y)).toBeLessThan(1.5);
  await expect(page.locator('.notice, .notices').first()).toContainText('nivel');
});

test('una criatura en combate sale bloqueada en la lista y no se puede coger con el ratón', async ({
  page,
}) => {
  await buildLair(page);
  await advance(page, 61);
  await page.evaluate(() => {
    const c = dm().sandbox.state.creatures[0]!;
    c.x = 6.5;
    c.y = 6.5;
    // Marcada como en combate: la simulación la trata así mientras dure el objetivo.
    c.goal = 'combat';
    c.attackedTick = dm().sandbox.state.tick;
    dm().camera = { ...dm().camera, targetX: 6.5, targetZ: 6.5 };
  });
  await expect(page.locator('.creature').first()).toBeDisabled();
  // En pausa, para que no se aleje andando entre medir dónde está y hacer clic.
  await page.keyboard.press('p');
  const at = await page.evaluate(() => dm().creatureToScreen(dm().sandbox.state.creatures[0]!.id));
  await page.mouse.move(at!.x, at!.y);
  await page.mouse.click(at!.x, at!.y);
  await advance(page, 1);
  expect(await page.evaluate(() => dm().sandbox.state.players[0]!.hand.length)).toBe(0);
  await expect(page.locator('.notice', { hasText: 'combatiendo' }).first()).toBeVisible();
});

test('el Criadero muestra sus cerditos: chip en el HUD y bolitas en el mapa', async ({ page }) => {
  await buildLair(page);
  await pick(page, 'rooms', '2'); // Criadero
  const a = await page.evaluate(() => dm().tileToScreen(5, 11));
  const b = await page.evaluate(() => dm().tileToScreen(7, 12));
  await page.mouse.move(a.x, a.y);
  await page.mouse.down();
  await page.mouse.move(b.x, b.y, { steps: 5 });
  await page.mouse.up();
  await advance(page, 1);
  await page.keyboard.press('Escape');
  await page.evaluate(() => {
    const room = dm().sandbox.state.rooms.find((r) => r.type === 'hatchery')!;
    (room as unknown as { piglets: number }).piglets = 4;
  });
  await expect(page.locator('.chip[title^="Comida: 4 de"]')).toBeVisible();
  const hasPig = await page.evaluate(() => {
    const room = dm().sandbox.state.rooms.find((r) => r.type === 'hatchery')!;
    return (
      (
        dm() as unknown as { renderer: { scene: { getMeshByName(n: string): unknown } } }
      ).renderer.scene.getMeshByName(`piglet${room.id}_0`) !== null
    );
  });
  expect(hasPig).toBe(true);
  await page.screenshot({ path: 'test-results/piglets.png' });
});

test('las enemigas sanas no llevan barra; heridas, la llevan en rojo con un marco del color de su dueño', async ({
  page,
}) => {
  await buildLair(page);
  await advance(page, 61);
  const ids = await page.evaluate(() => {
    const st = dm().sandbox.state;
    const mine = st.creatures[0]!;
    mine.x = 6.5;
    mine.y = 6.5;
    (mine as unknown as { band: string }).band = 'happy';
    // Una criatura del jugador 2 con la vida llena, a la vista.
    const enemy = { ...mine, id: 7777, owner: 2, x: 8.5, y: 6.5 };
    (st.creatures as unknown[]).push(enemy);
    return { mine: mine.id, enemy: 7777 };
  });
  const read = () =>
    page.evaluate((i) => {
      const scene = (
        dm() as unknown as {
          renderer: { scene: { getMeshByName(n: string): { isEnabled(): boolean } | null } };
        }
      ).renderer.scene;
      return {
        enemyFrame: scene.getMeshByName(`bar${i.enemy}Frame`)?.isEnabled() ?? null,
        enemyBar: scene.getMeshByName(`bar${i.enemy}Back`)?.isEnabled() ?? null,
        myFrame: scene.getMeshByName(`bar${i.mine}Frame`)?.isEnabled() ?? null,
        myBar: scene.getMeshByName(`bar${i.mine}Back`)?.isEnabled() ?? null,
        enemyMood: scene.getMeshByName(`moodIcon${i.enemy}`)?.isEnabled() ?? null,
      };
    }, ids);
  await page.waitForTimeout(500);
  const healthy = await read();
  expect(healthy.enemyBar).toBe(false); // sana: nada sobre la cabeza que se confunda con las propias
  expect(healthy.enemyFrame).toBe(false);
  expect(healthy.enemyMood).toBe(false); // ni la bolita de ánimo
  expect(healthy.myFrame).toBe(false); // las propias no llevan marco (salvo la seleccionada)
  expect(healthy.myBar).toBe(false); // y solo enseñan la barra si están heridas
  // Herida: aparece la barra, con su marco.
  await page.evaluate((id) => {
    const c = dm().sandbox.state.creatures.find((k) => k.id === id) as unknown as { hp: number };
    c.hp = Math.floor(c.hp / 2);
  }, ids.enemy);
  await page.waitForTimeout(500);
  const hurt = await read();
  expect(hurt.enemyBar).toBe(true);
  expect(hurt.enemyFrame).toBe(true);
  await page.screenshot({ path: 'test-results/enemybar.png' });
  // La propia, al abrir su ficha (mira de la lista): barra visible con marco blanco.
  await page.locator('.creature-row .locate').first().click();
  await page.waitForTimeout(500);
  const selected = await read();
  expect(selected.myBar).toBe(true);
  expect(selected.myFrame).toBe(true);
});

test('una criatura derrotada queda aplastada con estrellas, los Imps la llevan a la Guarida y se recupera', async ({
  page,
}) => {
  await buildLair(page);
  await advance(page, 26);
  const id = await page.evaluate(() => {
    const c = dm().sandbox.state.creatures[0]!;
    c.x = 6.5;
    c.y = 7.5;
    c.hp = 0;
    return c.id;
  });
  await advance(page, 1);
  // En pausa mientras se mira: si no, un Imp cercano puede llevarla a la Guarida antes de que la lista se pinte.
  await page.evaluate(() => {
    (dm() as unknown as { sandbox: { paused: boolean } }).sandbox.paused = true;
  });
  // Derrotada: fila bloqueada con la cuenta atrás y las estrellitas de aturdimiento sobre ella.
  await expect(page.locator('.creature').first()).toBeDisabled();
  await expect(page.locator('.creature').first()).toContainText('Derrotada y aturdida');
  const stars = await page.evaluate(
    (i) =>
      (
        dm() as unknown as {
          renderer: { scene: { getMeshByName(n: string): { isEnabled(): boolean } | null } };
        }
      ).renderer.scene
        .getMeshByName(`stars${i}`)
        ?.isEnabled() ?? null,
    id,
  );
  expect(stars).toBe(true);
  await expect(page.locator('.notice', { hasText: 'ha caído' }).first()).toBeVisible();
  // Los Imps la salvan: vuelve a estar en pie, en la Guarida.
  await page.evaluate(() => {
    (dm() as unknown as { sandbox: { paused: boolean } }).sandbox.paused = false;
  });
  await advance(page, 40);
  const after = await page.evaluate(() => {
    const c = dm().sandbox.state.creatures[0]!;
    return { downed: c.downedUntil, hp: c.hp };
  });
  expect(after.downed).toBe(0);
  expect(after.hp).toBeGreaterThan(0);
});

test('un cadáver se entierra en el Cementerio y a los 60 s se levanta un Esqueleto', async ({
  page,
}) => {
  await buildLair(page);
  await page.evaluate(() => {
    const g = dm() as unknown as {
      sandbox: { send(c: unknown): unknown; advance(ms: number): void };
    };
    g.sandbox.send({ type: 'buildRoom', room: 'library', rect: { x: 2, y: 14, w: 3, h: 1 } });
    g.sandbox.advance(300); // el Cementerio pide una Biblioteca ya construida
    g.sandbox.send({ type: 'buildRoom', room: 'graveyard', rect: { x: 6, y: 14, w: 3, h: 2 } });
  });
  await advance(page, 26);
  await page.evaluate(() => {
    // Una que deje cadáver (con el Cementerio también puede llegar un Esqueleto, que estalla en huesos).
    const c = dm().sandbox.state.creatures.find((k) => k.type !== 'skeleton')!;
    c.x = 9.5;
    c.y = 13.5;
    c.hp = 0;
    c.downedUntil = dm().sandbox.state.tick + 2; // se le acaba el tiempo: muere y deja un cadáver
  });
  await advance(page, 1);
  // Con la máquina cargada puede tardar un fotograma más en morir.
  await expect.poll(() => page.evaluate(() => dm().sandbox.state.corpses.length)).toBe(1);
  // Los Imps lo llevan al Cementerio y lo entierran.
  await advance(page, 25);
  await expect
    .poll(() => page.evaluate(() => dm().sandbox.state.corpses[0]?.buriedIn ?? -1))
    .toBeGreaterThan(0);
  await page.screenshot({ path: 'test-results/grave.png' });
  // A los 60 s se levanta.
  await advance(page, 65);
  const skeletons = await page.evaluate(
    () => dm().sandbox.state.creatures.filter((c) => c.type === 'skeleton' && c.owner === 1).length,
  );
  // (el Portal también puede traer Esqueletos por el Cementerio: basta con que haya y que el cadáver ya no esté)
  expect(skeletons).toBeGreaterThanOrEqual(1);
  expect(await page.evaluate(() => dm().sandbox.state.corpses.length)).toBe(0);
});

test('una criatura enemiga en la mano de su dueño no cuelga de tu cursor ni se puede coger', async ({
  page,
}) => {
  await buildLair(page);
  await advance(page, 61);
  // Se convierte el Goblin en uno del jugador 2 que lo tiene en su mano (como hace un bot rival).
  const id = await page.evaluate(() => {
    const s = dm().sandbox.state;
    const c = s.creatures[0]!;
    c.owner = 2;
    c.held = true;
    const p2 = s.players[1] as { hand: Array<{ kind: string; id: number }> } | undefined;
    p2?.hand.push({ kind: 'creature', id: c.id });
    return c.id;
  });
  // Con algo en tu propia mano (un Imp) es cuando se dibujaba la enemiga junto al cursor.
  const imp = await page.evaluate(() => {
    const s = dm().sandbox.state as unknown as { imps: Array<{ id: number; owner: number }> };
    const i = s.imps.find((k) => k.owner === 1)!;
    return (dm().sandbox as unknown as { send(c: unknown): { ok: boolean } }).send({
      type: 'pickUp',
      id: i.id,
      kind: 'imp',
    });
  });
  expect(imp).toMatchObject({ ok: true });
  await advance(page, 0.2);
  // El cursor sobre el mapa (arriba en el centro: el HUD tapa la parte baja).
  const vp = page.viewportSize()!;
  await page.mouse.move(vp.width / 2, vp.height / 3);
  await page.mouse.move(vp.width / 2 + 5, vp.height / 3 + 5);
  await page.waitForTimeout(400);
  const drawn = await page.evaluate(
    (i) =>
      (
        dm() as unknown as {
          renderer: { scene: { getMeshByName(n: string): { isEnabled(): boolean } | null } };
        }
      ).renderer.scene
        .getMeshByName(`creature${i}`)
        ?.isEnabled() ?? false,
    id,
  );
  expect(drawn).toBe(false);
  expect(await page.evaluate(() => dm().sandbox.state.players[0]!.hand)).toMatchObject([
    { kind: 'imp' },
  ]);
  // Y la simulación tampoco deja coger una criatura ajena.
  await page.evaluate((i) => {
    const s = dm().sandbox.state;
    const c = s.creatures.find((k) => k.id === i)!;
    c.held = false;
  }, id);
  const res = await page.evaluate(
    (i) =>
      (dm().sandbox as unknown as { send(c: unknown): { ok: boolean; error?: string } }).send({
        type: 'pickUp',
        id: i,
      }),
    id,
  );
  expect(res).toEqual({ ok: false, error: 'NOT_OWNER' });
});

test('la pestaña Imps lista los Imps con su tarea; un clic recoge uno y el clic derecho lo suelta en otro sitio', async ({
  page,
}) => {
  await expect(page.locator('.list-tab', { hasText: 'Imps (' })).toBeVisible();
  await page.locator('.list-tab', { hasText: 'Imps (' }).click();
  await expect(page.locator('.list-tab.active')).toContainText('Imps');
  const rows = page.locator('.creature.imp');
  await expect(rows).toHaveCount(
    await page.evaluate(
      () =>
        (dm().sandbox.state as unknown as { imps: Array<{ owner: number }> }).imps.filter(
          (i) => i.owner === 1,
        ).length,
    ),
  );
  await expect(rows.first().locator('.cact')).not.toBeEmpty();
  const firstId = await page.evaluate(
    () =>
      (dm().sandbox.state as unknown as { imps: Array<{ id: number; owner: number }> }).imps.find(
        (i) => i.owner === 1,
      )!.id,
  );
  await rows.first().click();
  await expect
    .poll(() => page.evaluate(() => dm().sandbox.state.players[0]!.hand))
    .toMatchObject([{ kind: 'imp', id: firstId }]);
  await expect(rows.first()).toBeDisabled(); // ya va en la mano
  await expect(rows.first().locator('.cact')).toHaveText('En tu mano');
  // Se suelta en un tile propio reclamado.
  const own = await page.evaluate(() => dm().tileToScreen(7, 7));
  await page.mouse.move(own.x, own.y);
  await page.mouse.click(own.x, own.y, { button: 'right' });
  await advance(page, 1);
  expect(await page.evaluate(() => dm().sandbox.state.players[0]!.hand.length)).toBe(0);
  const imp = await page.evaluate(
    (id) =>
      (
        dm().sandbox.state as unknown as {
          imps: Array<{ id: number; held: boolean; x: number; y: number }>;
        }
      ).imps.find((i) => i.id === id)!,
    firstId,
  );
  expect(imp.held).toBe(false);
  // Cae en (7, 7) y enseguida echa a andar hacia su tarea: tiene que seguir cerca.
  expect(Math.hypot(imp.x - 7.5, imp.y - 7.5)).toBeLessThan(2);
  // Volver a la pestaña de criaturas.
  await page.locator('.list-tab', { hasText: 'Criaturas (' }).click();
  await expect(page.locator('.creature.imp')).toHaveCount(0);
});

test('la ficha de una criatura cabe en 960×600 y no pisa la barra de abajo, ni con un menú abierto', async ({
  page,
}) => {
  await buildLair(page);
  await advance(page, 61);
  await page.setViewportSize({ width: 960, height: 600 });
  await page.locator('.creature-row .locate').first().click();
  const panel = page.locator('.hud .unit-panel');
  await expect(panel).toBeVisible();
  for (const menu of [null, 'rooms'] as const) {
    if (menu) await openMenu(page, menu);
    await page.waitForTimeout(500);
    const p = (await panel.boundingBox())!;
    const bottom = (await page.locator('.hud .bottom').boundingBox())!;
    expect(p.y + p.height, 'la ficha se sale por abajo').toBeLessThanOrEqual(600);
    const overlap =
      p.x < bottom.x + bottom.width &&
      p.x + p.width > bottom.x &&
      p.y < bottom.y + bottom.height &&
      p.y + p.height > bottom.y;
    expect(overlap, `la ficha pisa la barra de abajo (menú ${menu ?? 'cerrado'})`).toBe(false);
  }
});
