/**
 * Une el sandbox (simulación), el motor gráfico, la entrada y el HUD en un bucle de dibujo
 * a la frecuencia de la pantalla. El cliente nunca cambia el estado por su cuenta: solo envía comandos.
 */
import { render as renderUi } from 'preact';
import {
  attackableTile,
  canSee,
  isInCombat,
  rulesOf,
  treasuryCapacity,
  type DataSet,
  type SimEvent,
} from '@dm/shared';
import { workCueEffects } from './feel/impWork';
import { stepCueEffects } from './feel/footsteps';
import type { HandMode } from './feel/handAnim';
import { tileAccepts } from './input/selection';
import { eatCueEffects } from './feel/eatAnim';
import { deriveEffects, takeSnapshot, type FeelSnapshot, type SoundName } from './feel/effects';
import { crosshairOf, reachOf } from './feel/attackReach';
import { ControlGroups, centroid, isGroupSlot, type GroupSlot } from './input/controlGroups';
import {
  isDrag,
  orderFor,
  pruneGroup,
  screenRect,
  unitsInRect,
  type OrderTarget,
  type Px,
} from './input/groupOrders';
import { ParticleSim } from './feel/particleSim';
import { AudioEngine } from './feel/sounds';
import { DomInput } from './input/domInput';
import { InputModel, sameTool, wantsFloor, type HoverUnit, type Tool } from './input/inputModel';
import { localStatsRows, type EndStatsRow } from './ui/endStats';
import { keyAction, parentMenu, type Menu } from './input/keymap';
import { decay, heartHit, impactShake, initialScreenFx, shakeOffset } from './feel/screenFx';
import {
  edgePoint,
  flashIntensity,
  initialCombatAlert,
  isOnScreen,
  noteCombat,
  pruneCombat,
} from './feel/combatAlert';
import { FloaterList, floaterPose } from './feel/anim';
import { speedLabel } from './ui/speedLabel';
import { roomCostTag, roomHoverText, roomPreviewText } from './input/roomInfo';
import { impActivityLabel } from './render/creatureStyle';
import { minimapPixels, possessMarkerColor } from './ui/minimap';
import { MinimapView } from './ui/minimapView';
import {
  loadDocks,
  saveDocks,
  toggleDock,
  visibleDocks,
  type DockId,
  type DockState,
} from './ui/docks';
import { cardShift } from './ui/roomCard';
import { errorMessage } from './input/messages';
import {
  applyPinch,
  applyRotateKey,
  applyWheel,
  panByPixels,
  updateCamera,
} from './render/cameraController';
import { buildMobilePad, type MobilePad } from './ui/mobilePad';
import {
  applyMobileMode,
  nextMobileSetting,
  readMobileSetting,
  writeMobileSetting,
  type MobileSetting,
} from './ui/mobileMode';
import { fullscreenSupported, isFullscreen, toggleFullscreen } from './ui/fullscreen';
import {
  centerOn,
  centerOnAboveHud,
  defaultCamera,
  FOLLOW_ZOOM,
  followCamera,
  groundFootprint,
  FLOOR_MAX,
  pickTiles,
  worldToScreen,
  type CameraState,
} from './render/cameraMath';
import { Renderer } from './render/renderer';
import type { GameSource } from './sandbox/source';
import { ghostPreview } from './net/ghosts';
import type { Command, EndedMsg } from '@dm/shared';
import { adviceFor } from './ui/advisor';
import { Hud, type ListTab } from './ui/Hud';
import { unitPanelModel, type UnitSelection } from './ui/unitPanel';
import {
  possessionModel,
  possessMoveFromKeys,
  sameMove,
  type PossessMove,
} from './ui/possessionModel';
import { lookOf } from './render/creatureStyle';
import { UNIT_SCALE } from './render/scale';
import { PortraitView } from './render/portraitView';
import { noteReload, watchContextLoss } from './render/contextLoss';
import { SettingsMenu } from './ui/SettingsMenu';
import {
  nextGraphics,
  readGraphics,
  readVolume,
  writeGraphics,
  writeVolume,
  type GraphicsQuality,
} from './ui/settings';
import { buildHudModel, NOTICE_SECONDS, NOTICES_VISIBLE } from './ui/hudModel';
import { NoticeLog } from './ui/notices';

/** Radio (en alturas de pantalla) dentro del cual un clic coge a una criatura. */
const CREATURE_PICK_RADIUS = 0.09;
/** Clave del almacenamiento local donde se recuerda si el sonido está silenciado. */
const MUTE_KEY = 'dm.muted';
/** Lo más que cuenta un cuadro (ms): lo mismo que la simulación se pone al día de golpe (10 ticks). */
const MAX_FRAME_MS = 1000;
/** Segundos mínimos entre dos ronquidos (aunque duerman muchas criaturas a la vez). */
const SNORE_GAP = 2.5;
/** Pisadas que suenan: como mucho una cada tanto (las de la poseída, siempre). */
const STEP_SOUND_GAP = 0.12;
/** Con más partículas que esto en el aire, las pisadas no levantan polvo (que no se coman el tope). */
const STEP_DUST_LIMIT = 350;

export class Game {
  /** La fuente del estado: el sandbox local o la conexión con el servidor. */
  readonly sandbox: GameSource;
  /** Jugador local. */
  readonly me: number;
  readonly renderer: Renderer;
  camera: CameraState;
  readonly input: InputModel;
  readonly notices: NoticeLog;
  /** Estadísticas de fin de partida (en red). */
  endStats: EndedMsg['stats'] | null = null;
  /** FPS medidos en el último segundo. */
  fps = 0;
  readonly particles = new ParticleSim();
  readonly audio = new AudioEngine();
  private screenFx = initialScreenFx();
  /** Combates del jugador fuera de la vista: destellos rojos en el borde de la pantalla. */
  private combatAlert = initialCombatAlert();
  private readonly combatLayer: HTMLDivElement;
  /** Reloj de dibujo en segundos (el mismo que usa el renderer para las animaciones). */
  private nowSeconds = 0;
  private lastSnore = -Infinity;
  private lastStepSound = -Infinity;
  private readonly floaters = new FloaterList();
  private readonly floaterLayer: HTMLDivElement;
  private readonly minimap: MinimapView;
  private minimapTick = -1;
  private lastCycledId = 0;
  private readonly alertEl: HTMLDivElement;
  private readonly dom: DomInput;
  private feelSnapshot: FeelSnapshot;
  private readonly hudHost: HTMLElement;
  /** Últimas medidas de las barras de arriba y abajo (`measureHud`). */
  private hudInsets = '';
  private readonly hoverCard: HTMLElement;
  /** Etiqueta con el coste en vivo de lo que se va a construir (sigue al cursor). */
  private readonly buildTag: HTMLElement;
  private hudKey = '';
  /** Pestaña de la lista de la derecha (criaturas o Imps). */
  private listTab: ListTab = 'creatures';
  /** Paneles plegados contra los bordes (se recuerdan entre partidas). */
  private docks: DockState = loadDocks(safeStorage());
  /** Menú abierto en la barra de abajo (Q construir, E hechizos, R órdenes), o null. */
  private barMenu: Menu | null = null;
  /** Página de la franja del menú elegida con las flechas (null: la de la opción activa) y con qué herramienta. */
  private menuPage: number | null = null;
  private menuPageTool = '';
  /** Criatura o Imp con la ficha abierta (la cámara lo sigue), o null. */
  private selected: UnitSelection | null = null;
  /** Criaturas propias seleccionadas en grupo (arrastrando con el clic derecho): reciben órdenes. */
  private group: number[] = [];
  /** Clic derecho pulsado: dónde empezó y dónde va (si se arrastra, es un rectángulo de selección). */
  private rightPress: {
    start: Px;
    cur: Px;
    tile: { x: number; y: number } | null;
    unit: HoverUnit | null;
  } | null = null;
  /** Rectángulo de selección en pantalla y barra de órdenes del grupo. */
  private readonly selectBox: HTMLDivElement;
  private readonly ordersBar: HTMLDivElement;
  /** Mira del centro de la pantalla al poseer: se enciende con un enemigo a tiro. */
  private readonly crosshair: HTMLDivElement;
  private ordersKey = '';
  /** Grupos guardados con Mayús + 1…5. */
  private readonly groups = new ControlGroups();
  /** Zoom de antes de seguir a alguien (se recupera al cerrar la ficha) y zoom con el que se le sigue. */
  private savedZoom = 0;
  private followZoom = FOLLOW_ZOOM;
  private portrait: PortraitView | null = null;
  /** Posesión: último movimiento enviado y cámara suavizada (posición y rumbo). */
  private lastMove: PossessMove = { forward: 0, strafe: 0, turn: 0 };
  private fpId = 0;
  private fp = { x: 0, y: 0, facing: 0 };
  private wasFull = false;
  private lastFeelTick = -1;
  /** Tipo de cada criatura por id (para nombrar a las que ya no existen cuando llega su aviso). */
  private readonly creatureTypes = new Map<number, string>();
  private readonly heartTile: { x: number; y: number };
  private lastMs = 0;
  private frames = 0;
  private fpsSince = 0;
  private running = false;

  /** Partida contra un bot rival (con niebla de guerra). */
  readonly versus: boolean;
  /** Menú de ajustes (Esc o ⚙): abierto o no, confirmación pendiente y último aviso de guardado. */
  settingsOpen = false;
  /** Modo teléfono (ajustes): automático, activado o desactivado. */
  private mobileSetting: MobileSetting = readMobileSetting(safeStorage());
  /** Calidad gráfica de Ajustes (guardada en el navegador). */
  private graphics: GraphicsQuality = readGraphics(safeStorage());
  private readonly mobilePad: MobilePad;
  private settingsConfirm: 'newGame' | 'menu' | 'surrender' | null = null;
  private saveMessage: string | null = null;
  /** Si la partida ya estaba en pausa al abrir el menú (al cerrarlo se deja como estaba). */
  private pausedBeforeMenu = false;
  private readonly settingsHost: HTMLElement;

  constructor(
    host: HTMLElement,
    readonly data: DataSet,
    source: GameSource,
    /** Acciones del menú de ajustes; sin esto el menú solo ofrece continuar. */
    private readonly menu: GameMenuActions = {},
  ) {
    this.sandbox = source;
    this.me = source.localPlayer;
    this.versus = source.versus;
    this.feelSnapshot = takeSnapshot(this.sandbox.state);
    this.notices = new NoticeLog({
      lifeTicks: NOTICE_SECONDS * data.global.tickRate,
      visible: NOTICES_VISIBLE,
    });
    const canvas = document.createElement('canvas');
    canvas.style.cssText = 'width:100%;height:100%;display:block;outline:none';
    host.appendChild(canvas);
    this.floaterLayer = document.createElement('div');
    this.floaterLayer.className = 'floaters';
    host.appendChild(this.floaterLayer);
    this.audio.masterVolume = readVolume(safeStorage());
    try {
      this.audio.muted = localStorage.getItem(MUTE_KEY) === '1';
    } catch {
      // Sin almacenamiento: sonido activado por defecto.
    }
    this.minimap = new MinimapView(
      host,
      data.map,
      (t) => {
        this.camera = centerOn(this.camera, t);
      },
      () => this.toggleDock('minimap'),
    );
    this.minimap.setCollapsed(this.docks.minimap);
    this.alertEl = document.createElement('div');
    this.alertEl.className = 'heart-alert';
    host.appendChild(this.alertEl);
    this.combatLayer = document.createElement('div');
    this.combatLayer.className = 'combat-flashes';
    host.appendChild(this.combatLayer);
    this.renderer = new Renderer(canvas, data, this.me, this.graphics);
    this.watchGraphics(host);

    const base = data.map.bases.find(
      (b) => b.slot === this.sandbox.state.players.find((p) => p.id === this.me)?.slot,
    );
    const heart = base?.heart ?? { x: 32, y: 32, w: 3, h: 3 };
    this.heartTile = {
      x: heart.x + Math.floor(heart.w / 2),
      y: heart.y + Math.floor(heart.h / 2),
    };
    this.camera = centerOnAboveHud(
      defaultCamera({ x: 0, y: 0 }, this.renderer.aspect),
      this.heartTile,
    );

    this.input = new InputModel(
      {
        state: this.sandbox.state,
        data,
        player: this.me,
        send: (cmd) => this.sandbox.send(cmd),
      },
      (cmd, res) => {
        if (!res.ok) {
          this.say(
            errorMessage(res.error, {
              cmd,
              data,
              state: this.sandbox.state,
              player: this.me,
            }),
          );
          this.playSound('error', 0.8);
        } else if (cmd.type === 'pickUp') {
          this.playSound('pickup', 1);
          this.renderer.handAction('grab', this.nowSeconds);
        } else if (cmd.type === 'drop') this.renderer.handAction('release', this.nowSeconds);
        else if (cmd.type === 'slap') this.renderer.handAction('slap', this.nowSeconds);
        else if (cmd.type === 'castSpell') this.renderer.handAction('spell', this.nowSeconds);
      },
    );

    const map = data.map;
    this.dom = new DomInput(canvas, {
      pick: (nx, ny) => {
        const hit = pickTiles(
          this.camera,
          nx,
          ny,
          (t) => this.renderer.tileHeight(t.x, t.y) ?? 0,
          map,
        );
        if (!hit) return null;
        // Con una herramienta de suelo, apuntar a la cara de un muro elige el suelo de delante (el callejón); apuntar a
        // su tapa, el suelo que esconde detrás (solo con herramientas: con la mano, la tapa sigue siendo el muro).
        const onWall = (this.renderer.tileHeight(hit.tile.x, hit.tile.y) ?? 0) >= FLOOR_MAX;
        if (!onWall || !wantsFloor(this.input.tool, this.input.handSize)) return hit.tile;
        const behind = this.input.handSize === 0 ? hit.floorBehind : null;
        return hit.floorBefore ?? behind ?? hit.tile;
      },
      unitAt: (nx, ny) => this.unitAt(nx, ny),
      move: (t, unit, at) => {
        if (this.rightPress && at) {
          this.rightPress.cur = { x: at.x, y: at.y };
          this.drawSelectBox();
        }
        this.input.pointerMove(t, unit);
        // Con un grupo, el cursor avisa cuando hay un enemigo al que atacar debajo.
        canvas.style.cursor =
          this.group.length > 0 && at && this.enemyTarget(at.nx, at.ny, t) ? 'crosshair' : '';
      },
      down: (t, button, shift, unit, at) => {
        this.audio.unlock();
        if (this.possessing()) {
          if (button === 0) this.possessAct(0);
          return;
        }
        this.playSound('click', 1);
        // Un clic con una herramienta sobre el suelo: la mano da un toque con el índice.
        if (button === 0 && !unit && this.input.handSize === 0 && this.input.tool.kind !== 'spell')
          this.renderer.handAction('tap', this.nowSeconds);
        const mobile = document.documentElement.classList.contains('mobile');
        // Teléfono: mantener pulsado sobre una criatura o un Imp propio lo coge (tocarlo lo abofetea).
        if (button === 2 && mobile && unit) {
          this.input.grab(unit);
          return;
        }
        // Clic derecho con la mano vacía: se decide al soltar (arrastrar = rectángulo de selección; clic = lo de siempre).
        if (button === 2 && this.input.handSize === 0 && at) {
          this.rightPress = {
            start: { x: at.x, y: at.y },
            cur: { x: at.x, y: at.y },
            tile: t,
            unit,
          };
          return;
        }
        // Con un grupo seleccionado, el clic izquierdo en el suelo (no sobre una unidad propia) lo manda allí.
        if (button === 0 && this.group.length > 0 && !unit && at) {
          this.giveOrder(0, at, t);
          return;
        }
        this.input.tapDigsRock = mobile;
        this.input.tapSlaps = mobile;
        this.input.pointerDown(t, button, shift, unit);
      },
      up: (t, button, at) => {
        const press = this.rightPress;
        if (button === 2 && press) {
          this.rightPress = null;
          this.selectBox.style.display = 'none';
          if (at && isDrag(press.start, { x: at.x, y: at.y })) {
            this.selectInRect(press.start, { x: at.x, y: at.y });
            return;
          }
          // Clic derecho sin arrastrar: con un grupo, sobre un enemigo, atacar.
          if (at && this.group.length > 0 && this.giveOrder(2, at, press.tile)) return;
          // Si no, lo de siempre: sobre una unidad propia, su ficha; si no, cancelar o volver a excavar.
          const u = press.unit as { kind: 'creature' | 'imp'; id: number } | null;
          if (u && typeof u === 'object') this.selectUnit({ kind: u.kind, id: u.id });
          else this.input.pointerDown(press.tile, 2, false, null);
          return;
        }
        this.input.pointerUp(t);
      },
      wheel: (dy) => {
        // Siguiendo a una criatura, la rueda cambia lo cerca que se la sigue.
        if (this.selected)
          this.followZoom = applyWheel({ ...this.camera, zoom: this.followZoom }, dy).zoom;
        else this.camera = applyWheel(this.camera, dy);
      },
      key: (k) => this.onKey(k),
      saveGroup: (slot) => this.saveGroup(slot),
      // Dos dedos: arrastrar mueve la cámara (deja de seguir a quien se siguiera) y pellizcar acerca o aleja.
      pan: (dx, dy) => {
        if (this.possessing()) return;
        if (this.selected) this.clearSelection();
        this.camera = panByPixels(this.camera, dx, dy, canvas.clientHeight, map);
      },
      pinch: (ratio) => {
        if (this.possessing()) return;
        if (this.selected)
          this.followZoom = applyPinch({ ...this.camera, zoom: this.followZoom }, ratio).zoom;
        else this.camera = applyPinch(this.camera, ratio);
      },
    });

    this.hudHost = document.createElement('div');
    host.appendChild(this.hudHost);
    // Las tarjetas de los botones (salas, trampas, puertas) no se salen de la pantalla: se corren a un lado.
    this.hudHost.addEventListener('pointerover', (e) => {
      const btn = (e.target as Element | null)?.closest?.('.btn.has-card');
      const card = btn?.querySelector<HTMLElement>('.room-card');
      if (!btn || !card) return;
      const r = btn.getBoundingClientRect();
      const dx = cardShift(r.left + r.width / 2, card.offsetWidth, window.innerWidth);
      card.style.setProperty('--card-dx', `${Math.round(dx)}px`);
    });
    this.settingsHost = document.createElement('div');
    host.appendChild(this.settingsHost);
    this.renderSettings();
    this.hoverCard = document.createElement('div');
    this.hoverCard.className = 'hovercard';
    this.hoverCard.style.display = 'none';
    host.appendChild(this.hoverCard);
    this.buildTag = document.createElement('div');
    this.buildTag.className = 'buildtag';
    this.buildTag.style.display = 'none';
    host.appendChild(this.buildTag);
    this.selectBox = document.createElement('div');
    this.selectBox.className = 'selectbox';
    this.selectBox.style.display = 'none';
    host.appendChild(this.selectBox);
    this.crosshair = document.createElement('div');
    this.crosshair.className = 'crosshair';
    this.crosshair.style.display = 'none';
    host.appendChild(this.crosshair);
    this.ordersBar = document.createElement('div');
    this.ordersBar.className = 'ordersbar';
    this.ordersBar.style.display = 'none';
    host.appendChild(this.ordersBar);
    this.mobilePad = buildMobilePad(
      host,
      (k) => this.onKey(k),
      (k, on) => this.dom.hold(k, on),
    );
    window.addEventListener('resize', () => {
      applyMobileMode();
      this.renderer.resize();
      this.measureHud();
    });
    // Entrar o salir de pantalla completa (con el botón de los ajustes, Esc o el gesto del sistema): el botón dice
    // cómo quedó.
    for (const type of ['fullscreenchange', 'webkitfullscreenchange'])
      document.addEventListener(type, () => {
        this.renderer.resize();
        if (this.settingsOpen) this.renderSettings();
      });
  }

  /**
   * Avanza `seconds` segundos de juego de golpe (para pruebas y depuración). A diferencia de llamar a
   * `sandbox.advance` a mano, los eventos pasan por los efectos y por el consejero como en el juego normal.
   */
  fastForward(seconds: number): void {
    for (let i = 0; i < seconds; i++) this.feel(this.sandbox.advance(1000), 1);
  }

  /** Último aviso para el jugador (para pruebas y depuración). */
  get notice(): { text: string; tick: number } | null {
    return this.notices.latest();
  }

  start(): void {
    if (this.running) return;
    this.running = true;
    const frame = (nowMs: number) => {
      if (!this.running) return;
      // El siguiente cuadro se pide antes de nada: si este falla, el juego no se queda congelado.
      requestAnimationFrame(frame);
      // Al volver de otra app (o de otra pestaña) pasan minutos entre cuadros: se cuenta como un cuadro largo, no como
      // todo ese tiempo de golpe (la cámara, las partículas y los efectos se dispararían).
      const dt = this.lastMs === 0 ? 0 : Math.min(MAX_FRAME_MS, nowMs - this.lastMs);
      this.lastMs = nowMs;
      this.nowSeconds = nowMs / 1000;
      this.feel(this.sandbox.advance(dt), dt / 1000);
      const possessed = this.possessing();
      this.mobilePad.setPossessing(!!possessed);
      if (possessed) this.updatePossession(dt / 1000);
      else {
        this.crosshair.style.display = 'none';
        this.camera = updateCamera(
          { ...this.camera, aspect: this.renderer.aspect },
          this.dom.cameraInput(),
          dt / 1000,
          this.data.map,
        );
        this.followSelected(dt / 1000);
      }
      this.input.pump();
      this.updateHud();
      this.updateMinimap();
      const hover = this.input.hover;
      this.updateHand(!!possessed);
      this.renderer.render(
        this.sandbox,
        this.camera,
        nowMs / 1000,
        this.previewWithGhosts(),
        this.particles,
        hover ? { x: hover.x + 0.5, y: hover.y + 0.5 } : null,
        this.versus && !this.sandbox.debug?.revealMap,
        this.input.hoverUnit,
        this.selected?.kind === 'creature' ? this.selected.id : null,
        this.selected?.kind === 'imp' ? this.selected.id : null,
        possessed ? this.firstPerson(possessed) : null,
      );
      // Comidas a la vista: plumas al atrapar el cerdito, migas en cada mordisco, destello al tragar y eructo.
      for (const cue of this.renderer.takeEatCues())
        for (const e of eatCueEffects(cue)) {
          if (e.type === 'burst') this.particles.burst(e);
          else if (e.type === 'sound') this.playSound(e.sound, e.volume);
        }
      for (const cue of this.renderer.takeWorkCues())
        for (const e of workCueEffects(cue)) {
          if (e.type === 'burst') this.particles.burst(e);
          else if (e.type === 'sound') this.playSound(e.sound, e.volume);
        }
      // Pisadas: una nubecita del suelo que pisa; suenan las propias (como mucho una cada `STEP_SOUND_GAP` segundos,
      // aunque anden muchas) y las de la poseída siempre. Con muchas partículas en el aire, el polvo se ahorra.
      for (const cue of this.renderer.takeStepCues())
        for (const e of stepCueEffects(cue)) {
          if (e.type === 'burst') {
            if (this.particles.particles.length < STEP_DUST_LIMIT) this.particles.burst(e);
          } else if (e.type === 'sound') {
            if (!cue.loud && this.nowSeconds - this.lastStepSound < STEP_SOUND_GAP) continue;
            this.lastStepSound = this.nowSeconds;
            this.playSound(e.sound, e.volume);
          }
        }
      // Ronquidos: como mucho uno cada `SNORE_GAP` segundos, aunque duerman muchas.
      if (
        this.renderer.takeSnoreCues().length > 0 &&
        this.nowSeconds - this.lastSnore > SNORE_GAP
      ) {
        this.lastSnore = this.nowSeconds;
        this.playSound('snore', 0.35);
      }
      this.updateHover();
      this.updateBuildTag();
      this.updateGroup();
      this.countFps(nowMs);
    };
    requestAnimationFrame(frame);
  }

  stop(): void {
    this.running = false;
  }

  /**
   * Si el navegador quita el contexto WebGL (teléfono sin memoria gráfica, GPU que se reinicia), se avisa y se espera a
   * que vuelva; si no vuelve, se recarga: la partida local sigue desde el guardado y la de red se reconecta. Si ya se
   * recargó varias veces seguidas, se para y se dice qué hacer (`render/contextLoss.ts`).
   */
  private watchGraphics(host: HTMLElement): void {
    const notice = document.createElement('div');
    notice.className = 'gl-lost';
    notice.hidden = true;
    host.appendChild(notice);
    const engine = this.renderer.engine;
    let session: Storage | null = null;
    try {
      session = window.sessionStorage;
    } catch {
      session = null;
    }
    watchContextLoss(
      {
        onLost: (fn) => engine.onContextLostObservable.add(fn),
        onRestored: (fn) => engine.onContextRestoredObservable.add(fn),
      },
      { set: (fn, ms) => window.setTimeout(fn, ms), clear: (id) => window.clearTimeout(id) },
      {
        lost: () => {
          notice.textContent = 'Recuperando los gráficos…';
          notice.hidden = false;
        },
        restored: () => {
          notice.hidden = true;
        },
        giveUp: () => {
          if (noteReload(session, Date.now())) {
            notice.textContent = 'Recargando la partida…';
            location.reload();
            return;
          }
          notice.replaceChildren();
          const msg = document.createElement('p');
          msg.textContent =
            'El navegador se quedó sin memoria gráfica varias veces seguidas. Tu partida está guardada: cierra otras ' +
            'apps o pestañas y pulsa Reintentar.';
          const retry = document.createElement('button');
          retry.textContent = 'Reintentar';
          retry.addEventListener('click', () => location.reload());
          notice.append(msg, retry);
        },
      },
    );
  }

  /** Muestra un aviso al jugador (por ejemplo, un error que devuelve el servidor). */
  notify(text: string): void {
    this.say(text);
    this.playSound('error', 0.8);
  }

  /** Guarda las estadísticas de la partida terminada para la pantalla de resultados. */
  setEndStats(msg: EndedMsg): void {
    this.endStats = msg.stats;
    this.hudKey = '';
  }

  /** Filas de la pantalla de fin: las del servidor en red, o las del sandbox en local. */
  private endStatsRows(): EndStatsRow[] | undefined {
    if (this.endStats) return this.endStats;
    const stats = this.sandbox.stats;
    return stats && this.sandbox.state.status !== 'playing'
      ? localStatsRows(stats, this.me)
      : undefined;
  }

  /** Aviso del consejero en pantalla. */
  private say(text: string, key = text, cooldownTicks = 0): void {
    this.notices.add(text, this.sandbox.state.tick, key, cooldownTicks);
  }

  /** Efectos y avisos de lo que pasó en la simulación, y avance de las partículas. */
  private feel(events: SimEvent[], dtSeconds: number): void {
    const { state } = this.sandbox;
    for (const c of state.creatures) this.creatureTypes.set(c.id, c.type);
    if (state.tick !== this.lastFeelTick) {
      const rules = rulesOf(this.data);
      const effects = deriveEffects(
        this.feelSnapshot,
        state,
        this.data,
        events,
        this.me,
        this.versus && !this.sandbox.debug?.revealMap
          ? (x, y) => canSee(state, rules, this.me, x, y)
          : undefined,
      );
      for (const e of effects) {
        if (e.type === 'burst') this.particles.burst(e);
        else if (e.type === 'heartAlert') this.screenFx = heartHit(this.screenFx, e.strength);
        else if (e.type === 'creatureAnim') {
          // Con la mano de esqueleto, lo soltado cae desde ella y se aplasta al llegar (lo hace la vista).
          if (!(e.anim === 'drop' && this.renderer.handVisible))
            this.renderer.anims.trigger(e.creatureId, e.anim, this.nowSeconds);
        } else if (e.type === 'impSpin') this.renderer.impSlapped(e.impId, this.nowSeconds);
        else if (e.type === 'hitReact')
          this.renderer.hitReact(e.creatureId, e.from, this.nowSeconds);
        else if (e.type === 'creatureKilled') this.renderer.anims.markKilled(e.creatureId);
        else if (e.type === 'boulder')
          this.renderer.boulders.add({
            x: e.x,
            y: e.y,
            dx: e.dx,
            dy: e.dy,
            tiles: e.tiles,
            born: this.nowSeconds,
          });
        else if (e.type === 'floater')
          this.floaters.add({
            x: e.x,
            y: e.y,
            text: e.text,
            color: e.color,
            born: this.nowSeconds,
          });
        else this.playSound(e.sound, e.volume);
      }
      // Combates propios fuera de la vista: destello en el borde hacia donde están y una alerta.
      for (const e of events) {
        if (e.type !== 'hit' || (e.attackerOwner !== this.me && e.targetOwner !== this.me))
          continue;
        // Golpe propio al poseer: la pantalla tiembla un poco con cada impacto.
        const fpc = this.possessing();
        if (fpc && e.attackerOwner === this.me && Math.hypot(e.x - fpc.x, e.y - fpc.y) < 4)
          this.screenFx = impactShake(this.screenFx, Math.min(0.6, 0.25 + e.damage / 200));
        const s = worldToScreen(this.camera, e.x, 0, e.y);
        if (noteCombat(this.combatAlert, e.x, e.y, this.nowSeconds, isOnScreen(s.nx, s.ny)))
          this.playSound('combat', 0.9);
      }
      for (const a of adviceFor(events, state, this.data, this.me, (id) =>
        this.creatureTypes.get(id),
      )) {
        this.say(a.text, a.key, a.cooldownTicks);
      }
      this.feelSnapshot = takeSnapshot(state);
      this.lastFeelTick = state.tick;
    }
    // Polvo en el aire alrededor de lo que se mira (ambiente; no en primera persona).
    if (!this.possessing())
      this.particles.ambient(
        this.camera.targetX,
        this.camera.targetZ,
        this.camera.zoom * 1.2,
        dtSeconds,
      );
    this.particles.step(dtSeconds);
    this.applyScreenFx(dtSeconds);
    this.drawFloaters();
  }

  /** Números flotantes: pequeños textos HTML que suben desde un punto del mapa y se desvanecen. */
  private drawFloaters(): void {
    this.floaters.prune(this.nowSeconds);
    const layer = this.floaterLayer;
    while (layer.childElementCount > this.floaters.items.length) layer.lastElementChild?.remove();
    const r = this.renderer.canvas.getBoundingClientRect();
    this.floaters.items.forEach((f, i) => {
      let el = layer.children[i] as HTMLDivElement | undefined;
      if (!el) {
        el = document.createElement('div');
        el.className = 'floater';
        layer.appendChild(el);
      }
      const pose = floaterPose(this.nowSeconds - f.born);
      const s = worldToScreen(this.camera, f.x, 1.1, f.y);
      const x = ((s.nx + 1) / 2) * r.width;
      const y = ((1 - s.ny) / 2) * r.height - pose.rise;
      el.textContent = f.text;
      el.style.color = f.color;
      el.style.opacity = String(pose.opacity);
      el.style.transform = `translate(${x}px, ${y}px) translate(-50%, -100%)`;
    });
  }

  /** Temblor del lienzo y pulso rojo del borde (decoración: no cambia nada de la partida). */
  private applyScreenFx(dtSeconds: number): void {
    this.screenFx = decay(this.screenFx, dtSeconds);
    const o = shakeOffset(this.screenFx, Math.random);
    this.renderer.canvas.style.transform =
      o.x === 0 && o.y === 0 ? '' : `translate(${o.x}px, ${o.y}px)`;
    this.alertEl.style.opacity = String(this.screenFx.alert);
    this.drawCombatFlashes();
  }

  /** Un brillo rojo en el borde de la pantalla por cada combate propio fuera de la vista, en su dirección. */
  private drawCombatFlashes(): void {
    pruneCombat(this.combatAlert, this.nowSeconds);
    const flashes = this.combatAlert.flashes;
    const layer = this.combatLayer;
    while (layer.childElementCount > flashes.length) layer.lastElementChild?.remove();
    flashes.forEach((f, i) => {
      let el = layer.children[i] as HTMLDivElement | undefined;
      if (!el) {
        el = document.createElement('div');
        el.className = 'combat-flash';
        layer.appendChild(el);
      }
      const s = worldToScreen(this.camera, f.x, 0, f.y);
      // Si ya se ve (se movió la cámara hasta él), se apaga.
      const p = edgePoint(s.nx, s.ny);
      el.style.left = `${p.left * 100}%`;
      el.style.top = `${p.top * 100}%`;
      el.style.transform = `translate(-50%, -50%) rotate(${p.angle}deg)`;
      el.style.opacity = isOnScreen(s.nx, s.ny) ? '0' : String(flashIntensity(f, this.nowSeconds));
    });
  }

  private playSound(sound: SoundName, volume: number): void {
    this.audio.play(sound, volume);
  }

  /** Repinta el HUD solo cuando algo que se ve ha cambiado (cada tick, o al cambiar de herramienta). */
  /**
   * La mano de esqueleto: dónde está el ratón, si se ve (no en modo teléfono, ni al poseer, ni con un menú abierto) y
   * qué hace. Mientras se ve, el puntero del sistema se esconde sobre el juego.
   */
  private updateHand(possessed: boolean): void {
    const mobile = document.documentElement.classList.contains('mobile');
    const m = this.dom.cameraInput().mouse;
    const visible = !mobile && !possessed && !this.settingsOpen && m !== null;
    const me = this.sandbox.state.players.find((p) => p.id === this.me);
    let weight = 0;
    for (const h of me?.hand ?? []) weight += h.kind === 'imp' ? 0.25 : 1;
    this.renderer.setHand({
      mouse: m ? { nx: m.x * 2 - 1, ny: 1 - m.y * 2 } : null,
      visible,
      mode: this.handMode(),
      weight,
    });
    this.renderer.canvas.classList.toggle('skeleton-hand', visible);
  }

  /** Qué hace la mano según lo que hay bajo ella y la herramienta elegida (ver feel/handAnim.ts). */
  private handMode(): HandMode {
    const { state } = this.sandbox;
    if (this.input.handSize > 0) return 'hold';
    const tool = this.input.tool;
    if (tool.kind === 'spell') return 'cast';
    const u = this.input.hoverUnit;
    if (u) {
      const c = u.kind === 'creature' ? state.creatures.find((k) => k.id === u.id) : undefined;
      if (c && isInCombat(state, rulesOf(this.data), c)) return 'refuse';
      return 'reach';
    }
    if (this.group.length > 0) return 'point';
    if (tool.kind === 'grab') return 'idle';
    if (tool.kind !== 'dig') return 'point';
    const t = this.input.hover;
    return t && tileAccepts('dig', state, rulesOf(this.data), t, this.me) ? 'point' : 'idle';
  }

  private updateHud(): void {
    const { state } = this.sandbox;
    this.checkTreasury();
    const speed = speedLabel(this.sandbox.paused, this.sandbox.speed);
    const info = this.roomInfoLine();
    const live = this.liveBuild();
    const liveCost =
      live && live.tag.tone !== 'invalid'
        ? { room: live.room, cost: live.cost, tone: live.tag.tone }
        : null;
    // Al elegir otra herramienta (con tecla o clic), la franja vuelve a la página de la elegida.
    if (this.menuPage !== null && JSON.stringify(this.input.tool) !== this.menuPageTool)
      this.menuPage = null;
    const key = `${speed}|${info}|${liveCost?.cost ?? ''}|${liveCost?.tone ?? ''}|${state.tick}|${JSON.stringify(this.input.tool)}|${this.notices.latest()?.tick ?? ''}|${this.notices.version}|${this.barMenu ?? ''}|${this.menuPage ?? ''}`;
    if (key === this.hudKey) return;
    this.hudKey = key;
    const model = buildHudModel(
      state,
      this.data,
      this.me,
      this.input.tool,
      this.notices.active(state.tick),
    );
    const unit = unitPanelModel(state, this.data, this.me, this.selected);
    const possession = possessionModel(state, this.data, this.me);
    renderUi(
      Hud({
        model,
        onTool: (tool) => this.pickTool(tool),
        endStats: this.endStatsRows(),
        speedLabel: speed,
        infoLine: info,
        liveCost,
        menu: this.barMenu,
        onMenu: (menu) => this.setMenu(menu),
        menuPage: this.menuPage,
        onMenuPage: (page) => {
          this.menuPage = page;
          this.menuPageTool = JSON.stringify(this.input.tool);
          this.hudKey = '';
        },
        onReset: () => this.resetBar(),
        onRestart: () => window.location.reload(),
        // Clic en la lista: la recoge (solo las propias; la simulación también lo exige).
        onPickCreature: (id) => this.input.pickUpCreature(id),
        onCancelRally: () => this.input.cancelRally(),
        // La mira de la lista abre la ficha y la cámara la sigue de cerca.
        onLocateCreature: (id) => this.selectUnit({ kind: 'creature', id }),
        listTab: this.listTab,
        onListTab: (tab) => {
          this.listTab = tab;
          this.hudKey = '';
        },
        onPickImp: (id) => this.input.pickUpImp(id),
        docks: visibleDocks(this.docks, {
          mobile: document.documentElement.classList.contains('mobile'),
          unitOpen: unit !== null,
        }),
        onToggleDock: (id) => this.toggleDock(id),
        onLocateImp: (id) => this.selectUnit({ kind: 'imp', id }),
        unit: possession ? null : unit,
        onCloseUnit: () => this.clearSelection(),
        portraitRef: this.portraitRef,
        possession,
        onPossess: (id) => {
          this.input.command({ type: 'castSpell', spell: 'possess', creature: id });
          this.hudKey = '';
        },
        onPossessAct: (slot) => this.possessAct(slot),
        onUnpossess: () => this.input.command({ type: 'unpossess' }),
      }),
      this.hudHost,
    );
    this.measureHud();
    const shown = possession?.unit ?? unit;
    if (shown) this.portrait?.show(shown.kind, shown.type, shown.owner, shown.id);
  }

  /**
   * Zonas seguras para los paneles: lo que ocupan la barra de arriba (`--hud-top`, de arriba a su borde inferior) y la
   * de abajo con su menú abierto (`--hud-bottom`, del borde de abajo a su borde superior). La ficha, la lista y los
   * avisos se quedan entre las dos (CSS). Solo escribe si cambian.
   */
  private measureHud(): void {
    const top = this.hudHost.querySelector('.hud .top')?.getBoundingClientRect();
    const bottom = this.hudHost.querySelector('.hud .bottom')?.getBoundingClientRect();
    const t = Math.ceil(top ? top.bottom : 0);
    const b = Math.ceil(bottom && bottom.height > 0 ? window.innerHeight - bottom.top : 0);
    const key = `${t}|${b}`;
    if (key === this.hudInsets) return;
    this.hudInsets = key;
    const style = document.documentElement.style;
    style.setProperty('--hud-top', `${t}px`);
    style.setProperty('--hud-bottom', `${b}px`);
  }

  /** Lo que se dibuja bajo el cursor; si no hay nada, los fantasmas de las órdenes en red que aún no se reflejan. */
  private previewWithGhosts() {
    const p = this.input.preview();
    const ghosts = (this.sandbox as { ghosts?: readonly Command[] }).ghosts;
    return p.kind === 'none' && ghosts && ghosts.length > 0 ? ghostPreview(ghosts) : p;
  }

  /** Cursor y tarjeta sobre la criatura o el Imp propio bajo el ratón: dice qué es y qué se puede hacer con él. */
  private updateHover(): void {
    const canvas = this.renderer.canvas;
    const { state } = this.sandbox;
    const hand = this.input.handSize;
    const u = this.input.hoverUnit;
    const c = u?.kind === 'creature' ? state.creatures.find((k) => k.id === u.id) : undefined;
    const imp = u?.kind === 'imp' ? state.imps.find((k) => k.id === u.id) : undefined;
    const rulesNow = rulesOf(this.data);
    const locked = c !== undefined && isInCombat(state, rulesNow, c);
    canvas.style.cursor =
      hand > 0 ? 'copy' : locked ? 'not-allowed' : c || imp ? 'grab' : 'default';
    const mouse = this.dom.cameraInput().mouse;
    if ((!c && !imp) || !mouse) {
      this.hoverCard.style.display = 'none';
      return;
    }
    const rules = rulesOf(this.data);
    const spellTarget = this.input.tool.kind === 'spell' && !!c;
    const full = hand >= this.data.global.hand.capacity;
    const action = spellTarget
      ? 'Clic: lanzar el hechizo'
      : locked
        ? 'En combate: no se puede retirar'
        : full
          ? 'Mano llena'
          : 'Clic: recoger';
    if (c) {
      const name = rules.creatureDefs[c.type]?.name ?? c.type;
      const band = rules.bands.find((b) => b.id === c.band)?.name ?? '';
      this.hoverCard.textContent = `${name} nv ${c.level} · ${band} · ${action} · B: bofetada`;
    } else {
      const what = impActivityLabel(imp!, state.tick);
      this.hoverCard.textContent =
        imp!.loafUntil > state.tick
          ? `Imp · ${what} · B: bofetada para que vuelva al trabajo · ${action}`
          : `Imp · ${what} · ${action} · al soltarlo va a la tarea marcada más cercana`;
    }
    const r = canvas.getBoundingClientRect();
    this.hoverCard.style.display = 'block';
    this.hoverCard.style.left = `${r.left + mouse.x * r.width + 14}px`;
    this.hoverCard.style.top = `${r.top + mouse.y * r.height + 14}px`;
  }

  /** ¿Puede rendirse? (con rivales, en juego y sin eliminar; lo mismo que pide la simulación). */
  private get canSurrender(): boolean {
    const { state } = this.sandbox;
    const me = state.players.find((p) => p.id === this.me);
    return state.players.length > 1 && state.status === 'playing' && !!me && !me.eliminated;
  }

  /** Aviso del consejero cuando la Tesorería se llena. */
  private checkTreasury(): void {
    const { state } = this.sandbox;
    const player = state.players.find((p) => p.id === this.me);
    if (!player) return;
    const cap = treasuryCapacity(state, rulesOf(this.data), this.me);
    const full = cap > 0 && player.gold >= cap - 0.5;
    if (full && !this.wasFull) this.say('La Tesorería está llena: gasta oro o construye otra.');
    this.wasFull = full;
  }

  /** Criatura o Imp propio (no recogido) que se ve bajo un punto de la pantalla, el más cercano; a igual distancia, la criatura. */
  private unitAt(nx: number, ny: number): HoverUnit | null {
    let best: HoverUnit | null = null;
    let bestD = CREATURE_PICK_RADIUS;
    const test = (kind: HoverUnit['kind'], id: number, x: number, y: number, height: number) => {
      const s = worldToScreen(this.camera, x, height, y);
      const d = Math.hypot((nx - s.nx) * this.camera.aspect, ny - s.ny);
      // Los Imps están casi siempre donde se arrastra para excavar: se les pide más precisión que a las criaturas
      // para no recoger uno sin querer al empezar a marcar una pared.
      const reach = kind === 'imp' ? d * 1.35 : d;
      if (reach < bestD) {
        bestD = reach;
        best = { kind, id };
      }
    };
    const { state } = this.sandbox;
    for (const c of state.creatures)
      if (c.owner === this.me && !c.held && c.downedUntil === 0)
        test('creature', c.id, c.x, c.y, 0.35);
    for (const i of state.imps)
      if (i.owner === this.me && !i.held) test('imp', i.id, i.x, i.y, 0.3);
    return best;
  }

  /** Posición en píxeles de la ventana del centro de un tile (para pruebas de navegador y avisos en pantalla).
   * `height` es la altura a la que se mira (1 para la cara superior de un muro, ~0,1 para un suelo), como mucho la de
   * la tapa del bloque tal como se dibuja. */
  tileToScreen(x: number, y: number, height = 0.05): { x: number; y: number } {
    const r = this.renderer.canvas.getBoundingClientRect();
    // Nunca por encima de la tapa del bloque tal como se dibuja: «la cara superior de un muro» (1) de un muro
    // delantero bajado o de un suelo es su tapa real, no un punto en el aire.
    const h = Math.min(height, this.renderer.tileHeight(x, y) ?? height);
    const s = worldToScreen(this.camera, x + 0.5, h, y + 0.5);
    return { x: r.left + ((s.nx + 1) / 2) * r.width, y: r.top + ((1 - s.ny) / 2) * r.height };
  }

  /** Posición en píxeles de la ventana de una criatura (para pruebas de navegador). */
  creatureToScreen(id: number): { x: number; y: number } | null {
    const c = this.sandbox.state.creatures.find((k) => k.id === id);
    if (!c) return null;
    const r = this.renderer.canvas.getBoundingClientRect();
    const s = worldToScreen(this.camera, c.x, 0.35, c.y);
    return { x: r.left + ((s.nx + 1) / 2) * r.width, y: r.top + ((1 - s.ny) / 2) * r.height };
  }

  /** Posición en píxeles de la ventana de un Imp (para pruebas de navegador). */
  impToScreen(id: number): { x: number; y: number } | null {
    const i = this.sandbox.state.imps.find((k) => k.id === id);
    if (!i) return null;
    const r = this.renderer.canvas.getBoundingClientRect();
    const s = worldToScreen(this.camera, i.x, 0.3, i.y);
    return { x: r.left + ((s.nx + 1) / 2) * r.width, y: r.top + ((1 - s.ny) / 2) * r.height };
  }

  private onKey(key: string): void {
    this.audio.unlock();
    // Poseyendo: X (o Esc) sale; 1 o Espacio golpean; 2 en adelante, las habilidades. W A S D Q E mueven (por frame).
    if (this.possessing()) {
      const k = key.length === 1 ? key.toLowerCase() : key;
      if (k === 'x' || k === 'Escape') this.input.command({ type: 'unpossess' });
      else if (k === ' ') this.possessAct(0);
      else if (/^[1-9]$/.test(k)) this.possessAct(Number(k) - 1);
      else if (k === 'p') this.togglePause();
      else if (k === 'm') this.toggleMute();
      return;
    }
    // 1…5 sin ningún menú abierto: recupera el grupo guardado (dos veces seguidas, centra la cámara en él).
    if (!this.barMenu && isGroupSlot(key) && this.recallGroup(key)) return;
    const me = this.sandbox.state.players.find((p) => p.id === this.me);
    const rallyActive = !!me && me.rallyTile >= 0 && this.sandbox.state.tick < me.rallyUntil;
    const action = keyAction(key, this.data, { rallyActive, menu: this.barMenu });
    this.camera = applyRotateKey(this.camera, key);
    if (!action) return;
    if (action.type === 'tool') this.pickTool(action.tool);
    else if (action.type === 'menu') this.setMenu(action.menu);
    else if (action.type === 'cancel') {
      // Esc cierra los ajustes; si no, suelta la herramienta (vuelve a excavar), luego retrocede un menú de la barra y,
      // si no queda nada que cancelar, abre los ajustes.
      if (this.settingsOpen) this.closeSettings();
      else if (this.group.length > 0) this.setGroup([]);
      else if (this.selected) this.clearSelection();
      else if (this.input.tool.kind !== 'dig') this.input.setTool({ kind: 'dig' });
      else if (this.barMenu) this.setMenu(parentMenu(this.barMenu));
      else this.openSettings();
    } else if (action.type === 'center')
      this.camera = centerOnAboveHud(this.camera, this.heartTile);
    else if (action.type === 'slap') this.input.slapHovered();
    else if (action.type === 'cancelRally') this.input.cancelRally();
    else if (action.type === 'pause') this.togglePause();
    else if (action.type === 'mute') this.toggleMute();
    else if (action.type === 'cycleCreature') this.cycleCreature(action.step);
    else if (action.type === 'debug') this.debugAction(action.what);
    else if (action.type === 'speed') this.changeSpeed(action.step);
    else if (action.type === 'dock') this.toggleDock(action.dock);
  }

  /** Pliega o despliega un panel del borde (minimapa, lista o atajos) y lo recuerda. */
  private toggleDock(id: DockId): void {
    this.docks = toggleDock(this.docks, id);
    saveDocks(safeStorage(), this.docks);
    this.minimap.setCollapsed(this.docks.minimap);
    this.hudKey = '';
  }

  /**
   * Acción de la criatura poseída (hueco 0, golpe; 1+, habilidad). El golpe se ve al momento, aunque no haya nadie a
   * tiro (entonces la simulación no ataca y el brazo corta el aire); si aún se está recuperando del anterior, no.
   */
  private possessAct(slot: number): void {
    this.input.command({ type: 'possessAct', slot }, true);
    const c = this.possessing();
    if (slot === 0 && c && this.sandbox.state.tick >= c.attackReadyTick)
      this.renderer.swingNow(c.id, this.nowSeconds);
  }

  /** Criatura que posee ahora el jugador local, o undefined. */
  private possessing() {
    const me = this.sandbox.state.players.find((p) => p.id === this.me);
    if (!me?.possessId) return undefined;
    return this.sandbox.state.creatures.find((c) => c.id === me.possessId);
  }

  /** Cada frame poseyendo: manda el movimiento si cambió y suaviza la cámara en primera persona. */
  private updatePossession(dtSeconds: number): void {
    const c = this.possessing();
    if (!c) return;
    if (this.selected) this.clearSelection();
    // Mira: apagada sin nadie a tiro, encendida con alguien a tiro y roja si está delante (el golpe le da).
    const aim = crosshairOf(c, reachOf(this.sandbox.state, rulesOf(this.data), c).inReach);
    this.crosshair.style.display = 'block';
    this.crosshair.className = `crosshair ${aim}`;
    const move = possessMoveFromKeys(this.dom.heldKeys());
    if (!sameMove(move, this.lastMove)) {
      this.lastMove = move;
      this.input.command({ type: 'possessMove', ...move }, true);
    }
    // Suavizado: la simulación va a 10 ticks por segundo; la cámara sigue a su paso, sin tirones.
    const k = 1 - Math.exp(-dtSeconds * 14);
    if (this.fpId !== c.id) {
      this.fpId = c.id;
      this.fp = { x: c.x, y: c.y, facing: c.facing };
    }
    let df = c.facing - this.fp.facing;
    while (df > Math.PI) df -= 2 * Math.PI;
    while (df < -Math.PI) df += 2 * Math.PI;
    this.fp = {
      x: this.fp.x + (c.x - this.fp.x) * k,
      y: this.fp.y + (c.y - this.fp.y) * k,
      facing: this.fp.facing + df * k,
    };
  }

  /** Datos de la cámara en primera persona para la criatura poseída. */
  private firstPerson(c: { id: number; type: string }) {
    const look = lookOf(c.type);
    return {
      creatureId: c.id,
      x: this.fp.x,
      y: this.fp.y,
      eye: 0.1 * UNIT_SCALE + look.height * 0.85,
      facing: this.fp.facing,
    };
  }

  /** Cambia el grupo seleccionado (y lo que se resalta). */
  private setGroup(ids: number[]): void {
    this.group = ids;
    this.renderer.setGroup(ids);
    this.ordersKey = '';
  }

  /** Selecciona las criaturas propias cuyo punto en pantalla cae en el rectángulo arrastrado. */
  private selectInRect(a: Px, b: Px): void {
    const { state } = this.sandbox;
    const units = pruneGroup(
      state.creatures.map((c) => c.id),
      state.creatures,
      this.me,
    ).flatMap((id) => {
      const s = this.creatureToScreen(id);
      return s ? [{ id, ...s }] : [];
    });
    const ids = unitsInRect(units, screenRect(a, b));
    this.setGroup(ids);
    if (ids.length > 0 && this.selected) this.clearSelection();
    this.playSound(ids.length > 0 ? 'pickup' : 'click', 0.6);
  }

  /** Enemigo (criatura o Imp) visible bajo el punto, o la estructura enemiga atacable del tile. */
  private enemyTarget(
    nx: number,
    ny: number,
    tile: { x: number; y: number } | null,
  ): OrderTarget | null {
    const { state } = this.sandbox;
    const rules = rulesOf(this.data);
    let enemy: OrderTarget['enemy'] = null;
    let bestD = CREATURE_PICK_RADIUS;
    const test = (kind: 'creature' | 'imp', id: number, x: number, y: number, h: number) => {
      if (!canSee(state, rules, this.me, x, y)) return;
      const s = worldToScreen(this.camera, x, h, y);
      const d = Math.hypot((nx - s.nx) * this.camera.aspect, ny - s.ny);
      if (d < bestD) {
        bestD = d;
        enemy = { kind, id };
      }
    };
    for (const c of state.creatures)
      if (c.owner !== this.me && !c.held && c.hp > 0) test('creature', c.id, c.x, c.y, 0.35);
    for (const i of state.imps)
      if (i.owner !== this.me && !i.held && i.hp > 0) test('imp', i.id, i.x, i.y, 0.3);
    let structure: number | null = null;
    if (!enemy && tile) {
      const i = tile.y * state.width + tile.x;
      if (
        canSee(state, rules, this.me, tile.x + 0.5, tile.y + 0.5) &&
        attackableTile(state, rules, this.me, i)
      )
        structure = i;
    }
    return enemy || structure !== null ? { enemy, structure, tile } : null;
  }

  /** Da la orden del botón al grupo. Devuelve si había orden que dar. */
  private giveOrder(
    button: 0 | 2,
    at: { nx: number; ny: number },
    tile: { x: number; y: number } | null,
  ): boolean {
    const target = this.enemyTarget(at.nx, at.ny, tile) ?? { enemy: null, structure: null, tile };
    const cmd = orderFor(this.group, button, target);
    if (!cmd) return false;
    this.input.command(cmd);
    // Marca donde va la orden: verde al mover, roja al atacar.
    const p =
      cmd.type === 'orderMove'
        ? { x: cmd.tile.x + 0.5, y: cmd.tile.y + 0.5 }
        : this.orderPoint(cmd.target);
    if (p)
      this.particles.burst({
        x: p.x,
        y: 0.2,
        z: p.y,
        color: cmd.type === 'orderMove' ? [0.45, 1, 0.55] : [1, 0.3, 0.25],
        count: 14,
        speed: 1.4,
        up: 1.6,
        size: 0.1,
      });
    return true;
  }

  /** Punto (en tiles) del objetivo de una orden de atacar. */
  private orderPoint(t: { kind: 'creature' | 'imp' | 'structure'; id: number }) {
    const { state } = this.sandbox;
    if (t.kind === 'structure')
      return { x: (t.id % state.width) + 0.5, y: Math.floor(t.id / state.width) + 0.5 };
    const u =
      t.kind === 'creature'
        ? state.creatures.find((c) => c.id === t.id)
        : state.imps.find((i) => i.id === t.id);
    return u ? { x: u.x, y: u.y } : null;
  }

  /** Dibuja el rectángulo de selección mientras se arrastra con el clic derecho. */
  private drawSelectBox(): void {
    const p = this.rightPress;
    if (!p || !isDrag(p.start, p.cur)) {
      this.selectBox.style.display = 'none';
      return;
    }
    const r = screenRect(p.start, p.cur);
    Object.assign(this.selectBox.style, {
      display: 'block',
      left: `${r.left}px`,
      top: `${r.top}px`,
      width: `${r.right - r.left}px`,
      height: `${r.bottom - r.top}px`,
    });
  }

  /** Cada frame: el grupo pierde a las que ya no pueden recibir órdenes y la barra de órdenes dice qué hacer. */
  private updateGroup(): void {
    if (this.group.length === 0 && this.ordersKey === 'none') return;
    const kept = pruneGroup(this.group, this.sandbox.state.creatures, this.me);
    if (kept.length !== this.group.length) this.setGroup(kept);
    const key = kept.length === 0 ? 'none' : String(kept.length);
    if (key === this.ordersKey) return;
    this.ordersKey = key;
    if (kept.length === 0) {
      this.ordersBar.style.display = 'none';
      return;
    }
    const n = kept.length;
    this.ordersBar.style.display = 'flex';
    this.ordersBar.innerHTML = '';
    const text = document.createElement('span');
    text.textContent = `${n} ${n === 1 ? 'criatura seleccionada' : 'criaturas seleccionadas'} · clic izquierdo: mover · clic derecho sobre un enemigo o su sala: atacar · Mayús+1…5: guardar grupo`;
    const release = document.createElement('button');
    release.textContent = 'Soltar (Esc)';
    release.addEventListener('click', () => this.setGroup([]));
    this.ordersBar.append(text, release);
  }

  /** Guarda el grupo seleccionado en un hueco (Mayús + 1…5). */
  private saveGroup(slot: GroupSlot): void {
    if (this.possessing()) return;
    this.groups.save(slot, this.group);
    this.say(
      this.group.length > 0
        ? `Grupo ${slot} guardado (${this.group.length}). Pulsa ${slot} para volver a elegirlo.`
        : `Grupo ${slot} borrado.`,
    );
    this.ordersKey = '';
  }

  /** Recupera un grupo guardado; devuelve si había alguno. */
  private recallGroup(slot: GroupSlot): boolean {
    const { state } = this.sandbox;
    const ok = new Set(
      pruneGroup(
        state.creatures.map((c) => c.id),
        state.creatures,
        this.me,
      ),
    );
    const r = this.groups.recall(slot, this.nowSeconds, (id) => ok.has(id));
    if (!r) return false;
    this.setGroup(r.ids);
    if (this.selected) this.clearSelection();
    if (r.center) {
      const at = centroid(state.creatures.filter((c) => r.ids.includes(c.id)));
      if (at) this.camera = { ...this.camera, targetX: at.x, targetZ: at.y };
    }
    this.playSound('click', 0.6);
    return true;
  }

  /** Ids del grupo seleccionado (para pruebas de navegador). */
  get groupIds(): readonly number[] {
    return this.group;
  }

  /** Abre la ficha de una criatura o Imp propio y hace que la cámara lo siga de cerca. */
  private selectUnit(sel: UnitSelection): void {
    if (!this.selected) this.savedZoom = this.camera.zoom;
    this.selected = sel;
    this.followZoom = FOLLOW_ZOOM;
    this.hudKey = '';
  }

  /** Cierra la ficha: la cámara deja de seguir y vuelve al zoom de antes. */
  private clearSelection(): void {
    if (!this.selected) return;
    this.selected = null;
    this.camera = { ...this.camera, zoom: this.savedZoom };
    this.hudKey = '';
  }

  /** Cada frame: la cámara sigue a la unidad seleccionada; si ya no está (murió, se fue), se cierra su ficha. */
  private followSelected(dtSeconds: number): void {
    const sel = this.selected;
    if (!sel) return;
    const { state } = this.sandbox;
    const u =
      sel.kind === 'imp'
        ? state.imps.find((k) => k.id === sel.id && k.owner === this.me)
        : state.creatures.find((k) => k.id === sel.id && k.owner === this.me);
    if (!u) {
      this.clearSelection();
      return;
    }
    this.camera = followCamera(this.camera, u.x, u.y, this.followZoom, dtSeconds);
  }

  /** El HUD monta (o quita) el lienzo del retrato: se crea su motor sobre él. */
  private readonly portraitRef = (el: HTMLCanvasElement | null): void => {
    if (el && this.portrait?.canvas === el) return;
    this.portrait?.dispose();
    this.portrait = null;
    if (el) {
      try {
        this.portrait = new PortraitView(el);
      } catch {
        // Sin WebGL para un segundo lienzo: la ficha sale sin retrato.
      }
    }
  };

  /** Abre, cambia o cierra el menú de la barra de abajo. */
  private setMenu(menu: Menu | null): void {
    this.barMenu = menu;
    this.menuPage = null;
    this.hudKey = '';
  }

  /** Elige una herramienta de la barra; si ya estaba elegida, la suelta y vuelve al estado por defecto. */
  private pickTool(tool: Tool): void {
    if (sameTool(tool, this.input.tool)) return this.resetBar();
    this.input.setTool(tool);
    this.hudKey = '';
  }

  /** Estado por defecto de la barra: menú cerrado y excavar. */
  private resetBar(): void {
    this.input.setTool({ kind: 'dig' });
    this.setMenu(null);
  }

  /** Tab: la cámara salta a la siguiente criatura propia (por orden de id) y la nombra. */
  private cycleCreature(step: 1 | -1): void {
    const mine = this.sandbox.state.creatures
      .filter((c) => c.owner === this.me && !c.held)
      .sort((a, b) => a.id - b.id);
    if (mine.length === 0) return this.say('Aún no tienes criaturas.');
    const at = mine.findIndex((c) => c.id === this.lastCycledId);
    const next = mine[(at + step + mine.length * 2) % mine.length] ?? mine[0]!;
    this.lastCycledId = next.id;
    this.camera = centerOn(this.camera, { x: Math.floor(next.x), y: Math.floor(next.y) });
    const def = this.data.creatures.find((d) => d.id === next.type);
    this.say(`${def?.name ?? next.type}, nivel ${next.level}.`);
  }

  /** M: silencia o activa el sonido (se recuerda entre partidas). */
  private toggleMute(): void {
    this.audio.muted = !this.audio.muted;
    try {
      localStorage.setItem(MUTE_KEY, this.audio.muted ? '1' : '0');
    } catch {
      // Sin almacenamiento (modo privado): solo vale para esta partida.
    }
    this.say(this.audio.muted ? 'Sonido desactivado (M para activarlo).' : 'Sonido activado.');
  }

  /** Lo que se va a construir bajo el cursor (etiqueta y coste), o null si no se está eligiendo sitio para una sala. */
  private liveBuild() {
    const tool = this.input.tool;
    const preview = tool.kind === 'build' ? this.input.preview() : null;
    if (!preview || preview.kind !== 'room') return null;
    const me = this.sandbox.state.players.find((p) => p.id === this.me);
    const room = (tool as { room: string }).room;
    const tag = roomCostTag(
      this.data,
      preview.room,
      room,
      me?.gold ?? 0,
      errorMessage(preview.room.error ?? 'INVALID_TARGET'),
    );
    return { room, tag, cost: preview.room.cost };
  }

  /** Coste en vivo junto al cursor mientras se elige dónde construir una sala (también donde no se puede). */
  private updateBuildTag(): void {
    const mouse = this.dom.cameraInput().mouse;
    const live = this.liveBuild();
    if (!live || !mouse) {
      this.buildTag.style.display = 'none';
      return;
    }
    const tag = live.tag;
    const r = this.renderer.canvas.getBoundingClientRect();
    this.buildTag.textContent = tag.text;
    this.buildTag.className = `buildtag ${tag.tone}`;
    this.buildTag.style.display = 'block';
    this.buildTag.style.left = `${r.left + mouse.x * r.width + 18}px`;
    this.buildTag.style.top = `${r.top + mouse.y * r.height - 34}px`;
  }

  /** Qué se va a construir (con niveles y coste) o, con el cursor sobre una sala, su nivel. */
  private roomInfoLine(): string {
    const preview = this.input.preview();
    if (preview.kind === 'room') {
      const name =
        this.data.rooms.find((r) => r.id === (this.input.tool as { room?: string }).room)?.name ??
        '';
      return roomPreviewText(preview.room, name);
    }
    const inHand = this.input.handSize;
    if (inHand > 0)
      return `En la mano: ${inHand} · clic derecho en un tile tuyo ya reclamado para soltarlas`;
    const hover = this.input.hover;
    if (!hover) return '';
    return roomHoverText(
      this.sandbox.state,
      this.data,
      hover.y * this.sandbox.state.width + hover.x,
    );
  }

  /** Minimapa: la imagen se rehace cada tick; el recuadro de lo que se ve, cada fotograma. */
  private updateMinimap(): void {
    const { state } = this.sandbox;
    if (state.tick !== this.minimapTick) {
      this.minimapTick = state.tick;
      this.minimap.setPixels(
        // Por ahora el minimapa lo enseña todo (sin niebla); la vista del juego sí la tiene.
        minimapPixels({
          state,
          tiles: this.renderer.minimapTiles,
          me: this.me,
          visible: null,
        }),
      );
    }
    // Poseyendo: un punto que titila (rojo, blanco, azul) donde está la criatura, en vez del recuadro de la cámara.
    const possessed = this.possessing();
    this.minimap.draw(
      groundFootprint({ ...this.camera, aspect: this.renderer.aspect }),
      possessed
        ? { x: this.fp.x, y: this.fp.y, color: possessMarkerColor(performance.now() / 1000) }
        : null,
    );
  }

  /** Trampas de pruebas: F9 llena maná y suma oro; F10 muestra u oculta la niebla. Solo en partidas locales. */
  private debugAction(what: 'resources' | 'reveal'): void {
    const dbg = this.sandbox.debug;
    if (!dbg) return;
    if (what === 'resources') {
      dbg.giveResources();
      this.say('[Pruebas] Maná lleno y +5000 de oro (si caben).');
    } else {
      dbg.revealMap = !dbg.revealMap;
      this.say(
        dbg.revealMap ? '[Pruebas] Todo el mapa visible.' : '[Pruebas] Niebla de guerra activa.',
      );
    }
  }

  /** Pausa y velocidad existen solo en partidas locales: en red las manda el servidor. */
  /** Partida local (sandbox): se puede pausar y guardar. */
  private get isLocal(): boolean {
    return this.sandbox.speed !== undefined;
  }

  openSettings(): void {
    if (this.settingsOpen) return;
    this.settingsOpen = true;
    this.settingsConfirm = null;
    this.saveMessage = null;
    if (this.isLocal) {
      this.pausedBeforeMenu = this.sandbox.paused === true;
      this.sandbox.paused = true;
    }
    this.renderSettings();
  }

  closeSettings(): void {
    if (!this.settingsOpen) return;
    this.settingsOpen = false;
    if (this.isLocal) this.sandbox.paused = this.pausedBeforeMenu;
    this.renderSettings();
  }

  private renderSettings(): void {
    if (!this.settingsOpen) {
      renderUi(
        <button class="settingsbtn" title="Ajustes (Esc)" onClick={() => this.openSettings()}>
          ⚙
        </button>,
        this.settingsHost,
      );
      return;
    }
    const local = this.isLocal && this.menu.save !== undefined;
    // En red salir es rendirse: se pide confirmación siempre; en local, solo si hay algo que perder.
    const leave = (what: 'newGame' | 'menu', go?: () => void) => () => {
      if (this.settingsConfirm !== what) {
        this.settingsConfirm = what;
        return this.renderSettings();
      }
      if (!this.isLocal) this.sandbox.send({ type: 'surrender' });
      go?.();
    };
    renderUi(
      <SettingsMenu
        local={local}
        saveMessage={this.saveMessage}
        confirming={this.settingsConfirm}
        mobileSetting={this.mobileSetting}
        onToggleMobile={() => {
          this.mobileSetting = nextMobileSetting(this.mobileSetting);
          writeMobileSetting(safeStorage(), this.mobileSetting);
          applyMobileMode();
          this.renderer.resize();
          // En el teléfono, con calidad automática, va sin posproceso: se vuelve a decidir.
          this.renderer.setGraphicsQuality(this.graphics);
          this.renderSettings();
        }}
        fullscreen={fullscreenSupported(document) ? isFullscreen(document) : undefined}
        onToggleFullscreen={() => {
          // El texto se rehace con el evento `fullscreenchange` (también si se sale con Esc o el gesto del sistema).
          void toggleFullscreen(document);
        }}
        volume={this.audio.masterVolume}
        onVolume={(v) => {
          this.audio.masterVolume = v;
          writeVolume(safeStorage(), v);
          this.renderSettings();
        }}
        graphics={this.graphics}
        onCycleGraphics={() => {
          this.graphics = nextGraphics(this.graphics);
          writeGraphics(safeStorage(), this.graphics);
          this.renderer.setGraphicsQuality(this.graphics);
          this.renderSettings();
        }}
        phone={document.documentElement.classList.contains('mobile')}
        onResume={() => this.closeSettings()}
        onSave={() => {
          this.saveMessage = this.menu.save?.() ?? null;
          this.renderSettings();
        }}
        onNewGame={leave('newGame', this.menu.newGame)}
        onMainMenu={leave('menu', this.menu.mainMenu)}
        onCancelConfirm={() => {
          this.settingsConfirm = null;
          this.renderSettings();
        }}
        canSurrender={this.canSurrender}
        onSurrender={() => {
          // Rendirse pide confirmación en su propia pantalla (en local el juego está en pausa: no vale un reloj).
          if (this.settingsConfirm !== 'surrender') {
            this.settingsConfirm = 'surrender';
            return this.renderSettings();
          }
          this.sandbox.send({ type: 'surrender' });
          this.closeSettings();
        }}
      />,
      this.settingsHost,
    );
  }

  private togglePause(): void {
    if (this.sandbox.speed === undefined) return;
    this.sandbox.paused = !this.sandbox.paused;
    this.say(this.sandbox.paused ? 'Partida en pausa (P para seguir).' : 'Partida reanudada.');
  }

  private changeSpeed(step: 1 | -1): void {
    const src = this.sandbox;
    if (src.speed === undefined) return;
    const speeds = this.data.pve.speeds;
    const at = Math.max(0, speeds.indexOf(src.speed));
    src.speed = speeds[Math.min(speeds.length - 1, Math.max(0, at + step))] ?? 1;
    this.say(`Velocidad ×${src.speed}.`);
  }

  private countFps(nowMs: number): void {
    this.frames++;
    if (nowMs - this.fpsSince >= 1000) {
      this.fps = (this.frames * 1000) / (nowMs - this.fpsSince);
      this.frames = 0;
      this.fpsSince = nowMs;
    }
  }
}

/** Lo que hace el menú de ajustes fuera del juego (lo pone main.ts: guardar, otra partida, volver al menú). */
export interface GameMenuActions {
  /** Guarda la partida (solo local). Devuelve el aviso a mostrar. */
  save?: () => string;
  newGame?: () => void;
  mainMenu?: () => void;
}

/** localStorage, o null si el navegador no lo deja usar. */
function safeStorage(): Storage | null {
  try {
    return localStorage;
  } catch {
    return null;
  }
}
