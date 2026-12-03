import { describe, expect, it } from 'vitest';
import {
  AUTO_MAX_SHORT_SIDE,
  mobileActive,
  nextMobileSetting,
  readMobileSetting,
  writeMobileSetting,
} from './mobileMode';

function memory() {
  const m = new Map<string, string>();
  return {
    getItem: (k: string) => m.get(k) ?? null,
    setItem: (k: string, v: string) => m.set(k, v),
  };
}

describe('modo teléfono', () => {
  it('se guarda y se lee; lo desconocido es automático', () => {
    const s = memory();
    expect(readMobileSetting(s)).toBe('auto');
    writeMobileSetting(s, 'on');
    expect(readMobileSetting(s)).toBe('on');
    s.setItem('dm.mobileMode', 'raro');
    expect(readMobileSetting(s)).toBe('auto');
    expect(readMobileSetting(null)).toBe('auto');
  });

  it('el botón recorre automático, activado y desactivado', () => {
    expect(nextMobileSetting('auto')).toBe('on');
    expect(nextMobileSetting('on')).toBe('off');
    expect(nextMobileSetting('off')).toBe('auto');
  });

  it('en automático solo se activa con pantalla táctil y pequeña', () => {
    const phone = { coarsePointer: true, width: 844, height: 390 };
    const tablet = { coarsePointer: true, width: 1180, height: 820 };
    const laptop = { coarsePointer: false, width: 1366, height: 600 };
    expect(mobileActive('auto', phone)).toBe(true);
    expect(mobileActive('auto', tablet)).toBe(false);
    expect(mobileActive('auto', laptop)).toBe(false);
    expect(mobileActive('auto', { ...phone, height: AUTO_MAX_SHORT_SIDE + 1, width: 2000 })).toBe(
      false,
    );
    expect(mobileActive('on', laptop)).toBe(true);
    expect(mobileActive('off', phone)).toBe(false);
  });
});
