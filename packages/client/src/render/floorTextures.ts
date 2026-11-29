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

/** Filas de ladrillos por tile y ladrillos por fila (aparejo a soga: cada fila desplazada medio ladrillo). */
export const BRICK_ROWS = 4;
export const BRICKS_PER_ROW = 2;

/**
 * Losas de piedra en aparejo a soga: cada losa con su tono, bisel claro arriba y oscuro abajo, juntas de mortero
 * y algo de grano. Gris claro (media ~0,8) para que el color del tile mande.
 */
export function stoneBrickPixels(size = TEXTURE_SIZE): Uint8Array {
  const out = new Uint8Array(size * size * 4);
  const rowH = size / BRICK_ROWS;
  const brickW = size / BRICKS_PER_ROW;
  const mortar = Math.max(2, Math.round(size / 48));
  for (let y = 0; y < size; y++) {
    const row = Math.floor(y / rowH);
    const offset = row % 2 === 1 ? brickW / 2 : 0;
    for (let x = 0; x < size; x++) {
      const bx = (x + offset) % size;
      const col = Math.floor(bx / brickW);
      // Distancia al borde de la losa, en píxeles.
      const lx = bx - col * brickW;
      const ly = y - row * rowH;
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
 * Marcas del dueño sobre el suelo reclamado: un rombo grabado con un punto en el centro y escuadras en las esquinas.
 * Blancas con transparencia: el color del jugador lo pone cada tile.
 */
export function claimMarkPixels(size = TEXTURE_SIZE): Uint8Array {
  const out = new Uint8Array(size * size * 4);
  const c = size / 2;
  const line = size / 40;
  const soft = (d: number, w: number) => clamp01(1 - (d - w) / 1.2);
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const px = x + 0.5;
      const py = y + 0.5;
      // Rombo: contorno y punto central.
      const d = Math.abs(px - c) + Math.abs(py - c);
      const outer = soft(Math.abs(d - size * 0.2), line);
      const dot = soft(d, size * 0.045);
      // Escuadras en las esquinas: dos trazos cortos pegados al borde de cada esquina.
      const ex = Math.min(px, size - px);
      const ey = Math.min(py, size - py);
      const arm = size * 0.16;
      const inset = size * 0.06;
      const corner =
        (ex < arm && ey >= inset - line && ey <= inset + line && ex >= inset - line) ||
        (ey < arm && ex >= inset - line && ex <= inset + line && ey >= inset - line)
          ? 0.7
          : 0;
      const a = Math.max(outer, dot, corner);
      put(out, y * size + x, 1, 1, 1, a * 0.8);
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
      // Grietas: donde el ruido cruza 0,5 hay una línea oscura.
      const crack = Math.abs(fbm(x, y, size, 3, 29) - 0.5) < 0.018 ? -0.2 : 0;
      const v = 0.66 + (n - 0.5) * 0.4 + (fine - 0.5) * 0.18 + crack;
      put(out, y * size + x, v, v * 0.98, v * 0.95);
    }
  }
  return out;
}

/** Suelo de tierra sin reclamar: grano fino y guijarros sueltos. */
export function dirtPixels(size = TEXTURE_SIZE): Uint8Array {
  const out = new Uint8Array(size * size * 4);
  const cells = 10;
  const cell = size / cells;
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const n = fbm(x, y, size, 6, 41);
      const fine = hash(x, y, 43);
      // Un guijarro por celda (a veces ninguno), redondo y algo más claro.
      const cx = Math.floor(x / cell);
      const cy = Math.floor(y / cell);
      let pebble = 0;
      if (hash(cx, cy, 47) > 0.55) {
        const ox = (cx + 0.25 + hash(cx, cy, 53) * 0.5) * cell;
        const oy = (cy + 0.25 + hash(cx, cy, 59) * 0.5) * cell;
        const r = cell * (0.16 + hash(cx, cy, 61) * 0.18);
        const dist = Math.hypot(x + 0.5 - ox, y + 0.5 - oy);
        if (dist < r) pebble = 0.14 - (dist / r) * 0.08;
        else if (dist < r + 1.5) pebble = -0.08;
      }
      const v = 0.72 + (n - 0.5) * 0.3 + (fine - 0.5) * 0.08 + pebble;
      put(out, y * size + x, v, v * 0.97, v * 0.92);
    }
  }
  return out;
}

/** Brillo medio de una textura (canal rojo, 0 a 1): sirve para comprobar que no oscurece de más el color del tile. */
export function meanLevel(px: Uint8Array): number {
  let sum = 0;
  for (let i = 0; i < px.length; i += 4) sum += px[i] as number;
  return sum / (px.length / 4) / 255;
}
