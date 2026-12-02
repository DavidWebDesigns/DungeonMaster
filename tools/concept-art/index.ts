/**
 * pnpm concept
 * Genera arte de concepto con Nano Banana (API de imágenes de Gemini) y lo guarda junto al proyecto de Blender.
 * La clave va en GEMINI_API_KEY (en el .env de la raíz, que no se sube a git).
 *
 *   pnpm concept --creature Imp --n 4
 *   pnpm concept --creature Goblin --ref B:/.../goblin-01.png --extra "same character, turnaround sheet"
 *   pnpm concept --prompt "..." --pro --aspect 1:1 --name corazon
 */
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import {
  buildRequest,
  endpoint,
  extensionOf,
  mimeOf,
  parseArgs,
  promptFromAssets,
  readResponse,
  slug,
} from './gemini';

const ROOT = resolve(import.meta.dirname, '..', '..');
const DEFAULT_OUT = 'B:/3dworkstation/ZProjects/DungeonMaster/refs/concepts';

const envFile = join(ROOT, '.env');
if (existsSync(envFile)) process.loadEnvFile(envFile);
const key = process.env.GEMINI_API_KEY;
if (!key) {
  console.error('Falta GEMINI_API_KEY: ponla en el .env de la raíz (ver .env.example).');
  process.exit(1);
}

const args = parseArgs(process.argv.slice(2));
let prompt: string;
if (args.creature) {
  const found = promptFromAssets(readFileSync(join(ROOT, 'ASSETS.md'), 'utf8'), args.creature);
  if (!found) {
    console.error(`No hay prompt para «${args.creature}» en ASSETS.md §16.`);
    process.exit(1);
  }
  prompt = found;
} else if (args.promptFile) prompt = readFileSync(args.promptFile, 'utf8');
else prompt = args.prompt ?? '';
if (args.extra) prompt = `${prompt}\n\n${args.extra}`;

const refs = args.refs.map((f) => ({
  mimeType: mimeOf(f),
  data: readFileSync(f).toString('base64'),
}));
const out = args.out ?? DEFAULT_OUT;
mkdirSync(out, { recursive: true });
const base = slug(args.name ?? args.creature ?? prompt);
const stamp = new Date().toISOString().replace(/[-:]/g, '').replace(/\..*/, '').replace('T', '-');

console.log(
  `${args.model} · ${args.count} imagen(es) · ${args.aspect} · ${refs.length} referencia(s)`,
);
let saved = 0;
for (let i = 0; i < args.count; i++) {
  const res = await fetch(endpoint(args.model), {
    method: 'POST',
    headers: { 'content-type': 'application/json', 'x-goog-api-key': key },
    body: JSON.stringify(buildRequest(prompt, refs, args.aspect)),
  });
  const json: unknown = await res
    .json()
    .catch(() => ({ error: { message: `HTTP ${res.status}` } }));
  const { images, text, problem } = readResponse(json);
  if (problem) {
    console.error(`  ${i + 1}: ${problem.split('\n')[0] ?? problem}`);
    // Sin cuota o clave no válida: las demás peticiones fallarían igual.
    if (res.status === 429 || res.status === 400 || res.status === 403) break;
    continue;
  }
  for (const [k, img] of images.entries()) {
    const file = join(
      out,
      `${base}-${stamp}-${i + 1}${k ? `-${k}` : ''}.${extensionOf(img.mimeType)}`,
    );
    writeFileSync(file, Buffer.from(img.data, 'base64'));
    console.log(`  ${file}`);
    saved++;
  }
  if (text) console.log(`  nota: ${text.slice(0, 200)}`);
}
if (saved === 0) process.exit(1);
