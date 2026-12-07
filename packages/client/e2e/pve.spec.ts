/** Modo por defecto: tu mazmorra contra 3 bots en dificultad normal. */
import { expect, test } from '@playwright/test';

interface Hook {
  versus: boolean;
  sandbox: {
    speed: number;
    bots: Array<{ playerId: number }>;
    state: { tick: number; players: Array<{ id: number }> };
  };
}

test('?mode=pve abre una partida PvE con 3 rivales y niebla, sin errores', async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(String(e)));
  await page.goto('/?mode=pve');
  await page.waitForFunction(() => (window as unknown as { __dm?: unknown }).__dm !== undefined);
  expect(
    await page.evaluate(
      () => (window as unknown as { __dm: Hook }).__dm.sandbox.state.players.length,
    ),
  ).toBe(4);
  expect(
    await page.evaluate(() =>
      (window as unknown as { __dm: Hook }).__dm.sandbox.bots.map((b) => b.playerId),
    ),
  ).toEqual([2, 3, 4]);
  expect(await page.evaluate(() => (window as unknown as { __dm: Hook }).__dm.versus)).toBe(true);
  await page.evaluate(() => ((window as unknown as { __dm: Hook }).__dm.sandbox.speed = 4));
  const t1 = await page.evaluate(
    () => (window as unknown as { __dm: Hook }).__dm.sandbox.state.tick,
  );
  // El reloj avanza (con la máquina cargada o recién arrancada tarda más: se espera hasta 15 s en vez de un tiempo fijo).
  await expect
    .poll(
      () => page.evaluate(() => (window as unknown as { __dm: Hook }).__dm.sandbox.state.tick),
      { timeout: 15_000 },
    )
    .toBeGreaterThan(t1 + 60);
  expect(errors).toEqual([]);
});

test('?rivals=1&difficulty=hard cambia el número de bots', async ({ page }) => {
  await page.goto('/?rivals=1&difficulty=hard');
  await page.waitForFunction(() => (window as unknown as { __dm?: unknown }).__dm !== undefined);
  expect(
    await page.evaluate(
      () => (window as unknown as { __dm: Hook }).__dm.sandbox.state.players.length,
    ),
  ).toBe(2);
});

test('la vista previa de menús muestra todas las pantallas y una partida no carga el menú', async ({
  page,
}) => {
  await page.goto('/?menus=preview');
  await expect(page.locator('.mainmenu')).toBeVisible();
  await expect(page.locator('.pvesetup .difficulties button')).toHaveCount(3);
  await expect(page.locator('.results .endstats')).toBeVisible();
  await page.goto('/?mode=pve');
  await page.waitForFunction(() => (window as unknown as { __dm?: unknown }).__dm !== undefined);
  await expect(page.locator('.mainmenu')).toHaveCount(0);
});

test('menú principal: contra la IA en el mapa pequeño, guardar con Esc y continuar la partida', async ({
  page,
}) => {
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(String(e)));
  await page.goto('/');
  await page.evaluate(() => localStorage.removeItem('dm.save'));
  await page.reload();
  await expect(page.locator('.mainmenu')).toBeVisible();
  await expect(page.locator('.mainmenu .continue')).toHaveCount(0);
  await page.locator('.mainmenu .pve').click();
  await page.locator('.pvesetup .rivals button', { hasText: '1' }).click();
  await page.locator('.pvesetup .maps button', { hasText: 'Pequeño' }).click();
  await page.locator('.pvesetup .start').click();
  await page.waitForFunction(() => (window as unknown as { __dm?: unknown }).__dm !== undefined);
  type G = { sandbox: { state: { tick: number; width: number; players: unknown[] } } };
  const read = () =>
    page.evaluate(() => {
      const st = (window as unknown as { __dm: G }).__dm.sandbox.state;
      return { tick: st.tick, width: st.width, players: st.players.length };
    });
  expect(await read()).toMatchObject({ width: 48, players: 2 });
  // La primera partida desde el menú tarda en arrancar con la máquina cargada (compila los sombreadores): más margen.
  await expect.poll(async () => (await read()).tick, { timeout: 20_000 }).toBeGreaterThan(20);

  // Esc abre los ajustes (y pausa); guardar deja la partida en el navegador.
  await page.locator('canvas').first().focus();
  await page.keyboard.press('Escape');
  await expect(page.locator('.settingsmenu')).toBeVisible();
  const paused = (await read()).tick;
  await page.waitForTimeout(500);
  expect((await read()).tick).toBe(paused);
  await page.locator('.settingsmenu .save').click();
  await expect(page.locator('.settings-msg')).toContainText('guardada');

  // Volver al menú (pide confirmar) y continuar: la partida sigue donde estaba.
  await page.locator('.settingsmenu .mainmenu-btn').click();
  await page.locator('.settingsmenu .confirm').click();
  await expect(page.locator('.mainmenu .continue')).toBeVisible();
  await page.locator('.mainmenu .continue').click();
  await page.waitForFunction(() => (window as unknown as { __dm?: unknown }).__dm !== undefined);
  const resumed = await read();
  expect(resumed.width).toBe(48);
  expect(resumed.tick).toBeGreaterThanOrEqual(paused);
  expect(errors).toEqual([]);
});

test('F9 llena el maná y F10 alterna ver todo el mapa (trampas de pruebas del PvE)', async ({
  page,
}) => {
  await page.goto('/?rivals=1');
  await page.waitForFunction(() => (window as unknown as { __dm?: unknown }).__dm !== undefined);
  type Dbg = {
    __dm: { sandbox: { revealMap: boolean; state: { players: Array<{ mana: number }> } } };
  };
  await page.evaluate(() => {
    (window as unknown as Dbg).__dm.sandbox.state.players[0]!.mana = 10;
  });
  await page.keyboard.press('F9');
  expect(
    await page.evaluate(() => (window as unknown as Dbg).__dm.sandbox.state.players[0]!.mana),
  ).toBe(1500); // el maná máximo (sin Cementerio)
  await page.keyboard.press('F10');
  expect(await page.evaluate(() => (window as unknown as Dbg).__dm.sandbox.revealMap)).toBe(true);
  await page.keyboard.press('F10');
  expect(await page.evaluate(() => (window as unknown as Dbg).__dm.sandbox.revealMap)).toBe(false);
});

test('resistencia: 90 s a velocidad ×4 contra 3 bots sin errores y con el reloj avanzando', async ({
  page,
}) => {
  test.setTimeout(150_000);
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(String(e)));
  page.on('console', (m) => {
    if (m.type() === 'error') errors.push(m.text());
  });
  await page.goto('/?seed=3');
  await page.waitForFunction(() => (window as unknown as { __dm?: unknown }).__dm !== undefined);
  await page.evaluate(() => ((window as unknown as { __dm: Hook }).__dm.sandbox.speed = 4));
  await page.waitForTimeout(90_000);
  const state = await page.evaluate(() => (window as unknown as { __dm: Hook }).__dm.sandbox.state);
  // Mucho más de lo que daría ×1 en 90 s (900 ticks), aunque el WebGL por software vaya lento.
  expect(state.tick).toBeGreaterThan(1500);
  expect(errors).toEqual([]);
});

test('el minimapa se dibuja y un clic en él mueve la cámara a ese punto', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 720 });
  await page.goto('/?rivals=1');
  await page.waitForFunction(() => (window as unknown as { __dm?: unknown }).__dm !== undefined);
  const mini = page.locator('canvas.minimap');
  await expect(mini).toBeVisible();
  type Cam = { __dm: { camera: { targetX: number; targetZ: number } } };
  const countDigs = () =>
    page.evaluate(
      () =>
        (
          window as unknown as {
            __dm: { sandbox: { state: { tasks: Array<{ kind: string; owner: number }> } } };
          }
        ).__dm.sandbox.state.tasks.filter((t) => t.kind === 'dig' && t.owner === 1).length,
    );
  const digsBefore = await countDigs();
  const before = await page.evaluate(() => (window as unknown as Cam).__dm.camera.targetX);
  const box = (await mini.boundingBox())!;
  // Esquina inferior derecha del minimapa = esquina inferior derecha del mapa (64×64).
  await page.mouse.click(box.x + box.width * 0.9, box.y + box.height * 0.9);
  const after = await page.evaluate(() => (window as unknown as Cam).__dm.camera);
  expect(after.targetX).toBeGreaterThan(before + 10);
  expect(after.targetX).toBeGreaterThan(50);
  expect(after.targetZ).toBeGreaterThan(50);
  // El clic en el minimapa no marca nada para excavar en el mapa (las tareas del bot rival no cuentan).
  expect(await countDigs()).toBe(digsBefore);
  await page.screenshot({ path: 'test-results/minimap.png' });
});

test('P pausa la partida y el reloj lo indica; ] sube la velocidad y se ve en la barra', async ({
  page,
}) => {
  await page.goto('/?rivals=1');
  await page.waitForFunction(() => (window as unknown as { __dm?: unknown }).__dm !== undefined);
  const tick = () =>
    page.evaluate(() => (window as unknown as { __dm: Hook }).__dm.sandbox.state.tick);
  await page.keyboard.press('p');
  await expect(page.locator('.chip.clock')).toContainText('Pausa');
  const t1 = await tick();
  await page.waitForTimeout(800);
  expect(await tick()).toBe(t1);
  await page.keyboard.press('p');
  await expect(page.locator('.chip.clock')).not.toContainText('Pausa');
  await page.keyboard.press(']');
  await expect(page.locator('.chip.clock')).toContainText('×2');
});

test('el minimapa no tapa ningún otro panel de la interfaz', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 720 });
  await page.goto('/?rivals=1');
  await page.waitForFunction(() => (window as unknown as { __dm?: unknown }).__dm !== undefined);
  const mini = (await page.locator('canvas.minimap').boundingBox())!;
  const overlaps = (b: { x: number; y: number; width: number; height: number }) =>
    b.x < mini.x + mini.width &&
    b.x + b.width > mini.x &&
    b.y < mini.y + mini.height &&
    b.y + b.height > mini.y;
  for (const sel of ['.creatures', '.top', '.bottom', '.notices']) {
    for (const el of await page.locator(sel).all()) {
      const b = await el.boundingBox();
      if (b && b.width > 0 && b.height > 0)
        expect(overlaps(b), `${sel} solapa el minimapa`).toBe(false);
    }
  }
});

test('las unidades rivales llevan un símbolo de enemigo y las propias no', async ({ page }) => {
  await page.goto('/?rivals=1');
  await page.waitForFunction(() => (window as unknown as { __dm?: unknown }).__dm !== undefined);
  type Dbg = {
    __dm: {
      sandbox: { state: { imps: Array<{ id: number; owner: number }> } };
      renderer: { scene: { getMeshByName(n: string): { isEnabled(): boolean } | null } };
    };
  };
  await page.evaluate(() => (window as unknown as Dbg).__dm.sandbox.state.imps.length);
  await page.waitForTimeout(500);
  const res = await page.evaluate(() => {
    const d = (window as unknown as Dbg).__dm;
    const mark = (id: number) => d.renderer.scene.getMeshByName(`enemyMark${id}i`) !== null;
    return {
      mine: d.sandbox.state.imps.filter((i) => i.owner === 1).map((i) => mark(i.id)),
      theirs: d.sandbox.state.imps.filter((i) => i.owner !== 1).map((i) => mark(i.id)),
    };
  });
  expect(res.mine.length).toBeGreaterThan(0);
  expect(res.mine.every((m) => !m)).toBe(true);
  expect(res.theirs.length).toBeGreaterThan(0);
  expect(res.theirs.every((m) => m)).toBe(true);
});

test('el Corazón muestra su barra de vida cuando recibe daño (y no antes)', async ({ page }) => {
  await page.goto('/?mode=solo');
  await page.waitForFunction(() => (window as unknown as { __dm?: unknown }).__dm !== undefined);
  type Dbg = {
    __dm: {
      sandbox: {
        state: {
          players: Array<{ id: number; heartHp: number }>;
          rooms: Array<{ id: number; type: string; owner: number }>;
        };
      };
      renderer: { scene: { getMeshByName(n: string): { isEnabled(): boolean } | null } };
    };
  };
  const heartId = await page.evaluate(
    () =>
      (window as unknown as Dbg).__dm.sandbox.state.rooms.find(
        (r) => r.type === 'heart' && r.owner === 1,
      )!.id,
  );
  const barOf = () =>
    page.evaluate(
      (id) =>
        (window as unknown as Dbg).__dm.renderer.scene.getMeshByName(`heartBarFill${id}`) !== null,
      heartId,
    );
  await page.waitForTimeout(400);
  expect(await barOf()).toBe(false);
  await page.evaluate(() => {
    (window as unknown as Dbg).__dm.sandbox.state.players.find((p) => p.id === 1)!.heartHp -= 2000;
  });
  await page.waitForTimeout(400);
  expect(await barOf()).toBe(true);
  await page.screenshot({ path: 'test-results/heartbar.png' });
});

test('guardado automático: al recargar, la partida sigue donde estaba', async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(String(e)));
  await page.goto('/?mode=pve&rivals=1&map=map-4p-small');
  await page.waitForFunction(() => (window as unknown as { __dm?: unknown }).__dm !== undefined);
  await expect.poll(() => page.evaluate(() => location.search)).toBe('?mode=load');
  type G = { __dm: { fastForward(s: number): void; sandbox: { state: { tick: number } } } };
  const before = await page.evaluate(() => {
    const g = (window as unknown as G).__dm;
    g.fastForward(20);
    return g.sandbox.state.tick;
  });
  await page.reload();
  await page.waitForFunction(() => (window as unknown as { __dm?: unknown }).__dm !== undefined);
  const after = await page.evaluate(() => (window as unknown as G).__dm.sandbox.state.tick);
  expect(after).toBeGreaterThanOrEqual(before);
  expect(errors).toEqual([]);
});

test('teléfono en vertical: el aviso de girar tiene un botón Continuar que lo cierra', async ({
  page,
}) => {
  await page.setViewportSize({ width: 375, height: 812 });
  await page.goto('/?mode=solo');
  await page.evaluate(() => localStorage.setItem('dm.mobileMode', 'on'));
  await page.reload();
  await page.waitForFunction(() => (window as unknown as { __dm?: unknown }).__dm !== undefined);
  await expect(page.locator('.rotate-hint')).toBeVisible();
  await page.locator('.rotate-continue').click();
  await expect(page.locator('.rotate-hint')).toBeHidden();
});

test('ajustes: pantalla completa se activa y, al desactivarla, sale', async ({ page }) => {
  await page.goto('/?mode=solo');
  await page.waitForFunction(() => (window as unknown as { __dm?: unknown }).__dm !== undefined);
  await page.locator('canvas').first().focus();
  await page.keyboard.press('Escape');
  const toggle = page.locator('.settingsmenu .fullscreen-toggle');
  await expect(toggle).toHaveText('Pantalla completa: Desactivada');
  await toggle.click();
  await expect(toggle).toHaveText('Pantalla completa: Activada');
  expect(await page.evaluate(() => document.fullscreenElement !== null)).toBe(true);
  await toggle.click();
  await expect(toggle).toHaveText('Pantalla completa: Desactivada');
  expect(await page.evaluate(() => document.fullscreenElement === null)).toBe(true);
});

for (const size of [
  { width: 960, height: 600, mobile: false },
  { width: 740, height: 360, mobile: true },
]) {
  test(`barra de arriba a ${size.width}×${size.height}: entra entera y no pisa la rueda de ajustes`, async ({
    page,
  }) => {
    await page.setViewportSize({ width: size.width, height: size.height });
    await page.goto('/?rivals=1');
    await page.evaluate(
      (on) => localStorage.setItem('dm.mobileMode', on ? 'on' : 'off'),
      size.mobile,
    );
    await page.reload();
    await page.waitForFunction(() => (window as unknown as { __dm?: unknown }).__dm !== undefined);
    const gear = (await page.locator('.settingsbtn').boundingBox())!;
    for (const el of await page.locator('.hud .top > *').all()) {
      const b = (await el.boundingBox())!;
      const what = (await el.textContent()) ?? '';
      expect(b.x, `${what} se sale por la izquierda`).toBeGreaterThanOrEqual(0);
      expect(b.x + b.width, `${what} se sale por la derecha`).toBeLessThanOrEqual(size.width);
      expect(
        b.x + b.width <= gear.x || b.y >= gear.y + gear.height,
        `${what} pisa los ajustes`,
      ).toBe(true);
      // El texto no se corta dentro de su ficha.
      expect(await el.evaluate((e) => e.scrollWidth <= e.clientWidth + 1), what).toBe(true);
    }
    // Rendirse ya no está en la barra: va en Ajustes.
    await expect(page.locator('.hud .surrender')).toHaveCount(0);
  });
}

test('menús de inicio en un teléfono tumbado (740×360): todo a la vista, sin desplazarse, y a la medida del dedo', async ({
  page,
}) => {
  await page.setViewportSize({ width: 740, height: 360 });
  await page.goto('/');
  await page.evaluate(() => localStorage.setItem('dm.mobileMode', 'on'));
  await page.reload();
  const allInView = async (what: string) => {
    await expect(page.locator('.menu-card')).toBeVisible();
    for (const el of await page.locator('.menu-card button, .menu-card input').all()) {
      const b = (await el.boundingBox())!;
      const label = `${what}: ${(await el.textContent()) || (await el.inputValue())}`;
      expect(b.y, `${label} se sale por arriba`).toBeGreaterThanOrEqual(0);
      expect(b.y + b.height, `${label} se sale por abajo`).toBeLessThanOrEqual(360);
      expect(b.height, `${label} es pequeño para el dedo`).toBeGreaterThanOrEqual(44);
    }
  };
  await allInView('menú principal');
  // Cada opción dice para qué es.
  await expect(page.locator('.mainmenu button.pve .menu-note')).toContainText('rivales');
  await expect(page.locator('.mainmenu button.multiplayer .menu-note')).toContainText('código');
  await page.locator('.mainmenu button.pve').click();
  await allInView('partida contra la IA');
  await expect(page.locator('.pvesetup button.start')).toBeInViewport();
});
