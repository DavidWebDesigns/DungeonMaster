/**
 * Fichas de trampas, puertas, muros y hechizos para sus tarjetas en la barra de abajo: qué hacen, con los números de
 * /data (traps.json, spells.json, global.json). Aquí solo se redacta; si cambia un dato, cambia el texto.
 */
import { isDoorDef, type DataSet } from '@dm/shared';

const fmt = (n: number) => n.toLocaleString('es', { maximumFractionDigits: 1 });
const pct = (f: number) => `${fmt(Math.round(f * 1000) / 10)} %`;

/** Qué hace la trampa, la puerta o el muro, en frases cortas. */
export function trapBenefits(data: DataSet, trapId: string): string[] {
  const t = data.traps.find((x) => x.id === trapId);
  if (!t) return [];
  const out: string[] = [];
  if (isDoorDef(t)) {
    if (t.sealed) out.push('No la cruza nadie, ni tus criaturas ni tus Imps: cierra el paso.');
    else out.push('Tus criaturas e Imps la cruzan; los enemigos tienen que romperla.');
    out.push(`${fmt(t.hp)} de vida. Tus Imps la reparan si la dañan.`);
    if (t.thornsFraction)
      out.push(`Quien la golpea recibe el ${pct(t.thornsFraction)} del daño que hace.`);
    if (t.impDamagePerSecond)
      out.push(
        `Los Imps enemigos pueden picarla (${fmt(t.impDamagePerSecond)} de vida por segundo cada uno).`,
      );
    out.push(`Los Imps la levantan en ${fmt(t.buildSeconds)} s sobre suelo tuyo.`);
    return out;
  }
  const e = t.effect;
  switch (e.type) {
    case 'areaDamage':
      out.push(
        `Quien la pisa recibe ${fmt(e.damage)} de daño (y quien esté a ${fmt(e.radius)} tiles).`,
      );
      break;
    case 'crushingWalls':
      out.push(`Las paredes se cierran sobre quien la pisa: ${fmt(e.damage)} de daño.`);
      break;
    case 'rollingBoulder':
      out.push(
        `Al ver un enemigo en línea recta (hasta ${fmt(t.triggerRadius)} tiles) suelta una piedra que rueda y mata en el acto a quien arrolla.`,
      );
      break;
    case 'freezeArea':
      out.push(
        `Congela ${fmt(e.freezeSeconds)} s a quien la pisa y le hace ${fmt(e.damage)} de daño.`,
      );
      break;
    case 'chainLightning':
      out.push(
        `Un rayo de ${fmt(e.damage)} que alcanza hasta ${e.jumps} enemigos (quien la pisa y los más cercanos), un ${pct(e.falloff)} menos en cada salto.`,
      );
      break;
    case 'bolt':
      out.push(
        `Dispara flechas de ${fmt(e.damage)} a los enemigos a ${fmt(t.triggerRadius)} tiles.`,
      );
      break;
    case 'cone':
      out.push(
        `Escupe un chorro de fuego hacia el enemigo: ${fmt(e.damage)} de daño a todos en un cono de ${fmt(e.range)} tiles.`,
      );
      break;
    case 'glue':
      out.push(
        `Lanza pegamento: los enemigos a ${fmt(e.radius)} tiles van un ${pct(e.slow)} más lentos durante ${fmt(e.seconds)} s.`,
      );
      break;
    case 'poisonCloud':
      out.push(
        `Suelta una nube de veneno de ${fmt(e.radius)} tiles: quita un ${pct(data.global.poison.maxHpFraction)} de la vida cada ${fmt(data.global.poison.intervalSeconds)} s hasta que se cura durmiendo o con un Ángel caído.`,
      );
      break;
  }
  const life = t.uses
    ? t.uses === 1
      ? 'Un solo uso.'
      : `${t.uses} usos.`
    : `Pierde ${fmt(t.wearPerTrigger ?? 0)} de vida en cada disparo.`;
  out.push(`Recarga en ${fmt(t.cooldownSeconds)} s. ${life} ${fmt(t.hp)} de vida.`);
  out.push(
    'Invisible para el rival hasta que se dispara por primera vez. Los Imps la construyen y la reparan.',
  );
  return out;
}

/** Qué hace el hechizo, en una frase con sus números, más su recarga. */
export function spellHint(data: DataSet, spellId: string): string {
  const s = data.spells.find((x) => x.id === spellId);
  if (!s) return '';
  const e = s.effect;
  let what = '';
  switch (e.type) {
    case 'spawnImp':
      what = `Crea un Imp en suelo propio. Cuesta ${fmt(s.mana)} más ${fmt(s.manaPerImp ?? 0)} por cada Imp que ya tienes (hasta ${data.global.imps.max}).`;
      break;
    case 'possess':
      what =
        'Toma el control de una criatura tuya en primera persona: W S avanzar, A D girar, Q E de lado, 1 o clic golpear, 2 en adelante sus habilidades, X salir.';
      break;
    case 'rallyPoint':
      what = `Tus criaturas disponibles acuden al punto marcado durante ${fmt(e.durationSeconds)} s. Se cancela con Y (o su tecla otra vez).`;
      break;
    case 'retreat':
      what = `Tus criaturas a ${fmt(e.radius)} tiles del punto dejan de combatir y vuelven al Corazón (hasta ${fmt(e.durationSeconds)} s). Cancela la Llamada a las armas.`;
      break;
    case 'haste':
      what = `Una criatura tuya se mueve un ${pct(e.moveSpeedBonus)} y ataca un ${pct(e.attackSpeedBonus)} más rápido durante ${fmt(e.durationSeconds)} s.`;
      break;
    case 'heal':
      what = `Cura el ${pct(e.maxHpFraction)} de la vida máxima de una criatura tuya en ${fmt(e.overSeconds)} s.`;
      break;
    case 'quake':
      what = `La tierra tiembla ${fmt(e.durationSeconds)} s: las trampas, puertas y muros enemigos a ${fmt(e.radius)} tiles pierden hasta el ${pct(e.maxHpFraction)} de su vida. No toca salas ni el Corazón.`;
      break;
    case 'areaDamage':
      what = `Hace ${fmt(e.damage)} de daño a los enemigos a ${fmt(e.radius)} tiles.${e.damagesHeart || e.damagesRooms ? '' : ' No toca salas ni el Corazón.'}`;
      break;
  }
  return `${what} Recarga: ${fmt(s.cooldownSeconds)} s.`;
}
