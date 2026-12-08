import { describe, expect, it } from 'vitest';
import {
  mergePrimitives,
  ownerKindOf,
  ownerVertexColors,
  PALETTE_CELLS,
  smoothSurface,
  toGameSpace,
  type RawCreatureModel,
} from './creatureModels';
import { PLAYER_COLORS, skinTint } from './palette';
import { BONES } from './models';
import { EXTRA_BONES } from '../feel/extraPose';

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

  it('los huesos de más con punto de giro (alas, aureola) van tras los seis, en el orden de EXTRA_BONES', () => {
    const r = raw(-0.1);
    const angel: RawCreatureModel = {
      ...r,
      boneNames: ['root', 'wingL', 'halo'],
      pivots: { ...r.pivots, wingL: [0.05, 0.4, 0.1], halo: [0, 0.5, 0] },
    };
    const g = toGameSpace(angel, 1, 0.5);
    expect(g.boneIndices[4]).toBe(BONES.length + EXTRA_BONES.indexOf('wingL'));
    expect(g.boneIndices[8]).toBe(BONES.length + EXTRA_BONES.indexOf('halo'));
    // Reflejado como el resto (el ala izquierda del archivo en +x pasa a -x) y colgando de su hueso.
    expect(g.rig.extra?.pivots.wingL?.[0]).toBeCloseTo(-0.1);
    expect(g.rig.extra?.parent).toEqual({ wingL: 'root', halo: 'head' });
    expect(g.rig.extra?.pivots.wingR).toBeUndefined();
  });

  it('sin punto de giro, un hueso de más cuenta como el cuerpo y el modelo no tiene huesos de más', () => {
    const g = toGameSpace({ ...raw(0.1), boneNames: ['root', 'wingL', 'cola'] }, 1, 0.5);
    expect(g.boneIndices[4]).toBe(0);
    expect(g.rig.extra).toBeUndefined();
  });

  it('un hueso sin punto de giro en el archivo gira en el centro', () => {
    const g = toGameSpace(raw(0.1), 1, 0.5);
    expect(g.rig.pivots.legL).toEqual([0, 0, 0]);
  });
});

describe('color del jugador en el modelo', () => {
  it('blanco en lo normal, el color del jugador en lo del dueño y la piel teñida en la piel', () => {
    const red = PLAYER_COLORS[0]!;
    const c = ownerVertexColors(new Uint8Array([0, 1, 2]), red);
    expect(Array.from(c.slice(0, 4))).toEqual([1, 1, 1, 1]);
    expect(Array.from(c.slice(4, 7))).toEqual(red.map((v) => Math.fround(v)));
    expect(Array.from(c.slice(8, 11))).toEqual(skinTint(red).map((v) => Math.fround(v)));
  });

  it('la piel de cada jugador es de su color y se distingue de la de los demás', () => {
    const tints = PLAYER_COLORS.map(skinTint);
    for (const [k, t] of tints.entries()) {
      const p = PLAYER_COLORS[k]!;
      // El canal más fuerte sigue siendo el del color del jugador, y no queda oscuro.
      expect(t.indexOf(Math.max(...t))).toBe(p.indexOf(Math.max(...p)));
      expect(Math.max(...t)).toBeGreaterThan(0.65);
    }
    for (let a = 0; a < tints.length; a++)
      for (let b = a + 1; b < tints.length; b++) {
        const d = Math.hypot(...tints[a]!.map((v, i) => v - tints[b]![i]!));
        expect(d).toBeGreaterThan(0.25);
      }
  });
});

describe('piezas del .glb', () => {
  const piece = (material: string, n: number) => ({
    positions: new Float32Array(n * 3).fill(1),
    normals: null,
    uvs: null,
    indices: [0, 1, 2],
    boneIndices: new Float32Array(n * 4),
    boneWeights: new Float32Array(n * 4).fill(0.25),
    material,
  });

  it('junta todas las piezas (una por material) con los índices corridos y la marca de cada una', () => {
    const m = mergePrimitives([piece('Imp', 3), piece('Imp_Skin', 4), piece('Goblin_Owner', 3)]);
    expect(m.positions.length).toBe(10 * 3);
    expect(Array.from(m.indices)).toEqual([0, 1, 2, 3, 4, 5, 7, 8, 9]);
    expect(Array.from(m.owner)).toEqual([0, 0, 0, 2, 2, 2, 2, 1, 1, 1]);
    expect(m.uvs.length).toBe(10 * 2);
  });

  it('reconoce los materiales del dueño y de la piel', () => {
    expect(ownerKindOf('Troll_Owner')).toBe(1);
    expect(ownerKindOf('Imp_Skin')).toBe(2);
    expect(ownerKindOf('Imp')).toBe(0);
  });
});

describe('formas suaves', () => {
  // Dos copias de la misma esquina (una por cara) con normales a 40° y tonos distintos de la misma fila, y una tercera
  // copia en una arista viva (a 90°).
  const at = [0, 0, 0, 0, 0, 0, 0, 0, 0, 1, 1, 1];
  const a = 0.35;
  const normals = [0, 1, 0, Math.sin(a * 2), Math.cos(a * 2), 0, -1, 0, 0, 0, 1, 0];
  const uv = (col: number, row: number) => [
    (col + 0.5) / PALETTE_CELLS,
    (row + 0.5) / PALETTE_CELLS,
  ];
  const uvs = [...uv(3, 2), ...uv(11, 2), ...uv(7, 2), ...uv(5, 4)];

  it('promedia las normales de las caras que casi siguen la superficie y conserva las aristas vivas', () => {
    const s = smoothSurface(at, normals, uvs);
    const n0 = [s.normals[0]!, s.normals[1]!, s.normals[2]!];
    const n1 = [s.normals[3]!, s.normals[4]!, s.normals[5]!];
    for (const k of [0, 1, 2]) expect(n0[k]).toBeCloseTo(n1[k]!, 5);
    expect(Math.hypot(...n0)).toBeCloseTo(1, 5);
    // La de la arista viva sigue mirando a -x.
    expect(s.normals[6]).toBeCloseTo(-1, 5);
  });

  it('pasa el tono de cada cara al color del vértice, en degradado, y lee la textura en el tono medio', () => {
    const s = smoothSurface(at, normals, uvs);
    expect(s.shade[0]).toBeCloseTo(s.shade[1]!, 5);
    expect(s.shade[0]).toBeCloseTo((0.72 + 0.04 * 3 + 0.72 + 0.04 * 11) / 2, 5);
    // Un vértice solo conserva su tono.
    expect(s.shade[3]).toBeCloseTo(0.72 + 0.04 * 5, 5);
    for (let i = 0; i < 4; i++) expect(s.uvs[i * 2]).toBeCloseTo(7.5 / PALETTE_CELLS, 5);
    expect(s.uvs[1]).toBe(uvs[1]);
  });

  it('el tono multiplica el color del vértice, sin pasar del tope', () => {
    const c = ownerVertexColors(new Uint8Array([0, 2]), PLAYER_COLORS[1]!, [0.8, 5]);
    expect(c[0]).toBeCloseTo(0.8, 5);
    expect(c[4]).toBeCloseTo(skinTint(PLAYER_COLORS[1]!)[0] * 1.2, 5);
  });
});
