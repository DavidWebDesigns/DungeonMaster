# Cómo añadir contenido

El juego está pensado para crecer con más criaturas, salas, trampas y hechizos **sin tocar la lógica**. Todo lo que cambia el juego
vive en `/data/mvp/*.json`; el código solo lo interpreta. Esta guía dice qué tocar en cada caso y qué prueba te avisa si falta algo.

> Antes de nada: `pnpm check` valida los datos (`pnpm validate-data`) y falla con un mensaje que dice el archivo y la ruta del error.
> La prueba `packages/client/src/content.test.ts` falla si añades contenido sin su parte visual.

## Añadir una criatura

1. **`data/mvp/creatures.json`**: una entrada nueva (copia una existente). Campos: `id` (camelCase), `name`, `gender` (`m` o `f`, para que el
   consejero diga "un Verdugo" / "una Torturadora"), `modelId`, `tier`, `jobClass`, `fightStyle`, `base` (vida, daño, intervalo, alcance,
   velocidad, sueldo, tiles de cama), `needs`, `attraction` (qué salas pide y su peso) y `flags`.
2. **Cómo llega:** `attraction.requires` lista las salas que el jugador debe tener (cada una con `minTiles` opcional). El Portal la atrae si se cumplen
   y hay cama libre. Una criatura sin `attraction` (`null`) no llega sola (como el Imp). Los **cupos** (`attraction.slots`) limitan cuántas puede
   tener: `{ "fromRoom": "lair", "tilesPerSlot": 2 }` = 1 por cada 2 tiles de Guarida; `{ "fromCreature": "goblin", "unlockEvery": 10 }` = 1 por cada 10 goblins vivos;
   `maxPerPlayer` es un tope duro. Una criatura sin cama (`lairTiles` 0) no puede dormir y debe pedir una sala que no exista al empezar.
3. **`packages/client/src/render/creatureStyle.ts` → `CREATURE_LOOKS`**: color, radio y altura del cuerpo; y en **`render/models.ts` →
   `CREATURE_BUILDERS`**, sus piezas (ojos, manos, armas, sombreros…; `models.test.ts` avisa si falta). Hasta que haya modelo 3D (`modelId` en
   `assets/assetManifest.json`), se dibuja así.
4. Nada más en el código. El estilo de pelea (`fightStyle`) ya lo usa el combate; si necesitas un comportamiento nuevo, va en
   `packages/shared/src/sim/combat.ts` (elegir objetivo) o `behavior.ts` (prioridades), con sus pruebas.

## Añadir una sala

1. **`data/mvp/rooms.json`**: `id`, `name`, `modelId`, `buildable`, `goldPerTile` (precio del primer tile; cada tile extra de la misma sala cuesta `economy.roomCostGrowthPerTile` veces más), `minSize`, `maxTiles` (las construibles; 10 = nivel máximo), `sellRefund`. Los parámetros propios de la sala son
   campos opcionales de `schemas/rooms.ts` (por ejemplo `goldCapacityPerTile`).
2. **`packages/shared/src/data/validateDataSet.ts` → `REQUIRED_ROOM_FIELDS`**: añade el `id` con los campos que la sala exige.
   (Es la lista de salas que el juego da por obligatorias.)
3. **`packages/client/src/render/palette.ts` → `ROOM_COLORS`**: su color. Opcional: accesorios en `render/entitiesView.ts` (`buildProps`).
4. Si da un efecto (como el Criadero o la Sala de entrenamiento), el efecto es lógica nueva en `packages/shared/src/sim/` con sus pruebas.
5. Atajos de teclado: salen solos de `menuEntries` (`input/keymap.ts`). En Construir › Salas las salas construibles toman `1`, `2`, ... en el
   orden del archivo (1 a 9 y 0 para la décima); en Construir › Trampas, las trampas; en Construir › Estructuras, los dos refuerzos de muro y
   luego las puertas y los muros. La prueba de contenido avisa si un menú pasa de 10 opciones.
6. Niveles: una sala son tiles conectados del mismo tipo y su nivel es su número de tiles (1 a `maxTiles`); el siguiente tile abre otra sala. Los cupos de una criatura salen de los tiles (`slots.fromRoom` + `tilesPerSlot`) y las superiores piden una sala de nivel 10 (`requires[].minLevel`) y 10 de la base (`unlockEvery`).
7. Progresión: `requiresRooms` lista las salas que el jugador debe tener antes (el HUD la muestra bloqueada y el aviso nombra lo que falta). Solo
   las salas nuevas deberían llevarlo.

## El Casino (sala de economía)

`rooms.json` → `casino` con `casinoTilesPerSeat`, `casinoStaySeconds`, `casinoSpendFraction`, `casinoHouseShare`, `casinoTrainingBonus` y `casinoBonusSeconds` (todos obligatorios: `validateDataSet` y `dataSet.test.ts` lo comprueban). La lógica está en `sim/behavior.ts` (`pickCasinoRoom`, `gamble`) y el bono se aplica en `train`. Es la décima sala construible, así que toma la tecla **0**.

## El Foso de combate (niveles altos)

`rooms.json` → `combatPit` con `trainingXpPerSecond`, `trainingMinLevel`, `trainingMaxLevel`, `trainingGoldPerSecond` y `tilesPerTrainee` (obligatorios). `trainingMinLevel` tiene que ser el `trainingMaxLevel` de la Sala de entrenamiento: una entrena hasta el 10 y el Foso del 10 al 15. La lógica es la misma `train` de `sim/behavior.ts`, que lee las cifras de la sala donde se entrena. Es la undécima sala, así que toma la tecla **-** (`SLOT_KEYS` en `input/keymap.ts`).

## La Prisión

`rooms.json` → `prison` con `prisonSeconds` (lo que tarda una presa en morir de hambre) y `prisonersPerTile` (obligatorios). Las enemigas derrotadas van a la Prisión mientras queden celdas libres y, si no, a la Cámara de tortura (`rescueRoomType` en `sim/bodies.ts`); al morir de hambre se levantan como Esqueleto del captor (`starveInPrison`). Es la duodécima sala: tecla **=**. Los menús con más de 5 opciones se ven de 5 en 5 con flechas (`MENU_PAGE_SIZE` en `ui/Hud.tsx`), así que añadir opciones no ensancha la barra.

## Añadir una trampa

1. **`data/mvp/traps.json`**: `id`, `name`, `modelId`, `goldCost`, `buildSeconds` (lo que tarda un Imp), `requiresRooms` (las salas que hay que
   tener para colocarla; con `requiresRoomLevel`, además una sala de cierto nivel), `family` (`physical` con `hp` y `wearPerTrigger`, o `elemental` con `uses`), `trigger` (`step`, `proximity` o `lineOfSight`),
   `triggerRadius`, `cooldownSeconds`, `sellRefund` y `effect`.
2. **Efectos:** hay `areaDamage`, `freezeArea`, `rollingBoulder`, `chainLightning`, `crushingWalls`, `bolt` (flecha), `cone` (llamas),
   `glue` (ralentiza) y `poisonCloud` (envenena; el veneno está en `global.json` → `poison`). Un efecto nuevo se añade a `schemas/traps.ts` y a `sim/traps.ts` (`updateTraps`).
3. **`render/creatureStyle.ts` → `TRAP_LOOKS`**: color; y en **`render/models.ts` → `TRAP_MODELS`**, sus piezas (`models.test.ts` avisa si falta).
4. Se coloca en un tile de suelo propio, la construyen los Imps (tarea `buildTrap`) y es invisible para el rival hasta su primer disparo.

## Añadir una puerta

Es una entrada de `data/mvp/traps.json` con `family: "door"` (solo `id`, `name`, `modelId`, `goldCost`, `buildSeconds`, `requiresRooms` —puede ir vacío—, `hp` y `sellRefund`; no lleva disparo ni efecto). Se construye, se vende y se repara como una trampa, pero cierra el paso a los demás jugadores (ver `sim/doors.ts`). Añade su color en `TRAP_LOOKS`, sus piezas en `TRAP_MODELS` (`render/models.ts`; una puerta con `crossesCorridor: true`) (su tecla sale sola en Construir › Estructuras). Un muro lleva `sealed: true` y puede llevar `thornsFraction` (parte del daño que recibe quien lo golpea).

## Añadir un nivel de muro reforzado

Casi todo es `data/mvp/terrain.json`: un terreno nuevo (al final de la lista, para no mover los índices), con `ownable: true`, `walkable: false` y `wallLevel: N`. El terreno del que se parte lo apunta con `becomesOnReinforce`, y puede llevar `reinforceSeconds` (tiempo de reforzar, por defecto `work.reinforceSeconds`) y `reinforceRequires: { room, minLevel }` (sala con ese nivel que hace falta para llegar al siguiente nivel). `digSeconds` es lo que tarda **cualquiera** en derribarlo. El comando `reinforce` lleva `level` (1 por defecto) y los botones del HUD salen de los datos; añade el color en `render/tileStyle.ts` y su carácter único en la tabla del generador de mapas si debe aparecer en mapas.

## Añadir un hechizo

`data/mvp/spells.json` + un efecto en `schemas/spells.ts` y `sim/spells.ts`. En el menú E (Hechizos) toman `1` a `5` en el orden del archivo (nunca W A S D, que mueven la cámara); el texto de ayuda
va en `ui/hudModel.ts` (`SPELL_HINTS`) y la prueba de contenido avisa si falta.

## Reglas que no cambian

- Ningún número de juego en el código: si lo necesitas, va al JSON, al esquema y a `validateDataSet.ts`, con una prueba que rompa ese dato.
- Toda aleatoriedad pasa por el generador con semilla de la partida.
- Sin nombres ni assets de juegos comerciales (ver `CLAUDE.md`).
- Tras añadir criaturas o cambiar sueldos y daños, ejecuta `pnpm balance` y, si cambia algo grande, `pnpm sim` (ver `docs/DUDAS.md`, #46 y #61).

## Estado actual del contenido (prototipo)

| Tipo      | Hay                                                                                                                                                                                              |
| --------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Criaturas | Imp, Goblin, Troll, Warlock, Demonio de bilis, Salamandra, Esqueleto, Bruja, Vampiro, Caballero negro, Ángel caído y, **provisionales**, Verdugo y Torturadora (ver `ASSETS.md`)                 |
| Salas     | Corazón, Portal, Guarida, Criadero, Tesorería, Sala de entrenamiento, Biblioteca, Cámara de tortura, Taller, Cementerio, Templo, Casino, Foso de combate y Prisión (con progresión y requisitos) |
| Trampas   | Trampa de pinchos y Trampa explosiva (provisionales)                                                                                                                                             |
| Hechizos  | Crear Imp, Llamada a las armas, Acelerar, Curar y Rayo                                                                                                                                           |
