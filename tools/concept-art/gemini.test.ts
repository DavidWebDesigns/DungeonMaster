import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import {
  buildRequest,
  endpoint,
  MODELS,
  parseArgs,
  promptFromAssets,
  readResponse,
  slug,
} from './gemini';

const ASSETS = readFileSync(join(resolve(import.meta.dirname, '..', '..'), 'ASSETS.md'), 'utf8');

describe('concept-art', () => {
  it('arma la petición con las referencias antes del texto y el formato pedido', () => {
    const body = buildRequest('un imp', [{ mimeType: 'image/png', data: 'AAA' }], '1:1') as {
      contents: Array<{ parts: unknown[] }>;
      generationConfig: { responseModalities: string[]; imageConfig: { aspectRatio: string } };
    };
    expect(body.contents[0]?.parts).toEqual([
      { inlineData: { mimeType: 'image/png', data: 'AAA' } },
      { text: 'un imp' },
    ]);
    expect(body.generationConfig.responseModalities).toContain('IMAGE');
    expect(body.generationConfig.imageConfig.aspectRatio).toBe('1:1');
    expect(endpoint(MODELS.flash)).toMatch(/models\/gemini-2\.5-flash-image:generateContent$/);
  });

  it('lee las imágenes de la respuesta y explica por qué no hay', () => {
    const ok = readResponse({
      candidates: [
        {
          content: {
            parts: [{ text: 'listo' }, { inlineData: { mimeType: 'image/png', data: 'QQ==' } }],
          },
        },
      ],
    });
    expect(ok.images).toHaveLength(1);
    expect(ok.text).toBe('listo');
    expect(ok.problem).toBeNull();
    expect(readResponse({ promptFeedback: { blockReason: 'SAFETY' } }).problem).toMatch(/SAFETY/);
    expect(readResponse({ error: { message: 'API key not valid' } }).problem).toBe(
      'API key not valid',
    );
    expect(readResponse({ candidates: [{ finishReason: 'IMAGE_SAFETY' }] }).problem).toMatch(
      /IMAGE_SAFETY/,
    );
  });

  it('saca el prompt de cada criatura de ASSETS.md §16 (sin tildes ni mayúsculas)', () => {
    const imp = promptFromAssets(ASSETS, 'imp');
    expect(imp).not.toBeNull();
    expect(JSON.parse(imp ?? '{}')).toHaveProperty('subject.name', 'Imp digger');
    expect(promptFromAssets(ASSETS, 'Goblin')).toMatch(/"style_preset"/);
    expect(promptFromAssets(ASSETS, 'angel caido')).not.toBeNull();
    expect(promptFromAssets(ASSETS, 'Demonio de bilis')).not.toBeNull();
    expect(promptFromAssets(ASSETS, 'no-existe')).toBeNull();
  });

  it('lee los argumentos y rechaza los que no valen', () => {
    const a = parseArgs([
      '--creature',
      'Imp',
      '--n',
      '4',
      '--pro',
      '--ref',
      'a.png',
      '--ref',
      'b.jpg',
    ]);
    expect(a.count).toBe(4);
    expect(a.model).toBe(MODELS.pro);
    expect(a.refs).toEqual(['a.png', 'b.jpg']);
    expect(a.aspect).toBe('16:9');
    expect(() => parseArgs(['--n', '2'])).toThrow(/--prompt/);
    expect(() => parseArgs(['--prompt', 'x', '--creature', 'Imp'])).toThrow();
    expect(() => parseArgs(['--prompt', 'x', '--n', '20'])).toThrow(/1 a 8/);
    expect(() => parseArgs(['--prompt', 'x', '--aspect', '5:1'])).toThrow(/aspect/);
    expect(() => parseArgs(['--prompt', 'x', '--loquesea'])).toThrow(/desconocida/);
  });

  it('da nombres de archivo seguros', () => {
    expect(slug('Ángel caído (élite)')).toBe('angel-caido-elite');
    expect(slug('!!!')).toBe('concepto');
  });
});
