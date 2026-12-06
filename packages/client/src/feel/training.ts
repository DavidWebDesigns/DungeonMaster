/**
 * Entrenar se ve: en la Sala de entrenamiento cada criatura se pone de cara al muñeco más cercano y cada puñetazo lo
 * hace cabecear (se inclina hacia atrás y vuelve oscilando); en el Foso de combate las criaturas pelean por parejas,
 * golpe a golpe por turnos, y el compañero encaja cada golpe. Solo dibujo: la simulación no sabe de muñecos ni de
 * parejas.
 */

/** Ritmo de los puñetazos al entrenar (radianes por segundo; igual que `limbPose` y `activityPose`, caso `train`). */
export const TRAIN_PUNCH_SPEED = 6;

/**
 * Puñetazos entre `from` (sin incluir) y `to` (incluido) con la fase `phase` de sus brazos: uno con cada brazo por
 * vuelta, cuando el brazo derecho (`sin = 1`) o el izquierdo (`sin = −1`) llegan al final.
 */
export function trainPunchesBetween(from: number, to: number, phase: number): number {
  if (to <= from) return 0;
  const n = (t: number) => Math.floor((t * TRAIN_PUNCH_SPEED + phase - Math.PI / 2) / Math.PI);
  return n(to) - n(from);
}

/** Segundos que tarda el muñeco en quedarse quieto tras un golpe. */
export const DUMMY_SETTLE_SECONDS = 1.4;

/** Inclinación del muñeco (radianes, alejándose del golpe) `age` segundos después: salta atrás y oscila amortiguado. */
export function dummyWobble(age: number): number {
  if (age < 0 || age >= DUMMY_SETTLE_SECONDS) return 0;
  // El envolvente llega a cero justo al final para que no salte al dejar de dibujarse.
  const fade = 1 - age / DUMMY_SETTLE_SECONDS;
  return 0.32 * Math.exp(-age * 3) * fade * Math.sin(age * 13 + 0.25);
}

/**
 * Giro del muñeco en su espacio (`x` hacia su delante, `z` hacia su derecha, como `rotation` de Babylon) para
 * inclinarlo `angle` hacia la dirección del mundo (`dx`, `dz`), siendo `yaw` su giro en y.
 */
export function tiltToward(
  angle: number,
  yaw: number,
  dx: number,
  dz: number,
): { x: number; z: number } {
  const len = Math.hypot(dx, dz);
  if (len < 1e-6) return { x: 0, z: 0 };
  const fwd = (dx * Math.sin(yaw) + dz * Math.cos(yaw)) / len;
  const right = (dx * Math.cos(yaw) - dz * Math.sin(yaw)) / len;
  // Un giro positivo en z echa la cabeza hacia la izquierda: hacia la derecha va en negativo.
  return { x: angle * fwd, z: -angle * right };
}

/** Parejas del Foso: por orden de id, de dos en dos; la que sobra entrena sola (sin pareja). */
export function sparPairs(ids: readonly number[]): Map<number, number> {
  const sorted = [...ids].sort((a, b) => a - b);
  const out = new Map<number, number>();
  for (let i = 0; i + 1 < sorted.length; i += 2) {
    out.set(sorted[i]!, sorted[i + 1]!);
    out.set(sorted[i + 1]!, sorted[i]!);
  }
  return out;
}

/** Segundos entre dos golpes de la misma criatura en el Foso; los de la pareja van a medias (por turnos). */
export const SPAR_PERIOD = 1.7;

/**
 * Edad del golpe en curso de una criatura del Foso en el instante `t`: el de menor id de la pareja empieza en 0 y el
 * otro, medio periodo después.
 */
export function sparAge(t: number, id: number, partner: number): number {
  const offset = id < partner ? 0 : SPAR_PERIOD / 2;
  const u = (t + offset) / SPAR_PERIOD;
  return (u - Math.floor(u)) * SPAR_PERIOD;
}

/** ¿Cae el golpe (su instante de impacto `impact`, en segundos desde que empieza) entre `from` y `to`? */
export function sparImpactBetween(
  from: number,
  to: number,
  id: number,
  partner: number,
  impact: number,
): boolean {
  if (to <= from) return false;
  const offset = id < partner ? 0 : SPAR_PERIOD / 2;
  const n = (t: number) => Math.floor((t + offset - impact) / SPAR_PERIOD);
  return n(to) > n(from);
}
