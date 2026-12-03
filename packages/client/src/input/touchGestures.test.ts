import { describe, expect, it } from 'vitest';
import { TOUCH, TouchGestures } from './touchGestures';

const kinds = (o: { kind: string; button?: number }[]) =>
  o.map((x) => (x.button === undefined ? x.kind : `${x.kind}${x.button}`));

describe('TouchGestures', () => {
  it('un toque corto es un clic izquierdo donde empezó', () => {
    const g = new TouchGestures();
    expect(g.down(1, 100, 100, 0)).toEqual([]);
    const out = g.up(1, 103, 102, 120);
    expect(kinds(out)).toEqual(['move', 'down0', 'up0']);
    expect(out[1]).toMatchObject({ x: 100, y: 100 });
    expect(g.active).toBe(false);
  });

  it('arrastrar un dedo es arrastrar con el botón izquierdo', () => {
    const g = new TouchGestures();
    g.down(1, 100, 100, 0);
    expect(kinds(g.move(1, 140, 100, 50))).toEqual(['move', 'down0', 'move']);
    expect(kinds(g.move(1, 160, 110, 80))).toEqual(['move']);
    expect(g.up(1, 170, 110, 100)).toEqual([{ kind: 'up', x: 170, y: 110, button: 0 }]);
  });

  it('mantener quieto es clic derecho y, si luego se arrastra, sigue con el derecho', () => {
    const g = new TouchGestures();
    g.down(1, 50, 50, 0);
    expect(g.tick(TOUCH.longPressMs - 1)).toEqual([]);
    expect(kinds(g.tick(TOUCH.longPressMs))).toEqual(['move', 'down2']);
    expect(kinds(g.move(1, 120, 90, 600))).toEqual(['move']);
    expect(g.up(1, 120, 90, 700)).toEqual([{ kind: 'up', x: 120, y: 90, button: 2 }]);
  });

  it('si el temporizador no llegó, soltar tarde también cuenta como clic derecho', () => {
    const g = new TouchGestures();
    g.down(1, 50, 50, 0);
    expect(kinds(g.up(1, 50, 50, 900))).toEqual(['move', 'down2', 'up2']);
  });

  it('dos dedos mueven y acercan la cámara sin hacer clic', () => {
    const g = new TouchGestures();
    g.down(1, 100, 100, 0);
    expect(g.down(2, 200, 100, 10)).toEqual([]);
    // Los dos se desplazan igual: solo arrastre.
    g.move(1, 110, 120, 20);
    const both = g.move(2, 210, 120, 20);
    expect(both.find((o) => o.kind === 'pan')).toBeDefined();
    // Separar los dedos: pellizco hacia fuera (ratio > 1).
    const spread = g.move(2, 310, 120, 30);
    const pinch = spread.find((o) => o.kind === 'pinch');
    expect(pinch && pinch.kind === 'pinch' && pinch.ratio).toBeGreaterThan(1);
    // Al levantar, ningún clic; el dedo que queda tampoco hace nada.
    expect(g.up(2, 310, 120, 40)).toEqual([]);
    expect(g.move(1, 300, 300, 50)).toEqual([]);
    expect(g.up(1, 300, 300, 60)).toEqual([]);
    expect(g.active).toBe(false);
    expect(g.tick(5000)).toEqual([]);
  });

  it('un segundo dedo durante un arrastre suelta el arrastre donde estaba', () => {
    const g = new TouchGestures();
    g.down(1, 0, 0, 0);
    g.move(1, 50, 0, 10);
    expect(g.down(2, 300, 300, 20)).toEqual([{ kind: 'up', x: 50, y: 0, button: 0 }]);
  });

  it('cancelar suelta lo que estuviera pulsado', () => {
    const g = new TouchGestures();
    g.down(1, 0, 0, 0);
    g.move(1, 50, 0, 10);
    expect(g.cancel(1)).toEqual([{ kind: 'up', x: 50, y: 0, button: 0 }]);
    expect(g.active).toBe(false);
  });
});
