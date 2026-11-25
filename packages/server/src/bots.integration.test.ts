/**
 * Prueba de integración: servidor Colyseus real con bots en los sitios libres y los tres tamaños de mapa.
 */
import { Client } from '@colyseus/sdk';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { MSG, type DataSet, type Delta, type LobbyInfo, type StartedMsg } from '@dm/shared';
import { loadMapVariant } from '@dm/shared/node';
import { startServer } from './server';
import { loadGameDataForTests } from './testSupport';

const data = loadGameDataForTests();
let stop: () => Promise<void>;
let url = '';

beforeAll(async () => {
  const maps = new Map<string, DataSet>();
  for (const { id } of data.global.maps) {
    const v = loadMapVariant(data, id);
    if (!v.ok) throw new Error(JSON.stringify(v.errors));
    maps.set(id, v.data);
  }
  const { server, port } = await startServer(0, {
    data,
    maps,
    countdownSeconds: 0.5,
    closeAfterSeconds: 1,
  });
  url = `ws://localhost:${port}`;
  stop = async () => {
    await server.gracefullyShutdown(false).catch(() => undefined);
  };
}, 30_000);

afterAll(async () => {
  await stop?.();
});

function waitFor<T>(
  room: { onMessage(t: string, cb: (p: T) => void): void },
  type: string,
  pred: (p: T) => boolean = () => true,
  ms = 8000,
): Promise<T> {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error(`No llegó "${type}"`)), ms);
    room.onMessage(type, (p: T) => {
      if (!pred(p)) return;
      clearTimeout(timer);
      resolve(p);
    });
  });
}

describe('sala en línea con bots', () => {
  it('un jugador solo elige el mapa grande, empieza y juega contra 3 bots en un mapa de 80×80', async () => {
    const ana = await new Client(url).create('match', { code: 'BOTSAA', nick: 'Ana' });
    const lobby = await waitFor<LobbyInfo>(ana, MSG.lobby);
    expect(lobby.botSlots).toBe(3);
    const changed = waitFor<LobbyInfo>(ana, MSG.lobby, (l) => l.mapId === 'map-4p-large');
    ana.send(MSG.settings, { mapId: 'map-4p-large' });
    await changed;
    const started = waitFor<StartedMsg>(ana, MSG.started);
    const firstFrame = waitFor<Delta>(ana, MSG.frame);
    ana.send(MSG.start, {});
    const info = await started;
    expect(info.mapId).toBe('map-4p-large');
    expect(info.players.filter((p) => p.bot)).toHaveLength(3);
    const frame = await firstFrame;
    expect(frame).toBeDefined();
    await ana.leave();
  }, 30_000);
});
