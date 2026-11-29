import { describe, expect, it } from 'vitest';
import {
  BRICK_ROWS,
  claimMarkPixels,
  dirtPixels,
  meanLevel,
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
      joint += red(px, x, rowH);
      face += red(px, x, rowH / 2);
    }
    expect(joint / S).toBeLessThan((face / S) * 0.6);
  });

  it('las marcas del dueño son blancas con transparencia: rombo en el centro, esquinas marcadas y el resto libre', () => {
    const px = claimMarkPixels();
    expect(alpha(px, S / 2, S / 2)).toBeGreaterThan(150);
    // Sobre el contorno del rombo (a un 20 % del tamaño del centro).
    expect(alpha(px, S / 2 + Math.round(S * 0.2), S / 2)).toBeGreaterThan(150);
    // Escuadra de la esquina superior izquierda.
    expect(alpha(px, Math.round(S * 0.1), Math.round(S * 0.06))).toBeGreaterThan(120);
    // Entre el rombo y el borde no hay nada.
    expect(alpha(px, Math.round(S * 0.3), Math.round(S * 0.3))).toBe(0);
    for (let i = 0; i < px.length; i += 4) {
      expect(px[i]).toBe(255);
      expect(px[i + 1]).toBe(255);
      expect(px[i + 2]).toBe(255);
    }
  });
});
