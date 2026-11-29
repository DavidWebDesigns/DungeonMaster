import type { Tool } from '../input/inputModel';
import type { EndStatsRow } from './endStats';
import type { HudModel } from './hudModel';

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
}

/** Pestañas de la lista de la derecha. */
export type ListTab = 'creatures' | 'imps';

const fmt = (n: number) => n.toLocaleString('es');

function Bar(props: {
  value: number;
  max: number;
  kind: 'gold' | 'mana';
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
}: HudProps) {
  return (
    <div class="hud">
      <div class="top">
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
          label={`Maná ${fmt(model.mana)} (+${model.manaRegen.toFixed(1)}/s)`}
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
            Cerditos {model.piglets.count}/{model.piglets.cap}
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

      {infoLine && <div class="infoline">{infoLine}</div>}
      <div class="notices">
        {model.notices.map((text, i) => (
          <div key={`${i}-${text}`} class="notice">
            {text}
          </div>
        ))}
      </div>

      {(model.creatures.length > 0 || model.impList.length > 0) && (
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
                    Imp <small>{i.carry > 0 ? `${fmt(i.carry)} de oro` : ''}</small>
                  </span>
                  <span class="cact">{i.activity}</span>
                  <span class="hpbar">
                    <span class="hpfill" style={{ width: `${Math.round(i.hpFraction * 100)}%` }} />
                  </span>
                </button>
                <button class="locate" title="Ver en el mapa" onClick={() => onLocateImp?.(i.id)}>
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
                  title="Ver en el mapa"
                  onClick={() => onLocateCreature?.(c.id)}
                >
                  ⌖
                </button>
              </div>
            ))}
        </div>
      )}

      <div class="bottom">
        <div class="panel tools">
          {model.tools.map((t) => (
            <button
              key={t.id}
              class={`btn${t.active ? ' active' : ''}${t.locked ? ' locked' : ''}`}
              title={t.hint}
              onClick={() => onTool(t.tool)}
            >
              <span class="name">{t.label}</span>
              <kbd>{t.hotkey}</kbd>
            </button>
          ))}
        </div>

        <div class="panel rooms">
          {model.rooms.map((r) => (
            <button
              key={r.id}
              class={`btn${r.active ? ' active' : ''}${r.available ? '' : ' locked'}${r.affordable ? '' : ' poor'}`}
              title={
                r.available
                  ? `${r.name}: ${fmt(r.costPerTile)} de oro el primer tile, +${r.growthPercent} % por cada tile más de la misma sala. Hasta ${r.maxTiles} tiles conectados por sala (nivel ${r.maxTiles}); el siguiente abre otra sala.`
                  : `Requiere: ${r.requires}`
              }
              onClick={() => onTool({ kind: 'build', room: r.id })}
            >
              <span class="name">{r.name}</span>
              {r.available && liveCost?.room === r.id ? (
                <span
                  class={`cost live ${liveCost.tone}`}
                  title="Coste de lo que vas a colocar bajo el cursor"
                >
                  ▸ {fmt(liveCost.cost)}
                </span>
              ) : (
                <span class="cost">{r.available ? fmt(r.minCost) : `🔒 ${r.requires}`}</span>
              )}
              <kbd>{r.hotkey}</kbd>
            </button>
          ))}
        </div>

        <div class="panel traps">
          {model.traps.map((t) => (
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
              <span class="cost">{t.available ? t.cost : `🔒 ${t.requires}`}</span>
              <kbd>{t.hotkey}</kbd>
            </button>
          ))}
        </div>

        <div class="panel doors">
          {model.doors.map((t) => (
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
              <span class="cost">{t.available ? t.cost : `🔒 ${t.requires}`}</span>
              <kbd>{t.hotkey}</kbd>
            </button>
          ))}
        </div>

        <div class="panel spells">
          {model.spells.map((sp) => (
            <button
              key={sp.id}
              class={`btn${sp.active ? ' active' : ''}${sp.affordable ? '' : ' poor'}`}
              title={sp.hint}
              onClick={() => onTool({ kind: 'spell', spell: sp.id })}
            >
              <span class="name">{sp.name}</span>
              <span class="cost">
                {sp.cooldownLeft > 0 ? `${sp.cooldownLeft.toFixed(1)} s` : `${sp.cost} maná`}
              </span>
              <kbd>{sp.hotkey}</kbd>
            </button>
          ))}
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

      <div class="help">
        WASD o ratón en el borde: mover · Rueda: zoom · Z / X: girar · Espacio: ir al Corazón · Esc
        o clic derecho: volver a excavar
      </div>
    </div>
  );
}
