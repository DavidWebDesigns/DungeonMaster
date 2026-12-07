import { describe, expect, it } from 'vitest';
import { Quaternion, Vector3 } from '@babylonjs/core/Maths/math.vector';
import { modePose } from '../feel/handAnim';
import { HAND_SIDE, buildHandGeometry, indexTipAt } from './handModel';
import { HAND_SCREEN_TILT, handOrientation } from './handView';
import { cameraBasis } from './cameraMath';

describe('modelo de la mano de esqueleto', () => {
  const g = buildHandGeometry();

  it('es solo la mano: muñeca, 4 dedos de 4 huesos y pulgar de 4, sin antebrazo ni brazalete', () => {
    expect(g.bones).toHaveLength(1 + 4 * 4 + 4);
    expect(g.bones.map((b) => b.name).join(' ')).not.toMatch(/arm|cuff|forearm/i);
    // Nada queda por detrás de la muñeca (ahí iba el antebrazo).
    const wristZ = -0.55;
    for (let v = 2; v < g.bone.positions.length; v += 3)
      expect(g.bone.positions[v]!).toBeGreaterThan(wristZ - 0.06);
  });

  it('cada vértice va pegado a un hueso que existe, y la gema al dedo corazón', () => {
    expect(g.bone.bones.length * 3).toBe(g.bone.positions.length);
    for (const b of g.bone.bones) expect(b).toBeLessThan(g.bones.length);
    expect(new Set(g.gem.bones)).toEqual(new Set([g.fingers[1][0]]));
  });

  it('pocos triángulos (la mano es un cursor)', () => {
    expect((g.bone.indices.length + g.gem.indices.length) / 3).toBeLessThan(4500);
  });

  it('el pulgar queda del lado del índice, no del meñique', () => {
    const xOf = (bone: number) => g.bones[bone]!.pos[0];
    const indexBase = g.bones[g.fingers[0][0]]!.parent;
    const pinkyBase = g.bones[g.fingers[3][0]]!.parent;
    const thumbRoot = g.bones[g.thumb[0]]!.parent;
    const dIndex = Math.abs(xOf(thumbRoot) - xOf(indexBase));
    const dPinky = Math.abs(xOf(thumbRoot) - xOf(pinkyBase));
    expect(dIndex).toBeLessThan(dPinky);
    // Mano derecha (HAND_SIDE = −1): vista desde el dorso, el índice queda a la izquierda (x < 0 tras reflejar).
    expect(Math.sign(xOf(indexBase))).toBe(-Math.sign(HAND_SIDE));
  });

  it('al señalar, la punta del índice va por delante de la mano', () => {
    const tip = indexTipAt(g, modePose('point', 0));
    expect(tip.z).toBeGreaterThan(0.2);
  });
});

describe('la mano en pantalla', () => {
  it('señala de derecha a izquierda: la punta queda a la izquierda de la muñeca, vista desde la cámara', () => {
    // Con cualquier giro de cámara, la dirección de los dedos va hacia la izquierda de la pantalla.
    for (const rot of [0, 1, 2, 3]) {
      const { forward, right } = cameraBasis(rot);
      const q = handOrientation(forward[0], forward[2], 0, new Quaternion());
      const tip = new Vector3(0, 0, 1).rotateByQuaternionToRef(q, new Vector3());
      expect(tip.x * right[0] + tip.y * right[1] + tip.z * right[2]).toBeLessThan(-0.2);
    }
    expect(HAND_SCREEN_TILT).toBeLessThan(0);
  });
});
