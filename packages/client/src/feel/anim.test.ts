import { describe, expect, it } from 'vitest';
import {
  limbPose,
  activityPose,
  AnimBoard,
  ANIM_SECONDS,
  crackStage,
  DEATH_SECONDS,
  deathPose,
  FloaterList,
  floaterPose,
  NEUTRAL_ANIM,
  sampleAnim,
  type CreatureAnimKind,
} from './anim';

describe('animaciones de criaturas', () => {
  it('la bofetada se aplasta primero (más ancho y bajo) y luego se estira', () => {
    const squash = sampleAnim('slap', 0.08);
    const stretch = sampleAnim('slap', 0.22);
    expect(squash.sy).toBeLessThan(1);
    expect(squash.sx).toBeGreaterThan(1);
    expect(stretch.sy).toBeGreaterThan(1);
    expect(stretch.sx).toBeLessThan(1);
  });

  it('todas empiezan y acaban de forma continua y vuelven a la forma normal', () => {
    for (const k of Object.keys(ANIM_SECONDS) as CreatureAnimKind[]) {
      expect(sampleAnim(k, ANIM_SECONDS[k])).toEqual(NEUTRAL_ANIM);
      expect(sampleAnim(k, ANIM_SECONDS[k] + 5)).toEqual(NEUTRAL_ANIM);
      const near = sampleAnim(k, ANIM_SECONDS[k] - 0.001);
      expect(Math.abs(near.sx - 1)).toBeLessThan(0.05);
      expect(Math.abs(near.sy - 1)).toBeLessThan(0.05);
    }
  });

  it('subir de nivel destella y el brillo se apaga', () => {
    expect(sampleAnim('levelUp', 0.1).glow).toBe(1);
    expect(sampleAnim('levelUp', 0.5).glow).toBeLessThan(0.3);
  });

  it('el tablero anima solo a la criatura afectada y se limpia al terminar', () => {
    const b = new AnimBoard();
    b.trigger(7, 'slap', 10);
    expect(b.sample(7, 10.08).sy).toBeLessThan(1);
    expect(b.sample(8, 10.08)).toEqual(NEUTRAL_ANIM);
    expect(b.sample(7, 11)).toEqual(NEUTRAL_ANIM);
    b.trigger(7, 'drop', 20);
    b.forget(7);
    expect(b.sample(7, 20.05)).toEqual(NEUTRAL_ANIM);
  });
});

describe('muerte, flotantes y grietas', () => {
  it('la criatura muerta se aplasta y se desvanece hasta desaparecer', () => {
    expect(deathPose(0)).toMatchObject({ sy: 1, alpha: 1, done: false });
    const mid = deathPose(DEATH_SECONDS / 2);
    expect(mid.alpha).toBeCloseTo(0.5);
    expect(mid.sy).toBeLessThan(1);
    expect(deathPose(DEATH_SECONDS)).toMatchObject({ alpha: 0, done: true });
  });

  it('los números flotantes suben, se desvanecen al final y la lista tiene tope', () => {
    expect(floaterPose(0)).toEqual({ rise: 0, opacity: 1 });
    expect(floaterPose(0.5).rise).toBeGreaterThan(floaterPose(0.1).rise);
    expect(floaterPose(1.09).opacity).toBeLessThan(0.1);
    const l = new FloaterList(3);
    for (let i = 0; i < 5; i++) l.add({ text: String(i), x: 0, y: 0, color: '#fff', born: i });
    expect(l.items.map((f) => f.text)).toEqual(['2', '3', '4']);
    l.prune(4.5);
    expect(l.items.map((f) => f.text)).toEqual(['4']);
  });

  it('el muro se agrieta en dos etapas según el trabajo hecho', () => {
    expect([0, 0.2, 0.34, 0.5, 0.67, 0.99].map((f) => crackStage(f * 4, 4))).toEqual([
      0, 0, 1, 1, 2, 2,
    ]);
    expect(crackStage(1, 0)).toBe(0);
  });
});

describe('andar y respirar', () => {
  it('andando se contonea a un lado y a otro e inclina hacia delante; quieto respira sin contonearse', async () => {
    const { gaitPose } = await import('./anim');
    const rolls = [0, 0.1, 0.2, 0.3, 0.4, 0.5].map((t) => gaitPose(t, 0, true).roll);
    expect(Math.max(...rolls)).toBeGreaterThan(0.05);
    expect(Math.min(...rolls)).toBeLessThan(-0.05);
    expect(gaitPose(1, 0, true).lean).toBeGreaterThan(0);
    const still = [0, 0.5, 1, 1.5].map((t) => gaitPose(t, 0, false));
    expect(still.every((g) => g.roll === 0 && g.lean === 0)).toBe(true);
    const b = still.map((g) => g.breath);
    expect(Math.max(...b) - Math.min(...b)).toBeGreaterThan(0.01);
    expect(Math.max(...b)).toBeLessThan(1.05);
  });
});

describe('golpear y trabajar', () => {
  it('se inclina hacia delante a golpes al combatir o trabajar, y nada si no', async () => {
    const { actionLean } = await import('./anim');
    const fight = Array.from({ length: 40 }, (_, k) => actionLean(k * 0.05, 0, 'fight'));
    expect(Math.max(...fight)).toBeGreaterThan(0.2);
    expect(Math.min(...fight)).toBe(0);
    expect(actionLean(1.3, 0, 'none')).toBe(0);
    const work = Array.from({ length: 40 }, (_, k) => actionLean(k * 0.05, 0, 'work'));
    expect(Math.max(...work)).toBeGreaterThan(0.2);
  });
});

describe('activityPose: cada actividad con su postura', () => {
  const ts = Array.from({ length: 400 }, (_, i) => i * 0.05);

  it('quieta: a ratos mira a los lados y a ratos no', () => {
    const yaws = ts.map((t) => Math.abs(activityPose(t, 0.7, 'idle').yaw));
    expect(Math.max(...yaws)).toBeGreaterThan(0.25);
    expect(yaws.filter((y) => y < 0.01).length).toBeGreaterThan(20);
    expect(Math.max(...yaws)).toBeLessThanOrEqual(0.55 + 1e-9);
  });

  it('peleando: se aplasta en el golpe (más ancha y más baja a la vez)', () => {
    const peak = ts
      .map((t) => activityPose(t, 0, 'fight'))
      .reduce((a, b) => (b.lean > a.lean ? b : a));
    expect(peak.lean).toBeGreaterThan(0.3);
    expect(peak.sx).toBeGreaterThan(1.05);
    expect(peak.sy).toBeLessThan(0.93);
  });

  it('durmiendo: encogida y ladeada; celebrando y entrenando: salta', () => {
    for (const t of ts) {
      const p = activityPose(t, 1, 'sleep');
      expect(p.sy).toBeLessThan(0.9);
      expect(p.roll).toBeGreaterThan(0.2);
    }
    expect(Math.max(...ts.map((t) => activityPose(t, 0, 'cheer').lift))).toBeGreaterThan(0.1);
    expect(Math.max(...ts.map((t) => activityPose(t, 0, 'train').lift))).toBeGreaterThan(0.04);
    expect(Math.max(...ts.map((t) => activityPose(t, 0, 'eat').lean))).toBeGreaterThan(0.35);
  });

  it('nada se sale de rango: giros pequeños y escalas cercanas a 1', () => {
    for (const a of ['idle', 'walk', 'fight', 'eat', 'sleep', 'train', 'cheer'] as const)
      for (const t of ts) {
        const p = activityPose(t, 2.3, a);
        expect(Math.abs(p.roll)).toBeLessThan(0.5);
        expect(Math.abs(p.lean)).toBeLessThan(0.5);
        expect(p.sx).toBeGreaterThan(0.7);
        expect(p.sy).toBeGreaterThan(0.7);
        expect(p.sy).toBeLessThan(1.2);
      }
  });

  it('aparición por el Portal: brota pequeña, se pasa de tamaño y acaba normal', () => {
    expect(sampleAnim('spawn', 0).sy).toBeLessThan(0.3);
    expect(sampleAnim('spawn', 0.16).sy).toBeGreaterThan(1.2);
    expect(sampleAnim('spawn', 0.5)).toEqual({ sx: 1, sy: 1, glow: 0 });
  });
});

describe('limbPose: brazos, pies y cabeza', () => {
  const all = (p: ReturnType<typeof limbPose>) => [p.head, p.armL, p.armR, p.legL, p.legR].flat();

  it('es pura y siempre da números finitos', () => {
    for (const a of [
      'idle',
      'walk',
      'fight',
      'eat',
      'sleep',
      'train',
      'cheer',
      'work',
      'carry',
      'held',
      'downed',
    ] as const)
      for (const t of [0, 0.3, 1.7, 12.4]) {
        expect(limbPose(t, 2, a)).toEqual(limbPose(t, 2, a));
        expect(all(limbPose(t, 2, a)).every(Number.isFinite), a).toBe(true);
      }
  });

  it('al andar, los pies se alternan y cada brazo va al revés que su pie', () => {
    const p = limbPose(0, Math.PI / 2, 'walk');
    expect(p.legL[0]).toBeLessThan(-0.3);
    expect(p.legR[0]).toBeCloseTo(-p.legL[0]);
    expect(p.armL[0]).toBeGreaterThan(0.3);
    expect(p.armR[0]).toBeLessThan(-0.3);
    // Medio paso después, al revés.
    const q = limbPose(Math.PI / 10, Math.PI / 2, 'walk');
    expect(q.legL[0]).toBeGreaterThan(0.3);
  });

  it('quieta no mueve los pies; cargando oro anda con los brazos en alto', () => {
    expect(limbPose(1, 0, 'idle').legL[0]).toBe(0);
    const c = limbPose(0, Math.PI / 2, 'carry', true, 14);
    expect(c.armL[0]).toBeLessThan(-2.5);
    expect(c.armR[0]).toBeLessThan(-2.5);
    expect(Math.abs(c.legL[0])).toBeGreaterThan(0.3);
  });

  it('peleando, el brazo derecho se alza atrás y descarga el golpe hacia delante', () => {
    const angles = Array.from({ length: 64 }, (_, i) => limbPose(i / 40, 0, 'fight').armR[0]);
    expect(Math.min(...angles)).toBeLessThan(-2);
    expect(Math.max(...angles)).toBeGreaterThan(-0.6);
  });

  it('celebrando levanta los dos brazos; durmiendo cuelga la cabeza; derrotada se despatarra', () => {
    const c = limbPose(1, 0, 'cheer');
    expect(c.armL[0]).toBeLessThan(-2.5);
    expect(c.armR[0]).toBeLessThan(-2.5);
    expect(limbPose(1, 0, 'sleep').head[0]).toBeGreaterThan(0.3);
    const d = limbPose(1, 0, 'downed');
    expect(d.armR[2]).toBeGreaterThan(1);
    expect(d.armL[2]).toBeLessThan(-1);
  });

  it('quieta mira a un lado y a otro a ratos con la cabeza', () => {
    const yaws = Array.from({ length: 400 }, (_, i) => limbPose(i * 0.1, 0.4, 'idle').head[1]);
    expect(Math.max(...yaws.map(Math.abs))).toBeGreaterThan(0.3);
    expect(yaws.filter((y) => Math.abs(y) < 0.02).length).toBeGreaterThan(40);
  });
});
