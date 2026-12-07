import { describe, expect, it } from 'vitest';
import { MAX_RELOADS, RELOAD_WINDOW_MS, noteReload, watchContextLoss } from './contextLoss';

function fakes() {
  const fns: { lost?: () => void; restored?: () => void } = {};
  const pending = new Map<number, () => void>();
  let next = 1;
  const log: string[] = [];
  watchContextLoss(
    { onLost: (f) => (fns.lost = f), onRestored: (f) => (fns.restored = f) },
    {
      set: (f) => {
        pending.set(next, f);
        return next++;
      },
      clear: (id) => pending.delete(id),
    },
    {
      lost: () => log.push('lost'),
      restored: () => log.push('restored'),
      giveUp: () => log.push('giveUp'),
    },
  );
  const fire = () => [...pending.values()].forEach((f) => f());
  return { fns, pending, log, fire };
}

function memory(): Pick<Storage, 'getItem' | 'setItem'> {
  const m = new Map<string, string>();
  return { getItem: (k) => m.get(k) ?? null, setItem: (k, v) => void m.set(k, v) };
}

describe('pérdida del contexto WebGL', () => {
  it('si vuelve a tiempo, no se recarga', () => {
    const f = fakes();
    f.fns.lost!();
    f.fns.restored!();
    f.fire();
    expect(f.log).toEqual(['lost', 'restored']);
  });

  it('si no vuelve, se rinde una sola vez aunque se pierda varias veces', () => {
    const f = fakes();
    f.fns.lost!();
    f.fns.lost!();
    expect(f.pending.size).toBe(1);
    f.fire();
    expect(f.log).toEqual(['lost', 'lost', 'giveUp']);
  });

  it('recarga como mucho MAX_RELOADS veces en la ventana; pasada la ventana, otra vez', () => {
    const s = memory();
    for (let i = 0; i < MAX_RELOADS; i++) expect(noteReload(s, 1000 + i)).toBe(true);
    expect(noteReload(s, 2000)).toBe(false);
    expect(noteReload(s, 2000 + RELOAD_WINDOW_MS)).toBe(true);
  });

  it('sin almacenamiento o con basura, deja recargar', () => {
    expect(noteReload(null, 0)).toBe(true);
    const s = memory();
    s.setItem('dm.glLostReloads', '{roto');
    expect(noteReload(s, 0)).toBe(true);
  });
});
