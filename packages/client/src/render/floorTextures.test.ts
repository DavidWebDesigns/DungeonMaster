import { describe, expect, it } from 'vitest';
import {
  OWNER_SLAB_ALPHA,
  SLABS_PER_SIDE,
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

  it('las baldosas de concreto tienen juntas oscuras en cuadrícula, también en el borde del tile', () => {
    const px = textures.losas;
    const side = S / SLABS_PER_SIDE;
    let joint = 0;
    let face = 0;
    let border = 0;
    for (let k = 0; k < S; k++) {
      joint += red(px, k, side) + red(px, side, k);
      face += red(px, k, side / 2) + red(px, side / 2, k);
      border += red(px, k, 0) + red(px, 0, k);
    }
    expect(joint).toBeLessThan(face * 0.7);
    expect(border).toBeLessThan(face * 0.7);
  });

  it('las baldosas del dueño forman un damero: la diagonal, enteras, a medio cubrir y con relieve', () => {
    const px = claimMarkPixels();
    const side = S / SLABS_PER_SIDE;
    const mid = Math.floor(side / 2);
    const tinted = Math.round(OWNER_SLAB_ALPHA * 255);
    expect(alpha(px, mid, mid)).toBe(tinted);
    expect(alpha(px, side + mid, side + mid)).toBe(tinted);
    expect(alpha(px, side + mid, mid)).toBe(0);
    expect(alpha(px, mid, side + mid)).toBe(0);
    // Damero sin costuras: la baldosa de color de la esquina casa en diagonal con la del tile vecino.
    expect(isOwnerBrick(mid, mid)).toBe(isOwnerBrick(side + mid, side + mid));
    let opaque = 0;
    for (let i = 3; i < px.length; i += 4) if (px[i]! > 0) opaque++;
    expect(opaque / (S * S)).toBeGreaterThan(0.3);
    expect(opaque / (S * S)).toBeLessThan(0.5);
    for (let k = 0; k < S; k++) {
      expect(isOwnerBrick(0, k)).toBe(false);
      expect(isOwnerBrick(S - 1, k)).toBe(false);
    }
    const values = new Set<number>();
    for (let i = 0; i < px.length; i += 4) if (px[i + 3]! > 0) values.add(px[i] as number);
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
