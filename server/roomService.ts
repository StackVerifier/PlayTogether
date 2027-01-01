import crypto from 'node:crypto';
import { DEFAULT_PLAYER_PRESETS, MAX_PLAYERS, MIN_PLAYERS } from '../src/game/config';
import { getDefaultDictionary } from '../src/game/dictionary';
import {
  createGame,
  handleTurnTimeout,
  passTurn,
  playMove,
  shufflePlayerRack,
  swapTiles,
} from '../src/game/engine';
import type { GameState, Language, PlacedTile } from '../src/game/types';
import {
  COMMAND_ID_PATTERN,
  MAX_PLAYER_NAME_LENGTH,
  MIN_PLAYER_NAME_LENGTH,
  ROOM_ID_PATTERN,
  ROOM_STALE_TTL_MS,
  VALID_AVATAR_COLORS,
  VALID_AVATAR_ICONS,
  type ChatMessageDoc,
  type PlayerRackDoc,
  type PublicRoomSummary,
  type RoomCommand,
  type RoomDoc,
  type RoomMember,
  type RoomSnapshotResponse,
  type RoomStatus,
  type RoomVisibility,
} from '../src/shared/roomContracts';

export { ROOM_ID_PATTERN };
export type {
  ChatMessageDoc,
  PlayerRackDoc,
  PublicRoomSummary,
  RoomDoc,
  RoomMember,
  RoomSnapshotResponse,
  RoomStatus,
  RoomVisibility,
};

export interface RoomSecretDoc {
  roomId: string;
  inviteTokenHash: string;
  inviteToken: string;
  createdAt: number;
}

export interface ProcessedCommandEntry {
  version: number;
  totalScore?: number;
  processedAt: number;
}

export interface RoomEngineDoc {
  roomId: string;
  bag: GameState['bag'];
  processedCommands?: Record<string, ProcessedCommandEntry>;
  updatedAt: number;
}

export interface CallerIdentity {
  uid: string;
  displayName: string;
  avatar?: string;
  color?: string;
}

export interface RoomError extends Error {
  status: number;
  code: string;
  invalidWords?: string[];
  currentVersion?: number;
}

export interface RoomRepository {
  getRoom(roomId: string): Promise<RoomDoc | null>;
  saveRoom(room: RoomDoc): Promise<void>;
  listPublicRooms?(gameId?: string): Promise<RoomDoc[]>;
  getSecret(roomId: string): Promise<RoomSecretDoc | null>;
  saveSecret(secret: RoomSecretDoc): Promise<void>;
  getEngineState(roomId: string): Promise<RoomEngineDoc | null>;
  saveEngineState(state: RoomEngineDoc): Promise<void>;
  getPlayerRack(roomId: string, uid: string): Promise<PlayerRackDoc | null>;
  savePlayerRack(rack: PlayerRackDoc): Promise<void>;
  deletePlayerRack?(roomId: string, uid: string): Promise<void>;
  getMessage?(roomId: string, messageId: string): Promise<ChatMessageDoc | null>;
  addMessage(msg: ChatMessageDoc): Promise<void>;
  listMessages(roomId: string): Promise<ChatMessageDoc[]>;
  deleteRoomDoc?(roomId: string): Promise<void>;
  deleteRoomCompletely(roomId: string): Promise<void>;
  runInTransaction?<T>(fn: (txRepo: RoomRepository) => Promise<T>): Promise<T>;
}

const VALID_GAME_IDS = new Set(['word-game', 'chess', 'connect4', 'sudoku']);
const PLAYABLE_GAME_IDS = new Set(['word-game']);
const VALID_TIMER_VALUES = new Set([0, 60, 105, 120]);
const MAX_CHAT_MESSAGE_LENGTH = 280;
const MAX_CHAT_MESSAGES_PER_ROOM = 200;
const MAX_ROOM_TITLE_LENGTH = 60;

export function makeRoomError(
  status: number,
  code: string,
  message: string,
  extra?: { invalidWords?: string[]; currentVersion?: number },
): RoomError {
  const err = new Error(message) as RoomError;
  err.status = status;
  err.code = code;
  if (extra?.invalidWords) err.invalidWords = extra.invalidWords;
  if (extra?.currentVersion !== undefined) err.currentVersion = extra.currentVersion;
  return err;
}

export function hashInviteToken(token: string): string {
  return crypto.createHash('sha256').update(token, 'utf8').digest('hex');
}

export function generateInviteToken(): string {
  return crypto.randomBytes(24).toString('base64url');
}

export function verifyInviteTokenHash(providedToken: string, expectedHash: string): boolean {
  if (!providedToken || !expectedHash) return false;
  const providedHash = hashInviteToken(providedToken);
  const a = Buffer.from(providedHash, 'utf8');
  const b = Buffer.from(expectedHash, 'utf8');
  if (a.length !== b.length) return false;
  return crypto.timingSafeEqual(a, b);
}

function makeAvatar(name: string): string {
  const clean = name.trim();
  if (!clean) return 'OY';
  const parts = clean.split(/\s+/);
  if (parts.length >= 2) {
    return `${parts[0][0]}${parts[1][0]}`.toLocaleUpperCase('tr-TR');
  }
  return clean.slice(0, 2).toLocaleUpperCase('tr-TR');
}

function pickMemberColor(existingMembers: RoomMember[]): string {
  const used = new Set(existingMembers.map((m) => m.color));
  for (const preset of DEFAULT_PLAYER_PRESETS) {
    if (!used.has(preset.color)) return preset.color;
  }
  return DEFAULT_PLAYER_PRESETS[existingMembers.length % DEFAULT_PLAYER_PRESETS.length].color;
}

function normalizeNameWhitespace(raw: unknown): string {
  if (typeof raw !== 'string') return '';
  return raw.replace(/\s+/g, ' ').trim().slice(0, MAX_PLAYER_NAME_LENGTH).trim();
}

export function sanitizeDisplayName(raw: unknown, fallbackIndex: number): string {
  const clean = normalizeNameWhitespace(raw);
  if (!clean || clean.toLocaleLowerCase('tr-TR') === 'oyuncu') {
    return `Oyuncu ${fallbackIndex + 1}`;
  }
  return clean;
}

export function dedupeMemberName(
  desired: string,
  existingMembers: RoomMember[],
  excludeUid?: string,
): string {
  const used = new Set(
    existingMembers
      .filter((m) => m.uid !== excludeUid)
      .map((m) => m.displayName.toLocaleLowerCase('tr-TR')),
  );
  if (!used.has(desired.toLocaleLowerCase('tr-TR'))) {
    return desired;
  }
  let suffixNum = 2;
  while (suffixNum <= 99) {
    const suffix = ` (${suffixNum})`;
    const base = desired.slice(0, Math.max(1, MAX_PLAYER_NAME_LENGTH - suffix.length)).trim();
    const candidate = `${base}${suffix}`;
    if (!used.has(candidate.toLocaleLowerCase('tr-TR'))) {
      return candidate;
    }
    suffixNum += 1;
  }
  return desired.slice(0, MAX_PLAYER_NAME_LENGTH);
}

function resolveAvatar(rawAvatar: unknown, displayName: string): string {
  if (typeof rawAvatar === 'string' && VALID_AVATAR_ICONS.has(rawAvatar)) {
    return rawAvatar;
  }
  return makeAvatar(displayName);
}

function resolveColor(rawColor: unknown, existingMembers: RoomMember[]): string {
  if (typeof rawColor === 'string' && VALID_AVATAR_COLORS.has(rawColor)) {
    return rawColor;
  }
  return pickMemberColor(existingMembers);
}

function isRoomExpired(room: RoomDoc, now: number): boolean {
  return typeof room.expiresAt === 'number' && room.expiresAt > 0 && now > room.expiresAt;
}

function toPublicRoomSummary(room: RoomDoc): PublicRoomSummary {
  return {
    roomId: room.roomId,
    gameId: room.gameId,
    title: room.title,
    status: room.status,
    memberCount: room.memberIds.length,
    maxPlayers: room.maxPlayers,
    language: room.language,
    turnDurationSec: room.turnDurationSec,
    updatedAt: room.updatedAt,
  };
}

function stripGameStateForPublicRoom(state: GameState): {
  publicState: GameState;
  bagCount: number;
} {
  return {
    bagCount: state.bag.length,
    publicState: {
      ...state,
      bag: [],
      players: state.players.map((p) => ({
        ...p,
        rack: [],
      })),
    },
  };
}

async function hydrateGameState(
  tx: RoomRepository,
  room: RoomDoc,
  preloadedEngine?: RoomEngineDoc | null,
): Promise<GameState> {
  if (!room.gameState) {
    throw makeRoomError(400, 'GAME_NOT_STARTED', 'Oyun henüz başlamadı.');
  }
  const engineState = preloadedEngine !== undefined ? preloadedEngine : await tx.getEngineState(room.roomId);
  const players = await Promise.all(
    room.gameState.players.map(async (player) => {
      const rackDoc = await tx.getPlayerRack(room.roomId, player.id);
      return {
        ...player,
        rack: rackDoc ? rackDoc.rack : player.rack,
      };
    }),
  );
  return {
    ...room.gameState,
    bag: engineState ? engineState.bag : room.gameState.bag,
    players,
  };
}

async function persistGameState(
  tx: RoomRepository,
  room: RoomDoc,
  fullState: GameState,
  status: RoomStatus,
  now: number,
  options?: {
    turnStartedAt?: number | null;
    version?: number;
    processedCommands?: Record<string, ProcessedCommandEntry>;
    expiresAt?: number;
  },
): Promise<RoomDoc> {
  const { publicState, bagCount } = stripGameStateForPublicRoom(fullState);
  const nextVersion = options?.version ?? (room.version ?? 1) + 1;
  const nextTurnStartedAt =
    options?.turnStartedAt !== undefined ? options.turnStartedAt : room.turnStartedAt ?? null;
  const updated: RoomDoc = {
    ...room,
    status,
    gameState: publicState,
    bagCount,
    version: nextVersion,
    turnStartedAt: nextTurnStartedAt,
    expiresAt: options?.expiresAt ?? now + ROOM_STALE_TTL_MS,
    updatedAt: now,
  };
  await tx.saveRoom(updated);
  await tx.saveEngineState({
    roomId: room.roomId,
    bag: fullState.bag,
    ...(options?.processedCommands ? { processedCommands: options.processedCommands } : {}),
    updatedAt: now,
  });
  await Promise.all(
    fullState.players.map((p) =>
      tx.savePlayerRack({
        roomId: room.roomId,
        uid: p.id,
        rack: p.rack,
        updatedAt: now,
      }),
    ),
  );
  return updated;
}

export function createRoomService(repo: RoomRepository, nowFn: () => number = Date.now) {
  const withTx = <T>(fn: (r: RoomRepository) => Promise<T>): Promise<T> => {
    return repo.runInTransaction ? repo.runInTransaction(fn) : fn(repo);
  };

  return {
    async listPublicRooms(gameId?: string): Promise<PublicRoomSummary[]> {
      if (!repo.listPublicRooms) return [];
      const cleanGameId = typeof gameId === 'string' && gameId.trim() ? gameId.trim() : undefined;
      if (cleanGameId && !VALID_GAME_IDS.has(cleanGameId)) {
        throw makeRoomError(400, 'INVALID_GAME', 'Geçersiz oyun seçimi.');
      }
      const now = nowFn();
      const rows = await repo.listPublicRooms(cleanGameId);
      const active: PublicRoomSummary[] = [];
      const expiredIds: string[] = [];

      for (const room of rows) {
        if (room.visibility !== 'public') continue;
        if (isRoomExpired(room, now)) {
          expiredIds.push(room.roomId);
          continue;
        }
        active.push(toPublicRoomSummary(room));
      }

      if (expiredIds.length > 0) {
        await Promise.all(expiredIds.map((id) => repo.deleteRoomCompletely(id).catch(() => {})));
      }

      return active.sort((a, b) => b.updatedAt - a.updatedAt).slice(0, 50);
    },

    async createRoom(
      caller: CallerIdentity,
      input: {
        gameId: string;
        title?: string;
        visibility: unknown;
        maxPlayers?: number;
        language?: unknown;
        turnDurationSec?: number;
        displayName?: unknown;
        avatar?: unknown;
        color?: unknown;
      },
    ): Promise<{ room: RoomDoc; inviteToken: string | null }> {
      const gameId = String(input.gameId || '').trim();
      if (!VALID_GAME_IDS.has(gameId)) {
        throw makeRoomError(400, 'INVALID_GAME', 'Geçersiz oyun seçimi.');
      }
      if (!PLAYABLE_GAME_IDS.has(gameId)) {
        throw makeRoomError(
          400,
          'GAME_NOT_ACTIVE',
          'Bu oyun henüz aktif değil; şu an Kelime Oyunu odası kurabilirsiniz.',
        );
      }

      if (input.visibility !== 'public' && input.visibility !== 'private') {
        throw makeRoomError(400, 'INVALID_VISIBILITY', 'Oda gizliliği public veya private olmalıdır.');
      }
      const visibility: RoomVisibility = input.visibility;

      const maxPlayers = Number(input.maxPlayers ?? MAX_PLAYERS);
      if (!Number.isInteger(maxPlayers) || maxPlayers < MIN_PLAYERS || maxPlayers > MAX_PLAYERS) {
        throw makeRoomError(400, 'INVALID_PLAYER_COUNT', 'Oyuncu sayısı 2 ile 4 arasında olmalıdır.');
      }

      if (input.language !== undefined && input.language !== 'tr' && input.language !== 'en') {
        throw makeRoomError(400, 'INVALID_LANGUAGE', 'Dil seçimi tr veya en olmalıdır.');
      }
      const language: Language = input.language ?? 'tr';

      const turnDurationSec = Number(input.turnDurationSec ?? 105);
      if (!VALID_TIMER_VALUES.has(turnDurationSec)) {
        throw makeRoomError(400, 'INVALID_TIMER', 'Geçersiz tur süresi seçildi.');
      }

      const preferredName =
        typeof input.displayName === 'string' && input.displayName.trim()
          ? input.displayName
          : caller.displayName;
      const displayName = sanitizeDisplayName(preferredName, 0);
      const rawTitle = typeof input.title === 'string' ? input.title.trim().slice(0, MAX_ROOM_TITLE_LENGTH) : '';
      const title = rawTitle || `${displayName} Odası`.slice(0, MAX_ROOM_TITLE_LENGTH);
      const now = nowFn();
      const roomId = `r_${crypto.randomBytes(8).toString('base64url')}`;

      const hostMember: RoomMember = {
        uid: caller.uid,
        displayName,
        avatar: resolveAvatar(input.avatar ?? caller.avatar, displayName),
        color: resolveColor(input.color ?? caller.color, []),
        joinedAt: now,
      };

      const room: RoomDoc = {
        roomId,
        gameId,
        title,
        visibility,
        status: 'waiting',
        hostUid: caller.uid,
        memberIds: [caller.uid],
        members: [hostMember],
        maxPlayers,
        language,
        turnDurationSec,
        gameState: null,
        version: 1,
        turnStartedAt: null,
        bagCount: 0,
        messageCount: 0,
        expiresAt: now + ROOM_STALE_TTL_MS,
        createdAt: now,
        updatedAt: now,
      };

      const inviteToken = visibility === 'private' ? generateInviteToken() : null;
      await withTx(async (tx) => {
        await tx.saveRoom(room);
        if (inviteToken) {
          await tx.saveSecret({
            roomId,
            inviteTokenHash: hashInviteToken(inviteToken),
            inviteToken,
            createdAt: now,
          });
        }
      });

      return { room, inviteToken };
    },

    async joinRoom(
      caller: CallerIdentity,
      roomId: string,
      providedInviteToken?: unknown,
      preferredDisplayName?: unknown,
      preferredAvatar?: unknown,
      preferredColor?: unknown,
    ): Promise<{ room: RoomDoc; inviteToken: string | null }> {
      const now = nowFn();
      let expired = false;

      const result = await withTx(async (tx) => {
        const room = await tx.getRoom(roomId);
        if (!room) {
          throw makeRoomError(404, 'ROOM_NOT_FOUND', 'Oda bulunamadı veya kapatılıp silinmiş.');
        }

        if (isRoomExpired(room, now)) {
          if (tx.deleteRoomDoc) await tx.deleteRoomDoc(roomId);
          expired = true;
          return null;
        }

        const secret = room.visibility === 'private' ? await tx.getSecret(roomId) : null;

        // Already a member — allow seamless reconnect / reload
        if (room.memberIds.includes(caller.uid)) {
          return { room, inviteToken: secret?.inviteToken ?? null };
        }

        // Strict invite-link gate for private rooms (non-string values treated as missing)
        if (room.visibility === 'private') {
          const token = typeof providedInviteToken === 'string' ? providedInviteToken.trim() : '';
          if (!secret || !token || !verifyInviteTokenHash(token, secret.inviteTokenHash)) {
            throw makeRoomError(
              403,
              'INVITE_REQUIRED',
              'Bu özel odaya katılmak için geçerli bir davet linki gerekiyor.',
            );
          }
        }

        if (room.status !== 'waiting') {
          throw makeRoomError(409, 'GAME_IN_PROGRESS', 'Bu odada oyun zaten başlamış.');
        }

        if (room.memberIds.length >= room.maxPlayers) {
          throw makeRoomError(409, 'ROOM_FULL', 'Oda dolu. Başka bir odaya katılabilirsiniz.');
        }

        const rawName =
          typeof preferredDisplayName === 'string' && preferredDisplayName.trim()
            ? preferredDisplayName
            : caller.displayName;
        const displayName = dedupeMemberName(
          sanitizeDisplayName(rawName, room.members.length),
          room.members,
        );
        const newMember: RoomMember = {
          uid: caller.uid,
          displayName,
          avatar: resolveAvatar(preferredAvatar ?? caller.avatar, displayName),
          color: resolveColor(preferredColor ?? caller.color, room.members),
          joinedAt: now,
        };

        const updated: RoomDoc = {
          ...room,
          memberIds: [...room.memberIds, caller.uid],
          members: [...room.members, newMember],
          version: (room.version ?? 1) + 1,
          expiresAt: now + ROOM_STALE_TTL_MS,
          updatedAt: now,
        };

        await tx.saveRoom(updated);
        return { room: updated, inviteToken: secret?.inviteToken ?? null };
      });

      if (expired || !result) {
        await repo.deleteRoomCompletely(roomId);
        throw makeRoomError(404, 'ROOM_NOT_FOUND', 'Odanın süresi dolduğu için kapatıldı.');
      }

      return result;
    },

    async getRoomSnapshot(
      caller: CallerIdentity,
      roomId: string,
      options?: { includeMessages?: boolean },
    ): Promise<RoomSnapshotResponse> {
      const now = nowFn();
      const room = await repo.getRoom(roomId);
      if (!room) {
        throw makeRoomError(404, 'ROOM_NOT_FOUND', 'Oda bulunamadı veya kapatılıp silinmiş.');
      }
      if (isRoomExpired(room, now)) {
        await repo.deleteRoomCompletely(roomId);
        throw makeRoomError(404, 'ROOM_NOT_FOUND', 'Odanın süresi dolduğu için kapatıldı.');
      }
      if (!room.memberIds.includes(caller.uid)) {
        throw makeRoomError(403, 'NOT_A_MEMBER', 'Bu odaya erişim yetkiniz yok.');
      }

      const [rackDoc, secret, messages] = await Promise.all([
        room.status === 'waiting' ? Promise.resolve(null) : repo.getPlayerRack(roomId, caller.uid),
        room.visibility === 'private' ? repo.getSecret(roomId) : Promise.resolve(null),
        options?.includeMessages ? repo.listMessages(roomId) : Promise.resolve(undefined),
      ]);

      return {
        room,
        rack: rackDoc?.rack ?? [],
        inviteToken: secret?.inviteToken ?? null,
        serverNow: now,
        ...(messages !== undefined ? { messages } : {}),
      };
    },

    async getInvite(caller: CallerIdentity, roomId: string): Promise<{ inviteToken: string | null }> {
      const room = await repo.getRoom(roomId);
      if (!room) {
        throw makeRoomError(404, 'ROOM_NOT_FOUND', 'Oda bulunamadı.');
      }
      if (!room.memberIds.includes(caller.uid)) {
        throw makeRoomError(403, 'NOT_A_MEMBER', 'Davet linkini yalnızca oda üyeleri görebilir.');
      }
      if (room.visibility !== 'private') {
        return { inviteToken: null };
      }
      const secret = await repo.getSecret(roomId);
      return { inviteToken: secret?.inviteToken ?? null };
    },

    async leaveRoom(
      caller: CallerIdentity,
      roomId: string,
    ): Promise<{ deleted: boolean; room: RoomDoc | null }> {
      const now = nowFn();
      const result = await withTx(async (tx) => {
        const room = await tx.getRoom(roomId);
        if (!room) {
          return { deleted: true, room: null, shouldDelete: false };
        }
        if (!room.memberIds.includes(caller.uid)) {
          return { deleted: false, room, shouldDelete: false };
        }

        const nextMembers = room.members.filter((m) => m.uid !== caller.uid);
        const nextMemberIds = room.memberIds.filter((id) => id !== caller.uid);

        // No one left in the room -> delete room atomically in tx, then sweep subcollections
        if (nextMemberIds.length === 0) {
          if (tx.deleteRoomDoc) {
            await tx.deleteRoomDoc(roomId);
          }
          return { deleted: true, room: null, shouldDelete: true };
        }

        const nextHostUid =
          room.hostUid === caller.uid ? nextMembers[0].uid : room.hostUid;

        // If active player left mid-game and fewer than 2 remain, mark finished cleanly
        let nextStatus = room.status;
        if (room.status === 'playing' && nextMemberIds.length < 2) {
          nextStatus = 'finished';
        }

        const updated: RoomDoc = {
          ...room,
          hostUid: nextHostUid,
          memberIds: nextMemberIds,
          members: nextMembers,
          status: nextStatus,
          version: (room.version ?? 1) + 1,
          turnStartedAt: nextStatus === 'finished' ? null : (room.turnStartedAt ?? null),
          expiresAt: now + ROOM_STALE_TTL_MS,
          updatedAt: now,
        };
        await tx.saveRoom(updated);
        if (tx.deletePlayerRack) {
          await tx.deletePlayerRack(roomId, caller.uid);
        }
        return { deleted: false, room: updated, shouldDelete: false };
      });

      if (result.shouldDelete) {
        await repo.deleteRoomCompletely(roomId);
      }

      return { deleted: result.deleted, room: result.room };
    },

    async closeRoom(caller: CallerIdentity, roomId: string): Promise<{ deleted: true }> {
      const shouldSweep = await withTx(async (tx) => {
        const room = await tx.getRoom(roomId);
        if (!room) {
          return false;
        }
        const isHost = room.hostUid === caller.uid;
        const isMemberOnFinished = room.status === 'finished' && room.memberIds.includes(caller.uid);
        if (!isHost && !isMemberOnFinished) {
          throw makeRoomError(403, 'HOST_ONLY', 'Odayı yalnızca oda kurucusu kapatabilir.');
        }

        if (tx.deleteRoomDoc) {
          await tx.deleteRoomDoc(roomId);
        }
        return true;
      });

      if (shouldSweep) {
        await repo.deleteRoomCompletely(roomId);
      }
      return { deleted: true };
    },

    async performAction(
      caller: CallerIdentity,
      roomId: string,
      rawPayload: RoomCommand | unknown,
    ): Promise<{
      room: RoomDoc;
      invalidWords?: string[];
      message?: string;
      totalScore?: number;
      deduplicated?: boolean;
    }> {
      if (!rawPayload || typeof rawPayload !== 'object' || Array.isArray(rawPayload)) {
        throw makeRoomError(400, 'INVALID_ACTION', 'Geçersiz oyun komutu.');
      }
      const payload = rawPayload as Record<string, unknown>;
      const actionType = payload.type;

      let commandId: string | undefined;
      if (payload.commandId !== undefined && payload.commandId !== null) {
        if (typeof payload.commandId !== 'string' || !COMMAND_ID_PATTERN.test(payload.commandId)) {
          throw makeRoomError(400, 'INVALID_COMMAND_ID', 'Geçersiz komut kimliği.');
        }
        commandId = payload.commandId;
      }

      let expectedVersion: number | undefined;
      if (payload.expectedVersion !== undefined && payload.expectedVersion !== null) {
        if (
          typeof payload.expectedVersion !== 'number' ||
          !Number.isInteger(payload.expectedVersion) ||
          payload.expectedVersion < 1
        ) {
          throw makeRoomError(400, 'INVALID_VERSION', 'Geçersiz oyun sürümü.');
        }
        expectedVersion = payload.expectedVersion;
      }

      const appendCommand = (
        existing: Record<string, ProcessedCommandEntry> | undefined,
        entry: ProcessedCommandEntry,
      ): Record<string, ProcessedCommandEntry> | undefined => {
        if (!commandId) return existing;
        const merged: Record<string, ProcessedCommandEntry> = { ...(existing ?? {}), [commandId]: entry };
        const entries = Object.entries(merged);
        if (entries.length <= 50) return merged;
        entries.sort((a, b) => b[1].processedAt - a[1].processedAt);
        return Object.fromEntries(entries.slice(0, 50));
      };

      return withTx(async (tx) => {
        const room = await tx.getRoom(roomId);
        if (!room) {
          throw makeRoomError(404, 'ROOM_NOT_FOUND', 'Oda bulunamadı veya silinmiş.');
        }
        if (!room.memberIds.includes(caller.uid)) {
          throw makeRoomError(403, 'NOT_A_MEMBER', 'Bu odaya üye değilsiniz.');
        }

        const engineState = await tx.getEngineState(roomId);

        // Idempotency: repeated commandId returns success without double-applying
        if (commandId && engineState?.processedCommands?.[commandId]) {
          const cached = engineState.processedCommands[commandId];
          return {
            room,
            totalScore: cached.totalScore,
            deduplicated: true,
          };
        }

        const currentVersion = room.version ?? 1;
        if (expectedVersion !== undefined && expectedVersion !== currentVersion) {
          throw makeRoomError(
            409,
            'VERSION_CONFLICT',
            'Oyun durumu güncellendi. En son hamle yüklendi.',
            { currentVersion },
          );
        }

        const now = nowFn();
        const nextVersion = currentVersion + 1;

        if (actionType === 'start') {
          if (room.hostUid !== caller.uid) {
            throw makeRoomError(403, 'HOST_ONLY', 'Oyunu yalnızca oda kurucusu başlatabilir.');
          }
          if (room.members.length < MIN_PLAYERS) {
            throw makeRoomError(400, 'NOT_ENOUGH_PLAYERS', 'Oyunu başlatmak için en az 2 oyuncu gerekli.');
          }
          if (room.status === 'playing') {
            throw makeRoomError(409, 'ALREADY_STARTED', 'Oyun zaten devam ediyor.');
          }

          const freshState = createGame({
            gameId: room.roomId,
            language: room.language,
            turnDurationSec: room.turnDurationSec,
            players: room.members.map((m) => ({
              id: m.uid,
              name: m.displayName,
              avatar: m.avatar,
              color: m.color,
            })),
          });

          const updated = await persistGameState(tx, room, freshState, 'playing', now, {
            turnStartedAt: now,
            version: nextVersion,
            processedCommands: appendCommand(engineState?.processedCommands, {
              version: nextVersion,
              processedAt: now,
            }),
          });
          return { room: updated };
        }

        const fullState = await hydrateGameState(tx, room, engineState);
        const dict = getDefaultDictionary(fullState.language);

        if (actionType === 'shuffle') {
          const shuffled = shufflePlayerRack(fullState, caller.uid);
          const updated = await persistGameState(tx, room, shuffled, room.status, now, {
            turnStartedAt: room.turnStartedAt ?? null,
            version: nextVersion,
            processedCommands: appendCommand(engineState?.processedCommands, {
              version: nextVersion,
              processedAt: now,
            }),
          });
          return { room: updated };
        }

        if (actionType === 'timeout') {
          const baseline = room.turnStartedAt;
          const durationElapsed =
            room.turnDurationSec > 0 &&
            typeof baseline === 'number' &&
            now - baseline >= room.turnDurationSec * 1000;
          if (!durationElapsed) {
            throw makeRoomError(403, 'TIMEOUT_NOT_ELAPSED', 'Tur süresi henüz dolmadı.');
          }
          const res = handleTurnTimeout(fullState, { isConnected: true, timestamp: now });
          if (!res.ok) {
            throw makeRoomError(400, res.errorCode, res.message);
          }
          const nextStatus: RoomStatus = res.state.status === 'finished' ? 'finished' : 'playing';
          const updated = await persistGameState(tx, room, res.state, nextStatus, now, {
            turnStartedAt: nextStatus === 'finished' ? null : now,
            version: nextVersion,
            processedCommands: appendCommand(engineState?.processedCommands, {
              version: nextVersion,
              processedAt: now,
            }),
          });
          return { room: updated };
        }

        if (actionType === 'pass') {
          const res = passTurn(fullState, caller.uid, { isConnected: true, timestamp: now });
          if (!res.ok) {
            throw makeRoomError(res.errorCode === 'OUT_OF_TURN' ? 403 : 400, res.errorCode, res.message);
          }
          const nextStatus: RoomStatus = res.state.status === 'finished' ? 'finished' : 'playing';
          const updated = await persistGameState(tx, room, res.state, nextStatus, now, {
            turnStartedAt: nextStatus === 'finished' ? null : now,
            version: nextVersion,
            processedCommands: appendCommand(engineState?.processedCommands, {
              version: nextVersion,
              processedAt: now,
            }),
          });
          return { room: updated };
        }

        if (actionType === 'swap') {
          const rawTileIds = payload.tileIds;
          if (
            !Array.isArray(rawTileIds) ||
            rawTileIds.length === 0 ||
            !rawTileIds.every((id) => typeof id === 'string' && id.trim().length > 0)
          ) {
            throw makeRoomError(400, 'INVALID_PAYLOAD', 'Değiştirilecek taş seçmelisiniz.');
          }
          const res = swapTiles(fullState, caller.uid, rawTileIds as string[], {
            isConnected: true,
            timestamp: now,
          });
          if (!res.ok) {
            throw makeRoomError(res.errorCode === 'OUT_OF_TURN' ? 403 : 400, res.errorCode, res.message);
          }
          const updated = await persistGameState(tx, room, res.state, room.status, now, {
            turnStartedAt: now,
            version: nextVersion,
            processedCommands: appendCommand(engineState?.processedCommands, {
              version: nextVersion,
              processedAt: now,
            }),
          });
          return { room: updated };
        }

        if (actionType === 'play') {
          const rawPlacements = payload.placements;
          if (
            !Array.isArray(rawPlacements) ||
            rawPlacements.length === 0 ||
            !rawPlacements.every(
              (p) =>
                p &&
                typeof p === 'object' &&
                Number.isInteger((p as { row?: unknown }).row) &&
                Number.isInteger((p as { col?: unknown }).col) &&
                typeof (p as { tile?: { id?: unknown } }).tile?.id === 'string',
            )
          ) {
            throw makeRoomError(400, 'NO_TILES_PLACED', 'Tahtaya en az bir geçerli taş yerleştirmelisiniz.');
          }
          const res = playMove(fullState, caller.uid, rawPlacements as PlacedTile[], dict, {
            isConnected: true,
            timestamp: now,
          });
          if (!res.ok) {
            throw makeRoomError(
              res.errorCode === 'OUT_OF_TURN' ? 403 : 400,
              res.errorCode,
              res.message,
              { invalidWords: res.invalidWords },
            );
          }
          const nextStatus: RoomStatus = res.state.status === 'finished' ? 'finished' : 'playing';
          const totalScore = res.breakdown?.totalScore ?? 0;
          const updated = await persistGameState(tx, room, res.state, nextStatus, now, {
            turnStartedAt: nextStatus === 'finished' ? null : now,
            version: nextVersion,
            processedCommands: appendCommand(engineState?.processedCommands, {
              version: nextVersion,
              totalScore,
              processedAt: now,
            }),
          });
          return {
            room: updated,
            totalScore,
          };
        }

        throw makeRoomError(400, 'INVALID_ACTION', 'Bilinmeyen oyun hamlesi.');
      });
    },

    async sendChatMessage(
      caller: CallerIdentity,
      roomId: string,
      rawText: string,
      rawClientMessageId?: unknown,
    ): Promise<ChatMessageDoc> {
      const text = String(rawText ?? '').trim();
      if (!text) {
        throw makeRoomError(400, 'EMPTY_MESSAGE', 'Boş mesaj gönderilemez.');
      }
      if (text.length > MAX_CHAT_MESSAGE_LENGTH) {
        throw makeRoomError(
          400,
          'MESSAGE_TOO_LONG',
          `Mesaj en fazla ${MAX_CHAT_MESSAGE_LENGTH} karakter olabilir.`,
        );
      }

      let clientMessageId: string | undefined;
      if (rawClientMessageId !== undefined && rawClientMessageId !== null) {
        if (typeof rawClientMessageId !== 'string' || !COMMAND_ID_PATTERN.test(rawClientMessageId)) {
          throw makeRoomError(400, 'INVALID_COMMAND_ID', 'Geçersiz mesaj kimliği.');
        }
        clientMessageId = rawClientMessageId;
      }

      return withTx(async (tx) => {
        const room = await tx.getRoom(roomId);
        if (!room) {
          throw makeRoomError(404, 'ROOM_NOT_FOUND', 'Oda bulunamadı veya silinmiş.');
        }
        if (!room.memberIds.includes(caller.uid)) {
          throw makeRoomError(403, 'NOT_A_MEMBER', 'Mesaj göndermek için odaya katılmalısınız.');
        }

        const now = nowFn();
        const msgId = clientMessageId
          ? `msg_${crypto
              .createHash('sha256')
              .update(`${caller.uid}:${clientMessageId}`, 'utf8')
              .digest('hex')
              .slice(0, 20)}`
          : `msg_${now}_${crypto.randomBytes(4).toString('hex')}`;

        if (clientMessageId && tx.getMessage) {
          const existing = await tx.getMessage(roomId, msgId);
          if (existing) {
            return existing;
          }
        }

        const currentCount = room.messageCount ?? 0;
        if (currentCount >= MAX_CHAT_MESSAGES_PER_ROOM) {
          throw makeRoomError(429, 'CHAT_LIMIT_REACHED', 'Bu oda için sohbet mesaj sınırına ulaşıldı.');
        }

        const member = room.members.find((m) => m.uid === caller.uid);
        const msg: ChatMessageDoc = {
          id: msgId,
          roomId,
          senderUid: caller.uid,
          senderName: member?.displayName ?? sanitizeDisplayName(caller.displayName, 0),
          text,
          createdAt: now,
        };

        await tx.saveRoom({ ...room, messageCount: currentCount + 1, expiresAt: now + ROOM_STALE_TTL_MS });
        await tx.addMessage(msg);
        return msg;
      });
    },

    async updateMemberProfile(
      caller: CallerIdentity,
      roomId: string,
      input: {
        displayName?: unknown;
        avatar?: unknown;
        color?: unknown;
      },
    ): Promise<{ room: RoomDoc }> {
      const cleanName = normalizeNameWhitespace(input?.displayName);
      if (
        cleanName.length < MIN_PLAYER_NAME_LENGTH ||
        cleanName.length > MAX_PLAYER_NAME_LENGTH ||
        cleanName.toLocaleLowerCase('tr-TR') === 'oyuncu'
      ) {
        throw makeRoomError(
          400,
          'INVALID_NAME',
          `Lütfen ${MIN_PLAYER_NAME_LENGTH}–${MAX_PLAYER_NAME_LENGTH} karakter arası özel bir oyuncu adı girin.`,
        );
      }

      if (input.avatar !== undefined && input.avatar !== null) {
        if (typeof input.avatar !== 'string' || !VALID_AVATAR_ICONS.has(input.avatar)) {
          throw makeRoomError(400, 'INVALID_AVATAR', 'Geçersiz avatar seçimi.');
        }
      }

      if (input.color !== undefined && input.color !== null) {
        if (typeof input.color !== 'string' || !VALID_AVATAR_COLORS.has(input.color)) {
          throw makeRoomError(400, 'INVALID_COLOR', 'Geçersiz avatar rengi.');
        }
      }

      const now = nowFn();
      return withTx(async (tx) => {
        const room = await tx.getRoom(roomId);
        if (!room) {
          throw makeRoomError(404, 'ROOM_NOT_FOUND', 'Oda bulunamadı veya kapatılıp silinmiş.');
        }
        if (isRoomExpired(room, now)) {
          throw makeRoomError(404, 'ROOM_NOT_FOUND', 'Odanın süresi dolduğu için kapatıldı.');
        }
        if (!room.memberIds.includes(caller.uid)) {
          throw makeRoomError(403, 'NOT_A_MEMBER', 'Bu odaya üye değilsiniz.');
        }

        const dedupedName = dedupeMemberName(cleanName, room.members, caller.uid);
        const existingMember = room.members.find((m) => m.uid === caller.uid);
        const nextAvatar =
          typeof input.avatar === 'string'
            ? input.avatar
            : existingMember?.avatar && VALID_AVATAR_ICONS.has(existingMember.avatar)
              ? existingMember.avatar
              : makeAvatar(dedupedName);
        const nextColor =
          typeof input.color === 'string'
            ? input.color
            : existingMember?.color ?? pickMemberColor(room.members);

        const nextMembers = room.members.map((m) =>
          m.uid === caller.uid
            ? {
                ...m,
                displayName: dedupedName,
                avatar: nextAvatar,
                color: nextColor,
              }
            : m,
        );

        let nextGameState = room.gameState;
        if (room.gameState) {
          nextGameState = {
            ...room.gameState,
            players: room.gameState.players.map((p) =>
              p.id === caller.uid
                ? {
                    ...p,
                    name: dedupedName,
                    avatar: nextAvatar,
                    color: nextColor,
                  }
                : p,
            ),
            ...(room.gameState.startingDraw
              ? {
                  startingDraw: room.gameState.startingDraw.map((entry) =>
                    entry.playerId === caller.uid
                      ? { ...entry, playerName: dedupedName }
                      : entry,
                  ),
                }
              : {}),
          };
        }

        const updated: RoomDoc = {
          ...room,
          members: nextMembers,
          gameState: nextGameState,
          version: (room.version ?? 1) + 1,
          // Preserve turnStartedAt so editing a profile never resets the turn timer
          turnStartedAt: room.turnStartedAt ?? null,
          expiresAt: now + ROOM_STALE_TTL_MS,
          updatedAt: now,
        };

        await tx.saveRoom(updated);
        return { room: updated };
      });
    },
  };
}
