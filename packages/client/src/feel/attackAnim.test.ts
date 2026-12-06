import { describe, expect, it } from 'vitest';
import { firstPersonPose } from '../render/cameraMath';
import {
  AttackClock,
  attackPose,
  attackSeconds,
  attackStyleOf,
  firstPersonKick,
  impactSeconds,
  readyPose,
  type AttackStyle,
} from './attackAnim';
import { impactShake, initialScreenFx } from './screenFx';

const STYLES: AttackStyle[] = ['slash', 'smash', 'stab', 'claw', 'whip', 'cast', 'shoot', 'lunge'];

describe('estilos de golpe', () => {
  it('cada criatura golpea a su manera y las desconocidas con un tajo', () => {
    expect(attackStyleOf('troll')).toBe('smash');
    expect(attackStyleOf('witch')).toBe('cast');
    expect(attackStyleOf('torturer')).toBe('whip');
    expect(attackStyleOf('salamander')).toBe('lunge');
    expect(attackStyleOf('noExiste')).toBe('slash');
  });

  it.each(STYLES)('%s: empieza y acaba en la guardia, con el impacto dentro del golpe', (s) => {
    const ready = attackPose(s, 0);
    expect(attackPose(s, attackSeconds(s))).toEqual(ready);
    expect(attackPose(s, attackSeconds(s) + 1)).toEqual(ready);
    expect(impactSeconds(s)).toBeGreaterThan(0);
    expect(impactSeconds(s)).toBeLessThan(attackSeconds(s));
    // En el impacto el cuerpo va más echado hacia delante que en la guardia.
    expect(attackPose(s, impactSeconds(s)).lean).not.toBeCloseTo(ready.lean, 2);
  });

  it.each(STYLES)('%s: articulaciones dentro de lo posible en todo el golpe', (s) => {
    for (let t = 0; t <= attackSeconds(s); t += 0.01) {
      const p = attackPose(s, t);
      for (const turn of Object.values(p.limbs))
        for (const a of turn) {
          expect(Number.isFinite(a)).toBe(true);
          expect(Math.abs(a)).toBeLessThanOrEqual(3.2);
        }
      expect(p.sy).toBeGreaterThan(0.75);
      expect(p.sy).toBeLessThan(1.15);
    }
  });

  it('tajo, mazazo y latigazo: el brazo se alza antes y baja de golpe en el impacto', () => {
    for (const s of ['slash', 'smash', 'whip'] as const) {
      const windUp = attackPose(s, impactSeconds(s) * 0.7).limbs.armR[0];
      const hit = attackPose(s, impactSeconds(s)).limbs.armR[0];
      expect(windUp).toBeLessThan(-2);
      expect(hit).toBeGreaterThan(windUp + 1);
    }
  });

  it('el zarpazo con la otra mano es el espejo', () => {
    const t = impactSeconds('claw');
    const r = attackPose('claw', t);
    const l = attackPose('claw', t, true);
    expect(l.limbs.armL).toEqual([r.limbs.armR[0], -r.limbs.armR[1], -r.limbs.armR[2]]);
    expect(l.yaw).toBeCloseTo(-r.yaw);
  });

  it('la guardia se mueve poco alrededor de su postura', () => {
    const a = readyPose('slash', 0, 0);
    const b = readyPose('slash', 1.3, 0);
    expect(Math.abs(a.limbs.armR[0] - b.limbs.armR[0])).toBeLessThan(0.15);
  });
});

describe('reloj de golpes', () => {
  it('empieza un golpe cuando sube attackReadyTick, no la primera vez que lo ve', () => {
    const c = new AttackClock();
    expect(c.note(1, 10, 0)).toBe(false);
    expect(c.age(1, 0)).toBeNull();
    expect(c.note(1, 10, 0.1)).toBe(false);
    expect(c.note(1, 18, 0.2)).toBe(true);
    expect(c.age(1, 0.5)?.age).toBeCloseTo(0.3);
  });

  it('el golpe adelantado al pulsar no se repite cuando llega el de la simulación', () => {
    const c = new AttackClock();
    c.note(1, 10, 0);
    c.start(1, 1);
    expect(c.note(1, 18, 1.1)).toBe(false);
    expect(c.age(1, 1.2)?.age).toBeCloseTo(0.2);
    // Más tarde, el siguiente golpe sí empieza y va con la otra mano.
    const first = c.age(1, 1.2)?.left;
    expect(c.note(1, 26, 2)).toBe(true);
    expect(c.age(1, 2)?.left).toBe(!first);
  });

  it('olvida a las criaturas que ya no están', () => {
    const c = new AttackClock();
    c.note(1, 10, 0);
    c.note(1, 20, 1);
    c.forget(1);
    expect(c.age(1, 1)).toBeNull();
  });
});

describe('primera persona', () => {
  it('en reposo la cámara no se mueve y en la embestida avanza y cabecea', () => {
    expect(firstPersonKick('lunge', -1)).toEqual({ forward: 0, pitch: 0, yaw: 0, roll: 0 });
    expect(firstPersonKick('lunge', attackSeconds('lunge'))).toEqual({
      forward: 0,
      pitch: 0,
      yaw: 0,
      roll: 0,
    });
    const k = firstPersonKick('lunge', impactSeconds('lunge'));
    expect(k.forward).toBeGreaterThan(0.05);
    expect(k.pitch).toBeGreaterThan(0.05);
  });

  it('el tajo tuerce la cámara hacia el lado del golpe', () => {
    const k = firstPersonKick('slash', impactSeconds('slash'));
    expect(Math.abs(k.yaw)).toBeGreaterThan(0.05);
    expect(Math.sign(k.roll)).toBe(-Math.sign(k.yaw));
  });

  it('el empujón adelanta la cámara y baja la mirada', () => {
    const a = firstPersonPose(10, 20, 0.5, 0);
    const b = firstPersonPose(10, 20, 0.5, 0, { forward: 0.1, pitch: 0.1, yaw: 0 });
    expect(b.position[2]).toBeGreaterThan(a.position[2]);
    expect(b.target[1]).toBeLessThan(a.target[1]);
  });

  it('cada impacto propio hace temblar la pantalla sin encender la alarma', () => {
    const s = impactShake(initialScreenFx(), 0.4);
    expect(s.shake).toBeCloseTo(0.4);
    expect(s.alert).toBe(0);
    expect(impactShake(s, 0.2).shake).toBeCloseTo(0.4);
  });
});
