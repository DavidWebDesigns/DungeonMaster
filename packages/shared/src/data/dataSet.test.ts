import { describe, expect, it } from 'vitest';
import { dataSetWithMap, parseDataSet, type DataResult } from './dataSet';
import { realRawData } from './testUtils';

/* eslint-disable @typescript-eslint/no-explicit-any -- las pruebas rompen los JSON a propósito */

function errorsOf(result: DataResult) {
  expect(result.ok).toBe(false);
  return result.ok ? [] : result.errors;
}

function expectError(result: DataResult, file: string, fragment: string | RegExp) {
  const errors = errorsOf(result);
  const match = errors.find(
    (e) =>
      e.file === file &&
      (typeof fragment === 'string'
        ? `${e.path} ${e.message}`.includes(fragment)
        : fragment.test(`${e.path} ${e.message}`)),
  );
  expect(
    match,
    `se esperaba un error en ${file} con "${String(fragment)}"; hubo:\n${JSON.stringify(errors, null, 2)}`,
  ).toBeDefined();
}

describe('datos reales de /data/mvp', () => {
  it('pasan la validación de esquemas y referencias cruzadas', () => {
    const result = parseDataSet(realRawData());
    if (!result.ok) throw new Error(JSON.stringify(result.errors, null, 2));
    expect(result.data.creatures.map((c) => c.id)).toEqual([
      'imp',
      'goblin',
      'troll',
      'warlock',
      'bileDemon',
      'executioner',
      'torturer',
      'salamander',
      'skeleton',
      'witch',
      'vampire',
      'darkKnight',
      'fallenAngel',
      'bandit',
      'banditArcher',
      'assassin',
      'ghost',
    ]);
    expect(result.data.spells).toHaveLength(8);
    expect(result.data.traps.map((t) => t.id)).toEqual([
      'spikeTrap',
      'boulderTrap',
      'crushingWalls',
      'frostTrap',
      'fireTrap',
      'lightningTrap',
      'arrowTrap',
      'flameThrower',
      'glueTrap',
      'poisonCloud',
      'basicDoor',
      'reinforcedDoor',
      'stoneWall',
      'obsidianWall',
      'spikedWall',
    ]);
  });

  it('contienen las cifras clave del plan (sección 6)', () => {
    const result = parseDataSet(realRawData());
    if (!result.ok) throw new Error('datos inválidos');
    const { global, creatures, rooms, mood, progression } = result.data;
    expect(global.tickRate).toBe(10);
    expect(global.startingGold).toBe(5000);
    expect(global.heart.hp).toBe(8000);
    expect(creatures.find((c) => c.id === 'bileDemon')?.base.lairTiles).toBe(2);
    expect(rooms.find((r) => r.id === 'treasury')?.goldCapacityPerTile).toBe(1000);
    expect(mood.needs.wage.weight + mood.needs.lair.weight + mood.needs.food.weight).toBe(50);
    expect(progression.maxLevel).toBe(15);
    expect(progression.xpToNextLevel.slice(0, 4)).toEqual([100, 250, 450, 700]);
  });
});

describe('errores de esquema', () => {
  it('rechaza una vida negativa e indica archivo y ruta', () => {
    const raw = realRawData();
    (raw.creatures as any)[1].base.hp = -5;
    expectError(parseDataSet(raw), 'creatures.json', '[1].base.hp');
  });

  it('rechaza campos desconocidos (errores de tipeo)', () => {
    const raw = realRawData();
    (raw.global as any).startingGlod = 100;
    expectError(parseDataSet(raw), 'global.json', /startingGlod|Unrecognized/i);
  });

  it('rechaza un muro con `sealed` que no es verdadero o falso', () => {
    const raw = realRawData();
    const i = (raw.traps as any[]).findIndex((t) => t.id === 'stoneWall');
    (raw.traps as any)[i].sealed = 'sí';
    expectError(parseDataSet(raw), 'traps.json', `[${i}].sealed`);
  });

  it('rechaza pinchos (`thornsFraction`) en una puerta que no es muro', () => {
    const raw = realRawData();
    const i = (raw.traps as any[]).findIndex((t) => t.id === 'basicDoor');
    (raw.traps as any)[i].thornsFraction = 0.1;
    expectError(parseDataSet(raw), 'traps.json', `[${i}].thornsFraction`);
  });

  it('rechaza unos pinchos fuera de 0 a 1', () => {
    const raw = realRawData();
    const i = (raw.traps as any[]).findIndex((t) => t.id === 'spikedWall');
    (raw.traps as any)[i].thornsFraction = 1.5;
    expectError(parseDataSet(raw), 'traps.json', `[${i}].thornsFraction`);
  });
  it('rechaza un efecto de hechizo inexistente', () => {
    const raw = realRawData();
    (raw.spells as any)[0].effect = { type: 'meteor' };
    expectError(parseDataSet(raw), 'spells.json', '[0].effect');
  });

  it('rechaza un campo obligatorio ausente', () => {
    const raw = realRawData();
    delete (raw.economy as any).paydayIntervalSeconds;
    expectError(parseDataSet(raw), 'economy.json', 'paydayIntervalSeconds');
  });

  it('nombra el archivo del mapa cuando el mapa es inválido', () => {
    const raw = realRawData();
    (raw.map as any).width = 'grande';
    expectError(parseDataSet(raw), 'maps/map-4p-01.json', 'width');
  });
});

describe('errores de referencias cruzadas', () => {
  it('detecta una criatura que pide una sala inexistente', () => {
    const raw = realRawData();
    (raw.creatures as any)[1].attraction.requires[0].room = 'salaInventada';
    expectError(parseDataSet(raw), 'creatures.json', 'la sala "salaInventada" no existe');
  });

  it('el Casino exige todos sus datos', () => {
    for (const field of [
      'casinoTilesPerSeat',
      'casinoStaySeconds',
      'casinoSpendFraction',
      'casinoHouseShare',
      'casinoTrainingBonus',
      'casinoBonusSeconds',
    ]) {
      const raw = realRawData();
      delete (raw.rooms as any).find((r: any) => r.id === 'casino')[field];
      expectError(parseDataSet(raw), 'rooms.json', `la sala "casino" necesita ${field}`);
    }
  });

  it('detecta un enemigo natural inexistente', () => {
    const raw = realRawData();
    (raw.creatures as any)[2].enemies = ['dragon'];
    expectError(parseDataSet(raw), 'creatures.json', 'la criatura "dragon" no existe');
  });

  it('detecta un hueco entre bandas de ánimo', () => {
    const raw = realRawData();
    (raw.mood as any).bands[1].min = 70; // "Contento" pasa a 70..89, queda hueco 65..69
    expectError(parseDataSet(raw), 'mood.json', 'hueco o solape');
  });

  it('detecta umbrales de XP que no crecen', () => {
    const raw = realRawData();
    (raw.progression as any).xpToNextLevel = [100, 90, 450, 700];
    expectError(parseDataSet(raw), 'progression.json', 'crecientes');
  });

  it('detecta umbrales de XP que no cuadran con el nivel máximo', () => {
    const raw = realRawData();
    (raw.progression as any).maxLevel = 6;
    expectError(parseDataSet(raw), 'progression.json', 'maxLevel − 1');
  });

  it('detecta una sala obligatoria ausente', () => {
    const raw = realRawData();
    raw.rooms = (raw.rooms as any[]).filter((r) => r.id !== 'hatchery');
    expectError(parseDataSet(raw), 'rooms.json', 'falta la sala obligatoria "hatchery"');
  });

  it('detecta un parámetro de sala ausente', () => {
    const raw = realRawData();
    const training = (raw.rooms as any[]).find((r) => r.id === 'trainingRoom');
    delete training.trainingMaxLevel;
    expectError(parseDataSet(raw), 'rooms.json', 'trainingMaxLevel');
  });

  it('el Foso de combate, la Biblioteca y el Templo exigen sus datos nuevos', () => {
    const cases: Array<[string, string]> = [
      ['combatPit', 'trainingMinLevel'],
      ['combatPit', 'trainingMaxLevel'],
      ['library', 'researchXpPerSecond'],
      ['library', 'researchMaxLevel'],
      ['temple', 'prayManaPerSecond'],
      ['prison', 'prisonSeconds'],
      ['prison', 'prisonersPerTile'],
    ];
    for (const [room, field] of cases) {
      const raw = realRawData();
      delete (raw.rooms as any[]).find((r) => r.id === room)[field];
      expectError(parseDataSet(raw), 'rooms.json', `la sala "${room}" necesita ${field}`);
    }
  });

  it('el Foso empieza donde acaba la Sala de entrenamiento y no pasa del nivel máximo', () => {
    const pit = (raw: any) => (raw.rooms as any[]).find((r) => r.id === 'combatPit');
    let raw = realRawData();
    pit(raw).trainingMinLevel = 8;
    expectError(parseDataSet(raw), 'rooms.json', 'combatPit.trainingMinLevel');
    raw = realRawData();
    pit(raw).trainingMaxLevel = 99;
    expectError(parseDataSet(raw), 'rooms.json', 'combatPit.trainingMaxLevel supera');
    raw = realRawData();
    (raw.rooms as any[]).find((r) => r.id === 'library').researchMaxLevel = 99;
    expectError(parseDataSet(raw), 'rooms.json', 'researchMaxLevel supera');
  });

  it('detecta que el Imp no puede llegar por el Portal', () => {
    const raw = realRawData();
    (raw.creatures as any)[0].attraction = { requires: [{ room: 'lair' }], attractWeight: 1 };
    expectError(parseDataSet(raw), 'creatures.json', 'Imp');
  });

  it('detecta una fila del mapa con longitud incorrecta', () => {
    const raw = realRawData();
    (raw.map as any).rows[10] = '###';
    expectError(parseDataSet(raw), 'maps/map-4p-01.json', 'rows[10]');
  });

  it('detecta un carácter de mapa sin terreno', () => {
    const raw = realRawData();
    const rows = (raw.map as any).rows as string[];
    rows[20] = `${rows[20]!.slice(0, 30)}X${rows[20]!.slice(31)}`;
    expectError(parseDataSet(raw), 'maps/map-4p-01.json', '"X"');
  });

  it('detecta una Tesorería inicial demasiado pequeña para el oro inicial', () => {
    const raw = realRawData();
    (raw.global as any).startingGold = 50_000;
    expectError(parseDataSet(raw), 'maps/map-4p-01.json', 'no alcanza para el oro inicial');
  });

  it('detecta un Imp inicial fuera de suelo transitable', () => {
    const raw = realRawData();
    (raw.map as any).bases[0].imps[0] = { x: 0, y: 0 };
    expectError(parseDataSet(raw), 'maps/map-4p-01.json', 'no es transitable');
  });

  it('detecta salas iniciales solapadas', () => {
    const raw = realRawData();
    (raw.map as any).bases[0].rooms[0].rect = { x: 5, y: 5, w: 3, h: 3 };
    expectError(parseDataSet(raw), 'maps/map-4p-01.json', 'se solapan');
  });

  it('detecta esquinas de jugador inexistentes', () => {
    const raw = realRawData();
    (raw.global as any).players.cornersByPlayerCount['2'] = [0, 7];
    expectError(parseDataSet(raw), 'global.json', 'la esquina 7 no existe');
  });

  it('rechaza un radio de reclamo automático negativo o con decimales', () => {
    const raw = realRawData();
    (raw.global as any).work.autoClaimRadius = -3;
    expectError(parseDataSet(raw), 'global.json', 'work.autoClaimRadius');
    const raw2 = realRawData();
    (raw2.global as any).work.autoClaimRadius = 2.5;
    expectError(parseDataSet(raw2), 'global.json', 'work.autoClaimRadius');
  });

  it('rechaza un tiempo de comer que falte o no sea positivo', () => {
    const raw = realRawData();
    (raw.economy as any).eatSeconds = 0;
    expectError(parseDataSet(raw), 'economy.json', 'eatSeconds');
    const raw2 = realRawData();
    delete (raw2.economy as any).eatSeconds;
    expectError(parseDataSet(raw2), 'economy.json', 'eatSeconds');
  });

  it('rechaza un radio de refuerzo automático negativo o con decimales', () => {
    const raw = realRawData();
    (raw.global as any).work.autoReinforceRadius = -1;
    expectError(parseDataSet(raw), 'global.json', 'work.autoReinforceRadius');
    const raw2 = realRawData();
    (raw2.global as any).work.autoReinforceRadius = 1.5;
    expectError(parseDataSet(raw2), 'global.json', 'work.autoReinforceRadius');
  });

  it('detecta una esquina inexistente en el modo de un solo jugador', () => {
    const raw = realRawData();
    (raw.global as any).players.cornersByPlayerCount['1'] = [9];
    expectError(parseDataSet(raw), 'global.json', 'la esquina 9 no existe');
  });

  it('rechaza un factor de coste por tile menor que 1', () => {
    const raw = realRawData();
    (raw.economy as any).roomCostGrowthPerTile = 0.9;
    expectError(parseDataSet(raw), 'economy.json', 'roomCostGrowthPerTile');
  });

  it('rechaza una pausa de paseo con mínimo mayor que máximo', () => {
    const raw = realRawData();
    (raw.economy as any).wanderPauseSeconds = { min: 6, max: 2 };
    expectError(parseDataSet(raw), 'economy.json', 'wanderPauseSeconds');
  });

  it('rechaza una pausa de paseo negativa', () => {
    const raw = realRawData();
    (raw.economy as any).wanderPauseSeconds = { min: -1, max: 2 };
    expectError(parseDataSet(raw), 'economy.json', 'wanderPauseSeconds.min');
  });

  it('exige blocksSight en cada terreno', () => {
    const raw = realRawData();
    delete (raw.terrain as any)[1].blocksSight;
    expectError(parseDataSet(raw), 'terrain.json', '[1].blocksSight');
  });

  it('rechaza una recuperación de vida que no supere la fracción de huida', () => {
    const raw = realRawData();
    (raw.global as any).combat.recoverHpFraction = 0.2;
    expectError(parseDataSet(raw), 'global.json', 'recoverHpFraction');
  });

  it('rechaza un alcance a estructuras que no sea positivo', () => {
    const raw = realRawData();
    (raw.global as any).combat.structureReach = 0;
    expectError(parseDataSet(raw), 'global.json', 'combat.structureReach');
  });

  it('rechaza una veta infinita que también lleve oro finito o que no se pueda excavar', () => {
    const raw = realRawData();
    const t = (raw.terrain as any).find((x: any) => x.id === 'diamondVein');
    t.goldPerTile = 600;
    expectError(parseDataSet(raw), 'terrain.json', 'es infinita');
    const raw2 = realRawData();
    const t2 = (raw2.terrain as any).find((x: any) => x.id === 'diamondVein');
    t2.diggable = false;
    delete t2.digSeconds;
    delete t2.becomesOnDig;
    expectError(parseDataSet(raw2), 'terrain.json', 'tiene que ser excavable');
  });

  it('rechaza requisitos entre salas inexistentes, no construibles, a sí mismas o en ciclo', () => {
    const rooms = (raw: ReturnType<typeof realRawData>) => raw.rooms as any[];
    const raw = realRawData();
    rooms(raw).find((r) => r.id === 'library').requiresRooms = ['inventada'];
    expectError(parseDataSet(raw), 'rooms.json', 'la sala "inventada" no existe');
    const raw2 = realRawData();
    rooms(raw2).find((r) => r.id === 'library').requiresRooms = ['heart'];
    expectError(parseDataSet(raw2), 'rooms.json', 'no se puede construir');
    const raw3 = realRawData();
    rooms(raw3).find((r) => r.id === 'library').requiresRooms = ['library'];
    expectError(parseDataSet(raw3), 'rooms.json', 'no puede pedirse a sí misma');
    const raw4 = realRawData();
    rooms(raw4).find((r) => r.id === 'library').requiresRooms = ['trainingRoom'];
    rooms(raw4).find((r) => r.id === 'trainingRoom').requiresRooms = ['library'];
    expectError(parseDataSet(raw4), 'rooms.json', 'forman un ciclo');
    // Una cadena sin ciclo es válida.
    const ok = realRawData();
    rooms(ok).find((r) => r.id === 'library').requiresRooms = ['trainingRoom'];
    expect(parseDataSet(ok).ok).toBe(true);
  });

  it('rechaza cupos que apuntan a salas o criaturas inexistentes, a sí mismas o en ciclo', () => {
    const creature = (raw: ReturnType<typeof realRawData>, id: string) =>
      (raw.creatures as any[]).find((c) => c.id === id);
    const raw = realRawData();
    creature(raw, 'goblin').attraction.slots = { fromRoom: 'inventada', tilesPerSlot: 2 };
    expectError(parseDataSet(raw), 'creatures.json', 'la sala "inventada" no existe');
    const raw2 = realRawData();
    creature(raw2, 'goblin').attraction.slots = { fromRoom: 'library', tilesPerSlot: 2 };
    expectError(
      parseDataSet(raw2),
      'creatures.json',
      'tiene que estar también en attraction.requires',
    );
    const raw3 = realRawData();
    creature(raw3, 'troll').attraction.slots = { fromCreature: 'inventada', unlockEvery: 3 };
    expectError(parseDataSet(raw3), 'creatures.json', 'la criatura "inventada" no existe');
    const raw4 = realRawData();
    creature(raw4, 'troll').attraction.slots = { fromCreature: 'troll', unlockEvery: 3 };
    expectError(parseDataSet(raw4), 'creatures.json', 'de sí misma');
    const raw5 = realRawData();
    creature(raw5, 'troll').attraction.slots = { fromCreature: 'goblin', unlockEvery: 3 };
    creature(raw5, 'goblin').attraction.slots = { fromCreature: 'troll', unlockEvery: 3 };
    expectError(parseDataSet(raw5), 'creatures.json', 'forman un ciclo');
    const raw6 = realRawData();
    creature(raw6, 'troll').attraction.slots = { fromCreature: 'goblin', unlockEvery: 0 };
    expectError(parseDataSet(raw6), 'creatures.json', 'unlockEvery');
    const raw8 = realRawData();
    creature(raw8, 'goblin').attraction.slots = { fromRoom: 'lair', tilesPerSlot: 0 };
    expectError(parseDataSet(raw8), 'creatures.json', 'tilesPerSlot');
    const raw9 = realRawData();
    creature(raw9, 'troll').attraction.requires = [{ room: 'lair', minLevel: 11 }];
    expectError(parseDataSet(raw9), 'creatures.json', 'supera el máximo de "lair" (10)');
    const raw10 = realRawData();
    creature(raw10, 'troll').attraction.requires = [{ room: 'lair', minLevel: 0 }];
    expectError(parseDataSet(raw10), 'creatures.json', 'minLevel');
    const raw7 = realRawData();
    creature(raw7, 'goblin').attraction.maxPerPlayer = 0;
    expectError(parseDataSet(raw7), 'creatures.json', 'maxPerPlayer');
    // Cupos bien formados son válidos.
    const ok = realRawData();
    creature(ok, 'goblin').attraction.slots = { fromRoom: 'lair', tilesPerSlot: 4 };
    creature(ok, 'troll').attraction.slots = { fromCreature: 'goblin', unlockEvery: 3 };
    creature(ok, 'goblin').attraction.maxPerPlayer = 5;
    expect(parseDataSet(ok).ok).toBe(true);
  });

  it('una criatura sin cama debe no dormir y pedir una sala que no exista al empezar', () => {
    const goblin = (raw: ReturnType<typeof realRawData>) =>
      (raw.creatures as any[]).find((c) => c.id === 'goblin');
    const raw = realRawData();
    goblin(raw).base.lairTiles = 0;
    expectError(parseDataSet(raw), 'creatures.json', 'duerme: necesita cama');
    // Sin dormir, pero pidiendo solo la Tesorería (ya está en el mapa): llegaría en el minuto 0.
    const raw2 = realRawData();
    goblin(raw2).base.lairTiles = 0;
    goblin(raw2).needs.sleeps = false;
    goblin(raw2).attraction.requires = [{ room: 'treasury' }];
    expectError(parseDataSet(raw2), 'creatures.json', 'llegaría en el minuto 0');
    // Sin dormir y pidiendo una sala que hay que construir: válido.
    const ok = realRawData();
    goblin(ok).base.lairTiles = 0;
    goblin(ok).needs.sleeps = false;
    expect(parseDataSet(ok).ok).toBe(true);
  });

  it('rechaza habilidades mal definidas o que no cuadran con su criatura', () => {
    const ab = (raw: ReturnType<typeof realRawData>, id: string) =>
      (raw.abilities as any[]).find((a) => a.id === id);
    const cr = (raw: ReturnType<typeof realRawData>, id: string) =>
      (raw.creatures as any[]).find((c) => c.id === id);
    const raw = realRawData();
    ab(raw, 'torturerBind').creature = 'inventada';
    expectError(parseDataSet(raw), 'abilities.json', 'la criatura "inventada" no existe');
    const raw2 = realRawData();
    cr(raw2, 'torturer').abilities = ['torturerEnjoysPain'];
    expectError(parseDataSet(raw2), 'abilities.json', 'no lista la habilidad "torturerBind"');
    const raw3 = realRawData();
    cr(raw3, 'torturer').abilities.push('inventada');
    expectError(parseDataSet(raw3), 'creatures.json', 'la habilidad "inventada" no existe');
    const raw4 = realRawData();
    cr(raw4, 'goblin').abilities = ['torturerBind'];
    expectError(parseDataSet(raw4), 'creatures.json', 'pertenece a "torturer"');
    const raw5 = realRawData();
    ab(raw5, 'torturerBind').unlockLevel = 16;
    expectError(parseDataSet(raw5), 'abilities.json', 'por encima del tope de nivel');
    const raw6 = realRawData();
    delete ab(raw6, 'torturerBind').cooldownSeconds;
    expectError(parseDataSet(raw6), 'abilities.json', 'necesita cooldownSeconds');
    const raw7 = realRawData();
    ab(raw7, 'torturerBind').kind = 'passive';
    expectError(parseDataSet(raw7), 'abilities.json', 'no corresponde a una habilidad pasiva');
    const raw8 = realRawData();
    delete ab(raw8, 'fallenAngelDive').radiusTiles;
    expectError(parseDataSet(raw8), 'abilities.json', 'necesita radiusTiles');
    const raw9 = realRawData();
    ab(raw9, 'fallenAngelFlight').effect.terrains = ['nada'];
    expectError(parseDataSet(raw9), 'abilities.json', 'el terreno "nada" no existe');
    const rawPhase = realRawData();
    ab(rawPhase, 'ghostPhase').effect.maxThickness = 0;
    expectError(parseDataSet(rawPhase), 'abilities.json', 'effect.maxThickness');
    const rawMagic = realRawData();
    for (const c of rawMagic.creatures as any[])
      c.flags = c.flags.filter((f: string) => f !== 'magicDamage');
    expectError(parseDataSet(rawMagic), 'abilities.json', 'magicDamage');
    const raw10 = realRawData();
    ab(raw10, 'vampireUndying').effect.requiresRoom = 'nada';
    expectError(parseDataSet(raw10), 'abilities.json', 'la sala "nada" no existe');
    const rawRegen = realRawData();
    ab(rawRegen, 'skeletonRegen').effect.roomBonus.room = 'nada';
    expectError(parseDataSet(rawRegen), 'abilities.json', 'effect.roomBonus.room');
    const raw11 = realRawData();
    ab(raw11, 'torturerBind').effect.status = 'volar';
    expectError(parseDataSet(raw11), 'abilities.json', 'effect.status');
    const raw12 = realRawData();
    (raw12.abilities as any[]).push(structuredClone(ab(raw12, 'torturerBind')));
    expectError(parseDataSet(raw12), 'abilities.json', 'id repetido');
  });

  it('rechaza ajustes de combate que no tengan sentido', () => {
    const raw = realRawData();
    (raw.global as any).combat.retaliationSeconds = 0;
    expectError(parseDataSet(raw), 'global.json', 'combat.retaliationSeconds');
    const raw2 = realRawData();
    (raw2.global as any).combat.standoffFactor = 1.5;
    expectError(parseDataSet(raw2), 'global.json', 'combat.standoffFactor');
    const raw3 = realRawData();
    delete (raw3.global as any).combat.wakeOnAttackSeconds;
    expectError(parseDataSet(raw3), 'global.json', 'combat.wakeOnAttackSeconds');
  });

  it('rechaza un máximo de tiles ausente, en salas que no se construyen o menor que el tamaño mínimo', () => {
    const room = (raw: ReturnType<typeof realRawData>, id: string) =>
      (raw.rooms as any[]).find((r) => r.id === id);
    const raw = realRawData();
    delete room(raw, 'lair').maxTiles;
    expectError(parseDataSet(raw), 'rooms.json', 'necesita maxTiles');
    const raw2 = realRawData();
    room(raw2, 'heart').maxTiles = 10;
    expectError(parseDataSet(raw2), 'rooms.json', 'no lleva maxTiles');
    const raw3 = realRawData();
    room(raw3, 'trainingRoom').minSize = { w: 4, h: 4 };
    expectError(parseDataSet(raw3), 'rooms.json', 'menor que el tamaño mínimo');
    const raw4 = realRawData();
    room(raw4, 'treasury').maxTiles = 8; // las Tesorerías iniciales del mapa tienen 9 tiles
    expectError(parseDataSet(raw4), 'maps/map-4p-01.json', 'más que su máximo (8)');
    const raw5 = realRawData();
    room(raw5, 'lair').maxTiles = 0;
    expectError(parseDataSet(raw5), 'rooms.json', 'maxTiles');
  });

  it('rechaza límites de red que no sean positivos', () => {
    const raw = realRawData();
    (raw.global as any).connection.maxMessagesPerSecond = 0;
    expectError(parseDataSet(raw), 'global.json', 'connection.maxMessagesPerSecond');
    const raw2 = realRawData();
    delete (raw2.global as any).connection.maxPayloadBytes;
    expectError(parseDataSet(raw2), 'global.json', 'connection.maxPayloadBytes');
    const raw3 = realRawData();
    (raw3.global as any).connection.maxRooms = -1;
    expectError(parseDataSet(raw3), 'global.json', 'connection.maxRooms');
  });

  it('rechaza un pve.json con dificultad por defecto inexistente, repetida o demasiados rivales', () => {
    const raw = realRawData();
    (raw.pve as any).defaultDifficulty = 'imposible';
    expectError(parseDataSet(raw), 'pve.json', 'defaultDifficulty');
    const raw2 = realRawData();
    (raw2.pve as any).difficulties[1].id = (raw2.pve as any).difficulties[0].id;
    expectError(parseDataSet(raw2), 'pve.json', 'dificultad repetida');
    const raw3 = realRawData();
    (raw3.pve as any).defaultRivals = 4;
    expectError(parseDataSet(raw3), 'pve.json', 'defaultRivals');
    const raw4 = realRawData();
    (raw4.pve as any).speeds = [2, 4];
    expectError(parseDataSet(raw4), 'pve.json', 'speeds');
    const raw5 = realRawData();
    (raw5.pve as any).difficulties[0].bot.targetImps = 0;
    expectError(parseDataSet(raw5), 'pve.json', 'difficulties[0].bot.targetImps');
  });

  it('detecta una trampa que exige una sala inexistente o no construible', () => {
    const raw = realRawData();
    (raw.traps as any)[0].requiresRooms = ['inventada'];
    expectError(parseDataSet(raw), 'traps.json', '[0].requiresRooms[0]');
    const raw2 = realRawData();
    (raw2.traps as any)[0].requiresRooms = ['heart'];
    expectError(parseDataSet(raw2), 'traps.json', 'no se puede construir');
  });

  it('rechaza un nivel de sala exigido por una trampa o por la mejora de trampas que no existe o no se alcanza', () => {
    const raw = realRawData();
    const arrow = (raw.traps as any).find((t: any) => t.id === 'arrowTrap');
    arrow.requiresRoomLevel = { room: 'heart', minLevel: 1 };
    expectError(parseDataSet(raw), 'traps.json', 'requiresRoomLevel');
    const raw2 = realRawData();
    (raw2.traps as any).find((t: any) => t.id === 'arrowTrap').requiresRoomLevel.minLevel = 11;
    expectError(parseDataSet(raw2), 'traps.json', 'supera el máximo');
    const raw3 = realRawData();
    (raw3.global as any).trapUpgrade.requires.room = 'inventada';
    expectError(parseDataSet(raw3), 'global.json', 'trapUpgrade.requires');
    const raw4 = realRawData();
    (raw4.global as any).trapUpgrade.requires.minLevel = 12;
    expectError(parseDataSet(raw4), 'global.json', 'supera el máximo');
  });

  it('rechaza un Imp que no se pueda pagar con el maná máximo y exige los bonos de Biblioteca, Templo y Cementerio', () => {
    const raw = realRawData();
    (raw.spells as any).find((s: any) => s.id === 'createImp').manaPerImp = 200;
    expectError(parseDataSet(raw), 'spells.json', 'más que el máximo');
    for (const [room, field] of [
      ['library', 'spellCooldownBonus'],
      ['temple', 'manaRegenBonus'],
      ['graveyard', 'manaMaxBonus'],
    ] as const) {
      const r = realRawData();
      delete (r.rooms as any).find((x: any) => x.id === room)[field];
      expectError(parseDataSet(r), 'rooms.json', field);
    }
    const bad = realRawData();
    (bad.rooms as any).find((x: any) => x.id === 'library').spellCooldownBonus.perTile = -1;
    expect(parseDataSet(bad).ok).toBe(false);
  });

  it('rechaza valores imposibles en los números nuevos (asedio, Imps, obsidiana, Guarida, pozos y oro)', () => {
    const cases: Array<(r: any) => void> = [
      (r) => (r.global.combat.heartSiegeRadius = -1),
      (r) => (r.global.imps.leveling.speedPerLevel = -0.1),
      (r) => (r.global.imps.leveling.workPerLevel = -0.1),
      (r) => (r.traps.find((t: any) => t.id === 'obsidianWall').impDamagePerSecond = 0),
      (r) => (r.rooms.find((x: any) => x.id === 'lair').extraBedsAtMaxLevel = 0),
      (r) => (r.rooms.find((x: any) => x.id === 'lair').portalSpeedAtMaxLevel = -0.25),
      (r) => (r.global.pools.minSpacing = 0),
      (r) => (r.global.goldRespawn.intervalSeconds = 0),
      (r) => (r.pve.difficulties[2].bot.useHaste = 'sí'),
    ];
    for (const breakIt of cases) {
      const raw = realRawData();
      breakIt(raw);
      expect(parseDataSet(raw).ok, String(breakIt)).toBe(false);
    }
  });

  it('exige el tiempo de prisión de la Cámara de tortura y una criatura invocada que exista', () => {
    const raw = realRawData();
    delete (raw.rooms as any).find((r: any) => r.id === 'tortureChamber').prisonSeconds;
    expectError(parseDataSet(raw), 'rooms.json', 'prisonSeconds');
    const raw2 = realRawData();
    (raw2.rooms as any).find((r: any) => r.id === 'graveyard').summonCreature = 'inventada';
    expectError(parseDataSet(raw2), 'rooms.json', 'summonCreature');
    const raw3 = realRawData();
    (raw3.global as any).imps.leveling.maxLevel = 0;
    expect(parseDataSet(raw3).ok).toBe(false);
  });

  it('rechaza un hechizo o un oro de sala que pidan un nivel de sala imposible', () => {
    const raw = realRawData();
    (raw.spells as any).find((s: any) => s.id === 'possess').requiresRoomLevel.minLevel = 11;
    expectError(parseDataSet(raw), 'spells.json', 'requiresRoomLevel');
    const raw2 = realRawData();
    (raw2.spells as any).find((s: any) => s.id === 'possess').requiresRoomLevel.room = 'heart';
    expectError(parseDataSet(raw2), 'spells.json', 'requiresRoomLevel');
    const raw3 = realRawData();
    (raw3.rooms as any).find((r: any) => r.id === 'treasury').goldPulse.minLevel = 11;
    expectError(parseDataSet(raw3), 'rooms.json', 'goldPulse');
  });

  it('rechaza un veneno sin intervalo positivo y un temblor que quite más que toda la vida', () => {
    const raw = realRawData();
    (raw.global as any).poison.intervalSeconds = 0;
    expect(parseDataSet(raw).ok).toBe(false);
    const raw2 = realRawData();
    (raw2.spells as any).find((s: any) => s.id === 'quake').effect.maxHpFraction = 1.5;
    expect(parseDataSet(raw2).ok).toBe(false);
  });

  it('exige vida y desgaste a las físicas y usos a las elementales, sin mezclar', () => {
    const trap = (raw: ReturnType<typeof realRawData>, id: string) =>
      (raw.traps as any[]).find((t) => t.id === id);
    const raw = realRawData();
    delete trap(raw, 'spikeTrap').wearPerTrigger;
    expectError(parseDataSet(raw), 'traps.json', 'es física: necesita wearPerTrigger o uses');
    const raw2 = realRawData();
    delete trap(raw2, 'frostTrap').uses;
    expectError(parseDataSet(raw2), 'traps.json', 'es elemental: necesita uses');
    const raw3 = realRawData();
    trap(raw3, 'spikeTrap').uses = 5;
    expectError(parseDataSet(raw3), 'traps.json', 'solo uno de los dos');
    const raw4 = realRawData();
    trap(raw4, 'fireTrap').wearPerTrigger = 100;
    expectError(parseDataSet(raw4), 'traps.json', 'es elemental: se gasta por usos');
    // Todas las trampas tienen vida (también las elementales: los enemigos pueden atacarlas).
    const raw6 = realRawData();
    delete trap(raw6, 'fireTrap').hp;
    expectError(parseDataSet(raw6), 'traps.json', 'hp');
    const raw7 = realRawData();
    (raw7.global as any).work.trapRepairHpPerSecond = 0;
    expectError(parseDataSet(raw7), 'global.json', 'work.trapRepairHpPerSecond');
    const raw5 = realRawData();
    trap(raw5, 'lightningTrap').effect.falloff = 2;
    expectError(parseDataSet(raw5), 'traps.json', 'falloff');
  });

  it('detecta ids de trampa repetidos, un radio de disparo diminuto y un daño no positivo', () => {
    const raw = realRawData();
    (raw.traps as any)[1].id = (raw.traps as any)[0].id;
    expectError(parseDataSet(raw), 'traps.json', 'id repetido');
    const raw2 = realRawData();
    (raw2.traps as any)[0].triggerRadius = 0.2;
    expectError(parseDataSet(raw2), 'traps.json', '[0].triggerRadius');
    const raw3 = realRawData();
    (raw3.traps as any)[0].effect.damage = 0;
    expectError(parseDataSet(raw3), 'traps.json', '[0].effect.damage');
  });

  it('exige la Cámara de tortura entre las salas obligatorias y que las criaturas que atrae existan', () => {
    const raw = realRawData();
    raw.rooms = (raw.rooms as any[]).filter((r) => r.id !== 'tortureChamber');
    expectError(parseDataSet(raw), 'rooms.json', 'falta la sala obligatoria "tortureChamber"');
  });
});

describe('tamaños de mapa (global.maps)', () => {
  const base = () => {
    const r = parseDataSet(realRawData());
    if (!r.ok) throw new Error('datos reales inválidos');
    return r.data;
  };

  it('el mapa por defecto debe estar en la lista', () => {
    const raw = realRawData() as any;
    raw.global.maps = raw.global.maps.filter((m: any) => m.id !== 'map-4p-01');
    expectError(parseDataSet(raw), 'global.json', 'no está en la lista');
  });

  it('no se puede repetir un mapa', () => {
    const raw = realRawData() as any;
    raw.global.maps.push({ ...raw.global.maps[0] });
    expectError(parseDataSet(raw), 'global.json', 'mapa repetido');
  });

  it('cambiar de mapa reemplaza el mapa y su tamaño en global', () => {
    const map = structuredClone((realRawData() as any).map);
    map.id = 'map-4p-small';
    const r = dataSetWithMap(base(), map);
    if (!r.ok) throw new Error(JSON.stringify(r.errors));
    expect(r.data.global.map.id).toBe('map-4p-small');
  });

  it('rechaza un mapa que no está en global.maps', () => {
    const map = structuredClone((realRawData() as any).map);
    map.id = 'inventado';
    expectError(dataSetWithMap(base(), map), 'maps/inventado.json', 'global.maps');
  });

  it('rechaza un mapa roto con las mismas comprobaciones que el de por defecto', () => {
    const map = structuredClone((realRawData() as any).map);
    map.id = 'map-4p-large';
    map.rows.pop();
    expectError(dataSetWithMap(base(), map), 'maps/map-4p-large.json', 'filas');
  });
});
