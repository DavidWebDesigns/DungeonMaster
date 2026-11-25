/**
 * Sesión de una partida en red, sin nada de Colyseus: lobby, cuenta atrás, partida, desconexiones y fin.
 * La sala de Colyseus (`MatchRoom`) solo reenvía mensajes aquí y llama a `tick()` diez veces por segundo.
 * El tiempo se cuenta en ticks (no hay relojes ocultos), así que todo se puede probar sin esperar.
 */
import {
  applyCommand,
  botOptionsFor,
  createBot,
  type Bot,
  type SettingsMsg,
  ClientKnowledge,
  computeDelta,
  countStats,
  createMatch,
  emptyPlayerStats,
  newMatchStats,
  MSG,
  step,
  type AckMsg,
  type ColorMsg,
  type CmdMsg,
  type CommandRecord,
  type CountdownMsg,
  type DataSet,
  type EndedMsg,
  type LobbyInfo,
  type LobbyPlayer,
  type MatchStats,
  type MatchState,
  type NickMsg,
  type Phase,
  type PlayerId,
  type PlayerStats,
  type ReadyMsg,
  type StartedMsg,
} from '@dm/shared';

export interface OutMessage {
  /** Id de cliente destinatario, o 'all' para todos los conectados. */
  to: string | 'all';
  type: string;
  payload: unknown;
}

export interface SessionOptions {
  code: string;
  data: DataSet;
  /** Semilla de la partida (por defecto, aleatoria). */
  seed?: () => number;
  /** Segundos de cuenta atrás (por defecto, el de global.json). */
  countdownSeconds?: number;
  maxPlayers?: number;
  /**
   * Los sitios libres (hasta el máximo de la sala) se llenan con bots al empezar. Por defecto, sí.
   * Las pruebas de dos jugadores lo apagan para que la partida acabe cuando uno se rinde.
   */
  fillWithBots?: boolean;
  /** Datos del juego con otro mapa de global.maps (null si no existe). Por defecto, solo el mapa de `data`. */
  dataForMap?: (mapId: string) => DataSet | null;
}

export interface EndedInfo {
  code: string;
  seed: number;
  players: Array<{ id: PlayerId; clientId: string; nick: string; color: number; bot?: boolean }>;
  mapId: string;
  log: CommandRecord[];
  result: NonNullable<MatchState['result']>;
  ticks: number;
}

const NICK_MAX = 16;
const COLORS = 4;

/** Nombre de jugador limpio: sin espacios sobrantes ni caracteres de control, con tope de longitud. */
export function cleanNick(raw: unknown): string {
  if (typeof raw !== 'string') return '';
  let out = '';
  for (const ch of raw) {
    const code = ch.codePointAt(0) ?? 0;
    // Fuera caracteres de control y los símbolos de etiquetas.
    if (code < 32 || code === 127 || ch === '<' || ch === '>') continue;
    out += ch;
  }
  return out.trim().slice(0, NICK_MAX);
}

interface Slot {
  clientId: string;
  nick: string;
  color: number;
  ready: boolean;
  connected: boolean;
  /** En una partida en curso: id de jugador y estado de red. */
  pid: PlayerId;
  known: ClientKnowledge | null;
  disconnectedTick: number;
  lastCommandTick: number;
  /** Mensajes que aún puede mandar (se rellena en cada tick): frena a quien inunde la sala. */
  budget: number;
  needsSnapshot: boolean;
}

/** Un bot que ocupa un sitio libre de la sala. Usa el mismo protocolo de comandos que los jugadores. */
interface BotSlot {
  pid: PlayerId;
  nick: string;
  color: number;
  bot: Bot;
}

export class MatchSession {
  readonly code: string;
  phase: Phase = 'lobby';
  state: MatchState | null = null;
  /** Estadísticas de la partida en curso, para la pantalla de resultados. */
  private stats: MatchStats = new Map();
  private readonly data: DataSet;
  private readonly maxPlayers: number;
  private readonly countdownTicks: number;
  private readonly seedFn: () => number;
  private readonly fillWithBots: boolean;
  private readonly dataForMap: (mapId: string) => DataSet | null;
  /** Ajustes del anfitrión en el lobby. */
  private mapId: string;
  private difficulty: string;
  /** Datos con el mapa de la partida en curso (los de `data` hasta que empieza). */
  private matchData: DataSet;
  private slots: Slot[] = [];
  private bots: BotSlot[] = [];
  private outbox: OutMessage[] = [];
  private countdownLeft = 0;
  private seed = 0;
  private ended: EndedInfo | null = null;

  constructor(opts: SessionOptions) {
    this.code = opts.code;
    this.data = opts.data;
    this.maxPlayers = Math.min(
      opts.maxPlayers ?? opts.data.global.players.max,
      opts.data.global.players.max,
    );
    this.countdownTicks = Math.round(
      (opts.countdownSeconds ?? opts.data.global.match.countdownSeconds) *
        opts.data.global.tickRate,
    );
    this.seedFn = opts.seed ?? (() => Math.floor(Math.random() * 0x7fffffff));
    this.fillWithBots = opts.fillWithBots ?? true;
    const base = opts.data;
    this.dataForMap = opts.dataForMap ?? ((id) => (id === base.map.id ? base : null));
    this.mapId = base.map.id;
    this.difficulty = base.pve.defaultDifficulty;
    this.matchData = base;
  }

  /* ---------------- consultas ---------------- */

  /** Mensajes pendientes de enviar (y vacía la cola). */
  drain(): OutMessage[] {
    const out = this.outbox;
    this.outbox = [];
    return out;
  }

  get lobbyInfo(): LobbyInfo {
    const connected = this.slots.filter((s) => s.connected);
    const host = connected[0]?.clientId;
    const players: LobbyPlayer[] = this.slots.map((s) => ({
      clientId: s.clientId,
      nick: s.nick,
      color: s.color,
      ready: s.ready,
      host: s.clientId === host,
      connected: s.connected,
    }));
    return {
      code: this.code,
      phase: this.phase,
      players,
      minPlayers: this.minHumans,
      maxPlayers: this.maxPlayers,
      mapId: this.mapId,
      difficulty: this.difficulty,
      botSlots: this.fillWithBots ? Math.max(0, this.maxPlayers - this.slots.length) : 0,
    };
  }

  /** Jugadores humanos necesarios para empezar: con bots basta uno (los bots completan la partida). */
  private get minHumans(): number {
    return this.fillWithBots ? 1 : this.data.global.players.min;
  }

  /** Datos de la partida terminada (semilla, registro de comandos y resultado), o null si no ha terminado. */
  get endedInfo(): EndedInfo | null {
    return this.ended;
  }

  playerIdOf(clientId: string): PlayerId | null {
    const s = this.slot(clientId);
    return s && this.phase !== 'lobby' && this.phase !== 'countdown' ? s.pid : null;
  }

  private slot(clientId: string): Slot | undefined {
    return this.slots.find((s) => s.clientId === clientId);
  }

  private say(to: string | 'all', type: string, payload: unknown): void {
    this.outbox.push({ to, type, payload });
  }

  private pushLobby(): void {
    this.say('all', MSG.lobby, this.lobbyInfo);
  }

  /* ---------------- lobby ---------------- */

  /** Entra un jugador. Devuelve un texto de error si no puede (partida empezada, sala llena). */
  join(clientId: string, nick: string): { ok: true } | { ok: false; error: string } {
    const existing = this.slot(clientId);
    if (existing) return { ok: true };
    if (this.phase !== 'lobby') return { ok: false, error: 'La partida ya empezó.' };
    if (this.slots.length >= this.maxPlayers) return { ok: false, error: 'La sala está llena.' };
    const used = new Set(this.slots.map((s) => s.color));
    const color = [...Array(COLORS).keys()].find((c) => !used.has(c)) ?? 0;
    this.slots.push({
      clientId,
      nick: cleanNick(nick) || `Jugador ${this.slots.length + 1}`,
      color,
      ready: false,
      connected: true,
      pid: 0,
      known: null,
      disconnectedTick: 0,
      lastCommandTick: 0,
      budget: this.data.global.connection.maxMessagesPerSecond,
      needsSnapshot: false,
    });
    this.pushLobby();
    return { ok: true };
  }

  /** Un jugador se va para siempre (o cierra la pestaña en el lobby). */
  leave(clientId: string): void {
    const s = this.slot(clientId);
    if (!s) return;
    if (this.phase === 'lobby' || this.phase === 'countdown') {
      this.slots = this.slots.filter((k) => k.clientId !== clientId);
      if (this.phase === 'countdown' && this.slots.length < this.minHumans) this.backToLobby();
      this.pushLobby();
    } else {
      // En partida, irse es rendirse.
      this.surrenderSlot(s);
      s.connected = false;
    }
  }

  private backToLobby(): void {
    this.phase = 'lobby';
    for (const s of this.slots) s.ready = false;
  }

  /** Se perdió la conexión: en el lobby deja su sitio libre; en partida empieza el plazo de reconexión. */
  disconnect(clientId: string): void {
    const s = this.slot(clientId);
    if (!s) return;
    if (this.phase === 'lobby' || this.phase === 'countdown') {
      this.leave(clientId);
      return;
    }
    s.connected = false;
    s.disconnectedTick = this.state?.tick ?? 0;
  }

  /** El jugador vuelve: recibe de nuevo su identidad y una instantánea de lo que ve. */
  reconnect(clientId: string): boolean {
    const s = this.slot(clientId);
    if (!s || this.phase === 'lobby' || this.phase === 'countdown') return false;
    if (this.state?.players.find((p) => p.id === s.pid)?.eliminated) return false;
    s.connected = true;
    s.known = new ClientKnowledge(this.state!.width * this.state!.height);
    s.needsSnapshot = true;
    this.say(clientId, MSG.started, this.startedFor(s));
    return true;
  }

  private startedFor(s: Slot): StartedMsg {
    return {
      you: s.pid,
      seed: this.seed,
      mapId: this.mapId,
      players: [
        ...this.slots.map((k) => ({ id: k.pid, nick: k.nick, color: k.color })),
        ...this.bots.map((b) => ({ id: b.pid, nick: b.nick, color: b.color, bot: true })),
      ],
    };
  }

  /* ---------------- mensajes de los clientes ---------------- */

  handle(clientId: string, type: string, payload: unknown): void {
    const s = this.slot(clientId);
    if (!s) return;
    // Presupuesto de mensajes: pasado el límite se descartan sin responder (responder también sería inundar).
    if (s.budget < 1) return;
    s.budget--;
    switch (type) {
      case MSG.ready: {
        if (this.phase !== 'lobby') return;
        s.ready = (payload as ReadyMsg | undefined)?.ready === true;
        this.pushLobby();
        return;
      }
      case MSG.color: {
        if (this.phase !== 'lobby') return;
        const c = (payload as ColorMsg | undefined)?.color;
        if (!Number.isInteger(c) || (c as number) < 0 || (c as number) >= COLORS)
          return this.say(clientId, MSG.error, { message: 'Color no válido.' });
        if (this.slots.some((k) => k !== s && k.color === c))
          return this.say(clientId, MSG.error, { message: 'Ese color ya está cogido.' });
        s.color = c as number;
        this.pushLobby();
        return;
      }
      case MSG.nick: {
        if (this.phase !== 'lobby') return;
        const n = cleanNick((payload as NickMsg | undefined)?.nick);
        if (n) s.nick = n;
        this.pushLobby();
        return;
      }
      case MSG.settings:
        return this.settings(s, payload as SettingsMsg | undefined);
      case MSG.start:
        return this.tryStart(s);
      case MSG.cmd:
        return this.command(s, payload as CmdMsg);
      default:
        return;
    }
  }

  /** El anfitrión elige mapa y dificultad de los bots (solo en el lobby). */
  private settings(s: Slot, msg: SettingsMsg | undefined): void {
    if (this.phase !== 'lobby' || !msg || typeof msg !== 'object') return;
    if (this.slots.find((k) => k.connected) !== s)
      return this.say(s.clientId, MSG.error, { message: 'Solo el anfitrión cambia los ajustes.' });
    if (msg.mapId !== undefined) {
      if (typeof msg.mapId !== 'string' || !this.dataForMap(msg.mapId))
        return this.say(s.clientId, MSG.error, { message: 'Ese mapa no existe.' });
      this.mapId = msg.mapId;
    }
    if (msg.difficulty !== undefined) {
      if (typeof msg.difficulty !== 'string' || !botOptionsFor(this.data, msg.difficulty))
        return this.say(s.clientId, MSG.error, { message: 'Esa dificultad no existe.' });
      this.difficulty = msg.difficulty;
    }
    this.pushLobby();
  }

  private tryStart(s: Slot): void {
    if (this.phase !== 'lobby') return;
    const host = this.slots.find((k) => k.connected);
    if (host !== s)
      return this.say(s.clientId, MSG.error, { message: 'Solo el anfitrión puede empezar.' });
    if (this.slots.length < this.minHumans) {
      return this.say(s.clientId, MSG.error, {
        message: `Hacen falta al menos ${this.minHumans} jugadores.`,
      });
    }
    // El anfitrión cuenta como listo al pulsar empezar; los demás deben haberlo marcado.
    s.ready = true;
    if (!this.slots.every((k) => k.ready)) {
      s.ready = false;
      return this.say(s.clientId, MSG.error, {
        message: 'Todos los jugadores deben estar listos.',
      });
    }
    this.phase = 'countdown';
    this.countdownLeft = this.countdownTicks;
    this.pushLobby();
    this.say('all', MSG.countdown, {
      seconds: Math.ceil(this.countdownTicks / this.data.global.tickRate),
    } satisfies CountdownMsg);
  }

  private command(s: Slot, msg: CmdMsg): void {
    if (this.phase !== 'playing' || !this.state) return;
    if (!msg || typeof msg !== 'object' || !Number.isInteger(msg.seq)) return;
    s.lastCommandTick = this.state.tick;
    const res = applyCommand(this.state, this.matchData, s.pid, msg.cmd);
    const ack: AckMsg = res.ok
      ? { seq: msg.seq, ok: true, accepted: res.accepted }
      : { seq: msg.seq, ok: false, error: res.error };
    this.say(s.clientId, MSG.ack, ack);
  }

  /* ---------------- el reloj ---------------- */

  /** Cada tick devuelve a cada jugador su parte del presupuesto de mensajes por segundo (con tope de un segundo). */
  private refillBudgets(): void {
    const c = this.data.global.connection;
    const perTick = c.maxMessagesPerSecond / this.data.global.tickRate;
    for (const s of this.slots) s.budget = Math.min(c.maxMessagesPerSecond, s.budget + perTick);
  }

  /** Avanza un tick (100 ms). */
  tick(): void {
    this.refillBudgets();
    if (this.phase === 'countdown') return this.tickCountdown();
    if (this.phase !== 'playing' || !this.state) return;
    const state = this.state;
    const data = this.matchData;
    // Los bots piensan antes del tick, igual que en el modo PvE local.
    for (const b of this.bots)
      if (!state.players.find((p) => p.id === b.pid)?.eliminated)
        for (const cmd of b.bot.act(state, data)) applyCommand(state, data, b.pid, cmd);
    const events = step(state, data);
    countStats(this.stats, events);
    this.checkNetwork(state);

    for (const s of this.slots) {
      if (!s.connected || !s.known) continue;
      const delta = computeDelta(state, data, s.pid, s.known, events);
      s.needsSnapshot = false;
      this.say(s.clientId, MSG.frame, delta);
    }
    if (state.status !== 'ended' && this.bots.length > 0) this.endIfOnlyBotsLeft(state);
    if (state.status === 'ended' && state.result) this.finish(state);
  }

  /** Si ya no queda ningún humano en pie, la partida termina: ganan los bots que siguen vivos. */
  private endIfOnlyBotsLeft(state: MatchState): void {
    const alive = state.players.filter((p) => !p.eliminated);
    if (alive.some((p) => this.slots.some((s) => s.pid === p.id))) return;
    state.status = 'ended';
    state.result = { winners: alive.map((p) => p.id), reason: 'lastStanding', tick: state.tick };
  }

  private tickCountdown(): void {
    const rate = this.data.global.tickRate;
    this.countdownLeft--;
    if (this.countdownLeft > 0) {
      if (this.countdownLeft % rate === 0)
        this.say('all', MSG.countdown, {
          seconds: this.countdownLeft / rate,
        } satisfies CountdownMsg);
      return;
    }
    this.begin();
  }

  private begin(): void {
    this.seed = this.seedFn();
    // Los ids de jugador salen del orden del lobby (1, 2, ...); la semilla reparte las esquinas.
    this.slots.forEach((s, n) => {
      s.pid = n + 1;
    });
    this.matchData = this.dataForMap(this.mapId) ?? this.data;
    const data = this.matchData;
    // Los bots ocupan los sitios libres con los ids siguientes y los colores que nadie eligió.
    this.bots = [];
    if (this.fillWithBots) {
      const used = new Set(this.slots.map((s) => s.color));
      const free = [...Array(COLORS).keys()].filter((c) => !used.has(c));
      const options = botOptionsFor(data, this.difficulty) ?? {};
      const name = data.pve.difficulties.find((d) => d.id === this.difficulty)?.name ?? '';
      for (let pid = this.slots.length + 1; pid <= this.maxPlayers; pid++)
        this.bots.push({
          pid,
          nick: `Bot ${pid - this.slots.length} (${name})`,
          color: free.shift() ?? 0,
          bot: createBot(pid, this.seed * 7919 + pid * 104729, options),
        });
    }
    const playerCount = this.slots.length + this.bots.length;
    this.state = createMatch({ playerCount }, data, this.seed);
    this.phase = 'playing';
    this.stats = newMatchStats([...this.slots.map((s) => s.pid), ...this.bots.map((b) => b.pid)]);
    for (const s of this.slots) {
      s.known = new ClientKnowledge(this.state.width * this.state.height);
      s.needsSnapshot = true;
      s.lastCommandTick = 0;
      this.say(s.clientId, MSG.started, this.startedFor(s));
    }
  }

  /** 120 s sin conexión o 5 min sin dar órdenes cuentan como rendición. */
  private checkNetwork(state: MatchState): void {
    const g = this.data.global;
    const reconnectTicks = Math.round(g.connection.reconnectSeconds * g.tickRate);
    const idleTicks = Math.round(g.connection.inactivitySurrenderSeconds * g.tickRate);
    for (const s of this.slots) {
      const p = state.players.find((k) => k.id === s.pid);
      if (!p || p.eliminated) continue;
      if (!s.connected && state.tick - s.disconnectedTick >= reconnectTicks) this.surrenderSlot(s);
      else if (s.connected && state.tick - s.lastCommandTick >= idleTicks) this.surrenderSlot(s);
    }
  }

  private surrenderSlot(s: Slot): void {
    if (!this.state || this.state.status === 'ended') return;
    const p = this.state.players.find((k) => k.id === s.pid);
    if (!p || p.eliminated) return;
    applyCommand(this.state, this.data, s.pid, { type: 'surrender' });
  }

  private finish(state: MatchState): void {
    this.phase = 'ended';
    const result = state.result!;
    this.ended = {
      code: this.code,
      seed: this.seed,
      players: [
        ...this.slots.map((s) => ({
          id: s.pid,
          clientId: s.clientId,
          nick: s.nick,
          color: s.color,
        })),
        ...this.bots.map((b) => ({
          id: b.pid,
          clientId: '',
          nick: b.nick,
          color: b.color,
          bot: true,
        })),
      ],
      mapId: this.mapId,
      log: state.log,
      result,
      ticks: state.tick,
    };
    const msg: EndedMsg = {
      result,
      stats: [...this.slots, ...this.bots].map((s) => ({
        id: s.pid,
        nick: s.nick,
        ...roundedStats(this.stats.get(s.pid) ?? emptyPlayerStats()),
      })),
    };
    this.say('all', MSG.ended, msg);
    this.pushLobby();
  }
}

function roundedStats(s: PlayerStats) {
  return { ...s, goldMined: Math.round(s.goldMined), heartDamage: Math.round(s.heartDamage) };
}
