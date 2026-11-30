# Dungeon Master: reglas del proyecto

Juego de gestión de mazmorras multijugador para navegador. Lee docs/PLAN.md antes de cada fase.

## Estado actual

- Fase 0 (cimientos): terminada. Puerta 0 cumplida.
- Fase 1 (núcleo de la simulación): terminada. Puerta 1 cumplida (`packages/shared/src/sim/gate1.test.ts`).
- Fase 2 (cliente gris jugable en local): implementada y probada (`pnpm dev`, `pnpm e2e`). Falta el playtest humano de sensaciones para cumplir la Puerta 2.
- Fase 3 (criaturas vivas): implementada y probada. Puerta 3 cubierta por pruebas (`sim/creatures.test.ts` y `sim/gate3.test.ts`). Falta el playtest humano de las fases 2 y 3.
- Fase 4 (combate, victoria, niebla, bots): implementada y probada. Puerta 4 pendiente solo en el reparto por esquina (docs/DUDAS.md #46 y #61), a propósito hasta tener la plantilla final de criaturas.
- Fase 5 (multijugador): implementada y probada con dos navegadores reales (lobby, partida, reconexión). Falta el Playtest #1 en red con 3 o 4 personas.
- Menús (fase 6): `pnpm dev` abre el menú principal: continuar la partida guardada, nueva partida contra la IA (rivales, dificultad, mapa pequeño, mediano o grande y semilla), multijugador con código de sala y mazmorra libre. En partida, Esc o ⚙ abren los ajustes (continuar, guardar en local, nueva partida, volver al menú). En red, los sitios libres hasta 4 los ocupan bots y el anfitrión elige mapa y dificultad. Direcciones directas: `?mode=pve|solo|online|load`, `?rivals=0..3`, `?difficulty=easy|normal|hard`, `?map=map-4p-small|map-4p-01|map-4p-large`. P pausa y `[` `]` cambian la velocidad; F9 llena maná y oro, F10 muestra el mapa entero (trampas de pruebas, solo en local). El tutorial queda para después del MVP.
- Fase 6 (en curso): game feel casi completo, minimapa, pantalla de fin con estadísticas, guía de despliegue (`docs/DESPLIEGUE.md`) y guía de playtest (`docs/PLAYTEST.md`). Menús conectados, mapas en tres tamaños, partida guardada y bots en las salas en red. Lista de la derecha con pestañas Criaturas e Imps (recoger desde la lista), barra de abajo por categorías (ver Interfaz; W A S D sin atajos), tope de 99 criaturas. Modelos hechos de piezas en código (`render/models.ts`) mientras no haya .glb reales; falta el balance final.
- Progresión de salas (en curso, plan en ASSETS.md §1.1): hechos los requisitos entre salas, los cupos de criaturas y las salas Taller, Cementerio y Templo; atajos en la barra por categorías. Hechas también las 6 criaturas nuevas, las 18 habilidades de nivel 1 a 5 y las 6 trampas por familias (Taller; físicas y elementales). Después: las trampas se revelan al primer disparo y todas se pueden atacar y reparar (Imps, 50 hp/s); las salas tienen nivel = tiles conectados (máx. 10, el 11.º abre otra sala), los cupos salen de los tiles y las criaturas superiores piden 10 de la base y una sala de nivel 10. Después: coste incremental por tile (+20 % dentro de cada sala), muros reforzados de nivel 1 y 2 (V; el 2 pide Taller de nivel 10 y los Imps rivales pueden derribarlos), puertas (básica y reforzada), Imps holgazanes (la bofetada los despierta y los manda a la tarea más cercana), marcador de enemigo y población N/M en el HUD. Después: Portal con sorteo por tamaño de sala, Corazón y Portal más separados en la base, tiles un 30 % más grandes (solo dibujo), Imps que pasean por defecto y barra de vida del Corazón. Después: Casino (décima sala, tecla 0) con Bandido y Asesino, Portal cada 25 s y pago cada 3 min. Después: Templo y Biblioteca de nivel 10 dan maná (luego cambiado, ver «Maná y salas de nivel»), coste en vivo junto al cursor, salas que crecen con el nivel, criaturas que se recogen desde la lista del HUD y curación progresiva en la Guarida. Después: las criaturas en combate no se pueden retirar con la mano y el Criadero cría cerditos que curan el 30 % de la vida a quien se los come. Después: las salas del mismo tipo se unen al conectarlas (nivel = tiles conectados, máx. 10; si pasa de 10 el tile abre una sala nueva), coste en vivo también en el botón de la sala y barra de vida con marco de color en las criaturas enemigas. Además, la Llamada a las armas se puede cancelar (botón o Y). Muros que no cruza nadie (piedra, obsidiana y pinchos, que devuelve el 15 % del daño), más oro en los mapas mediano y grande, tiles un 25 % más grandes y nada verde sobre las criaturas enemigas (DUDAS #136 a #138). Además, las criaturas derrotadas quedan aturdidas 60 s y los Imps las llevan a la Guarida (propias) o a la Cámara de tortura (enemigas: 50 % convertir, 50 % morir y dar oro); los cadáveres se entierran en el Cementerio y a los 60 s se levanta un Esqueleto. Los Esqueletos no comen, no duermen, no usan cama ni cobran, y se regeneran fuera de combate (1 %/s, ×3 sobre su Cementerio); al morir estallan en huesos sin quedar derrotados ni dejar cadáver. Pendiente: el reparto por esquina de la Puerta 4 (#61); Difícil ya gana 7–3 a Normal porque usa Acelerar al atacar (#176); los bots ya usan salas nuevas, niveles, puertas y trampas, y las partidas de 4 bots duran 32,5 min de media (DUDAS #174 y #175).
- Interfaz: la barra de abajo tiene tres categorías, Q Construir (1 Salas, 2 Trampas, 3 Estructuras: refuerzos de muro, puertas y muros), E Hechizos y R Órdenes (excavar, reclamar, quitar marca, vender); dentro de cada menú, 1 a 9 y 0 eligen la opción y Esc retrocede. Siguen los atajos directos F V C U Supr B Z X P M Tab Espacio, e Y cancela la Llamada a las armas. El suelo reclamado son losas de piedra con marcas del color del dueño (texturas hechas en código, `render/floorTextures.ts`).
- Maná y salas de nivel: maná máximo 1.500 (+100 por tile de Cementerio, +1.500 con nivel 10), la Biblioteca acorta los enfriamientos (−2 % por tile, tope 15 %) y el Templo acelera el maná (+2,5 % por tile, tope +25 %). Crear Imp cuesta 100 + 100 por Imp (máximo 15). Hechizo Temblor (daña estructuras enemigas 30 s). Taller de nivel 10: mejorar trampas a nivel 2 (+50 % de vida) y cuatro trampas nuevas (lanza flechas, lanza llamas, lanza pegamento y nube venenosa). Veneno: se cura durmiendo o con un Ángel caído. Los Imps priorizan los cuerpos y la bofetada les hace reelegir tarea (DUDAS #144 a #150).
- Cuerpos y fichas: las enemigas derrotadas pasan 60 s prisioneras en la Cámara de tortura (50 % se unen, si no mueren y dejan cadáver), los cadáveres se pudren a los 2 min, cada 10 Esqueletos el Cementerio invoca un Vampiro y los Esqueletos solo se curan en el Cementerio. Los Imps suben de nivel trabajando (+15 % de vida por nivel, hasta 15). La mira de la lista abre la ficha con retrato animado (`ui/unitPanel.ts`, `render/portraitView.ts`) y la cámara sigue a la unidad; las salas tienen tarjeta de beneficios en su botón (`ui/roomCard.ts`). DUDAS #151 a #155.
- Posesión y más: el Templo de nivel 10 desbloquea Poseer (primera persona, W S A D Q E, 1…/clic para golpear y habilidades, X sale; `sim/possession.ts`, `ui/possessionModel.ts`). Clic derecho selecciona con brillo blanco. Casino de nivel 10: Arqueros bandidos (alcance 3) en vez de Bandidos y 300 de oro cada 25 s; Tesorería de nivel 10: 100 cada 10 s. Warlock a 2 tiles. DUDAS #158 a #161. Después: nivel máximo 15, Sala de entrenamiento que da más XP con su nivel (entrena hasta el 15), Poseer no vale para Imps, no se recoge en suelo ajeno, bofetada a la tarea prioritaria a 5 tiles y punto titilante de la posesión en el minimapa (DUDAS #162 a #164). Después: oro que reaparece cada 3 min al agotarse, pozos ocultos de agua y lava (8 de 1 tile, al azar) que inundan lo que se excava a su lado (`sim/terrainEvents.ts`) y minimapa sin niebla por ahora (DUDAS #165 a #168). Después: los Imps llevan primero a la Guarida a las criaturas propias derrotadas (dejan lo que hacían), la bofetada o soltarlos junto a un cuerpo los manda a por él aunque lleven oro, Imps más rápidos al andar y trabajar con cada nivel, destello rojo en el borde de la pantalla y alerta sonora hacia un combate propio fuera de la vista (`feel/combatAlert.ts`), tiles un 25 % más grandes y muros un 40 % más altos (DUDAS #169 a #171). Después: hechizo Retirada (las criaturas propias cerca del punto vuelven al Corazón sin combatir), sin aviso de cadáver al estallar un Esqueleto y tiles con un 20 % más de área (DUDAS #172). Estética: Goblin e Imp con más piezas, andar con contoneo y respiración (`gaitPose`), agua y lava que fluyen, vetas con pepitas, Corazón facetado con pedestal y muebles de sala con más detalle. Después: barras de vida en los tiles de sala atacados, muro de obsidiana más barato y frágil que los Imps enemigos pueden romper, y Guarida de nivel 10 con 3 camas más y Portal un 25 % más frecuente (DUDAS #173). Después (noche del 30-11, informe en `docs/INFORME-2026-11-30.md`): bots que usan salas tardías, hacen crecer salas, ponen defensas y se retiran; criaturas que asedian el Corazón enemigo cercano antes que perseguir defensores (DUDAS #174); sin fuga de materiales en las salas; destello al recibir golpes y más detalle en Tesorería, Casino y Templo. Después: sin torre de nivel sobre las salas (solo crecen los muebles), estanterías de la Biblioteca con libros por las dos caras, tiles un 15 % más grandes e Imps que suben de nivel un 20 % más rápido (1,2 de XP por segundo de trabajo). Después: unos 60.000 triángulos en vez de 194.000 en una partida de 4 (capas de resaltado, grietas y partículas que solo dibujan lo que usan, terreno sin cara de abajo y modelos con menos segmentos) y posturas por actividad en las criaturas (`activityPose` en `feel/anim.ts`). Después: criaturas e Imps con esqueleto de 6 huesos (cuerpo, cabeza, brazos y pies; `rigOf`/`boneOf` en `render/models.ts`, piel en la GPU en `render/modelMesh.ts`) y extremidades animadas por actividad (`limbPose` en `feel/anim.ts`): andar, tajo, comer, dormir, entrenar, celebrar, picar, cargar oro en alto, patalear en la mano y despatarrada.
- Siguiente: playtest de las fases 2 a 5 y fase 6 (pulido). Propón archivos y pruebas antes de escribir código.

## Reglas de arquitectura

- Toda la lógica de juego vive en packages/shared. Es TypeScript puro: sin DOM, sin Babylon, sin Colyseus, sin Date.now(), sin Math.random(). ESLint lo hace cumplir.
- Única excepción: packages/shared/src/node/ (utilidades de Node como leer /data del disco). El navegador nunca la importa.
- El servidor es autoritativo. El cliente solo envía comandos y dibuja deltas. El cliente nunca cambia estado de juego por su cuenta.
- Ningún número de juego va en el código. Todo sale de /data/mvp/\*.json y se valida con zod al cargar (packages/shared/src/schemas + data/validateDataSet.ts).
- Si agregas un número nuevo al juego: añádelo al JSON, al esquema zod y, si referencia otros datos, a validateDataSet.ts, con una prueba que rompa ese dato.
- Toda aleatoriedad pasa por el generador con semilla de la partida (mulberry32).
- Simulación a 10 ticks por segundo. Las entidades se recorren siempre en orden ascendente de id.
- Misma semilla + mismo registro de comandos = mismo resultado final. Hay un test que lo comprueba (desde la fase 1).

## Reglas de trabajo

- Trabaja por fases (docs/PLAN.md sección 8). No empieces una fase sin cumplir la puerta de la anterior.
- Antes de escribir código en una fase nueva, propón la lista de archivos y de pruebas y espera confirmación.
- Cada sistema nuevo lleva pruebas en Vitest. Una tarea no está terminada si `pnpm check` falla.
- Tareas pequeñas y verificables. Un commit por tarea completada, con mensaje en español.
- Si la especificación es ambigua, no inventes: anota la duda en docs/DUDAS.md, elige la opción más simple, márcala como [PROPUESTO] y sigue.

## Reglas de contenido

- Para añadir criaturas, salas, trampas o hechizos sigue `docs/CONTENIDO.md`: casi todo es datos y la prueba `content.test.ts` avisa de lo que falte.

- No uses nombres, textos ni assets de juegos comerciales existentes. El juego se llama Dungeon Master (nombre de trabajo).
- Los modelos 3D se referencian por modelId en assets/assetManifest.json. Si falta un modelo, usa un placeholder por rol.
- El mapa se edita en tools/gen-map/generate.ts y se regenera con `pnpm gen-map`; no edites el JSON del mapa a mano.

## Comandos

```text
pnpm check          typecheck + lint + formato + validate-data + test (antes de cada commit)
pnpm test           todas las pruebas
pnpm typecheck      tipos
pnpm lint           ESLint
pnpm format         Prettier
pnpm validate-data  valida /data contra los esquemas
pnpm gen-map        regenera data/mvp/maps/map-4p-01.json
pnpm dev            cliente en local con el sandbox (fase 2); el servidor llega en la fase 5
pnpm e2e            pruebas de navegador con Playwright (arrancan solas el cliente y el servidor)
pnpm server         servidor de partidas en red (ws://localhost:2567); cliente en red: ?mode=online
pnpm perf           pruebas de rendimiento (tiempo real, fuera de pnpm check)
pnpm sim            partidas headless de bots: --games N --players P --jobs K --out f.json
pnpm duel           duelos 1c1 entre dificultades del PvE (--a hard --b easy --games 20)
pnpm balance        informe de balance (tablas de criaturas; --games N añade partidas)
```
