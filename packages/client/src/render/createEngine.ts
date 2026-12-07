/**
 * Arranque del motor 3D a prueba de navegadores quisquillosos. Si el navegador no da WebGL 2 (gráfica en la lista negra,
 * WebGL bloqueado tras varios fallos de la GPU, aceleración por hardware apagada...), se prueba WebGL 1 y, por último,
 * aceptando una GPU lenta o por software. Si nada funciona se lanza `WebGLUnavailableError`, con un texto en español
 * que dice qué hacer (lo enseña main.ts con un botón para reintentar).
 *
 * Todos los intentos sueltan el contexto al desechar el motor (`loseContextOnDispose`): si no, cada retrato de la
 * ficha dejaba un contexto vivo y, al pasar del límite del navegador (bajo en los teléfonos), este mataba el más
 * viejo, que es el de la partida (lienzo en blanco a mitad de partida).
 */
import { Engine } from '@babylonjs/core/Engines/engine';
import type { EngineOptions } from '@babylonjs/core/Engines/thinEngine';

/** Intentos, del mejor al más tolerante. */
export const ENGINE_ATTEMPTS: ReadonlyArray<{ label: string; options: EngineOptions }> = [
  {
    label: 'WebGL 2',
    options: { preserveDrawingBuffer: false, stencil: false, loseContextOnDispose: true },
  },
  {
    label: 'WebGL 1',
    options: {
      preserveDrawingBuffer: false,
      stencil: false,
      loseContextOnDispose: true,
      disableWebGL2Support: true,
    },
  },
  {
    label: 'WebGL 1 sin exigencias',
    options: {
      preserveDrawingBuffer: false,
      stencil: false,
      loseContextOnDispose: true,
      disableWebGL2Support: true,
      failIfMajorPerformanceCaveat: false,
      powerPreference: 'low-power',
      antialias: false,
    },
  },
];

export class WebGLUnavailableError extends Error {
  constructor(readonly attempts: string[]) {
    super(WEBGL_HELP);
    this.name = 'WebGLUnavailableError';
  }
}

/** Qué hacer cuando el navegador no deja usar WebGL. */
export const WEBGL_HELP =
  'Tu navegador no deja usar los gráficos 3D (WebGL), que el juego necesita. Prueba, en este orden: ' +
  '1) cierra el navegador del todo y vuelve a abrirlo (si la tarjeta gráfica falló varias veces, lo bloquea hasta reiniciarlo); ' +
  '2) activa la aceleración por hardware (Chrome o Edge: Configuración › Sistema › «Usar aceleración gráfica cuando esté disponible») y reinicia el navegador; ' +
  '3) actualiza el controlador de la tarjeta gráfica; ' +
  '4) en Chrome, mira chrome://gpu: «WebGL» debe decir «Hardware accelerated».';

/**
 * En el teléfono: tras un fallo de la tarjeta gráfica, Chrome bloquea el 3D de la página un rato (recargar no basta).
 */
export const WEBGL_PHONE_HELP =
  'El teléfono reinició su tarjeta gráfica y el navegador bloqueó los gráficos 3D de esta página por un rato. ' +
  'Cierra el navegador del todo (quítalo también de las apps recientes) y vuelve a abrir el juego. Si sigue igual, ' +
  'reinicia el teléfono. Mientras tanto, esta pantalla vuelve a probar sola cada pocos segundos.';

/** ¿Deja el navegador crear ahora un contexto WebGL? Lo suelta enseguida. */
export function webglAvailable(doc: Document): boolean {
  try {
    const canvas = doc.createElement('canvas');
    const gl = (canvas.getContext('webgl2') ??
      canvas.getContext('webgl')) as WebGLRenderingContext | null;
    if (!gl) return false;
    gl.getExtension('WEBGL_lose_context')?.loseContext();
    return true;
  } catch {
    return false;
  }
}

/**
 * Prueba `make` con cada juego de opciones hasta que uno funcione. `make` es el constructor del motor (en las pruebas,
 * uno de mentira). Devuelve el motor y qué intento sirvió.
 */
export function createWithFallback<T>(
  make: (options: EngineOptions) => T,
  attempts = ENGINE_ATTEMPTS,
): { engine: T; label: string } {
  const failed: string[] = [];
  for (const a of attempts) {
    try {
      return { engine: make(a.options), label: a.label };
    } catch (e) {
      failed.push(`${a.label}: ${(e as Error).message}`);
    }
  }
  throw new WebGLUnavailableError(failed);
}

/** El motor del juego (o de un retrato) en este lienzo, con los intentos de `ENGINE_ATTEMPTS`. */
export function createEngine(canvas: HTMLCanvasElement): Engine {
  const { engine, label } = createWithFallback((o) => new Engine(canvas, true, o));
  if (label !== ENGINE_ATTEMPTS[0]!.label) console.warn(`Motor 3D en modo «${label}».`);
  return engine;
}
