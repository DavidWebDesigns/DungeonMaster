/**
 * Enlaza el DOM (ratón, teclado, rueda) con el modelo de entrada y la cámara.
 * Lo único que hace es traducir eventos del navegador; la lógica está en InputModel, keymap y cameraController.
 */
import type { CameraInput } from '../render/cameraController';
import type { HoverUnit } from './inputModel';
import { slotOfCode, type GroupSlot } from './controlGroups';
import { TOUCH, TouchGestures, type TouchOut } from './touchGestures';

/** Posición del puntero en la pantalla normalizada a [-1, 1] con y hacia arriba. */
export function toNdc(
  clientX: number,
  clientY: number,
  rect: { left: number; top: number; width: number; height: number },
): { nx: number; ny: number } {
  return {
    nx: ((clientX - rect.left) / rect.width) * 2 - 1,
    ny: 1 - ((clientY - rect.top) / rect.height) * 2,
  };
}

const KEY_GROUPS = {
  up: ['w', 'ArrowUp'],
  down: ['s', 'ArrowDown'],
  left: ['a', 'ArrowLeft'],
  right: ['d', 'ArrowRight'],
} as const;

/** Dónde está el puntero: en píxeles de la ventana y normalizado a [-1, 1]. */
export interface PointerAt {
  x: number;
  y: number;
  nx: number;
  ny: number;
}

export interface DomHandlers {
  /** Qué tile hay bajo la posición normalizada (o null si ninguno). */
  pick(nx: number, ny: number): { x: number; y: number } | null;
  /** Criatura o Imp propio que se ve bajo ese punto de la pantalla, si hay. */
  unitAt(nx: number, ny: number): HoverUnit | null;
  move(tile: { x: number; y: number } | null, unit: HoverUnit | null, at?: PointerAt): void;
  down(
    tile: { x: number; y: number } | null,
    button: 0 | 2,
    shift: boolean,
    unit: HoverUnit | null,
    at?: PointerAt,
  ): void;
  up(tile: { x: number; y: number } | null, button?: number, at?: PointerAt): void;
  key(key: string): void;
  /** Mayús (o Ctrl) + 1…5: guardar el grupo seleccionado en ese hueco. */
  saveGroup?(slot: GroupSlot): void;
  wheel(deltaY: number): void;
  /** Dos dedos: mover la cámara, en píxeles de pantalla. */
  pan?(dx: number, dy: number): void;
  /** Pellizco: `ratio` > 1 al separar los dedos (acercar). */
  pinch?(ratio: number): void;
}

export class DomInput {
  private readonly held = new Set<string>();
  private mouse: { x: number; y: number } | null = null;
  private readonly abort = new AbortController();
  private readonly touch = new TouchGestures();
  private touchTimer: ReturnType<typeof setTimeout> | null = null;

  constructor(
    private readonly canvas: HTMLCanvasElement,
    private readonly h: DomHandlers,
  ) {
    const opts = { signal: this.abort.signal };
    const tileAt = (e: PointerEvent | MouseEvent) => {
      const r = canvas.getBoundingClientRect();
      const { nx, ny } = toNdc(e.clientX, e.clientY, r);
      return h.pick(nx, ny);
    };
    canvas.addEventListener('contextmenu', (e) => e.preventDefault(), opts);
    // Dedos: se traducen a clics, arrastres, clic derecho (mantener) y cámara (dos dedos); ver touchGestures.ts.
    const run = (outs: TouchOut[]) => {
      for (const o of outs) {
        if (o.kind === 'pan') h.pan?.(o.dx, o.dy);
        else if (o.kind === 'pinch') h.pinch?.(o.ratio);
        else {
          const r = canvas.getBoundingClientRect();
          const n = toNdc(o.x, o.y, r);
          const tile = h.pick(n.nx, n.ny);
          const at = { x: o.x, y: o.y, ...n };
          if (o.kind === 'move') h.move(tile, h.unitAt(n.nx, n.ny), at);
          else if (o.kind === 'down') h.down(tile, o.button, false, h.unitAt(n.nx, n.ny), at);
          else h.up(tile, o.button, at);
        }
      }
    };
    const isTouch = (e: PointerEvent) => e.pointerType === 'touch';
    canvas.addEventListener(
      'pointercancel',
      (e) => {
        if (isTouch(e)) run(this.touch.cancel(e.pointerId));
      },
      opts,
    );
    canvas.addEventListener(
      'pointermove',
      (e) => {
        if (isTouch(e)) {
          run(this.touch.move(e.pointerId, e.clientX, e.clientY, e.timeStamp));
          return;
        }
        const r = canvas.getBoundingClientRect();
        this.mouse = { x: (e.clientX - r.left) / r.width, y: (e.clientY - r.top) / r.height };
        const n = toNdc(e.clientX, e.clientY, r);
        h.move(tileAt(e), h.unitAt(n.nx, n.ny), { x: e.clientX, y: e.clientY, ...n });
      },
      opts,
    );
    canvas.addEventListener(
      'pointerleave',
      (e) => {
        if (isTouch(e)) return;
        this.mouse = null;
        h.move(null, null);
      },
      opts,
    );
    canvas.addEventListener(
      'pointerdown',
      (e) => {
        if (isTouch(e)) {
          try {
            canvas.setPointerCapture(e.pointerId);
          } catch {
            // Puntero ya perdido (o sintético en las pruebas): se sigue sin capturarlo.
          }
          run(this.touch.down(e.pointerId, e.clientX, e.clientY, e.timeStamp));
          // Mantener el dedo quieto: clic derecho cuando pase el tiempo, aunque no llegue ningún evento.
          if (this.touchTimer) clearTimeout(this.touchTimer);
          this.touchTimer = setTimeout(
            () => run(this.touch.tick(performance.now())),
            TOUCH.longPressMs + 20,
          );
          return;
        }
        if (e.button !== 0 && e.button !== 2) return;
        canvas.setPointerCapture(e.pointerId);
        const n = toNdc(e.clientX, e.clientY, canvas.getBoundingClientRect());
        h.down(tileAt(e), e.button, e.shiftKey, h.unitAt(n.nx, n.ny), {
          x: e.clientX,
          y: e.clientY,
          ...n,
        });
      },
      opts,
    );
    canvas.addEventListener(
      'pointerup',
      (e) => {
        if (isTouch(e)) {
          run(this.touch.up(e.pointerId, e.clientX, e.clientY, e.timeStamp));
          return;
        }
        const n = toNdc(e.clientX, e.clientY, canvas.getBoundingClientRect());
        h.up(tileAt(e), e.button, { x: e.clientX, y: e.clientY, ...n });
      },
      opts,
    );
    canvas.addEventListener(
      'wheel',
      (e) => {
        e.preventDefault();
        h.wheel(e.deltaY);
      },
      { ...opts, passive: false },
    );
    window.addEventListener(
      'keydown',
      (e) => {
        // Mayús o Ctrl + 1…5 guardan un grupo (Chrome se queda Ctrl+número para cambiar de pestaña: por eso Mayús).
        const slot = slotOfCode(e.code);
        if (slot && (e.shiftKey || e.ctrlKey) && !e.altKey && !e.metaKey && h.saveGroup) {
          e.preventDefault();
          if (!e.repeat) h.saveGroup(slot);
          return;
        }
        if (e.repeat || e.ctrlKey || e.metaKey || e.altKey) return;
        const k = e.key.length === 1 ? e.key.toLowerCase() : e.key;
        this.held.add(k);
        if (k === ' ' || k === 'Tab' || k.startsWith('Arrow')) e.preventDefault();
        h.key(e.key);
      },
      opts,
    );
    window.addEventListener(
      'keyup',
      (e) => this.held.delete(e.key.length === 1 ? e.key.toLowerCase() : e.key),
      opts,
    );
    window.addEventListener('blur', () => this.held.clear(), opts);
  }

  /** Botones en pantalla (modo teléfono): mantener o soltar una tecla como si se pulsara en el teclado. */
  hold(key: string, on: boolean): void {
    if (on) this.held.add(key);
    else this.held.delete(key);
  }

  /** Teclas pulsadas ahora (en minúscula las de un carácter). */
  heldKeys(): ReadonlySet<string> {
    return this.held;
  }

  /** Resumen de teclas y ratón para la cámara. */
  cameraInput(): CameraInput {
    const any = (keys: readonly string[]) => keys.some((k) => this.held.has(k));
    return {
      up: any(KEY_GROUPS.up),
      down: any(KEY_GROUPS.down),
      left: any(KEY_GROUPS.left),
      right: any(KEY_GROUPS.right),
      mouse: this.mouse,
    };
  }

  dispose(): void {
    if (this.touchTimer) clearTimeout(this.touchTimer);
    this.abort.abort();
  }
}
