import { MOBILE_LABEL, type MobileSetting } from './mobileMode';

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
  confirming: 'newGame' | 'menu' | null;
  onResume(): void;
  onSave(): void;
  onNewGame(): void;
  onMainMenu(): void;
  onCancelConfirm(): void;
  /** Modo teléfono (interfaz grande y controles táctiles, en horizontal). Sin él, no sale el botón. */
  mobileSetting?: MobileSetting;
  onToggleMobile?(): void;
  /** Pantalla completa ahora (esconde el navegador). Sin ella (el navegador no lo deja), no sale el botón. */
  fullscreen?: boolean;
  onToggleFullscreen?(): void;
}

export function SettingsMenu(p: SettingsMenuProps) {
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
        <button class="newgame" onClick={p.onNewGame}>
          Nueva partida
        </button>
        <button class="mainmenu-btn" onClick={p.onMainMenu}>
          Volver al menú
        </button>
        <p class="settings-hint">
          {p.local ? 'El juego está en pausa. Esc para seguir.' : 'En red la partida no se pausa.'}
        </p>
      </div>
    </div>
  );
}
