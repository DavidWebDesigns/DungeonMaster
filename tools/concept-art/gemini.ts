/**
 * Lógica pura de `pnpm concept`: arma la petición a la API de imágenes de Gemini (Nano Banana), lee las imágenes de
 * la respuesta, saca el prompt de una criatura de ASSETS.md §16 y lee los argumentos. Sin red ni disco.
 */

/** Nano Banana y Nano Banana Pro. */
export const MODELS = {
  flash: 'gemini-2.5-flash-image',
  pro: 'gemini-3-pro-image-preview',
} as const;

export const ASPECTS = ['1:1', '3:4', '4:3', '9:16', '16:9', '21:9'] as const;
export type Aspect = (typeof ASPECTS)[number];

export interface InlineImage {
  mimeType: string;
  /** Base64. */
  data: string;
}

export function endpoint(model: string): string {
  return `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent`;
}

/** Cuerpo de `generateContent`: imágenes de referencia primero y luego el texto. */
export function buildRequest(
  prompt: string,
  refs: readonly InlineImage[],
  aspect: Aspect,
): unknown {
  return {
    contents: [
      {
        role: 'user',
        parts: [
          ...refs.map((r) => ({ inlineData: { mimeType: r.mimeType, data: r.data } })),
          { text: prompt },
        ],
      },
    ],
    generationConfig: {
      responseModalities: ['IMAGE', 'TEXT'],
      imageConfig: { aspectRatio: aspect },
    },
  };
}

interface Part {
  text?: string;
  inlineData?: { mimeType?: string; data?: string };
}

/** Imágenes y texto de la respuesta; si no hay imágenes, el motivo (bloqueo o error) va en `problem`. */
export function readResponse(json: unknown): {
  images: InlineImage[];
  text: string;
  problem: string | null;
} {
  const r = json as {
    candidates?: Array<{ content?: { parts?: Part[] }; finishReason?: string }>;
    promptFeedback?: { blockReason?: string };
    error?: { message?: string };
  };
  if (r.error) return { images: [], text: '', problem: r.error.message ?? 'error de la API' };
  const images: InlineImage[] = [];
  const texts: string[] = [];
  for (const c of r.candidates ?? []) {
    for (const p of c.content?.parts ?? []) {
      if (p.inlineData?.data)
        images.push({ mimeType: p.inlineData.mimeType ?? 'image/png', data: p.inlineData.data });
      else if (p.text) texts.push(p.text);
    }
  }
  let problem: string | null = null;
  if (images.length === 0) {
    problem =
      (r.promptFeedback?.blockReason && `bloqueado: ${r.promptFeedback.blockReason}`) ||
      (r.candidates?.[0]?.finishReason && `sin imagen (${r.candidates[0].finishReason})`) ||
      'la respuesta no trae imagen';
  }
  return { images, text: texts.join('\n').trim(), problem };
}

export function extensionOf(mimeType: string): string {
  if (mimeType === 'image/jpeg') return 'jpg';
  if (mimeType === 'image/webp') return 'webp';
  return 'png';
}

export function mimeOf(file: string): string {
  const ext = file.toLowerCase().split('.').pop();
  if (ext === 'jpg' || ext === 'jpeg') return 'image/jpeg';
  if (ext === 'webp') return 'image/webp';
  return 'image/png';
}

/**
 * El bloque ```json de la criatura (o trampa) cuyo título en ASSETS.md §16 empieza por `name` («Imp», «Goblin»…),
 * sin distinguir mayúsculas ni tildes. `null` si no está.
 */
export function promptFromAssets(markdown: string, name: string): string | null {
  const plain = (s: string): string => s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().trim();
  const lines = markdown.split(/\r?\n/);
  const start = lines.findIndex((l) => l.startsWith('## 16.'));
  if (start < 0) return null;
  const want = plain(name);
  for (let i = start + 1; i < lines.length; i++) {
    const l = lines[i] ?? '';
    if (/^## /.test(l)) break;
    if (!l.startsWith('### ')) continue;
    const title = plain(l.slice(4).replace(/\(.*\)/, ''));
    if (title !== want && !title.startsWith(`${want} `)) continue;
    const open = lines.findIndex((x, k) => k > i && x.trim() === '```json');
    if (open < 0) return null;
    const close = lines.findIndex((x, k) => k > open && x.trim() === '```');
    if (close < 0) return null;
    return lines.slice(open + 1, close).join('\n');
  }
  return null;
}

export interface ConceptArgs {
  prompt: string | null;
  promptFile: string | null;
  creature: string | null;
  /** Texto que se añade al final del prompt (p. ej. «single character, isometric view»). */
  extra: string | null;
  refs: string[];
  count: number;
  model: string;
  aspect: Aspect;
  out: string | null;
  name: string | null;
}

/** Lee `--prompt`, `--prompt-file`, `--creature`, `--extra`, `--ref` (repetible), `--n`, `--pro`/`--model`, `--aspect`, `--out`, `--name`. */
export function parseArgs(argv: readonly string[]): ConceptArgs {
  const a: ConceptArgs = {
    prompt: null,
    promptFile: null,
    creature: null,
    extra: null,
    refs: [],
    count: 1,
    model: MODELS.flash,
    aspect: '16:9',
    out: null,
    name: null,
  };
  for (let i = 0; i < argv.length; i++) {
    const k = argv[i];
    const v = (): string => {
      const x = argv[++i];
      if (x === undefined) throw new Error(`falta el valor de ${k}`);
      return x;
    };
    switch (k) {
      case '--prompt':
        a.prompt = v();
        break;
      case '--prompt-file':
        a.promptFile = v();
        break;
      case '--creature':
        a.creature = v();
        break;
      case '--extra':
        a.extra = v();
        break;
      case '--ref':
        a.refs.push(v());
        break;
      case '--n': {
        const n = Number(v());
        if (!Number.isInteger(n) || n < 1 || n > 8) throw new Error('--n va de 1 a 8');
        a.count = n;
        break;
      }
      case '--pro':
        a.model = MODELS.pro;
        break;
      case '--model':
        a.model = v();
        break;
      case '--aspect': {
        const x = v();
        if (!(ASPECTS as readonly string[]).includes(x))
          throw new Error(`--aspect: uno de ${ASPECTS.join(', ')}`);
        a.aspect = x as Aspect;
        break;
      }
      case '--out':
        a.out = v();
        break;
      case '--name':
        a.name = v();
        break;
      case '--':
        break;
      default:
        throw new Error(`opción desconocida: ${k}`);
    }
  }
  const sources = [a.prompt, a.promptFile, a.creature].filter((x) => x !== null).length;
  if (sources !== 1)
    throw new Error('usa una (y solo una) de --prompt, --prompt-file o --creature');
  return a;
}

/** Nombre de archivo seguro a partir de un texto. */
export function slug(s: string): string {
  return (
    s
      .normalize('NFD')
      .replace(/[̀-ͯ]/g, '')
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-|-$/g, '')
      .slice(0, 40) || 'concepto'
  );
}
