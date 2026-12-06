import type { DataSet, MatchState, TaskKind } from '@dm/shared';
import { FOG, styleForTile, type TileStyle } from './tileStyle';

const sameRgb = (a: TileStyle['mark'], b: TileStyle['mark']) =>
  a === b || (!!a && !!b && a[0] === b[0] && a[1] === b[1] && a[2] === b[2]);

const same = (a: TileStyle, b: TileStyle) =>
  a.height === b.height &&
  a.surface === b.surface &&
  (a.glow ?? 0) === (b.glow ?? 0) &&
  sameRgb(a.mark, b.mark) &&
  a.color[0] === b.color[0] &&
  a.color[1] === b.color[1] &&
  a.color[2] === b.color[2];

/**
 * Guarda el aspecto actual de cada tile y dice cuáles cambiaron desde la última vez.
 * Así el motor gráfico solo reescribe los bloques que de verdad cambian.
 */
export class TerrainStyles {
  readonly styles: TileStyle[] = [];
  /** Color de cada tile sin la niebla (para el minimapa, que por ahora lo enseña todo). */
  readonly clear: Array<{ color: TileStyle['color'] }> = [];

  /** Recalcula todos los tiles y devuelve los que cambiaron (la primera vez, todos). */
  sync(
    state: MatchState,
    data: DataSet,
    localPlayer: number,
    /** Niebla de guerra: lo que se ve ahora y lo que ya se vio alguna vez. Sin ella, todo se ve. */
    fog: { visible: Uint8Array; seen: ArrayLike<number> } | null = null,
  ): number[] {
    const marks = new Map<number, TaskKind>();
    // Los muros que los Imps refuerzan por su cuenta no se marcan: la marca es para las órdenes del jugador.
    for (const t of state.tasks)
      if (t.owner === localPlayer && !(t.auto && t.kind === 'reinforce')) marks.set(t.tile, t.kind);
    const changed: number[] = [];
    const total = state.width * state.height;
    for (let i = 0; i < total; i++) {
      const f = fog
        ? fog.visible[i] === 1
          ? FOG.visible
          : fog.seen[i] === 1
            ? FOG.remembered
            : FOG.unseen
        : 1;
      const next = styleForTile(state, data, i, marks.get(i), f);
      const c = next.color;
      this.clear[i] = { color: f === 1 ? c : [c[0] / f, c[1] / f, c[2] / f] };
      const prev = this.styles[i];
      if (!prev || !same(prev, next)) {
        this.styles[i] = next;
        changed.push(i);
      }
    }
    return changed;
  }
}
