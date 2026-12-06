/**
 * Convierte lo que pasó en la simulación (eventos y cambios de estado) en efectos de "game feel":
 * partículas y sonidos. Pura: no dibuja ni suena nada, solo decide qué debe pasar.
 */
import { isVeinTerrain, type DataSet, type MatchState, type SimEvent } from '@dm/shared';
import type { RGB } from '../render/palette';
import { playerColor } from '../render/palette';
import type { CreatureAnimKind } from './anim';

export type SoundName =
  | 'click'
  | 'dig'
  | 'coin'
  | 'deposit'
  | 'claim'
  | 'build'
  | 'sell'
  | 'pop'
  | 'error'
  | 'slap'
  | 'levelup'
  | 'payday'
  | 'pickup'
  | 'hit'
  | 'death'
  | 'zap'
  | 'horn'
  | 'gameover'
  | 'trap'
  | 'alarm'
  | 'combat'
  | 'ability'
  | 'squeal'
  | 'chomp'
  | 'gulp'
  | 'burp'
  | 'snore'
  | 'pick'
  | 'hammer'
  | 'step'
  | 'stepStone'
  | 'splash';

export type Effect =
  | {
      type: 'burst';
      x: number;
      y: number;
      z: number;
      color: RGB;
      count: number;
      speed: number;
      up: number;
      size: number;
    }
  | { type: 'sound'; sound: SoundName; volume: number }
  /** Atacan el Corazón del jugador local: temblor, pulso rojo y alarma. `strength` de 0 a 1. */
  | { type: 'heartAlert'; strength: number }
  /** Aplastar, soltar o destellar a una criatura. */
  | { type: 'creatureAnim'; creatureId: number; anim: CreatureAnimKind }
  /** Golpe recibido: la criatura reacciona apartándose de `from` (dónde se cree que está el atacante; null, de frente). */
  | { type: 'hitReact'; creatureId: number; from: { x: number; y: number } | null }
  /** La criatura murió (para que su modelo caiga y se desvanezca en vez de desaparecer). */
  | { type: 'creatureKilled'; creatureId: number }
  /** Texto que sube sobre un punto del mapa (en tiles). */
  | { type: 'floater'; x: number; y: number; text: string; color: string }
  /** Sale una piedra rodante de (x, y) en la dirección (dx, dy), `tiles` tiles hasta el muro. */
  | { type: 'boulder'; x: number; y: number; dx: number; dy: number; tiles: number }
  /** Un Imp abofeteado: da una vuelta. */
  | { type: 'impSpin'; impId: number };

/** Lo que hay que recordar de un tick al siguiente para detectar cambios. */
export interface FeelSnapshot {
  terrain: number[];
  owner: number[];
  carry: Map<number, number>;
  /** Criaturas que estaban en la mano: al dejar de estarlo, se han soltado. */
  held: Set<number>;
}

export function takeSnapshot(state: MatchState): FeelSnapshot {
  return {
    terrain: state.terrain.slice(),
    owner: state.owner.slice(),
    carry: new Map(state.imps.map((i) => [i.id, i.carry])),
    held: new Set(state.creatures.filter((c) => c.held).map((c) => c.id)),
  };
}

const DIRT: RGB = [0.45, 0.3, 0.18];
const GOLD: RGB = [0.98, 0.82, 0.2];
const DIAMOND: RGB = [0.55, 0.95, 1];
const STEEL: RGB = [0.5, 0.52, 0.62];
const DUST: RGB = [0.6, 0.55, 0.5];
const PURPLE: RGB = [0.7, 0.4, 1];
const POISON: RGB = [0.45, 0.95, 0.3];
const BONE: RGB = [0.92, 0.9, 0.8];

/** Cada cuántos ticks suelta una moneda un Imp que está minando (para no llenar la pantalla). */
const COIN_EVERY_TICKS = 3;
/** Cada cuántos ticks un Temblor en marcha suelta otra nube de polvo. */
const QUAKE_DUST_EVERY_TICKS = 2;

/** Daño de un golpe al Corazón que hace temblar la pantalla al máximo (decoración, no cambia la partida). */
const HEART_SHAKE_DAMAGE = 400;

export function deriveEffects(
  prev: FeelSnapshot,
  state: MatchState,
  data: DataSet,
  events: readonly SimEvent[],
  localPlayer: number,
  /** Si se indica, los golpes y hechizos que pasan fuera de la vista del jugador no se dibujan ni suenan. */
  visibleAt?: (x: number, y: number) => boolean,
): Effect[] {
  const out: Effect[] = [];
  const burst = (
    x: number,
    y: number,
    z: number,
    color: RGB,
    count: number,
    speed: number,
    up: number,
    size: number,
  ) => out.push({ type: 'burst', x, y, z, color, count, speed, up, size });
  const impById = new Map(state.imps.map((i) => [i.id, i]));

  // Tiles que cambiaron: muro que se abre, suelo que se reclama.
  const seen = new Set<number>();
  for (const e of events) {
    if (e.type !== 'tileChanged' || seen.has(e.tile)) continue;
    seen.add(e.tile);
    const x = (e.tile % state.width) + 0.5;
    const z = Math.floor(e.tile / state.width) + 0.5;
    const before = data.terrain[prev.terrain[e.tile] as number];
    const after = data.terrain[state.terrain[e.tile] as number];
    if (before && after && !before.walkable && after.walkable) {
      const color = isVeinTerrain(before) ? (before.infinite ? DIAMOND : GOLD) : DIRT;
      burst(x, 0.5, z, color, 14, 2.2, 2.5, 0.16);
      out.push({ type: 'sound', sound: 'dig', volume: 1 });
    } else if (before && after && !before.walkable && !after.walkable) {
      // Refuerzo: chispas de acero.
      burst(x, 0.9, z, STEEL, 8, 1.6, 1.5, 0.12);
    } else if (
      (prev.owner[e.tile] as number) !== (state.owner[e.tile] as number) &&
      state.owner[e.tile] !== 0
    ) {
      burst(x, 0.2, z, playerColor(state.owner[e.tile] as number), 4, 0.8, 1.2, 0.1);
      out.push({ type: 'sound', sound: 'claim', volume: 0.5 });
    }
  }

  const seesAt = (x: number, y: number) => visibleAt === undefined || visibleAt(x, y);
  /** Criaturas que estallaron en este lote: no se les pone la animación de caer. */
  const shattered = new Set<number>();
  for (const e of events) {
    // Combate y hechizos: se ven los de cualquiera, pero solo si ocurren dentro de la vista.
    if (e.type === 'hit') {
      if (!seesAt(e.x, e.y)) continue;
      const heart = e.targetKind === 'heart';
      if (heart && e.targetOwner === localPlayer) {
        out.push({
          type: 'heartAlert',
          strength: Math.min(1, 0.15 + e.damage / HEART_SHAKE_DAMAGE),
        });
        out.push({ type: 'sound', sound: 'alarm', volume: 0.7 });
      }
      burst(
        e.x,
        0.6,
        e.y,
        heart
          ? [1, 0.2, 0.2]
          : e.targetKind === 'room' || e.targetKind === 'trap'
            ? DUST
            : [0.95, 0.25, 0.2],
        heart ? 10 : 5,
        1.4,
        2,
        heart ? 0.16 : 0.1,
      );
      out.push({ type: 'sound', sound: 'hit', volume: 0.6 });
      // La criatura golpeada se encoge y destella (la del dueño del golpe más cercana al punto del impacto).
      if (e.targetKind === 'creature') {
        let best: { id: number; d: number } | null = null;
        for (const c of state.creatures) {
          if (c.owner !== e.targetOwner) continue;
          const d = Math.hypot(c.x - e.x, c.y - e.y);
          if (d < 0.75 && (!best || d < best.d)) best = { id: c.id, d };
        }
        if (best) {
          out.push({ type: 'creatureAnim', creatureId: best.id, anim: 'hit' });
          out.push({
            type: 'hitReact',
            creatureId: best.id,
            from: likelyAttacker(state, e.attackerOwner, e.x, e.y),
          });
        }
      }
      continue;
    }
    if (e.type === 'tileDestroyed') {
      const x = (e.tile % state.width) + 0.5;
      const z = Math.floor(e.tile / state.width) + 0.5;
      if (!seesAt(x, z)) continue;
      burst(x, 0.3, z, DUST, 14, 1.8, 2.4, 0.18);
      out.push({ type: 'sound', sound: 'death', volume: 0.8 });
      continue;
    }
    if (e.type === 'abilityUsed') {
      if (!seesAt(e.x, e.y)) continue;
      const def = data.abilities.find((a) => a.id === e.ability);
      const color: RGB =
        def?.effect.type === 'dive'
          ? [0.85, 0.8, 1]
          : def?.effect.type === 'charge'
            ? [0.8, 0.8, 0.9]
            : def?.effect.type === 'reassemble'
              ? [0.9, 0.9, 0.75]
              : def?.effect.type === 'status' && def.effect.status === 'weaken'
                ? [0.6, 0.3, 0.8]
                : [0.45, 0.8, 1];
      burst(e.x, 0.7, e.y, color, 14, 1.8, 2.8, 0.13);
      out.push({ type: 'floater', x: e.x, y: e.y, text: def?.name ?? e.ability, color: '#cfe4ff' });
      out.push({ type: 'sound', sound: 'ability', volume: 0.8 });
      continue;
    }
    if (e.type === 'spellCast') {
      if (!seesAt(e.x, e.y)) continue;
      if (e.spell === 'lightning') {
        burst(e.x, 1.2, e.y, [1, 0.95, 0.4], 24, 2.2, 4, 0.14);
        out.push({ type: 'sound', sound: 'zap', volume: 1 });
      } else if (e.spell === 'callToArms') {
        burst(e.x, 0.8, e.y, [0.5, 0.7, 1], 16, 1.8, 3, 0.14);
        out.push({ type: 'sound', sound: 'horn', volume: 1 });
      } else if (e.spell === 'retreat') {
        burst(e.x, 0.8, e.y, [1, 0.85, 0.35], 16, 1.8, 3, 0.14);
        out.push({ type: 'sound', sound: 'horn', volume: 0.8 });
      } else if (e.spell === 'haste') {
        burst(e.x, 0.8, e.y, [0.5, 0.8, 1], 10, 1.2, 2, 0.1);
      } else if (e.spell === 'heal') {
        burst(e.x, 0.8, e.y, [0.4, 1, 0.5], 10, 1.2, 2.6, 0.1);
      } else if (e.spell === 'quake') {
        // Temblor: gran nube de polvo y un golpe; durante el temblor sigue saliendo polvo (ver abajo).
        burst(e.x, 0.3, e.y, DUST, 40, 4, 2.6, 0.22);
        out.push({ type: 'heartAlert', strength: 0.6 });
        out.push({ type: 'sound', sound: 'death', volume: 1 });
      }
      continue;
    }
    if (e.type === 'roomGold') {
      if (e.playerId !== localPlayer) continue;
      burst(e.x, 0.6, e.y, GOLD, 10, 1.4, 2.6, 0.12);
      out.push({ type: 'floater', x: e.x, y: e.y, text: `+${e.amount} oro`, color: '#ffd86a' });
      out.push({ type: 'sound', sound: 'coin', volume: 0.6 });
      continue;
    }
    if (e.type === 'possessed' || e.type === 'unpossessed') {
      if (e.playerId !== localPlayer) continue;
      const c = state.creatures.find((k) => k.id === e.creatureId);
      if (c) burst(c.x, 0.8, c.y, [0.85, 0.9, 1], 18, 1.8, 2.6, 0.14);
      out.push({ type: 'sound', sound: e.type === 'possessed' ? 'ability' : 'pop', volume: 0.9 });
      continue;
    }
    if (e.type === 'creatureImprisoned') {
      if (e.playerId !== localPlayer && e.victimOwner !== localPlayer) continue;
      burst(e.x, 0.6, e.y, PURPLE, 10, 1.3, 2, 0.12);
      out.push({
        type: 'floater',
        x: e.x,
        y: e.y,
        text: `Prisionera (${Math.round(e.seconds)} s)`,
        color: '#d9a6ff',
      });
      continue;
    }
    if (e.type === 'creatureSummoned') {
      if (e.playerId !== localPlayer && !seesAt(e.x, e.y)) continue;
      burst(e.x, 0.8, e.y, [0.75, 0.15, 0.25], 30, 2.6, 3.4, 0.17);
      const name = data.creatures.find(
        (c) => c.id === state.creatures.find((k) => k.id === e.creatureId)?.type,
      )?.name;
      out.push({
        type: 'floater',
        x: e.x,
        y: e.y,
        text: `¡${name ?? 'Invocación'}!`,
        color: '#ff8a9a',
      });
      out.push({ type: 'sound', sound: 'horn', volume: 0.9 });
      continue;
    }
    if (e.type === 'impLevelUp') {
      if (e.playerId !== localPlayer) continue;
      burst(e.x, 0.6, e.y, GOLD, 8, 1.2, 2.4, 0.1);
      out.push({ type: 'floater', x: e.x, y: e.y, text: `Imp nivel ${e.level}`, color: '#ffd86a' });
      continue;
    }
    if (e.type === 'poisoned') {
      if (!seesAt(e.x, e.y) && e.playerId !== localPlayer) continue;
      burst(e.x, 0.8, e.y, POISON, 14, 1.4, 2, 0.13);
      out.push({ type: 'floater', x: e.x, y: e.y, text: 'Envenenada', color: '#9cf07a' });
      continue;
    }
    if (e.type === 'poisonCured') {
      if (e.playerId !== localPlayer) continue;
      burst(e.x, 0.8, e.y, [0.85, 0.95, 1], 10, 1.2, 2.4, 0.11);
      out.push({
        type: 'floater',
        x: e.x,
        y: e.y,
        text: e.by > 0 ? 'Veneno disipado' : 'Curada del veneno',
        color: '#e8f4ff',
      });
      continue;
    }
    if (e.type === 'trapUpgraded') {
      if (e.playerId !== localPlayer) continue;
      const x = (e.tile % state.width) + 0.5;
      const z = Math.floor(e.tile / state.width) + 0.5;
      burst(x, 0.5, z, GOLD, 14, 1.6, 2.6, 0.13);
      out.push({ type: 'floater', x, y: z, text: 'Nivel 2', color: '#ffd86a' });
      out.push({ type: 'sound', sound: 'build', volume: 0.8 });
      continue;
    }
    if (e.type === 'creatureShattered') {
      // Huesos frágiles: estalla en una lluvia de huesos y desaparece en el acto (sin caer ni cadáver).
      shattered.add(e.creatureId);
      if (!seesAt(e.x, e.y) && e.playerId !== localPlayer) continue;
      burst(e.x, 0.5, e.y, BONE, 26, 3, 3.4, 0.17);
      burst(e.x, 0.2, e.y, DUST, 10, 1.4, 1.2, 0.14);
      out.push({ type: 'sound', sound: 'death', volume: 0.8 });
      continue;
    }
    if (e.type === 'creatureDied' && e.cause !== 'starvation') {
      if (e.cause === 'eliminated' || shattered.has(e.creatureId)) continue;
      out.push({ type: 'creatureKilled', creatureId: e.creatureId });
      out.push({ type: 'sound', sound: 'death', volume: 0.7 });
      continue;
    }
    if (e.type === 'creatureDowned') {
      // Cae derrotada: polvo gris y "¡Derrotada!" (la ve su dueño siempre y los rivales si ven el sitio).
      if (!seesAt(e.x, e.y) && e.playerId !== localPlayer) continue;
      burst(e.x, 0.3, e.y, [0.7, 0.7, 0.75], 12, 1.4, 1.6, 0.14);
      out.push({ type: 'floater', x: e.x, y: e.y, text: '¡Derrotada!', color: '#d8d8e8' });
      out.push({ type: 'sound', sound: 'death', volume: 0.6 });
      continue;
    }
    if (e.type === 'creatureRescued') {
      burst(e.x, 0.6, e.y, [0.45, 1, 0.55], 12, 1.4, 2.4, 0.12);
      out.push({ type: 'floater', x: e.x, y: e.y, text: 'Rescatada', color: '#8ff0a0' });
      out.push({ type: 'sound', sound: 'pop', volume: 0.7 });
      continue;
    }
    if (e.type === 'creatureConverted') {
      if (e.playerId !== localPlayer && e.victimOwner !== localPlayer) continue;
      burst(e.x, 0.7, e.y, PURPLE, 16, 1.6, 2.8, 0.14);
      out.push({ type: 'floater', x: e.x, y: e.y, text: '¡Convertida!', color: '#d9a6ff' });
      out.push({ type: 'sound', sound: 'pop', volume: 0.9 });
      continue;
    }
    if (e.type === 'creatureTortured') {
      if (e.playerId !== localPlayer && e.victimOwner !== localPlayer) continue;
      burst(e.x, 0.7, e.y, GOLD, Math.min(14, 5 + Math.floor(e.gold / 100)), 1.6, 3, 0.13);
      if (e.playerId === localPlayer)
        out.push({ type: 'floater', x: e.x, y: e.y, text: `+${e.gold} oro`, color: '#ffd86a' });
      out.push({ type: 'sound', sound: 'death', volume: 0.8 });
      continue;
    }
    if (e.type === 'corpseBuried') {
      if (e.playerId !== localPlayer) continue;
      burst(e.x, 0.3, e.y, DUST, 8, 1.2, 1.4, 0.12);
      out.push({ type: 'sound', sound: 'build', volume: 0.5 });
      continue;
    }
    if (e.type === 'skeletonRose') {
      if (e.playerId !== localPlayer) continue;
      burst(e.x, 0.6, e.y, PURPLE, 14, 1.6, 2.6, 0.13);
      out.push({ type: 'floater', x: e.x, y: e.y, text: 'Esqueleto', color: '#e8e4d0' });
      out.push({ type: 'sound', sound: 'pop', volume: 0.9 });
      continue;
    }
    if (e.type === 'boulderRolled') {
      if (!seesAt(e.x, e.y)) continue;
      out.push({ type: 'boulder', x: e.x, y: e.y, dx: e.dx, dy: e.dy, tiles: e.tiles });
      // Polvo al final, donde choca con el muro.
      burst(e.x + e.dx * e.tiles, 0.3, e.y + e.dy * e.tiles, DUST, 16, 2, 2, 0.14);
      out.push({ type: 'sound', sound: 'death', volume: 0.7 });
      continue;
    }
    if (e.type === 'trapTriggered') {
      if (!seesAt(e.x, e.y)) continue;
      // El color y el tamaño salen del efecto de la trampa (los datos), no de su nombre.
      const trapDef = data.traps.find((t) => t.id === e.trap);
      const fx = trapDef && trapDef.family !== 'door' ? trapDef.effect.type : undefined;
      const big = fx === 'areaDamage' || fx === 'crushingWalls' || fx === 'chainLightning';
      const color: RGB =
        e.trap === 'fireTrap' || fx === 'cone'
          ? [1, 0.55, 0.2]
          : fx === 'poisonCloud'
            ? POISON
            : fx === 'glue'
              ? [0.9, 0.85, 0.55]
              : fx === 'freezeArea'
                ? [0.6, 0.85, 1]
                : fx === 'chainLightning'
                  ? [1, 0.95, 0.4]
                  : [0.85, 0.85, 0.9];
      burst(e.x, 0.5, e.y, color, big ? 26 : 12, big ? 2.6 : 1.8, 3.2, big ? 0.18 : 0.12);
      out.push({ type: 'sound', sound: 'trap', volume: 1 });
      continue;
    }
    if (e.type === 'tileFlooded' || e.type === 'poolRevealed') {
      // Salpicadura (agua) o chispas (lava) donde sale el líquido.
      const x = (e.tile % state.width) + 0.5;
      const z = Math.floor(e.tile / state.width) + 0.5;
      if (!seesAt(x, z)) continue;
      const color: [number, number, number] = e.liquid === 'lava' ? [1, 0.45, 0.1] : [0.4, 0.65, 1];
      burst(x, 0.4, z, color, e.type === 'tileFlooded' ? 26 : 14, 2.2, 2.8, 0.16);
      out.push({ type: 'sound', sound: 'trap', volume: 0.8 });
      continue;
    }
    if (e.type === 'wallBreached') {
      // Solo lo recibe el dueño del muro (el servidor filtra): polvo y un golpe sordo donde estaba.
      const x = (e.tile % state.width) + 0.5;
      const z = Math.floor(e.tile / state.width) + 0.5;
      burst(x, 0.5, z, DUST, 18, 2, 2.4, 0.16);
      out.push({ type: 'sound', sound: 'death', volume: 0.7 });
      continue;
    }
    if (e.type === 'trapDestroyed') {
      // La ve su dueño siempre y el rival solo si tiene el tile a la vista (el servidor ya lo filtra).
      if (!seesAt(e.x, e.y)) continue;
      burst(e.x, 0.4, e.y, [0.75, 0.7, 0.65], 22, 2.2, 3, 0.16);
      out.push({ type: 'sound', sound: 'death', volume: 0.8 });
      continue;
    }
    if (e.type === 'trapBuilt') {
      if (e.playerId !== localPlayer) continue;
      const x = (e.tile % state.width) + 0.5;
      const z = Math.floor(e.tile / state.width) + 0.5;
      burst(x, 0.3, z, DUST, 6, 1.2, 1.5, 0.12);
      out.push({ type: 'sound', sound: 'build', volume: 0.6 });
      continue;
    }
    if (e.type === 'gameOver') {
      out.push({ type: 'sound', sound: 'gameover', volume: 1 });
      continue;
    }
    if ('playerId' in e && e.playerId !== localPlayer) continue;
    switch (e.type) {
      case 'goldDeposited': {
        const imp = impById.get(e.impId);
        if (imp)
          burst(
            imp.x,
            0.8,
            imp.y,
            GOLD,
            Math.min(14, 4 + Math.floor(e.amount / 40)),
            1.8,
            3.2,
            0.13,
          );
        out.push({ type: 'sound', sound: 'deposit', volume: 1 });
        break;
      }
      case 'roomBuilt': {
        const room = state.rooms.find((r) => r.id === e.roomId);
        if (room) {
          for (const t of room.tiles)
            burst(
              (t % state.width) + 0.5,
              0.2,
              Math.floor(t / state.width) + 0.5,
              DUST,
              2,
              1.2,
              1.5,
              0.14,
            );
        }
        out.push({ type: 'sound', sound: 'build', volume: 1 });
        break;
      }
      case 'roomSold':
        out.push({ type: 'sound', sound: 'sell', volume: 1 });
        break;
      case 'impSpawned': {
        const imp = impById.get(e.impId);
        if (imp) burst(imp.x, 0.5, imp.y, PURPLE, 12, 1.6, 2.4, 0.13);
        out.push({ type: 'sound', sound: 'pop', volume: 1 });
        break;
      }
      case 'creatureArrived': {
        // Llega por el Portal: estallido morado donde aparece.
        const c = state.creatures.find((k) => k.id === e.creatureId);
        if (c) {
          burst(c.x, 0.6, c.y, PURPLE, 14, 1.8, 2.8, 0.14);
          out.push({ type: 'creatureAnim', creatureId: c.id, anim: 'spawn' });
        }
        out.push({ type: 'sound', sound: 'pop', volume: 1 });
        break;
      }
      case 'slapped': {
        const c = state.creatures.find((k) => k.id === e.creatureId);
        if (c) {
          burst(c.x, 0.8, c.y, [1, 1, 1], 8, 1.6, 2, 0.1);
          out.push({ type: 'creatureAnim', creatureId: c.id, anim: 'slap' });
          out.push({
            type: 'floater',
            x: c.x,
            y: c.y,
            text: `+${Math.round(data.global.slap.workSpeedBonus * 100)}% velocidad`,
            color: '#ffe27a',
          });
        }
        out.push({ type: 'sound', sound: 'slap', volume: 1 });
        break;
      }
      case 'pigletEaten': {
        // Una criatura se come un cerdito: destello verde y la vida que recupera.
        const c = state.creatures.find((k) => k.id === e.creatureId);
        if (c) {
          // El destello y los sonidos los pone la escena de comer (eatAnim) al tragar.
          out.push({
            type: 'floater',
            x: c.x,
            y: c.y,
            text: `+${e.healed} vida`,
            color: '#8ff0a0',
          });
        }
        break;
      }
      case 'gambled': {
        // Una criatura sale del Casino: lo que gastó va a la Tesorería (flotante dorado sobre ella).
        const c = state.creatures.find((k) => k.id === e.creatureId);
        const share = data.rooms.find((r) => r.id === 'casino')?.casinoHouseShare ?? 1;
        const won = Math.round(e.amount * share);
        if (c && won > 0) {
          burst(c.x, 0.8, c.y, GOLD, Math.min(12, 4 + Math.floor(won / 20)), 1.6, 3, 0.12);
          out.push({ type: 'floater', x: c.x, y: c.y, text: `+${won} oro`, color: '#ffd86a' });
          out.push({ type: 'sound', sound: 'deposit', volume: 0.7 });
        }
        break;
      }
      case 'impSlapped': {
        const imp = impById.get(e.impId);
        if (imp) {
          out.push({ type: 'impSpin', impId: imp.id });
          burst(imp.x, 0.5, imp.y, [1, 1, 1], 8, 1.6, 2, 0.1);
          out.push({
            type: 'floater',
            x: imp.x,
            y: imp.y,
            text: `+${Math.round(data.global.slap.workSpeedBonus * 100)}% velocidad`,
            color: '#ffe27a',
          });
        }
        out.push({ type: 'sound', sound: 'slap', volume: 1 });
        break;
      }
      case 'levelUp': {
        const c = state.creatures.find((k) => k.id === e.creatureId);
        if (c) {
          burst(c.x, 0.9, c.y, GOLD, 16, 1.4, 3.4, 0.12);
          out.push({ type: 'creatureAnim', creatureId: c.id, anim: 'levelUp' });
          out.push({
            type: 'floater',
            x: c.x,
            y: c.y,
            text: `¡Nivel ${e.level}!`,
            color: '#ffd23a',
          });
        }
        out.push({ type: 'sound', sound: 'levelup', volume: 1 });
        break;
      }
      case 'creatureLeft':
        out.push({ type: 'sound', sound: 'error', volume: 0.8 });
        break;
      case 'commandRejected':
        out.push({ type: 'sound', sound: 'error', volume: 0.8 });
        break;
      default:
        break;
    }
  }

  // Criatura que estaba en la mano y ya no: cae con un pequeño impacto y polvo.
  for (const c of state.creatures) {
    if (c.held || !prev.held.has(c.id)) continue;
    burst(c.x, 0.15, c.y, DUST, 8, 1.3, 1.2, 0.12);
    out.push({ type: 'creatureAnim', creatureId: c.id, anim: 'drop' });
  }

  // Temblores en marcha a la vista: el suelo sigue soltando polvo por todo el círculo.
  if (state.tick % QUAKE_DUST_EVERY_TICKS === 0)
    for (const q of state.quakes ?? []) {
      if (!seesAt(q.x, q.y)) continue;
      const a = (state.tick * 2.39996) % (Math.PI * 2);
      const r = q.radius * Math.sqrt(((state.tick * 0.618) % 1) * 0.9 + 0.1);
      burst(q.x + Math.cos(a) * r, 0.15, q.y + Math.sin(a) * r, DUST, 6, 1.4, 1.4, 0.15);
    }

  // Día de pago: campanilla (no tiene jugador, es de toda la partida).
  if (events.some((e) => e.type === 'payday'))
    out.push({ type: 'sound', sound: 'payday', volume: 0.9 });

  // Monedas que saltan mientras un Imp mina (su carga sube).
  if (state.tick % COIN_EVERY_TICKS === 0) {
    for (const imp of state.imps) {
      if (imp.owner !== localPlayer) continue;
      const before = prev.carry.get(imp.id) ?? 0;
      if (imp.mode === 'working' && imp.carry > before) {
        burst(imp.x, 0.9, imp.y, GOLD, 2, 1.2, 2.6, 0.1);
        out.push({ type: 'sound', sound: 'coin', volume: 0.35 });
      }
    }
  }
  return out;
}

/** Alcance máximo (tiles) para buscar quién dio un golpe: cubre a los que atacan de lejos (arqueros, conjuros). */
const ATTACKER_SEARCH_TILES = 6;

/**
 * Dónde está, seguramente, quien dio el golpe en (`x`, `y`): la unidad (criatura o Imp) más cercana del dueño del golpe.
 * La simulación no lo guarda en el evento; null si no hay ninguna cerca (una trampa, por ejemplo).
 */
export function likelyAttacker(
  state: MatchState,
  owner: number,
  x: number,
  y: number,
): { x: number; y: number } | null {
  let best: { x: number; y: number; d: number } | null = null;
  for (const u of [...state.creatures, ...state.imps]) {
    if (u.owner !== owner) continue;
    const d = Math.hypot(u.x - x, u.y - y);
    if (d > 1e-3 && d <= ATTACKER_SEARCH_TILES && (!best || d < best.d))
      best = { x: u.x, y: u.y, d };
  }
  return best ? { x: best.x, y: best.y } : null;
}
