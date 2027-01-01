import type { GameState, Language, PlacedTile, Tile } from '../game/types';

export const CONTRACT_VERSION = 1;
export const ROOM_ID_PATTERN = /^[a-zA-Z0-9_-]{1,64}$/;
export const COMMAND_ID_PATTERN = /^[a-zA-Z0-9_-]{8,128}$/;
export const ROOM_STALE_TTL_MS = 2 * 60 * 60 * 1000;

export type RoomVisibility = 'public' | 'private';
export type RoomStatus = 'waiting' | 'playing' | 'finished';

export interface RoomMember {
  uid: string;
  displayName: string;
  avatar: string;
  color: string;
  joinedAt: number;
}

export interface RoomDoc {
  roomId: string;
  gameId: string;
  title: string;
  visibility: RoomVisibility;
  status: RoomStatus;
  hostUid: string;
  memberIds: string[];
  members: RoomMember[];
  maxPlayers: number;
  language: Language;
  turnDurationSec: number;
  gameState: GameState | null;
  version: number;
  turnStartedAt: number | null;
  bagCount: number;
  messageCount: number;
  expiresAt?: number;
  createdAt: number;
  updatedAt: number;
}

export interface PublicRoomSummary {
  roomId: string;
  gameId: string;
  title: string;
  status: RoomStatus;
  memberCount: number;
  maxPlayers: number;
  language: Language;
  turnDurationSec: number;
  updatedAt: number;
}

export interface PlayerRackDoc {
  roomId: string;
  uid: string;
  rack: Tile[];
  updatedAt: number;
}

export interface ChatMessageDoc {
  id: string;
  roomId: string;
  senderUid: string;
  senderName: string;
  text: string;
  createdAt: number;
}

export interface RoomCommandMeta {
  commandId?: string;
  expectedVersion?: number;
}

export type RoomCommand = RoomCommandMeta &
  (
    | { type: 'start' }
    | { type: 'play'; placements: PlacedTile[] }
    | { type: 'pass' }
    | { type: 'swap'; tileIds: string[] }
    | { type: 'shuffle' }
    | { type: 'timeout' }
  );

export interface CreateRoomRequest {
  gameId: string;
  title?: string;
  visibility: RoomVisibility;
  maxPlayers: number;
  language?: Language;
  turnDurationSec?: number;
  displayName?: string;
}

export interface CreateRoomResponse {
  room: RoomDoc;
  inviteToken: string | null;
}

export interface JoinRoomRequest {
  inviteToken?: string | null;
  displayName?: string;
}

export interface JoinRoomResponse {
  room: RoomDoc;
  inviteToken: string | null;
}

export interface RoomActionResponse {
  room: RoomDoc;
  totalScore?: number;
  deduplicated?: boolean;
  currentVersion?: number;
}

export interface RoomSnapshotResponse {
  room: RoomDoc;
  rack: Tile[];
  inviteToken: string | null;
  serverNow: number;
  messages?: ChatMessageDoc[];
}

export interface GuestSessionResponse {
  uid: string;
  displayName: string;
  token: string;
  expiresAt: number;
}

export interface HealthResponse {
  ok: true;
  serverTime: number;
  contractVersion: number;
}

export interface RoomErrorPayload {
  code: string;
  message: string;
  invalidWords?: string[];
  currentVersion?: number;
}

/**
 * Parses either a full invite URL (https://.../?room=r_xxx&invite=yyy),
 * a query string (?room=r_xxx&invite=yyy), or a bare room code (r_xxx).
 */
export function parseInviteInput(
  raw: string,
): { roomId: string; inviteToken: string | null } | null {
  const trimmed = raw.trim();
  if (!trimmed) return null;

  // Bare room code
  if (!trimmed.includes('?') && !trimmed.includes('/') && !trimmed.includes('=')) {
    return ROOM_ID_PATTERN.test(trimmed) ? { roomId: trimmed, inviteToken: null } : null;
  }

  try {
    let search = '';
    if (trimmed.startsWith('http://') || trimmed.startsWith('https://')) {
      search = new URL(trimmed).search;
    } else if (trimmed.includes('?')) {
      search = trimmed.slice(trimmed.indexOf('?'));
    } else {
      search = `?${trimmed}`;
    }

    const params = new URLSearchParams(search);
    const roomId = params.get('room')?.trim() ?? '';
    if (!ROOM_ID_PATTERN.test(roomId)) return null;

    const inviteToken = params.get('invite')?.trim() || null;
    return { roomId, inviteToken };
  } catch {
    return null;
  }
}
