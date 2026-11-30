import { describe, expect, it } from 'vitest';
import { BOULDER_LINGER, BOULDER_SPEED, boulderPose, type BoulderRoll } from './boulderRoll';

const roll: BoulderRoll = { x: 4.5, y: 6.5, dx: 0, dy: 1, tiles: 4.5, born: 10 };

describe('piedra rodante', () => {
  it('sale de la trampa y rueda en su dirección a velocidad fija', () => {
    expect(boulderPose(roll, 10)).toMatchObject({ x: 4.5, z: 6.5, scale: 1, done: false });
    const p = boulderPose(roll, 10 + 2 / BOULDER_SPEED);
    expect(p.x).toBe(4.5);
    expect(p.z).toBeCloseTo(8.5, 6);
    expect(p.spin).toBeGreaterThan(0);
  });

  it('se para contra el muro, se encoge y termina', () => {
    const end = 10 + roll.tiles / BOULDER_SPEED;
    expect(boulderPose(roll, end + 0.1).z).toBeCloseTo(11, 6);
    expect(boulderPose(roll, end + BOULDER_LINGER / 2).scale).toBeCloseTo(0.5, 6);
    expect(boulderPose(roll, end + BOULDER_LINGER + 0.01).done).toBe(true);
  });

  it('gira más cuanto más recorre', () => {
    expect(boulderPose(roll, 10.3).spin).toBeGreaterThan(boulderPose(roll, 10.1).spin);
  });
});
