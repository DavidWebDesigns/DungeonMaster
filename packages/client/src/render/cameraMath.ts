/**
 * Cámara isométrica ortográfica: matemática pura (sin Babylon), para poder probarla.
 *
 * Mundo de dibujo (sistema de mano derecha): x = columna del tile, z = fila del tile, y = altura.
 * El tile (tx, ty) ocupa x en [tx, tx+1] y z en [ty, ty+1]; el suelo está en y = 0 y los muros miden `wallHeight`.
 */
import type { Point } from '@dm/shared';
import { WALL_GROWTH } from './scale';

/** Constantes visuales de la cámara (no son números de juego). */
export const ISO = {
  /** Ángulo de elevación sobre el suelo (isométrico verdadero ≈ 35,264°). */
  elevationDeg: 35.264,
  /** Giro base: la cámara mira en diagonal, y cada paso de rotación suma 90°. */
  baseYawDeg: 45,
  /** Semialtura visible, en tiles: menos = más cerca. (Con los tiles más grandes: 4, 40 y 11 divididos entre 2,52.) */
  minZoom: 1.59,
  maxZoom: 15.65,
  defaultZoom: 4.32,
  /** Distancia de la cámara al punto de mira; en ortográfica solo evita recortes. */
  distance: 120,
  /** Cuánto se sube el Corazón al centrarlo, como fracción de la semialtura visible (la botonera tapa abajo). */
  hudShift: 0.3,
  /** Altura de un muro de tierra o roca. */
  wallHeight: WALL_GROWTH,
  /** Altura del bloque más alto que se dibuja (la roca maciza): desde ahí se busca qué toca el rayo. */
  maxBlockHeight: 1.6 * WALL_GROWTH,
} as const;

export interface CameraState {
  /** Punto de mira sobre el suelo, en coordenadas de mundo. */
  targetX: number;
  targetZ: number;
  /** Pasos de 90° (0 a 3). */
  rotation: number;
  /** Semialtura visible en tiles. */
  zoom: number;
  /** Ancho / alto de la pantalla. */
  aspect: number;
}

export type Vec3 = readonly [number, number, number];

const rad = (deg: number) => (deg * Math.PI) / 180;
const norm = (v: Vec3): Vec3 => {
  const l = Math.sqrt(v[0] * v[0] + v[1] * v[1] + v[2] * v[2]);
  return [v[0] / l, v[1] / l, v[2] / l];
};
const cross = (a: Vec3, b: Vec3): Vec3 => [
  a[1] * b[2] - a[2] * b[1],
  a[2] * b[0] - a[0] * b[2],
  a[0] * b[1] - a[1] * b[0],
];

export function yawOf(rotation: number): number {
  return rad(ISO.baseYawDeg + 90 * rotation);
}

/** Ejes de la cámara: hacia dónde mira, qué es "derecha" y qué es "arriba" en pantalla. */
export function cameraBasis(rotation: number): { forward: Vec3; right: Vec3; up: Vec3 } {
  const a = yawOf(rotation);
  const e = rad(ISO.elevationDeg);
  const offset: Vec3 = [Math.cos(e) * Math.sin(a), Math.sin(e), Math.cos(e) * Math.cos(a)];
  const forward = norm([-offset[0], -offset[1], -offset[2]]);
  const right: Vec3 = [Math.cos(a), 0, -Math.sin(a)];
  const up = cross(right, forward);
  return { forward, right, up };
}

/** Posición de la cámara y su punto de mira (para colocar la cámara real del motor). */
export function cameraPose(cam: CameraState): { position: Vec3; target: Vec3 } {
  const { forward } = cameraBasis(cam.rotation);
  const target: Vec3 = [cam.targetX, 0, cam.targetZ];
  return {
    target,
    position: [
      target[0] - forward[0] * ISO.distance,
      target[1] - forward[1] * ISO.distance,
      target[2] - forward[2] * ISO.distance,
    ],
  };
}

/** Límites del volumen ortográfico (para fijar orthoLeft/Right/Top/Bottom en el motor). */
export function orthoBounds(cam: CameraState): {
  left: number;
  right: number;
  top: number;
  bottom: number;
} {
  const h = cam.zoom;
  const w = cam.zoom * cam.aspect;
  return { left: -w, right: w, top: h, bottom: -h };
}

/** Rayo paralelo que atraviesa la pantalla en la posición normalizada (nx, ny), cada una en [-1, 1], con y hacia arriba. */
export function rayAt(cam: CameraState, nx: number, ny: number): { origin: Vec3; direction: Vec3 } {
  const { forward, right, up } = cameraBasis(cam.rotation);
  const { position } = cameraPose(cam);
  const sx = nx * cam.zoom * cam.aspect;
  const sy = ny * cam.zoom;
  return {
    direction: forward,
    origin: [
      position[0] + right[0] * sx + up[0] * sy,
      position[1] + right[1] * sx + up[1] * sy,
      position[2] + right[2] * sx + up[2] * sy,
    ],
  };
}

function hitPlane(origin: Vec3, dir: Vec3, y: number): { x: number; z: number } | null {
  if (Math.abs(dir[1]) < 1e-9) return null;
  const t = (y - origin[1]) / dir[1];
  return { x: origin[0] + dir[0] * t, z: origin[2] + dir[2] * t };
}

/** Punto del rayo de la pantalla (`nx`, `ny` de −1 a 1) a la altura `y`: con la cámara ortográfica se ve justo ahí. */
export function pointAtHeight(
  cam: CameraState,
  nx: number,
  ny: number,
  y: number,
): { x: number; z: number } | null {
  const { origin, direction } = rayAt(cam, nx, ny);
  return hitPlane(origin, direction, y);
}

/** Lo que hay bajo un punto de la pantalla. */
export interface TilePick {
  /** El primer tile que toca el rayo: la cara (de arriba o de un lado) de un muro, o el suelo. */
  tile: Point;
  /**
   * Si el rayo tocó `tile` por un lado (la cara de un muro, no su tapa) viniendo de un suelo (altura menor que
   * `FLOOR_MAX`), ese suelo: el que queda justo delante de la cara.
   */
  floorBefore: Point | null;
  /**
   * Si el rayo tocó la tapa de un muro y, siguiendo hasta el suelo, cae en un suelo a 3 tiles o menos: ese suelo, el
   * que el muro (bajado o no) esconde detrás.
   */
  floorBehind: Point | null;
}

/** Por debajo de esta altura un tile es suelo (las salas y el suelo miden menos de 0,5; los muros, 1 o más). */
export const FLOOR_MAX = 0.5;

/**
 * Tile bajo un punto de la pantalla, como se ve: se recorre el rayo tile a tile (de lo más cerca de la cámara a lo más
 * lejos) y se para en el primero cuyo bloque toca, sea por arriba o por un lado. Así, apuntar a la cara de un muro
 * elige ese muro y no el suelo escondido detrás. `heightAt` es la altura dibujada de cada tile.
 */
export function pickTiles(
  cam: CameraState,
  nx: number,
  ny: number,
  heightAt: (tile: Point) => number,
  map: { width: number; height: number },
): TilePick | null {
  const { origin, direction } = rayAt(cam, nx, ny);
  const inMap = (p: Point) => p.x >= 0 && p.y >= 0 && p.x < map.width && p.y < map.height;
  // De la altura del bloque más alto posible hasta el suelo: así no se salta ningún muro.
  const top = hitPlane(origin, direction, ISO.maxBlockHeight);
  const ground = hitPlane(origin, direction, 0);
  if (!top || !ground) return null;
  const dx = ground.x - top.x;
  const dz = ground.z - top.z;
  // La altura del rayo en un punto del recorrido (k de 0 arriba a 1 en el suelo).
  const yAt = (k: number) => ISO.maxBlockHeight * (1 - k);
  let tx = Math.floor(top.x);
  let tz = Math.floor(top.z);
  const gx = Math.floor(ground.x);
  const gz = Math.floor(ground.z);
  const stepX = dx > 0 ? 1 : -1;
  const stepZ = dz > 0 ? 1 : -1;
  const inv = (d: number) => (Math.abs(d) < 1e-12 ? Infinity : 1 / Math.abs(d));
  let nextX = dx > 0 ? (tx + 1 - top.x) * inv(dx) : (top.x - tx) * inv(dx);
  let nextZ = dz > 0 ? (tz + 1 - top.z) * inv(dz) : (top.z - tz) * inv(dz);
  const ddx = inv(dx);
  const ddz = inv(dz);
  let prevFloor: Point | null = null;
  let enter = 0;
  for (let guard = 0; guard < 4096; guard++) {
    const leave = Math.min(nextX, nextZ, 1);
    const t = { x: tx, y: tz };
    if (inMap(t)) {
      const h = heightAt(t);
      // El rayo baja dentro de este tile hasta yAt(leave): si queda por debajo de su tapa, lo toca. Si ya entró por
      // debajo de la tapa, lo tocó por un lado.
      if (yAt(leave) <= h + 1e-9) {
        const side = yAt(enter) < h - 1e-9;
        if (side) return { tile: t, floorBefore: prevFloor, floorBehind: null };
        const g = { x: gx, y: gz };
        const near = Math.max(Math.abs(g.x - t.x), Math.abs(g.y - t.y)) <= 3;
        const hidden = near && inMap(g) && heightAt(g) < FLOOR_MAX ? g : null;
        return { tile: t, floorBefore: null, floorBehind: hidden };
      }
      prevFloor = h < FLOOR_MAX ? t : null;
    } else prevFloor = null;
    enter = leave;
    if (tx === gx && tz === gz) break;
    if (nextX < nextZ) {
      tx += stepX;
      nextX += ddx;
    } else {
      tz += stepZ;
      nextZ += ddz;
    }
  }
  const t = { x: gx, y: gz };
  return inMap(t) ? { tile: t, floorBefore: null, floorBehind: null } : null;
}

/** El tile que se ve bajo un punto de la pantalla (ver `pickTiles`). */
export function pickTile(
  cam: CameraState,
  nx: number,
  ny: number,
  heightAt: (tile: Point) => number,
  map: { width: number; height: number },
): Point | null {
  return pickTiles(cam, nx, ny, heightAt, map)?.tile ?? null;
}

/** Los cuatro puntos del suelo (x, z en tiles) que delimitan lo que se ve en pantalla, para dibujarlo en el minimapa. */
export function groundFootprint(cam: CameraState): Array<{ x: number; z: number }> {
  const out: Array<{ x: number; z: number }> = [];
  for (const [nx, ny] of [
    [-1, 1],
    [1, 1],
    [1, -1],
    [-1, -1],
  ] as const) {
    const { origin, direction } = rayAt(cam, nx, ny);
    const hit = hitPlane(origin, direction, 0);
    if (hit) out.push(hit);
  }
  return out;
}

/** Inversa de `rayAt` para un punto del suelo (o de una altura): posición en pantalla normalizada. */
export function worldToScreen(
  cam: CameraState,
  x: number,
  y: number,
  z: number,
): { nx: number; ny: number } {
  const { right, up } = cameraBasis(cam.rotation);
  const dx = x - cam.targetX;
  const dy = y;
  const dz = z - cam.targetZ;
  return {
    nx: (dx * right[0] + dy * right[1] + dz * right[2]) / (cam.zoom * cam.aspect),
    ny: (dx * up[0] + dy * up[1] + dz * up[2]) / cam.zoom,
  };
}

export function defaultCamera(target: Point, aspect = 16 / 9): CameraState {
  return {
    targetX: target.x + 0.5,
    targetZ: target.y + 0.5,
    rotation: 0,
    zoom: ISO.defaultZoom,
    aspect,
  };
}

/** Gira la cámara un paso de 90° alrededor del punto de mira. */
export function rotateCamera(cam: CameraState, step: 1 | -1): CameraState {
  return { ...cam, rotation: (cam.rotation + step + 4) % 4 };
}

/** Acerca o aleja multiplicando el zoom (factor < 1 acerca), dentro de los límites. */
export function zoomCamera(cam: CameraState, factor: number): CameraState {
  return { ...cam, zoom: Math.max(ISO.minZoom, Math.min(ISO.maxZoom, cam.zoom * factor)) };
}

/** Mueve el punto de mira sobre el suelo: `right` hacia la derecha de la pantalla y `forward` hacia "arriba" en pantalla, en tiles. */
export function panCamera(
  cam: CameraState,
  right: number,
  forward: number,
  map: { width: number; height: number },
): CameraState {
  const b = cameraBasis(cam.rotation);
  const fh = norm([b.forward[0], 0, b.forward[2]]);
  const x = cam.targetX + b.right[0] * right + fh[0] * forward;
  const z = cam.targetZ + b.right[2] * right + fh[2] * forward;
  return {
    ...cam,
    targetX: Math.max(0, Math.min(map.width, x)),
    targetZ: Math.max(0, Math.min(map.height, z)),
  };
}

/**
 * Como `centerOn`, pero deja el tile en la parte alta de la pantalla: la botonera ocupa el 40 % de abajo y, centrado,
 * el Corazón y la base quedaban medio tapados. Sube el tile `ISO.hudShift` de la semialtura visible (hacia donde
 * apunta "abajo" en pantalla, según el giro de la cámara).
 */
export function centerOnAboveHud(cam: CameraState, tile: Point): CameraState {
  const centered = centerOn(cam, tile);
  const { forward } = cameraBasis(cam.rotation);
  const len = Math.hypot(forward[0], forward[2]) || 1;
  // Metros de suelo para subir un `hudShift` de la semialtura en pantalla (la vertical se acorta por sen(elevación)).
  const ground = (ISO.hudShift * cam.zoom) / Math.sin(rad(ISO.elevationDeg));
  return {
    ...centered,
    targetX: centered.targetX - (forward[0] / len) * ground,
    targetZ: centered.targetZ - (forward[2] / len) * ground,
  };
}

/** Centra la cámara en un tile (por ejemplo el Corazón). */
export function centerOn(cam: CameraState, tile: Point): CameraState {
  return { ...cam, targetX: tile.x + 0.5, targetZ: tile.y + 0.5 };
}

/** Zoom con el que la cámara sigue a la criatura seleccionada (cerca, pero sin pegarse del todo). */
export const FOLLOW_ZOOM = ISO.minZoom * 1.2;

/**
 * Un paso de la cámara que sigue a algo en (x, z): el centro y el zoom se acercan a los de destino de forma suave
 * (más rápido cuanto más tiempo pasa), sin pasarse.
 */
export function followCamera(
  cam: CameraState,
  x: number,
  z: number,
  zoom: number,
  dtSeconds: number,
): CameraState {
  const k = 1 - Math.exp(-Math.max(0, dtSeconds) * 6);
  const target = Math.max(ISO.minZoom, Math.min(ISO.maxZoom, zoom));
  return {
    ...cam,
    targetX: cam.targetX + (x - cam.targetX) * k,
    targetZ: cam.targetZ + (z - cam.targetZ) * k,
    zoom: cam.zoom + (target - cam.zoom) * k,
  };
}

/** Campo de visión (radianes) de la cámara en primera persona de la posesión. */
export const FIRST_PERSON_FOV = 1.15;

/**
 * Cámara en primera persona: en los ojos de la criatura (mapa x, y → mundo x, z; `eye` es la altura) mirando hacia su
 * rumbo (adelante = (sen, cos)), un poco hacia abajo para ver el suelo cercano.
 */
export function firstPersonPose(
  x: number,
  y: number,
  eye: number,
  facing: number,
  /** Empujón del golpe propio (`firstPersonKick`): avance en tiles, cabeceo y torsión en radianes. */
  kick: { forward: number; pitch: number; yaw: number } = { forward: 0, pitch: 0, yaw: 0 },
): { position: [number, number, number]; target: [number, number, number] } {
  const f = facing + kick.yaw;
  const fx = Math.sin(f);
  const fz = Math.cos(f);
  // Un poco detrás de la criatura para ver sus brazos y su arma al golpear.
  const back = 0.3 - kick.forward;
  return {
    position: [x - fx * back, eye, y - fz * back],
    target: [x + fx * 2, eye - 0.25 - 2 * Math.tan(kick.pitch), y + fz * 2],
  };
}
