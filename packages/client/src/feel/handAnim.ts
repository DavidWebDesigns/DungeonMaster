/**
 * La mano de esqueleto que hace de cursor: su postura (dedos, pulgar y muñeca) según lo que hay bajo ella y lo que
 * acaba de hacer. Funciones puras del tiempo y un pequeño animador con mezcla entre modos y acciones de un golpe
 * (coger, soltar, abofetear, tocar, lanzar un hechizo). Solo dibujo.
 *
 * Convenios: la mano mira con la palma hacia abajo y los dedos hacia delante. `curl` dobla cada falange hacia la palma
 * (0 recta, ~1,5 doblada del todo; negativo, hacia atrás); `spread` abre el dedo hacia fuera de la mano. En la muñeca,
 * `pitch` positivo baja los dedos, `roll` positivo gira la palma hacia el pulgar y `yaw` positivo lleva los dedos hacia
 * el meñique. `lift` sube o baja toda la mano (en largos de mano).
 */

/** Tres falanges: de la base a la punta. */
export type Curl = readonly [number, number, number];

export interface Finger {
  curl: Curl;
  spread: number;
}

export interface HandPose {
  /** Índice, corazón, anular y meñique. */
  fingers: readonly [Finger, Finger, Finger, Finger];
  /** El pulgar: `curl[0]` lo cruza bajo la palma (oposición), y las otras dos, sus falanges. */
  thumb: Finger;
  pitch: number;
  roll: number;
  yaw: number;
  lift: number;
}

/** Lo que hace la mano mientras no hay ninguna acción en curso. */
export type HandMode =
  /** Nada debajo: relajada, respira y tamborilea de vez en cuando. */
  | 'idle'
  /** Sobre una criatura o un Imp propio: abierta como una garra, con los dedos inquietos. */
  | 'reach'
  /** Con algo en la mano: el puño cerrado. */
  | 'hold'
  /** Con una herramienta (excavar sobre roca, construir, trampas…): señala con el índice. */
  | 'point'
  /** Con un hechizo elegido: garra con los dedos ondulando, como conjurando. */
  | 'cast'
  /** No se puede (una criatura en combate): niega con el índice. */
  | 'refuse';

/** Acciones de un golpe. */
export type HandAction = 'grab' | 'release' | 'slap' | 'tap' | 'spell';

export const HAND_ACTION_SECONDS: Readonly<Record<HandAction, number>> = {
  grab: 0.3,
  release: 0.38,
  slap: 0.42,
  tap: 0.24,
  spell: 0.5,
};

/** Segundos que tarda en pasar de un modo a otro. */
export const HAND_BLEND_SECONDS = 0.16;

const f = (a: number, b: number, c: number, spread = 0): Finger => ({ curl: [a, b, c], spread });

const pose = (
  fingers: readonly [Finger, Finger, Finger, Finger],
  thumb: Finger,
  rest: Partial<Pick<HandPose, 'pitch' | 'roll' | 'yaw' | 'lift'>> = {},
): HandPose => ({
  fingers,
  thumb,
  pitch: rest.pitch ?? 0,
  roll: rest.roll ?? 0,
  yaw: rest.yaw ?? 0,
  lift: rest.lift ?? 0,
});

/** Segundos entre dos tamborileos de la mano quieta, y lo que dura cada uno. */
export const DRUM_PERIOD = 4.5;
const DRUM_SECONDS = 0.9;

/** Golpecito de un dedo del tamborileo: 0 fuera, sube y baja una vez (del meñique al corazón, uno tras otro). */
function drum(t: number, finger: number): number {
  const u = (((t % DRUM_PERIOD) + DRUM_PERIOD) % DRUM_PERIOD) / DRUM_SECONDS;
  // El meñique (3) empieza el primero; cada dedo, un cuarto más tarde.
  const local = (u - (3 - finger) * 0.18) / 0.36;
  return local > 0 && local < 1 ? Math.sin(local * Math.PI) : 0;
}

/** Postura de un modo en el instante `t`. */
export function modePose(mode: HandMode, t: number): HandPose {
  switch (mode) {
    case 'idle': {
      // Puntero: el índice estirado (su punta es la que hace clic) y los otros tres algo doblados, que tamborilean en
      // el aire cada pocos segundos; respira despacio.
      const b = 0.06 * Math.sin(t * 1.6);
      const fingers = [0, 1, 2, 3].map((i) => {
        if (i === 0) return f(0.06 + 0.3 * b, 0.08, 0.1, -0.06);
        const d = drum(t, i);
        return f(0.42 + b + 0.55 * d, 0.5 + b + 0.35 * d, 0.32 + 0.2 * d, (i - 1.5) * 0.04);
      }) as unknown as [Finger, Finger, Finger, Finger];
      return pose(fingers, f(0.25 + b, 0.2, 0.25, 0.1), {
        pitch: 0.18 + 0.03 * Math.sin(t * 1.6),
        lift: 0.03 * Math.sin(t * 1.6),
      });
    }
    case 'reach': {
      // Garra abierta sobre lo que va a coger: dedos separados que se mueven por turnos, impacientes.
      const fingers = [0, 1, 2, 3].map((i) => {
        const w = Math.sin(t * 9 + i * 1.3);
        return f(0.18 + 0.12 * w, 0.32 + 0.1 * w, 0.28 + 0.08 * w, (i - 1.5) * 0.13);
      }) as unknown as [Finger, Finger, Finger, Finger];
      return pose(fingers, f(0.05 + 0.08 * Math.sin(t * 9 + 5), 0.15, 0.2, 0.35), {
        pitch: 0.42,
        lift: -0.04 + 0.02 * Math.sin(t * 4),
      });
    }
    case 'hold': {
      // Puño cerrado que aprieta y afloja un poco, como si lo que lleva pataleara.
      const s = 0.06 * Math.sin(t * 7);
      const fist = f(1.25 + s, 1.35 + s, 1.05, 0);
      return pose([fist, fist, fist, fist], f(0.9, 0.55 + s, 0.35, 0.1), {
        pitch: 0.12,
        roll: 0.04 * Math.sin(t * 3),
      });
    }
    case 'point': {
      // Índice estirado y los demás recogidos; la mano cabecea un poco, señalando.
      const nod = 0.05 * Math.sin(t * 3);
      const tucked = f(1.3, 1.5, 1.1);
      return pose(
        [f(0.05 + nod, 0.05, 0.08, -0.04), tucked, tucked, tucked],
        f(0.75, 0.6, 0.4, 0.05),
        {
          pitch: 0.38 + nod,
        },
      );
    }
    case 'cast': {
      // Garra con los dedos ondulando en ola, del índice al meñique, como quien mueve hilos.
      const fingers = [0, 1, 2, 3].map((i) => {
        const w = Math.sin(t * 5 - i * 0.9);
        return f(0.45 + 0.35 * w, 0.55 + 0.3 * w, 0.4 + 0.2 * w, (i - 1.5) * 0.11);
      }) as unknown as [Finger, Finger, Finger, Finger];
      return pose(fingers, f(0.3 + 0.2 * Math.sin(t * 5 + 1), 0.3, 0.3, 0.3), {
        pitch: 0.3,
        roll: 0.08 * Math.sin(t * 2.5),
        lift: 0.03 * Math.sin(t * 2.5),
      });
    }
    case 'refuse': {
      // Niega con el índice: señala y la muñeca va de un lado a otro.
      const p = modePose('point', t);
      return { ...p, yaw: 0.38 * Math.sin(t * 11), pitch: 0.1 };
    }
  }
}

/** Entrada suave (0 a 1). */
const ease = (u: number): number => {
  const k = Math.max(0, Math.min(1, u));
  return k * k * (3 - 2 * k);
};

/** Una curva por tramos: [instante, valor]; antes del primero y después del último, sus valores. */
function curve(points: ReadonlyArray<readonly [number, number]>, t: number): number {
  const first = points[0]!;
  if (t <= first[0]) return first[1];
  for (let i = 1; i < points.length; i++) {
    const a = points[i - 1]!;
    const b = points[i]!;
    if (t <= b[0]) return a[1] + (b[1] - a[1]) * ease((t - a[0]) / (b[0] - a[0]));
  }
  return points[points.length - 1]![1];
}

/**
 * Lo que cambia una acción sobre la postura del modo, `age` segundos después de empezar: la postura objetivo y su
 * peso (0 a 1). Al acabar, el peso vuelve a 0 y queda la postura del modo.
 */
export function actionPose(action: HandAction, age: number): { pose: HandPose; weight: number } {
  const d = HAND_ACTION_SECONDS[action];
  const u = age / d;
  switch (action) {
    case 'grab': {
      // Baja en picado con la garra abierta y cierra el puño al llegar; sube con la presa.
      const close = curve(
        [
          [0, 0],
          [0.4, 0.1],
          [0.72, 1],
          [1, 1],
        ],
        u,
      );
      const c = (a: number, b: number) => a + (b - a) * close;
      const finger = (i: number) =>
        f(c(0.1, 1.3), c(0.25, 1.4), c(0.2, 1.1), c((i - 1.5) * 0.15, 0));
      return {
        pose: pose(
          [finger(0), finger(1), finger(2), finger(3)],
          f(c(0.1, 1), c(0.1, 0.6), 0.35, c(0.4, 0.1)),
          {
            pitch: c(0.6, 0.15),
            lift: curve(
              [
                [0, 0],
                [0.5, -0.35],
                [0.7, -0.3],
                [1, 0],
              ],
              u,
            ),
          },
        ),
        weight: curve(
          [
            [0, 0],
            [0.2, 1],
            [0.75, 1],
            [1, 0],
          ],
          u,
        ),
      };
    }
    case 'release': {
      // Abre los dedos de golpe, estirados hacia atrás, y la muñeca da un tirón hacia arriba.
      const open = curve(
        [
          [0, 0],
          [0.24, 1],
          [0.6, 1],
          [1, 0.6],
        ],
        u,
      );
      const finger = (i: number) =>
        f(-0.25 * open, -0.15 * open, -0.1 * open, (i - 1.5) * 0.2 * open);
      return {
        pose: pose([finger(0), finger(1), finger(2), finger(3)], f(-0.2 * open, 0, 0, 0.6 * open), {
          pitch: -0.35 * open,
          lift: 0.18 * open,
        }),
        weight: curve(
          [
            [0, 0],
            [0.18, 1],
            [0.7, 1],
            [1, 0],
          ],
          u,
        ),
      };
    }
    case 'slap': {
      // Se echa atrás (carga), barre de lado con la palma plana y sigue de largo; luego vuelve.
      const yaw = curve(
        [
          [0, 0],
          [0.24, -0.75],
          [0.46, 0.85],
          [0.65, 0.55],
          [1, 0],
        ],
        u,
      );
      const flat = f(-0.08, -0.04, 0, 0);
      return {
        pose: pose([flat, flat, flat, f(-0.08, -0.04, 0, 0.05)], f(0, 0, 0, 0.25), {
          yaw,
          roll: curve(
            [
              [0, 0],
              [0.24, -0.5],
              [0.46, 0.35],
              [1, 0],
            ],
            u,
          ),
          pitch: 0.05,
          lift: curve(
            [
              [0, 0],
              [0.24, 0.12],
              [0.46, -0.22],
              [1, 0],
            ],
            u,
          ),
        }),
        weight: curve(
          [
            [0, 0],
            [0.15, 1],
            [0.75, 1],
            [1, 0],
          ],
          u,
        ),
      };
    }
    case 'tap': {
      // Un toque con el índice: baja de golpe y rebota.
      const p = modePose('point', 0);
      return {
        pose: {
          ...p,
          pitch: 0.7,
          lift: curve(
            [
              [0, 0],
              [0.35, -0.28],
              [0.6, 0.04],
              [1, 0],
            ],
            u,
          ),
        },
        weight: curve(
          [
            [0, 0],
            [0.25, 1],
            [0.7, 1],
            [1, 0],
          ],
          u,
        ),
      };
    }
    case 'spell': {
      // Suelta el hechizo: cierra un instante y abre la mano de golpe hacia abajo, con los dedos muy separados.
      const fling = curve(
        [
          [0, 0],
          [0.2, -1],
          [0.35, 1],
          [1, 0.4],
        ],
        u,
      );
      const finger = (i: number) =>
        f(
          0.5 - 0.6 * fling,
          0.6 - 0.55 * fling,
          0.4 - 0.4 * fling,
          (i - 1.5) * (0.08 + 0.16 * Math.max(0, fling)),
        );
      return {
        pose: pose(
          [finger(0), finger(1), finger(2), finger(3)],
          f(0.4 - 0.5 * fling, 0.2, 0.1, 0.5),
          {
            pitch: 0.3 + 0.35 * Math.max(0, fling),
            lift: -0.12 * Math.max(0, fling),
          },
        ),
        weight: curve(
          [
            [0, 0],
            [0.14, 1],
            [0.7, 1],
            [1, 0],
          ],
          u,
        ),
      };
    }
  }
}

const mixN = (a: number, b: number, k: number): number => a + (b - a) * k;
const mixF = (a: Finger, b: Finger, k: number): Finger => ({
  curl: [
    mixN(a.curl[0], b.curl[0], k),
    mixN(a.curl[1], b.curl[1], k),
    mixN(a.curl[2], b.curl[2], k),
  ],
  spread: mixN(a.spread, b.spread, k),
});

/** Mezcla dos posturas (k = 0, la primera; 1, la segunda). */
export function mixHand(a: HandPose, b: HandPose, k: number): HandPose {
  return {
    fingers: [
      mixF(a.fingers[0], b.fingers[0], k),
      mixF(a.fingers[1], b.fingers[1], k),
      mixF(a.fingers[2], b.fingers[2], k),
      mixF(a.fingers[3], b.fingers[3], k),
    ],
    thumb: mixF(a.thumb, b.thumb, k),
    pitch: mixN(a.pitch, b.pitch, k),
    roll: mixN(a.roll, b.roll, k),
    yaw: mixN(a.yaw, b.yaw, k),
    lift: mixN(a.lift, b.lift, k),
  };
}

/** Inclinación por la velocidad de la mano (tiles por segundo, en pantalla: `vx` a la derecha y `vz` hacia arriba). */
export function swayTilt(vx: number, vz: number): { roll: number; pitch: number } {
  const lim = (v: number) => 0.4 * Math.tanh(v / 9);
  // Arrastrada hacia un lado, los dedos se quedan atrás: se ladea hacia el lado contrario y se inclina.
  return { roll: -lim(vx), pitch: -lim(vz) };
}

/**
 * Animador de la mano: el modo de ahora (con mezcla desde el anterior) y la acción en curso encima.
 * `now` en segundos del reloj de dibujo.
 */
export class HandAnimator {
  private mode: HandMode = 'idle';
  private from: HandPose | null = null;
  private since = -Infinity;
  private last: HandPose | null = null;
  private action: { kind: HandAction; start: number } | null = null;

  setMode(mode: HandMode, now: number): void {
    if (mode === this.mode) return;
    this.from = this.last;
    this.mode = mode;
    this.since = now;
  }

  get currentMode(): HandMode {
    return this.mode;
  }

  /** Empieza una acción (sustituye a la que hubiera). */
  play(kind: HandAction, now: number): void {
    this.action = { kind, start: now };
  }

  /** La acción en curso y su edad, o null. */
  current(now: number): { kind: HandAction; age: number } | null {
    if (!this.action) return null;
    const age = now - this.action.start;
    if (age < 0 || age >= HAND_ACTION_SECONDS[this.action.kind]) return null;
    return { kind: this.action.kind, age };
  }

  sample(now: number): HandPose {
    let p = modePose(this.mode, now);
    const k = (now - this.since) / HAND_BLEND_SECONDS;
    if (this.from && k < 1) p = mixHand(this.from, p, ease(k));
    // La mezcla de modos parte de la postura del modo sin la acción: la acción va siempre encima, una sola vez.
    this.last = p;
    const a = this.current(now);
    if (a) {
      const o = actionPose(a.kind, a.age);
      p = mixHand(p, o.pose, o.weight);
    }
    return p;
  }
}
