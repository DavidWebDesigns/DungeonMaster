/** Cálculos puros del retrato del panel de criatura: encuadre de la cara y animación de reposo. */

/** Cómo colocar la cámara del retrato para la parte alta de un modelo que va de `minY` a `maxY` (en su origen). */
export function portraitFraming(
  minY: number,
  maxY: number,
  fovRadians: number,
): { targetY: number; distance: number } {
  const h = Math.max(1e-3, maxY - minY);
  // Se encuadra el 55 % de arriba (la cabeza y los hombros), centrado algo por encima de la mitad de esa franja.
  const span = h * 0.55;
  const targetY = maxY - span * 0.48;
  const distance = span / (2 * Math.tan(fovRadians / 2)) + h * 0.12;
  return { targetY, distance };
}

/**
 * Animación de reposo a lo largo del tiempo: respira (se estira un poco), se balancea y gira la cabeza de un lado a otro
 * despacio. `seed` desfasa a cada criatura para que no se muevan todas igual.
 */
export function idlePose(
  timeSeconds: number,
  seed = 0,
): { yaw: number; breathe: number; bob: number; tilt: number } {
  const t = timeSeconds + seed * 0.37;
  return {
    yaw: Math.sin(t * 0.55) * 0.32,
    breathe: 1 + Math.sin(t * 2.1) * 0.025,
    bob: Math.sin(t * 2.1 + 0.6) * 0.012,
    tilt: Math.sin(t * 0.9) * 0.05,
  };
}
