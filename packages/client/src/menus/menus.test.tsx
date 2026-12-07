import { describe, expect, it } from 'vitest';
import { render } from 'preact-render-to-string';
import { loadGameData } from '../data/loadGameData';
import { MENUS_ENABLED, mainMenuRequested, menusPreviewRequested } from './flag';
import { pveUrl } from './app';
import { SettingsMenu } from '../ui/SettingsMenu';
import { MainMenu, PveSetup, Results } from './Screens';

const data = loadGameData();
const noop = () => {};

describe('menús de inicio', () => {
  it('la raíz sin parámetros abre el menú; con parámetros se entra directo a la partida', () => {
    expect(MENUS_ENABLED).toBe(true);
    expect(mainMenuRequested('')).toBe(true);
    expect(mainMenuRequested('?mode=pve')).toBe(false);
    expect(mainMenuRequested('?rivals=1')).toBe(false);
    expect(menusPreviewRequested(new URLSearchParams(''))).toBe(false);
    expect(menusPreviewRequested(new URLSearchParams('menus=preview'))).toBe(true);
  });

  it('empezar contra la IA lleva a la dirección con rivales, dificultad, mapa y semilla', () => {
    const q = new URLSearchParams(
      pveUrl({ rivals: 2, difficulty: 'hard', mapId: 'map-4p-large', seed: 9 }),
    );
    expect(Object.fromEntries(q)).toEqual({
      mode: 'pve',
      rivals: '2',
      difficulty: 'hard',
      map: 'map-4p-large',
      seed: '9',
    });
  });

  it('"Continuar partida" solo aparece si hay partida guardada, y avisa si no se puede retomar', () => {
    const none = render(<MainMenu onPve={noop} onOnline={noop} onSandbox={noop} />);
    expect(none).not.toContain('Continuar partida');
    const some = render(
      <MainMenu
        onPve={noop}
        onOnline={noop}
        onSandbox={noop}
        onContinue={noop}
        continueInfo="12 min"
      />,
    );
    expect(some).toContain('Continuar partida');
    expect(some).toContain('12 min');
    const broken = render(
      <MainMenu onPve={noop} onOnline={noop} onSandbox={noop} saveError="Las reglas cambiaron" />,
    );
    expect(broken).toContain('Las reglas cambiaron');
  });

  it('el menú principal ofrece los tres modos', () => {
    const html = render(<MainMenu onPve={noop} onOnline={noop} onSandbox={noop} />);
    expect(html).toContain('contra la IA');
    expect(html).toContain('Multijugador');
    expect(html).toContain('Sin rivales');
    // Cada opción lleva una línea que dice para qué es.
    expect(html.match(/class="menu-note"/g)?.length).toBe(3);
  });

  it('los ajustes PvE salen de pve.json: una dificultad y un rival marcados', () => {
    const html = render(
      <PveSetup
        pve={data.pve}
        maps={data.global.maps}
        mapId="map-4p-01"
        onMap={noop}
        rivals={3}
        maxRivals={3}
        difficulty="normal"
        seed={1}
        onRivals={noop}
        onDifficulty={noop}
        onSeed={noop}
        onStart={noop}
        onBack={noop}
      />,
    );
    for (const d of data.pve.difficulties) expect(html).toContain(d.name);
    for (const m of data.global.maps) expect(html).toContain(m.name);
    // Rival, dificultad y mapa.
    expect(html.match(/class="sel"/g)).toHaveLength(3);
  });

  it('los resultados marcan al ganador y listan las estadísticas', () => {
    const html = render(
      <Results
        title="¡Victoria!"
        reason="x"
        minutes={5}
        rows={[
          {
            id: 1,
            nick: 'Ana',
            winner: true,
            goldMined: 100,
            creaturesLost: 2,
            creaturesAttracted: 9,
            heartDamage: 4000,
          },
          {
            id: 2,
            nick: 'Bot',
            winner: false,
            goldMined: 50,
            creaturesLost: 7,
            creaturesAttracted: 9,
            heartDamage: 4000,
          },
        ]}
        onAgain={noop}
        onMenu={noop}
      />,
    );
    expect(html).toContain('¡Victoria!');
    expect(html).toContain('Ana');
    expect(html.match(/class="winner"/g)).toHaveLength(1);
  });
});

describe('menú de ajustes en partida', () => {
  const props = {
    saveMessage: null,
    confirming: null,
    onResume: noop,
    onSave: noop,
    onNewGame: noop,
    onMainMenu: noop,
    onCancelConfirm: noop,
  } as const;

  it('en local ofrece continuar, guardar, nueva partida y volver al menú', () => {
    const html = render(<SettingsMenu {...props} local={true} />);
    for (const t of ['Continuar', 'Guardar partida', 'Nueva partida', 'Volver al menú'])
      expect(html).toContain(t);
    expect(html).toContain('pausa');
  });

  it('en red no se puede guardar y salir avisa de que es rendirse', () => {
    expect(render(<SettingsMenu {...props} local={false} />)).not.toContain('Guardar partida');
    const confirm = render(<SettingsMenu {...props} local={false} confirming="menu" />);
    expect(confirm).toContain('rendirse');
  });

  it('rendirse está en Ajustes (solo si se puede) y pide confirmación en su propia pantalla', () => {
    expect(render(<SettingsMenu {...props} local={true} />)).not.toContain('Rendirse');
    expect(
      render(<SettingsMenu {...props} local={true} canSurrender onSurrender={noop} />),
    ).toContain('Rendirse');
    const confirm = render(
      <SettingsMenu
        {...props}
        local={true}
        canSurrender
        onSurrender={noop}
        confirming="surrender"
      />,
    );
    expect(confirm).toContain('¿Rendirte?');
    expect(confirm).toContain('Sí, rendirme');
    expect(confirm).toContain('No, seguir jugando');
  });

  it('muestra el resultado de guardar', () => {
    const html = render(<SettingsMenu {...props} local={true} saveMessage="Partida guardada." />);
    expect(html).toContain('Partida guardada.');
  });

  it('volumen, calidad gráfica y Controles', () => {
    const html = render(
      <SettingsMenu
        {...props}
        local={true}
        volume={0.4}
        onVolume={noop}
        graphics="low"
        onCycleGraphics={noop}
      />,
    );
    expect(html).toContain('Volumen: 40 %');
    expect(html).toContain('type="range"');
    expect(html).toContain('Calidad gráfica: Baja');
    expect(html).toContain('Controles');
    // Sin sus callbacks no salen.
    const bare = render(<SettingsMenu {...props} local={true} />);
    expect(bare).not.toContain('Volumen');
    expect(bare).not.toContain('Calidad gráfica');
  });
});
