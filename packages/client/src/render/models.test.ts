import { describe, expect, it } from 'vitest';
import { loadGameData } from '../data/loadGameData';
import { lookOf } from './creatureStyle';
import {
  creatureParts,
  hasCreatureModel,
  hasTrapModel,
  impParts,
  trapModelOf,
  type ModelPart,
} from './models';
import { IMP_HEIGHT } from './scale';

const data = loadGameData();
const creatureTypes = data.creatures.filter((c) => c.id !== 'imp').map((c) => c.id);

const glows = (parts: ModelPart[]) => parts.some((p) => (p.glow ?? 0) > 0);
const valid = (p: ModelPart) =>
  p.size.slice(0, p.shape === 'torus' ? 2 : 3).every((n) => Number.isFinite(n) && n > 0) &&
  p.at.every(Number.isFinite) &&
  (p.rot ?? [0, 0, 0]).every(Number.isFinite) &&
  (typeof p.color === 'string' || p.color.every((c) => c >= 0 && c <= 1));

describe('modelos de las criaturas', () => {
  it('cada criatura de los datos tiene su modelo de piezas, con ojos y rasgos propios', () => {
    for (const type of creatureTypes) {
      expect(hasCreatureModel(type), type).toBe(true);
      const parts = creatureParts(type);
      expect(parts.length, type).toBeGreaterThanOrEqual(5);
      expect(parts.every(valid), type).toBe(true);
    }
  });

  it('no hay dos criaturas con las mismas piezas (cada una tiene su silueta)', () => {
    const shapes = creatureTypes.map((t) =>
      JSON.stringify(creatureParts(t).map((p) => [p.shape, p.rot ?? null])),
    );
    expect(new Set(shapes).size).toBe(creatureTypes.length);
  });

  it('las piezas no se salen de un tile ni flotan lejos de la criatura', () => {
    for (const type of creatureTypes) {
      const l = lookOf(type);
      for (const p of creatureParts(type)) {
        expect(Math.abs(p.at[0]), type).toBeLessThanOrEqual(0.55);
        expect(Math.abs(p.at[2]), type).toBeLessThanOrEqual(0.55);
        expect(p.at[1], type).toBeGreaterThanOrEqual(-l.height / 2 - 0.05);
        expect(p.at[1], type).toBeLessThanOrEqual(l.height / 2 + l.radius * 1.5);
      }
    }
  });

  it('casi todas tienen ojos que brillan (el Esqueleto, cuencas vacías)', () => {
    for (const type of creatureTypes.filter((t) => t !== 'skeleton'))
      expect(glows(creatureParts(type)), type).toBe(true);
  });

  it('un tipo sin modelo propio usa el de reserva (ojos, manos y pies)', () => {
    expect(hasCreatureModel('dragon')).toBe(false);
    expect(creatureParts('dragon').length).toBe(6);
  });

  it('el Imp lleva cuernos, ojos que brillan, cola y pico, sin salirse de su tamaño', () => {
    const parts = impParts();
    expect(parts.length).toBeGreaterThanOrEqual(8);
    expect(parts.every(valid)).toBe(true);
    expect(glows(parts)).toBe(true);
    expect(parts.some((p) => p.color === 'owner')).toBe(true);
    for (const p of parts) expect(Math.abs(p.at[1])).toBeLessThanOrEqual(IMP_HEIGHT);
  });
});

describe('modelos de las trampas, puertas y muros', () => {
  it('cada trampa de los datos tiene su modelo y queda dentro de su tile, sobre el suelo', () => {
    for (const t of data.traps) {
      expect(hasTrapModel(t.id), t.id).toBe(true);
      const m = trapModelOf(t.id);
      expect(m.parts.every(valid), t.id).toBe(true);
      for (const p of m.parts) {
        expect(Math.abs(p.at[0]), t.id).toBeLessThanOrEqual(0.62);
        expect(Math.abs(p.at[2]), t.id).toBeLessThanOrEqual(0.62);
        expect(p.at[1], t.id).toBeGreaterThanOrEqual(0);
        expect(p.at[1], t.id).toBeLessThanOrEqual(m.height);
      }
    }
  });

  it('solo las puertas se giran para cruzar el pasillo; los muros llenan el tile', () => {
    for (const t of data.traps) {
      const m = trapModelOf(t.id);
      const sealed = t.family === 'door' && t.sealed === true;
      expect(m.crossesCorridor, t.id).toBe(t.family === 'door' && !sealed);
      if (sealed) expect(m.height, t.id).toBeGreaterThanOrEqual(0.9);
    }
  });

  it('el muro de pinchos saca pinchos por los cuatro lados', () => {
    const cones = trapModelOf('spikedWall').parts.filter((p) => p.shape === 'cone');
    expect(cones.some((p) => p.at[0] > 0.48)).toBe(true);
    expect(cones.some((p) => p.at[0] < -0.48)).toBe(true);
    expect(cones.some((p) => p.at[2] > 0.48)).toBe(true);
    expect(cones.some((p) => p.at[2] < -0.48)).toBe(true);
  });

  it('las trampas elementales brillan; el muro de piedra no', () => {
    for (const id of ['frostTrap', 'fireTrap', 'lightningTrap'])
      expect(glows(trapModelOf(id).parts), id).toBe(true);
    expect(glows(trapModelOf('stoneWall').parts)).toBe(false);
  });
});
