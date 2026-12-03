/**
 * Botones en pantalla del modo teléfono (solo se ven con `html.mobile`): girar la cámara, pausa y volver al Corazón y,
 * poseyendo una criatura, una cruceta para andar y girar. Hacen lo mismo que las teclas: no tienen lógica propia.
 */

interface PadKey {
  label: string;
  title: string;
  key: string;
  /** Se mantiene pulsada mientras el dedo esté encima (andar), en vez de pulsarse una vez. */
  hold?: boolean;
  cls?: string;
}

const CAMERA_KEYS: readonly PadKey[] = [
  { label: '♥', title: 'Ir al Corazón', key: ' ' },
  { label: '⟲', title: 'Girar la cámara a la izquierda', key: 'z' },
  { label: '⟳', title: 'Girar la cámara a la derecha', key: 'x' },
  { label: '⏸', title: 'Pausa', key: 'p' },
];

const WALK_KEYS: readonly PadKey[] = [
  { label: '▲', title: 'Avanzar', key: 'w', hold: true, cls: 'up' },
  { label: '◀', title: 'Girar a la izquierda', key: 'a', hold: true, cls: 'left' },
  { label: '▶', title: 'Girar a la derecha', key: 'd', hold: true, cls: 'right' },
  { label: '▼', title: 'Retroceder', key: 's', hold: true, cls: 'down' },
];

export interface MobilePad {
  /** Muestra la cruceta de andar (poseyendo) o los botones de cámara. */
  setPossessing(on: boolean): void;
}

export function buildMobilePad(
  host: HTMLElement,
  press: (key: string) => void,
  hold: (key: string, on: boolean) => void,
): MobilePad {
  const make = (cls: string, keys: readonly PadKey[]): HTMLElement => {
    const pad = document.createElement('div');
    pad.className = `mobilepad ${cls}`;
    for (const k of keys) {
      const b = document.createElement('button');
      b.className = `padbtn${k.cls ? ` ${k.cls}` : ''}`;
      b.textContent = k.label;
      b.title = k.title;
      b.setAttribute('aria-label', k.title);
      if (k.hold) {
        const off = (): void => hold(k.key, false);
        b.addEventListener('pointerdown', (e) => {
          e.preventDefault();
          b.setPointerCapture(e.pointerId);
          hold(k.key, true);
        });
        b.addEventListener('pointerup', off);
        b.addEventListener('pointercancel', off);
        b.addEventListener('lostpointercapture', off);
      } else b.addEventListener('click', () => press(k.key));
      pad.appendChild(b);
    }
    host.appendChild(pad);
    return pad;
  };
  const camera = make('camera', CAMERA_KEYS);
  const walk = make('walk', WALK_KEYS);
  walk.hidden = true;
  let possessing = false;
  return {
    setPossessing(on) {
      if (on === possessing) return;
      possessing = on;
      camera.hidden = on;
      walk.hidden = !on;
      // Al salir de la posesión no puede quedar ninguna tecla de andar pulsada.
      if (!on) for (const k of WALK_KEYS) hold(k.key, false);
    },
  };
}
