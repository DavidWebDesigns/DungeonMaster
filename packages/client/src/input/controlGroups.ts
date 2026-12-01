/**
 * Grupos guardados (lógica pura): Mayús (o Ctrl, si el navegador la deja pasar) + 1…5 guarda el grupo seleccionado en
 * ese hueco; 1…5 sin ningún menú abierto lo recupera, y pulsarlo dos veces seguidas centra la cámara en él.
 */

/** Huecos de grupo: teclas 1 a 5. */
export const GROUP_SLOTS = ['1', '2', '3', '4', '5'] as const;
/** Segundos entre dos pulsaciones para que cuenten como doble (centrar la cámara). */
export const DOUBLE_TAP_SECONDS = 0.45;

export type GroupSlot = (typeof GROUP_SLOTS)[number];

export const isGroupSlot = (k: string): k is GroupSlot =>
  (GROUP_SLOTS as readonly string[]).includes(k);

/** Hueco de un `KeyboardEvent.code` (Digit1…Digit5), o null. Con Mayús, `key` es «!», «"»…: por eso se usa `code`. */
export function slotOfCode(code: string): GroupSlot | null {
  const m = /^Digit([1-5])$/.exec(code);
  return m ? (m[1] as GroupSlot) : null;
}

export class ControlGroups {
  private readonly saved = new Map<GroupSlot, number[]>();
  private last: { slot: GroupSlot; at: number } | null = null;

  /** Guarda los ids en el hueco (un grupo vacío lo borra). */
  save(slot: GroupSlot, ids: readonly number[]): void {
    if (ids.length === 0) this.saved.delete(slot);
    else
      this.saved.set(
        slot,
        [...ids].sort((a, b) => a - b),
      );
  }

  /** Lo guardado en el hueco. */
  get(slot: GroupSlot): readonly number[] {
    return this.saved.get(slot) ?? [];
  }

  /**
   * Recupera el hueco: los ids que siguen siendo válidos (`alive`) y si hay que centrar la cámara (segunda pulsación
   * seguida). Si no queda ninguno, null. Lo que ya no existe se olvida.
   */
  recall(
    slot: GroupSlot,
    now: number,
    alive: (id: number) => boolean,
  ): { ids: number[]; center: boolean } | null {
    const ids = this.get(slot).filter(alive);
    this.save(slot, ids);
    if (ids.length === 0) {
      this.last = null;
      return null;
    }
    const center =
      this.last !== null && this.last.slot === slot && now - this.last.at <= DOUBLE_TAP_SECONDS;
    this.last = center ? null : { slot, at: now };
    return { ids, center };
  }
}

/** Punto medio de un grupo (para centrar la cámara), o null si está vacío. */
export function centroid(
  points: ReadonlyArray<{ x: number; y: number }>,
): { x: number; y: number } | null {
  if (points.length === 0) return null;
  let x = 0;
  let y = 0;
  for (const p of points) {
    x += p.x;
    y += p.y;
  }
  return { x: x / points.length, y: y / points.length };
}
