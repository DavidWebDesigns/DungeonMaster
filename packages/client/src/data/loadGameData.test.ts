import { describe, expect, it } from 'vitest';
import { dataForMap, loadGameData, rawGameData } from './loadGameData';

describe('loadGameData', () => {
  it('carga y valida los datos reales', () => {
    const data = loadGameData();
    expect(data.map.width).toBe(64);
    expect(data.global.tickRate).toBe(10);
    expect(data.rooms.filter((r) => r.buildable)).toHaveLength(12);
  });

  it('falla con un mensaje que dice qué archivo está roto', () => {
    const raw = rawGameData();
    const broken = structuredClone(raw) as { global: { startingGold: number } };
    broken.global.startingGold = -1;
    expect(() => loadGameData(broken as unknown as typeof raw)).toThrow(/global\.json/);
  });
});

describe('dataForMap', () => {
  const data = loadGameData();

  it('hay datos para cada tamaño de global.maps, con su ancho', () => {
    const widths = data.global.maps.map((m) => dataForMap(data, m.id).map.width);
    expect(widths).toEqual([48, 64, 80]);
  });

  it('el mapa por defecto devuelve los mismos datos y uno desconocido falla', () => {
    expect(dataForMap(data, data.map.id)).toBe(data);
    expect(() => dataForMap(data, 'inventado')).toThrow(/desconocido/);
  });
});
