import { beforeAll, describe, expect, it } from 'vitest';
import { render } from 'preact-render-to-string';
import type { LobbyInfo } from '@dm/shared';
import { loadGameData } from '../data/loadGameData';
import type { OnlineState } from './connection';
import { Lobby } from './Lobby';

const data = loadGameData();
const noop = () => {};

// El lobby arma el enlace para compartir con `location`, que no existe fuera del navegador.
beforeAll(() => {
  (globalThis as { location?: unknown }).location ??= { origin: 'http://localhost', pathname: '/' };
});

function state(lobby: Partial<LobbyInfo>, me = 'a'): OnlineState {
  return {
    screen: 'lobby',
    countdown: null,
    me,
    error: null,
    reconnecting: false,
    lobby: {
      code: 'ABCDEF',
      phase: 'lobby',
      players: [
        { clientId: 'a', nick: 'Ana', color: 0, ready: false, host: true, connected: true },
        { clientId: 'b', nick: 'Beto', color: 1, ready: true, host: false, connected: true },
      ],
      minPlayers: 1,
      maxPlayers: 4,
      mapId: 'map-4p-01',
      difficulty: 'normal',
      botSlots: 2,
      ...lobby,
    },
  };
}

const lobby = (s: OnlineState) =>
  render(
    <Lobby
      state={s}
      data={data}
      onReady={noop}
      onColor={noop}
      onSettings={noop}
      onStart={noop}
      onLeave={noop}
    />,
  );

describe('lobby en línea', () => {
  it('los sitios libres dicen que los ocupará un bot de la dificultad elegida', () => {
    const html = lobby(state({}));
    expect(html.match(/lo ocupará un bot \(Normal\)/g)).toHaveLength(2);
  });

  it('muestra los tres tamaños de mapa con el elegido marcado', () => {
    const html = lobby(state({ mapId: 'map-4p-large' }));
    for (const m of data.global.maps) expect(html).toContain(m.name);
    expect(html).toMatch(/class="sel"[^>]*>Grande/);
  });

  it('solo el anfitrión puede tocar los ajustes', () => {
    const settings = (html: string) =>
      html.slice(html.indexOf('class="settings"'), html.indexOf('class="colors"'));
    const disabled = (html: string) => settings(html).match(/<button[^>]*disabled/g)?.length ?? 0;
    expect(disabled(lobby(state({}, 'a')))).toBe(0);
    // 3 mapas + 3 dificultades, todos bloqueados para quien no es anfitrión.
    expect(disabled(lobby(state({}, 'b')))).toBe(6);
  });

  it('sin bots no se ofrece la dificultad y los sitios esperan jugadores', () => {
    const html = lobby(state({ botSlots: 0, minPlayers: 2 }));
    expect(html).not.toContain('botlevel');
    expect(html).toContain('Esperando jugador');
  });
});
