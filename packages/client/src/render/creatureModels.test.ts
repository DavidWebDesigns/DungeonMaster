import { describe, expect, it } from 'vitest';
import { toGameSpace, type RawCreatureModel } from './creatureModels';
import { BONES } from './models';

/** Un triángulo de pie (pies en y=0, 0,5 de alto) con el brazo derecho del archivo en -x. */
function raw(armRX: number): RawCreatureModel {
  return {
    positions: [0, 0, 0, 1, 0, 0, 0, 0.5, 0],
    normals: [1, 0, 0, 1, 0, 0, 1, 0, 0],
    uvs: [0, 0, 1, 0, 0, 1],
    indices: [0, 1, 2],
    boneIndices: [0, 0, 0, 0, 1, 0, 0, 0, 2, 0, 0, 0],
    boneWeights: [1, 0, 0, 0, 1, 0, 0, 0, 1, 0, 0, 0],
    boneNames: ['root', 'armR', 'cola'],
    owner: new Uint8Array([0, 1, 0]),
    pivots: { armR: [armRX, 0.3, 0], head: [0, 0.32, 0] },
  };
}

describe('toGameSpace', () => {
  it('escala a la altura pedida con los pies en -footY', () => {
    const g = toGameSpace(raw(0.1), 2, 0.8);
    const ys = [g.positions[1], g.positions[4], g.positions[7]];
    expect(Math.min(...(ys as number[]))).toBeCloseTo(-0.8);
    expect(Math.max(...(ys as number[])) - Math.min(...(ys as number[]))).toBeCloseTo(2);
    expect(g.rig.neckY).toBeCloseTo(0.32 * 4 - 0.8);
  });

  it('pasa los huesos del archivo a los del juego (uno desconocido va al cuerpo)', () => {
    const g = toGameSpace(raw(0.1), 1, 0.5);
    expect(g.boneIndices[4]).toBe(BONES.indexOf('armR'));
    expect(g.boneIndices[8]).toBe(BONES.indexOf('root'));
    expect(Array.from(g.owner)).toEqual([0, 1, 0]);
  });

  it('deja los triángulos en sentido horario respecto a sus normales, como las mallas del juego', () => {
    // glTF los da en antihorario: sin reflejo se invierten; con reflejo, el reflejo ya los invierte.
    const kept = toGameSpace(raw(0.1), 1, 0.5);
    expect(kept.rig.pivots.armR[0]).toBeGreaterThan(0);
    expect(Array.from(kept.indices)).toEqual([0, 2, 1]);
    const g = toGameSpace(raw(-0.1), 1, 0.5);
    expect(g.rig.pivots.armR[0]).toBeGreaterThan(0);
    expect(g.positions[3]).toBeLessThan(0);
    expect(g.normals[0]).toBe(-1);
    expect(Array.from(g.indices)).toEqual([0, 1, 2]);
    // Normal de cara (por el orden de los vértices) contra la normal de los vértices: opuestas = horario.
    for (const m of [kept, g]) {
      const p = (i: number) =>
        [0, 1, 2].map((k) => m.positions[(m.indices[i] as number) * 3 + k] as number);
      const [a, b, c] = [p(0), p(1), p(2)] as [number[], number[], number[]];
      const u = b.map((v, k) => v - (a[k] as number));
      const w = c.map((v, k) => v - (a[k] as number));
      const face = [
        (u[1] as number) * (w[2] as number) - (u[2] as number) * (w[1] as number),
        (u[2] as number) * (w[0] as number) - (u[0] as number) * (w[2] as number),
        (u[0] as number) * (w[1] as number) - (u[1] as number) * (w[0] as number),
      ];
      // El triángulo de prueba está en z=0: su cara apunta en ±z; se le da una normal +z para comparar.
      expect(face[2]).toBeLessThan(0);
    }
  });

  it('un hueso sin punto de giro en el archivo gira en el centro', () => {
    const g = toGameSpace(raw(0.1), 1, 0.5);
    expect(g.rig.pivots.legL).toEqual([0, 0, 0]);
  });
});
