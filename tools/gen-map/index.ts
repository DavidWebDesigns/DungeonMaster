/**
 * pnpm gen-map
 * Regenera los mapas de data/mvp/maps (uno por tamaño) a partir de tools/gen-map/generate.ts.
 */
import { writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { DEFAULT_DATA_DIR } from '@dm/shared/node';
import { generateMap, MAP_SIZES } from './generate';

for (const { size } of MAP_SIZES) {
  const map = generateMap(size);
  const out = join(DEFAULT_DATA_DIR, 'maps', `${map.id}.json`);
  writeFileSync(out, `${JSON.stringify(map, null, 2)}\n`, 'utf8');
  console.log(`Mapa "${map.name}" (${map.width}×${map.height}) escrito en ${out}`);
}
