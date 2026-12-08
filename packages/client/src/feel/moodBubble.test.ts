import { describe, expect, it } from 'vitest';
import { MOOD_BUBBLE_SIZE, moodBubble, moodPop } from './moodBubble';

const over = (band: string, n = 200, since = 5) =>
  Array.from({ length: n }, (_, i) => moodBubble(band, i * 0.031, 0.4, since));

describe('globo de ánimo', () => {
  it('mide algo menos de la mitad que antes (el de antes es un 115 % mayor)', () => {
    expect(0.22 / MOOD_BUBBLE_SIZE).toBeCloseTo(2.15);
    expect(MOOD_BUBBLE_SIZE / 0.22).toBeLessThan(0.5);
  });

  it('al cambiar de ánimo aparece desde nada, se pasa un poco y queda a su tamaño', () => {
    expect(moodPop(0)).toBe(0);
    const peak = Math.max(...Array.from({ length: 50 }, (_, i) => moodPop(i * 0.01)));
    expect(peak).toBeGreaterThan(1.1);
    expect(moodPop(2)).toBeCloseTo(1, 2);
  });

  it('contenta da saltitos y se aplasta abajo; radiante late; triste cuelga más bajo', () => {
    const happy = over('happy');
    expect(Math.max(...happy.map((b) => b.y))).toBeGreaterThan(0.05);
    expect(Math.min(...happy.map((b) => b.sy))).toBeLessThan(0.8);
    const radiant = over('radiant');
    expect(Math.max(...radiant.map((b) => b.sx))).toBeGreaterThan(1.15);
    expect(radiant.at(-1)!.spin).toBeGreaterThan(radiant[0]!.spin);
    expect(Math.max(...over('unhappy').map((b) => b.y))).toBeLessThan(0);
  });

  it('enfadada y furiosa son nubes anchas que tiemblan (furiosa, más)', () => {
    const shake = (band: string) => Math.max(...over(band).map((b) => Math.abs(b.x)));
    expect(over('angry')[0]!.sx).toBeGreaterThan(1.5);
    expect(shake('furious')).toBeGreaterThan(shake('angry'));
    expect(shake('angry')).toBeGreaterThan(0.005);
  });
});
