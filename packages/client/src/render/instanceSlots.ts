/**
 * Huecos compactos de instancias ligeras: cada tile presente ocupa uno de los primeros `count` huecos (matriz de 16
 * números y color de 4), sin huecos vacíos en medio, para que la GPU no dibuje instancias ocultas. Al quitar un tile,
 * el del último hueco pasa al suyo. Puro (sin Babylon): lo usa terrainView.
 */
export class InstanceSlots {
  readonly matrices: Float32Array;
  readonly colors: Float32Array;
  /** Hueco de cada tile (-1: no está). */
  private readonly slotOf: Int32Array;
  /** Tile de cada hueco. */
  private readonly tileAt: Int32Array;
  count = 0;
  /** Cambió algo desde la última vez que se subió a la GPU. */
  dirty = false;

  constructor(capacity: number) {
    this.matrices = new Float32Array(capacity * 16);
    this.colors = new Float32Array(capacity * 4);
    this.slotOf = new Int32Array(capacity).fill(-1);
    this.tileAt = new Int32Array(capacity);
  }

  has(tile: number): boolean {
    return (this.slotOf[tile] as number) >= 0;
  }

  /** Pone el tile (o lo actualiza): matriz de escala (1, sy, 1) en el centro del tile a la altura y, y su color. */
  set(tile: number, x: number, z: number, sy: number, y: number, rgb: readonly number[]): void {
    let slot = this.slotOf[tile] as number;
    if (slot < 0) {
      slot = this.count++;
      this.slotOf[tile] = slot;
      this.tileAt[slot] = tile;
    }
    const a = this.matrices;
    const m = slot * 16;
    a.fill(0, m, m + 16);
    a[m] = 1;
    a[m + 5] = sy;
    a[m + 10] = 1;
    a[m + 12] = x + 0.5;
    a[m + 13] = y;
    a[m + 14] = z + 0.5;
    a[m + 15] = 1;
    const c = slot * 4;
    this.colors[c] = rgb[0] as number;
    this.colors[c + 1] = rgb[1] as number;
    this.colors[c + 2] = rgb[2] as number;
    this.colors[c + 3] = 1;
    this.dirty = true;
  }

  /** Quita el tile si está: el último hueco se mueve al suyo y el que queda libre se pone a cero. */
  remove(tile: number): void {
    const slot = this.slotOf[tile] as number;
    if (slot < 0) return;
    const last = --this.count;
    if (slot !== last) {
      const moved = this.tileAt[last] as number;
      this.matrices.copyWithin(slot * 16, last * 16, last * 16 + 16);
      this.colors.copyWithin(slot * 4, last * 4, last * 4 + 4);
      this.tileAt[slot] = moved;
      this.slotOf[moved] = slot;
    }
    this.matrices.fill(0, last * 16, last * 16 + 16);
    this.slotOf[tile] = -1;
    this.dirty = true;
  }

  /** Posición x z guardada para el tile (para pruebas), o null si no está. */
  positionOf(tile: number): [number, number] | null {
    const slot = this.slotOf[tile] as number;
    if (slot < 0) return null;
    return [this.matrices[slot * 16 + 12] as number, this.matrices[slot * 16 + 14] as number];
  }
}
