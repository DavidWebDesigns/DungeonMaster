import { describe, expect, it } from 'vitest';
import { render } from 'preact-render-to-string';
import { newCreature, rulesOf } from '@dm/shared';
import { loadGameData } from '../data/loadGameData';
import { Sandbox } from '../sandbox/sandbox';
import { idlePose, portraitFraming } from '../render/portrait';
import { Hud } from './Hud';
import { buildHudModel } from './hudModel';
import { roomBenefits } from './roomCard';
import { unitPanelModel } from './unitPanel';

const data = loadGameData();
const fresh = () => new Sandbox(data, 1);

describe('ficha de la unidad seleccionada', () => {
  it('de una criatura: nivel, vida, experiencia hasta el siguiente nivel, ánimo, acción y estadísticas', () => {
    const sb = fresh();
    const c = newCreature(sb.state, rulesOf(data), 1, 'troll', 9 * 64 + 9);
    c.xp = 40;
    c.poisonedSince = 0;
    sb.state.creatures.push(c);
    const m = unitPanelModel(sb.state, data, 1, { kind: 'creature', id: c.id })!;
    expect(m).toMatchObject({ kind: 'creature', type: 'troll', name: 'Troll', level: 1, xp: 40 });
    expect(m.maxLevel).toBe(data.progression.maxLevel);
    expect(m.xpNext).toBe(data.progression.xpToNextLevel[0]);
    expect(m.hp).toBe(m.maxHp);
    expect(m.mood?.value).toBe(Math.round(c.mood));
    expect(m.stats.map(([k]) => k)).toContain('Daño');
    expect(m.tags.join(' ')).toContain('Envenenada');
  });

  it('de un Imp: su nivel de trabajo y la vida que da cada nivel, sin ánimo', () => {
    const sb = fresh();
    const imp = sb.state.imps.find((i) => i.owner === 1)!;
    imp.level = 3;
    imp.xp = 10;
    const m = unitPanelModel(sb.state, data, 1, { kind: 'imp', id: imp.id })!;
    expect(m).toMatchObject({ kind: 'imp', type: 'imp', level: 3, xp: 10, mood: null });
    expect(m.maxLevel).toBe(15);
    expect(m.xpNext).toBe(45);
    expect(m.maxHp).toBe(Math.round(rulesOf(data).imp.base.hp * 1.3));
  });

  it('una unidad ajena o que ya no existe no tiene ficha', () => {
    const sb = fresh();
    const theirs = newCreature(sb.state, rulesOf(data), 2, 'troll', 9 * 64 + 9);
    sb.state.creatures.push(theirs);
    expect(unitPanelModel(sb.state, data, 1, { kind: 'creature', id: theirs.id })).toBeNull();
    expect(unitPanelModel(sb.state, data, 1, { kind: 'creature', id: 9999 })).toBeNull();
    expect(unitPanelModel(sb.state, data, 1, null)).toBeNull();
  });

  it('el HUD pinta la ficha con su retrato y sus barras solo si hay unidad seleccionada', () => {
    const sb = fresh();
    const c = newCreature(sb.state, rulesOf(data), 1, 'goblin', 9 * 64 + 9);
    sb.state.creatures.push(c);
    const model = buildHudModel(sb.state, data, 1, { kind: 'dig' }, []);
    expect(render(<Hud model={model} onTool={() => {}} />)).not.toContain('unit-panel');
    const unit = unitPanelModel(sb.state, data, 1, { kind: 'creature', id: c.id });
    const out = render(<Hud model={model} onTool={() => {}} unit={unit} />);
    expect(out).toContain('unit-panel');
    expect(out).toContain('unit-portrait');
    for (const t of ['Vida', 'Exp.', 'Ánimo', 'Goblin', 'Nivel 1']) expect(out).toContain(t);
  });
});

describe('retrato', () => {
  it('encuadra la parte alta del modelo, más lejos cuanto más alto es', () => {
    const small = portraitFraming(-0.5, 0.5, 0.7);
    const big = portraitFraming(-1, 1, 0.7);
    expect(small.targetY).toBeGreaterThan(0);
    expect(small.targetY).toBeLessThan(0.5);
    expect(big.distance).toBeGreaterThan(small.distance);
  });

  it('en reposo respira y mira a los lados sin pasarse, y cada criatura va a su ritmo', () => {
    for (let t = 0; t < 20; t += 0.37) {
      const p = idlePose(t);
      expect(Math.abs(p.yaw)).toBeLessThanOrEqual(0.33);
      expect(Math.abs(p.breathe - 1)).toBeLessThanOrEqual(0.026);
    }
    expect(idlePose(1, 1).yaw).not.toBe(idlePose(1, 2).yaw);
  });
});

describe('tarjeta de las salas', () => {
  it('cada sala construible explica lo que hace, con cifras de los datos', () => {
    for (const r of data.rooms.filter((x) => x.buildable))
      expect(roomBenefits(data, r.id).length, r.id).toBeGreaterThan(1);
    expect(roomBenefits(data, 'library').join(' ')).toContain('2 %');
    expect(roomBenefits(data, 'library').join(' ')).toContain('15 %');
    expect(roomBenefits(data, 'graveyard').join(' ')).toContain('Vampiro');
    expect(roomBenefits(data, 'tortureChamber').join(' ')).toContain('60 s');
    expect(roomBenefits(data, 'treasury').join(' ')).toContain('1000 de oro');
    // Nombra a las criaturas que atrae.
    expect(roomBenefits(data, 'library').join(' ')).toContain('Atrae');
    expect(roomBenefits(data, 'inventada')).toEqual([]);
  });

  it('el botón de cada sala lleva su tarjeta en el HUD', () => {
    const sb = fresh();
    const model = buildHudModel(sb.state, data, 1, { kind: 'dig' }, []);
    const out = render(<Hud model={model} onTool={() => {}} menu="rooms" />);
    expect(out.match(/class="room-card"/g)?.length).toBe(model.rooms.length);
    expect(out).toContain('room-card-item');
  });
});
