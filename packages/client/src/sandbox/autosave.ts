/**
 * Guardado automático de las partidas locales (sola o contra bots): al empezar, cada cierto tiempo y cuando la página
 * deja de verse (cambiar de app en el teléfono, cerrar la pestaña, recargar). Así, al recargar o volver, la partida
 * sigue donde estaba (la dirección pasa a `?mode=load`). En red no se usa: el estado es del servidor.
 */

/** Cada cuánto se guarda mientras se juega (ms de reloj real). */
export const AUTOSAVE_EVERY_MS = 30_000;

/** Lo mínimo de la ventana que se usa (las pruebas pasan uno de mentira). */
export interface AutosaveWindow {
  addEventListener(type: 'pagehide', fn: () => void): void;
  setInterval(fn: () => void, ms: number): unknown;
  document: {
    visibilityState: string;
    addEventListener(type: 'visibilitychange', fn: () => void): void;
  };
}

/** Guarda ya y luego en cada ocasión: cada `AUTOSAVE_EVERY_MS`, al ocultarse la página y al salir de ella. */
export function startAutosave(win: AutosaveWindow, save: () => void): void {
  const safe = (): void => {
    try {
      save();
    } catch {
      // Un guardado que falla no debe parar el juego: se intenta en la siguiente ocasión.
    }
  };
  safe();
  win.setInterval(safe, AUTOSAVE_EVERY_MS);
  win.document.addEventListener('visibilitychange', () => {
    if (win.document.visibilityState === 'hidden') safe();
  });
  win.addEventListener('pagehide', safe);
}
