/**
 * Pantallas de menú: solo dibujan y avisan por callbacks (menus/app.tsx decide qué hacer).
 * No leen ni cambian el estado de la partida.
 */
import type { PveConfig } from '@dm/shared';

export interface MainMenuProps {
  onPve(): void;
  onOnline(): void;
  onSandbox(): void;
  /** Hay una partida guardada que se puede retomar. */
  onContinue?: () => void;
  /** Texto bajo "Continuar" (ej. "12 min · guardada el 3/5 18:20"). */
  continueInfo?: string;
  /** La partida guardada no se puede retomar (y por qué). */
  saveError?: string | null;
}

export function MainMenu({
  onPve,
  onOnline,
  onSandbox,
  onContinue,
  continueInfo,
  saveError,
}: MainMenuProps) {
  return (
    <div class="menu-screen mainmenu">
      <div class="menu-card">
        <h1>Dungeon Master</h1>
        <p class="menu-sub">Nombre de trabajo</p>
        {onContinue && (
          <button class="primary continue" onClick={onContinue}>
            Continuar partida
            {continueInfo && <small class="menu-note">{continueInfo}</small>}
          </button>
        )}
        {saveError && <div class="menu-error">{saveError}</div>}
        <button class={`${onContinue ? '' : 'primary '}pve`} onClick={onPve}>
          Nueva partida contra la IA
          <small class="menu-note">
            Tu mazmorra contra 1 a 3 rivales, con dificultad y mapa a elegir
          </small>
        </button>
        <button class="multiplayer" onClick={onOnline}>
          Multijugador
          <small class="menu-note">Hasta 4 jugadores: crea una sala o únete con su código</small>
        </button>
        <button class="sandbox" onClick={onSandbox}>
          Mazmorra libre
          <small class="menu-note">
            Sin rivales: para probar salas, trampas y criaturas con calma
          </small>
        </button>
      </div>
    </div>
  );
}

export interface PveSetupProps {
  pve: PveConfig;
  /** Tamaños de mapa (global.maps) y el elegido. */
  maps: ReadonlyArray<{ id: string; name: string }>;
  mapId: string;
  onMap(id: string): void;
  rivals: number;
  maxRivals: number;
  difficulty: string;
  seed: number;
  onRivals(n: number): void;
  onDifficulty(id: string): void;
  onSeed(n: number): void;
  onStart(): void;
  onBack(): void;
}

export function PveSetup(p: PveSetupProps) {
  const rivalOptions = Array.from({ length: p.maxRivals }, (_, i) => i + 1);
  return (
    <div class="menu-screen pvesetup">
      <div class="menu-card">
        <h2>Partida contra la IA</h2>
        <div class="field">
          <span class="label">Rivales</span>
          <div class="choices rivals">
            {rivalOptions.map((n) => (
              <button key={n} class={n === p.rivals ? 'sel' : ''} onClick={() => p.onRivals(n)}>
                {n}
              </button>
            ))}
          </div>
        </div>
        <div class="field">
          <span class="label">Dificultad</span>
          <div class="choices difficulties">
            {p.pve.difficulties.map((d) => (
              <button
                key={d.id}
                class={d.id === p.difficulty ? 'sel' : ''}
                onClick={() => p.onDifficulty(d.id)}
              >
                {d.name}
              </button>
            ))}
          </div>
        </div>
        <div class="field">
          <span class="label">Mapa</span>
          <div class="choices maps">
            {p.maps.map((m) => (
              <button
                key={m.id}
                class={m.id === p.mapId ? 'sel' : ''}
                onClick={() => p.onMap(m.id)}
              >
                {m.name}
              </button>
            ))}
          </div>
        </div>
        <label class="field">
          <span class="label">Semilla</span>
          <input
            class="seed"
            type="number"
            value={p.seed}
            onInput={(e) => p.onSeed(Number((e.target as HTMLInputElement).value) || 1)}
          />
        </label>
        <div class="menu-actions">
          <button class="primary start" onClick={p.onStart}>
            Empezar
          </button>
          <button class="back" onClick={p.onBack}>
            Volver
          </button>
        </div>
      </div>
    </div>
  );
}

export interface ResultsRow {
  id: number;
  nick: string;
  winner: boolean;
  goldMined: number;
  creaturesLost: number;
  creaturesAttracted: number;
  heartDamage: number;
}

export interface ResultsProps {
  title: string;
  reason: string;
  rows: ResultsRow[];
  minutes: number;
  onAgain(): void;
  onMenu(): void;
}

export function Results({ title, reason, rows, minutes, onAgain, onMenu }: ResultsProps) {
  return (
    <div class="menu-screen results">
      <div class="menu-card">
        <h2>{title}</h2>
        <p class="menu-sub">
          {reason} · {minutes} min
        </p>
        <table class="endstats">
          <thead>
            <tr>
              <th>Jugador</th>
              <th>Oro minado</th>
              <th>Atraídas</th>
              <th>Perdidas</th>
              <th>Daño al Corazón</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((r) => (
              <tr key={r.id} class={r.winner ? 'winner' : ''}>
                <td>
                  {r.nick}
                  {r.winner ? ' 👑' : ''}
                </td>
                <td>{r.goldMined}</td>
                <td>{r.creaturesAttracted}</td>
                <td>{r.creaturesLost}</td>
                <td>{r.heartDamage}</td>
              </tr>
            ))}
          </tbody>
        </table>
        <div class="menu-actions">
          <button class="primary again" onClick={onAgain}>
            Jugar otra vez
          </button>
          <button class="menu" onClick={onMenu}>
            Menú principal
          </button>
        </div>
      </div>
    </div>
  );
}
