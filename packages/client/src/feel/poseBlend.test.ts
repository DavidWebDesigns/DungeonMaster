import { describe, expect, it } from 'vitest';
import { activityPose, limbPose } from './anim';
import { BLEND_SECONDS, PoseBlend, fullPose } from './poseBlend';

const idle = (t: number) => fullPose(activityPose(t, 0, 'idle'), limbPose(t, 0, 'idle'));
const sleep = (t: number) => fullPose(activityPose(t, 0, 'sleep'), limbPose(t, 0, 'sleep'));

describe('mezcla de posturas', () => {
  it('la primera vez y dentro de una misma actividad, la postura tal cual', () => {
    const b = new PoseBlend();
    expect(b.blend(1, 'idle', idle(0), 0)).toEqual(idle(0));
    expect(b.blend(1, 'idle', idle(0.05), 0.05)).toEqual(idle(0.05));
  });

  it('al cambiar de actividad no salta: va de la anterior a la nueva y llega al acabar la mezcla', () => {
    const b = new PoseBlend();
    b.blend(1, 'idle', idle(1), 1);
    const start = b.blend(1, 'sleep', sleep(1), 1);
    expect(start).toEqual(idle(1));
    const mid = b.blend(1, 'sleep', sleep(1.1), 1.1);
    expect(mid.sy).toBeLessThan(idle(1).sy);
    expect(mid.sy).toBeGreaterThan(sleep(1.1).sy);
    expect(b.blend(1, 'sleep', sleep(2), 1 + BLEND_SECONDS + 0.01)).toEqual(sleep(2));
  });

  it('sin saltos grandes de un fotograma a otro durante la mezcla', () => {
    const b = new PoseBlend();
    b.blend(1, 'idle', idle(0), 0);
    let prev = b.blend(1, 'sleep', sleep(0), 0);
    for (let t = 1 / 60; t < BLEND_SECONDS + 0.05; t += 1 / 60) {
      const p = b.blend(1, 'sleep', sleep(t), t);
      expect(Math.abs(p.sy - prev.sy)).toBeLessThan(0.05);
      expect(Math.abs(p.roll - prev.roll)).toBeLessThan(0.05);
      expect(Math.abs(p.limbs.head[0] - prev.limbs.head[0])).toBeLessThan(0.15);
      prev = p;
    }
  });

  it('un cambio a media mezcla parte de lo que se estaba dibujando', () => {
    const b = new PoseBlend();
    b.blend(1, 'idle', idle(0), 0);
    b.blend(1, 'sleep', sleep(0), 0);
    const half = b.blend(1, 'sleep', sleep(0.1), 0.1);
    // Vuelve a estar quieta a media mezcla: arranca de la postura a medias, no de la de dormir.
    const back = b.blend(1, 'idle', idle(0.1), 0.1);
    expect(back).toEqual(half);
    expect(back.sy).not.toBeCloseTo(sleep(0.1).sy, 2);
  });

  it('cada unidad lleva su mezcla y olvidarla la reinicia', () => {
    const b = new PoseBlend();
    b.blend(1, 'idle', idle(0), 0);
    b.blend(2, 'sleep', sleep(0), 0);
    expect(b.blend(2, 'sleep', sleep(0.1), 0.1)).toEqual(sleep(0.1));
    b.forget(1);
    expect(b.blend(1, 'sleep', sleep(0.1), 0.1)).toEqual(sleep(0.1));
  });
});
