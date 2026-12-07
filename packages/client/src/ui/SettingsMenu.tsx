import { MOBILE_LABEL, type MobileSetting } from './mobileMode';
import { useState } from 'preact/hooks';
import { SHORTCUTS, TOUCH_GESTURES } from './controls';
import { GRAPHICS_HINT, GRAPHICS_LABEL, type GraphicsQuality } from './settings';

/**
 * Menú de ajustes dentro de la partida (Esc o el botón ⚙). Solo dibuja y avisa por callbacks: guardar, empezar otra
 * partida o volver al menú los hace quien lo abre (main.ts), nunca este componente.
 */
export interface SettingsMenuProps {
  /** Partida local: se puede guardar y el juego queda en pausa mientras el menú está abierto. */
  local: boolean;
  /** Último resultado de guardar ("Partida guardada", o el error), si lo hay. */
  saveMessage: string | null;
  /** Pide confirmación antes de salir (salir de una partida en red es rendirse). */
  confirming: 'newGame' | 'menu' | 'surrender' | null;
  onResume(): void;
  onSave(): void;
  onNewGame(): void;
  onMainMenu(): void;
  onCancelConfirm(): void;
  /** Se puede rendir (partida con rivales, en juego y sin eliminar). Sin ello, no sale el botón. */
  canSurrender?: boolean;
  onSurrender?(): void;
  /** Modo teléfono (interfaz grande y controles táctiles, en horizontal). Sin él, no sale el botón. */
  mobileSetting?: MobileSetting;
  onToggleMobile?(): void;
  /** Pantalla completa ahora (esconde el navegador). Sin ella (el navegador no lo deja), no sale el botón. */
  fullscreen?: boolean;
  onToggleFullscreen?(): void;
  /** Volumen de los efectos (0 a 1). Sin él, no sale el deslizador. */
  volume?: number;
  onVolume?(v: number): void;
  /** Calidad gráfica. Sin ella, no sale el botón. */
  graphics?: GraphicsQuality;
  onCycleGraphics?(): void;
  /** Modo teléfono activo ahora: Controles enseña primero los gestos. */
  phone?: boolean;
}

export function SettingsMenu(p: SettingsMenuProps) {
  const [controls, setControls] = useState(false);
  if (controls && !p.confirming) {
    const groups: Array<[string, ReadonlyArray<readonly [string, string]>]> = p.phone
      ? [
          ['Dedos', TOUCH_GESTURES],
          ['Teclado', SHORTCUTS],
        ]
      : [
          ['Teclado y ratón', SHORTCUTS],
          ['Dedos (modo teléfono)', TOUCH_GESTURES],
        ];
    return (
      <div class="settingsmenu">
        <div class="settings-card controls-card">
          <h2>Controles</h2>
          {groups.map(([title, rows]) => (
            <section key={title} class="controls-group">
              <h3>{title}</h3>
              <dl>
                {rows.map(([k, what]) => (
                  <div key={k} class="controls-row">
                    <dt>
                      <kbd>{k}</kbd>
                    </dt>
                    <dd>{what}</dd>
                  </div>
                ))}
              </dl>
            </section>
          ))}
          <button class="primary controls-back" onClick={() => setControls(false)}>
            ‹ Volver
          </button>
        </div>
      </div>
    );
  }
  if (p.confirming === 'surrender') {
    return (
      <div class="settingsmenu">
        <div class="settings-card">
          <h2>¿Rendirte?</h2>
          <p class="settings-warn">Pierdes la partida: tu mazmorra cae y no se puede deshacer.</p>
          <button class="primary confirm danger" onClick={p.onSurrender}>
            Sí, rendirme
          </button>
          <button class="cancel" onClick={p.onCancelConfirm}>
            No, seguir jugando
          </button>
        </div>
      </div>
    );
  }
  if (p.confirming) {
    const what = p.confirming === 'newGame' ? 'empezar otra partida' : 'volver al menú';
    return (
      <div class="settingsmenu">
        <div class="settings-card">
          <h2>¿Seguro?</h2>
          <p class="settings-warn">
            {p.local
              ? `Si quieres ${what}, lo que no hayas guardado se pierde.`
              : `Si quieres ${what}, abandonas la partida en red (cuenta como rendirse).`}
          </p>
          <button
            class="primary confirm"
            onClick={p.confirming === 'newGame' ? p.onNewGame : p.onMainMenu}
          >
            Sí, {what}
          </button>
          <button class="cancel" onClick={p.onCancelConfirm}>
            No, seguir jugando
          </button>
        </div>
      </div>
    );
  }
  return (
    <div class="settingsmenu">
      <div class="settings-card">
        <h2>Ajustes</h2>
        <button class="primary resume" onClick={p.onResume}>
          Continuar
        </button>
        {p.local && (
          <button class="save" onClick={p.onSave}>
            Guardar partida
          </button>
        )}
        {p.saveMessage && <div class="settings-msg">{p.saveMessage}</div>}
        {p.mobileSetting && p.onToggleMobile && (
          <button class="mobile-toggle" onClick={p.onToggleMobile}>
            Modo teléfono: {MOBILE_LABEL[p.mobileSetting]}
          </button>
        )}
        {p.fullscreen !== undefined && p.onToggleFullscreen && (
          <button class="fullscreen-toggle" onClick={p.onToggleFullscreen}>
            Pantalla completa: {p.fullscreen ? 'Activada' : 'Desactivada'}
          </button>
        )}
        {p.volume !== undefined && p.onVolume && (
          <label class="volume-row">
            <span>Volumen: {Math.round(p.volume * 100)} %</span>
            <input
              class="volume"
              type="range"
              min={0}
              max={100}
              step={5}
              value={Math.round(p.volume * 100)}
              aria-label="Volumen de los efectos"
              onInput={(e) => p.onVolume!(Number((e.target as HTMLInputElement).value) / 100)}
            />
          </label>
        )}
        {p.graphics && p.onCycleGraphics && (
          <button
            class="graphics-toggle"
            title={GRAPHICS_HINT[p.graphics]}
            onClick={p.onCycleGraphics}
          >
            Calidad gráfica: {GRAPHICS_LABEL[p.graphics]}
          </button>
        )}
        <button class="controls-btn" onClick={() => setControls(true)}>
          Controles
        </button>
        <button class="newgame" onClick={p.onNewGame}>
          Nueva partida
        </button>
        <button class="mainmenu-btn" onClick={p.onMainMenu}>
          Volver al menú
        </button>
        {p.canSurrender && p.onSurrender && (
          <button class="surrender" onClick={p.onSurrender}>
            Rendirse
          </button>
        )}
        <p class="settings-hint">
          {p.local ? 'El juego está en pausa. Esc para seguir.' : 'En red la partida no se pausa.'}
        </p>
      </div>
    </div>
  );
}
