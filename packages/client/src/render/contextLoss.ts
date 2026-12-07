/**
 * Qué hacer si el navegador quita el contexto WebGL a mitad de partida (pasa en los teléfonos al quedarse sin memoria
 * gráfica o al reiniciarse la GPU; Chrome deja el lienzo en blanco con una carita triste). El motor intenta
 * recuperarlo solo; si en `waitMs` no vuelve, se recarga la página: la partida local sigue desde el guardado
 * (`?mode=load`, que se guarda al salir) y la de red se reconecta. Si pasa una y otra vez en poco tiempo, en vez de
 * recargar sin fin se para y se dice qué pasa (`noteReload`). Puro salvo los relojes y el almacenamiento, que se pasan desde fuera.
 */

/** Espera antes de rendirse y recargar. */
export const CONTEXT_WAIT_MS = 2500;
/** Recargas por pérdida de contexto dentro de `RELOAD_WINDOW_MS` a partir de las cuales ya no se recarga. */
export const MAX_RELOADS = 3;
export const RELOAD_WINDOW_MS = 120_000;
export const RELOADS_KEY = 'dm.glLostReloads';

export interface ContextSource {
  onLost(fn: () => void): void;
  onRestored(fn: () => void): void;
}

export interface Timers {
  set(fn: () => void, ms: number): number;
  clear(id: number): void;
}

export interface ContextLossHandlers {
  /** Se perdió: enseña un aviso. */
  lost(): void;
  /** Volvió solo: quita el aviso. */
  restored(): void;
  /** No volvió a tiempo: recargar (o, si ya se recargó demasiadas veces, decir qué pasa). */
  giveUp(): void;
}

/** Vigila el contexto y llama a los manejadores. */
export function watchContextLoss(
  source: ContextSource,
  timers: Timers,
  handlers: ContextLossHandlers,
  waitMs = CONTEXT_WAIT_MS,
): void {
  let timer: number | null = null;
  source.onLost(() => {
    handlers.lost();
    if (timer === null)
      timer = timers.set(() => {
        timer = null;
        handlers.giveUp();
      }, waitMs);
  });
  source.onRestored(() => {
    if (timer !== null) timers.clear(timer);
    timer = null;
    handlers.restored();
  });
}

type KeyValue = Pick<Storage, 'getItem' | 'setItem'>;

/**
 * Apunta una recarga por pérdida de contexto y dice si se puede recargar (false: ya van `MAX_RELOADS` en
 * `RELOAD_WINDOW_MS`, mejor parar).
 */
export function noteReload(storage: KeyValue | null, nowMs: number): boolean {
  let times: number[] = [];
  try {
    const raw = storage?.getItem(RELOADS_KEY);
    const parsed: unknown = raw ? JSON.parse(raw) : [];
    if (Array.isArray(parsed)) times = parsed.filter((t): t is number => typeof t === 'number');
  } catch {
    times = [];
  }
  times = times.filter((t) => nowMs - t < RELOAD_WINDOW_MS);
  if (times.length >= MAX_RELOADS) return false;
  times.push(nowMs);
  try {
    storage?.setItem(RELOADS_KEY, JSON.stringify(times));
  } catch {
    // Sin almacenamiento: se recarga igual.
  }
  return true;
}
