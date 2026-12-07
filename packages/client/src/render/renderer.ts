/**
 * Motor gráfico: crea Babylon (motor, escena, luces, cámara ortográfica) y dibuja un frame del sandbox.
 */
import { createEngine } from './createEngine';
import type { Engine } from '@babylonjs/core/Engines/engine';
import { FreeCamera } from '@babylonjs/core/Cameras/freeCamera';
import { Camera } from '@babylonjs/core/Cameras/camera';
import { Vector3 } from '@babylonjs/core/Maths/math.vector';
import { Scene } from '@babylonjs/core/scene';
import { rulesOf, visibleMask, type DataSet } from '@dm/shared';
import type { GameSource } from '../sandbox/source';
import {
  cameraBasis,
  cameraPose,
  FIRST_PERSON_FOV,
  pointAtHeight,
  firstPersonPose,
  orthoBounds,
  type CameraState,
} from './cameraMath';
import { EntitiesView } from './entitiesView';
import { crackTiles } from './cracks';
import { OverlayView } from './overlayView';
import { ParticlesView } from './particlesView';
import { BoulderView } from './boulderView';
import { ReachView } from './reachView';
import type { ParticleSim } from '../feel/particleSim';
import type { Preview } from '../input/inputModel';
import { TerrainView } from './terrainView';
import { Atmosphere } from './atmosphere';
import type { GraphicsQuality } from '../ui/settings';
import { torchGlow, torchSpots, warmed } from './torches';
import { TorchView } from './torchView';
import { TerrainStyles } from './terrainStyles';
import { shownHeight, withNeighbours } from './cutaway';
import type { TileStyle } from './tileStyle';
import { HAND_HEIGHT, HandView } from './handView';
import { playerColor } from './palette';
import type { HandAction, HandMode } from '../feel/handAnim';

export class Renderer {
  readonly engine: Engine;
  readonly scene: Scene;
  private readonly camera: FreeCamera;
  private readonly terrain: TerrainView;
  private readonly styles = new TerrainStyles();
  private readonly entities: EntitiesView;
  private readonly overlay: OverlayView;
  /** Grietas de los muros que los Imps propios están excavando. */
  private readonly cracks: OverlayView;
  private readonly particles: ParticlesView;
  /** Piedras rodantes en camino (las añade el juego al recibir `boulderRolled`). */
  readonly boulders: BoulderView;
  /** Al poseer: alcance del ataque y destello de cada golpe. */
  private readonly reach: ReachView;
  /** La mano de esqueleto que hace de cursor (no en modo teléfono ni al poseer). */
  private readonly hand: HandView;
  private handInput: {
    mouse: { nx: number; ny: number } | null;
    visible: boolean;
    mode: HandMode;
    weight: number;
  } = { mouse: null, visible: false, mode: 'idle', weight: 0 };
  private lastFrame = -1;
  private lastTick = -1;
  /** Aspecto dibujado de cada tile: el de `styles` con los muros delanteros bajados (ver cutaway.ts). */
  private shown: TileStyle[] = [];
  /** Giro de la cámara con el que se bajaron los muros (−1: primera persona, sin bajar; −2: aún nada). */
  private shownRotation = -2;
  private visible: Uint8Array | null = null;
  private readonly atmosphere: Atmosphere;
  private readonly torches: TorchView;
  /** Luz de antorcha de cada tile (0 a 1). */
  private glow: Float32Array = new Float32Array(0);
  /** Centro del Corazón propio (para su resplandor), o null. */
  private heartAt: { x: number; y: number } | null = null;

  constructor(
    readonly canvas: HTMLCanvasElement,
    private readonly data: DataSet,
    private readonly localPlayer: number,
    quality: GraphicsQuality = 'auto',
  ) {
    this.engine = createEngine(canvas);
    this.scene = new Scene(this.engine);
    // El mundo de dibujo es de mano derecha (x = columna, z = fila, y = altura).
    this.scene.useRightHandedSystem = true;
    this.scene.autoClear = true;

    this.camera = new FreeCamera('cam', new Vector3(0, 50, 0), this.scene);
    this.camera.mode = Camera.ORTHOGRAPHIC_CAMERA;
    this.camera.minZ = 0.1;
    this.camera.maxZ = 400;
    // Penumbra, farol, Corazón y acabado de imagen.
    this.atmosphere = new Atmosphere(this.scene, this.camera, quality);
    this.torches = new TorchView(this.scene);

    this.terrain = new TerrainView(this.scene, data.map.width, data.map.height);
    this.entities = new EntitiesView(this.scene);
    this.overlay = new OverlayView(this.scene, data.map.width, data.map.height);
    this.cracks = new OverlayView(this.scene, data.map.width, data.map.height, 'cracks');
    this.particles = new ParticlesView(this.scene);
    this.boulders = new BoulderView(this.scene);
    this.reach = new ReachView(this.scene);
    this.hand = new HandView(this.scene, playerColor(localPlayer));
  }

  /** Lo que la mano tiene que saber para el próximo fotograma (ratón en coordenadas de −1 a 1). */
  setHand(input: {
    mouse: { nx: number; ny: number } | null;
    visible: boolean;
    mode: HandMode;
    weight: number;
  }): void {
    this.handInput = input;
  }

  /** Una acción de la mano (coger, soltar, abofetear, tocar, lanzar). */
  handAction(action: HandAction, now: number): void {
    this.hand.play(action, now);
  }

  /** ¿Se ve la mano de esqueleto? (si no, hace falta el puntero del sistema). */
  get handVisible(): boolean {
    return this.hand.visible;
  }

  /** Un Imp abofeteado: da una vuelta (ver feel/handSway.ts). */
  impSlapped(id: number, now: number): void {
    this.entities.impSlapped(id, now);
  }

  /** Animaciones puntuales de las criaturas. */
  /** Golpe al aire de la criatura poseída (ver `EntitiesView.swingNow`). */
  swingNow(id: number, now: number): void {
    this.entities.swingNow(id, now);
  }

  /** Momentos de las comidas a la vista desde el último fotograma (para sus partículas y sonidos). */
  takeEatCues() {
    return this.entities.takeEatCues();
  }

  /** Golpes de trabajo de los Imps (ver feel/impWork.ts). */
  takeWorkCues() {
    return this.entities.takeWorkCues();
  }
  takeStepCues() {
    return this.entities.takeStepCues();
  }

  /** Ronquidos de las criaturas propias dormidas en su cama (ver entitiesView.sleepEffects). */
  takeSnoreCues() {
    return this.entities.takeSnoreCues();
  }

  /** Golpe recibido por la criatura `id`: se aparta de `from` (ver feel/hitReact.ts). */
  hitReact(id: number, from: { x: number; y: number } | null, now: number): void {
    this.entities.hits.hit(id, now, from);
  }

  get anims() {
    return this.entities.anims;
  }

  /** Aspecto de cada tile (con la niebla ya aplicada). */
  get tileStyles() {
    return this.styles.styles;
  }

  /** Color de cada tile sin niebla, para el minimapa. */
  get minimapTiles() {
    return this.styles.clear;
  }

  /** Tiles que se ven ahora (null sin niebla). */
  get visibleMask() {
    return this.visible;
  }

  /** Altura del bloque dibujado en un tile (para saber qué toca el ratón): la de los muros delanteros, bajada. */
  tileHeight(x: number, y: number): number | undefined {
    const i = y * this.data.map.width + x;
    return (this.shown[i] ?? this.styles.styles[i])?.height;
  }

  /** Aspecto actual de la ventana (ancho / alto). */
  get aspect(): number {
    return this.canvas.clientWidth / Math.max(1, this.canvas.clientHeight);
  }

  /** Criaturas seleccionadas en grupo: brillan en blanco como la de la ficha. */
  setGroup(ids: readonly number[]): void {
    this.entities.group = new Set(ids);
  }

  /** Calidad gráfica de Ajustes: quita o pone el posproceso al momento. */
  setGraphicsQuality(q: GraphicsQuality): void {
    this.atmosphere.setQuality(q);
  }

  resize(): void {
    this.engine.resize();
  }

  render(
    sandbox: GameSource,
    cam: CameraState,
    timeSeconds: number,
    preview: Preview,
    particles: ParticleSim,
    handAt: { x: number; y: number } | null = null,
    /** Niebla de guerra activa (partida contra un rival). */
    fog = false,
    /** Criatura propia bajo el cursor: se dibuja resaltada. */
    hoverUnit: { kind: 'creature' | 'imp'; id: number } | null = null,
    /** Criatura con la ficha abierta. */
    selectedId: number | null = null,
    /** Imp con la ficha abierta. */
    selectedImpId: number | null = null,
    /** Primera persona (posesión): cámara en esta posición y rumbo, y esa criatura sin dibujar. */
    firstPerson: {
      creatureId: number;
      x: number;
      y: number;
      eye: number;
      facing: number;
    } | null = null,
  ): void {
    if (firstPerson) {
      // Primera persona: perspectiva desde los ojos de la criatura poseída, mirando hacia su rumbo.
      // El golpe propio empuja la cámara: avanza, cabecea, se tuerce y se ladea con el cuerpo.
      const kick = this.entities.attackKick(firstPerson.creatureId, timeSeconds);
      const fp = firstPersonPose(
        firstPerson.x,
        firstPerson.y,
        firstPerson.eye,
        firstPerson.facing,
        kick,
      );
      this.camera.mode = Camera.PERSPECTIVE_CAMERA;
      this.camera.fov = FIRST_PERSON_FOV;
      this.camera.minZ = 0.02;
      this.camera.position.set(...fp.position);
      this.camera.setTarget(new Vector3(...fp.target));
      this.camera.rotation.z = kick.roll;
    } else {
      const pose = cameraPose(cam);
      this.camera.mode = Camera.ORTHOGRAPHIC_CAMERA;
      this.camera.minZ = 0.1;
      this.camera.position.set(...pose.position);
      this.camera.setTarget(new Vector3(...pose.target));
      this.camera.rotation.z = 0;
      const b = orthoBounds(cam);
      this.camera.orthoLeft = b.left;
      this.camera.orthoRight = b.right;
      this.camera.orthoTop = b.top;
      this.camera.orthoBottom = b.bottom;
    }

    const { width, height } = this.data.map;
    let changed: number[] = [];
    if (sandbox.state.tick !== this.lastTick) {
      this.lastTick = sandbox.state.tick;
      const player = sandbox.state.players.find((p) => p.id === this.localPlayer);
      const mask =
        fog && player
          ? {
              visible: visibleMask(sandbox.state, rulesOf(this.data), this.localPlayer),
              seen: player.seen,
            }
          : null;
      this.visible = mask ? mask.visible : null;
      changed = this.styles.sync(sandbox.state, this.data, this.localPlayer, mask);
      if (changed.length > 0) changed = this.relight(sandbox, mask?.seen ?? null, changed);
      const heart = sandbox.state.rooms.find(
        (r) => r.type === 'heart' && r.owner === this.localPlayer,
      );
      this.heartAt = heart ? tilesCentre(heart.tiles, width) : null;
    }
    // Muros delanteros bajos: al girar la cámara se recalculan todos; si no, los que cambiaron y sus vecinos.
    const rotation = firstPerson ? -1 : cam.rotation;
    const base = this.styles.styles;
    const redo =
      rotation !== this.shownRotation
        ? base.map((_, i) => i)
        : changed.length > 0
          ? withNeighbours(changed, width, height)
          : [];
    this.shownRotation = rotation;
    const heightOf = (i: number) => base[i]?.height;
    for (const i of redo) {
      const s = base[i];
      if (!s) continue;
      const h = shownHeight(heightOf, width, height, i, rotation);
      const g = this.glow[i] ?? 0;
      this.shown[i] =
        h === s.height && g === 0 ? s : { ...s, height: h, color: warmed(s.color, g) };
    }
    if (redo.length > 0) this.torches.set(this.torchList, width, (i) => this.shown[i]?.height ?? 0);
    this.torches.animate(timeSeconds);
    this.atmosphere.update(
      this.scene,
      timeSeconds,
      firstPerson
        ? { x: firstPerson.x, y: firstPerson.y, height: firstPerson.eye + 0.3 }
        : handAt
          ? { x: handAt.x, y: handAt.y, height: 2.6 }
          : null,
      this.heartAt,
      !!firstPerson,
    );
    this.terrain.update(redo, this.shown);
    this.terrain.animate(timeSeconds);
    // La mano: en el rayo del ratón a su altura, de cara a donde mira la cámara y del tamaño que pide el zoom.
    const dt = this.lastFrame < 0 ? 0 : Math.min(0.1, Math.max(0, timeSeconds - this.lastFrame));
    this.lastFrame = timeSeconds;
    const hi = this.handInput;
    const fwd = cameraBasis(cam.rotation).forward;
    this.hand.update({
      at: hi.mouse ? pointAtHeight(cam, hi.mouse.nx, hi.mouse.ny, HAND_HEIGHT) : null,
      visible: hi.visible && !firstPerson,
      mode: hi.mode,
      forward: { x: fwd[0], z: fwd[2] },
      scale: Math.max(0.9, Math.min(5, cam.zoom * 0.33)),
      weight: hi.weight,
      now: timeSeconds,
      dt,
    });
    const grip = this.hand.gripPoint();
    this.entities.hand = grip
      ? { grip, angleX: this.hand.spring.angleX, angleZ: this.hand.spring.angleZ }
      : null;
    if (!firstPerson) this.entities.viewRotation = cam.rotation;
    this.entities.possessedFacing = firstPerson?.facing ?? null;
    this.entities.update(
      sandbox,
      this.data,
      timeSeconds,
      handAt,
      this.visible,
      this.localPlayer,
      hoverUnit,
      selectedId,
      selectedImpId,
      firstPerson?.creatureId ?? null,
    );
    this.overlay.set(preview, this.shown);
    this.cracks.setTiles(crackTiles(sandbox.state, this.data, this.localPlayer), this.shown);
    this.particles.update(particles);
    this.boulders.update(timeSeconds);
    this.reach.update(
      sandbox.state,
      rulesOf(this.data),
      firstPerson?.creatureId ?? null,
      firstPerson,
      timeSeconds,
    );
    this.scene.render();
  }

  private torchList: ReturnType<typeof torchSpots> = [];

  /**
   * Recoloca las antorchas y su luz tras un cambio de terreno. Devuelve los tiles que hay que redibujar: los que
   * cambiaron y aquellos cuya luz cambió.
   */
  private relight(
    sandbox: GameSource,
    seen: ArrayLike<number> | null,
    changed: number[],
  ): number[] {
    const { width, height } = this.data.map;
    const state = sandbox.state;
    const styles = this.styles.styles;
    const isWall = (i: number) => (styles[i]?.height ?? 0) >= 1;
    const isLit = (i: number) =>
      (state.owner[i] as number) !== 0 && (seen === null || seen[i] === 1);
    this.torchList = torchSpots(width, height, isWall, isLit);
    const glow = torchGlow(width, height, this.torchList);
    const out = new Set(changed);
    for (let i = 0; i < glow.length; i++) if (glow[i] !== this.glow[i]) out.add(i);
    this.glow = glow;
    return [...out];
  }

  dispose(): void {
    this.scene.dispose();
    this.engine.dispose();
  }
}

/** Centro de un grupo de tiles (en coordenadas de dibujo). */
function tilesCentre(tiles: readonly number[], width: number): { x: number; y: number } | null {
  if (tiles.length === 0) return null;
  let x = 0;
  let y = 0;
  for (const t of tiles) {
    x += t % width;
    y += Math.floor(t / width);
  }
  return { x: x / tiles.length, y: y / tiles.length };
}
