/**
 * Menús de inicio conectados: principal (continuar, contra la IA, multijugador, mazmorra libre) y ajustes de la
 * partida contra la IA (rivales, dificultad, mapa y semilla). Empezar es ir a la dirección de esa partida
 * (`?mode=pve&…`): así cada partida arranca en una página limpia y las direcciones de siempre siguen valiendo.
 */
import { render } from 'preact';
import type { DataSet } from '@dm/shared';
import { dataForMap } from '../data/loadGameData';
import { readSave, type SaveStorage } from '../sandbox/saveGame';
import { MainMenu, PveSetup } from './Screens';

export type MenuScreen = 'main' | 'pve';

/** Dirección de una partida contra la IA con esos ajustes. */
export function pveUrl(o: { rivals: number; difficulty: string; mapId: string; seed: number }) {
  const q = new URLSearchParams({
    mode: 'pve',
    rivals: String(o.rivals),
    difficulty: o.difficulty,
    map: o.mapId,
    seed: String(o.seed),
  });
  return `?${q.toString()}`;
}

export interface MenusOptions {
  storage: SaveStorage;
  /** Ir a otra dirección (el navegador usa location.assign). */
  go(url: string): void;
  /** Pantalla con la que se abre. */
  screen?: MenuScreen;
  /** Semilla inicial propuesta (el navegador pone una al azar). */
  seed?: number;
}

export function startMenus(host: HTMLElement, data: DataSet, opts: MenusOptions): void {
  const root = document.createElement('div');
  root.className = 'menus-app';
  host.appendChild(root);

  let screen: MenuScreen = opts.screen ?? 'main';
  let rivals = data.pve.defaultRivals;
  let difficulty = data.pve.defaultDifficulty;
  let mapId = data.map.id;
  let seed = opts.seed ?? 1;
  const saved = readSave(opts.storage, (id) => dataForMap(data, id));

  const draw = () => {
    if (screen === 'main') {
      render(
        <MainMenu
          onContinue={saved.ok ? () => opts.go('?mode=load') : undefined}
          continueInfo={
            saved.ok
              ? `${saved.save.minutes} min jugados · guardada el ${new Date(saved.save.savedAt).toLocaleString()}`
              : undefined
          }
          saveError={saved.ok ? null : saved.error}
          onPve={() => {
            screen = 'pve';
            draw();
          }}
          onOnline={() => opts.go('?mode=online')}
          onSandbox={() => opts.go(`?mode=solo&map=${encodeURIComponent(mapId)}`)}
        />,
        root,
      );
      return;
    }
    render(
      <PveSetup
        pve={data.pve}
        maps={data.global.maps}
        mapId={mapId}
        rivals={rivals}
        maxRivals={data.global.players.max - 1}
        difficulty={difficulty}
        seed={seed}
        onMap={(id) => {
          mapId = id;
          draw();
        }}
        onRivals={(n) => {
          rivals = n;
          draw();
        }}
        onDifficulty={(id) => {
          difficulty = id;
          draw();
        }}
        onSeed={(n) => {
          seed = n;
          draw();
        }}
        onStart={() => opts.go(pveUrl({ rivals, difficulty, mapId, seed }))}
        onBack={() => {
          screen = 'main';
          draw();
        }}
      />,
      root,
    );
  };
  draw();
}
