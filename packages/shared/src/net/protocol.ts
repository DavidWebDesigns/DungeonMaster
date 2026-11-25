/**
 * Protocolo cliente ↔ servidor. Mensajes de Colyseus con tipos de texto y cargas planas (JSON / msgpack).
 * El cliente solo envía comandos y peticiones de lobby; el servidor responde con `ack` y envía `frame` (deltas)
 * filtrados por lo que ese jugador puede ver.
 */
import type { Command, ErrorCode, MatchResult, PlayerId } from '../sim/types';
import type { PlayerStats } from '../sim/stats';
import type { Delta } from './view';

export const MSG = {
  /** Cliente → servidor */
  ready: 'ready',
  color: 'color',
  nick: 'nick',
  start: 'start',
  /** El anfitrión cambia el tamaño del mapa o la dificultad de los bots. */
  settings: 'settings',
  cmd: 'cmd',
  /** Servidor → cliente */
  lobby: 'lobby',
  countdown: 'countdown',
  started: 'started',
  frame: 'frame',
  ack: 'ack',
  ended: 'ended',
  error: 'error',
} as const;

export interface ReadyMsg {
  ready: boolean;
}
export interface ColorMsg {
  color: number;
}
export interface NickMsg {
  nick: string;
}
export interface SettingsMsg {
  /** Uno de los mapas de global.maps. */
  mapId?: string;
  /** Dificultad de los bots que ocupan los sitios libres (id de pve.json). */
  difficulty?: string;
}
export interface CmdMsg {
  /** Número local del cliente para casar la respuesta (`ack`). */
  seq: number;
  cmd: Command;
}

export type Phase = 'lobby' | 'countdown' | 'playing' | 'ended';

export interface LobbyPlayer {
  /** Id de sesión del cliente. */
  clientId: string;
  nick: string;
  /** Índice de color (0 a 3). */
  color: number;
  ready: boolean;
  host: boolean;
  connected: boolean;
}

export interface LobbyInfo {
  code: string;
  phase: Phase;
  players: LobbyPlayer[];
  /** Mínimo de jugadores listos para empezar y máximo de la sala. */
  minPlayers: number;
  maxPlayers: number;
  /** Mapa elegido por el anfitrión (id de global.maps). */
  mapId: string;
  /** Dificultad de los bots. */
  difficulty: string;
  /** Sitios libres que ocuparán bots al empezar (0 si la sala juega sin bots). */
  botSlots: number;
}

export interface CountdownMsg {
  seconds: number;
}

/** Aviso de inicio: quién eres y quiénes juegan (ids de jugador de la partida, en el orden del lobby). */
export interface StartedMsg {
  you: PlayerId;
  players: Array<{ id: PlayerId; nick: string; color: number; bot?: boolean }>;
  /** Mapa de la partida (id de global.maps): el cliente dibuja con ese mapa. */
  mapId: string;
  /** Semilla de la partida (solo para repeticiones; el cliente no simula nada). */
  seed: number;
}

export type FrameMsg = Delta;

export type AckMsg =
  { seq: number; ok: true; accepted: number } | { seq: number; ok: false; error: ErrorCode };

export interface EndedMsg {
  result: MatchResult;
  /** Estadísticas simples para la pantalla de resultados. */
  stats: Array<{ id: PlayerId; nick: string } & PlayerStats>;
}

export interface ErrorMsg {
  message: string;
}
