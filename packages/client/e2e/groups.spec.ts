import { expect, test, type Page } from '@playwright/test';
import { pick } from './menu';

/** Lo que estas pruebas necesitan del juego (gancho de depuración en window.__dm). */
interface Hook {
  sandbox: {
    state: {
      tick: number;
      width: number;
      terrain: number[];
      owner: number[];
      mapVersion: number;
      players: Array<{ gold: number }>;
      creatures: Array<Record<string, unknown> & { id: number; x: number; y: number }>;
    };
  };
  data: { terrain: Array<{ id: string }> };
  camera: { targetX: number; targetZ: number; [k: string]: unknown };
  groupIds: readonly number[];
  fastForward(seconds: number): void;
  tileToScreen(x: number, y: number, h?: number): { x: number; y: number };
  creatureToScreen(id: number): { x: number; y: number } | null;
}
const dm = () => (window as unknown as { __dm: Hook }).__dm;

async function advance(page: Page, seconds: number) {
  await page.evaluate((s) => dm().fastForward(s), seconds);
  await page.waitForTimeout(250);
}

test.beforeEach(async ({ page }) => {
  await page.addInitScript(() => {
    (window as unknown as { dm: () => unknown }).dm = () =>
      (window as unknown as { __dm: unknown }).__dm;
  });
  await page.goto('/?mode=solo');
  await page.waitForFunction(() => (window as unknown as { __dm?: unknown }).__dm !== undefined);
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

test('arrastrar con el clic derecho selecciona en grupo y el clic izquierdo las manda a un tile', async ({
  page,
}) => {
  // Una Guarida para que llegue un Goblin; se clona para tener dos.
  await pick(page, 'rooms', '1');
  const a = await page.evaluate(() => dm().tileToScreen(2, 11));
  const b = await page.evaluate(() => dm().tileToScreen(4, 12));
  await page.mouse.move(a.x, a.y);
  await page.mouse.down();
  await page.mouse.move(b.x, b.y, { steps: 6 });
  await page.mouse.up();
  await advance(page, 1);
  await page.keyboard.press('Escape');
  await advance(page, 61);
  const ids = await page.evaluate(() => {
    const s = dm().sandbox.state;
    const first = s.creatures[0]!;
    if (s.creatures.length < 2) {
      const copy = JSON.parse(JSON.stringify(first)) as typeof first;
      copy.id = Math.max(...s.creatures.map((c) => c.id)) + 1;
      s.creatures.push(copy);
    }
    s.creatures.splice(2);
    // Quietas (aturdidas) mientras se arrastra, juntas y con la cámara encima.
    for (const [k, c] of s.creatures.entries()) {
      c.x = 5.5 + k;
      c.y = 6.5;
      c.path = [];
      (c.statuses as unknown[]).push({ kind: 'stun', until: s.tick + 600, value: 0 });
    }
    dm().camera = { ...dm().camera, targetX: 6, targetZ: 6.5 };
    return s.creatures.map((c) => c.id);
  });
  await page.waitForTimeout(200);
  const p = await page.evaluate((i) => dm().creatureToScreen(i), ids[0]!);
  const q = await page.evaluate((i) => dm().creatureToScreen(i), ids[1]!);
  const left = Math.min(p!.x, q!.x) - 40;
  const right = Math.max(p!.x, q!.x) + 40;
  const top = Math.min(p!.y, q!.y) - 40;
  const bottom = Math.max(p!.y, q!.y) + 40;
  await page.mouse.move(left, top);
  await page.mouse.down({ button: 'right' });
  await page.mouse.move((left + right) / 2, (top + bottom) / 2, { steps: 4 });
  await expect(page.locator('.selectbox')).toBeVisible();
  await page.mouse.move(right, bottom, { steps: 4 });
  await page.mouse.up({ button: 'right' });
  await expect(page.locator('.selectbox')).toBeHidden();
  expect(await page.evaluate(() => [...dm().groupIds])).toEqual([...ids].sort((x, y) => x - y));
  await expect(page.locator('.ordersbar')).toContainText('2 criaturas seleccionadas');
  await page.screenshot({ path: 'test-results/groups.png' });

  // Clic izquierdo en el suelo: orden de mover para las dos.
  const dest = await page.evaluate(() => dm().tileToScreen(8, 4));
  await page.mouse.click(dest.x, dest.y);
  await expect
    .poll(() =>
      page.evaluate(() => {
        const s = dm().sandbox.state;
        return s.creatures.map((c) => c.orderTile);
      }),
    )
    .toEqual([4 * 64 + 8, 4 * 64 + 8]);

  // Mayús+1 lo guarda; Esc lo suelta y 1 lo recupera.
  await page.keyboard.press('Shift+Digit1');
  await expect(page.locator('.notice', { hasText: 'Grupo 1 guardado (2)' }).first()).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(page.locator('.ordersbar')).toBeHidden();
  expect(await page.evaluate(() => dm().groupIds.length)).toBe(0);
  // Con un menú de la barra abierto, los números eligen en él: se cierra antes (Salas › Construir › nada).
  await page.keyboard.press('Escape');
  await page.keyboard.press('Escape');
  await expect(page.locator('.menu-head')).toBeHidden();
  await page.keyboard.press('1');
  expect(await page.evaluate(() => [...dm().groupIds])).toEqual([...ids].sort((x, y) => x - y));
  // Dos veces seguidas: la cámara se centra en el grupo.
  await page.evaluate(() => {
    dm().camera = { ...dm().camera, targetX: 30, targetZ: 30 };
  });
  await page.keyboard.press('1');
  await page.keyboard.press('1');
  const cam = await page.evaluate(() => [dm().camera.targetX, dm().camera.targetZ]);
  expect(cam[0]).toBeLessThan(15);
  expect(cam[1]).toBeLessThan(15);
});
