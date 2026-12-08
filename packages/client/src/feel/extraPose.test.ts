import { describe, expect, it } from 'vitest';
import { Matrix, Quaternion, Vector3 } from '@babylonjs/core/Maths/math.vector';
import { extraPose } from './extraPose';
import { creatureParts, rigOf } from '../render/models';
import { lookOf } from '../render/creatureStyle';

/** Dónde queda un punto del modelo pegado al hueso con giro `rot` en `pivot` (como lo dobla la GPU). */
function moved(
  point: readonly number[],
  pivot: readonly number[],
  rot: readonly number[],
): Vector3 {
  const q = Quaternion.RotationYawPitchRoll(rot[1]!, rot[0]!, rot[2]!);
  const m = Matrix.Translation(-pivot[0]!, -pivot[1]!, -pivot[2]!).multiply(
    Matrix.Compose(Vector3.One(), q, new Vector3(pivot[0], pivot[1], pivot[2])),
  );
  return Vector3.TransformCoordinates(new Vector3(point[0], point[1], point[2]), m);
}

const angelLook = lookOf('fallenAngel');
const angelRig = rigOf(angelLook, 'fallenAngel');

describe('huesos de más', () => {
  it('solo el Ángel caído y el Verdugo los tienen; el resto, los seis de siempre', () => {
    expect(Object.keys(angelRig.extra!.pivots).sort()).toEqual(['halo', 'wingL', 'wingR']);
    expect(rigOf(lookOf('executioner'), 'executioner').extra!.parent.prop).toBe('armR');
    expect(rigOf(lookOf('goblin'), 'goblin').extra).toBeUndefined();
    expect(rigOf(lookOf('fallenAngel')).extra).toBeUndefined();
    expect(extraPose('goblin', 1, 0, 'idle', false)).toBeNull();
  });

  it('las alas y la aureola del Ángel van en sus huesos; el hacha del Verdugo, en el suyo', () => {
    const angel = creatureParts('fallenAngel');
    expect(angel.filter((p) => p.bone === 'wingL').length).toBeGreaterThanOrEqual(4);
    expect(angel.filter((p) => p.bone === 'wingR').length).toBeGreaterThanOrEqual(4);
    expect(angel.filter((p) => p.bone === 'halo').length).toBe(3);
    const exe = creatureParts('executioner');
    expect(exe.filter((p) => p.bone === 'prop').length).toBeGreaterThanOrEqual(5);
    expect(
      exe.some((p) => p.bone === 'armR' && p.color !== exe[0]!.color && p.shape === 'box'),
    ).toBe(false);
  });

  it('al batir hacia arriba, las puntas de las dos alas suben (espejo una de otra)', () => {
    const t = 0.3; // 5·t + fase ≈ π/2: el batido al andar, arriba del todo
    const up = extraPose('fallenAngel', t, 0, 'walk', true)!;
    const h = angelLook.height;
    const r = angelLook.radius;
    for (const [s, name] of [
      [1, 'wingR'],
      [-1, 'wingL'],
    ] as const) {
      const pivot = angelRig.extra!.pivots[name]!;
      const tip = [s * r * 1.5, h * 0.45, -r * 1.2];
      const p = moved(tip, pivot, up.bones[name]!.rot);
      expect(p.y, name).toBeGreaterThan(tip[1]!);
      // Sigue a su lado.
      expect(Math.sign(p.x)).toBe(s);
    }
  });

  it('el Ángel flota salvo dormido, derrotado o en la mano; el Verdugo, nunca', () => {
    expect(extraPose('fallenAngel', 2, 1, 'idle', false)!.hover).toBeGreaterThan(0.02);
    expect(extraPose('fallenAngel', 2, 1, 'walk', true)!.hover).toBeGreaterThan(0.02);
    for (const act of ['sleep', 'downed', 'held'] as const)
      expect(extraPose('fallenAngel', 2, 1, act, false)!.hover).toBe(0);
    expect(extraPose('executioner', 2, 1, 'walk', true)!.hover).toBe(0);
  });

  it('quieto, el Ángel abre las alas a ratos y la aureola gira', () => {
    const raises = Array.from({ length: 160 }, (_, i) => {
      const p = extraPose('fallenAngel', i * 0.1, 0.4, 'idle', false)!;
      return p.bones.wingR!.rot[2];
    });
    expect(Math.max(...raises)).toBeGreaterThan(0.4); // estirón
    expect(Math.min(...raises.map(Math.abs))).toBeLessThan(0.1); // y en reposo, casi plegadas
    const a = extraPose('fallenAngel', 1, 0, 'idle', false)!.bones.halo!.rot[1];
    const b = extraPose('fallenAngel', 2, 0, 'idle', false)!.bones.halo!.rot[1];
    expect(b).toBeGreaterThan(a);
  });

  it('el Verdugo echa el hacha atrás al andar, la hace girar a ratos quieto y la deja caer al dormir', () => {
    expect(extraPose('executioner', 1, 0, 'walk', true)!.bones.prop!.rot[0]).toBeLessThan(-0.3);
    const spins = Array.from(
      { length: 200 },
      (_, i) => extraPose('executioner', i * 0.05, 0, 'idle', false)!.bones.prop!.rot[1],
    );
    expect(Math.max(...spins)).toBeGreaterThan(Math.PI);
    expect(extraPose('executioner', 1, 0, 'sleep', false)!.bones.prop!.rot[0]).toBeGreaterThan(0.8);
  });
});
