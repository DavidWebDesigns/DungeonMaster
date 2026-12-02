# Plan: rediseño de los modelos 3D con acabado profesional

Objetivo: que criaturas, Imps, salas y trampas se vean como un juego comercial de fantasía oscura estilizada (en la línea de los grandes estudios de ARPG y estrategia: formas exageradas, siluetas claras y texturas pintadas a mano), **con diseños propios**. No se copia ningún personaje, arma, textura ni logotipo de otro juego (regla del CLAUDE.md), y los prompts de referencia no nombran juegos.

Escrito el 2026-12-02. Completa las secciones 8, 9, 13 y 14 de `ASSETS.md`; donde choquen, manda este documento.

## 1. Dónde estamos

- **Modelos hechos de piezas en código** (`render/models.ts`): esferas, cajas, conos y cilindros con colores por vértice, unidos en una malla por criatura y con un esqueleto de 6 huesos (`modelMesh.ts`). Se animan por código (`feel/anim.ts`: `gaitPose`, `activityPose` y `limbPose`).
- **Límites de ese camino:**
  - No hay textura pintada, así que no hay pliegues, desgaste ni filos.
  - Las formas son primitivas y no se puede esculpir una silueta.
  - Las manos, la cara y el arma no tienen detalle.
  - Las animaciones son giros de 6 huesos.
- **Hay trabajo previo en Blender**, en `B:\3dworkstation\ZProjects\DungeonMaster`: el Imp (versiones v1 a v7), el Caballero negro exportado a .glb, y referencias del Goblin y del Caballero.
- **El juego aún no carga .glb:** `assets/assetManifest.json` está vacío y no hay cargador.
- **Desde hoy los personajes se dibujan al doble** (`CHARACTER_GROWTH`). Una criatura mide unos 80 a 160 px en pantalla, así que el detalle pintado sí se va a ver: esto sube la exigencia de las texturas.

## 2. Qué significa «acabado profesional» aquí

Estas son las reglas de estilo que cada modelo tiene que cumplir. Se revisan con la cámara real del juego, no en Blender.

1. **Silueta exagerada.**
   - Cabeza, manos, hombros y armas grandes.
   - Piernas cortas y cintura estrecha en los guerreros.
   - La forma tiene que leerse en negro, a 60 px de alto.
2. **Formas robustas y biseladas.**
   - Ningún canto vivo: chaflanes anchos que pillen luz.
   - Placas de armadura gruesas y remaches grandes.
   - Pelo y tela en mechones y pliegues amplios, no en hilos.
3. **Textura pintada a mano con la luz dentro.**
   - Degradado de luz de arriba abajo (cabeza clara, pies oscuros).
   - Oclusión horneada en pliegues y juntas.
   - Filos claros pintados en bordes de metal y cuero.
   - El material del motor pone poca luz propia: la textura hace casi todo el trabajo.
4. **Color con jerarquía.**
   - Base apagada (tierra, hierro, cuero).
   - Un color dominante propio por criatura.
   - Acentos saturados solo en lo que importa: ojos, runas, gemas, fuego y la zona del jugador.
5. **Zona de equipo.** Un material `team` gris neutro (#9A9A9A) que el motor tiñe con el color del dueño: estandarte, tela, gema o pluma.
6. **Brillo propio con intención.** Ojos, runas y armas encantadas llevan un mapa emisivo; el bloom del juego los hace resplandecer.
7. **Animación con peso.**
   - Anticipación, golpe y recuperación en los ataques.
   - Contoneo y respiración en reposo.
   - Partes secundarias que se mueven con retraso (capas, colas, orejas).

## 3. Plan por fases

### Fase M0: el motor sabe cargar modelos (antes de modelar nada)

**Archivos nuevos:**

| Archivo                     | Qué hace                                                                                                                                                                        |
| --------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `render/glbModels.ts`       | Carga un .glb con `@babylonjs/loaders`, lo clona por instancia y comparte geometría y texturas                                                                                  |
| `render/teamTint.ts`        | Tiñe el material `team` con el color del dueño                                                                                                                                  |
| `render/clipMap.ts`         | Asigna los clips del .glb a las actividades del juego (`idle`, `walk`, `work`, `attack`, `hurt`, `die`, `sleep`, `carried`, `slapped`, `eat`, `angry`). Lo que falte usa `idle` |
| `assets/assetManifest.json` | `modelId` → archivo, escala, altura de los ojos, anclas (`hand_r`, `head`, `projectile_origin`) y clips                                                                         |
| `tools/validate-glb`        | Comprueba triángulos, huesos, materiales, clips y anclas contra el presupuesto de la sección 4                                                                                  |

**Reglas de funcionamiento:**

- Si un tipo no tiene .glb, sigue usando el modelo de piezas de `models.ts`. Así se puede cambiar criatura a criatura sin romper nada.
- Se mantienen el borde de luz, los brillos de selección y cursor, el destello al recibir golpes, la sombra y las barras.

**Pruebas:**

- Validación del manifiesto con zod.
- Uso del modelo de piezas cuando falta el .glb.
- Asignación de clips.
- Tinte del material `team`.
- Una prueba de navegador que cargue un .glb de prueba y lo dibuje.

### Fase M1: guía de estilo y piloto (Imp y Goblin)

El Imp es lo que más se ve en pantalla y ya tiene trabajo previo. El Goblin es la primera criatura que llega. Con estos dos se fija el listón de calidad y el flujo de trabajo, y no se sigue hasta que el usuario los apruebe en el juego.

1. **Hoja de concepto por criatura:**
   - vistas de frente, lado y espalda;
   - tres poses;
   - paleta con los hex;
   - dónde va la zona de equipo.

   Se genera con el prompt maestro de `ASSETS.md` §15, ajustado a las reglas de la sección 2, usando Nano Banana: `pnpm concept --creature Imp --n 4` (clave en `GEMINI_API_KEY` del `.env`; `--ref` para repetir el personaje elegido, `--pro` para el modelo Pro). Las imágenes se guardan en `B:\3dworkstation\ZProjects\DungeonMaster\refs\concepts`.

2. **Bloqueo en Blender:** proporciones a escala (1 tile = 1 m) comprobadas con un render desde la cámara isométrica del juego.
3. **Escultura de formas grandes:** silueta, pliegues y placas.
4. **Retopología al presupuesto:** sección 4 de este documento.
5. **UV y textura pintada:**
   - horneado de oclusión, curvatura y degradado de altura;
   - capa de color plano;
   - pintado de filos, desgaste y sombras.
6. **Esqueleto de juego:**
   - Rigify para animar, horneado a un esqueleto ligero de 20 a 30 huesos;
   - pesos revisados en las poses extremas.
7. **Animaciones:**
   - las siete obligatorias y las cuatro recomendadas;
   - bucles de 2 a 3 s;
   - ataques con anticipación.
8. **Control de calidad del asset** (skill `blender-asset-qa`): normales, piezas sueltas, escala, UV y pesos.
9. **Exportación:**
   - .glb con meshopt y texturas KTX2;
   - registro en el manifiesto y paso por `validate-glb`.
10. **Revisión en el juego:** captura a zoom normal, de cerca y al poseer, comparada con el modelo de piezas.

### Fase M2: el resto de criaturas, en tandas

- **Tanda 1:** Troll, Warlock, Demonio de bilis, Esqueleto y Salamandra (las del MVP y las más vistas).
- **Tanda 2:** Bandido, Arquero bandido, Asesino, Torturador y Vampiro.
- **Tanda 3:** Caballero negro (se reaprovecha el .glb que ya existe), Bruja, Ángel caído y las que queden del roster.

Cada criatura sigue los pasos 1 a 10 de la fase M1 y se aprueba en el juego antes de cerrar la tanda.

### Fase M3: salas, trampas y terreno

- **Corazón y Portal primero:** son el centro de la pantalla.
  - El Corazón: gema facetada con pedestal tallado y garras.
  - El Portal: arco de piedra rúnica con vórtice animado.
- **Muebles de sala** por tile (camas, estanterías, maniquíes de entrenamiento, mesas de tortura…): un atlas compartido y piezas modulares que crecen con el nivel de la sala (`roomLook`).
- **Trampas:** un modelo por trampa, con estados armada, disparando y gastada.
- **Kit de terreno:**
  - muros con zócalo y remate;
  - columnas en las esquinas;
  - suelo de losas con variantes;
  - obsidiana con vetas;
  - vetas de oro con pepitas en relieve.

  Son piezas modulares con atlas compartido, para mantener pocas llamadas de dibujo.

### Fase M4: acabado de render y rendimiento

- **Material propio** (NodeMaterial) para personajes: rampa de luz suave, borde de luz y emisivo; el tinte de equipo dentro del mismo material.
- **LOD1** para lo lejano, e instancias por tipo de criatura.
- **Mezcla de animaciones** (pasar de andar a golpear sin saltos) y eventos de golpe sincronizados con el daño.
- **Prueba de rendimiento** (`pnpm perf`) con 4 jugadores y unas 800 entidades: 60 fps en un portátil medio, menos de 400.000 triángulos y 150 llamadas de dibujo.

## 4. Presupuesto por modelo (con personajes al doble)

| Tipo                    | Triángulos LOD0 | LOD1  | Textura     | Huesos | Peso .glb |
| ----------------------- | --------------- | ----- | ----------- | ------ | --------- |
| Imp                     | 1.200–1.800     | 600   | 512²        | ≤ 24   | < 250 KB  |
| Criatura media          | 2.000–3.500     | 1.000 | 1024²       | ≤ 30   | < 500 KB  |
| Criatura grande         | 3.500–5.000     | 1.800 | 1024²       | ≤ 35   | < 700 KB  |
| Corazón y Portal        | 3.000–5.000     | —     | 1024²       | 0–8    | < 600 KB  |
| Mueble de sala por tile | 200–600         | —     | Atlas 2048² | 0      | < 60 KB   |

Esto es más que en `ASSETS.md` §9 porque ahora las criaturas ocupan el doble en pantalla. El tope de la escena no cambia.

## 5. Decisiones que necesito del usuario

1. **Quién hace el arte.** Hay tres caminos, y se pueden mezclar:
   - **a)** Lo modelo yo en Blender con el MCP (bloqueo, escultura por código, pintado y horneado). Es lo más controlable, pero la calidad de escultura y pintado tiene un techo.
   - **b)** Generar la base con IA de imagen a 3D (`generate_3d`, gasta créditos) y yo la limpio, retopologizo, texturizo, pongo esqueleto y animo.
   - **c)** Un artista hace concepto y escultura, y yo integro, pongo esqueleto, animo y optimizo.

   Mi recomendación: **b + mi limpieza** para el piloto, y decidir después de ver el Imp y el Goblin en el juego.

2. **Qué hacer con el Imp v7 y el Caballero negro que ya existen:** usarlos como base o empezar de cero con la guía nueva.
3. **Aprobación del piloto:** ¿apruebas cada modelo con una captura en el juego, o prefieres una hoja de concepto antes de modelar?

## 6. Orden de trabajo propuesto

1. M0 (cargador, manifiesto, tinte y validador), con sus pruebas. Un commit por pieza.
2. M1 con el Imp: concepto, modelo, textura, esqueleto, animaciones y revisión en el juego.
3. M1 con el Goblin.
4. Revisión con el usuario, y ajuste de la guía de estilo si hace falta.
5. M2 por tandas, M3 y M4.
