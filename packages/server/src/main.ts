/** pnpm server: arranca el servidor de partidas (PORT, por defecto 2567). */
import type { DataSet } from '@dm/shared';
import { loadDataFromDisk, loadMapVariant } from '@dm/shared/node';
import { startServer } from './server';

const loaded = loadDataFromDisk();
if (!loaded.ok) {
  console.error('Datos inválidos: ejecuta pnpm validate-data');
  process.exit(1);
}
// Todos los tamaños de mapa se cargan y validan al arrancar: el anfitrión elige uno en el lobby.
const maps = new Map<string, DataSet>();
for (const { id } of loaded.data.global.maps) {
  const v = loadMapVariant(loaded.data, id);
  if (!v.ok) {
    console.error(`El mapa ${id} es inválido: ejecuta pnpm validate-data`);
    process.exit(1);
  }
  maps.set(id, v.data);
}
const port = Number(process.env['PORT'] ?? 2567);
const { port: real } = await startServer(port, {
  data: loaded.data,
  maps,
  // FILL_WITH_BOTS=0 apaga los bots en los sitios libres (lo usan las pruebas de navegador de dos jugadores).
  fillWithBots: process.env['FILL_WITH_BOTS'] !== '0',
  logDir: process.env['MATCH_LOG_DIR'] ?? 'match-logs',
});
console.log(`Servidor de partidas escuchando en ws://localhost:${real}`);
