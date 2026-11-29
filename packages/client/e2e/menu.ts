/** Ayuda de las pruebas de navegador: abrir los menús de la barra de abajo con el teclado, como un jugador. */
import type { Page } from '@playwright/test';

export type BarMenu = 'rooms' | 'traps' | 'structures' | 'spells' | 'orders';

/** Teclas que abren cada menú desde la barra cerrada: Q construir (1 salas, 2 trampas, 3 estructuras), E y R. */
const PATH: Readonly<Record<BarMenu, readonly string[]>> = {
  rooms: ['q', '1'],
  traps: ['q', '2'],
  structures: ['q', '3'],
  spells: ['e'],
  orders: ['r'],
};

/** Cierra la barra y abre `menu` con sus teclas. */
export async function openMenu(page: Page, menu: BarMenu): Promise<void> {
  await page.evaluate(() =>
    (window as unknown as { __dm: { setMenu(m: null): void } }).__dm.setMenu(null),
  );
  for (const k of PATH[menu]) await page.keyboard.press(k);
}

/** Abre `menu` y elige su opción `key` (1 a 9 y 0). */
export async function pick(page: Page, menu: BarMenu, key: string): Promise<void> {
  await openMenu(page, menu);
  await page.keyboard.press(key);
}
