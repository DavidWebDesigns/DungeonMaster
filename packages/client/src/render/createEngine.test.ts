import { describe, expect, it } from 'vitest';
import {
  ENGINE_ATTEMPTS,
  WEBGL_HELP,
  WebGLUnavailableError,
  createWithFallback,
} from './createEngine';

describe('arranque del motor 3D', () => {
  it('con WebGL 2, el primer intento', () => {
    const r = createWithFallback((o) => o);
    expect(r.label).toBe('WebGL 2');
    expect(r.engine).toBe(ENGINE_ATTEMPTS[0]!.options);
  });

  it('sin WebGL 2, prueba WebGL 1 y luego sin exigencias', () => {
    const tried: string[] = [];
    const r = createWithFallback((o) => {
      tried.push(o.disableWebGL2Support ? (o.powerPreference ? 'tolerante' : 'gl1') : 'gl2');
      if (!o.powerPreference) throw new Error('WebGL not supported');
      return 'motor';
    });
    expect(tried).toEqual(['gl2', 'gl1', 'tolerante']);
    expect(r.engine).toBe('motor');
    expect(r.label).toBe('WebGL 1 sin exigencias');
  });

  it('si nada funciona, un error en español que dice qué hacer y qué falló', () => {
    let caught: unknown;
    try {
      createWithFallback(() => {
        throw new Error('WebGL not supported');
      });
    } catch (e) {
      caught = e;
    }
    expect(caught).toBeInstanceOf(WebGLUnavailableError);
    const err = caught as WebGLUnavailableError;
    expect(err.message).toBe(WEBGL_HELP);
    expect(err.message).toContain('aceleración');
    expect(err.attempts).toHaveLength(ENGINE_ATTEMPTS.length);
    expect(err.attempts[0]).toContain('WebGL not supported');
  });

  it('todos los intentos sueltan el contexto al desechar el motor (si no, los retratos agotan los contextos)', () => {
    for (const a of ENGINE_ATTEMPTS) expect(a.options.loseContextOnDispose).toBe(true);
  });
});
