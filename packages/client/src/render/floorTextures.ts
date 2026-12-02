/**
 * Texturas del terreno hechas en código: píxeles RGBA de un tile (se repiten sin costuras de un tile al siguiente).
 * Son funciones puras (sin canvas ni Babylon) para poder probarlas; terrainView las sube a la GPU.
 * Los grises se multiplican por el color de cada tile, así que una misma textura vale para todos los jugadores.
 */

/** Tamaño en píxeles de cada textura (cuadrada). */
export const TEXTURE_SIZE = 128;

/** Ruido determinista en [0, 1) por celda entera: el mismo dibujo en cada carga, sin Math.random. */
function hash(x: number, y: number, seed: number): number {
  let h = (x * 374761393 + y * 668265263 + seed * 2147483647) | 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  h ^= h >>> 16;
  return (h >>> 0) / 4294967296;
}

/** Ruido de valor suave que se repite cada `period` celdas (para que el tile case con el de al lado). */
function valueNoise(x: number, y: number, period: number, seed: number): number {
  const x0 = Math.floor(x);
  const y0 = Math.floor(y);
  const fx = x - x0;
  const fy = y - y0;
  const sx = fx * fx * (3 - 2 * fx);
  const sy = fy * fy * (3 - 2 * fy);
  const w = (v: number) => ((v % period) + period) % period;
  const a = hash(w(x0), w(y0), seed);
  const b = hash(w(x0 + 1), w(y0), seed);
  const c = hash(w(x0), w(y0 + 1), seed);
  const d = hash(w(x0 + 1), w(y0 + 1), seed);
  return a + (b - a) * sx + (c - a) * sy + (a - b - c + d) * sx * sy;
}

/** Ruido en varias escalas, repetible en el tamaño del tile. Devuelve [0, 1]. */
function fbm(px: number, py: number, size: number, cells: number, seed: number): number {
  let sum = 0;
  let amp = 0.5;
  let norm = 0;
  let c = cells;
  for (let o = 0; o < 3; o++) {
    sum += amp * valueNoise((px / size) * c, (py / size) * c, c, seed + o * 17);
    norm += amp;
    amp *= 0.5;
    c *= 2;
  }
  return sum / norm;
}

const clamp01 = (v: number) => (v < 0 ? 0 : v > 1 ? 1 : v);

function put(out: Uint8Array, i: number, r: number, g: number, b: number, a = 1): void {
  out[i * 4] = Math.round(clamp01(r) * 255);
  out[i * 4 + 1] = Math.round(clamp01(g) * 255);
  out[i * 4 + 2] = Math.round(clamp01(b) * 255);
  out[i * 4 + 3] = Math.round(clamp01(a) * 255);
}

/** Filas de ladrillos por tile y ladrillos por fila (aparejo a soga: cada fila impar desplazada medio ladrillo). */
export const BRICK_ROWS = 4;
export const BRICKS_PER_ROW = 2;

/** Dónde cae un píxel en el aparejo: fila, ladrillo y distancia (en píxeles) al borde de su ladrillo. */
function brickAt(x: number, y: number, size: number) {
  const rowH = size / BRICK_ROWS;
  const brickW = size / BRICKS_PER_ROW;
  const row = Math.min(BRICK_ROWS - 1, Math.floor(y / rowH));
  const offset = row % 2 === 1 ? brickW / 2 : 0;
  const bx = (x + offset) % size;
  const col = Math.floor(bx / brickW);
  const lx = bx - col * brickW;
  const ly = y - row * rowH;
  return { row, col, lx, ly, rowH, brickW };
}

/**
 * Ladrillos (fila, ladrillo) que llevan el color del dueño: uno que otro, enteros (ninguno partido por el borde del
 * tile) y en diagonal, para que de un tile al siguiente no formen líneas.
 */
const OWNER_BRICKS: ReadonlyArray<readonly [number, number]> = [
  [0, 1],
  [2, 0],
];

/** ¿Es este píxel parte de uno de los ladrillos del color del dueño? */
export function isOwnerBrick(x: number, y: number, size = TEXTURE_SIZE): boolean {
  const b = brickAt(x, y, size);
  // Solo la cara del ladrillo: el mortero alrededor sigue siendo gris.
  const mortar = Math.max(2, Math.round(size / 48));
  const edge = Math.min(b.lx, b.brickW - b.lx, b.ly, b.rowH - b.ly);
  return edge >= mortar && OWNER_BRICKS.some(([row, col]) => b.row === row && b.col === col);
}

/**
 * Losas de piedra en aparejo a soga: cada losa con su tono, bisel claro arriba y oscuro abajo, juntas de mortero
 * y algo de grano. Gris claro (media ~0,8) para que el color del tile mande.
 */
export function stoneBrickPixels(size = TEXTURE_SIZE): Uint8Array {
  const out = new Uint8Array(size * size * 4);
  const mortar = Math.max(2, Math.round(size / 48));
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const { row, col, lx, ly, rowH, brickW } = brickAt(x, y, size);
      // Distancia al borde de la losa, en píxeles.
      const edge = Math.min(lx, brickW - lx, ly, rowH - ly);
      const grain = fbm(x, y, size, 8, 3);
      const i = y * size + x;
      if (edge < mortar) {
        const m = 0.3 + grain * 0.12;
        put(out, i, m, m, m * 0.97);
        continue;
      }
      // Tono propio de cada losa (la misma en cada tile: el aparejo cuadra con el vecino).
      const tone = 0.74 + hash(col, row, 11) * 0.2;
      // Bisel: luz por arriba a la izquierda, sombra abajo a la derecha.
      const bevel = mortar * 2.2;
      let shade = 0;
      if (ly - mortar < bevel) shade += 0.1 * (1 - (ly - mortar) / bevel);
      if (lx - mortar < bevel) shade += 0.05 * (1 - (lx - mortar) / bevel);
      if (rowH - ly - mortar < bevel) shade -= 0.14 * (1 - (rowH - ly - mortar) / bevel);
      if (brickW - lx - mortar < bevel) shade -= 0.07 * (1 - (brickW - lx - mortar) / bevel);
      // Desgaste: manchas suaves y alguna picadura.
      const wear = (fbm(x, y, size, 4, 7) - 0.5) * 0.16;
      const pit = hash(x, y, 5) > 0.985 ? -0.12 : 0;
      const v = tone + shade + wear + (grain - 0.5) * 0.1 + pit;
      put(out, i, v, v * 0.99, v * 0.96);
    }
  }
  return out;
}

/**
 * Ladrillos del dueño sobre el suelo reclamado: uno que otro ladrillo, con el mismo relieve que las losas (algo más
 * claro) y opaco; el resto, transparente. El color del jugador lo pone cada tile.
 */
export function claimMarkPixels(size = TEXTURE_SIZE): Uint8Array {
  const bricks = stoneBrickPixels(size);
  const out = new Uint8Array(size * size * 4);
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const i = y * size + x;
      if (!isOwnerBrick(x, y, size)) continue;
      const v = Math.min(1, ((bricks[i * 4] as number) / 255) * 1.12);
      put(out, i, v, v, v, 1);
    }
  }
  return out;
}

/** Roca o tierra en bruto para los muros: vetas y grietas de ruido, sin juntas. */
export function roughStonePixels(size = TEXTURE_SIZE): Uint8Array {
  const out = new Uint8Array(size * size * 4);
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const n = fbm(x, y, size, 4, 21);
      const fine = fbm(x, y, size, 16, 23);
      // Bloques fracturados: cada celda es una cara de roca con su tono, clara arriba a la izquierda (de donde viene
      // la luz) y oscura abajo a la derecha, con juntas hundidas entre bloques.
      const w = worley(x + 0.5, y + 0.5, size, 3, 31);
      const cs = size / 3;
      const bevel = (-(x + 0.5 - w.cx) - (y + 0.5 - w.cy)) / cs;
      const tone = (hash(w.id, 2, 33) - 0.5) * 0.12;
      const joint = w.f2 - w.f1 < 0.06 ? -0.22 * (1 - (w.f2 - w.f1) / 0.06) : 0;
      // Estratos: bandas finas y onduladas, apenas marcadas.
      const strata = Math.sin((y + (n - 0.5) * 18) * ((Math.PI * 2 * 6) / size)) * 0.035;
      // Grietas: donde el ruido cruza 0,5 hay una línea oscura.
      const crack = Math.abs(fbm(x, y, size, 3, 29) - 0.5) < 0.014 ? -0.16 : 0;
      const v =
        0.64 + (n - 0.5) * 0.22 + (fine - 0.5) * 0.14 + bevel * 0.1 + tone + joint + strata + crack;
      put(out, y * size + x, v, v * 0.98, v * 0.95);
    }
  }
  return out;
}

/**
 * Celdas de Worley que se repiten en el tile: para cada píxel, la distancia al centro de celda más cercano (f1), al
 * segundo (f2) y el id de su celda. Sirve para terrones (celdas) y grietas (donde f2 − f1 es pequeño).
 */
function worley(px: number, py: number, size: number, cells: number, seed: number) {
  const cs = size / cells;
  const gx = Math.floor(px / cs);
  const gy = Math.floor(py / cs);
  let f1 = Infinity;
  let f2 = Infinity;
  let id = 0;
  let cx = 0;
  let cy = 0;
  for (let dy = -1; dy <= 1; dy++)
    for (let dx = -1; dx <= 1; dx++) {
      const ix = gx + dx;
      const iy = gy + dy;
      const wx = ((ix % cells) + cells) % cells;
      const wy = ((iy % cells) + cells) % cells;
      const ox = (ix + 0.15 + hash(wx, wy, seed) * 0.7) * cs;
      const oy = (iy + 0.15 + hash(wx, wy, seed + 1) * 0.7) * cs;
      const d = Math.hypot(px - ox, py - oy);
      if (d < f1) {
        f2 = f1;
        f1 = d;
        id = wy * cells + wx;
        cx = ox;
        cy = oy;
      } else if (d < f2) f2 = d;
    }
  return { f1: f1 / cs, f2: f2 / cs, id, cx, cy };
}

/**
 * Tierra: terrones de distinto tono con luz por arriba y sombra por abajo, grietas oscuras entre ellos, grano fino,
 * piedrecitas y alguna raíz. `relief` (0 a 1) marca cuánto se notan los terrones (los muros más; el suelo menos).
 */
function soilPixels(size: number, cells: number, relief: number, seed: number): Uint8Array {
  const out = new Uint8Array(size * size * 4);
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const px = x + 0.5;
      const py = y + 0.5;
      const big = fbm(x, y, size, 3, seed);
      const mid = fbm(x, y, size, 9, seed + 3);
      const grain = hash(x, y, seed + 5);
      const w = worley(px, py, size, cells, seed + 7);
      // Tono propio de cada terrón y relieve: claro hacia arriba a la izquierda, oscuro abajo a la derecha.
      const clod = (hash(w.id, 0, seed + 11) - 0.5) * 0.16;
      const cs = size / cells;
      const lit = (w.cx - px + (w.cy - py)) / (cs * 1.4);
      const dome = (1 - Math.min(1, w.f1 * 1.6)) * 0.08;
      // Grietas entre terrones.
      const gap = w.f2 - w.f1;
      const crack = gap < 0.08 ? -0.3 * (1 - gap / 0.08) : 0;
      // Piedrecitas: unas pocas manchas claras y frías, con borde oscuro.
      const pw = worley(px, py, size, cells * 2, seed + 13);
      let pebble = 0;
      let cold = 0;
      if (hash(pw.id, 1, seed + 17) > 0.82) {
        const r = 0.18 + hash(pw.id, 2, seed + 17) * 0.12;
        if (pw.f1 < r) {
          pebble = 0.16 - (pw.f1 / r) * 0.1;
          cold = 0.12;
        } else if (pw.f1 < r + 0.06) pebble = -0.12;
      }
      // Raíces: líneas finas y oscuras donde un ruido cruza un valor.
      const rootN = fbm(x, y, size, 5, seed + 19);
      const root = Math.abs(rootN - 0.52) < 0.008 && big > 0.5 ? -0.16 : 0;
      const v =
        0.7 +
        (big - 0.5) * 0.34 +
        (mid - 0.5) * 0.16 +
        (grain - 0.5) * 0.09 +
        relief * (clod + lit * 0.07 + dome) +
        relief * crack +
        pebble +
        root;
      // Las piedras tiran a gris (menos rojo); la tierra, a cálido.
      put(
        out,
        y * size + x,
        v * (1 - cold * 0.6),
        v * (0.97 - cold * 0.1),
        v * (0.9 + cold * 0.25),
      );
    }
  }
  return out;
}

/** Muros de tierra: terrones marcados, grietas y piedras. */
export function earthPixels(size = TEXTURE_SIZE): Uint8Array {
  return soilPixels(size, 7, 1, 61);
}

/** Suelo de tierra sin reclamar: terrones más planos y más pequeños, grano y guijarros. */
export function dirtPixels(size = TEXTURE_SIZE): Uint8Array {
  return soilPixels(size, 11, 0.55, 41);
}

/** Brillo medio de una textura (canal rojo, 0 a 1): sirve para comprobar que no oscurece de más el color del tile. */
/**
 * Líquido (agua o lava; el color lo pone el tile): ondas suaves y una red de vetas claras como reflejos o costras que
 * se repite sin costuras. Se desliza despacio en el juego para que parezca que fluye.
 */
export function liquidPixels(size = TEXTURE_SIZE): Uint8Array {
  const out = new Uint8Array(size * size * 4);
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const w = worley(x + 0.5, y + 0.5, size, 5, 41);
      const swell = fbm(x, y, size, 3, 43);
      const vein = Math.max(0, 1 - (w.f2 - w.f1) / 0.12);
      const v = 0.7 + (swell - 0.5) * 0.25 + vein * 0.3 - w.f1 * 0.08;
      put(out, y * size + x, v, v, v);
    }
  }
  return out;
}

/**
 * Veta (oro o diamante; el color lo pone el tile): roca oscura con grietas y pepitas o cristales claros con un punto de
 * brillo, para que la veta se distinga de la roca a simple vista.
 */
export function veinPixels(size = TEXTURE_SIZE): Uint8Array {
  const out = new Uint8Array(size * size * 4);
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const rock = 0.5 + (fbm(x, y, size, 4, 51) - 0.5) * 0.3;
      const w = worley(x + 0.5, y + 0.5, size, 6, 53);
      // Solo algunas celdas tienen pepita (según su id), redonda y con el centro más claro.
      const nugget = hash(w.id, 0, 57) < 0.55 && w.f1 < 0.32;
      const crack = w.f2 - w.f1 < 0.05 ? -0.12 : 0;
      const v = nugget ? 0.95 + (0.32 - w.f1) * 0.15 : rock + crack;
      put(out, y * size + x, Math.min(1, v), Math.min(1, v), Math.min(1, v));
    }
  }
  return out;
}

/**
 * Cristal (diamante; el color lo pone el tile): facetas planas de distinto brillo, como caras talladas que reciben la
 * luz cada una a su manera, con aristas claras entre ellas y algún destello. Distinto de las pepitas del oro.
 */
export function crystalPixels(size = TEXTURE_SIZE): Uint8Array {
  const out = new Uint8Array(size * size * 4);
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const px = x + 0.5;
      const py = y + 0.5;
      const w = worley(px, py, size, 4, 61);
      // Cada faceta inclina su luz según la dirección a su centro: medio claro, medio oscuro, como un tallado.
      const dx = px - w.cx;
      const dy = py - w.cy;
      const facet = hash(w.id, 1, 63);
      const tilt = (dx * Math.cos(facet * 6.28) + dy * Math.sin(facet * 6.28)) / (size / 4);
      let v = 0.62 + facet * 0.22 + tilt * 0.12;
      // Aristas brillantes entre facetas.
      if (w.f2 - w.f1 < 0.04) v = 0.98;
      // Destellos: una pequeña cruz de luz en algunas facetas.
      if (facet > 0.7 && (Math.abs(dx) < 0.8 || Math.abs(dy) < 0.8) && Math.hypot(dx, dy) < 4)
        v = 1;
      v = Math.max(0.35, Math.min(1, v));
      put(out, y * size + x, v, v, v);
    }
  }
  return out;
}

export function meanLevel(px: Uint8Array): number {
  let sum = 0;
  for (let i = 0; i < px.length; i += 4) sum += px[i] as number;
  return sum / (px.length / 4) / 255;
}

/**
 * Obsidiana (roca que no se puede excavar): caras de vidrio volcánico con un degradado liso cada una, filos claros
 * donde se juntan (fractura concoidea) y vetas finas más oscuras, que son las que brillan (ver `obsidianGlowPixels`).
 */
export function obsidianPixels(size = TEXTURE_SIZE): Uint8Array {
  const out = new Uint8Array(size * size * 4);
  const cs = size / 4;
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const w = worley(x + 0.5, y + 0.5, size, 4, 71);
      // Cada cara, inclinada a su manera: un degradado liso, como un plano de vidrio.
      const a = hash(w.id, 5, 73) * Math.PI * 2;
      const slope = (Math.cos(a) * (x + 0.5 - w.cx) + Math.sin(a) * (y + 0.5 - w.cy)) / cs;
      const edge = w.f2 - w.f1;
      const ridge = edge < 2.2 ? 0.16 * (1 - edge / 2.2) : 0;
      const vein = obsidianVein(x, y, size);
      const v = 0.66 + slope * 0.16 + (hash(w.id, 6, 74) - 0.5) * 0.1 + ridge - vein * 0.2;
      put(out, y * size + x, v, v * 0.97, v * 1.03);
    }
  }
  return out;
}

/** Intensidad de las vetas de la obsidiana en un píxel (0 a 1): líneas finas donde el ruido cruza 0,5. */
function obsidianVein(x: number, y: number, size: number): number {
  const d = Math.abs(fbm(x, y, size, 3, 77) - 0.5);
  const d2 = Math.abs(fbm(x, y, size, 5, 79) - 0.5);
  const line = (dist: number, width: number) => (dist < width ? 1 - dist / width : 0);
  return Math.max(line(d, 0.05), 0.7 * line(d2, 0.032));
}

/** Brillo propio de la obsidiana: negro salvo las vetas, en morado, con un halo suave alrededor. */
export function obsidianGlowPixels(size = TEXTURE_SIZE): Uint8Array {
  const out = new Uint8Array(size * size * 4);
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const v = obsidianVein(x, y, size);
      // Halo: el brillo se apaga despacio hacia los lados de la veta.
      const d = Math.abs(fbm(x, y, size, 3, 77) - 0.5);
      const halo = d < 0.13 ? 0.3 * (1 - d / 0.13) ** 2 : 0;
      const k = Math.min(1, Math.max(v ** 1.5, halo));
      put(out, y * size + x, k * 0.7, k * 0.32, k * 1, 1);
    }
  }
  return out;
}
