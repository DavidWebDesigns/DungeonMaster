/**
 * Modo teléfono: interfaz más grande para pantallas pequeñas y táctiles, en horizontal. Se elige en los ajustes
 * (automático, activado o desactivado) y se guarda en el navegador. Solo aspecto y entrada: nada de la partida.
 */

export type MobileSetting = 'auto' | 'on' | 'off';

const KEY = 'dm.mobileMode';
const ORDER: readonly MobileSetting[] = ['auto', 'on', 'off'];
/** En automático, se activa con pantalla táctil y el lado corto de la ventana hasta esto (px CSS). */
export const AUTO_MAX_SHORT_SIDE = 600;

export const MOBILE_LABEL: Record<MobileSetting, string> = {
  auto: 'Automático',
  on: 'Activado',
  off: 'Desactivado',
};

interface KeyValue {
  getItem(k: string): string | null;
  setItem(k: string, v: string): void;
}

export function readMobileSetting(storage: KeyValue | null): MobileSetting {
  const v = storage?.getItem(KEY);
  return v === 'on' || v === 'off' ? v : 'auto';
}

export function writeMobileSetting(storage: KeyValue | null, v: MobileSetting): void {
  try {
    storage?.setItem(KEY, v);
  } catch {
    // Sin almacenamiento (modo privado): el ajuste dura hasta recargar.
  }
}

/** Siguiente opción del botón de los ajustes: automático → activado → desactivado → automático. */
export function nextMobileSetting(v: MobileSetting): MobileSetting {
  return ORDER[(ORDER.indexOf(v) + 1) % ORDER.length] ?? 'auto';
}

/** ¿Va el modo teléfono con este ajuste en esta pantalla? */
export function mobileActive(
  v: MobileSetting,
  env: { coarsePointer: boolean; width: number; height: number },
): boolean {
  if (v !== 'auto') return v === 'on';
  return env.coarsePointer && Math.min(env.width, env.height) <= AUTO_MAX_SHORT_SIDE;
}

/** Lee el ajuste y pone (o quita) la clase `mobile` en `<html>`. Devuelve si quedó activo. */
export function applyMobileMode(win: Window = window): boolean {
  let storage: KeyValue | null;
  try {
    storage = win.localStorage;
  } catch {
    storage = null;
  }
  const on = mobileActive(readMobileSetting(storage), {
    coarsePointer: win.matchMedia?.('(pointer: coarse)').matches ?? false,
    width: win.innerWidth,
    height: win.innerHeight,
  });
  win.document.documentElement.classList.toggle('mobile', on);
  return on;
}

/**
 * En modo teléfono, el primer toque pide pantalla completa y bloquea la orientación en horizontal (Android; en iOS no
 * existe y se queda el aviso de girar el teléfono).
 */
export function lockLandscapeOnFirstTouch(win: Window = window): void {
  const once = (): void => {
    win.removeEventListener('pointerup', once);
    if (!win.document.documentElement.classList.contains('mobile')) return;
    goLandscape(win);
  };
  win.addEventListener('pointerup', once);
}

/** Pide pantalla completa y bloquea la orientación en horizontal (donde el navegador lo deja). */
function goLandscape(win: Window): void {
  const el = win.document.documentElement;
  const orientation = win.screen?.orientation as
    (ScreenOrientation & { lock?: (o: string) => Promise<void> }) | undefined;
  const lock = (): void => {
    orientation?.lock?.('landscape').catch(() => undefined);
  };
  if (!win.document.fullscreenElement && el.requestFullscreen)
    el.requestFullscreen({ navigationUI: 'hide' }).then(lock, () => undefined);
  else lock();
}

/** Clase de `<html>` que esconde el aviso de girar el teléfono (se pulsó «Continuar»). */
export const ROTATE_DISMISSED = 'rotate-dismissed';

/**
 * Botón «Continuar» del aviso de girar el teléfono: lo cierra (y vuelve a pedir pantalla completa en horizontal) aunque
 * el navegador siga creyendo que está en vertical, como pasa a veces al volver de otra app. Si luego el teléfono se
 * pone en horizontal, el aviso vuelve a estar listo para la próxima vez que se gire a vertical.
 */
export function wireRotateHint(win: Window = window): void {
  const html = win.document.documentElement;
  win.document.querySelector('.rotate-continue')?.addEventListener('click', () => {
    html.classList.add(ROTATE_DISMISSED);
    goLandscape(win);
  });
  win.matchMedia?.('(orientation: landscape)').addEventListener?.('change', (e) => {
    if (e.matches) html.classList.remove(ROTATE_DISMISSED);
  });
}
