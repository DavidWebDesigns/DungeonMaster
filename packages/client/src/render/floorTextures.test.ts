import { describe, expect, it } from 'vitest';
import {
  BRICK_ROWS,
  claimMarkPixels,
  dirtPixels,
  earthPixels,
  isCornerBrick,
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
    muro: earthPixels(),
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

  it('los ladrillos del dueño son solo los de las cuatro esquinas, opacos y con relieve; el resto, transparente', () => {
    const px = claimMarkPixels();
    // Dentro de los ladrillos de esquina (lejos del mortero).
    for (const [x, y] of [
      [8, 8],
      [S - 9, 8],
      [8, S - 9],
      [S - 9, S - 9],
    ] as const) {
      expect(isCornerBrick(x, y), `${x},${y}`).toBe(true);
      expect(alpha(px, x, y), `${x},${y}`).toBe(255);
    }
    // El centro y los ladrillos de en medio, nada.
    expect(alpha(px, S / 2, S / 2)).toBe(0);
    expect(alpha(px, S / 2, 8)).toBe(0);
    expect(alpha(px, 8, S / 2)).toBe(0);
    // Con relieve: no todos los píxeles opacos son iguales.
    const values = new Set<number>();
    for (let i = 0; i < px.length; i += 4) if (px[i + 3] === 255) values.add(px[i] as number);
    expect(values.size).toBeGreaterThan(10);
  });

  it('los ladrillos de esquina casan con los del tile vecino: el de la izquierda sigue en el de la derecha', () => {
    // El ladrillo de esquina partido por el borde vertical: misma fila a ambos lados del borde.
    for (const y of [4, 10, S - 10, S - 4]) {
      expect(isCornerBrick(S - 2, y)).toBe(true);
      expect(isCornerBrick(1, y)).toBe(true);
    }
    // Y por el borde horizontal: arriba y abajo del borde también es esquina (bloque de dos filas).
    for (const x of [4, S - 4]) {
      expect(isCornerBrick(x, 1)).toBe(true);
      expect(isCornerBrick(x, S - 2)).toBe(true);
    }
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
