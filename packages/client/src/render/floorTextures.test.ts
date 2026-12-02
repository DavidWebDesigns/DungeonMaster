import { describe, expect, it } from 'vitest';
import {
  BRICK_ROWS,
  claimMarkPixels,
  dirtPixels,
  earthPixels,
  liquidPixels,
  veinPixels,
  crystalPixels,
  isOwnerBrick,
  meanLevel,
  obsidianGlowPixels,
  obsidianPixels,
  roughStonePixels,
  stoneBrickPixels,
  TEXTURE_SIZE,
} from './floorTextures';

const S = TEXTURE_SIZE;
const red = (px: Uint8Array, x: number, y: number) => px[(y * S + x) * 4] as number;
const alpha = (px: Uint8Array, x: number, y: number) => px[(y * S + x) * 4 + 3] as number;

describe('texturas del terreno', () => {
  const textures = {
    losas: stoneBrickPixels(),
    roca: roughStonePixels(),
    tierra: dirtPixels(),
    muro: earthPixels(),
    liquido: liquidPixels(),
    veta: veinPixels(),
    cristal: crystalPixels(),
    obsidiana: obsidianPixels(),
  };

  it('son grises claros y opacos: aclaran u oscurecen poco el color de cada tile', () => {
    for (const [name, px] of Object.entries(textures)) {
      expect(px.length, name).toBe(S * S * 4);
      const mean = meanLevel(px);
      expect(mean, name).toBeGreaterThan(0.55);
      expect(mean, name).toBeLessThan(0.9);
      for (let i = 3; i < px.length; i += 4) expect(px[i]).toBe(255);
    }
  });

  it('salen iguales en cada carga (sin azar)', () => {
    expect(stoneBrickPixels()).toEqual(textures.losas);
    expect(dirtPixels()).toEqual(textures.tierra);
  });

  it('casan con el tile vecino: el borde derecho se parece al izquierdo y el de abajo al de arriba', () => {
    for (const [name, px] of Object.entries(textures)) {
      let diff = 0;
      for (let k = 0; k < S; k++) {
        diff += Math.abs(red(px, 0, k) - red(px, S - 1, k));
        diff += Math.abs(red(px, k, 0) - red(px, k, S - 1));
      }
      // Diferencia media por píxel de borde, en niveles de 0 a 255.
      expect(diff / (2 * S), name).toBeLessThan(18);
    }
  });

  it('las losas tienen juntas de mortero oscuras entre filas', () => {
    const px = textures.losas;
    const rowH = S / BRICK_ROWS;
    // En la junta entre la primera y la segunda fila, todo es más oscuro que en mitad de la losa.
    let joint = 0;
    let face = 0;
    for (let x = 0; x < S; x++) {
      joint += red(px, x, Math.floor(rowH));
      face += red(px, x, Math.floor(rowH / 2));
    }
    expect(joint / S).toBeLessThan((face / S) * 0.6);
  });

  it('los ladrillos del dueño son uno que otro, enteros, opacos y con relieve; el resto, transparente', () => {
    const px = claimMarkPixels();
    const rowH = S / BRICK_ROWS;
    const half = S / 2;
    // Fila 0, segundo ladrillo; fila 2, primero (lejos del mortero).
    expect(alpha(px, half + 20, Math.floor(rowH / 2))).toBe(255);
    expect(alpha(px, 20, Math.floor(rowH * 2.5))).toBe(255);
    // Los demás ladrillos, nada.
    expect(alpha(px, 20, Math.floor(rowH / 2))).toBe(0);
    expect(alpha(px, half, Math.floor(rowH * 1.5))).toBe(0);
    expect(alpha(px, half, Math.floor(rowH * 3.5))).toBe(0);
    // Solo 2 de los 8 ladrillos del tile: menos de un tercio del tile lleva color.
    let opaque = 0;
    for (let i = 3; i < px.length; i += 4) if (px[i] === 255) opaque++;
    expect(opaque / (S * S)).toBeLessThan(1 / 3);
    expect(opaque / (S * S)).toBeGreaterThan(0.15);
    // El borde del tile es mortero gris (no hay medios ladrillos de color).
    for (let k = 0; k < S; k++) {
      expect(isOwnerBrick(0, k)).toBe(false);
      expect(isOwnerBrick(S - 1, k)).toBe(false);
    }
    // Con relieve: no todos los píxeles opacos son iguales.
    const values = new Set<number>();
    for (let i = 0; i < px.length; i += 4) if (px[i + 3] === 255) values.add(px[i] as number);
    expect(values.size).toBeGreaterThan(10);
  });

  it('la tierra tiene terrones y grietas: más contraste que una textura lisa y tonos cálidos', () => {
    for (const px of [earthPixels(), dirtPixels()]) {
      let min = 255;
      let max = 0;
      let warm = 0;
      for (let i = 0; i < px.length; i += 4) {
        min = Math.min(min, px[i] as number);
        max = Math.max(max, px[i] as number);
        if ((px[i] as number) >= (px[i + 2] as number)) warm++;
      }
      expect(max - min).toBeGreaterThan(90);
      expect(warm / (px.length / 4)).toBeGreaterThan(0.8);
    }
  });
});

describe('vetas', () => {
  it('el diamante tiene un patrón distinto al del oro', () => {
    const gold = veinPixels();
    const diamond = crystalPixels();
    let diff = 0;
    for (let i = 0; i < gold.length; i += 4) diff += Math.abs((gold[i] ?? 0) - (diamond[i] ?? 0));
    expect(diff / (gold.length / 4)).toBeGreaterThan(20);
  });

  it('la obsidiana brilla solo en sus vetas, en morado', () => {
    const glow = obsidianGlowPixels();
    let lit = 0;
    for (let i = 0; i < glow.length; i += 4) {
      const r = glow[i] as number;
      const b = glow[i + 2] as number;
      expect(b).toBeGreaterThanOrEqual(r);
      if (b > 40) lit++;
    }
    // Las vetas son finas: una parte pequeña del tile, pero alguna hay.
    expect(lit).toBeGreaterThan(0);
    expect(lit / (S * S)).toBeLessThan(0.25);
  });
});
