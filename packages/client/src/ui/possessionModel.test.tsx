import { describe, expect, it } from 'vitest';
import { render } from 'preact-render-to-string';
import { newCreature, rulesOf } from '@dm/shared';
import { loadGameData } from '../data/loadGameData';
import { Sandbox } from '../sandbox/sandbox';
import { firstPersonPose } from '../render/cameraMath';
import { Hud } from './Hud';
import { buildHudModel } from './hudModel';
import { possessMoveFromKeys, possessionModel, sameMove } from './possessionModel';

const data = loadGameData();

describe('posesión: teclas', () => {
  it('W S avanzan y retroceden, A D giran, Q E van de lado; dos opuestas se anulan', () => {
    expect(possessMoveFromKeys(new Set())).toEqual({ forward: 0, strafe: 0, turn: 0 });
    expect(possessMoveFromKeys(new Set(['w']))).toEqual({ forward: 1, strafe: 0, turn: 0 });
    expect(possessMoveFromKeys(new Set(['s', 'a']))).toEqual({ forward: -1, strafe: 0, turn: -1 });
    expect(possessMoveFromKeys(new Set(['e', 'd']))).toEqual({ forward: 0, strafe: 1, turn: 1 });
    expect(possessMoveFromKeys(new Set(['w', 's']))).toEqual({ forward: 0, strafe: 0, turn: 0 });
    expect(sameMove({ forward: 1, strafe: 0, turn: 0 }, { forward: 1, strafe: 0, turn: 0 })).toBe(
      true,
    );
    expect(sameMove({ forward: 1, strafe: 0, turn: 0 }, { forward: 1, strafe: 0, turn: 1 })).toBe(
      false,
    );
  });

  it('la cámara en primera persona mira hacia el rumbo de la criatura', () => {
    const p = firstPersonPose(10, 20, 0.5, 0);
    expect(p.target[2]).toBeGreaterThan(p.position[2]);
    expect(p.target[0]).toBeCloseTo(10, 5);
    const q = firstPersonPose(10, 20, 0.5, Math.PI / 2);
    expect(q.target[0]).toBeGreaterThan(q.position[0]);
    expect(p.position[1]).toBe(0.5);
  });
});

describe('posesión: interfaz', () => {
  function possessedSandbox() {
    const sb = new Sandbox(data, 1);
    const c = newCreature(sb.state, rulesOf(data), 1, 'witch', 9 * 64 + 9);
    c.level = 5;
    sb.state.creatures.push(c);
    sb.state.players[0]!.possessId = c.id;
    return { sb, c };
  }

  it('sin posesión no hay modelo; con ella, el golpe (tecla 1) y las habilidades activas (2 en adelante)', () => {
    const sb = new Sandbox(data, 1);
    expect(possessionModel(sb.state, data, 1)).toBeNull();
    const { sb: s2, c } = possessedSandbox();
    c.abilityReady['witchCurse'] = s2.state.tick + 50;
    const m = possessionModel(s2.state, data, 1)!;
    expect(m.unit.name).toBe('Bruja');
    expect(m.abilities[0]).toMatchObject({ slot: 0, key: '1', name: 'Golpe', cooldownLeft: 0 });
    expect(m.abilities.length).toBeGreaterThan(1);
    expect(m.abilities.map((a) => a.key)).toEqual(m.abilities.map((_, i) => String(i + 1)));
    const curse = m.abilities.find((a) => a.name === 'Maldición');
    if (curse) expect(curse.cooldownLeft).toBeCloseTo(5, 5);
  });

  it('el HUD de la posesión enseña retrato, barra de habilidades y cómo salir, sin la barra de construir', () => {
    const { sb } = possessedSandbox();
    const model = buildHudModel(sb.state, data, 1, { kind: 'dig' }, []);
    const possession = possessionModel(sb.state, data, 1);
    const out = render(<Hud model={model} onTool={() => {}} possession={possession} />);
    expect(out).toContain('possess-bar');
    expect(out).toContain('unit-portrait');
    expect(out).toContain('Golpe');
    expect(out).toContain('X: salir');
    expect(out).not.toContain('btn category');
  });
});
