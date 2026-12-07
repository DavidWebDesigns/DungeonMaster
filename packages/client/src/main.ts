import './ui/hud.css';
import './online/online.css';
import './menus/menus.css';
import './ui/theme.css';
import './ui/premium.css';
import './ui/mobile.css';
import { dataForMap, loadGameData } from './data/loadGameData';
import { Game, type GameMenuActions } from './game';
import { startOnline } from './online/app';
import { Sandbox } from './sandbox/sandbox';
import { makeSave, readSave, SAVE_KEY, sandboxFromSave, writeSave } from './sandbox/saveGame';
import { startAutosave } from './sandbox/autosave';
import { mainMenuRequested, menusPreviewRequested } from './menus/flag';
import { startMenus } from './menus/app';
import { applyMobileMode, lockLandscapeOnFirstTouch, wireRotateHint } from './ui/mobileMode';
import { WEBGL_PHONE_HELP, WebGLUnavailableError, webglAvailable } from './render/createEngine';

// Modo teléfono (ajuste guardado o automático en pantallas táctiles pequeñas): interfaz grande y en horizontal.
applyMobileMode();
lockLandscapeOnFirstTouch();
wireRotateHint();

const app = document.getElementById('app');
if (!app) throw new Error('Falta #app en index.html');

/** Aviso de una partida guardada que no se puede retomar, con un botón para volver al menú. */
function showLoadError(el: HTMLElement, text: string, toMenu: () => void): void {
  el.replaceChildren();
  const box = document.createElement('div');
  box.className = 'load-error';
  const msg = document.createElement('p');
  msg.textContent = text;
  const btn = document.createElement('button');
  btn.textContent = 'Volver al menú';
  btn.addEventListener('click', toMenu);
  box.append(msg, btn);
  el.append(box);
}

try {
  const base = loadGameData();
  const params = new URLSearchParams(location.search);
  const mode = params.get('mode') ?? (params.get('vs') === 'bot' ? 'solo' : 'pve');
  const seed = Number(params.get('seed') ?? 1) || 1;
  const go = (url: string) => location.assign(url);
  /** Botones del menú de ajustes en partida (Esc o ⚙). */
  const menuActions = (sandbox: Sandbox | null): GameMenuActions => ({
    save: sandbox
      ? () => writeSave(localStorage, makeSave(sandbox, Date.now())) ?? 'Partida guardada.'
      : undefined,
    newGame: () => go(sandbox ? '?screen=pve' : '?mode=online'),
    mainMenu: () => go(location.pathname),
  });

  if (menusPreviewRequested(params)) {
    // Todas las pantallas de menú juntas, con datos de ejemplo (menus/flag.ts).
    const { showMenusPreview } = await import('./menus/preview');
    showMenusPreview(app, base);
  } else if (mainMenuRequested(location.search) || params.get('screen') === 'pve') {
    // Raíz sin parámetros: menú principal. ?screen=pve abre directo los ajustes contra la IA.
    startMenus(app, base, {
      storage: localStorage,
      go,
      screen: params.get('screen') === 'pve' ? 'pve' : 'main',
      seed: 1 + Math.floor(Math.random() * 99999),
    });
  } else if (mode === 'online') {
    // ?mode=online: partida en red (menú, lobby y juego contra otros jugadores). ?code=ABCDEF para unirse directo.
    startOnline(app, base, params, menuActions(null));
  } else {
    // ?map=<id de global.maps> elige el tamaño del mapa (por defecto, el mediano).
    const data = dataForMap(base, params.get('map') ?? base.map.id);
    let sandbox: Sandbox | null = null;
    let gameData = data;
    if (mode === 'load') {
      // ?mode=load: retoma la partida guardada. Sin partida (terminó o se borró), al menú; si no se puede retomar,
      // se dice por qué con un botón para volver al menú.
      const loaded = readSave(localStorage, (id) => dataForMap(base, id));
      if (loaded.ok) {
        gameData = dataForMap(base, loaded.save.mapId);
        sandbox = sandboxFromSave(gameData, loaded.save);
      } else if (loaded.error === null) location.replace(location.pathname);
      else showLoadError(app, loaded.error, () => go(location.pathname));
    } else if (mode === 'pve') {
      // Partida contra bots. ?rivals=0..3 y ?difficulty=easy|normal|hard.
      const rivals = Math.round(Number(params.get('rivals') ?? data.pve.defaultRivals));
      const difficulty = params.get('difficulty') ?? data.pve.defaultDifficulty;
      sandbox = new Sandbox(data, seed, {
        rivals: Number.isFinite(rivals) ? rivals : data.pve.defaultRivals,
        difficulty,
      });
    } else {
      // ?mode=solo: sandbox sin rival (o con un bot si se añade ?vs=bot). Lo usan las pruebas de navegador.
      sandbox = new Sandbox(data, seed, { opponent: params.get('vs') === 'bot' });
    }
    if (sandbox) {
      const game = new Game(app, gameData, sandbox, menuActions(sandbox));
      game.start();
      // Guardado automático: al recargar o volver a la página, la partida sigue (`?mode=load`). Una partida
      // terminada se borra, para no retomarla.
      const playing = sandbox;
      startAutosave(window, () => {
        if (playing.state.status === 'ended') localStorage.removeItem(SAVE_KEY);
        else if (writeSave(localStorage, makeSave(playing, Date.now())) === null)
          history.replaceState(null, '', `${location.pathname}?mode=load`);
      });
      // Gancho de depuración y pruebas de navegador.
      (window as unknown as { __dm: Game }).__dm = game;
    }
  }
} catch (e) {
  if (e instanceof WebGLUnavailableError) {
    // Sin gráficos 3D: se explica qué hacer, con un botón para reintentar. La partida guardada no se toca.
    console.warn('WebGL no disponible:', e.attempts.join(' · '));
    const phone =
      document.documentElement.classList.contains('mobile') ||
      (window.matchMedia?.('(pointer: coarse)').matches ?? false);
    let saved: boolean;
    try {
      saved = localStorage.getItem(SAVE_KEY) !== null;
    } catch {
      saved = false;
    }
    showWebGLHelp(app, phone ? WEBGL_PHONE_HELP : e.message, saved);
  } else {
    app.textContent = (e as Error).message;
    throw e;
  }
}

/** Pantalla de «sin WebGL»: el texto de ayuda, Reintentar y Volver al menú. */
function showWebGLHelp(el: HTMLElement, text: string, saved: boolean): void {
  el.replaceChildren();
  const box = document.createElement('div');
  box.className = 'load-error webgl-error';
  const title = document.createElement('h2');
  title.textContent = 'No se pueden mostrar los gráficos';
  const msg = document.createElement('p');
  msg.textContent = text;
  const retry = document.createElement('button');
  retry.textContent = 'Reintentar';
  retry.addEventListener('click', () => location.reload());
  const menu = document.createElement('button');
  menu.textContent = 'Volver al menú';
  menu.addEventListener('click', () => location.assign(location.pathname));
  box.append(title, msg);
  if (saved) {
    const note = document.createElement('p');
    note.className = 'webgl-saved';
    note.textContent = 'Tu partida está guardada: al volver los gráficos, sigue donde estaba.';
    box.append(note);
  }
  box.append(retry, menu);
  el.append(box);
  // Cuando el navegador vuelva a dar WebGL (se acaba el bloqueo), se recarga solo.
  const poll = window.setInterval(() => {
    if (!webglAvailable(document)) return;
    window.clearInterval(poll);
    location.reload();
  }, 4000);
}
