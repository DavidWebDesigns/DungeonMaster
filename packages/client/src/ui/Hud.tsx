import { cloneElement, type VNode } from 'preact';
import type { Tool } from '../input/inputModel';
import { CATEGORY_KEYS, parentMenu, type Menu } from '../input/keymap';
import type { EndStatsRow } from './endStats';
import type { HudModel } from './hudModel';
import type { UnitPanelModel } from './unitPanel';
import type { PossessionModel } from './possessionModel';

export interface HudProps {
  model: HudModel;
  onTool(tool: Tool): void;
  /** Clic en una criatura de la lista: la recoge (pasa a la mano; se suelta con clic derecho en suelo propio). */
  onPickCreature?(id: number): void;
  /** Botón de mira de una criatura de la lista: centra la cámara en ella. */
  onLocateCreature?(id: number): void;
  /** Pestaña visible de la lista de la derecha: criaturas o Imps. */
  listTab?: ListTab;
  /** Cambió de pestaña en la lista. */
  onListTab?(tab: ListTab): void;
  /** Clic en un Imp de la lista: lo recoge (se suelta con clic derecho en suelo propio). */
  onPickImp?(id: number): void;
  /** Botón de mira de un Imp de la lista: centra la cámara en él. */
  onLocateImp?(id: number): void;
  /** Pulsó "Cancelar llamada": las criaturas dejan de acudir y siguen con lo que hacían. */
  onCancelRally?(): void;
  /** Pulsó el botón de rendirse (el juego pide confirmación). */
  onSurrender?(): void;
  /** Pulsó "Jugar de nuevo" en la pantalla final. */
  onRestart?(): void;
  /** Estadísticas de fin de partida (en red). */
  endStats?: EndStatsRow[];
  /** El botón de rendirse espera confirmación. */
  surrenderArmed?: boolean;
  /** Indicador de pausa o velocidad (solo en partidas locales). */
  speedLabel?: string;
  /** Línea de información de salas: lo que se va a construir o la sala bajo el cursor. */
  infoLine?: string;
  /** Coste en vivo de lo que se va a construir bajo el cursor: el botón de esa sala lo enseña en vez del precio base. */
  liveCost?: { room: string; cost: number; tone: 'ok' | 'poor' } | null;
  /** Menú abierto en la barra de abajo (null: solo las categorías). */
  menu?: Menu | null;
  /** Abrió, cambió o cerró un menú (clic en una categoría, en un grupo o en volver). */
  onMenu?(menu: Menu | null): void;
  /** Página de la franja del menú elegida con las flechas (null: la de la opción activa). */
  menuPage?: number | null;
  /** Pulsó una flecha de la franja del menú. */
  onMenuPage?(page: number): void;
  /** Vuelve al estado por defecto: menú cerrado y herramienta de excavar (pulsar otra vez la categoría abierta). */
  onReset?(): void;
  /** Panel de la criatura o el Imp seleccionado (con la cámara siguiéndolo), o null. */
  unit?: UnitPanelModel | null;
  /** Cerró el panel (deja de seguirlo). */
  onCloseUnit?(): void;
  /** Lienzo del retrato: el juego dibuja en él (se llama al montarlo y con null al quitarlo). */
  portraitRef?(el: HTMLCanvasElement | null): void;
  /** Poseer a la criatura de la ficha (botón de la ficha). */
  onPossess?(id: number): void;
  /** Posesión en marcha: su ficha y su barra de habilidades (y se esconde lo demás), o null. */
  possession?: PossessionModel | null;
  /** Clic en una habilidad de la barra de la posesión. */
  onPossessAct?(slot: number): void;
  /** Botón de salir de la posesión. */
  onUnpossess?(): void;
}

/** Barra de la posesión: golpe y habilidades con su tecla y su recarga, y cómo moverse y salir. */
function PossessBar(props: {
  model: PossessionModel;
  onAct?: (slot: number) => void;
  onExit?: () => void;
}) {
  return (
    <div class="possess-bar panel">
      <div class="possess-skills">
        {props.model.abilities.map((a) => {
          const pct =
            a.cooldownTotal > 0 ? Math.min(100, (a.cooldownLeft / a.cooldownTotal) * 100) : 0;
          return (
            <button
              key={a.slot}
              class={`btn skill${a.cooldownLeft > 0 ? ' cooling' : ''}`}
              onClick={() => props.onAct?.(a.slot)}
            >
              <span class="skill-cd" style={{ height: `${pct}%` }} />
              <span class="name">{a.name}</span>
              <span class="cost">
                {a.cooldownLeft > 0 ? `${a.cooldownLeft.toFixed(1)} s` : 'Lista'}
              </span>
              <kbd>{a.key}</kbd>
            </button>
          );
        })}
        <button class="btn skill exit" onClick={() => props.onExit?.()}>
          <span class="name">Salir</span>
          <span class="cost">X</span>
        </button>
      </div>
      <div class="possess-help">
        W S: avanzar · A D: girar · Q E: de lado · 1 o clic: golpe · 2…: habilidades · X: salir
      </div>
    </div>
  );
}

/** Barra fina con texto encima (vida, experiencia, ánimo) del panel de unidad. */
function StatBar(props: { label: string; value: number; max: number; kind: string; text: string }) {
  const pct = props.max > 0 ? Math.max(0, Math.min(100, (props.value / props.max) * 100)) : 100;
  return (
    <div class={`unit-bar ${props.kind}`}>
      <span class="unit-bar-label">{props.label}</span>
      <span class="unit-bar-track">
        <span class="unit-bar-fill" style={{ width: `${pct}%` }} />
        <span class="unit-bar-text">{props.text}</span>
      </span>
    </div>
  );
}

/** Panel de la unidad seleccionada: retrato animado, nivel, vida, experiencia, ánimo, acción y estadísticas. */
function UnitPanel(props: {
  unit: UnitPanelModel;
  onClose?: () => void;
  portraitRef?: (el: HTMLCanvasElement | null) => void;
  onPossess?: (id: number) => void;
  possessing?: boolean;
}) {
  const u = props.unit;
  return (
    <div class="unit-panel panel">
      <div class="unit-head">
        <canvas class="unit-portrait" width={128} height={128} ref={props.portraitRef} />
        <div class="unit-title">
          <div class="unit-name">{u.name}</div>
          <div class="unit-level">
            Nivel {u.level}
            <small> / {u.maxLevel}</small>
          </div>
          <div class="unit-activity">{u.activity}</div>
        </div>
        {!props.possessing && (
          <button class="unit-close" title="Cerrar (Esc)" onClick={() => props.onClose?.()}>
            ×
          </button>
        )}
      </div>
      <StatBar
        label="Vida"
        kind="hp"
        value={u.hp}
        max={u.maxHp}
        text={`${fmt(u.hp)} / ${fmt(u.maxHp)}`}
      />
      <StatBar
        label="Exp."
        kind="xp"
        value={u.xpNext === null ? 1 : u.xp}
        max={u.xpNext ?? 1}
        text={u.xpNext === null ? 'Nivel máximo' : `${fmt(u.xp)} / ${fmt(u.xpNext)}`}
      />
      {u.mood && (
        <StatBar
          label="Ánimo"
          kind="mood"
          value={u.mood.value}
          max={100}
          text={`${u.mood.glyph} ${u.mood.band} (${u.mood.value})`}
        />
      )}
      {u.tags.length > 0 && (
        <div class="unit-tags">
          {u.tags.map((t) => (
            <span key={t} class="unit-tag">
              {t}
            </span>
          ))}
        </div>
      )}
      {u.kind === 'creature' && !props.possessing && props.onPossess && (
        <button class="btn possess" onClick={() => props.onPossess?.(u.id)}>
          <span class="name">Poseer</span>
        </button>
      )}
      <table class="unit-stats">
        <tbody>
          {u.stats.map(([k, v]) => (
            <tr key={k}>
              <td>{k}</td>
              <td>{v}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

/** Título de cada menú, con su ruta. */
const MENU_TITLES: Readonly<Record<Menu, string>> = {
  build: 'Construir',
  rooms: 'Construir › Salas',
  traps: 'Construir › Trampas',
  structures: 'Construir › Estructuras',
  spells: 'Hechizos',
  orders: 'Órdenes',
};

type Category = 'build' | 'spells' | 'orders';

/** Categoría de la barra a la que pertenece cada menú. */
const CATEGORY_OF: Readonly<Record<Menu, Category>> = {
  build: 'build',
  rooms: 'build',
  traps: 'build',
  structures: 'build',
  spells: 'spells',
  orders: 'orders',
};

const CATEGORIES: ReadonlyArray<readonly [Category, string, string]> = [
  ['build', 'Construir', 'Salas, trampas, muros y puertas'],
  ['spells', 'Hechizos', 'Crear Imps, Llamada a las armas, curar...'],
  ['orders', 'Órdenes', 'Excavar, reclamar, quitar marcas y vender'],
];

/** Pestañas de la lista de la derecha. */
export type ListTab = 'creatures' | 'imps';

const fmt = (n: number) => n.toLocaleString('es');

/** Clase de la lista de cada menú (la misma que tenían los paneles sueltos: rooms, traps, doors, spells, tools). */
function menuClass(menu: Menu): string {
  if (menu === 'structures') return 'doors';
  if (menu === 'orders') return 'tools';
  if (menu === 'build') return 'groups';
  return menu;
}

/** Nombre de la herramienta elegida si es de esa categoría (se ve en su botón con el menú cerrado), o null. */
function activeIn(model: HudModel, cat: Category): string | null {
  if (cat === 'build')
    return (
      model.rooms.find((r) => r.active)?.name ??
      model.traps.find((t) => t.active)?.name ??
      model.walls.find((t) => t.active)?.label ??
      model.doors.find((t) => t.active)?.name ??
      null
    );
  if (cat === 'spells') return model.spells.find((sp) => sp.active)?.name ?? null;
  return model.tools.find((t) => t.active)?.label ?? null;
}

/** Opciones que caben a la vez en la franja del menú; con más, salen flechas a los lados para pasar de página. */
export const MENU_PAGE_SIZE = 5;

/**
 * Las opciones del menú abierto, de `MENU_PAGE_SIZE` en `MENU_PAGE_SIZE`. Sin página elegida (`page` null) se ve la de la
 * opción activa. Las flechas pasan de página (dan la vuelta); las teclas siguen eligiendo cualquier opción.
 */
function menuStrip(
  page: number | null,
  onPage: ((page: number) => void) | undefined,
  items: VNode[],
): VNode {
  if (items.length <= MENU_PAGE_SIZE) return <div class="menu-items">{items}</div>;
  const pages = Math.ceil(items.length / MENU_PAGE_SIZE);
  const activeAt = items.findIndex((n) =>
    String((n.props as { class?: string }).class ?? '').includes(' active'),
  );
  const current =
    page !== null
      ? ((page % pages) + pages) % pages
      : activeAt >= 0
        ? Math.floor(activeAt / MENU_PAGE_SIZE)
        : 0;
  // Todas están en la página (para las teclas y las pruebas); las de otras páginas, ocultas.
  const shown = items.map((n, i) =>
    Math.floor(i / MENU_PAGE_SIZE) === current
      ? n
      : cloneElement(n, {
          class: `${String((n.props as { class?: string }).class ?? '')} off-page`,
        }),
  );
  return (
    <div class="menu-items paged">
      <button
        class="menu-arrow prev"
        title={`Opciones anteriores (${current + 1}/${pages})`}
        onClick={() => onPage?.((current - 1 + pages) % pages)}
      >
        ◀
      </button>
      {shown}
      <button
        class="menu-arrow next"
        title={`Más opciones (${current + 1}/${pages})`}
        onClick={() => onPage?.((current + 1) % pages)}
      >
        ▶
      </button>
    </div>
  );
}

function Bar(props: {
  value: number;
  max: number;
  kind: 'gold' | 'mana' | 'heart';
  label: string;
  title?: string;
}) {
  const pct = props.max > 0 ? Math.max(0, Math.min(100, (props.value / props.max) * 100)) : 0;
  return (
    <div class={`bar ${props.kind}`} title={props.title ?? props.label}>
      <div class="bar-fill" style={{ width: `${pct}%` }} />
      <span class="bar-text">{props.label}</span>
    </div>
  );
}

export function Hud({
  model,
  onTool,
  onPickCreature,
  onLocateCreature,
  listTab = 'creatures',
  onListTab,
  onPickImp,
  onLocateImp,
  onCancelRally,
  onSurrender,
  onRestart,
  surrenderArmed,
  endStats,
  speedLabel,
  infoLine,
  liveCost,
  menu = null,
  onMenu,
  menuPage = null,
  onMenuPage,
  onReset,
  unit = null,
  onCloseUnit,
  portraitRef,
  onPossess,
  possession = null,
  onPossessAct,
  onUnpossess,
}: HudProps) {
  return (
    <div class="hud">
      <div class="top">
        <Bar
          kind="heart"
          value={model.heartHp}
          max={model.heartMaxHp}
          label={`♥ ${fmt(model.heartHp)}`}
          title={`Corazón de la mazmorra: ${fmt(model.heartHp)} / ${fmt(model.heartMaxHp)} de vida. Si llega a 0, pierdes.`}
        />
        <Bar
          kind="gold"
          value={model.gold}
          max={model.goldCapacity}
          label={`Oro ${fmt(model.gold)} / ${fmt(model.goldCapacity)}${model.goldFull ? ' · LLENA' : ''}`}
        />
        <Bar
          kind="mana"
          value={model.mana}
          max={model.manaMax}
          label={`Maná ${fmt(model.mana)} / ${fmt(model.manaMax)} (+${model.manaRegen.toFixed(1)}/s)`}
          title={model.manaHint}
        />
        <div
          class="chip"
          title={
            model.impsLoafing > 0
              ? 'Imps. Los que holgazanean no cogen trabajo: abofetéalos (B) para despertarlos.'
              : 'Imps'
          }
        >
          Imps {model.imps}/{model.impsMax}
          {model.impsLoafing > 0 && <span class="speed"> · {model.impsLoafing} holgazanean</span>}
        </div>
        <div class={model.population.full ? 'chip full' : 'chip'} title={model.population.hint}>
          Criaturas {model.population.count}/{model.population.max}
        </div>
        {model.piglets && (
          <div class="chip" title={model.piglets.hint}>
            Comida {model.piglets.count}/{model.piglets.cap}
          </div>
        )}
        <div class="chip clock">
          {model.clock}
          {speedLabel && <span class="speed"> {speedLabel}</span>}
        </div>
        <div class="chip" title="Tiempo hasta que tus criaturas cobren">
          Pago {Math.ceil(model.payday)} s
        </div>
        {model.hand.count > 0 && (
          <div class="chip hand" title="Criaturas en tu mano: clic derecho para soltarlas">
            Mano {model.hand.count}/{model.hand.capacity}
          </div>
        )}
      </div>

      {model.canSurrender && (
        <button
          class={`surrender${surrenderArmed ? ' armed' : ''}`}
          onClick={() => onSurrender?.()}
        >
          {surrenderArmed ? '¿Seguro? Pulsa otra vez' : 'Rendirse'}
        </button>
      )}

      {model.gameOver && (
        <div class={`gameover ${model.gameOver.outcome}`}>
          <div class="gameover-card">
            <h1>{model.gameOver.title}</h1>
            <p>{model.gameOver.detail}</p>
            {endStats && endStats.length > 0 && (
              <table class="endstats">
                <thead>
                  <tr>
                    <th>Jugador</th>
                    <th>Oro minado</th>
                    <th>Atraídas</th>
                    <th>Perdidas</th>
                    <th>Daño al Corazón</th>
                  </tr>
                </thead>
                <tbody>
                  {endStats.map((p) => (
                    <tr key={p.id}>
                      <td>{p.nick}</td>
                      <td>{p.goldMined}</td>
                      <td>{p.creaturesAttracted}</td>
                      <td>{p.creaturesLost}</td>
                      <td>{p.heartDamage}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
            <button class="btn" onClick={() => onRestart?.()}>
              Jugar de nuevo
            </button>
          </div>
        </div>
      )}

      {possession ? (
        <>
          <UnitPanel unit={possession.unit} portraitRef={portraitRef} possessing />
          <PossessBar model={possession} onAct={onPossessAct} onExit={onUnpossess} />
        </>
      ) : (
        unit && (
          <UnitPanel
            unit={unit}
            onClose={onCloseUnit}
            portraitRef={portraitRef}
            onPossess={onPossess}
          />
        )
      )}

      {infoLine && <div class="infoline">{infoLine}</div>}
      <div class="notices">
        {model.notices.map((text, i) => (
          <div key={`${i}-${text}`} class="notice">
            {text}
          </div>
        ))}
      </div>

      {!possession && (model.creatures.length > 0 || model.impList.length > 0) && (
        <div class="creatures panel">
          <div class="list-tabs">
            <button
              class={`list-tab${listTab === 'creatures' ? ' active' : ''}`}
              onClick={() => onListTab?.('creatures')}
            >
              Criaturas ({model.creatures.length})
            </button>
            <button
              class={`list-tab${listTab === 'imps' ? ' active' : ''}`}
              onClick={() => onListTab?.('imps')}
            >
              Imps ({model.impList.length})
            </button>
          </div>
          {listTab === 'imps' &&
            model.impList.map((i) => (
              <div class="creature-row imp-row" key={`imp${i.id}`}>
                <button
                  class={`creature imp${i.held ? ' held' : ''}${i.loafing ? ' loafing' : ''}`}
                  disabled={i.held}
                  onClick={() => onPickImp?.(i.id)}
                  title={
                    i.held
                      ? 'Ya lo llevas en la mano'
                      : 'Clic: recogerlo (clic derecho en tu territorio: soltarlo; irá a la tarea marcada más cercana)'
                  }
                >
                  <span class="glyph">{i.loafing ? '💤' : '⛏'}</span>
                  <span class="cname">
                    Imp <small>nv {i.level}</small>{' '}
                    <small>{i.carry > 0 ? `· ${fmt(i.carry)} de oro` : ''}</small>
                  </span>
                  <span class="cact">{i.activity}</span>
                  <span class="hpbar">
                    <span class="hpfill" style={{ width: `${Math.round(i.hpFraction * 100)}%` }} />
                  </span>
                </button>
                <button
                  class="locate"
                  title="Ver su ficha y seguirlo con la cámara"
                  onClick={() => onLocateImp?.(i.id)}
                >
                  ⌖
                </button>
              </div>
            ))}
          {listTab === 'creatures' &&
            model.creatures.map((c) => (
              <div class="creature-row" key={c.id}>
                <button
                  class={`creature ${c.band}${c.held || c.inCombat || c.downedSeconds !== null ? ' held' : ''}`}
                  disabled={c.held || c.inCombat || c.downedSeconds !== null}
                  onClick={() => onPickCreature?.(c.id)}
                  title={
                    c.held
                      ? 'Ya la llevas en la mano'
                      : c.downedSeconds !== null
                        ? `Derrotada: un Imp puede llevarla a la Guarida (${Math.ceil(c.downedSeconds)} s antes de morir)`
                        : c.inCombat
                          ? 'Está en combate: no se puede retirar del mapa'
                          : `${c.bandName} · ánimo ${c.mood} · clic: recogerla (clic derecho en tu territorio: soltarla)`
                  }
                >
                  <span class="glyph">{c.glyph}</span>
                  <span class="cname">
                    {c.name} <small>nv {c.level}</small>
                  </span>
                  <span class="cact">
                    {c.activity}
                    {c.downedSeconds !== null && ` · ${Math.ceil(c.downedSeconds)} s`}
                  </span>
                  <span class="hpbar">
                    <span class="hpfill" style={{ width: `${Math.round(c.hpFraction * 100)}%` }} />
                  </span>
                </button>
                <button
                  class="locate"
                  title="Ver su ficha y seguirla con la cámara"
                  onClick={() => onLocateCreature?.(c.id)}
                >
                  ⌖
                </button>
              </div>
            ))}
        </div>
      )}

      {!possession && (
        <div class="bottom">
          {menu && (
            <div class={`panel menu ${menuClass(menu)}`}>
              {/* Cabecera mínima: un botón de volver con el nombre del menú (las teclas, en su ayuda). */}
              <div class="menu-head">
                <button
                  class="menu-back"
                  title={`Volver (Esc) · ${menu === 'build' ? '1 2 3' : '1–9 y 0'}: elegir`}
                  onClick={() => onMenu?.(parentMenu(menu))}
                >
                  ‹ <span class="menu-title">{MENU_TITLES[menu]}</span>
                </button>
              </div>
              {menuStrip(menuPage, onMenuPage, [
                ...(menu === 'build'
                  ? [
                      <button
                        key="rooms"
                        class="btn group"
                        title="Salas: donde viven, comen, entrenan y trabajan tus criaturas"
                        onClick={() => onMenu?.('rooms')}
                      >
                        <span class="name">Salas</span>
                        <span class="cost">
                          {model.rooms.filter((r) => r.available).length} disponibles
                        </span>
                        <kbd>1</kbd>
                      </button>,
                      <button
                        key="traps"
                        class="btn group"
                        title="Trampas: las construyen los Imps y se disparan solas contra los enemigos"
                        onClick={() => onMenu?.('traps')}
                      >
                        <span class="name">Trampas</span>
                        <span class="cost">
                          {model.traps.filter((t) => t.available).length} disponibles
                        </span>
                        <kbd>2</kbd>
                      </button>,
                      <button
                        key="structures"
                        class="btn group"
                        title="Estructuras: muros reforzados, puertas y barreras"
                        onClick={() => onMenu?.('structures')}
                      >
                        <span class="name">Estructuras</span>
                        <span class="cost">Muros y puertas</span>
                        <kbd>3</kbd>
                      </button>,
                    ]
                  : []),
                ...(menu === 'rooms' ? model.rooms : []).map((r) => (
                  <button
                    key={r.id}
                    class={`btn has-card${r.active ? ' active' : ''}${r.available ? '' : ' locked'}${r.affordable ? '' : ' poor'}`}
                    title={r.available ? undefined : `Requiere: ${r.requires}`}
                    onClick={() => onTool({ kind: 'build', room: r.id })}
                  >
                    <span class="room-card">
                      <span class="room-card-title">{r.name}</span>
                      <span class="room-card-cost">
                        {fmt(r.costPerTile)} de oro el primer tile, +{r.growthPercent} % cada tile
                        más
                      </span>
                      {!r.available && (
                        <span class="room-card-lock">🔒 Requiere: {r.requires}</span>
                      )}
                      <span class="room-card-list">
                        {r.benefits.map((b) => (
                          <span key={b} class="room-card-item">
                            {b}
                          </span>
                        ))}
                      </span>
                    </span>
                    <span class="name">{r.name}</span>
                    {r.available && liveCost?.room === r.id ? (
                      <span
                        class={`cost live ${liveCost.tone}`}
                        title="Coste de lo que vas a colocar bajo el cursor"
                      >
                        ▸ {fmt(liveCost.cost)}
                      </span>
                    ) : (
                      <span class="cost">{r.available ? fmt(r.minCost) : '🔒'}</span>
                    )}
                    <kbd>{r.hotkey}</kbd>
                  </button>
                )),
                ...(menu === 'traps' ? model.traps : []).map((t) => (
                  <button
                    key={t.id}
                    class={`btn${t.active ? ' active' : ''}${t.available ? '' : ' locked'}${t.affordable ? '' : ' poor'}`}
                    title={
                      t.available
                        ? `${t.name}: la construyen los Imps y se dispara sola contra los enemigos. Invisible para el rival.`
                        : `Requiere: ${t.requires}`
                    }
                    onClick={() => onTool({ kind: 'trap', trap: t.id })}
                  >
                    <span class="name">{t.name}</span>
                    <span class="cost">{t.available ? t.cost : '🔒'}</span>
                    <kbd>{t.hotkey}</kbd>
                  </button>
                )),
                ...(menu === 'structures' ? model.walls : []).map((t) => (
                  <button
                    key={t.id}
                    class={`btn${t.active ? ' active' : ''}${t.locked ? ' locked' : ''}`}
                    title={t.hint}
                    onClick={() => onTool(t.tool)}
                  >
                    <span class="name">{t.label}</span>
                    <span class="cost">Muro</span>
                    <kbd>{t.hotkey}</kbd>
                  </button>
                )),
                ...(menu === 'structures' ? model.doors : []).map((t) => (
                  <button
                    key={t.id}
                    class={`btn${t.active ? ' active' : ''}${t.available ? '' : ' locked'}${t.affordable ? '' : ' poor'}`}
                    title={
                      t.available
                        ? `${t.name}: la construyen los Imps en suelo tuyo. Tus criaturas e Imps la cruzan; los enemigos tienen que romperla.`
                        : `Requiere: ${t.requires}`
                    }
                    onClick={() => onTool({ kind: 'trap', trap: t.id })}
                  >
                    <span class="name">{t.name}</span>
                    <span class="cost">{t.available ? t.cost : '🔒'}</span>
                    <kbd>{t.hotkey}</kbd>
                  </button>
                )),
                ...(menu === 'spells' ? model.spells : []).map((sp) => (
                  <button
                    key={sp.id}
                    class={`btn${sp.active ? ' active' : ''}${sp.affordable ? '' : ' poor'}${sp.requires ? ' locked' : ''}`}
                    title={sp.requires ? `${sp.hint} Requiere: ${sp.requires}.` : sp.hint}
                    onClick={() => onTool({ kind: 'spell', spell: sp.id })}
                  >
                    <span class="name">{sp.name}</span>
                    <span class="cost">
                      {sp.requires
                        ? '🔒'
                        : sp.cooldownLeft > 0
                          ? `${sp.cooldownLeft.toFixed(1)} s`
                          : `${sp.cost} maná`}
                    </span>
                    <kbd>{sp.hotkey}</kbd>
                  </button>
                )),
                ...(menu === 'orders' ? model.tools : []).map((t) => (
                  <button
                    key={t.id}
                    class={`btn${t.active ? ' active' : ''}${t.locked ? ' locked' : ''}`}
                    title={t.hint}
                    onClick={() => onTool(t.tool)}
                  >
                    <span class="name">{t.label}</span>
                    <kbd>{t.hotkey}</kbd>
                  </button>
                )),
              ])}
            </div>
          )}

          <div class="panel categories">
            {CATEGORIES.map(([cat, label, hint]) => {
              const open = !!menu && CATEGORY_OF[menu] === cat;
              const current = activeIn(model, cat);
              return (
                <button
                  key={cat}
                  class={`btn category${open ? ' open' : ''}${current ? ' active' : ''}`}
                  title={`${hint} (${CATEGORY_KEYS[cat]})`}
                  // Pulsar la categoría abierta la cierra y vuelve al estado por defecto (excavar).
                  onClick={() => (open ? (onReset ? onReset() : onMenu?.(null)) : onMenu?.(cat))}
                >
                  <span class="name">{label}</span>
                  {current && <span class="cost current">{current}</span>}
                  <kbd>{CATEGORY_KEYS[cat]}</kbd>
                </button>
              );
            })}
            {model.rally && (
              <button
                class="btn cancel-rally"
                title="Cancela la Llamada a las armas: tus criaturas vuelven a lo que hacían"
                onClick={() => onCancelRally?.()}
              >
                <span class="name">Cancelar llamada</span>
                <span class="cost">{Math.ceil(model.rally.secondsLeft)} s</span>
                <kbd>Y</kbd>
              </button>
            )}
          </div>
        </div>
      )}

      {!possession && (
        <div class="help">
          Q construir · E hechizos · R órdenes · 1–9 y 0: elegir · WASD o ratón en el borde: mover ·
          Rueda: zoom · Z / X: girar · Espacio: Corazón · Esc o clic derecho: volver a excavar
        </div>
      )}
    </div>
  );
}
