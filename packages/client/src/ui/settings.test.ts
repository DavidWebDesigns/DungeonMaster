import { describe, expect, it } from 'vitest';
import {
  GRAPHICS_KEY,
  VOLUME_KEY,
  nextGraphics,
  postprocessMode,
  readGraphics,
  readVolume,
  writeGraphics,
  writeVolume,
} from './settings';
import { SHORTCUTS, TOUCH_GESTURES } from './controls';

function memory(): Storage {
  const m = new Map<string, string>();
  return {
    getItem: (k: string) => m.get(k) ?? null,
    setItem: (k: string, v: string) => void m.set(k, v),
  } as Storage;
}

describe('ajustes guardados', () => {
  it('la calidad gráfica se guarda y se lee; sin dato o con basura, Automática', () => {
    const s = memory();
    expect(readGraphics(s)).toBe('auto');
    expect(readGraphics(null)).toBe('auto');
    writeGraphics(s, 'low');
    expect(readGraphics(s)).toBe('low');
    s.setItem(GRAPHICS_KEY, 'ultra');
    expect(readGraphics(s)).toBe('auto');
  });

  it('el botón recorre Automática, Alta y Baja', () => {
    expect(nextGraphics('auto')).toBe('high');
    expect(nextGraphics('high')).toBe('low');
    expect(nextGraphics('low')).toBe('auto');
  });

  it('el volumen va de 0 a 1 y por defecto es 1', () => {
    const s = memory();
    expect(readVolume(s)).toBe(1);
    writeVolume(s, 0.35);
    expect(readVolume(s)).toBeCloseTo(0.35);
    writeVolume(s, 3);
    expect(readVolume(s)).toBe(1);
    s.setItem(VOLUME_KEY, 'nada');
    expect(readVolume(s)).toBe(1);
    s.setItem(VOLUME_KEY, '-2');
    expect(readVolume(s)).toBe(0);
  });

  it('Baja nunca crea posproceso; Alta no se aligera; Automática, sin él en el teléfono', () => {
    const pc = { phone: false, softwareGpu: false };
    const phone = { phone: true, softwareGpu: false };
    expect(postprocessMode('low', pc)).toBe('none');
    expect(postprocessMode('high', pc)).toBe('full');
    expect(postprocessMode('high', phone)).toBe('full');
    expect(postprocessMode('auto', pc)).toBe('adaptive');
    expect(postprocessMode('auto', phone)).toBe('none');
    // Sin tarjeta gráfica, nunca (cuesta segundos por fotograma).
    expect(postprocessMode('high', { phone: false, softwareGpu: true })).toBe('none');
  });

  it('los controles tienen teclas y gestos sin repetir', () => {
    expect(new Set(SHORTCUTS.map(([k]) => k)).size).toBe(SHORTCUTS.length);
    expect(TOUCH_GESTURES.length).toBeGreaterThan(3);
  });
});
