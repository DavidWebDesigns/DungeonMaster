import { describe, expect, it } from 'vitest';
import { Matrix, Vector3 } from '@babylonjs/core/Maths/math.vector';
import { loadGameData } from '../data/loadGameData';
import { lookOf } from './creatureStyle';
import {
  BONES,
  boneOf,
  creatureParts,
  hasCreatureModel,
  headWeight,
  rigOf,
  hasTrapModel,
  impParts,
  segment,
  shadeByHeight,
  trapModelOf,
  type ModelPart,
} from './models';
import { CHARACTER_GROWTH, IMP_HEIGHT, IMP_RADIUS } from './scale';

const data = loadGameData();
const creatureTypes = data.creatures.filter((c) => c.id !== 'imp').map((c) => c.id);

const glows = (parts: ModelPart[]) => parts.some((p) => (p.glow ?? 0) > 0);
const valid = (p: ModelPart) =>
  p.size.slice(0, p.shape === 'torus' ? 2 : 3).every((n) => Number.isFinite(n) && n > 0) &&
  p.at.every(Number.isFinite) &&
  (p.rot ?? [0, 0, 0]).every(Number.isFinite) &&
  (typeof p.color === 'string' || p.color.every((c) => c >= 0 && c <= 1));

describe('piezas de un punto a otro y sombra por altura', () => {
  it('segment pone la pieza entre los dos puntos, con su eje y hacia el segundo (como la gira Babylon)', () => {
    const cases: Array<[[number, number, number], [number, number, number]]> = [
      [
        [0, 0, 0],
        [0, 1, 0],
      ],
      [
        [0, 0, 0],
        [0, -1, 0],
      ],
      [
        [0.1, 0.2, 0.3],
        [0.4, 0.1, -0.2],
      ],
      [
        [0, 0, 0],
        [1, 0, 0],
      ],
      [
        [0, 0, 0],
        [0, 0, -1],
      ],
    ];
    for (const [a, b] of cases) {
      const p = segment('cylinder', a, b, 0.1, 'body');
      const len = Math.hypot(b[0] - a[0], b[1] - a[1], b[2] - a[2]);
      expect(p.size[1]).toBeCloseTo(len);
      expect(p.at).toEqual([(a[0] + b[0]) / 2, (a[1] + b[1]) / 2, (a[2] + b[2]) / 2]);
      const [rx, ry, rz] = p.rot!;
      const up = Vector3.TransformNormal(Vector3.Up(), Matrix.RotationYawPitchRoll(ry, rx, rz));
      expect(up.x).toBeCloseTo((b[0] - a[0]) / len);
      expect(up.y).toBeCloseTo((b[1] - a[1]) / len);
      expect(up.z).toBeCloseTo((b[2] - a[2]) / len);
    }
  });

  it('shadeByHeight oscurece lo de abajo, aclara un poco lo de arriba y nunca pasa de 1', () => {
    const positions = [0, 0, 0, 0, 0.5, 0, 0, 1, 0];
    const colors = Float32Array.from([0.5, 0.5, 0.5, 1, 0.5, 0.5, 0.5, 1, 0.98, 0.98, 0.98, 1]);
    shadeByHeight(positions, colors);
    expect(colors[0]).toBeLessThan(0.4);
    expect(colors[4]).toBeGreaterThan(colors[0]!);
    expect(colors[8]).toBe(1);
    expect(colors[3]).toBe(1);
  });
});

describe('modelos de las criaturas', () => {
  it('cada criatura de los datos tiene su modelo de piezas, con ojos y rasgos propios', () => {
    for (const type of creatureTypes) {
      expect(hasCreatureModel(type), type).toBe(true);
      const parts = creatureParts(type);
      // Cara, brazos con codo y mano, ropa o armadura y arma: bastante más que una cápsula con ojos.
      expect(parts.length, type).toBeGreaterThanOrEqual(25);
      expect(parts.every(valid), type).toBe(true);
    }
  });

  it('no hay dos criaturas con las mismas piezas (cada una tiene su silueta)', () => {
    const shapes = creatureTypes.map((t) =>
      JSON.stringify(creatureParts(t).map((p) => [p.shape, p.rot ?? null])),
    );
    expect(new Set(shapes).size).toBe(creatureTypes.length);
  });

  it('las piezas no se salen de su sitio (medio tile por cada doble de tamaño) ni flotan lejos de la criatura', () => {
    const reach = 0.55 * (CHARACTER_GROWTH / 2);
    for (const type of creatureTypes) {
      const l = lookOf(type);
      for (const p of creatureParts(type)) {
        expect(Math.abs(p.at[0]), type).toBeLessThanOrEqual(reach);
        expect(Math.abs(p.at[2]), type).toBeLessThanOrEqual(reach);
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
    expect(parts.length).toBeGreaterThanOrEqual(25);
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

describe('esqueleto: cabeza, brazos y pies que se animan por separado', () => {
  const bonesOf = (type: string) => {
    const l = lookOf(type);
    const rig = rigOf(l);
    return creatureParts(type).map((p) => ({ p, bone: boneOf(p, rig, l) }));
  };

  it('los puntos de giro: cuello por encima de la cadera, hombros a los lados y caderas abajo', () => {
    for (const type of creatureTypes) {
      const l = lookOf(type);
      const { pivots, neckY } = rigOf(l);
      expect(pivots.head[1]).toBe(neckY);
      expect(neckY).toBeGreaterThan(pivots.legL[1]);
      expect(neckY).toBeLessThan(l.height / 2);
      expect(pivots.armL[0]).toBeLessThan(0);
      expect(pivots.armR[0]).toBeGreaterThan(0);
      expect(pivots.legL[1]).toBeLessThan(0);
      expect(pivots.legR[0]).toBe(-pivots.legL[0]);
    }
  });

  it('la piel de la cápsula pasa suave del cuerpo a la cabeza en el cuello', () => {
    const rig = rigOf(lookOf('goblin'));
    expect(headWeight(rig.neckY - rig.neckBlend * 2, rig)).toBe(0);
    expect(headWeight(rig.neckY + rig.neckBlend * 2, rig)).toBe(1);
    expect(headWeight(rig.neckY, rig)).toBeCloseTo(0.5);
    expect(headWeight(rig.neckY + rig.neckBlend * 0.5, rig)).toBeGreaterThan(0.5);
  });

  it('cada criatura tiene cabeza, dos brazos y el cuerpo; los ojos van en la cabeza', () => {
    for (const type of creatureTypes) {
      const bones = new Set(bonesOf(type).map((b) => b.bone));
      for (const b of ['root', 'head', 'armL', 'armR'] as const)
        expect(bones, `${type} ${b}`).toContain(b);
      for (const { p, bone } of bonesOf(type))
        if (
          (p.glow ?? 0) > 0 &&
          p.shape === 'sphere' &&
          Math.abs(p.at[0]) < lookOf(type).radius * 0.6 &&
          p.at[1] > lookOf(type).height * 0.2
        )
          expect(bone, `${type}: ojo`).toBe('head');
    }
  });

  it('las que tienen pies o botas los mueven con su pierna, cada uno en su lado', () => {
    let withFeet = 0;
    for (const type of creatureTypes) {
      const legs = bonesOf(type).filter((b) => b.bone === 'legL' || b.bone === 'legR');
      if (legs.length > 0) withFeet++;
      for (const { p, bone } of legs)
        expect(Math.sign(p.at[0]), type).toBe(bone === 'legL' ? -1 : 1);
    }
    expect(withFeet).toBeGreaterThanOrEqual(creatureTypes.length - 4);
  });

  it('las armas y escudos van con el brazo que los sujeta', () => {
    // Garrote del Troll, bastón del Brujo, hacha del Verdugo: piezas a la derecha y fuera del cuerpo.
    for (const type of ['troll', 'warlock', 'executioner', 'darkKnight', 'goblin']) {
      const l = lookOf(type);
      const r = rigOf(l);
      const right = bonesOf(type).filter(
        (b) => b.p.at[0] > l.radius * 1.1 && b.p.at[1] > r.pivots.legR[1] + l.radius,
      );
      expect(right.length, type).toBeGreaterThan(0);
      // El hacha del Verdugo va en su hueso `prop`, que cuelga del brazo derecho (y además gira en la mano).
      for (const { bone } of right) expect(['armR', 'head', 'prop'], type).toContain(bone);
    }
    // Escudos y arco a la izquierda.
    for (const type of ['skeleton', 'darkKnight', 'banditArcher']) {
      const shield = bonesOf(type).filter(
        (b) => b.p.color === 'owner' && b.p.at[0] < -lookOf(type).radius,
      );
      if (type !== 'banditArcher') expect(shield.length, type).toBeGreaterThan(0);
      for (const { bone } of shield) expect(bone, type).toBe('armL');
    }
  });

  it('el Imp lleva el pico en la mano derecha y los pies en sus piernas', () => {
    const l = {
      color: [0, 0, 0] as [number, number, number],
      radius: IMP_RADIUS,
      height: IMP_HEIGHT,
    };
    const rig = rigOf(l);
    const bones = impParts().map((p) => ({ p, bone: boneOf(p, rig, l) }));
    // El pico: hierro a la derecha, por encima de la mano.
    const pick = bones.filter(
      (b) => b.p.at[0] > IMP_RADIUS && b.p.at[1] > 0 && b.p.color !== 'owner',
    );
    expect(pick.length).toBeGreaterThan(0);
    for (const { bone } of pick) expect(['armR', 'head']).toContain(bone);
    expect(bones.some((b) => b.bone === 'armR')).toBe(true);
    expect(bones.some((b) => b.bone === 'legL')).toBe(true);
    expect(bones.some((b) => b.bone === 'legR')).toBe(true);
    expect(BONES).toHaveLength(6);
  });
});
