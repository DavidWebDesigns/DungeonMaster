import { describe, expect, it } from 'vitest';
import {
  fullscreenSupported,
  isFullscreen,
  toggleFullscreen,
  type FullscreenDoc,
} from './fullscreen';

function fakeDoc(opts: { webkit?: boolean; enabled?: boolean } = {}) {
  const root = {} as Element;
  const doc: FullscreenDoc & { calls: string[] } = { calls: [], documentElement: {} };
  if (opts.webkit) {
    doc.webkitFullscreenEnabled = opts.enabled ?? true;
    doc.webkitFullscreenElement = null;
    doc.documentElement.webkitRequestFullscreen = () => {
      doc.calls.push('enter');
      doc.webkitFullscreenElement = root;
    };
    doc.webkitExitFullscreen = () => {
      doc.calls.push('exit');
      doc.webkitFullscreenElement = null;
    };
  } else {
    doc.fullscreenEnabled = opts.enabled ?? true;
    doc.fullscreenElement = null;
    doc.documentElement.requestFullscreen = () => {
      doc.calls.push('enter');
      doc.fullscreenElement = root;
      return Promise.resolve();
    };
    doc.exitFullscreen = () => {
      doc.calls.push('exit');
      doc.fullscreenElement = null;
      return Promise.resolve();
    };
  }
  return doc;
}

describe('pantalla completa', () => {
  it('entra y, al volver a pulsar, sale', async () => {
    const doc = fakeDoc();
    expect(fullscreenSupported(doc)).toBe(true);
    await toggleFullscreen(doc);
    expect(isFullscreen(doc)).toBe(true);
    await toggleFullscreen(doc);
    expect(isFullscreen(doc)).toBe(false);
    expect(doc.calls).toEqual(['enter', 'exit']);
  });

  it('usa la API con prefijo de Safari si es la única', async () => {
    const doc = fakeDoc({ webkit: true });
    expect(fullscreenSupported(doc)).toBe(true);
    await toggleFullscreen(doc);
    expect(isFullscreen(doc)).toBe(true);
    await toggleFullscreen(doc);
    expect(doc.calls).toEqual(['enter', 'exit']);
  });

  it('sin la API (Safari del iPhone) no está disponible', () => {
    expect(fullscreenSupported({ documentElement: {} })).toBe(false);
    expect(fullscreenSupported(fakeDoc({ enabled: false }))).toBe(false);
  });

  it('si el navegador lo rechaza, no rompe nada', async () => {
    const doc = fakeDoc();
    doc.documentElement.requestFullscreen = () => Promise.reject(new Error('sin gesto'));
    await expect(toggleFullscreen(doc)).resolves.toBeUndefined();
    expect(isFullscreen(doc)).toBe(false);
  });
});
