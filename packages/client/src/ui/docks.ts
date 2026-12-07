/**
 * Paneles plegables pegados a los bordes (minimapa a la izquierda, lista de criaturas e Imps a la derecha, atajos
 * abajo): cuáles están plegados, guardado en el navegador para la próxima partida. Puro salvo el almacenamiento, que
 * se pasa desde fuera.
 */

export type DockId = 'minimap' | 'list' | 'help';
/** true: plegado (solo se ve su pestaña en el borde). */
export type DockState = Readonly<Record<DockId, boolean>>;

export const DOCK_IDS: readonly DockId[] = ['minimap', 'list', 'help'];
/** Tecla de cada panel (minúscula; ver input/keymap.ts). */
export const DOCK_KEYS: Readonly<Record<DockId, string>> = { minimap: 'n', list: 'l', help: 'h' };
export const DOCKS_STORAGE_KEY = 'dm.ui.docks';
/** Al empezar, minimapa y lista a la vista; los atajos, plegados (su pestaña queda abajo a la derecha). */
export const DEFAULT_DOCKS: DockState = { minimap: false, list: false, help: true };

type Storage = Pick<globalThis.Storage, 'getItem' | 'setItem'>;

/** Lee lo guardado (lo que falte o no se entienda, por defecto). */
export function loadDocks(storage: Storage | null | undefined): DockState {
  try {
    const raw = storage?.getItem(DOCKS_STORAGE_KEY);
    if (!raw) return DEFAULT_DOCKS;
    const saved = JSON.parse(raw) as Record<string, unknown>;
    const out = { ...DEFAULT_DOCKS };
    for (const id of DOCK_IDS) if (typeof saved[id] === 'boolean') out[id] = saved[id];
    return out;
  } catch {
    return DEFAULT_DOCKS;
  }
}

export function saveDocks(storage: Storage | null | undefined, docks: DockState): void {
  try {
    storage?.setItem(DOCKS_STORAGE_KEY, JSON.stringify(docks));
  } catch {
    // Sin almacenamiento: se olvida al recargar.
  }
}

/** Pliega o despliega un panel. */
export function toggleDock(docks: DockState, id: DockId): DockState {
  return { ...docks, [id]: !docks[id] };
}

/** El panel de una tecla (n, l, h), o null. */
export function dockOfKey(key: string): DockId | null {
  const k = key.toLowerCase();
  return DOCK_IDS.find((id) => DOCK_KEYS[id] === k) ?? null;
}

/**
 * Lo que se ve, que puede no ser lo guardado: en el teléfono, con la ficha de una unidad abierta, la lista de la
 * derecha se pliega para dejar sitio (no se guarda: al cerrar la ficha vuelve como estaba).
 */
export function visibleDocks(
  docks: DockState,
  ctx: { mobile: boolean; unitOpen: boolean },
): DockState {
  return ctx.mobile && ctx.unitOpen && !docks.list ? { ...docks, list: true } : docks;
}
