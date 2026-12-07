/**
 * Ajustes del jugador guardados en el navegador: volumen de los efectos y calidad gráfica. Puro salvo el
 * almacenamiento, que se pasa desde fuera (sin él, valen los de por defecto).
 */

export type GraphicsQuality = 'auto' | 'high' | 'low';

export const GRAPHICS_KEY = 'dm.graphics';
export const VOLUME_KEY = 'dm.volume';

export const GRAPHICS_LABEL: Readonly<Record<GraphicsQuality, string>> = {
  auto: 'Automática',
  high: 'Alta',
  low: 'Baja',
};

/** Qué quiere decir cada calidad, para su ayuda. */
export const GRAPHICS_HINT: Readonly<Record<GraphicsQuality, string>> = {
  auto: 'Con brillo y viñeta; se aligera sola si el juego va lento, y en el teléfono va sin posproceso.',
  high: 'Siempre con brillo, grano y antialias, aunque vaya lento.',
  low: 'Sin posproceso: más fluido y gasta menos memoria gráfica (útil en el teléfono).',
};

const ORDER: readonly GraphicsQuality[] = ['auto', 'high', 'low'];

type Storage = Pick<globalThis.Storage, 'getItem' | 'setItem'>;

export function readGraphics(storage: Storage | null | undefined): GraphicsQuality {
  try {
    const v = storage?.getItem(GRAPHICS_KEY);
    return v === 'high' || v === 'low' ? v : 'auto';
  } catch {
    return 'auto';
  }
}

export function writeGraphics(storage: Storage | null | undefined, q: GraphicsQuality): void {
  try {
    storage?.setItem(GRAPHICS_KEY, q);
  } catch {
    // Sin almacenamiento: se olvida al recargar.
  }
}

/** La siguiente al pulsar el botón: Automática → Alta → Baja → Automática. */
export function nextGraphics(q: GraphicsQuality): GraphicsQuality {
  return ORDER[(ORDER.indexOf(q) + 1) % ORDER.length]!;
}

/** Volumen de los efectos, de 0 a 1 (por defecto, 1). */
export function readVolume(storage: Storage | null | undefined): number {
  try {
    const raw = storage?.getItem(VOLUME_KEY);
    if (raw === null || raw === undefined) return 1;
    const v = Number(raw);
    return Number.isFinite(v) ? Math.max(0, Math.min(1, v)) : 1;
  } catch {
    return 1;
  }
}

export function writeVolume(storage: Storage | null | undefined, v: number): void {
  try {
    storage?.setItem(VOLUME_KEY, String(Math.max(0, Math.min(1, v))));
  } catch {
    // Sin almacenamiento: se olvida al recargar.
  }
}

/**
 * Cómo dibuja el posproceso cada calidad: `none`, sin posproceso (solo el retoque de color barato); `full`, completo;
 * `adaptive`, completo pero se aligera solo si bajan los fps.
 */
export function postprocessMode(
  q: GraphicsQuality,
  env: { phone: boolean; softwareGpu: boolean },
): 'none' | 'full' | 'adaptive' {
  if (q === 'low' || env.softwareGpu) return 'none';
  if (q === 'high') return 'full';
  return env.phone ? 'none' : 'adaptive';
}
