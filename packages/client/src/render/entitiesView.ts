/**
 * Dibuja a los Imps (cápsulas de color por jugador) y los accesorios de las salas (bloques placeholder).
 * Las posiciones se interpolan entre los dos últimos ticks para verse fluidas a 60 fps.
 */
import { Color3 } from '@babylonjs/core/Maths/math.color';
import { Matrix, Quaternion, Vector3 } from '@babylonjs/core/Maths/math.vector';
import { CreateBox } from '@babylonjs/core/Meshes/Builders/boxBuilder';
import { CreateCapsule } from '@babylonjs/core/Meshes/Builders/capsuleBuilder';
import { CreateCylinder } from '@babylonjs/core/Meshes/Builders/cylinderBuilder';
import { CreateSphere } from '@babylonjs/core/Meshes/Builders/sphereBuilder';
import { CreateIcoSphere } from '@babylonjs/core/Meshes/Builders/icoSphereBuilder';
import { CreateTorus } from '@babylonjs/core/Meshes/Builders/torusBuilder';
import { StandardMaterial } from '@babylonjs/core/Materials/standardMaterial';
import type { Mesh } from '@babylonjs/core/Meshes/mesh';
import type { AbstractMesh } from '@babylonjs/core/Meshes/abstractMesh';
import type { Scene } from '@babylonjs/core/scene';
import type { TransformNode } from '@babylonjs/core/Meshes/transformNode';
import { CreatePlane } from '@babylonjs/core/Meshes/Builders/planeBuilder';
import { RawTexture } from '@babylonjs/core/Materials/Textures/rawTexture';
import { sleepZs, SLEEP_Z_COUNT, zGlyphPixels } from '../feel/sleepZs';
import {
  CREATURE_STRIDE,
  IMP_STRIDE,
  WalkCycles,
  floorKindOf,
  footPoint,
  radiansPerTile,
  type FloorKind,
  type StepCue,
  type StepResult,
} from '../feel/footsteps';
import { buildPigletTemplates, WING_SHOULDER, wingFlap, type PigletTemplates } from './pigletModel';
import type { InstancedMesh } from '@babylonjs/core/Meshes/instancedMesh';
import { Mesh as BabylonMesh } from '@babylonjs/core/Meshes/mesh';
import {
  attackReach,
  creatureMaxHp,
  impLevelFactor,
  rulesOf,
  trapMaxHp,
  type Creature,
  type DataSet,
  type MatchState,
  type Room,
  type Task,
} from '@dm/shared';
import type { GameSource } from '../sandbox/source';
import { mix, playerColor, ROOM_COLORS, type RGB } from './palette';
import { brazierSpots, kitLayout, roomLook, treasuryFill, type KitPieces } from './roomProps';
import { RoomModels } from './roomModels';
import { behindStep } from './cutaway';
import { ROOM_HEIGHT } from './tileStyle';
import { IMP_HEIGHT, IMP_RADIUS, UNIT_SCALE as S, WALL_GROWTH } from './scale';
import {
  actionLean,
  activityPose,
  AnimBoard,
  deathPose,
  gaitPose,
  limbPose,
  type Activity,
  type LimbActivity,
} from '../feel/anim';
import {
  AttackClock,
  attackPose,
  attackSeconds,
  attackStyleOf,
  firstPersonKick,
  impactSeconds,
  readyPose,
  type AttackPose,
  type AttackStyle,
} from '../feel/attackAnim';
import {
  EatClock,
  eatBeats,
  eatFrame,
  eatGrabAt,
  eatRaiseAt,
  eatStyleOf,
  type EatCue,
  type EatFrame,
  type EatStyle,
  type Meal,
} from '../feel/eatAnim';
import {
  hpColor,
  hpFraction,
  poisonGlow,
  lookOf,
  showsMoodOverHead,
  creatureBarOf,
  ownerMarkOf,
  trapLookOf,
} from './creatureStyle';
import { CreateDisc } from '@babylonjs/core/Meshes/Builders/discBuilder';
import { creatureParts, eatPoints, impParts, rigOf, trapModelOf, type ModelPart } from './models';
import { addHitReact, HitBoard, hitReactPose, relativeHitAngle } from '../feel/hitReact';
import { sackScale, sackSwing, workHitPoint, workKindOf, type WorkCue } from '../feel/impWork';
import {
  WorkStrokes,
  goldenStrikes,
  impLevelScale,
  impStrikeVigor,
  veteranRings,
} from '../feel/impLevel';
import { withGesture } from '../feel/idleGestures';
import { SPIN_SECONDS, dropFall, slapHop, slapSpin } from '../feel/handSway';
import { HAND_RENDER_GROUP } from './handModel';
import { fullPose, PoseBlend } from '../feel/poseBlend';
import {
  dummyWobble,
  sparAge,
  sparImpactBetween,
  sparPairs,
  tiltToward,
  trainPunchesBetween,
} from '../feel/training';
import {
  BED_TOP,
  lyingHeading,
  lyingLift,
  lyingPose,
  MAT_TOP,
  snoresBetween,
  type BedSpot,
} from '../feel/sleepPose';
import {
  applyExtraPose,
  applyLimbPose,
  buildModelMesh,
  disposeModel,
  paint,
  type ModelRig,
} from './modelMesh';
import { extraPose } from '../feel/extraPose';
import { MOOD_BUBBLE_SIZE, moodBubble } from '../feel/moodBubble';
import { CREATURE_GLB_OF_TYPE, CREATURE_MODEL_HEIGHT, CreatureModels } from './creatureModels';
import type { CreatureLook } from './creatureStyle';

/** Cápsula del Imp, para su esqueleto (el color no se usa: es el de su jugador). */
const IMP_LOOK: CreatureLook = { color: [0, 0, 0], radius: IMP_RADIUS, height: IMP_HEIGHT };
/** Modelo .glb del Imp y su altura total (con orejas y cuernos) respecto a la cápsula. */
const IMP_MODEL_ID = 'creature_imp';
const IMP_MODEL_HEIGHT = CREATURE_MODEL_HEIGHT[IMP_MODEL_ID] ?? 1;
import { makeHpBar, type HpBar } from './hpBar';
import { animatedPropMeshes, roomPropKey } from './propLists';

function material(scene: Scene, color: RGB, emissive = 0): StandardMaterial {
  const m = new StandardMaterial(`m${color.join('')}${emissive}`, scene);
  m.diffuseColor = new Color3(...color);
  m.specularColor = new Color3(0, 0, 0);
  if (emissive > 0)
    m.emissiveColor = new Color3(color[0] * emissive, color[1] * emissive, color[2] * emissive);
  return m;
}

/** Materiales de los accesorios de sala ya creados, por escena y color. */
const PROP_MATERIALS = new WeakMap<Scene, Map<string, StandardMaterial>>();

/**
 * Material liso compartido para los accesorios de las salas: se reconstruyen cada vez que cambia una sala y, si cada
 * vez crearan materiales nuevos, se acumularían sin fin. No se debe modificar ni liberar el que devuelve (los
 * accesorios se liberan sin sus materiales).
 */
function propMaterial(scene: Scene, color: RGB, emissive = 0): StandardMaterial {
  let cache = PROP_MATERIALS.get(scene);
  if (!cache) {
    cache = new Map();
    PROP_MATERIALS.set(scene, cache);
  }
  const key = `${color.map((c) => c.toFixed(3)).join(',')}|${emissive}`;
  const hit = cache.get(key);
  if (hit) return hit;
  const m = material(scene, color, emissive);
  cache.set(key, m);
  return m;
}

/**
 * Borde de luz cálida de las criaturas e Imps (ver `buildModelMesh`: el brillo propio se ve sobre todo en el contorno),
 * para que se lean en la penumbra. Los brillos de cursor y selección van encima.
 */
const RIM = new Color3(0.22, 0.17, 0.12);
const HOVER_GLOW = new Color3(0.22 + 0.65, 0.17 + 0.65, 0.12 + 0.5);
/** Marco de la barra de vida de la criatura seleccionada. */
const SELECTED_FRAME: RGB = [1, 1, 1];
/** Brillo blanco de la unidad seleccionada: late despacio entre suave y algo más fuerte. */
const selectedGlow = (t: number): Color3 => {
  const k = 0.5 + 0.18 * Math.sin(t * 3);
  return new Color3(RIM.r + k, RIM.g + k, RIM.b + k);
};
const NO_GLOW = RIM;

/** Grupos de dibujo originales de las piezas subidas al grupo de la mano (para devolverlas al soltarlas). */
const savedGroups = new WeakMap<AbstractMesh, number>();

/** Sube (o devuelve) un modelo y sus piezas al grupo de dibujo de la mano: lo que cuelga se ve encima de los muros. */
function liftToHand(root: AbstractMesh, on: boolean): void {
  for (const mesh of [root, ...root.getChildMeshes(false)]) {
    if (on) {
      if (!savedGroups.has(mesh)) savedGroups.set(mesh, mesh.renderingGroupId);
      mesh.renderingGroupId = HAND_RENDER_GROUP;
    } else {
      const g = savedGroups.get(mesh);
      if (g !== undefined) {
        mesh.renderingGroupId = g;
        savedGroups.delete(mesh);
      }
    }
  }
}

/** Lo que la vista sabe de la mano de esqueleto: de dónde cuelga lo que lleva y cómo se balancea. */
export interface HandHang {
  grip: { x: number; y: number; z: number };
  angleX: number;
  angleZ: number;
}

/**
 * Dónde va el centro de algo que cuelga de la mano: bajo el agarre, a `length` (de su punta al centro), con el
 * balanceo del péndulo. Si lleva varias, se reparten alrededor del agarre.
 */
function hangPoint(h: HandHang, slot: number, length: number): { x: number; y: number; z: number } {
  const ring = slot === 0 ? 0 : 0.24;
  const a = slot * 2.4;
  return {
    x: h.grip.x + Math.cos(a) * ring + length * Math.sin(h.angleX),
    y: h.grip.y - length * Math.cos(h.angleX) * Math.cos(h.angleZ),
    z: h.grip.z + Math.sin(a) * ring + length * Math.sin(h.angleZ),
  };
}

interface ImpMesh {
  body: Mesh;
  /** Clave de sus pisadas, caídas y agarre (`i:<id>`), hecha una vez y no en cada fotograma. */
  key: string;
  /** Hacia dónde mira (ángulo en y), suavizado. */
  heading: number;
  /** Saco de oro sobre la cabeza (instancia de `sackTemplate`), que se balancea y crece con lo que lleva. */
  gold: AbstractMesh;
  /** Aros dorados de veterano a sus pies (feel/impLevel.ts, `veteranRings`). */
  rings: AbstractMesh[];
  /** Símbolo de enemigo (solo en los Imps rivales). */
  mark?: Mesh;
  /** «ZzZz…» sobre un Imp propio que holgazanea (letras que suben y se desvanecen). */
  zs: Mesh[];
  /** Cabeza, brazos y pies. */
  rig: ModelRig;
}

const eatQ = new Quaternion();
const eatV = new Vector3();

/** Un cerdito alado: instancia del cuerpo y de cada ala. */
interface PigletMesh {
  body: InstancedMesh;
  wingL: InstancedMesh;
  wingR: InstancedMesh;
}

function disposePiglet(p: PigletMesh | undefined): void {
  if (!p) return;
  p.wingL.dispose();
  p.wingR.dispose();
  p.body.dispose();
}

interface CreatureMesh {
  body: Mesh;
  /** Clave de sus pisadas, caídas y agarre (`c:<id>`), hecha una vez y no en cada fotograma. */
  key: string;
  mood: Mesh;
  /** Altura de reposo del globo de ánimo, el ánimo que enseña y desde cuándo (para el rebote al cambiar). */
  moodY: number;
  moodBand: string;
  moodSince: number;
  /** Barra de vida (con marco en las rivales y en la seleccionada). */
  bar: HpBar;
  moodMat: StandardMaterial;
  /** Símbolo de enemigo (solo en las unidades rivales). */
  mark?: Mesh;
  /** Estrellitas de aturdimiento sobre una criatura derrotada (suelta, no cuelga del cuerpo aplastado). */
  stars: Mesh;
  height: number;
  /** Material de las piezas que brillan (ojos, orbes), si las hay: se desvanece con el cuerpo al morir. */
  glowMat: StandardMaterial | null;
  /** Hacia dónde mira (ángulo en y), suavizado. */
  heading: number;
  /** Cabeza, brazos y pies. */
  rig: ModelRig;
  /** Disco del color del dueño bajo los pies (no se dibuja en primera persona). */
  ring: Mesh;
  /** Cómo golpea (tajo, mazazo, zarpazo...). */
  style: AttackStyle;
  /** Cómo come, y dónde quedan su mano (desde el hombro) y su boca (desde el cuello). */
  eatStyle: EatStyle;
  eat: ReturnType<typeof eatPoints>;
  /** «ZzZz…» al dormir en la cama (se crean la primera vez que duerme). */
  zs?: Mesh[];
  /** Último instante dibujado entrenando (para contar golpes; null: no entrenaba). */
  trainAt?: number | null;
  /** Desplazamiento del dibujo para no quedar encima de un muñeco al entrenar (null: ninguno). */
  standOff?: { x: number; z: number } | null;
  /** Último instante dibujado durmiendo en la cama, para contar los ronquidos (null: no dormía). */
  sleptAt?: number | null;
}

/** Trampas que hacen de muro o de puerta: se estiran a la altura de los muros. */
const WALL_LIKE_TRAPS: ReadonlySet<string> = new Set([
  'basicDoor',
  'reinforcedDoor',
  'stoneWall',
  'obsidianWall',
  'spikedWall',
]);

/** Ángulo hacia el que mira algo que se movió (dx, dz); si no se movió, el que llevaba. Se acerca poco a poco. */
function turnToward(current: number, dx: number, dz: number): number {
  if (dx * dx + dz * dz < 1e-8) return current;
  const target = Math.atan2(dx, dz);
  let diff = target - current;
  while (diff > Math.PI) diff -= 2 * Math.PI;
  while (diff < -Math.PI) diff += 2 * Math.PI;
  return current + diff * 0.3;
}

/** Enemigo (criatura o Imp) más cercano a menos de `range` tiles, para ponerse de cara al golpearlo. */
function nearestFoe(
  state: MatchState,
  c: Creature,
  range: number,
): { x: number; y: number } | null {
  let best: { x: number; y: number } | null = null;
  let bestD = range;
  for (const list of [state.creatures, state.imps] as const)
    for (const o of list) {
      if (o.owner === c.owner || o.held || o.hp <= 0) continue;
      const d = Math.hypot(o.x - c.x, o.y - c.y);
      if (d < bestD) {
        bestD = d;
        best = o;
      }
    }
  return best;
}

/** Qué hace una criatura, para su postura: pelear, comer, dormir, entrenar, celebrar, andar o estar quieta. */
function creatureActivity(c: Creature, moving: boolean): Activity {
  if (c.mode === 'acting')
    switch (c.goal) {
      case 'combat':
      case 'siege':
        return 'fight';
      case 'hatchery':
      case 'piglet':
        return 'eat';
      case 'bed':
        return 'sleep';
      case 'training':
      case 'research':
        return 'train';
      case 'casino':
      case 'pray':
        return 'cheer';
    }
  return moving ? 'walk' : 'idle';
}

/** Piezas del kit de la Sala de entrenamiento que son muñecos (se mueven al golpearlos). */
const DUMMY_PIECES: ReadonlySet<string> = new Set(['tile_a', 'tile_b']);
/** Distancia (tiles) a la que una criatura que entrena golpea un muñeco y a la que pelea con su pareja del Foso. */
const DUMMY_REACH = 1.6;
const SPAR_REACH = 3;
/** A qué distancia (tiles) del muñeco se dibuja una criatura que entrena encima de él. */
const DUMMY_STAND = 0.55;

/** Derrotada: aplastada en el suelo (las extremidades, despatarradas, las pone limbPose). */
const DOWNED_POSE: Omit<AttackPose, 'limbs'> = {
  lean: 0,
  roll: 0,
  yaw: 0,
  sx: 1.5,
  sy: 0.35,
  lift: 0,
  lunge: 0,
};
/** De los Imps solo se mezclan las extremidades: el cuerpo lo mueven su paso y su trabajo. */
/** Sin caída (lo más común): compartido, para no crear un objeto por unidad y fotograma. */
const NO_FALL: Readonly<{ sx: number; sy: number }> = { sx: 1, sy: 1 };

/** Clave de la mano: los Imps en negativo, para no chocar con las criaturas. */
const handKey = (h: { kind: 'creature' | 'imp'; id: number }) =>
  h.kind === 'imp' ? -1 - h.id : h.id;

const IMP_REST_POSE: Omit<AttackPose, 'limbs'> = { ...DOWNED_POSE, sx: 1, sy: 1 };

/** Los muebles de una sala: fijos, animados, muñecos, camas y modelos .glb puestos. */
interface RoomProps {
  key: string;
  props: AbstractMesh[];
  dummies: Array<{
    mesh: Mesh;
    yaw: number;
    x: number;
    z: number;
    hitAt: number;
    from: { x: number; y: number };
  }>;
  bedSpots: Map<number, BedSpot>;
  modelRoots: TransformNode[];
  spinningNodes: TransformNode[];
  pulsing: Mesh[];
  spinning: Mesh[];
  flickering: Mesh[];
  treasuryBlocks: Array<{
    mesh: Mesh;
    tile: number;
    roomId: number;
    girth?: number;
    base?: boolean;
  }>;
}

/**
 * Desecha los muebles de una sala. Las piezas animadas de los kits (llamas, gema, ruletas, oro) no van en `props`:
 * también se desechan, o cada obra dejaba copias vivas (miles de mallas en una partida larga; el teléfono se quedaba
 * sin memoria gráfica y perdía el contexto WebGL). Desechar dos veces la misma malla no hace nada.
 */
function disposeRoomProps(set: RoomProps): void {
  for (const p of set.props) p.dispose();
  for (const m of animatedPropMeshes(set)) m.dispose();
  for (const d of set.dummies) d.mesh.dispose();
  for (const r of set.modelRoots) r.dispose(false, false);
}

export class EntitiesView {
  /** Criaturas seleccionadas en grupo (brillan y llevan la barra con marco, como la de la ficha). */
  group: ReadonlySet<number> = new Set();

  private readonly imps = new Map<number, ImpMesh>();
  private readonly creatures = new Map<number, CreatureMesh>();
  /** Animaciones puntuales de las criaturas (bofetada, soltar, subir de nivel, morir). */
  readonly anims = new AnimBoard();
  /** Golpes de las criaturas: cada uno sale cuando de verdad ataca (sube su `attackReadyTick`). */
  readonly attacks = new AttackClock();
  /** Rumbo (suavizado) de la criatura poseída: en primera persona mira hacia donde mira la cámara. */
  possessedFacing: number | null = null;
  /** La mano de esqueleto (la pone el renderer en cada fotograma), o null si no se ve (teléfono, posesión). */
  hand: HandHang | null = null;
  /** Último sitio donde se dibujó colgando de la mano cada unidad (`c:id` o `i:id`), para que caiga desde ahí. */
  private readonly lastHeld = new Map<string, { x: number; y: number; z: number }>();
  /** Caídas en curso al soltar: desde dónde y cuándo. */
  private readonly falls = new Map<
    string,
    { start: number; from: { x: number; y: number; z: number }; height: number }
  >();
  /** Unidades subidas al grupo de dibujo de la mano. */
  private readonly lifted = new Set<string>();
  /** Imps abofeteados: cuándo empezó su vuelta. */
  private readonly impSpins = new Map<number, number>();

  impSlapped(id: number, now: number): void {
    this.impSpins.set(id, now);
  }

  /** Sube o baja una unidad al grupo de la mano, solo al cambiar. */
  private setLifted(key: string, body: AbstractMesh, on: boolean): void {
    if (on === this.lifted.has(key)) return;
    liftToHand(body, on);
    if (on) this.lifted.add(key);
    else this.lifted.delete(key);
  }

  /**
   * Caída al soltar: si en el fotograma anterior colgaba de la mano, empieza a caer desde allí. Coloca el cuerpo
   * (ya puesto en su sitio del suelo) en su punto de la caída y devuelve las escalas del aplastamiento.
   */
  private fallFrom(
    key: string,
    body: AbstractMesh,
    now: number,
  ): Readonly<{ sx: number; sy: number }> {
    const from = this.lastHeld.get(key);
    if (from) {
      this.lastHeld.delete(key);
      this.falls.set(key, { start: now, from, height: Math.max(0, from.y - body.position.y) });
    }
    const fall = this.falls.get(key);
    if (!fall) return NO_FALL;
    const f = dropFall(now - fall.start, fall.height);
    if (f.done) {
      this.falls.delete(key);
      return NO_FALL;
    }
    body.position.x = fall.from.x + (body.position.x - fall.from.x) * f.travel;
    body.position.z = fall.from.z + (body.position.z - fall.from.z) * f.travel;
    body.position.y += f.lift;
    return { sx: f.sx, sy: f.sy };
  }
  private readonly dying: Array<{ mesh: CreatureMesh; born: number }> = [];
  private propSignature = '';
  /** Muebles de cada sala (se rehacen solo las que cambian; ver `syncProps`). */
  private readonly roomProps = new Map<number, RoomProps>();
  /** Hay que rehacer todas las salas (llegó un modelo .glb). */
  private propsDirty = false;
  /** Giro de la cámara con el que se hicieron los muebles. */
  private propRotation = -1;
  /** Giro de la cámara (0 a 3): los muebles de pared de las salas van en los lados lejos de ella (`kitLayout`). */
  viewRotation = 0;
  private props: AbstractMesh[] = [];
  private pulsing: Mesh[] = [];
  private spinning: Mesh[] = [];
  /** Llamas de los braseros: titilan cada una a su ritmo. */
  private flickering: Mesh[] = [];
  private treasuryBlocks: Array<{
    mesh: Mesh;
    tile: number;
    roomId: number;
    girth?: number;
    /** Origen en la base del montón (kit de Blender), no en su centro. */
    base?: boolean;
  }> = [];
  private readonly goldMat: StandardMaterial;

  /** Modelos .glb de las salas (Blender); al llegar uno, se rehacen las salas. */
  private readonly roomModels: RoomModels;
  /** Modelos .glb de criaturas (Blender); por ahora, el Imp. */
  private readonly creatureModels: CreatureModels;
  /** Copias de modelos .glb puestas en las salas (se tiran al rehacerlas). */
  private modelRoots: TransformNode[] = [];
  /** Nodos de esos modelos que giran (el remolino del Portal). */
  private spinningNodes: TransformNode[] = [];

  constructor(private readonly scene: Scene) {
    this.goldMat = material(scene, [0.95, 0.8, 0.2], 0.4);
    this.roomModels = new RoomModels(scene, () => {
      this.propSignature = '';
      this.propsDirty = true;
    });
    // Al llegar un modelo de criatura, los Imps y las criaturas se rehacen con él en el siguiente cuadro.
    this.creatureModels = new CreatureModels(scene, () => {
      for (const m of this.imps.values()) this.disposeImp(m);
      this.imps.clear();
      for (const m of this.creatures.values()) this.disposeCreature(m);
      this.creatures.clear();
    });
  }

  /** Junta el cuerpo y las piezas de un modelo en una sola malla (ver buildModelMesh). */
  private buildModel(
    name: string,
    core: Mesh | null,
    coreColor: RGB,
    parts: readonly ModelPart[],
    owner: number,
    look?: CreatureLook,
    /** Tipo de criatura (para sus huesos de más: alas, aureola, arma). */
    type?: string,
  ): {
    body: Mesh;
    mat: StandardMaterial;
    glowMat: StandardMaterial | null;
    rig: ModelRig | null;
  } {
    const rigged = look ? { rig: rigOf(look, type), look } : undefined;
    return buildModelMesh(this.scene, name, core, coreColor, parts, owner, rigged);
  }

  /** Quita una criatura con sus materiales (son propios de ella). */
  private disposeCreature(m: CreatureMesh): void {
    for (const z of m.zs ?? []) z.dispose();
    disposeModel(m.body);
    m.rig.skeleton.dispose();
    // Las estrellas de aturdida llevan su propio material: se va con ellas (antes quedaba uno por criatura que se iba).
    m.stars.dispose(false, true);
  }

  private workCues: WorkCue[] = [];
  /** Pisadas de este fotograma (polvo y sonido; feel/footsteps.ts). */
  private stepCues: StepCue[] = [];
  /** El paso de cada criatura e Imp, que avanza con lo que anda. */
  private readonly walks = new WalkCycles();
  private readonly strokes = new WorkStrokes();
  /** Segundos desde el fotograma anterior (para el paso). */
  private frameDt = 0;
  private lastFrameAt: number | null = null;

  /** Qué suelo hay en cada punto del mapa (tierra, piedra, agua o lava). */
  private floorLookup(sandbox: GameSource, data: DataSet): (x: number, z: number) => FloorKind {
    // Una vez por partida: el estado se lee al llamar (en red llega uno nuevo con cada cambio).
    if (this.floorAt && this.floorFor === sandbox && this.floorData === data) return this.floorAt;
    const kinds = rulesOf(data).terrain.map((t) => floorKindOf(t.id));
    this.floorFor = sandbox;
    this.floorData = data;
    this.floorAt = (x, z) => {
      const state = sandbox.state;
      const tx = Math.floor(x);
      const tz = Math.floor(z);
      if (tx < 0 || tz < 0 || tx >= state.width || tz >= state.height) return 'dirt';
      return kinds[state.terrain[tz * state.width + tx] as number] ?? 'dirt';
    };
    return this.floorAt;
  }
  private floorFor: GameSource | null = null;
  private floorData: DataSet | null = null;
  private floorAt: ((x: number, z: number) => FloorKind) | null = null;
  // Colecciones del fotograma: se vacían y se reusan en vez de crearse cada vez (menos basura para el recolector).
  private readonly aliveImps = new Set<number>();
  /** Uno por lista (cadáveres, cerditos, barras del Corazón, de las salas y trampas). */
  private readonly aliveScratch = Array.from({ length: 5 }, () => new Set<number>());
  private readonly aliveCreatures = new Set<number>();
  private readonly handIndex = new Map<number, number>();
  private readonly taskById = new Map<number, Task>();
  private readonly roomById = new Map<number, Room>();
  private readonly creatureById = new Map<number, Creature>();
  private readonly sparring = new Map<number, number>();
  private readonly fills = new Map<number, number>();
  private speedsOf: DataSet | null = null;
  private speeds = new Map<string, number>();

  /** Pisadas de este fotograma (las vacía). */
  takeStepCues(): StepCue[] {
    const out = this.stepCues;
    this.stepCues = [];
    return out;
  }

  /** Apunta las pisadas de `feet` de una unidad en (`x`, `z`) mirando a `heading`. */
  private noteSteps(
    step: StepResult,
    x: number,
    z: number,
    heading: number,
    radius: number,
    floorAt: (x: number, z: number) => FloorKind,
    audible: boolean,
    loud: boolean,
  ): void {
    for (const foot of step.feet) {
      const p = footPoint(x, z, heading, foot, radius * 0.45, radius * 0.3);
      this.stepCues.push({ x: p.x, z: p.z, floor: floorAt(p.x, p.z), size: radius, audible, loud });
    }
  }

  /** Golpes de trabajo de los Imps en este fotograma (para chispas, polvo y sonido; los vacía). */
  takeWorkCues(): WorkCue[] {
    const out = this.workCues;
    this.workCues = [];
    return out;
  }

  private sack: Mesh | null = null;

  /**
   * Saco de oro de los Imps (oculto; cada Imp lleva una instancia): saco de arpillera con el cuello atado y monedas
   * asomando, con el origen en su base para que se balancee colgando de las manos.
   */
  private sackTemplate(): Mesh {
    if (this.sack) return this.sack;
    const sackBody = CreateSphere('sackBody', { diameter: 1, segments: 6 }, this.scene);
    sackBody.scaling.set(0.255 * S, 0.225 * S, 0.255 * S);
    sackBody.position.y = 0.1125 * S;
    paint(sackBody, [0.5, 0.36, 0.2]);
    const neck = CreateCylinder(
      'sackNeck',
      { diameterTop: 0.135 * S, diameterBottom: 0.09 * S, height: 0.075 * S, tessellation: 8 },
      this.scene,
    );
    neck.position.y = 0.24 * S;
    paint(neck, [0.36, 0.25, 0.13]);
    const coins = CreateCylinder(
      'sackCoins',
      { diameter: 0.12 * S, height: 0.03 * S, tessellation: 8 },
      this.scene,
    );
    coins.position.y = 0.285 * S;
    paint(coins, [0.95, 0.78, 0.2]);
    const sack = BabylonMesh.MergeMeshes([sackBody, neck, coins], true) as Mesh;
    sack.name = 'impSack';
    const mat = new StandardMaterial('impSackMat', this.scene);
    mat.diffuseColor = new Color3(1, 1, 1);
    mat.specularColor = new Color3(0.15, 0.13, 0.08);
    mat.emissiveColor = RIM;
    sack.material = mat;
    sack.isPickable = false;
    sack.isVisible = false;
    this.sack = sack;
    return sack;
  }

  /** Muñecos de la Sala de entrenamiento: su malla, su giro, dónde están y el último golpe (cuándo y desde dónde). */
  private dummies: Array<{
    mesh: Mesh;
    yaw: number;
    x: number;
    z: number;
    hitAt: number;
    from: { x: number; y: number };
  }> = [];

  /**
   * Postura al entrenar: en la Sala de entrenamiento, de cara al muñeco más cercano, al que cada puñetazo hace
   * cabecear (la postura es la de siempre: null); en el Foso, de cara a su pareja y golpeándola por turnos, y la pareja
   * encaja cada golpe. Null si no entrena, anda o no tiene con quién.
   */
  private trainingPose(
    c: Creature,
    m: CreatureMesh,
    room: Room | undefined,
    sparring: ReadonlyMap<number, number>,
    creatureById: ReadonlyMap<number, Creature>,
    moving: boolean,
    timeSeconds: number,
  ): AttackPose | null {
    const last = m.trainAt ?? timeSeconds;
    m.trainAt = room && !moving ? timeSeconds : null;
    m.standOff = null;
    if (!room || moving) return null;
    if (room.type === 'trainingRoom') {
      let best: (typeof this.dummies)[number] | null = null;
      let bestD = DUMMY_REACH;
      for (const d of this.dummies) {
        const dist = Math.hypot(d.x - c.x, d.z - c.y);
        if (dist < bestD) {
          best = d;
          bestD = dist;
        }
      }
      if (!best) return null;
      // Si está encima del muñeco (las criaturas paran en el centro del tile), se dibuja un paso apartada.
      const dx = c.x - best.x;
      const dz = c.y - best.z;
      const len = Math.hypot(dx, dz);
      if (len < DUMMY_STAND) {
        const ux = len > 1e-3 ? dx / len : Math.sin(c.id * 2.4);
        const uz = len > 1e-3 ? dz / len : Math.cos(c.id * 2.4);
        m.standOff = { x: best.x + ux * DUMMY_STAND - c.x, z: best.z + uz * DUMMY_STAND - c.y };
      }
      const ox = c.x + (m.standOff?.x ?? 0);
      const oz = c.y + (m.standOff?.z ?? 0);
      m.heading = turnToward(m.heading, best.x - ox, best.z - oz);
      if (trainPunchesBetween(last, timeSeconds, c.id + Math.PI / 2) > 0) {
        best.hitAt = timeSeconds;
        best.from = { x: ox, y: oz };
      }
      return null;
    }
    if (room.type !== 'combatPit') return null;
    const partner = creatureById.get(sparring.get(c.id) ?? -1);
    if (!partner || Math.hypot(partner.x - c.x, partner.y - c.y) > SPAR_REACH) return null;
    m.heading = turnToward(m.heading, partner.x - c.x, partner.y - c.y);
    if (sparImpactBetween(last, timeSeconds, c.id, partner.id, impactSeconds(m.style)))
      this.hits.hit(partner.id, timeSeconds, { x: c.x, y: c.y });
    const age = sparAge(timeSeconds, c.id, partner.id);
    return age < attackSeconds(m.style)
      ? attackPose(m.style, age)
      : readyPose(m.style, timeSeconds, c.id * 1.3);
  }

  /** Los muñecos cabecean tras cada golpe (se inclinan alejándose de quien les pegó y vuelven oscilando). */
  private swayDummies(timeSeconds: number): void {
    for (const d of this.dummies) {
      const tilt = tiltToward(
        dummyWobble(timeSeconds - d.hitAt),
        d.yaw,
        d.x - d.from.x,
        d.z - d.from.y,
      );
      d.mesh.rotation.x = tilt.x;
      d.mesh.rotation.z = tilt.z;
    }
  }

  /** Camas de las Guaridas por tile (centro, cabecera y altura), según los muebles dibujados. */
  private bedSpots = new Map<number, BedSpot>();
  private snoreCues: { x: number; y: number; z: number }[] = [];

  /** Ronquidos de este fotograma (para el sonido; los vacía). */
  takeSnoreCues(): { x: number; y: number; z: number }[] {
    const out = this.snoreCues;
    this.snoreCues = [];
    return out;
  }

  /** La cama de la criatura si está tumbada en ella: su tile de cama y no lejos del centro. */
  private bedUnder(c: Creature, width: number): BedSpot | null {
    const t = c.beds[0];
    if (t === undefined) return null;
    const spot = this.bedSpots.get(t);
    if (!spot) return null;
    const x = (t % width) + 0.5;
    const z = Math.floor(t / width) + 0.5;
    return Math.hypot(c.x - x, c.y - z) < 0.6 ? spot : null;
  }

  /** Zetas que salen de la cabeza de la criatura dormida en su cama y, si es tuya, ronquidos de vez en cuando. */
  private sleepEffects(
    c: Creature,
    m: CreatureMesh,
    bed: BedSpot | null,
    localPlayer: number,
    timeSeconds: number,
  ): void {
    const shown = bed !== null && m.body.isEnabled();
    if (shown && !m.zs) {
      m.zs = [];
      for (let k = 0; k < SLEEP_Z_COUNT; k++) {
        const z = CreatePlane(`creatureZ${c.id}_${k}`, { size: 1 }, this.scene);
        z.material = this.sleepZMaterial();
        z.billboardMode = BabylonMesh.BILLBOARDMODE_ALL;
        z.isPickable = false;
        m.zs.push(z);
      }
    }
    const zs = shown ? sleepZs(timeSeconds, c.id * 0.37) : null;
    // La cabeza queda hacia la cabecera, a un tercio de la altura del centro del cuerpo.
    const hx = bed ? m.body.position.x + Math.sin(bed.head) * m.height * 0.32 : 0;
    const hz = bed ? m.body.position.z + Math.cos(bed.head) * m.height * 0.32 : 0;
    const hy = bed ? m.body.position.y + lookOf(c.type).radius : 0;
    m.zs?.forEach((mesh, k) => {
      const z = zs?.[k];
      mesh.setEnabled(!!z && z.alpha > 0.01);
      if (!z) return;
      mesh.position.set(hx + z.x * S, hy + 0.06 * S + z.y * S * 1.4, hz);
      mesh.scaling.setAll(z.size * S * 1.3);
      mesh.visibility = z.alpha;
    });
    if (shown && c.owner === localPlayer) {
      const from = m.sleptAt ?? timeSeconds;
      if (snoresBetween(from, timeSeconds, c.id * 0.91) > 0)
        this.snoreCues.push({ x: hx, y: hy, z: hz });
      m.sleptAt = timeSeconds;
    } else m.sleptAt = null;
  }

  private zMat: StandardMaterial | null = null;

  /** Material de las zetas de los holgazanes: una «Z» blanca con borde oscuro, la misma para todos. */
  private sleepZMaterial(): StandardMaterial {
    if (this.zMat) return this.zMat;
    const tex = RawTexture.CreateRGBATexture(zGlyphPixels(64), 64, 64, this.scene, true, true);
    tex.name = 'sleepZTex';
    tex.hasAlpha = true;
    const mat = new StandardMaterial('sleepZMat', this.scene);
    // La letra da el color (emisivo, sin luces) y su canal alfa recorta el resto del cuadrado.
    mat.emissiveTexture = tex;
    mat.diffuseTexture = tex;
    mat.useAlphaFromDiffuseTexture = true;
    mat.diffuseColor = new Color3(0, 0, 0);
    mat.specularColor = new Color3(0, 0, 0);
    mat.disableLighting = true;
    mat.backFaceCulling = false;
    this.zMat = mat;
    return mat;
  }

  /**
   * Quita un Imp con sus materiales (son suyos), salvo los compartidos, que se sueltan antes: el del oro y el de las
   * zetas.
   */
  /** Aros dorados de veterano (instancias de una plantilla por tamaño), del más pequeño al más grande. */
  private ringTemplates: Mesh[] | null = null;

  private syncRings(m: ImpMesh, id: number, count: number): void {
    if (m.rings.length === count) return;
    for (const r of m.rings) r.dispose();
    m.rings = [];
    if (count === 0) return;
    if (!this.ringTemplates) {
      const mat = new StandardMaterial('veteranRingMat', this.scene);
      mat.diffuseColor = new Color3(0.85, 0.66, 0.24);
      mat.specularColor = new Color3(0.6, 0.5, 0.25);
      mat.emissiveColor = new Color3(0.2, 0.14, 0.04);
      this.ringTemplates = [0.25, 0.3, 0.35].map((r, k) => {
        const t = CreateTorus(
          `veteranRing${k}`,
          { diameter: 2 * r * S, thickness: 0.018 * S, tessellation: 28 },
          this.scene,
        );
        t.material = mat;
        t.isPickable = false;
        t.isVisible = false;
        return t;
      });
    }
    for (let k = 0; k < count; k++) {
      const r = this.ringTemplates[k]!.createInstance(`veteranRing${id}_${k}`);
      r.isPickable = false;
      m.rings.push(r);
    }
  }

  private disposeImp(m: ImpMesh): void {
    for (const z of m.zs) z.dispose();
    for (const r of m.rings) r.dispose();
    m.gold.dispose();
    disposeModel(m.body);
    m.rig.skeleton.dispose();
  }

  /**
   * Golpe al aire de la criatura poseída al pulsar el ataque (si no hay nadie a tiro, la simulación no ataca, pero el
   * brazo se mueve igual). Si ya está a medio golpe, no lo corta.
   */
  swingNow(id: number, now: number): void {
    const m = this.creatures.get(id);
    const s = this.attacks.age(id, now);
    if (m && (!s || s.age >= attackSeconds(m.style))) this.attacks.start(id, now);
  }

  /** Empujón de la cámara en primera persona por el golpe en curso de la criatura poseída (0 si no golpea). */
  attackKick(id: number, now: number): ReturnType<typeof firstPersonKick> {
    const m = this.creatures.get(id);
    const s = this.attacks.age(id, now);
    if (!m || !s) return { forward: 0, pitch: 0, yaw: 0, roll: 0 };
    return firstPersonKick(m.style, s.age, m.style === 'claw' && s.left);
  }

  /** Coloca a los Imps y reconstruye los accesorios de las salas si cambiaron. */
  update(
    sandbox: GameSource,
    data: DataSet,
    timeSeconds: number,
    handAt: { x: number; y: number } | null = null,
    /** Niebla de guerra: tiles que el jugador local ve ahora. Si se indica, los enemigos fuera de la vista no se dibujan. */
    visible: Uint8Array | null = null,
    localPlayer = 1,
    hoverUnit: { kind: 'creature' | 'imp'; id: number } | null = null,
    /** Criatura con la ficha abierta (su barra lleva marco blanco), o null. */
    selectedId: number | null = null,
    /** Imp con la ficha abierta (brilla en blanco), o null. */
    selectedImpId: number | null = null,
    /** Criatura poseída: la cámara está en su cabeza; se dibuja sin cabeza, para ver sus brazos y su arma. */
    hiddenId: number | null = null,
  ): void {
    const { state } = sandbox;
    const alive = this.aliveImps;
    alive.clear();
    this.frameDt =
      this.lastFrameAt === null ? 0 : Math.max(0, Math.min(0.1, timeSeconds - this.lastFrameAt));
    this.lastFrameAt = timeSeconds;
    const floorAt = this.floorLookup(sandbox, data);
    const impSpeed = data.creatures.find((d) => d.id === 'imp')?.base.speed ?? 2.5;
    const rules = rulesOf(data);
    const slapBonus = data.global.slap.workSpeedBonus;
    const impMaxLevel = data.global.imps.leveling.maxLevel;
    // Posición de cada cosa en la mano: cuelgan en fila junto al cursor, en el orden en que se recogieron.
    // Clave numérica: los Imps en negativo (sus ids pueden coincidir con los de las criaturas).
    const handIndex = this.handIndex;
    handIndex.clear();
    const me = state.players.find((p) => p.id === localPlayer);
    if (me) for (let n = 0; n < me.hand.length; n++) handIndex.set(handKey(me.hand[n]!), n);
    const hiddenByFog = (owner: number, x: number, y: number) =>
      visible !== null &&
      owner !== localPlayer &&
      visible[Math.floor(y) * state.width + Math.floor(x)] !== 1;
    const taskById = this.taskById;
    taskById.clear();
    for (const t of state.tasks) taskById.set(t.id, t);
    for (const imp of state.imps) {
      alive.add(imp.id);
      let m = this.imps.get(imp.id);
      if (!m) {
        // El modelo de Blender si ya cargó; si no, el de piezas (cápsula del color del jugador).
        const glb = this.creatureModels.core(
          IMP_MODEL_ID,
          `impCore${imp.id}`,
          IMP_HEIGHT * IMP_MODEL_HEIGHT,
          IMP_HEIGHT / 2,
          playerColor(imp.owner),
        );
        const { body, rig } = glb
          ? buildModelMesh(this.scene, `imp${imp.id}`, glb.mesh, [1, 1, 1], [], imp.owner, {
              rig: glb.rig,
              look: IMP_LOOK,
              prebuilt: { texture: glb.texture, glow: glb.glow },
            })
          : this.buildModel(
              `imp${imp.id}`,
              CreateCapsule(
                `impCore${imp.id}`,
                {
                  height: IMP_HEIGHT,
                  radius: IMP_RADIUS,
                  tessellation: 14,
                  capSubdivisions: 4,
                  subdivisions: 1,
                },
                this.scene,
              ),
              playerColor(imp.owner),
              impParts(),
              imp.owner,
              IMP_LOOK,
            );
        // Sombra del color del jugador bajo los pies: ayuda a ver al Imp aunque sea pequeño.
        const shadow = CreateDisc(
          `impShadow${imp.id}`,
          { radius: 0.2 * S, tessellation: 10 },
          this.scene,
        );
        shadow.material = material(this.scene, playerColor(imp.owner), 0.5);
        shadow.parent = body;
        shadow.rotation.x = Math.PI / 2;
        shadow.position.y = -IMP_HEIGHT / 2 - 0.07 * S;
        shadow.isPickable = false;
        const gold = this.sackTemplate().createInstance(`impSack${imp.id}`);
        gold.parent = body;
        gold.position.y = IMP_HEIGHT / 2 + 0.02 * S;
        gold.isPickable = false;
        const mark = ownerMarkOf(imp.owner, localPlayer).show
          ? this.makeEnemyMark(`enemyMark${imp.id}i`, imp.owner, body, IMP_HEIGHT / 2 + 0.3 * S)
          : undefined;
        const zs: Mesh[] = [];
        for (let k = 0; k < SLEEP_Z_COUNT; k++) {
          const z = CreatePlane(`impZ${imp.id}_${k}`, { size: 1 }, this.scene);
          z.material = this.sleepZMaterial();
          z.billboardMode = BabylonMesh.BILLBOARDMODE_ALL;
          z.parent = body;
          z.isPickable = false;
          z.setEnabled(false);
          zs.push(z);
        }
        m = {
          body,
          key: `i:${imp.id}`,
          gold,
          mark,
          zs,
          rings: [],
          heading: 0,
          rig: rig as ModelRig,
        };
        this.imps.set(imp.id, m);
      }
      const prev = sandbox.previous.get(imp.id) ?? imp;
      const a = sandbox.alpha;
      let impFall = NO_FALL;
      let impStep: StepResult | null = null;
      if (imp.held) {
        // En la mano: cuelga junto al cursor y se balancea. Solo los de la mano del jugador local: los que tiene otro
        // jugador en la suya no están en el mapa y no se dibujan (antes colgaban del cursor propio como si fueran tuyos).
        const n = handIndex.get(-1 - imp.id);
        const inMyHand = n !== undefined && (handAt !== null || this.hand !== null);
        const at = handAt ?? { x: imp.x, y: imp.y };
        if (this.hand && n !== undefined) {
          // Colgando de la mano de esqueleto, con su balanceo.
          const p = hangPoint(this.hand, n, IMP_HEIGHT / 2 + 0.2);
          m.body.position.set(p.x, p.y, p.z);
          this.lastHeld.set(m.key, p);
        } else
          m.body.position.set(
            at.x + (n ?? 0) * 0.25,
            1.5 + 0.1 * Math.sin(timeSeconds * 6 + (n ?? 0)),
            at.y,
          );
        this.setLifted(m.key, m.body, !!this.hand && n !== undefined);
        m.body.setEnabled(inMyHand);
        m.gold.setEnabled(imp.carry > 0 && inMyHand);
      } else {
        // Mira hacia donde camina y da saltitos al andar.
        m.heading = turnToward(m.heading, imp.x - prev.x, imp.y - prev.y);
        m.body.rotation.y = m.heading;
        const px = prev.x + (imp.x - prev.x) * a;
        const pz = prev.y + (imp.y - prev.y) * a;
        // El paso avanza con lo que anda (no patina) y al girar en el sitio da pasitos.
        impStep = this.walks.advance(
          m.key,
          px,
          pz,
          m.heading,
          radiansPerTile(IMP_STRIDE, impSpeed),
          this.frameDt,
          timeSeconds,
          imp.id + Math.PI / 2,
        );
        const hop = impStep.stepping ? 0.04 * S * Math.abs(Math.cos(impStep.phase)) : 0;
        m.body.position.set(px, 0.1 * S + IMP_HEIGHT / 2 + hop, pz);
        this.setLifted(m.key, m.body, false);
        impFall = this.fallFrom(m.key, m.body, timeSeconds);
        m.gold.setEnabled(imp.carry > 0 && !hiddenByFog(imp.owner, imp.x, imp.y));
        m.body.setEnabled(!hiddenByFog(imp.owner, imp.x, imp.y));
      }
      // Holgazanea (solo se sabe de los propios): se balancea y le salen zetas de la cabeza («ZzZz…»).
      const lazy = imp.owner === localPlayer && imp.loafUntil > state.tick && !imp.held;
      const zs = lazy ? sleepZs(timeSeconds, imp.id * 0.37) : null;
      m.zs.forEach((mesh, k) => {
        const z = zs?.[k];
        mesh.setEnabled(!!z && z.alpha > 0.01);
        if (!z) return;
        mesh.position.set(z.x * S, IMP_HEIGHT / 2 + 0.12 * S + z.y * S, 0);
        mesh.scaling.setAll(z.size * S);
        mesh.visibility = z.alpha;
      });
      // Al andar se contonea e inclina; quieto, respira (holgazaneando, se balancea más).
      const impMoving = Math.hypot(imp.x - prev.x, imp.y - prev.y) > 1e-4 && !imp.held;
      const impGait = gaitPose(timeSeconds, imp.id * 1.7, impMoving, 2.4);
      m.body.rotation.z = lazy ? 0.25 * Math.sin(timeSeconds * 2.5 + imp.id) : impGait.roll;
      // Picando o excavando: golpes rápidos hacia delante. Cargado de oro: echado hacia atrás por el peso del saco.
      const loaded = imp.carry > 0 && impMoving;
      m.body.rotation.x =
        (loaded ? -0.12 : impGait.lean) +
        actionLean(timeSeconds, imp.id, imp.mode === 'working' ? 'work' : 'none');
      // Brazos, pies y cabeza: pica, sube el oro sobre la cabeza, patalea en la mano o mira alrededor.
      const impLimbs: LimbActivity = imp.held
        ? 'held'
        : imp.carry > 0
          ? 'carry'
          : imp.mode === 'working' && !impMoving
            ? 'work'
            : impMoving
              ? 'walk'
              : 'idle';
      // El pico baja al ritmo de su trabajo de verdad: más rápido con el nivel y tras una bofetada.
      const stroke =
        impLimbs === 'work'
          ? this.strokes.advance(
              imp.id,
              impLevelFactor(rules, imp, 'workPerLevel') *
                (state.tick < imp.slapUntil ? 1 + slapBonus : 1),
              this.frameDt,
              imp.id + Math.PI / 2,
            )
          : null;
      if (!stroke) this.strokes.forget(imp.id);
      const impPose = this.impPoses.blend(
        imp.id,
        impLimbs,
        {
          ...IMP_REST_POSE,
          limbs: limbPose(
            timeSeconds,
            imp.id + Math.PI / 2,
            impLimbs,
            impMoving || !!impStep?.stepping,
            14,
            impStep?.phase,
            stroke?.phase,
          ),
        },
        timeSeconds,
      );
      applyLimbPose(m.rig, impPose.limbs);
      if (impStep && m.body.isEnabled() && impLimbs !== 'held' && impLimbs !== 'work')
        this.noteSteps(
          impStep,
          m.body.position.x,
          m.body.position.z,
          m.heading,
          IMP_RADIUS,
          floorAt,
          imp.owner === localPlayer,
          false,
        );
      // Trabajando a golpes: de cara a lo que trabaja y, cada vez que el pico o el martillo baja, algo salta de ahí.
      const task = imp.goal === 'task' ? taskById.get(imp.taskId) : undefined;
      const workKind = task && impLimbs === 'work' ? workKindOf(task.kind) : null;
      if (task && workKind) {
        const tx = (task.tile % state.width) + 0.5;
        const tz = Math.floor(task.tile / state.width) + 0.5;
        m.heading = turnToward(m.heading, tx - imp.x, tz - imp.y);
        m.body.rotation.y = m.heading;
      }
      // Abofeteado: da una vuelta entera dando un saltito.
      const spinAt = this.impSpins.get(imp.id);
      if (spinAt !== undefined) {
        const age = timeSeconds - spinAt;
        if (age >= SPIN_SECONDS || imp.held) this.impSpins.delete(imp.id);
        else {
          m.body.rotation.y = m.heading + slapSpin(age);
          m.body.position.y += slapHop(age) * IMP_HEIGHT;
        }
      }
      if (task && workKind && stroke && stroke.strikes > 0 && m.body.isEnabled())
        this.workCues.push({
          kind: workKind,
          ...workHitPoint(task.kind, imp.x, imp.y, task.tile, state.width),
          color: playerColor(imp.owner),
          audible: imp.owner === localPlayer,
          vigor: impStrikeVigor(imp.level),
          golden: goldenStrikes(imp.level, impMaxLevel),
        });
      // Aros de veterano a sus pies, planos en el suelo (no se ladean con él): uno en el nivel 5, dos en el 10 y tres
      // en el 15.
      this.syncRings(m, imp.id, veteranRings(imp.level));
      const ringsOn = m.body.isEnabled() && !imp.held;
      for (const r of m.rings) {
        r.setEnabled(ringsOn);
        r.position.set(m.body.position.x, 0.1 * S + 0.01, m.body.position.z);
      }
      // El saco de oro se balancea a cada paso y crece con lo que lleva.
      if (imp.carry > 0) {
        const swing = sackSwing(timeSeconds, imp.id, impMoving, 14);
        m.gold.rotation.set(swing.x, 0, swing.z);
        m.gold.scaling.setAll(sackScale(imp.carry, data.economy.impCarryGold));
      }
      // Bajo el cursor: más grande y brillante (los Imps son pequeños: se agrandan más). Cargado, algo achaparrado.
      const impHovered = hoverUnit?.kind === 'imp' && hoverUnit.id === imp.id && !imp.held;
      const levelScale = impLevelScale(imp.level);
      const impScale = (impHovered ? 1.7 : 1) * levelScale;
      // Más grande con el nivel, pero con los pies (y sus aros) en el suelo.
      if (!imp.held) m.body.position.y += (levelScale - 1) * (IMP_HEIGHT / 2 + 0.07 * S);
      m.body.scaling.set(
        impScale * impFall.sx,
        impScale * (loaded ? 0.93 : impGait.breath) * impFall.sy,
        impScale * impFall.sx,
      );
      // Colgando de la mano: se ladea con el balanceo.
      if (imp.held && this.hand) {
        m.body.rotation.z += this.hand.angleX;
        m.body.rotation.x -= this.hand.angleZ;
      }
      const impSelected = selectedImpId === imp.id;
      const impMat = m.body.material as StandardMaterial | null;
      if (impMat)
        impMat.emissiveColor.copyFrom(
          impSelected ? selectedGlow(timeSeconds) : impHovered ? HOVER_GLOW : NO_GLOW,
        );
    }
    for (const [id, m] of this.imps) {
      if (!alive.has(id)) {
        this.disposeImp(m);
        this.imps.delete(id);
        this.impPoses.forget(id);
        this.impSpins.delete(id);
        this.strokes.forget(id);
        this.falls.delete(`i:${id}`);
        this.walks.forget(`i:${id}`);
        this.lastHeld.delete(`i:${id}`);
        this.lifted.delete(`i:${id}`);
      }
    }

    this.updateCreatures(
      sandbox,
      data,
      timeSeconds,
      handAt,
      hiddenByFog,
      hoverUnit,
      handIndex,
      localPlayer,
      selectedId,
      hiddenId,
    );
    for (let i = this.dying.length - 1; i >= 0; i--) {
      const d = this.dying[i]!;
      const pose = deathPose(timeSeconds - d.born);
      if (pose.done) {
        this.disposeCreature(d.mesh);
        this.dying.splice(i, 1);
        continue;
      }
      d.mesh.body.scaling.set(pose.sx, pose.sy, pose.sx);
      d.mesh.body.position.y = 0.1 * S + (d.mesh.height * pose.sy) / 2;
      const mat = d.mesh.body.material as StandardMaterial | null;
      if (mat) mat.alpha = pose.alpha;
      if (d.mesh.glowMat) d.mesh.glowMat.alpha = pose.alpha;
    }
    this.updateTraps(state, data, localPlayer, visible);
    this.updateHeartBars(state, data, localPlayer, visible);
    this.updateRoomTileBars(state, data, localPlayer, visible);
    this.updatePiglets(state, localPlayer, timeSeconds);
    this.updateCorpses(state, localPlayer, visible);
    this.updateRally(state, localPlayer, timeSeconds);
    this.syncProps(state, data);
    for (const p of this.pulsing) p.scaling.setAll(1 + 0.06 * Math.sin(timeSeconds * 3));
    for (const s of this.spinning) s.rotation.y = timeSeconds * 0.8;
    // El remolino del Portal gira hacia dentro, como un pozo que traga.
    for (const s of this.spinningNodes) s.rotation.y = -timeSeconds * 1.1;
    this.flickering.forEach((f, k) => {
      const a =
        1 + 0.12 * Math.sin(timeSeconds * 12 + k * 1.7) + 0.07 * Math.sin(timeSeconds * 27 + k);
      f.scaling.set(a, a * (1.15 + 0.15 * Math.sin(timeSeconds * 9 + k * 2.3)), a);
    });
    // Una vez por sala, no por montón.
    const fills = this.fills;
    fills.clear();
    for (const b of this.treasuryBlocks) {
      let fill = fills.get(b.roomId);
      if (fill === undefined) {
        const room = state.rooms.find((r) => r.id === b.roomId);
        fill = room ? treasuryFill(state, data, room) : 0;
        fills.set(b.roomId, fill);
      }
      // Vacía: sin montón (antes quedaba una placa amarilla plana). Con poco oro, un montoncito estrecho que se ensancha
      // y sube a medida que se llena.
      b.mesh.setEnabled(fill > 0.01);
      b.girth ??= b.mesh.scaling.x;
      const h = Math.max(0.1, fill * 0.55);
      const w = b.girth * (0.3 + 0.7 * Math.sqrt(fill));
      b.mesh.scaling.set(w, h / 0.5, w);
      // Los montones del kit de Blender tienen el origen en su base: basta con escalarlos.
      if (!b.base) b.mesh.position.y = 0.16 + h / 2;
    }
  }

  /**
   * Símbolo de enemigo: un rombo (pirámide doble, distinto de la bolita del ánimo) del color del dueño sobre la barra
   * de vida. Cuelga del cuerpo, así que la niebla, la mano y el cursor lo ocultan o lo escalan con él.
   */
  private makeEnemyMark(name: string, owner: number, parent: Mesh, y: number): Mesh {
    const mark = CreateCylinder(
      name,
      { diameterTop: 0.26 * S, diameterBottom: 0, height: 0.22 * S, tessellation: 4 },
      this.scene,
    );
    const mat = new StandardMaterial(`${name}Mat`, this.scene);
    mat.disableLighting = true;
    mat.emissiveColor = new Color3(...ownerMarkOf(owner, 0).color);
    mark.material = mat;
    mark.parent = parent;
    mark.position.y = y;
    mark.renderingGroupId = 1;
    mark.isPickable = false;
    return mark;
  }

  private makeCreature(id: number, type: string, owner: number, localPlayer: number): CreatureMesh {
    const look = lookOf(type);
    // El modelo de Blender si la criatura tiene uno y ya cargó; si no, el de piezas sobre su cápsula.
    const modelId = CREATURE_GLB_OF_TYPE[type];
    const glb = modelId
      ? this.creatureModels.core(
          modelId,
          `creatureCore${id}`,
          look.height * (CREATURE_MODEL_HEIGHT[modelId] ?? 1),
          look.height / 2,
          playerColor(owner),
        )
      : null;
    const { body, glowMat, rig } = glb
      ? buildModelMesh(this.scene, `creature${id}`, glb.mesh, [1, 1, 1], [], owner, {
          rig: glb.rig,
          look,
          prebuilt: { texture: glb.texture, glow: glb.glow },
        })
      : this.buildModel(
          `creature${id}`,
          CreateCapsule(
            `creatureCore${id}`,
            {
              height: look.height,
              radius: look.radius,
              tessellation: 14,
              capSubdivisions: 4,
              subdivisions: 1,
            },
            this.scene,
          ),
          look.color,
          creatureParts(type),
          owner,
          look,
          type,
        );
    // Disco del color del jugador bajo los pies: distingue a los tuyos de los del rival.
    const ring = CreateDisc(
      `creatureRing${id}`,
      { radius: look.radius + 0.12 * S, tessellation: 12 },
      this.scene,
    );
    ring.material = material(this.scene, playerColor(owner), 0.6);
    ring.parent = body;
    ring.rotation.x = Math.PI / 2;
    ring.position.y = -look.height / 2 - 0.07 * S;
    ring.isPickable = false;
    const moodMat = new StandardMaterial(`mood${id}`, this.scene);
    moodMat.disableLighting = true;
    const mood = CreateSphere(
      `moodIcon${id}`,
      { diameter: MOOD_BUBBLE_SIZE * S, segments: 4 },
      this.scene,
    );
    mood.material = moodMat;
    mood.parent = body;
    const moodY = look.height / 2 + 0.24 * S;
    mood.position.y = moodY;
    mood.isPickable = false;
    // Barra de vida: las rivales la llevan dentro de un marco del color de su dueño; la seleccionada, en uno blanco.
    const bar = makeHpBar(
      this.scene,
      `bar${id}`,
      0.7 * S,
      0.08 * S,
      body,
      look.height / 2 + 0.12 * S,
    );
    bar.setFrame(creatureBarOf(owner, localPlayer, 1).frame, false);
    const mark = ownerMarkOf(owner, localPlayer).show
      ? this.makeEnemyMark(`enemyMark${id}`, owner, body, look.height / 2 + 0.55 * S)
      : undefined;
    const stars = CreateTorus(
      `stars${id}`,
      { diameter: 0.34 * S, thickness: 0.05 * S, tessellation: 12 },
      this.scene,
    );
    const starsMat = new StandardMaterial(`starsMat${id}`, this.scene);
    starsMat.disableLighting = true;
    starsMat.emissiveColor = new Color3(1, 0.9, 0.3);
    stars.material = starsMat;
    stars.isPickable = false;
    stars.setEnabled(false);
    return {
      body,
      key: `c:${id}`,
      mood,
      moodY,
      moodBand: '',
      moodSince: -1,
      bar,
      moodMat,
      mark,
      stars,
      height: look.height,
      glowMat,
      heading: 0,
      rig: rig as ModelRig,
      ring,
      style: attackStyleOf(type),
      eatStyle: eatStyleOf(type),
      eat: eatPoints(look),
    };
  }

  /** Criaturas: cápsulas de color por tipo con barra de vida (si están heridas) e icono de ánimo. */
  private updateCreatures(
    sandbox: GameSource,
    data: DataSet,
    timeSeconds: number,
    handAt: { x: number; y: number } | null,
    hiddenByFog: (owner: number, x: number, y: number) => boolean,
    hoverUnit: { kind: 'creature' | 'imp'; id: number } | null,
    handIndex: ReadonlyMap<number, number>,
    localPlayer: number,
    selectedId: number | null,
    hiddenId: number | null,
  ): void {
    const { state } = sandbox;
    const rules = rulesOf(data);
    const alive = this.aliveCreatures;
    alive.clear();
    const floorAt = this.floorLookup(sandbox, data);
    if (this.speedsOf !== data) {
      this.speedsOf = data;
      this.speeds = new Map(data.creatures.map((d) => [d.id, d.base.speed]));
    }
    const speeds = this.speeds;
    const speedOf = (type: string) => speeds.get(type) ?? 1.8;
    // Entrenando: en qué sala está cada una y las parejas del Foso de combate.
    const roomById = this.roomById;
    roomById.clear();
    for (const r of state.rooms) roomById.set(r.id, r);
    const trainingIn = (c: Creature) =>
      c.goal === 'training' && c.mode === 'acting' && !c.held && c.downedUntil <= 0
        ? roomById.get(c.targetRoom)
        : undefined;
    // Casi siempre vacío: solo se crean listas si hay alguien en un Foso.
    let pitIds: Map<number, number[]> | null = null;
    for (const c of state.creatures) {
      const r = trainingIn(c);
      if (r?.type !== 'combatPit') continue;
      pitIds ??= new Map();
      const ids = pitIds.get(r.id);
      if (ids) ids.push(c.id);
      else pitIds.set(r.id, [c.id]);
    }
    const sparring = this.sparring;
    sparring.clear();
    if (pitIds)
      for (const ids of pitIds.values()) for (const [a, b] of sparPairs(ids)) sparring.set(a, b);
    const creatureById = this.creatureById;
    creatureById.clear();
    for (const c of state.creatures) creatureById.set(c.id, c);
    for (const c of state.creatures) {
      alive.add(c.id);
      let m = this.creatures.get(c.id);
      if (!m) {
        m = this.makeCreature(c.id, c.type, c.owner, localPlayer);
        this.creatures.set(c.id, m);
      }
      const a = sandbox.alpha;
      const prev = sandbox.previousCreatures.get(c.id) ?? c;
      let creatureFall = NO_FALL;
      let step: StepResult | null = null;
      if (c.held) {
        // En la mano: cuelga junto al cursor y se balancea. Solo las de la mano del jugador local: las que tiene otro
        // jugador (un bot rival, por ejemplo) no están en el mapa y no se dibujan, ni junto al cursor propio.
        const at = handAt ?? { x: c.x, y: c.y };
        const slot = handIndex.get(c.id);
        m.body.setEnabled((handAt !== null || this.hand !== null) && slot !== undefined);
        const held = slot ?? 0;
        if (this.hand && slot !== undefined) {
          // Colgando de la mano de esqueleto por la cabeza, con su balanceo.
          const p = hangPoint(this.hand, held, m.height / 2 + 0.3);
          m.body.position.set(p.x, p.y, p.z);
          this.lastHeld.set(m.key, p);
        } else
          m.body.position.set(
            at.x + held * 0.25,
            1.5 + 0.1 * Math.sin(timeSeconds * 6 + held),
            at.y,
          );
        this.setLifted(m.key, m.body, !!this.hand && slot !== undefined);
      } else {
        m.body.setEnabled(true);
        // Mira hacia donde camina y se balancea un poco al andar.
        m.heading = turnToward(m.heading, c.x - prev.x, c.y - prev.y);
        if (c.id === hiddenId && this.possessedFacing !== null) m.heading = this.possessedFacing;
        else if (creatureActivity(c, false) === 'fight') {
          // Peleando: de cara al enemigo más cercano a su alcance (la simulación no guarda hacia dónde golpea).
          const e = nearestFoe(state, c, attackReach(rules, c) + 0.8);
          if (e) m.heading = turnToward(m.heading, e.x - c.x, e.y - c.y);
        }
        m.body.rotation.y = m.heading;
        const px = prev.x + (c.x - prev.x) * a;
        const pz = prev.y + (c.y - prev.y) * a;
        // El paso avanza con lo que anda (no patina) y al girar en el sitio da pasitos (poseída, no: gira la cámara).
        step = this.walks.advance(
          m.key,
          px,
          pz,
          c.id === hiddenId ? 0 : m.heading,
          radiansPerTile(CREATURE_STRIDE, speedOf(c.type)),
          this.frameDt,
          timeSeconds,
          c.id + Math.PI / 2,
        );
        // El cuerpo sube cuando las piernas pasan juntas y baja al apoyar.
        const bob = step.stepping ? 0.03 * S * Math.abs(Math.cos(step.phase)) : 0;
        m.body.position.set(px, 0.1 * S + m.height / 2 + bob, pz);
        this.setLifted(m.key, m.body, false);
        creatureFall = this.fallFrom(m.key, m.body, timeSeconds);
      }
      if (!c.held && hiddenByFog(c.owner, c.x, c.y)) m.body.setEnabled(false);
      const possessed = c.id === hiddenId;
      // Bajo el cursor: más grande y brillante, para que se vea que se puede recoger.
      const hovered = hoverUnit?.kind === 'creature' && hoverUnit.id === c.id && !c.held;
      const anim = this.anims.sample(c.id, timeSeconds);
      const base = hovered ? 1.3 : 1;
      // Derrotada y aturdida: aplastada en el suelo, con estrellitas encima y sin barras.
      const downed = c.downedUntil > 0 && !c.held;
      // Comiendo en el Criadero: la escena de comer manda en todo el cuerpo (ni guardia ni golpes).
      const meal: Meal | null =
        c.goal === 'piglet' ? 'piglet' : c.goal === 'hatchery' ? 'food' : null;
      const eatAge = this.eats.track(
        c.id,
        meal !== null && c.mode === 'acting' && !c.held && !downed,
        timeSeconds,
      );
      const eatSeconds = data.economy.eatSeconds;
      const eating = eatAge !== null ? eatFrame(m.eatStyle, eatAge, eatSeconds) : null;
      // Golpes: el tajo sale cuando de verdad ataca; entre golpe y golpe, en guardia (y poseída y quieta, también).
      const moving = !c.held && Math.hypot(c.x - prev.x, c.y - prev.y) > 1e-4;
      const activity = creatureActivity(c, moving);
      this.attacks.note(c.id, c.attackReadyTick, timeSeconds);
      const swing = this.attacks.age(c.id, timeSeconds);
      const striking =
        !!swing && swing.age < attackSeconds(m.style) && !c.held && !downed && !eating;
      const guarding =
        !c.held && !downed && !moving && !eating && (activity === 'fight' || possessed);
      // Entrenando: contra el muñeco más cercano (lo golpea) o, en el Foso, contra su pareja, por turnos.
      const spar = this.trainingPose(
        c,
        m,
        trainingIn(c),
        sparring,
        creatureById,
        moving,
        timeSeconds,
      );
      const fightPose =
        eating?.pose ??
        spar ??
        (striking && swing
          ? attackPose(m.style, swing.age, m.style === 'claw' && swing.left)
          : guarding
            ? readyPose(m.style, timeSeconds, c.id * 1.3)
            : null);
      // Brazos, pies y cabeza según lo que hace (en el mismo paso que el bote al andar).
      const limbs: LimbActivity = c.held ? 'held' : downed ? 'downed' : activity;
      const relaxed = () =>
        limbPose(
          timeSeconds,
          c.id + Math.PI / 2,
          limbs,
          moving || !!step?.stepping,
          CREATURE_STRIDE,
          step?.phase,
        );
      // Durmiendo en su cama de la Guarida: tumbada boca arriba encima, con la cabeza en la cabecera.
      const bed = activity === 'sleep' && !c.held && !downed ? this.bedUnder(c, state.width) : null;
      if (bed)
        m.heading = turnToward(
          m.heading,
          Math.sin(lyingHeading(bed.head)),
          Math.cos(lyingHeading(bed.head)),
        );
      // Quieta sin nada que hacer: cada pocos segundos, uno de sus gestos propios (feel/idleGestures.ts).
      const idleHere = activity === 'idle' && !moving && !c.held && !downed && !possessed;
      const target =
        fightPose ??
        (downed
          ? { ...DOWNED_POSE, limbs: relaxed() }
          : bed
            ? lyingPose(
                timeSeconds,
                c.id * 1.3,
                lyingLift(bed.top, lookOf(c.type).radius, 0.1 * S + m.height / 2, m.height),
              )
            : idleHere
              ? withGesture(
                  fullPose(activityPose(timeSeconds, c.id * 1.3, activity), relaxed()),
                  c.type,
                  c.id,
                  timeSeconds,
                )
              : fullPose(activityPose(timeSeconds, c.id * 1.3, activity), relaxed()));
      // Al cambiar de actividad, la postura pasa de una a otra en un momento en vez de saltar (feel/poseBlend.ts).
      const poseKey = downed
        ? 'downed'
        : spar
          ? 'spar'
          : eating
            ? 'eat'
            : striking
              ? 'strike'
              : guarding
                ? 'guard'
                : bed
                  ? 'lie'
                  : limbs;
      const blended = this.poses.blend(c.id, poseKey, target, timeSeconds);
      // Pisadas: solo cuando de verdad se ven los pies andar (ni peleando, ni comiendo, ni tumbada, ni derrotada).
      if (step && !fightPose && !downed && !bed && m.body.isEnabled())
        this.noteSteps(
          step,
          m.body.position.x,
          m.body.position.z,
          m.heading,
          lookOf(c.type).radius,
          floorAt,
          c.owner === localPlayer || possessed,
          possessed,
        );
      // Golpe recibido: se encoge, se aparta de quien le pega y se cubre; se suma a lo que esté haciendo.
      const hit = !downed && !c.held && !possessed ? this.hits.get(c.id, timeSeconds) : null;
      const toFoe = hit?.from ? { x: hit.from.x - c.x, z: hit.from.y - c.y } : null;
      const react = hit
        ? hitReactPose(hit.age, toFoe ? relativeHitAngle(m.heading, toFoe.x, toFoe.z) : 0)
        : null;
      const pose = react ? addHitReact(blended, react) : blended;
      m.body.scaling.set(
        base * anim.sx * pose.sx * creatureFall.sx,
        base * anim.sy * pose.sy * creatureFall.sy,
        base * anim.sx * pose.sx * creatureFall.sx,
      );
      m.body.rotation.z = pose.roll;
      m.body.rotation.x = pose.lean;
      // Colgando de la mano: se ladea con el balanceo (la cabeza en el agarre, los pies hacia fuera).
      if (c.held && this.hand) {
        m.body.rotation.z += this.hand.angleX;
        m.body.rotation.x -= this.hand.angleZ;
      }
      // Mirar alrededor lo hace la cabeza (limbPose), no todo el cuerpo; al golpear, el cuerpo se tuerce.
      m.body.rotation.y = m.heading + pose.yaw;
      // Más baja si se encoge (dormida o derrotada) para no flotar, y más alta si salta.
      m.body.position.y += m.height * ((pose.sy - 1) / 2 + pose.lift);
      // Al golpear se lanza un poco hacia delante (no en primera persona: ahí lo hace la cámara).
      const lunge = possessed ? 0 : pose.lunge * m.height;
      m.body.position.x += Math.sin(m.heading) * lunge;
      m.body.position.z += Math.cos(m.heading) * lunge;
      if (m.standOff) {
        m.body.position.x += m.standOff.x;
        m.body.position.z += m.standOff.z;
      }
      if (react) {
        // Retrocede alejándose del atacante (sin saber de dónde vino, hacia atrás).
        const len = toFoe ? Math.hypot(toFoe.x, toFoe.z) : 0;
        const ux = len > 1e-6 && toFoe ? toFoe.x / len : Math.sin(m.heading);
        const uz = len > 1e-6 && toFoe ? toFoe.z / len : Math.cos(m.heading);
        m.body.position.x -= ux * react.push * m.height;
        m.body.position.z -= uz * react.push * m.height;
      }
      applyLimbPose(m.rig, pose.limbs, possessed);
      // Alas, aureola o arma con movimiento propio; el Ángel caído, además, flota un poco.
      if (m.rig.extra) {
        const extra = extraPose(c.type, timeSeconds, c.id * 1.3, limbs, moving);
        if (extra) {
          applyExtraPose(m.rig, extra, m.height);
          if (!c.held && !possessed) m.body.position.y += extra.hover * m.height;
        }
      }
      this.sleepEffects(c, m, bed, localPlayer, timeSeconds);
      this.placeFood(c.id, m, eating, meal, eatAge ?? 0, eatSeconds, timeSeconds);
      // Tumbada en la cama, el disco de los pies quedaría de canto: se quita.
      m.ring.setEnabled(!possessed && !bed && !c.held);
      // El disco sigue plano en el suelo aunque el cuerpo se incline o se ladee al golpear.
      m.ring.rotation.x = Math.PI / 2 - m.body.rotation.x;
      m.ring.rotation.y = -m.body.rotation.z;
      m.stars.setEnabled(downed && m.body.isEnabled());
      if (downed) {
        m.stars.position.set(
          m.body.position.x,
          0.1 * S + m.height * 0.35 + 0.18 * S,
          m.body.position.z,
        );
        m.stars.rotation.y = timeSeconds * 3;
      }
      const bodyMat = m.body.material as StandardMaterial | null;
      if (bodyMat) {
        // Seleccionada: brillo blanco que late suave; bajo el cursor, el amarillento de siempre.
        const glow =
          selectedId === c.id || this.group.has(c.id)
            ? selectedGlow(timeSeconds)
            : hovered
              ? HOVER_GLOW
              : NO_GLOW;
        // Envenenada: late en verde.
        const [pr, pg, pb] = poisonGlow(c.poisonedSince >= 0 && !downed, timeSeconds);
        bodyMat.emissiveColor.set(
          glow.r + anim.glow * 0.8 + pr,
          glow.g + anim.glow * 0.7 + pg,
          glow.b + anim.glow * 0.2 + pb,
        );
      }
      const frac = hpFraction(c, creatureMaxHp(rules, c));
      const bar = creatureBarOf(c.owner, localPlayer, frac);
      // La criatura con la ficha abierta: barra siempre visible, con marco blanco y un halo suave.
      const selected = selectedId === c.id || this.group.has(c.id);
      const showBar = (bar.show || selected) && !downed && !possessed;
      m.bar.setVisible(showBar);
      if (showBar) {
        m.bar.set(frac, bar.fill);
        m.bar.setFrame(selected ? SELECTED_FRAME : bar.frame, selected);
      }
      const moodOn = showsMoodOverHead(c.band, c.owner, localPlayer) && !downed && !possessed;
      m.mood.setEnabled(moodOn);
      if (moodOn) {
        // Al cambiar de ánimo (o al volver a verse), el globo aparece con un rebote.
        if (m.moodBand !== c.band) {
          m.moodBand = c.band;
          m.moodSince = timeSeconds;
        }
        const b = moodBubble(c.band, timeSeconds, c.id * 0.73, timeSeconds - m.moodSince);
        m.moodMat.emissiveColor.set(b.color[0], b.color[1], b.color[2]);
        m.mood.scaling.set(b.sx, b.sy, b.sz);
        m.mood.position.set(b.x * S, m.moodY + b.y * S, 0);
        m.mood.rotation.y = b.spin;
      } else m.moodBand = '';
    }
    this.swayDummies(timeSeconds);
    for (const [id, m] of this.creatures) {
      if (!alive.has(id)) {
        this.creatures.delete(id);
        this.anims.forget(id);
        this.falls.delete(`c:${id}`);
        this.walks.forget(`c:${id}`);
        this.lastHeld.delete(`c:${id}`);
        this.lifted.delete(`c:${id}`);
        this.attacks.forget(id);
        this.eats.forget(id);
        this.poses.forget(id);
        this.hits.forget(id);
        this.dropFood(id);
        if (this.anims.takeKilled(id) && m.body.isEnabled()) {
          // Murió a la vista: cae y se desvanece (los modelos que solo salen de la vista desaparecen sin más).
          m.mood.setEnabled(false);
          m.bar.setVisible(false);
          m.mark?.setEnabled(false);
          m.stars.setEnabled(false);
          this.dying.push({ mesh: m, born: timeSeconds });
        } else this.disposeCreature(m);
      }
    }
  }

  readonly eats = new EatClock();
  /** Golpes recibidos, para la reacción (feel/hitReact.ts). */
  readonly hits = new HitBoard();
  /** Mezcla de posturas al cambiar de actividad: criaturas e Imps por separado (sus ids pueden coincidir). */
  private readonly poses = new PoseBlend();
  private readonly impPoses = new PoseBlend();
  /** Lo que se está comiendo cada criatura (un cerdito, con alas o sin ellas). */
  private readonly foods = new Map<number, { mesh: PigletMesh; meal: Meal }>();
  /** Hasta dónde se ha mirado ya la comida de cada criatura (para no repetir mordiscos). */
  private readonly eatSeen = new Map<number, number>();
  private eatCues: EatCue[] = [];

  /** Momentos de comida a la vista desde la última llamada (plumas, migas, trago, eructo). */
  takeEatCues(): EatCue[] {
    const out = this.eatCues;
    this.eatCues = [];
    return out;
  }

  private dropFood(id: number): void {
    const f = this.foods.get(id);
    if (f) disposePiglet(f.mesh);
    this.foods.delete(id);
    this.eatSeen.delete(id);
  }

  /** Un punto del modelo (`off` desde el hueso `bone`) llevado al mundo con la postura `turn` de ese hueso. */
  private bonePoint(
    m: CreatureMesh,
    bone: 'root' | 'head',
    turn: readonly number[],
    off: readonly number[],
  ): Vector3 {
    const p = m.rig.rig.pivots[bone];
    Quaternion.RotationYawPitchRollToRef(turn[1] ?? 0, turn[0] ?? 0, turn[2] ?? 0, eatQ);
    eatV.set(off[0] ?? 0, off[1] ?? 0, off[2] ?? 0);
    eatV.rotateByQuaternionToRef(eatQ, eatV);
    eatV.addInPlaceFromFloats(p[0], p[1], p[2]);
    return Vector3.TransformCoordinates(eatV, m.body.computeWorldMatrix(true));
  }

  /**
   * El bocado: antes de atraparlo vuela (o sube del suelo) hacia la mano; luego va pegado a la mano derecha (o a la
   * boca de la fiera), encoge con cada mordisco y desaparece al tragar. Apunta los momentos con efecto.
   */
  private placeFood(
    id: number,
    m: CreatureMesh,
    frame: EatFrame | null,
    meal: Meal | null,
    age: number,
    seconds: number,
    timeSeconds: number,
  ): void {
    const shown = m.body.isEnabled();
    if (!frame || !meal) {
      this.dropFood(id);
      return;
    }
    const limbs = frame.pose.limbs;
    const mouth = this.bonePoint(m, 'head', limbs.head, m.eat.mouth);
    const seen = this.eatSeen.get(id) ?? 0;
    if (shown)
      for (const beat of eatBeats(m.eatStyle, seen, age, seconds))
        this.eatCues.push({ beat, meal, x: mouth.x, y: mouth.y, z: mouth.z });
    this.eatSeen.set(id, age);
    const grabAt = eatGrabAt(seconds);
    const flying = age < grabAt;
    let f = this.foods.get(id);
    if (!f || f.meal !== meal) {
      if (f) disposePiglet(f.mesh);
      const t = (this.pigTemplates ??= buildPigletTemplates(this.scene));
      const body = t.body.createInstance(`food${id}`);
      body.isPickable = false;
      const wings = [t.wingL, t.wingR].map((w, k) => {
        const inst = w.createInstance(`foodWing${id}_${k}`);
        inst.parent = body;
        inst.position.set(WING_SHOULDER.x, WING_SHOULDER.y, (k === 0 ? 1 : -1) * WING_SHOULDER.z);
        inst.isPickable = false;
        inst.setEnabled(meal === 'piglet');
        return inst;
      });
      f = { mesh: { body, wingL: wings[0]!, wingR: wings[1]! }, meal };
      this.foods.set(id, f);
    }
    const scale = flying ? 1 : frame.food.scale;
    const visible = shown && (flying || frame.food.at !== 'none') && scale > 0.02;
    f.mesh.body.setEnabled(visible);
    if (!visible) return;
    const fromBeast = m.eatStyle === 'beast';
    // Se atrapa delante del pecho y se sube a la boca; la fiera lo muerde ya desde el suelo.
    const raise = fromBeast
      ? 1
      : Math.max(0, Math.min(1, (age - grabAt) / Math.max(0.001, eatRaiseAt(seconds) - grabAt)));
    const chest = this.bonePoint(m, 'root', [0, 0, 0], m.eat.chest);
    const lift = raise * raise * (3 - 2 * raise);
    const held = Vector3.Lerp(chest, mouth, lift);
    const size = m.height * 0.6 * scale;
    // El bocado cuelga bajo la mano (su origen está en las pezuñas): se baja medio cuerpo.
    const hang = size * 0.17;
    const heading = m.body.rotation.y;
    let x = held.x;
    let y = held.y - hang;
    let z = held.z;
    if (flying) {
      // Sale del corral delante de ella: el cerdito, volando en arco; la comida, del suelo.
      const u = age / grabAt;
      const k = u * u * (3 - 2 * u);
      const fx = m.body.position.x + Math.sin(heading) * 0.9;
      const fz = m.body.position.z + Math.cos(heading) * 0.9;
      const fy = 0.1 * S + (meal === 'piglet' ? 0.35 : 0);
      x = fx + (x - fx) * k;
      y = fy + (y - fy) * k + (meal === 'piglet' ? Math.sin(Math.PI * u) * 0.3 : 0);
      z = fz + (z - fz) * k;
    }
    f.mesh.body.position.set(x, y, z);
    f.mesh.body.scaling.setAll(size);
    // De cabeza hacia la boca en la mano; atravesado entre los dientes en la fiera.
    f.mesh.body.rotation.set(0, heading + (fromBeast && !flying ? 0 : Math.PI / 2), 0);
    if (meal === 'piglet') {
      const flap = flying ? 1 : frame.food.flap;
      const a = 0.15 + flap * wingFlap(timeSeconds * 1.4 + id);
      f.mesh.wingL.rotation.x = -a;
      f.mesh.wingR.rotation.x = a;
    }
  }

  private readonly corpseMeshes = new Map<number, { mesh: Mesh; buried: boolean }>();

  /**
   * Cadáveres: la criatura tumbada y gris donde cayó, o un montículo con una cruz si está enterrada en un Cementerio. Solo
   * se dibujan los que se ven.
   */
  private updateCorpses(state: MatchState, localPlayer: number, visible: Uint8Array | null): void {
    const alive = this.aliveScratch[0]!;
    alive.clear();
    for (const b of state.corpses) {
      const tile = Math.floor(b.y) * state.width + Math.floor(b.x);
      if (visible !== null && visible[tile] !== 1 && b.origin !== localPlayer) continue;
      alive.add(b.id);
      const buried = b.buriedIn !== 0;
      let entry = this.corpseMeshes.get(b.id);
      if (entry && entry.buried !== buried) {
        entry.mesh.dispose(false, true);
        entry = undefined;
      }
      if (!entry) {
        let mesh: Mesh;
        if (buried) {
          mesh = CreateCylinder(
            `grave${b.id}`,
            { diameterTop: 0.15, diameterBottom: 0.6, height: 0.22, tessellation: 10 },
            this.scene,
          );
          mesh.material = material(this.scene, [0.3, 0.24, 0.2]);
          const cross = CreateBox(
            `graveCross${b.id}`,
            { width: 0.07, height: 0.42, depth: 0.07 },
            this.scene,
          );
          cross.material = material(this.scene, [0.75, 0.72, 0.66]);
          cross.parent = mesh;
          cross.position.y = 0.3;
          cross.isPickable = false;
          const arm = CreateBox(
            `graveArm${b.id}`,
            { width: 0.26, height: 0.07, depth: 0.07 },
            this.scene,
          );
          arm.material = material(this.scene, [0.75, 0.72, 0.66]);
          arm.parent = mesh;
          arm.position.y = 0.38;
          arm.isPickable = false;
        } else {
          const look = lookOf(b.type);
          mesh = CreateCapsule(
            `corpse${b.id}`,
            {
              height: look.height,
              radius: look.radius,
              tessellation: 14,
              capSubdivisions: 4,
              subdivisions: 1,
            },
            this.scene,
          );
          mesh.material = material(this.scene, mix(look.color, [0.55, 0.55, 0.58], 0.65));
          mesh.rotation.z = Math.PI / 2;
          // Una marca del color de quien era, para saber de quién fue.
          const tag = CreateDisc(
            `corpseTag${b.id}`,
            { radius: look.radius + 0.1 * S, tessellation: 10 },
            this.scene,
          );
          tag.material = material(this.scene, playerColor(b.origin), 0.5);
          tag.parent = mesh;
          tag.rotation.y = Math.PI / 2;
          tag.position.x = -look.radius - 0.02;
          tag.isPickable = false;
        }
        mesh.isPickable = false;
        entry = { mesh, buried };
        this.corpseMeshes.set(b.id, entry);
      }
      entry.mesh.position.set(b.x, buried ? 0.26 : 0.1 + lookOf(b.type).radius, b.y);
    }
    for (const [id, e] of this.corpseMeshes) {
      if (alive.has(id)) continue;
      e.mesh.dispose(false, true);
      this.corpseMeshes.delete(id);
    }
  }

  private readonly pigMeshes = new Map<number, PigletMesh[]>();
  private pigTemplates: PigletTemplates | null = null;

  /**
   * Cerditos alados de los Criaderos del jugador: se pasean y revolotean por los tiles del Criadero (hasta 3 por tile a
   * la vista; el HUD da la cuenta exacta). Solo se dibujan los propios: del rival no se sabe cuántos hay. Cada uno es
   * una instancia del mismo modelo (`pigletModel.ts`), con las alas aparte para aletear.
   */
  private updatePiglets(state: MatchState, localPlayer: number, timeSeconds: number): void {
    const alive = this.aliveScratch[1]!;
    alive.clear();
    for (const room of state.rooms) {
      if (room.type !== 'hatchery' || room.owner !== localPlayer || room.piglets <= 0) continue;
      alive.add(room.id);
      const shown = Math.min(room.piglets, room.tiles.length * 3);
      let pigs = this.pigMeshes.get(room.id);
      if (!pigs) this.pigMeshes.set(room.id, (pigs = []));
      while (pigs.length < shown) {
        const n = pigs.length;
        const t = (this.pigTemplates ??= buildPigletTemplates(this.scene));
        const body = t.body.createInstance(`piglet${room.id}_${n}`);
        body.scaling.setAll(S * 0.6);
        body.isPickable = false;
        const wings = [t.wingL, t.wingR].map((w, k) => {
          const inst = w.createInstance(`pigletWing${room.id}_${n}_${k}`);
          inst.parent = body;
          inst.position.set(WING_SHOULDER.x, WING_SHOULDER.y, (k === 0 ? 1 : -1) * WING_SHOULDER.z);
          inst.isPickable = false;
          return inst;
        });
        pigs.push({ body, wingL: wings[0]!, wingR: wings[1]! });
      }
      while (pigs.length > shown) disposePiglet(pigs.pop());
      pigs.forEach((pig, n) => {
        const tile = room.tiles[n % room.tiles.length] as number;
        const slot = Math.floor(n / room.tiles.length); // 0, 1 o 2 cerditos en el mismo tile
        // Rincones del tile, fuera del nido que ocupa el centro.
        const corner = [
          [-0.3, -0.3],
          [0.3, -0.3],
          [-0.3, 0.3],
        ][slot] as [number, number];
        const baseX = (tile % state.width) + 0.5 + corner[0];
        const baseZ = Math.floor(tile / state.width) + 0.5 + corner[1];
        const t = timeSeconds * 0.9 + n * 1.7;
        // Da saltitos aleteando, como si casi echara a volar.
        const hover = 0.06 * Math.max(0, Math.sin(timeSeconds * 1.3 + n * 2.1)) ** 2;
        pig.body.position.set(
          baseX + 0.07 * Math.sin(t),
          0.1 * S + hover,
          baseZ + 0.07 * Math.cos(t * 1.3),
        );
        pig.body.rotation.y = -t;
        const flap = wingFlap(timeSeconds + n * 0.61);
        pig.wingL.rotation.x = -flap;
        pig.wingR.rotation.x = flap;
      });
    }
    for (const [id, pigs] of this.pigMeshes) {
      if (alive.has(id)) continue;
      for (const pig of pigs) disposePiglet(pig);
      this.pigMeshes.delete(id);
    }
  }

  private readonly heartBars = new Map<
    number,
    { back: Mesh; fill: Mesh; fillMat: StandardMaterial }
  >();

  /**
   * Barra de vida de cada Corazón: aparece cuando ha recibido daño (propio siempre; el rival, solo si su Corazón está
   * a la vista) y se queda mientras no se cure. Cuelga sobre la esfera, mira siempre a la cámara.
   */
  private updateHeartBars(
    state: MatchState,
    data: DataSet,
    localPlayer: number,
    visible: Uint8Array | null,
  ): void {
    const alive = this.aliveScratch[2]!;
    alive.clear();
    const maxHp = data.global.heart.hp;
    for (const room of state.rooms) {
      if (room.type !== 'heart') continue;
      const player = state.players.find((p) => p.id === room.owner);
      if (!player) continue;
      const frac = hpFraction({ hp: player.heartHp }, maxHp);
      const seen =
        room.owner === localPlayer || visible === null || room.tiles.some((t) => visible[t] === 1);
      if (frac >= 1 || !seen) continue;
      alive.add(room.id);
      let bar = this.heartBars.get(room.id);
      if (!bar) {
        const width = 1.8;
        const back = CreatePlane(`heartBarBack${room.id}`, { width, height: 0.16 }, this.scene);
        const backMat = new StandardMaterial(`heartBarBackMat${room.id}`, this.scene);
        backMat.disableLighting = true;
        backMat.emissiveColor = new Color3(0.08, 0.06, 0.1);
        back.material = backMat;
        back.billboardMode = BabylonMesh.BILLBOARDMODE_ALL;
        back.isPickable = false;
        const fillMat = new StandardMaterial(`heartBarFillMat${room.id}`, this.scene);
        fillMat.disableLighting = true;
        const fill = CreatePlane(`heartBarFill${room.id}`, { width, height: 0.16 }, this.scene);
        fill.material = fillMat;
        fill.billboardMode = BabylonMesh.BILLBOARDMODE_ALL;
        fill.renderingGroupId = 1;
        fill.isPickable = false;
        bar = { back, fill, fillMat };
        this.heartBars.set(room.id, bar);
      }
      const cx = room.tiles.reduce((n, t) => n + (t % state.width) + 0.5, 0) / room.tiles.length;
      const cz =
        room.tiles.reduce((n, t) => n + Math.floor(t / state.width) + 0.5, 0) / room.tiles.length;
      bar.back.position.set(cx, 2.3, cz);
      // El relleno se encoge hacia la izquierda (en pantalla, por ser billboard) manteniendo su borde izquierdo.
      bar.fill.scaling.x = Math.max(0.001, frac);
      bar.fill.position.set(cx, 2.3, cz);
      bar.fillMat.emissiveColor = new Color3(...hpColor(frac));
    }
    for (const [id, bar] of this.heartBars) {
      if (!alive.has(id)) {
        bar.back.dispose(false, true);
        bar.fill.dispose(false, true);
        this.heartBars.delete(id);
      }
    }
  }

  /** Barra de vida de cada tile de sala dañado (por tile). */
  private readonly roomTileBars = new Map<number, { node: BabylonMesh; bar: HpBar }>();

  /** Tiles de sala atacados (salvo el Corazón, que tiene su barra): una barra de vida sobre cada uno mientras se vea. */
  private updateRoomTileBars(
    state: MatchState,
    data: DataSet,
    localPlayer: number,
    visible: Uint8Array | null,
  ): void {
    const maxHp = data.global.roomTileHp;
    const alive = this.aliveScratch[3]!;
    alive.clear();
    for (const room of state.rooms) {
      if (room.type === 'heart') continue;
      for (const t of room.tiles) {
        const dmg = state.tileDamage[t] ?? 0;
        if (dmg <= 0) continue;
        if (room.owner !== localPlayer && visible !== null && visible[t] !== 1) continue;
        alive.add(t);
        let entry = this.roomTileBars.get(t);
        if (!entry) {
          const node = new BabylonMesh(`roomTileBarNode${t}`, this.scene);
          node.position.set((t % state.width) + 0.5, 0, Math.floor(t / state.width) + 0.5);
          entry = { node, bar: makeHpBar(this.scene, `roomTileBar${t}`, 0.7, 0.08, node, 0.9) };
          this.roomTileBars.set(t, entry);
        }
        const frac = Math.max(0, 1 - dmg / maxHp);
        entry.bar.set(frac, hpColor(frac));
      }
    }
    for (const [t, e] of this.roomTileBars)
      if (!alive.has(t)) {
        e.bar.dispose();
        e.node.dispose();
        this.roomTileBars.delete(t);
      }
  }

  private readonly trapMeshes = new Map<
    number,
    {
      mesh: Mesh;
      built: boolean;
      bar: HpBar;
      /** Materiales del modelo (propios de esta trampa): translúcidos mientras se construye. */
      mat: StandardMaterial;
      /** Aro dorado de una trampa mejorada a nivel 2 (null hasta que se mejora). */
      ring: Mesh | null;
      height: number;
      glowMat: StandardMaterial | null;
    }
  >();

  /**
   * Trampas: las del jugador local siempre; las del rival solo cuando ya se revelaron (se dispararon) y su tile está
   * a la vista. Una trampa sin terminar se ve pequeña y translúcida; una armada, entera; una dañada lleva barra de vida.
   */
  private updateTraps(
    state: MatchState,
    data: DataSet,
    localPlayer: number,
    visible: Uint8Array | null,
  ): void {
    const alive = this.aliveScratch[4]!;
    alive.clear();
    const rules = rulesOf(data);
    for (const t of state.traps) {
      const mine = t.owner === localPlayer;
      if (!mine && !(t.revealed && t.built && (visible === null || visible[t.tile] === 1)))
        continue;
      alive.add(t.id);
      let entry = this.trapMeshes.get(t.id);
      if (!entry) {
        const look = trapLookOf(t.type);
        const model = trapModelOf(t.type);
        // Raíz vacía en el suelo del tile; las piezas cuelgan de ella.
        const mesh = new BabylonMesh(`trap${t.id}`, this.scene);
        if (model.crossesCorridor) {
          // La losa cruza el pasillo: si se camina en horizontal (a izquierda y derecha hay suelo), se gira.
          const w = rulesOf(data).walkable;
          const open = (dx: number, dy: number) => {
            const x = (t.tile % state.width) + dx;
            const y = Math.floor(t.tile / state.width) + dy;
            return x >= 0 && y >= 0 && x < state.width && y < state.height
              ? w[state.terrain[y * state.width + x] as number] === true
              : false;
          };
          if (open(-1, 0) && open(1, 0) && !(open(0, -1) && open(0, 1)))
            mesh.rotation.y = Math.PI / 2;
        }
        // Las del rival llevan un tinte de su color para distinguirlas de las propias.
        const color = mine ? look.color : mix(look.color, playerColor(t.owner), 0.5);
        const built = this.buildModel(`trapModel${t.id}`, null, color, model.parts, t.owner);
        built.body.parent = mesh;
        // Puertas y muros construidos crecen con los muros de tierra (un 40 % más altos), para no quedar bajos.
        const tall = WALL_LIKE_TRAPS.has(t.type) ? WALL_GROWTH : 1;
        built.body.scaling.y *= tall;
        const { mat, glowMat } = built;
        mesh.isPickable = false;
        const bar = makeHpBar(
          this.scene,
          `trapBar${t.id}`,
          0.7,
          0.08,
          mesh,
          model.height * tall + 0.12,
        );
        entry = {
          mesh,
          built: !t.built,
          bar,
          mat,
          glowMat,
          ring: null,
          height: model.height * tall,
        };
        this.trapMeshes.set(t.id, entry);
      }
      // Nivel 2: un aro dorado en la base y otro más fino arriba.
      if ((t.level ?? 1) >= 2 && !entry.ring) {
        const ring = CreateTorus(
          `trapRing${t.id}`,
          { diameter: 0.86, thickness: 0.05, tessellation: 14 },
          this.scene,
        );
        const ringMat = new StandardMaterial(`trapRingMat${t.id}`, this.scene);
        ringMat.diffuseColor = new Color3(0.95, 0.78, 0.25);
        ringMat.emissiveColor = new Color3(0.45, 0.35, 0.08);
        ring.material = ringMat;
        ring.position.y = 0.03;
        ring.parent = entry.mesh;
        ring.isPickable = false;
        const crown = ring.clone(`trapCrown${t.id}`, entry.mesh);
        crown.scaling.setAll(0.45);
        crown.position.y = entry.height + 0.02;
        entry.ring = ring;
      }
      // Barra de vida: solo si está dañada.
      const maxHp = trapMaxHp(rules, t) || t.hp;
      const frac = hpFraction({ hp: t.hp }, maxHp);
      entry.bar.setVisible(frac < 1 && t.built);
      if (frac < 1) entry.bar.set(frac, hpColor(frac));
      if (entry.built !== t.built) {
        entry.built = t.built;
        // Sin terminar: pequeña y translúcida.
        entry.mat.alpha = t.built ? 1 : 0.4;
        if (entry.glowMat) entry.glowMat.alpha = t.built ? 1 : 0.4;
        entry.mesh.scaling.setAll(t.built ? 1 : 0.6);
      }
      entry.mesh.position.set(
        (t.tile % state.width) + 0.5,
        0,
        Math.floor(t.tile / state.width) + 0.5,
      );
    }
    for (const [id, e] of this.trapMeshes) {
      if (!alive.has(id)) {
        // Con sus materiales: el modelo, los aros y la barra son propios de esta trampa.
        e.mesh.dispose(false, true);
        this.trapMeshes.delete(id);
      }
    }
  }

  private rally: Mesh | null = null;

  /** Marca en el mapa de la Llamada a las armas: un anillo azul que gira mientras dura. */
  private updateRally(state: MatchState, localPlayer: number, timeSeconds: number): void {
    const p = state.players.find((k) => k.id === localPlayer);
    const tile = p && p.rallyTile >= 0 ? p.rallyTile : -1;
    if (tile < 0) {
      this.rally?.setEnabled(false);
      return;
    }
    if (!this.rally) {
      const ring = CreateTorus(
        'rally',
        { diameter: 1.1, thickness: 0.12, tessellation: 14 },
        this.scene,
      );
      ring.material = material(this.scene, [0.4, 0.65, 1], 0.9);
      ring.isPickable = false;
      this.rally = ring;
    }
    this.rally.setEnabled(true);
    this.rally.position.set((tile % state.width) + 0.5, 0.25, Math.floor(tile / state.width) + 0.5);
    this.rally.rotation.y = timeSeconds * 2;
    this.rally.scaling.setAll(1 + 0.1 * Math.sin(timeSeconds * 5));
  }

  /**
   * Muebles de las salas. Solo se rehacen las salas que cambiaron (otra forma o tamaño, nueva o vendida): antes, cada
   * tile que construía cualquier jugador (también los bots, bajo la niebla) rehacía todas las salas del mapa, unos
   * 35 ms en un ordenador con 23 salas (en un teléfono, tirones de más de 150 ms que crecían con la partida). Al girar
   * la cámara o al llegar un modelo .glb, se rehacen todas.
   */
  private syncProps(state: MatchState, data: DataSet): void {
    const signature =
      `${this.viewRotation}#` + state.rooms.map((r) => `${r.id}:${roomPropKey(r)}`).join('|');
    if (signature === this.propSignature) return;
    this.propSignature = signature;
    const all = this.propsDirty || this.viewRotation !== this.propRotation;
    this.propsDirty = false;
    this.propRotation = this.viewRotation;
    const seen = new Set<number>();
    for (const room of state.rooms) {
      seen.add(room.id);
      const key = roomPropKey(room);
      const have = this.roomProps.get(room.id);
      if (have && have.key === key && !all) continue;
      if (have) disposeRoomProps(have);
      this.roomProps.set(room.id, this.captureRoomProps(state, data, room, key));
    }
    for (const [id, set] of this.roomProps)
      if (!seen.has(id)) {
        disposeRoomProps(set);
        this.roomProps.delete(id);
      }
    // Las listas de todo el mapa (para animar y buscar camas y muñecos), juntando las de cada sala.
    const sets = [...this.roomProps.values()];
    this.props = sets.flatMap((r) => r.props);
    this.dummies = sets.flatMap((r) => r.dummies);
    this.modelRoots = sets.flatMap((r) => r.modelRoots);
    this.spinningNodes = sets.flatMap((r) => r.spinningNodes);
    this.pulsing = sets.flatMap((r) => r.pulsing);
    this.spinning = sets.flatMap((r) => r.spinning);
    this.flickering = sets.flatMap((r) => r.flickering);
    this.treasuryBlocks = sets.flatMap((r) => r.treasuryBlocks);
    this.bedSpots = new Map(sets.flatMap((r) => [...r.bedSpots]));
  }

  /** Los muebles de una sala, hechos aparte (las listas de todo el mapa no se tocan). */
  private captureRoomProps(state: MatchState, data: DataSet, room: Room, key: string): RoomProps {
    const saved = {
      props: this.props,
      dummies: this.dummies,
      bedSpots: this.bedSpots,
      modelRoots: this.modelRoots,
      spinningNodes: this.spinningNodes,
      pulsing: this.pulsing,
      spinning: this.spinning,
      flickering: this.flickering,
      treasuryBlocks: this.treasuryBlocks,
    };
    this.props = [];
    this.dummies = [];
    this.bedSpots = new Map();
    this.modelRoots = [];
    this.spinningNodes = [];
    this.pulsing = [];
    this.spinning = [];
    this.flickering = [];
    this.treasuryBlocks = [];
    try {
      this.buildProps(state, data, room);
      return {
        key,
        props: this.props,
        dummies: this.dummies,
        bedSpots: this.bedSpots,
        modelRoots: this.modelRoots,
        spinningNodes: this.spinningNodes,
        pulsing: this.pulsing,
        spinning: this.spinning,
        flickering: this.flickering,
        treasuryBlocks: this.treasuryBlocks,
      };
    } finally {
      this.props = saved.props;
      this.dummies = saved.dummies;
      this.bedSpots = saved.bedSpots;
      this.modelRoots = saved.modelRoots;
      this.spinningNodes = saved.spinningNodes;
      this.pulsing = saved.pulsing;
      this.spinning = saved.spinning;
      this.flickering = saved.flickering;
      this.treasuryBlocks = saved.treasuryBlocks;
    }
  }

  private buildProps(state: MatchState, data: DataSet, room: Room): void {
    const color = ROOM_COLORS[room.type] ?? [1, 1, 1];
    const tileXY = (t: number): [number, number] => [
      (t % state.width) + 0.5,
      Math.floor(t / state.width) + 0.5,
    ];
    const cx = room.tiles.reduce((n, t) => n + tileXY(t)[0], 0) / room.tiles.length;
    const cz = room.tiles.reduce((n, t) => n + tileXY(t)[1], 0) / room.tiles.length;
    const add = (m: Mesh) => {
      m.isPickable = false;
      this.props.push(m);
      return m;
    };

    const first = this.props.length;
    // Kit de muebles de Blender (si ya cargó): suelo, bordes, esquinas y muebles por tile (`kitLayout`).
    const def = data.rooms.find((r) => r.id === room.type);
    const kit = room.type === 'portal' ? null : this.roomModels.kit(def?.modelId ?? '');
    if (kit && def) {
      const look = def.buildable ? roomLook(room.tiles.length, def.maxTiles ?? 10) : null;
      this.buildKitProps(state, room, def.modelId, kit, look, cx, cz);
      // Con esquinas propias (postes, antorchas, columnas), los braseros sobran.
      if (kit.corners.length === 0) {
        const braziers = this.props.length;
        this.addBraziers(state, room);
        if (look) this.applyLevelLook(braziers, look);
      }
      this.mergeStaticProps(first);
      return;
    }
    switch (room.type) {
      case 'heart': {
        // Gema facetada que late, sobre un pedestal de piedra de seis lados con cuatro garras de hueso que la sujetan.
        const m = add(
          CreateIcoSphere(
            `heart${room.id}`,
            { radius: 0.8, subdivisions: 2, flat: true },
            this.scene,
          ),
        );
        m.material = propMaterial(this.scene, [0.7, 0.06, 0.1], 0.55);
        m.position.set(cx, 1.15, cz);
        this.pulsing.push(m);
        const stone = propMaterial(this.scene, [0.28, 0.25, 0.3]);
        const base = add(
          CreateCylinder(
            `heartBase${room.id}`,
            { diameterTop: 1.3, diameterBottom: 1.8, height: 0.35, tessellation: 6 },
            this.scene,
          ),
        );
        base.material = stone;
        base.position.set(cx, 0.28, cz);
        const rim = add(
          CreateCylinder(
            `heartRim${room.id}`,
            { diameterTop: 1.0, diameterBottom: 1.35, height: 0.14, tessellation: 6 },
            this.scene,
          ),
        );
        rim.material = propMaterial(this.scene, [0.5, 0.12, 0.16], 0.25);
        rim.position.set(cx, 0.52, cz);
        const bone = propMaterial(this.scene, [0.88, 0.84, 0.74]);
        for (let k = 0; k < 4; k++) {
          const a = (k * Math.PI) / 2 + Math.PI / 4;
          const claw = add(
            CreateCylinder(
              `heartClaw${room.id}_${k}`,
              { diameterTop: 0, diameterBottom: 0.16, height: 1.1, tessellation: 5 },
              this.scene,
            ),
          );
          claw.material = bone;
          claw.position.set(cx + Math.cos(a) * 0.62, 1.0, cz + Math.sin(a) * 0.62);
          // Inclinadas hacia la gema.
          claw.rotation.set(Math.sin(a) * -0.45, 0, Math.cos(a) * 0.45);
        }
        break;
      }
      case 'portal': {
        // Modelo de Blender (pozo en espiral con cristales de obsidiana); sin él, las piezas de siempre.
        const model = this.roomModels.instantiate(
          data.rooms.find((r) => r.id === room.type)?.modelId ?? '',
          `portal${room.id}`,
        );
        if (model) {
          model.root.position.set(cx, ROOM_HEIGHT, cz);
          this.modelRoots.push(model.root);
          this.spinningNodes.push(...model.spin);
          break;
        }
        const m = add(
          CreateTorus(
            `portal${room.id}`,
            { diameter: 1.9, thickness: 0.3, tessellation: 14 },
            this.scene,
          ),
        );
        m.material = propMaterial(this.scene, [0.5, 0.26, 0.85], 0.55);
        m.position.set(cx, 1.1, cz);
        m.rotation.x = Math.PI / 2;
        this.spinning.push(m);
        // Un corro de piedras rúnicas alrededor del remolino, con una runa que brilla en cada una.
        const rock = propMaterial(this.scene, [0.3, 0.28, 0.34]);
        const rune = propMaterial(this.scene, [0.7, 0.45, 1], 0.9);
        for (let k = 0; k < 6; k++) {
          const a = (k * Math.PI) / 3;
          const x = cx + Math.cos(a) * 1.25;
          const z = cz + Math.sin(a) * 1.25;
          const st = add(
            CreateBox(
              `portalStone${room.id}_${k}`,
              { width: 0.28, height: 0.7 + (k % 2) * 0.2, depth: 0.2 },
              this.scene,
            ),
          );
          st.material = rock;
          st.position.set(x, 0.4 + (k % 2) * 0.1, z);
          st.rotation.y = -a;
          const r = add(
            CreateBox(
              `portalRune${room.id}_${k}`,
              { width: 0.1, height: 0.18, depth: 0.03 },
              this.scene,
            ),
          );
          r.material = rune;
          r.position.set(cx + Math.cos(a) * 1.13, 0.55 + (k % 2) * 0.1, cz + Math.sin(a) * 1.13);
          r.rotation.y = -a + Math.PI / 2;
        }
        break;
      }
      case 'treasury':
        for (const t of room.tiles) {
          const [x, z] = tileXY(t);
          // Un montón de monedas (pirámide truncada de 7 caras, girada al azar por tile) que sube con el oro.
          const m = add(
            CreateCylinder(
              `gold${room.id}_${t}`,
              { diameterTop: 0.28, diameterBottom: 0.82, height: 0.5, tessellation: 7 },
              this.scene,
            ),
          );
          m.material = this.goldMat;
          m.rotation.y = (t * 1.7) % (Math.PI * 2);
          m.position.set(x, 0.3, z);
          this.treasuryBlocks.push({ mesh: m, tile: t, roomId: room.id });
        }
        break;
      case 'lair': {
        const bedMat = propMaterial(this.scene, [0.7, 0.5, 0.35]);
        const strawMat = propMaterial(this.scene, [0.85, 0.75, 0.45]);
        const frameMat = propMaterial(this.scene, [0.36, 0.24, 0.13]);
        for (const t of room.tiles) {
          const [x, z] = tileXY(t);
          const m = add(
            CreateBox(`bed${room.id}_${t}`, { width: 0.6, height: 0.18, depth: 0.8 }, this.scene),
          );
          m.material = bedMat;
          m.position.set(x, 0.25, z);
          // Almohada de paja y un borde de madera a los pies.
          const pillow = add(
            CreateBox(
              `pillow${room.id}_${t}`,
              { width: 0.45, height: 0.1, depth: 0.2 },
              this.scene,
            ),
          );
          pillow.material = strawMat;
          pillow.position.set(x, 0.38, z - 0.27);
          const foot = add(
            CreateBox(
              `bedFoot${room.id}_${t}`,
              { width: 0.66, height: 0.22, depth: 0.08 },
              this.scene,
            ),
          );
          foot.material = frameMat;
          foot.position.set(x, 0.3, z + 0.42);
          // La almohada queda hacia −z: ahí va la cabeza.
          this.bedSpots.set(t, { x, z, head: Math.PI, top: 0.34 });
        }
        break;
      }
      case 'hatchery': {
        // Nidos de paja con dos huevos moteados.
        const strawMat = propMaterial(this.scene, mix(color, [0.8, 0.65, 0.35], 0.6));
        const eggMat = propMaterial(this.scene, [0.92, 0.88, 0.78]);
        for (const t of room.tiles) {
          const [x, z] = tileXY(t);
          const m = add(
            CreateTorus(
              `nest${room.id}_${t}`,
              { diameter: 0.5, thickness: 0.16, tessellation: 6 },
              this.scene,
            ),
          );
          m.material = strawMat;
          m.position.set(x, 0.22, z);
          for (const k of [0, 1]) {
            const egg = add(
              CreateSphere(`egg${room.id}_${t}_${k}`, { diameter: 0.16, segments: 2 }, this.scene),
            );
            egg.material = eggMat;
            egg.scaling.y = 1.3;
            egg.position.set(x - 0.05 + k * 0.1, 0.26, z + (k ? 0.04 : -0.03));
          }
        }
        break;
      }
      case 'trainingRoom': {
        const dummyMat = propMaterial(this.scene, [0.75, 0.45, 0.3]);
        const woodMat = propMaterial(this.scene, [0.42, 0.28, 0.15]);
        const sackMat = propMaterial(this.scene, [0.8, 0.7, 0.5]);
        for (const t of room.tiles) {
          const [x, z] = tileXY(t);
          const m = add(
            CreateCylinder(
              `post${room.id}_${t}`,
              { diameter: 0.35, height: 0.9, tessellation: 8 },
              this.scene,
            ),
          );
          m.material = dummyMat;
          m.position.set(x, 0.6, z);
          // Muñeco de práctica: brazos de travesaño, cabeza de saco y peana.
          const armsBar = add(
            CreateBox(
              `dummyArms${room.id}_${t}`,
              { width: 0.75, height: 0.09, depth: 0.09 },
              this.scene,
            ),
          );
          armsBar.material = woodMat;
          armsBar.position.set(x, 0.85, z);
          const head = add(
            CreateSphere(`dummyHead${room.id}_${t}`, { diameter: 0.3, segments: 3 }, this.scene),
          );
          head.material = sackMat;
          head.position.set(x, 1.15, z);
          const foot = add(
            CreateCylinder(
              `dummyFoot${room.id}_${t}`,
              { diameter: 0.55, height: 0.1, tessellation: 6 },
              this.scene,
            ),
          );
          foot.material = woodMat;
          foot.position.set(x, 0.18, z);
        }
        break;
      }
      case 'combatPit': {
        // Foso de combate: arena de tierra oscura hundida en cada tile, con una estaca y su argolla de cadena en un
        // borde (alternando el lado) y manchas de sangre seca.
        const sandMat = propMaterial(this.scene, [0.42, 0.3, 0.2]);
        const stakeMat = propMaterial(this.scene, [0.3, 0.2, 0.12]);
        const ironMat = propMaterial(this.scene, [0.45, 0.45, 0.5]);
        const bloodMat = propMaterial(this.scene, [0.38, 0.08, 0.06]);
        for (const t of room.tiles) {
          const [x, z] = tileXY(t);
          const sand = add(
            CreateCylinder(
              `pitSand${room.id}_${t}`,
              { diameter: 0.9, height: 0.05, tessellation: 8 },
              this.scene,
            ),
          );
          sand.material = sandMat;
          sand.position.set(x, 0.13, z);
          const stain = add(
            CreateCylinder(
              `pitStain${room.id}_${t}`,
              { diameter: 0.26, height: 0.02, tessellation: 6 },
              this.scene,
            ),
          );
          stain.material = bloodMat;
          stain.position.set(x + ((t * 7) % 5) * 0.05 - 0.1, 0.165, z + ((t * 3) % 5) * 0.05 - 0.1);
          const side = t % 2 === 0 ? 1 : -1;
          const stake = add(
            CreateCylinder(
              `pitStake${room.id}_${t}`,
              { diameterTop: 0.05, diameterBottom: 0.12, height: 0.75, tessellation: 5 },
              this.scene,
            ),
          );
          stake.material = stakeMat;
          stake.position.set(x + 0.38 * side, 0.48, z - 0.38 * side);
          const ring = add(
            CreateTorus(
              `pitRing${room.id}_${t}`,
              { diameter: 0.16, thickness: 0.035, tessellation: 8 },
              this.scene,
            ),
          );
          ring.material = ironMat;
          ring.rotation.x = Math.PI / 2;
          ring.position.set(x + 0.3 * side, 0.55, z - 0.3 * side);
        }
        break;
      }
      case 'tortureChamber': {
        // Potros: una tabla con un travesaño por tile.
        const steelMat = propMaterial(this.scene, [0.6, 0.6, 0.65]);
        const woodMat = propMaterial(this.scene, [0.3, 0.18, 0.12]);
        for (const t of room.tiles) {
          const [x, z] = tileXY(t);
          const rack = add(
            CreateBox(`rack${room.id}_${t}`, { width: 0.8, height: 0.12, depth: 0.45 }, this.scene),
          );
          rack.material = propMaterial(this.scene, [0.35, 0.2, 0.15]);
          rack.position.set(x, 0.3, z);
          const bar = add(
            CreateCylinder(
              `rackbar${room.id}_${t}`,
              { diameter: 0.1, height: 0.9, tessellation: 8 },
              this.scene,
            ),
          );
          bar.material = steelMat;
          bar.rotation.z = Math.PI / 2;
          bar.position.set(x, 0.42, z);
          // Ruedas de tensar a los lados y patas.
          for (const side of [-1, 1]) {
            const wheel = add(
              CreateTorus(
                `rackWheel${room.id}_${t}_${side}`,
                { diameter: 0.28, thickness: 0.05, tessellation: 8 },
                this.scene,
              ),
            );
            wheel.material = steelMat;
            wheel.rotation.z = Math.PI / 2;
            wheel.position.set(x + side * 0.45, 0.42, z);
            const leg = add(
              CreateBox(
                `rackLeg${room.id}_${t}_${side}`,
                { width: 0.08, height: 0.25, depth: 0.4 },
                this.scene,
              ),
            );
            leg.material = woodMat;
            leg.position.set(x + side * 0.33, 0.17, z);
          }
        }
        break;
      }
      case 'prison': {
        // Una celda por tile: rejilla en el suelo, cuatro postes y barrotes de hierro en los cuatro lados.
        const ironMat = propMaterial(this.scene, [0.32, 0.32, 0.36]);
        const grateMat = propMaterial(this.scene, [0.16, 0.15, 0.17]);
        const s = 0.42;
        for (const t of room.tiles) {
          const [x, z] = tileXY(t);
          const grate = add(
            CreateBox(`grate${room.id}_${t}`, { width: 0.5, height: 0.04, depth: 0.5 }, this.scene),
          );
          grate.material = grateMat;
          grate.position.set(x, 0.03, z);
          for (const [i, [bx, bz]] of [
            [-s, -s],
            [s, -s],
            [-s, s],
            [s, s],
            [0, -s],
            [0, s],
            [-s, 0],
            [s, 0],
            [-s / 2, -s],
            [s / 2, s],
            [-s, s / 2],
            [s, -s / 2],
          ].entries()) {
            const post = i < 4;
            const bar = add(
              CreateCylinder(
                `cellBar${room.id}_${t}_${i}`,
                { diameter: post ? 0.09 : 0.05, height: 0.9, tessellation: 6 },
                this.scene,
              ),
            );
            bar.material = ironMat;
            bar.position.set(x + (bx as number), 0.45, z + (bz as number));
          }
          // Travesaño de arriba (dos barras cruzadas).
          for (const rot of [0, Math.PI / 2]) {
            const top = add(
              CreateBox(
                `cellTop${room.id}_${t}_${rot}`,
                { width: 2 * s + 0.08, height: 0.05, depth: 0.05 },
                this.scene,
              ),
            );
            top.material = ironMat;
            top.rotation.y = rot;
            top.position.set(x, 0.9, z);
          }
        }
        break;
      }
      case 'library': {
        // Estanterías de madera de doble cara: tres baldas de libros de colores a cada lado, para que se vean libros
        // desde cualquier ángulo de la cámara.
        const shelfMat = propMaterial(this.scene, [0.34, 0.22, 0.12]);
        const bookMats = [
          propMaterial(this.scene, [0.3, 0.45, 0.85]),
          propMaterial(this.scene, [0.7, 0.2, 0.2]),
          propMaterial(this.scene, [0.25, 0.55, 0.3]),
        ];
        for (const t of room.tiles) {
          const [x, z] = tileXY(t);
          const m = add(
            CreateBox(`shelf${room.id}_${t}`, { width: 0.8, height: 0.85, depth: 0.3 }, this.scene),
          );
          m.material = shelfMat;
          m.position.set(x, 0.57, z);
          for (const side of [-1, 1])
            for (let row = 0; row < 3; row++) {
              // Hijos de la estantería (no van a `props`): crecen con ella al subir de nivel y se liberan con ella.
              const book = CreateBox(
                `books${room.id}_${t}_${side}_${row}`,
                { width: 0.66 - row * 0.08, height: 0.18, depth: 0.06 },
                this.scene,
              );
              book.isPickable = false;
              book.parent = m;
              // Cada cara con su orden de colores y los libros corridos hacia un lado distinto.
              book.material = bookMats[(row + t + (side > 0 ? 0 : 1)) % 3]!;
              book.position.set(-side * row * 0.03, -0.25 + row * 0.25, side * 0.14);
            }
        }
        break;
      }
      case 'workshop': {
        // Yunques: un bloque oscuro con una base por tile.
        const anvilMat = propMaterial(this.scene, [0.5, 0.52, 0.58]);
        const woodMat = propMaterial(this.scene, [0.42, 0.28, 0.15]);
        const ironMat = propMaterial(this.scene, [0.3, 0.3, 0.34]);
        for (const t of room.tiles) {
          const [x, z] = tileXY(t);
          const base = add(
            CreateBox(
              `anvilbase${room.id}_${t}`,
              { width: 0.35, height: 0.3, depth: 0.3 },
              this.scene,
            ),
          );
          base.material = propMaterial(this.scene, [0.25, 0.22, 0.22]);
          base.position.set(x, 0.2, z);
          const top = add(
            CreateBox(
              `anviltop${room.id}_${t}`,
              { width: 0.7, height: 0.18, depth: 0.32 },
              this.scene,
            ),
          );
          top.material = anvilMat;
          top.position.set(x, 0.43, z);
          // Cuerno del yunque y un martillo apoyado encima.
          const horn = add(
            CreateCylinder(
              `anvilHorn${room.id}_${t}`,
              { diameterTop: 0, diameterBottom: 0.17, height: 0.28, tessellation: 6 },
              this.scene,
            ),
          );
          horn.material = anvilMat;
          horn.rotation.z = Math.PI / 2;
          horn.position.set(x + 0.48, 0.45, z);
          const handle = add(
            CreateCylinder(
              `hammer${room.id}_${t}`,
              { diameter: 0.05, height: 0.4, tessellation: 5 },
              this.scene,
            ),
          );
          handle.material = woodMat;
          handle.rotation.x = Math.PI / 2;
          handle.rotation.y = 0.5;
          handle.position.set(x - 0.1, 0.56, z + 0.02);
          const head = add(
            CreateBox(
              `hammerHead${room.id}_${t}`,
              { width: 0.1, height: 0.1, depth: 0.2 },
              this.scene,
            ),
          );
          head.material = ironMat;
          head.rotation.y = 0.5;
          head.position.set(x - 0.2, 0.56, z - 0.15);
        }
        break;
      }
      case 'graveyard': {
        // Lápidas: una losa vertical por tile.
        const tombMat = propMaterial(this.scene, [0.55, 0.58, 0.56]);
        const moundMat = propMaterial(this.scene, [0.36, 0.27, 0.18]);
        for (const t of room.tiles) {
          const [x, z] = tileXY(t);
          const m = add(
            CreateBox(`tomb${room.id}_${t}`, { width: 0.45, height: 0.7, depth: 0.14 }, this.scene),
          );
          m.material = tombMat;
          m.position.set(x, 0.45, z);
          // Remate redondeado y un montículo de tierra delante.
          const cap = add(
            CreateCylinder(
              `tombCap${room.id}_${t}`,
              { diameter: 0.45, height: 0.14, tessellation: 8 },
              this.scene,
            ),
          );
          cap.material = tombMat;
          cap.rotation.x = Math.PI / 2;
          cap.position.set(x, 0.8, z);
          const mound = add(
            CreateBox(`mound${room.id}_${t}`, { width: 0.4, height: 0.1, depth: 0.5 }, this.scene),
          );
          mound.material = moundMat;
          mound.position.set(x, 0.2, z + 0.33);
        }
        break;
      }
      case 'casino': {
        // Mesas de juego: tablero verde con borde de madera, patas, fichas apiladas de colores y un par de cartas.
        const feltMat = propMaterial(this.scene, [0.1, 0.5, 0.28]);
        const rimMat = propMaterial(this.scene, [0.34, 0.2, 0.1]);
        const cardMat = propMaterial(this.scene, [0.95, 0.94, 0.9]);
        const chipMats = [
          this.goldMat,
          propMaterial(this.scene, [0.8, 0.15, 0.15], 0.2),
          propMaterial(this.scene, [0.15, 0.3, 0.85], 0.2),
        ];
        for (const t of room.tiles) {
          const [x, z] = tileXY(t);
          const rim = add(
            CreateBox(
              `casinoRim${room.id}_${t}`,
              { width: 0.86, height: 0.1, depth: 0.86 },
              this.scene,
            ),
          );
          rim.material = rimMat;
          rim.position.set(x, 0.14, z);
          const table = add(
            CreateBox(
              `casinoTable${room.id}_${t}`,
              { width: 0.76, height: 0.06, depth: 0.76 },
              this.scene,
            ),
          );
          table.material = feltMat;
          table.position.set(x, 0.2, z);
          for (let k = 0; k < 3; k++) {
            const chip = add(
              CreateCylinder(
                `casinoChip${room.id}_${t}_${k}`,
                { diameter: 0.14, height: 0.03 + 0.03 * k, tessellation: 6 },
                this.scene,
              ),
            );
            chip.material = chipMats[k]!;
            chip.position.set(x - 0.2 + k * 0.16, 0.245 + 0.015 * k, z - 0.18);
          }
          for (let k = 0; k < 2; k++) {
            const card = add(
              CreateBox(
                `casinoCard${room.id}_${t}_${k}`,
                { width: 0.12, height: 0.01, depth: 0.17 },
                this.scene,
              ),
            );
            card.material = cardMat;
            card.rotation.y = 0.3 + k * 0.5;
            card.position.set(x + 0.08 + k * 0.1, 0.235, z + 0.15);
          }
        }
        break;
      }
      case 'temple': {
        // Columnas con basa y capitel; cada dos tiles, un brasero con su llama.
        const stoneMat = propMaterial(this.scene, [0.62, 0.55, 0.7]);
        const darkMat = propMaterial(this.scene, [0.38, 0.33, 0.44]);
        const flameMat = propMaterial(this.scene, [1, 0.3, 0.05], 1.6);
        room.tiles.forEach((t, k) => {
          const [x, z] = tileXY(t);
          if (k % 2 === 0) {
            const base = add(
              CreateBox(
                `colBase${room.id}_${t}`,
                { width: 0.5, height: 0.12, depth: 0.5 },
                this.scene,
              ),
            );
            base.material = darkMat;
            base.position.set(x, 0.16, z);
            const m = add(
              CreateCylinder(
                `column${room.id}_${t}`,
                { diameter: 0.34, height: 1.2, tessellation: 8 },
                this.scene,
              ),
            );
            m.material = stoneMat;
            m.position.set(x, 0.8, z);
            const cap = add(
              CreateBox(
                `colCap${room.id}_${t}`,
                { width: 0.48, height: 0.1, depth: 0.48 },
                this.scene,
              ),
            );
            cap.material = darkMat;
            cap.position.set(x, 1.45, z);
          } else {
            const bowl = add(
              CreateCylinder(
                `brazier${room.id}_${t}`,
                { diameterTop: 0.42, diameterBottom: 0.18, height: 0.22, tessellation: 8 },
                this.scene,
              ),
            );
            bowl.material = darkMat;
            bowl.position.set(x, 0.5, z);
            const stand = add(
              CreateCylinder(
                `brazierStand${room.id}_${t}`,
                { diameter: 0.08, height: 0.4, tessellation: 6 },
                this.scene,
              ),
            );
            stand.material = darkMat;
            stand.position.set(x, 0.25, z);
            const flame = add(
              CreateCylinder(
                `brazierFlame${room.id}_${t}`,
                { diameterTop: 0, diameterBottom: 0.28, height: 0.36, tessellation: 6 },
                this.scene,
              ),
            );
            flame.material = flameMat;
            flame.position.set(x, 0.78, z);
            this.pulsing.push(flame);
          }
        });
        break;
      }
    }
    this.addBraziers(state, room);
    // La sala crece con su nivel (su número de tiles): accesorios más grandes.
    if (def?.buildable) this.applyLevelLook(first, roomLook(room.tiles.length, def.maxTiles ?? 10));
    this.mergeStaticProps(first);
  }

  /**
   * Piezas de un kit de Blender colocadas según `kitLayout`: suelo, bordes y esquinas que siguen de un tile a otro, y
   * muebles (de pared o de dentro) que crecen con el nivel de la sala (la Tesorería solo engorda: su oro ya sube y
   * baja). El Corazón lleva además su pieza central. Las piezas fijas van a `props` (se juntan por material); las
   * animadas, a su lista.
   */
  private buildKitProps(
    state: MatchState,
    room: Room,
    modelId: string,
    kit: KitPieces,
    look: ReturnType<typeof roomLook> | null,
    cx: number,
    cz: number,
  ): void {
    const at = (x: number, z: number, rot: number, grows: boolean) =>
      Matrix.Compose(
        look && grows
          ? new Vector3(look.girth, room.type === 'treasury' ? 1 : look.height, look.girth)
          : new Vector3(1, 1, 1),
        Quaternion.RotationAxis(Vector3.Up(), rot),
        new Vector3(x, ROOM_HEIGHT, z),
      );
    const layout = kitLayout(room.tiles, state.width, kit, behindStep(this.viewRotation));
    if (room.type === 'lair')
      // Los muebles de la Guarida son camas (o un jergón, `tile_b`) a lo largo de su z, con la cabecera en +z.
      for (const k of layout)
        if (k.grows)
          this.bedSpots.set(k.tile, {
            x: k.x,
            z: k.z,
            head: k.rot,
            top: ROOM_HEIGHT + (k.piece === 'tile_b' ? MAT_TOP : BED_TOP) * (look?.height ?? 1),
          });
    const placements = layout.map((k) => ({
      piece: k.piece,
      matrix: at(k.x, k.z, k.rot, k.grows),
      tile: k.tile,
    }));
    if (kit.center)
      placements.push({ piece: 'center', matrix: at(cx, cz, 0, false), tile: room.tiles[0] ?? 0 });
    const built = this.roomModels.buildKit(
      modelId,
      placements,
      `kit${room.id}`,
      room.type === 'trainingRoom' ? DUMMY_PIECES : undefined,
    );
    this.props.push(...built.still);
    for (const d of built.swaying)
      this.dummies.push({
        mesh: d.mesh,
        yaw: d.yaw,
        x: d.mesh.position.x,
        z: d.mesh.position.z,
        hitAt: -Infinity,
        from: { x: 0, y: 0 },
      });
    for (const a of built.animated) {
      if (a.kind === 'flame') this.flickering.push(a.mesh);
      else if (a.kind === 'pulse') this.pulsing.push(a.mesh);
      else if (a.kind === 'spin') this.spinning.push(a.mesh);
      else this.treasuryBlocks.push({ mesh: a.mesh, tile: a.tile, roomId: room.id, base: true });
    }
  }

  /** Braseros de hierro con fuego en las esquinas de la sala (ver `brazierSpots`). */
  private addBraziers(state: MatchState, room: Room): void {
    const spots = brazierSpots(room.type, room.tiles, state.width);
    if (spots.length === 0) return;
    const iron = propMaterial(this.scene, [0.14, 0.12, 0.11]);
    const stone = propMaterial(this.scene, [0.3, 0.28, 0.27]);
    const coal = propMaterial(this.scene, [1, 0.2, 0.04], 1.1);
    const fire = propMaterial(this.scene, [1, 0.26, 0.04], 1.9);
    for (const s of spots) {
      const x = (s.tile % state.width) + 0.5 + s.sx * 0.3;
      const z = Math.floor(s.tile / state.width) + 0.5 + s.sz * 0.3;
      const id = `${room.id}_${s.tile}`;
      const foot = CreateCylinder(
        `brzFoot${id}`,
        { diameterTop: 0.14, diameterBottom: 0.26, height: 0.12, tessellation: 6 },
        this.scene,
      );
      foot.material = stone;
      foot.position.set(x, 0.18, z);
      const leg = CreateCylinder(
        `brzLeg${id}`,
        { diameter: 0.06, height: 0.42, tessellation: 5 },
        this.scene,
      );
      leg.material = iron;
      leg.position.set(x, 0.42, z);
      const bowl = CreateCylinder(
        `brzBowl${id}`,
        { diameterTop: 0.3, diameterBottom: 0.12, height: 0.14, tessellation: 8 },
        this.scene,
      );
      bowl.material = iron;
      bowl.position.set(x, 0.68, z);
      const embers = CreateCylinder(
        `brzCoal${id}`,
        { diameter: 0.24, height: 0.03, tessellation: 8 },
        this.scene,
      );
      embers.material = coal;
      embers.position.set(x, 0.75, z);
      const flame = CreateCylinder(
        `brzFlame${id}`,
        { diameterTop: 0, diameterBottom: 0.18, height: 0.26, tessellation: 5 },
        this.scene,
      );
      flame.material = fire;
      flame.position.set(x, 0.89, z);
      for (const m of [foot, leg, bowl, embers, flame]) {
        m.isPickable = false;
        this.props.push(m);
      }
      this.flickering.push(flame);
    }
  }

  /**
   * Junta en una sola malla, por material, los accesorios fijos de la sala recién construida (desde `first`): muchas
   * piezas pequeñas iguales cuestan una sola llamada de dibujo. Lo que se anima (latir, girar, montones de oro) queda
   * aparte.
   */
  private mergeStaticProps(first: number): void {
    const animated = new Set<AbstractMesh>([
      ...this.pulsing,
      ...this.spinning,
      ...this.flickering,
      ...this.treasuryBlocks.map((b) => b.mesh),
    ]);
    const mine = this.props.slice(first);
    const groups = new Map<unknown, Mesh[]>();
    const keep: AbstractMesh[] = [];
    for (const m of mine) {
      if (
        !(m instanceof BabylonMesh) ||
        animated.has(m) ||
        !m.material ||
        m.getChildren().length > 0
      )
        keep.push(m);
      else {
        const g = groups.get(m.material) ?? [];
        g.push(m);
        groups.set(m.material, g);
      }
    }
    for (const g of groups.values()) {
      if (g.length < 2) {
        keep.push(...g);
        continue;
      }
      const merged = BabylonMesh.MergeMeshes(g, true, true);
      if (merged) {
        merged.isPickable = false;
        keep.push(merged);
      } else keep.push(...g);
    }
    this.props = [...this.props.slice(0, first), ...keep];
  }

  /** Engorda los accesorios ya creados de una sala según su nivel. */
  private applyLevelLook(first: number, look: ReturnType<typeof roomLook>): void {
    for (const m of this.props.slice(first)) {
      // Los montones de la Tesorería suben y bajan con el oro: solo engordan.
      const treasury = m.name.startsWith('gold');
      const sy = treasury ? 1 : look.height;
      m.scaling.set(look.girth, m.scaling.y * sy, look.girth);
      if (!treasury) m.position.y += (sy - 1) * m.getBoundingInfo().boundingBox.extendSize.y;
    }
  }
}
