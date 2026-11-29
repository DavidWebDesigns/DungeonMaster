/**
 * Guarda de contenido: si se añade una criatura, sala, trampa o hechizo a /data sin darle su aspecto o sus textos
 * en el cliente, esta prueba falla y dice qué falta (en vez de que el juego muestre un cubo magenta).
 * Cómo añadir contenido: docs/CONTENIDO.md.
 */
import { describe, expect, it } from 'vitest';
import { loadGameData } from './data/loadGameData';
import { CREATURE_LOOKS, TRAP_LOOKS } from './render/creatureStyle';
import { ROOM_COLORS } from './render/palette';
import { keyAction, menuEntries, SLOT_KEYS } from './input/keymap';
import { advisorKnowsCreatures } from './ui/advisor';

const data = loadGameData();

describe('todo el contenido de /data tiene su parte en el cliente', () => {
  it('cada criatura tiene aspecto (placeholder por rol)', () => {
    const missing = data.creatures
      .filter((c) => c.id !== 'imp' && !CREATURE_LOOKS[c.id])
      .map((c) => c.id);
    expect(
      missing,
      `faltan en CREATURE_LOOKS (render/creatureStyle.ts): ${missing.join(', ')}`,
    ).toEqual([]);
  });

  it('cada sala tiene color', () => {
    const missing = data.rooms.filter((r) => !ROOM_COLORS[r.id]).map((r) => r.id);
    expect(missing, `faltan en ROOM_COLORS (render/palette.ts): ${missing.join(', ')}`).toEqual([]);
  });

  it('cada trampa tiene aspecto', () => {
    const missing = data.traps.filter((t) => !TRAP_LOOKS[t.id]).map((t) => t.id);
    expect(
      missing,
      `faltan en TRAP_LOOKS (render/creatureStyle.ts): ${missing.join(', ')}`,
    ).toEqual([]);
  });

  it('cada menú de la barra cabe en las teclas 1 a 9 y 0, y cada tecla elige su opción', () => {
    for (const menu of ['rooms', 'traps', 'structures', 'spells', 'orders'] as const) {
      const entries = menuEntries(menu, data);
      expect(
        entries.length,
        `el menú ${menu} tiene más de ${SLOT_KEYS.length} opciones: hace falta partirlo en grupos (input/keymap.ts)`,
      ).toBeLessThanOrEqual(SLOT_KEYS.length);
      entries.forEach((entry, i) =>
        expect(keyAction(SLOT_KEYS[i]!, data, { menu }), `${menu} ${SLOT_KEYS[i]}`).toEqual({
          type: 'tool',
          tool: entry,
        }),
      );
    }
    // Todas las salas construibles, trampas, puertas y hechizos están en algún menú.
    const all = (['rooms', 'traps', 'structures', 'spells'] as const).flatMap((m) =>
      menuEntries(m, data),
    );
    expect(all.length).toBe(
      data.rooms.filter((r) => r.buildable).length + data.traps.length + data.spells.length + 2,
    );
  });

  it('los requisitos de las salas son salas construibles', () => {
    for (const r of data.rooms)
      for (const req of r.requiresRooms ?? [])
        expect(data.rooms.find((x) => x.id === req)?.buildable, `${r.id} pide ${req}`).toBe(true);
  });

  it('las criaturas que llegan por el Portal piden salas que existen y se pueden construir', () => {
    for (const c of data.creatures.filter((k) => k.attraction)) {
      for (const req of c.attraction!.requires) {
        const room = data.rooms.find((r) => r.id === req.room);
        expect(room?.buildable, `${c.id} pide la sala ${req.room}`).toBe(true);
      }
    }
  });

  it('las trampas exigen una sala que se puede construir', () => {
    for (const t of data.traps)
      for (const req of t.requiresRooms)
        expect(data.rooms.find((r) => r.id === req)?.buildable, `${t.id} pide ${req}`).toBe(true);
  });

  it('el consejero sabe nombrar a todas las criaturas (a partir de los datos)', () => {
    expect(advisorKnowsCreatures(data)).toEqual([]);
  });

  it('cada hechizo tiene su texto de ayuda en el HUD', async () => {
    const { buildHudModel } = await import('./ui/hudModel');
    const { Sandbox } = await import('./sandbox/sandbox');
    const m = buildHudModel(new Sandbox(data, 1).state, data, 1, { kind: 'dig' }, []);
    for (const sp of m.spells) expect(sp.hint, sp.id).not.toBe(sp.name);
  });
});
