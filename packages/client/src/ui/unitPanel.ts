/**
 * Lo que muestra el panel de la criatura (o del Imp) seleccionada: nombre, nivel, vida, experiencia, ánimo, lo que hace
 * y sus estadísticas. Función pura del estado; el componente solo lo pinta.
 */
import {
  creatureMaxHp,
  impLevelFactor,
  impMaxHp,
  moodBandOf,
  rulesOf,
  scaledStat,
  type DataSet,
  type MatchState,
} from '@dm/shared';
import { activityLabel, impActivityLabel, moodIconOf } from '../render/creatureStyle';

export type UnitKind = 'creature' | 'imp';
export interface UnitSelection {
  kind: UnitKind;
  id: number;
}

export interface UnitPanelModel {
  kind: UnitKind;
  id: number;
  /** Tipo (id de datos) para el retrato: el de la criatura, o `imp`. */
  type: string;
  owner: number;
  name: string;
  level: number;
  maxLevel: number;
  hp: number;
  maxHp: number;
  /** Experiencia dentro del nivel y la que pide el siguiente (`null` en el nivel máximo). */
  xp: number;
  xpNext: number | null;
  /** Ánimo (0 a 100) y su banda; los Imps no tienen. */
  mood: { value: number; band: string; glyph: string } | null;
  activity: string;
  /** Filas de estadísticas: etiqueta y valor ya escrito. */
  stats: Array<[string, string]>;
  /** Estados especiales: envenenada, prisionera, derrotada... */
  tags: string[];
}

const fmt = (n: number) => Math.round(n).toLocaleString('es');
const dec = (n: number) => n.toLocaleString('es', { maximumFractionDigits: 1 });

/** El panel de la unidad seleccionada, o null si ya no existe (murió, se fue) o no es del jugador. */
export function unitPanelModel(
  state: MatchState,
  data: DataSet,
  playerId: number,
  sel: UnitSelection | null,
): UnitPanelModel | null {
  if (!sel) return null;
  const rules = rulesOf(data);
  if (sel.kind === 'imp') {
    const imp = state.imps.find((i) => i.id === sel.id && i.owner === playerId);
    if (!imp) return null;
    const lv = data.global.imps.leveling;
    const atMax = imp.level >= lv.maxLevel;
    const def = rules.creatureDefs['imp'];
    return {
      kind: 'imp',
      id: imp.id,
      type: 'imp',
      owner: imp.owner,
      name: def?.name ?? 'Imp',
      level: imp.level,
      maxLevel: lv.maxLevel,
      hp: Math.max(0, Math.round(imp.hp)),
      maxHp: Math.round(impMaxHp(rules, imp)),
      xp: Math.floor(imp.xp),
      xpNext: atMax ? null : Math.round(lv.xpPerLevel * imp.level),
      mood: null,
      activity: impActivityLabel(imp, state.tick),
      stats: [
        [
          'Velocidad',
          `${dec(rules.imp.base.speed * impLevelFactor(rules, imp, 'speedPerLevel'))} tiles/s`,
        ],
        ['Ritmo de trabajo', `${Math.round(impLevelFactor(rules, imp, 'workPerLevel') * 100)} %`],
        ['Oro encima', fmt(imp.carry)],
        ['Vida por nivel', `+${Math.round(lv.hpPerLevel * 100)} %`],
      ],
      tags: [
        ...(imp.loafUntil > state.tick ? ['Holgazaneando'] : []),
        ...(state.tick < imp.slapUntil ? ['Abofeteado: trabaja más rápido'] : []),
      ],
    };
  }
  const c = state.creatures.find((k) => k.id === sel.id && k.owner === playerId);
  if (!c) return null;
  const def = rules.creatureDefs[c.type];
  const { maxLevel, xpToNextLevel } = data.progression;
  const band = moodBandOf(rules, c.mood);
  const base = def?.base;
  return {
    kind: 'creature',
    id: c.id,
    type: c.type,
    owner: c.owner,
    name: def?.name ?? c.type,
    level: c.level,
    maxLevel,
    hp: Math.max(0, Math.round(c.hp)),
    maxHp: creatureMaxHp(rules, c),
    xp: Math.floor(c.xp),
    xpNext: c.level >= maxLevel ? null : (xpToNextLevel[c.level - 1] ?? null),
    mood: { value: Math.round(c.mood), band: band.name, glyph: moodIconOf(c.band).glyph },
    activity: activityLabel(c),
    stats: base
      ? [
          ['Daño', fmt(scaledStat(rules, 'damage', base.damage, c.level))],
          ['Ataque cada', `${dec(base.attackInterval)} s`],
          ['Alcance', `${dec(base.range)} tiles`],
          ['Velocidad', `${dec(base.speed)} tiles/s`],
          ['Sueldo', `${fmt(scaledStat(rules, 'wage', base.wage, c.level))} de oro`],
          ['Hambre', `${Math.round(c.hunger)} %`],
          ['Sueño', `${Math.round(c.sleep)} %`],
        ]
      : [],
    tags: [
      ...(c.poisonedSince >= 0 ? ['Envenenada: ir a dormir la cura'] : []),
      ...(c.prisonerOf !== 0 ? ['Prisionera en la Cámara de tortura'] : []),
      ...(c.downedUntil > 0 && c.prisonerOf === 0 ? ['Derrotada'] : []),
      ...(state.tick < c.hasteUntil ? ['Acelerada'] : []),
    ],
  };
}
