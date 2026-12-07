/**
 * Tarjeta de cada sala en el menú Construir › Salas: qué hace, qué criaturas atrae y qué da su nivel. Todo sale de los
 * datos (rooms.json, creatures.json, economy.json y global.json); aquí solo se redacta.
 */
import type { DataSet } from '@dm/shared';

const fmt = (n: number) => n.toLocaleString('es', { maximumFractionDigits: 1 });
const pct = (f: number) => `${fmt(Math.round(f * 1000) / 10)} %`;

/** La tarjeta de una sala por secciones. */
export interface RoomCardSections {
  /** Qué hace, en frases cortas. */
  does: string[];
  /** Lo que gana con nivel alto. */
  levelUp: string[];
  /** Criaturas que atrae (nombres, como etiquetas). */
  attracts: string[];
  /** Cómo sube de nivel (null si no tiene niveles). */
  note: string | null;
}

/** Beneficios de la sala, en frases cortas (todas las secciones seguidas). */
export function roomBenefits(data: DataSet, roomId: string): string[] {
  const c = roomCardSections(data, roomId);
  return [
    ...c.does,
    ...c.levelUp,
    ...(c.attracts.length > 0 ? [`Atrae: ${c.attracts.join(', ')}.`] : []),
    ...(c.note ? [c.note] : []),
  ];
}

/** La tarjeta de la sala: qué hace, qué gana con nivel, a quién atrae y cómo sube de nivel. */
export function roomCardSections(data: DataSet, roomId: string): RoomCardSections {
  const r = data.rooms.find((x) => x.id === roomId);
  if (!r) return { does: [], levelUp: [], attracts: [], note: null };
  const out: string[] = [];
  const levelUp: string[] = [];
  const { economy, global } = data;
  switch (r.id) {
    case 'lair': {
      const s = economy.sleep;
      out.push(
        'Una cama por tile: tus criaturas duermen aquí y el número de camas es tu población máxima (el Portal no trae más).',
      );
      out.push(
        `Dormir cura un ${pct(s.lairHealFraction)} de la vida cada ${fmt(s.lairHealIntervalSeconds)} s y quita el veneno.`,
      );
      if (r.extraBedsAtMaxLevel)
        out.push(
          `Con nivel ${r.maxTiles ?? 10}: ${r.extraBedsAtMaxLevel} camas más y el Portal atrae un ${pct(r.portalSpeedAtMaxLevel ?? 0)} más a menudo.`,
        );
      break;
    }
    case 'hatchery': {
      const h = economy.hunger;
      const want = Math.round(h.eatThreshold / h.risePerSecond / 60);
      const starving = Math.round(h.max / h.risePerSecond / 60);
      if (r.chickenIntervalSeconds)
        out.push(
          `Comida: una cada ${fmt(r.chickenIntervalSeconds)} s por cada ${r.tilesPerProducer ?? 1} tiles (hasta ${r.maxChickensPerTile ?? 1} por tile).`,
        );
      out.push(
        `Tus criaturas vienen a comer a los ${want} min y tardan ${fmt(economy.eatSeconds)} s; sin comer, a los ${starving} min están hambrientas y pierden ánimo.`,
      );
      if (r.pigletIntervalSeconds)
        out.push(
          `Cerditos alados: uno cada ${fmt(r.pigletIntervalSeconds)} s por tile (hasta ${fmt(r.pigletCapPerMaxCreature ?? 0)} por criatura que te cabe). Quien baje del ${pct(r.pigletEatBelowHpFraction ?? 0)} de vida se come uno y recupera el ${pct(r.pigletHealFraction ?? 0)}.`,
        );
      const fasting = data.creatures.filter((c) => !c.needs.eats).map((c) => c.name);
      if (fasting.length > 0) out.push(`No comen: ${fasting.join(', ')}.`);
      break;
    }
    case 'treasury':
      out.push(`Guarda ${fmt(r.goldCapacityPerTile ?? 0)} de oro por tile.`);
      break;
    case 'temple': {
      const unlocks = data.spells.filter((s) => s.requiresRoomLevel?.room === 'temple');
      for (const s of unlocks)
        out.push(
          `Con nivel ${s.requiresRoomLevel?.minLevel ?? 0}: desbloquea el hechizo ${s.name}.`,
        );
      const b = r.manaRegenBonus;
      if (b)
        out.push(
          `El maná se regenera un ${pct(b.perTile)} más rápido por tile (hasta un ${pct(b.max)} con nivel 10).`,
        );
      if (r.prayManaPerSecond)
        out.push(
          `Suelta aquí a una criatura y rezará: +${fmt(r.prayManaPerSecond)} de maná por segundo cada una.`,
        );
      break;
    }
    case 'trainingRoom':
    case 'combatPit':
      out.push(
        r.trainingMinLevel
          ? `Solo para criaturas de nivel ${r.trainingMinLevel} o más: ganan ${fmt(r.trainingXpPerSecond ?? 0)} de experiencia por segundo, hasta el nivel ${r.trainingMaxLevel ?? 0}.`
          : `Tus criaturas ganan ${fmt(r.trainingXpPerSecond ?? 0)} de experiencia por segundo, hasta el nivel ${r.trainingMaxLevel ?? 0} (después, en el Foso de combate).`,
      );
      if (r.trainingXpBonus)
        out.push(
          `Cada tile da un ${pct(r.trainingXpBonus.perTile)} más de experiencia (un ${pct(r.trainingXpBonus.max)} más con nivel 10).`,
        );
      out.push(
        `Cuesta ${fmt(r.trainingGoldPerSecond ?? 0)} de oro por segundo y criatura; cabe una por cada ${r.tilesPerTrainee ?? 1} tiles.`,
      );
      break;
    case 'tortureChamber':
      out.push(
        `Los Imps traen aquí a los enemigos derrotados: tras ${fmt(r.prisonSeconds ?? 0)} s, un ${pct(r.convertChance ?? 0)} se unen a ti.`,
      );
      out.push(
        `Los demás mueren: ganas ${fmt(r.deathGoldWages ?? 0)} veces su sueldo en oro y dejan un cadáver para el Cementerio.`,
      );
      break;
    case 'prison':
      out.push(
        `Los Imps encierran aquí a los enemigos derrotados (${fmt(r.prisonersPerTile ?? 1)} por tile), antes que en la Cámara de tortura.`,
      );
      out.push(
        `A los ${fmt(r.prisonSeconds ?? 0)} s mueren de hambre y se levantan como Esqueletos tuyos.`,
      );
      break;
    case 'workshop': {
      const up = global.trapUpgrade;
      out.push('Permite construir trampas, puertas reforzadas y muros especiales.');
      out.push(
        `Con nivel ${up.requires.minLevel}: mejorar trampas a nivel 2 (+${Math.round((up.hpMultiplier - 1) * 100)} % de vida) y cuatro trampas nuevas.`,
      );
      break;
    }
    case 'graveyard': {
      const b = r.manaMaxBonus;
      out.push(
        `Los cadáveres enterrados se levantan como Esqueleto a los ${fmt(r.skeletonRiseSeconds ?? 0)} s (si llegan antes de ${fmt(global.downed.corpseDecaySeconds)} s).`,
      );
      if (r.summonEveryRisen && r.summonCreature) {
        const who = data.creatures.find((c) => c.id === r.summonCreature)?.name ?? r.summonCreature;
        out.push(`Cada ${r.summonEveryRisen} Esqueletos, se invoca un ${who}.`);
      }
      if (b) out.push(`+${fmt(b.perTile)} de maná máximo por tile; con nivel 10, +${fmt(b.max)}.`);
      break;
    }
    case 'library': {
      const b = r.spellCooldownBonus;
      if (b)
        out.push(
          `Los hechizos se recargan un ${pct(b.perTile)} más rápido por tile (hasta un ${pct(b.max)}).`,
        );
      if (r.researchXpPerSecond)
        out.push(
          `Suelta aquí a un Warlock o una Bruja: investiga y gana ${fmt(r.researchXpPerSecond)} de experiencia por segundo sin gastar oro (hasta el nivel ${r.researchMaxLevel ?? 0}).`,
        );
      break;
    }
    case 'casino':
      out.push(
        (r.casinoHouseShare ?? 0) >= 1
          ? 'Tus criaturas juegan aquí parte de su sueldo y todo lo que pierden vuelve a tu Tesorería.'
          : `Tus criaturas juegan aquí parte de su sueldo y el ${pct(r.casinoHouseShare ?? 0)} de lo que pierden vuelve a tu Tesorería.`,
      );
      out.push(
        `Al salir entrenan ${fmt(r.casinoBonusSeconds ?? 0)} s con un ${pct(r.casinoTrainingBonus ?? 0)} más de experiencia.`,
      );
      break;
    default:
      break;
  }
  // Oro de nivel alto (Tesorería, Casino).
  if (r.goldPulse)
    out.push(
      `Con nivel ${r.goldPulse.minLevel}: ${fmt(r.goldPulse.amount)} de oro cada ${fmt(r.goldPulse.seconds)} s.`,
    );
  // Con nivel alto deja de atraer a unas criaturas y atrae a otras (el Casino: Bandidos y luego Arqueros).
  const replaced = data.creatures.filter((c) =>
    c.attraction?.requires.some((q) => q.room === r.id && q.belowLevel !== undefined),
  );
  for (const c of replaced) {
    const lv = c.attraction?.requires.find((q) => q.room === r.id)?.belowLevel;
    const next = data.creatures.find((k) =>
      k.attraction?.requires.some((q) => q.room === r.id && q.minLevel === lv),
    );
    if (next) out.push(`Con nivel ${lv}, en vez de ${c.name} llegan ${next.name}.`);
  }
  // Lo que se gana con nivel, en su sección.
  const does = out.filter((l) => !l.startsWith('Con nivel'));
  levelUp.push(...out.filter((l) => l.startsWith('Con nivel')));
  // Criaturas que atrae (las que la piden para llegar por el Portal).
  const attracts = data.creatures
    .filter((c) => c.attraction?.requires.some((q) => q.room === r.id))
    .map((c) => c.name);
  return {
    does,
    levelUp,
    attracts,
    note: r.maxTiles
      ? `Nivel = tiles conectados (hasta ${r.maxTiles}); a más nivel, más efecto.`
      : null,
  };
}

/**
 * Cuánto correr a un lado una tarjeta de `width` px centrada en `center` para que no se salga de una pantalla de
 * `viewport` px (con `margin` libre en cada borde). 0 si cabe.
 */
export function cardShift(center: number, width: number, viewport: number, margin = 8): number {
  const left = center - width / 2;
  const min = margin;
  const max = Math.max(min, viewport - margin - width);
  return Math.min(max, Math.max(min, left)) - left;
}
