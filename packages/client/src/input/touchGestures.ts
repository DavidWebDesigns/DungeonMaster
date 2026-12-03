/**
 * Traduce dedos a lo que entiende el juego (sin DOM, para poder probarlo):
 * - un toque corto es un clic izquierdo;
 * - un dedo que se arrastra es arrastrar con el botón izquierdo (marcar una zona, construir una fila…);
 * - mantener el dedo quieto es el clic derecho (y si luego se arrastra, el rectángulo de selección);
 * - dos dedos mueven la cámara (arrastre) y acercan o alejan (pellizco).
 * El primer dedo no hace nada hasta que se sabe cuál de esas es, así un pellizco nunca excava por error.
 */

export type TouchOut =
  | { kind: 'move'; x: number; y: number }
  | { kind: 'down'; x: number; y: number; button: 0 | 2 }
  | { kind: 'up'; x: number; y: number; button: 0 | 2 }
  | { kind: 'pan'; dx: number; dy: number }
  | { kind: 'pinch'; ratio: number };

export const TOUCH = {
  /** Píxeles que puede moverse el dedo sin dejar de ser un toque. */
  slop: 10,
  /** Milisegundos quieto para que sea un clic derecho. */
  longPressMs: 450,
} as const;

interface Finger {
  x: number;
  y: number;
}

type State =
  | { s: 'idle' }
  | { s: 'pending'; id: number; x0: number; y0: number; t0: number }
  | { s: 'drag'; id: number; button: 0 | 2; x: number; y: number }
  | { s: 'gesture' };

export class TouchGestures {
  private state: State = { s: 'idle' };
  private readonly fingers = new Map<number, Finger>();

  /** Hay algún dedo en la pantalla. */
  get active(): boolean {
    return this.fingers.size > 0;
  }

  down(id: number, x: number, y: number, t: number): TouchOut[] {
    this.fingers.set(id, { x, y });
    const st = this.state;
    if (this.fingers.size === 1 && st.s === 'idle') {
      this.state = { s: 'pending', id, x0: x, y0: y, t0: t };
      return [];
    }
    // Segundo dedo: empieza el gesto de cámara. Si el primero ya arrastraba, se suelta donde estaba.
    const out: TouchOut[] = [];
    if (st.s === 'drag') out.push({ kind: 'up', x: st.x, y: st.y, button: st.button });
    this.state = { s: 'gesture' };
    return out;
  }

  move(id: number, x: number, y: number, t: number): TouchOut[] {
    const prev = this.fingers.get(id);
    if (!prev) return [];
    const st = this.state;
    if (st.s === 'gesture') {
      const before = this.pair();
      this.fingers.set(id, { x, y });
      const after = this.pair();
      if (!before || !after) return [];
      const out: TouchOut[] = [];
      const dx = after.mx - before.mx;
      const dy = after.my - before.my;
      if (dx !== 0 || dy !== 0) out.push({ kind: 'pan', dx, dy });
      if (before.d > 0 && after.d > 0 && after.d !== before.d)
        out.push({ kind: 'pinch', ratio: after.d / before.d });
      return out;
    }
    this.fingers.set(id, { x, y });
    if (st.s === 'pending' && st.id === id) {
      if (Math.hypot(x - st.x0, y - st.y0) <= TOUCH.slop) return this.tick(t);
      this.state = { s: 'drag', id, button: 0, x, y };
      return [
        { kind: 'move', x: st.x0, y: st.y0 },
        { kind: 'down', x: st.x0, y: st.y0, button: 0 },
        { kind: 'move', x, y },
      ];
    }
    if (st.s === 'drag' && st.id === id) {
      st.x = x;
      st.y = y;
      return [{ kind: 'move', x, y }];
    }
    return [];
  }

  up(id: number, x: number, y: number, t: number): TouchOut[] {
    if (!this.fingers.has(id)) return [];
    this.fingers.delete(id);
    const st = this.state;
    let out: TouchOut[] = [];
    if (st.s === 'pending' && st.id === id) {
      out = this.tick(t);
      if (this.state.s === 'pending')
        out = [
          { kind: 'move', x: st.x0, y: st.y0 },
          { kind: 'down', x: st.x0, y: st.y0, button: 0 },
          { kind: 'up', x: st.x0, y: st.y0, button: 0 },
        ];
      else if (this.state.s === 'drag') {
        const b = this.state.button;
        out.push({ kind: 'up', x: st.x0, y: st.y0, button: b });
      }
    } else if (st.s === 'drag' && st.id === id) {
      out = [{ kind: 'up', x, y, button: st.button }];
    }
    // Tras un gesto de dos dedos, hasta levantar todos no empieza nada nuevo.
    if (this.fingers.size === 0) this.state = { s: 'idle' };
    else if (this.state.s !== 'gesture') this.state = { s: 'gesture' };
    return out;
  }

  /** El sistema canceló el dedo (llamada entrante, gesto del navegador…): se suelta sin hacer nada nuevo. */
  cancel(id: number): TouchOut[] {
    const st = this.state;
    const out: TouchOut[] =
      st.s === 'drag' && st.id === id ? [{ kind: 'up', x: st.x, y: st.y, button: st.button }] : [];
    this.fingers.delete(id);
    if (this.fingers.size === 0) this.state = { s: 'idle' };
    else this.state = { s: 'gesture' };
    return out;
  }

  /** Comprueba si el dedo quieto ya cuenta como clic derecho (llamar con un temporizador). */
  tick(t: number): TouchOut[] {
    const st = this.state;
    if (st.s !== 'pending' || t - st.t0 < TOUCH.longPressMs) return [];
    this.state = { s: 'drag', id: st.id, button: 2, x: st.x0, y: st.y0 };
    return [
      { kind: 'move', x: st.x0, y: st.y0 },
      { kind: 'down', x: st.x0, y: st.y0, button: 2 },
    ];
  }

  private pair(): { mx: number; my: number; d: number } | null {
    const [a, b] = [...this.fingers.values()];
    if (!a || !b) return null;
    return { mx: (a.x + b.x) / 2, my: (a.y + b.y) / 2, d: Math.hypot(a.x - b.x, a.y - b.y) };
  }
}
