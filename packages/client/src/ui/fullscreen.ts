/**
 * Pantalla completa (ajustes): esconde las barras del navegador. Usa la API del navegador (con el prefijo `webkit` de
 * Safari); donde no existe (Safari del iPhone) el botón no sale. Solo aspecto: nada de la partida.
 */

/** Lo mínimo del documento que se usa (las pruebas pasan uno de mentira). */
export interface FullscreenDoc {
  fullscreenElement?: Element | null;
  webkitFullscreenElement?: Element | null;
  fullscreenEnabled?: boolean;
  webkitFullscreenEnabled?: boolean;
  exitFullscreen?: () => Promise<void>;
  webkitExitFullscreen?: () => void;
  documentElement: {
    requestFullscreen?: (o?: FullscreenOptions) => Promise<void>;
    webkitRequestFullscreen?: () => void;
  };
}

/** ¿Deja el navegador poner la página en pantalla completa? */
export function fullscreenSupported(doc: FullscreenDoc): boolean {
  return !!(doc.fullscreenEnabled ?? doc.webkitFullscreenEnabled);
}

/** ¿Está ahora en pantalla completa? */
export function isFullscreen(doc: FullscreenDoc): boolean {
  return !!(doc.fullscreenElement ?? doc.webkitFullscreenElement);
}

/** Entra en pantalla completa si no lo está, o sale si ya lo está. Si el navegador lo rechaza, no pasa nada. */
export async function toggleFullscreen(doc: FullscreenDoc): Promise<void> {
  try {
    if (isFullscreen(doc)) {
      if (doc.exitFullscreen) await doc.exitFullscreen();
      else doc.webkitExitFullscreen?.();
    } else {
      const el = doc.documentElement;
      if (el.requestFullscreen) await el.requestFullscreen({ navigationUI: 'hide' });
      else el.webkitRequestFullscreen?.();
    }
  } catch {
    // Rechazado (sin gesto del usuario o bloqueado): se queda como estaba.
  }
}
