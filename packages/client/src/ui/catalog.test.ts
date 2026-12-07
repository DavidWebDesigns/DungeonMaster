import { describe, expect, it } from 'vitest';
import { loadGameData } from '../data/loadGameData';
import { spellHint, trapBenefits } from './catalog';
import { roomBenefits } from './roomCard';

const data = loadGameData();

/** Ningún texto con huecos sin rellenar. */
const clean = (s: string) => !/undefined|NaN|null|\$\{/.test(s);

describe('fichas de la interfaz, sacadas de los datos', () => {
  it('toda trampa, puerta y muro tiene su ficha, sin huecos', () => {
    for (const t of data.traps) {
      const lines = trapBenefits(data, t.id);
      expect(lines.length, t.id).toBeGreaterThan(1);
      for (const l of lines) expect(clean(l), `${t.id}: ${l}`).toBe(true);
    }
  });

  it('las trampas dicen su daño, recarga y usos; los muros, que no los cruza nadie', () => {
    const spike = trapBenefits(data, 'spikeTrap').join(' ');
    expect(spike).toContain('350');
    expect(spike).toContain('6 s');
    expect(trapBenefits(data, 'boulderTrap').join(' ')).toContain('Un solo uso');
    expect(trapBenefits(data, 'stoneWall').join(' ')).toContain('No la cruza nadie');
    expect(trapBenefits(data, 'basicDoor').join(' ')).toContain('Tus criaturas e Imps la cruzan');
    expect(trapBenefits(data, 'spikedWall').join(' ')).toContain('15 %');
    expect(trapBenefits(data, 'obsidianWall').join(' ')).toContain('Imps enemigos');
  });

  it('todo hechizo tiene su ficha con sus números y su recarga', () => {
    for (const s of data.spells) {
      const h = spellHint(data, s.id);
      expect(h.length, s.id).toBeGreaterThan(20);
      expect(clean(h), `${s.id}: ${h}`).toBe(true);
      expect(h).toContain(`Recarga: ${s.cooldownSeconds}`);
    }
    expect(spellHint(data, 'heal')).toContain('40 %');
    expect(spellHint(data, 'quake')).toContain('5 tiles');
    expect(spellHint(data, 'haste')).toContain('50 %');
  });

  it('el Criadero cría cerditos (no pollos) y dice cuándo comen y quién no come', () => {
    const t = roomBenefits(data, 'hatchery').join(' ');
    expect(t).toContain('cerdito');
    expect(t).not.toMatch(/pollo/i);
    expect(t).toContain('4 min');
    expect(t).toContain('3 s');
    expect(t).toContain('cerditos alados');
    expect(t).toContain('Esqueleto');
  });

  it('ninguna sala tiene huecos en su ficha ni habla de pollos', () => {
    for (const r of data.rooms.filter((x) => x.buildable))
      for (const l of roomBenefits(data, r.id)) {
        expect(clean(l), `${r.id}: ${l}`).toBe(true);
        expect(l, r.id).not.toMatch(/pollo/i);
      }
  });
});
