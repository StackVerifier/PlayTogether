import crypto from 'node:crypto';
import { buildMaskedHint, evaluateGuess, pickNextRevealIndex } from '../src/draw/guessMatcher';
import {
  calculateDrawerIncrement,
  calculateGuesserPoints,
  getAutoTargetScore,
  sanitizeTargetScore,
} from '../src/draw/scoring';
import {
  DRAW_CATEGORY_LABELS,
  DRAW_REACTIONS,
  type DrawCategory,
  type DrawCreateRoomRequest,
  type DrawCreateRoomResponse,
  type DrawFeedItem,
  type DrawGuessResponse,
  type DrawJoinRoomResponse,
  type DrawOp,
  type DrawPhase,
  type DrawPlayer,
  type DrawPublicRoomSummary,
  type DrawReaction,
  type DrawRoomSettings,
  type DrawRoomView,
  type DrawSnapshotResponse,
  type DrawWordOption,
} from '../src/draw/types';
import { parseCustomWords, pickWordChoices } from '../src/draw/words';
import {
  AVATAR_PRESETS,
  COMMAND_ID_PATTERN,
  MAX_PLAYER_NAME_LENGTH,
  ROOM_ID_PATTERN,
  ROOM_STALE_TTL_MS,
  VALID_AVATAR_COLORS,
  VALID_AVATAR_ICONS,
  type RoomVisibility,
} from '../src/shared/roomContracts';
import {
  generateInviteToken,
  hashInviteToken,
  makeRoomError,
  verifyInviteTokenHash,
  type CallerIdentity,
} from './roomService';

const VALID_CATEGORIES = new Set<DrawCategory>([
  'mixed',
  'animals',
  'objects',
  'food',
  'nature',
  'actions',
]);
const VALID_DRAW_DURATIONS = new Set([60, 75, 90]);
const VALID_REACTIONS_SET = new Set<string>(DRAW_REACTIONS);
const PICK_DURATION_MS = 12_000;
const ROUND_END_DURATION_MS = 5_500;
const MAX_DRAW_OPS = 2_500;
const MAX_FEED_ITEMS = 80;
const MAX_GUESS_LENGTH = 80;
const MAX_ROOM_TITLE_LENGTH = 50;

interface InternalDrawRoom {
  roomId: string;
  title: string;
  visibility: RoomVisibility;
  inviteToken: string | null;
  inviteTokenHash: string | null;
  hostUid: string;
  phase: DrawPhase;
  settings: DrawRoomSettings;
  effectiveTargetScore: number;
  players: DrawPlayer[];
  roundNumber: number;
  turnIndex: number;
  drawerUid: string | null;
  phaseEndsAt: number | null;
  drawStartedAt: number | null;
  secretWord: string | null;
  wordCategory: string | null;
  revealedIndices: number[];
  wordChoices: DrawWordOption[];
  usedWords: Set<string>;
  lastRoundWord: string | null;
  drawOps: DrawOp[];
  feed: DrawFeedItem[];
  processedGuessIds: Map<string, DrawGuessResponse['result']>;
  version: number;
  createdAt: number;
  updatedAt: number;
  phaseTimer: ReturnType<typeof setTimeout> | null;
  hintTimers: ReturnType<typeof setTimeout>[];
}

interface DrawSubscriber {
  uid: string;
  send: (event: string, data: unknown) => void;
}

export interface DrawServiceOptions {
  pickDurationMs?: number;
  roundEndDurationMs?: number;
}

function clamp01(val: unknown): number {
  const n = typeof val === 'number' && Number.isFinite(val) ? val : 0;
  return Math.max(0, Math.min(1, n));
}

function sanitizeColor(raw: unknown): string {
  if (typeof raw === 'string' && /^#[0-9a-fA-F]{6}$/.test(raw.trim())) {
    return raw.trim();
  }
  return '#232730';
}

function sanitizeName(raw: unknown, fallbackIndex: number): string {
  if (typeof raw !== 'string') return `Oyuncu ${fallbackIndex + 1}`;
  const clean = raw.replace(/\s+/g, ' ').trim().slice(0, MAX_PLAYER_NAME_LENGTH).trim();
  if (!clean || clean.toLocaleLowerCase('tr-TR') === 'oyuncu') {
    return `Oyuncu ${fallbackIndex + 1}`;
  }
  return clean;
}

function dedupeName(desired: string, existing: DrawPlayer[], excludeUid?: string): string {
  const used = new Set(
    existing
      .filter((p) => p.uid !== excludeUid)
      .map((p) => p.displayName.toLocaleLowerCase('tr-TR')),
  );
  if (!used.has(desired.toLocaleLowerCase('tr-TR'))) return desired;
  for (let i = 2; i <= 99; i += 1) {
    const candidate = `${desired.slice(0, Math.max(1, MAX_PLAYER_NAME_LENGTH - 3))} ${i}`;
    if (!used.has(candidate.toLocaleLowerCase('tr-TR'))) return candidate;
  }
  return `${desired} ${Date.now() % 100}`;
}

function pickAvatar(
  requestedIcon: unknown,
  requestedColor: unknown,
  existingCount: number,
): { avatar: string; color: string } {
  const preset = AVATAR_PRESETS[existingCount % AVATAR_PRESETS.length];
  const avatar =
    typeof requestedIcon === 'string' && VALID_AVATAR_ICONS.has(requestedIcon.trim())
      ? requestedIcon.trim()
      : preset.icon;
  const color =
    typeof requestedColor === 'string' && VALID_AVATAR_COLORS.has(requestedColor.trim())
      ? requestedColor.trim()
      : preset.color;
  return { avatar, color };
}

function sanitizeDrawOp(raw: unknown): DrawOp | null {
  if (!raw || typeof raw !== 'object') return null;
  const obj = raw as Record<string, unknown>;
  const kind = obj.kind;

  if (kind === 'undo' || kind === 'redo' || kind === 'clear') {
    return { kind };
  }

  if (kind === 'fill') {
    const id = typeof obj.id === 'string' && obj.id.length <= 64 ? obj.id : crypto.randomUUID();
    return {
      kind: 'fill',
      id,
      color: sanitizeColor(obj.color),
      x: clamp01(obj.x),
      y: clamp01(obj.y),
    };
  }

  if (kind === 'stroke') {
    const tool = obj.tool === 'eraser' ? 'eraser' : 'pen';
    const rawPoints = Array.isArray(obj.points) ? obj.points : [];
    const safePoints: number[] = [];
    const limit = Math.min(rawPoints.length - (rawPoints.length % 2), 400);
    for (let i = 0; i < limit; i += 1) {
      safePoints.push(Number(clamp01(rawPoints[i]).toFixed(4)));
    }
    if (safePoints.length < 2) return null;
    const widthNorm =
      typeof obj.widthNorm === 'number' && Number.isFinite(obj.widthNorm)
        ? Math.max(0.002, Math.min(0.08, obj.widthNorm))
        : 0.011;
    const id = typeof obj.id === 'string' && obj.id.length <= 64 ? obj.id : crypto.randomUUID();
    return {
      kind: 'stroke',
      id,
      tool,
      color: sanitizeColor(obj.color),
      widthNorm,
      points: safePoints,
    };
  }

  return null;
}

function unrefTimer(t: ReturnType<typeof setTimeout>): ReturnType<typeof setTimeout> {
  if (typeof t === 'object' && t !== null && 'unref' in t && typeof t.unref === 'function') {
    t.unref();
  }
  return t;
}

export function createDrawService(options: DrawServiceOptions = {}) {
  const pickDurationMs = options.pickDurationMs ?? PICK_DURATION_MS;
  const roundEndDurationMs = options.roundEndDurationMs ?? ROUND_END_DURATION_MS;

  const rooms = new Map<string, InternalDrawRoom>();
  const subscribers = new Map<string, Set<DrawSubscriber>>();

  const clearRoomTimers = (room: InternalDrawRoom) => {
    if (room.phaseTimer) {
      clearTimeout(room.phaseTimer);
      room.phaseTimer = null;
    }
    while (room.hintTimers.length > 0) {
      const t = room.hintTimers.pop();
      if (t) clearTimeout(t);
    }
  };

  const getRoomOrThrow = (roomId: string): InternalDrawRoom => {
    const clean = roomId.trim();
    if (!ROOM_ID_PATTERN.test(clean)) {
      throw makeRoomError(400, 'INVALID_ROOM', 'Geçersiz oda kimliği.');
    }
    const room = rooms.get(clean);
    if (!room) {
      throw makeRoomError(404, 'ROOM_NOT_FOUND', 'Çizim odası bulunamadı veya kapatılıp silindi.');
    }
    return room;
  };

  const requireMember = (room: InternalDrawRoom, uid: string): DrawPlayer => {
    const member = room.players.find((p) => p.uid === uid);
    if (!member) {
      throw makeRoomError(403, 'NOT_A_MEMBER', 'Bu çizim odasına erişim yetkiniz yok.');
    }
    return member;
  };

  const buildViewForUser = (room: InternalDrawRoom, uid: string): DrawRoomView => {
    const isDrawer = room.drawerUid === uid;
    const player = room.players.find((p) => p.uid === uid);
    const hasGuessed = Boolean(player?.hasGuessed);
    const canSeeSecret =
      room.phase === 'round-end' ||
      room.phase === 'game-end' ||
      (room.phase === 'drawing' && (isDrawer || hasGuessed));

    const visibleFeed = room.feed.filter((item) => {
      if (item.kind !== 'guessed-chat') return true;
      return isDrawer || hasGuessed || room.phase === 'round-end' || room.phase === 'game-end';
    });

    const wordHint =
      room.phase === 'drawing' && room.secretWord
        ? buildMaskedHint(room.secretWord, room.revealedIndices)
        : null;
    const wordLength = room.secretWord ? Array.from(room.secretWord.replace(/\s+/g, '')).length : 0;

    return {
      roomId: room.roomId,
      title: room.title,
      visibility: room.visibility,
      hostUid: room.hostUid,
      phase: room.phase,
      settings: { ...room.settings, customWords: [...room.settings.customWords] },
      effectiveTargetScore: room.effectiveTargetScore,
      targetScoreMode: room.settings.targetScore === null ? 'auto' : 'custom',
      players: room.players.map((p) => ({ ...p })),
      roundNumber: room.roundNumber,
      turnIndex: room.turnIndex,
      drawerUid: room.drawerUid,
      phaseEndsAt: room.phaseEndsAt,
      phaseDurationMs:
        room.phase === 'drawing'
          ? room.settings.drawDurationSec * 1000
          : room.phase === 'picking'
            ? pickDurationMs
            : room.phase === 'round-end'
              ? roundEndDurationMs
              : null,
      serverNow: Date.now(),
      wordHint,
      wordLength,
      wordCategory: room.wordCategory,
      secretWord: canSeeSecret ? room.secretWord : null,
      wordChoices:
        room.phase === 'picking' && isDrawer
          ? room.wordChoices.map((c) => ({ ...c }))
          : null,
      lastRoundWord: room.lastRoundWord,
      feed: visibleFeed,
      version: room.version,
    };
  };

  const broadcastState = (room: InternalDrawRoom) => {
    const subs = subscribers.get(room.roomId);
    if (!subs || subs.size === 0) return;
    for (const sub of subs) {
      sub.send('state', { room: buildViewForUser(room, sub.uid) });
    }
  };

  const broadcastRaw = (
    roomId: string,
    event: string,
    data: unknown,
    excludeUid?: string,
  ) => {
    const subs = subscribers.get(roomId);
    if (!subs || subs.size === 0) return;
    for (const sub of subs) {
      if (excludeUid && sub.uid === excludeUid) continue;
      sub.send(event, data);
    }
  };

  const pushFeed = (room: InternalDrawRoom, item: Omit<DrawFeedItem, 'id' | 'createdAt'>) => {
    room.feed.push({
      ...item,
      id: `f_${crypto.randomBytes(6).toString('hex')}`,
      createdAt: Date.now(),
    });
    if (room.feed.length > MAX_FEED_ITEMS) {
      room.feed.splice(0, room.feed.length - MAX_FEED_ITEMS);
    }
  };

  const deleteRoomInternal = (roomId: string) => {
    const room = rooms.get(roomId);
    if (room) {
      clearRoomTimers(room);
      rooms.delete(roomId);
    }
    const subs = subscribers.get(roomId);
    if (subs) {
      for (const sub of subs) {
        try {
          sub.send('room-deleted', { roomId });
        } catch {
          // ignored
        }
      }
      subscribers.delete(roomId);
    }
  };

  const cleanupStaleRooms = () => {
    const cutoff = Date.now() - ROOM_STALE_TTL_MS;
    for (const [id, room] of rooms.entries()) {
      const hasSubs = (subscribers.get(id)?.size ?? 0) > 0;
      if (!hasSubs && room.updatedAt < cutoff) {
        deleteRoomInternal(id);
      }
    }
  };

  const enterRoundEnd = (room: InternalDrawRoom, reasonText: string) => {
    clearRoomTimers(room);
    room.phase = 'round-end';
    room.lastRoundWord = room.secretWord;
    room.phaseEndsAt = Date.now() + roundEndDurationMs;
    room.version += 1;
    room.updatedAt = Date.now();
    pushFeed(room, { kind: 'system', text: reasonText });
    broadcastState(room);

    room.phaseTimer = unrefTimer(
      setTimeout(() => {
        if (!rooms.has(room.roomId)) return;
        advanceToNextTurn(room);
      }, roundEndDurationMs),
    );
  };

  const startDrawingWithWord = (room: InternalDrawRoom, chosen: DrawWordOption) => {
    clearRoomTimers(room);
    const now = Date.now();
    const durationMs = room.settings.drawDurationSec * 1000;

    room.phase = 'drawing';
    room.secretWord = chosen.word;
    room.wordCategory = DRAW_CATEGORY_LABELS[chosen.category] ?? 'Kelime';
    room.usedWords.add(chosen.word.toLocaleLowerCase('tr-TR'));
    room.revealedIndices = [];
    room.wordChoices = [];
    room.drawOps = [];
    room.drawStartedAt = now;
    room.phaseEndsAt = now + durationMs;
    room.processedGuessIds.clear();
    for (const p of room.players) {
      p.hasGuessed = false;
      p.guessedAt = undefined;
      p.roundScore = 0;
    }
    room.version += 1;
    room.updatedAt = now;

    const drawer = room.players.find((p) => p.uid === room.drawerUid);
    pushFeed(room, {
      kind: 'system',
      text: `${drawer?.displayName ?? 'Oyuncu'} çizime başladı! (${room.wordCategory})`,
    });

    broadcastRaw(room.roomId, 'draw-ops', { ops: [{ kind: 'clear' }] });
    broadcastState(room);

    // Schedule two progressive letter hint reveals (50% and 75% of draw time)
    for (const fraction of [0.5, 0.75]) {
      const t = unrefTimer(
        setTimeout(() => {
          if (!rooms.has(room.roomId) || room.phase !== 'drawing' || !room.secretWord) return;
          const nextIdx = pickNextRevealIndex(room.secretWord, room.revealedIndices);
          if (nextIdx !== null) {
            room.revealedIndices.push(nextIdx);
            room.version += 1;
            room.updatedAt = Date.now();
            broadcastState(room);
          }
        }, Math.round(durationMs * fraction)),
      );
      room.hintTimers.push(t);
    }

    room.phaseTimer = unrefTimer(
      setTimeout(() => {
        if (!rooms.has(room.roomId) || room.phase !== 'drawing') return;
        enterRoundEnd(room, `Süre doldu! Kelime: "${room.secretWord ?? ''}"`);
      }, durationMs),
    );
  };

  const enterPickingPhase = (room: InternalDrawRoom) => {
    clearRoomTimers(room);
    if (room.players.length < 2) {
      room.phase = 'lobby';
      room.drawerUid = null;
      room.phaseEndsAt = null;
      room.secretWord = null;
      room.wordChoices = [];
      room.version += 1;
      room.updatedAt = Date.now();
      broadcastState(room);
      return;
    }

    const safeIndex = room.turnIndex % room.players.length;
    room.turnIndex = safeIndex;
    const drawer = room.players[safeIndex];
    room.drawerUid = drawer.uid;
    room.phase = 'picking';
    room.secretWord = null;
    room.wordCategory = null;
    room.revealedIndices = [];
    room.drawOps = [];
    room.phaseEndsAt = Date.now() + pickDurationMs;
    room.wordChoices = pickWordChoices(
      room.settings.language,
      room.settings.category,
      room.usedWords,
      room.settings.customWords,
    );
    for (const p of room.players) {
      p.hasGuessed = false;
      p.guessedAt = undefined;
      p.roundScore = 0;
    }
    room.version += 1;
    room.updatedAt = Date.now();
    pushFeed(room, {
      kind: 'system',
      text: `${drawer.displayName} kelime seçiyor... (Tur ${room.roundNumber}/${room.settings.roundsTotal})`,
    });
    broadcastRaw(room.roomId, 'draw-ops', { ops: [{ kind: 'clear' }] });
    broadcastState(room);

    room.phaseTimer = unrefTimer(
      setTimeout(() => {
        if (!rooms.has(room.roomId) || room.phase !== 'picking') return;
        const auto = room.wordChoices[0];
        if (auto) {
          startDrawingWithWord(room, auto);
        }
      }, pickDurationMs),
    );
  };

  const advanceToNextTurn = (room: InternalDrawRoom) => {
    clearRoomTimers(room);
    if (room.players.length < 2) {
      room.phase = 'lobby';
      room.drawerUid = null;
      room.phaseEndsAt = null;
      room.version += 1;
      room.updatedAt = Date.now();
      broadcastState(room);
      return;
    }

    const leader = [...room.players].sort((a, b) => b.score - a.score)[0];
    if (leader && leader.score >= room.effectiveTargetScore) {
      room.phase = 'game-end';
      room.drawerUid = null;
      room.phaseEndsAt = null;
      room.version += 1;
      room.updatedAt = Date.now();
      pushFeed(room, {
        kind: 'system',
        text: `🏆 ${leader.displayName} ${leader.score}/${room.effectiveTargetScore} puana ulaşarak oyunu kazandı!`,
      });
      broadcastState(room);
      return;
    }

    const nextIndex = room.turnIndex + 1;
    if (nextIndex >= room.players.length) {
      if (room.roundNumber >= room.settings.roundsTotal) {
        room.phase = 'game-end';
        room.drawerUid = null;
        room.phaseEndsAt = null;
        room.version += 1;
        room.updatedAt = Date.now();
        pushFeed(room, {
          kind: 'system',
          text: `Oyun bitti! Tebrikler ${leader?.displayName ?? ''}!`,
        });
        broadcastState(room);
        return;
      }
      room.roundNumber += 1;
      room.turnIndex = 0;
    } else {
      room.turnIndex = nextIndex;
    }

    enterPickingPhase(room);
  };

  return {
    getRoomCount(): number {
      return rooms.size;
    },

    destroyAllTimers(): void {
      for (const room of rooms.values()) {
        clearRoomTimers(room);
      }
    },

    listPublicRooms(): DrawPublicRoomSummary[] {
      cleanupStaleRooms();
      const rows: DrawPublicRoomSummary[] = [];
      for (const room of rooms.values()) {
        if (room.visibility !== 'public') continue;
        rows.push({
          roomId: room.roomId,
          title: room.title,
          phase: room.phase,
          playerCount: room.players.length,
          maxPlayers: room.settings.maxPlayers,
          language: room.settings.language,
          category: room.settings.category,
          roundsTotal: room.settings.roundsTotal,
          effectiveTargetScore: room.effectiveTargetScore,
          targetScoreMode: room.settings.targetScore === null ? 'auto' : 'custom',
          updatedAt: room.updatedAt,
        });
      }
      return rows.sort((a, b) => b.updatedAt - a.updatedAt);
    },

    createRoom(caller: CallerIdentity, body: DrawCreateRoomRequest): DrawCreateRoomResponse {
      cleanupStaleRooms();
      const visibility: RoomVisibility = body.visibility === 'public' ? 'public' : 'private';
      const language = body.language === 'en' ? 'en' : 'tr';
      const category: DrawCategory =
        body.category && VALID_CATEGORIES.has(body.category) ? body.category : 'mixed';
      const maxPlayers = Math.max(2, Math.min(8, Math.round(Number(body.maxPlayers) || 6)));
      const roundsTotal = Math.max(1, Math.min(20, Math.round(Number(body.roundsTotal) || 12)));
      const targetScore = sanitizeTargetScore(body.targetScore);
      const effectiveTargetScore = targetScore ?? getAutoTargetScore(2);
      const drawDurationSec =
        typeof body.drawDurationSec === 'number' && VALID_DRAW_DURATIONS.has(body.drawDurationSec)
          ? body.drawDurationSec
          : 75;
      const customWords = parseCustomWords(body.customWords);

      const roomId = `d_${crypto.randomBytes(8).toString('base64url')}`;
      const inviteToken = visibility === 'private' ? generateInviteToken() : null;
      const inviteTokenHash = inviteToken ? hashInviteToken(inviteToken) : null;
      const hostName = sanitizeName(body.displayName ?? caller.displayName, 0);
      const { avatar, color } = pickAvatar(body.avatar ?? caller.avatar, body.color ?? caller.color, 0);
      const titleClean =
        typeof body.title === 'string' && body.title.trim()
          ? body.title.replace(/\s+/g, ' ').trim().slice(0, MAX_ROOM_TITLE_LENGTH)
          : `${hostName}'in Çizim Odası`;

      const now = Date.now();
      const room: InternalDrawRoom = {
        roomId,
        title: titleClean,
        visibility,
        inviteToken,
        inviteTokenHash,
        hostUid: caller.uid,
        phase: 'lobby',
        settings: {
          language,
          category,
          maxPlayers,
          roundsTotal,
          targetScore,
          drawDurationSec,
          customWords,
        },
        effectiveTargetScore,
        players: [
          {
            uid: caller.uid,
            displayName: hostName,
            avatar,
            color,
            score: 0,
            roundScore: 0,
            hasGuessed: false,
            joinedAt: now,
          },
        ],
        roundNumber: 1,
        turnIndex: 0,
        drawerUid: null,
        phaseEndsAt: null,
        drawStartedAt: null,
        secretWord: null,
        wordCategory: null,
        revealedIndices: [],
        wordChoices: [],
        usedWords: new Set(),
        lastRoundWord: null,
        drawOps: [],
        feed: [
          {
            id: `f_${crypto.randomBytes(6).toString('hex')}`,
            kind: 'system',
            text: `${hostName} odayı oluşturdu.`,
            createdAt: now,
          },
        ],
        processedGuessIds: new Map(),
        version: 1,
        createdAt: now,
        updatedAt: now,
        phaseTimer: null,
        hintTimers: [],
      };

      rooms.set(roomId, room);
      return {
        room: buildViewForUser(room, caller.uid),
        inviteToken,
      };
    },

    joinRoom(
      caller: CallerIdentity,
      roomId: string,
      input: { inviteToken?: unknown; displayName?: unknown; avatar?: unknown; color?: unknown },
    ): DrawJoinRoomResponse {
      const room = getRoomOrThrow(roomId);
      const existing = room.players.find((p) => p.uid === caller.uid);

      if (existing) {
        if (typeof input.displayName === 'string' && input.displayName.trim()) {
          existing.displayName = dedupeName(
            sanitizeName(input.displayName, room.players.indexOf(existing)),
            room.players,
            caller.uid,
          );
        }
        room.updatedAt = Date.now();
        return {
          room: buildViewForUser(room, caller.uid),
          inviteToken: room.inviteToken,
        };
      }

      if (room.visibility === 'private') {
        const provided = typeof input.inviteToken === 'string' ? input.inviteToken.trim() : '';
        if (!room.inviteTokenHash || !verifyInviteTokenHash(provided, room.inviteTokenHash)) {
          throw makeRoomError(
            403,
            'INVITE_REQUIRED',
            'Bu özel çizim odasına katılmak için geçerli bir davet linki gerekiyor.',
          );
        }
      }

      if (room.players.length >= room.settings.maxPlayers) {
        throw makeRoomError(409, 'ROOM_FULL', 'Bu çizim odası dolu.');
      }

      const rawName = sanitizeName(input.displayName ?? caller.displayName, room.players.length);
      const finalName = dedupeName(rawName, room.players);
      const { avatar, color } = pickAvatar(
        input.avatar ?? caller.avatar,
        input.color ?? caller.color,
        room.players.length,
      );

      room.players.push({
        uid: caller.uid,
        displayName: finalName,
        avatar,
        color,
        score: 0,
        roundScore: 0,
        hasGuessed: false,
        joinedAt: Date.now(),
      });
      if (room.phase === 'lobby' && room.settings.targetScore === null) {
        room.effectiveTargetScore = getAutoTargetScore(room.players.length);
      }
      room.version += 1;
      room.updatedAt = Date.now();
      pushFeed(room, { kind: 'system', text: `${finalName} odaya katıldı.` });
      broadcastState(room);

      return {
        room: buildViewForUser(room, caller.uid),
        inviteToken: room.inviteToken,
      };
    },

    getSnapshot(caller: CallerIdentity, roomId: string): DrawSnapshotResponse {
      const room = getRoomOrThrow(roomId);
      requireMember(room, caller.uid);
      return {
        room: buildViewForUser(room, caller.uid),
        drawOps: [...room.drawOps],
        inviteToken: room.inviteToken,
      };
    },

    subscribe(
      caller: CallerIdentity,
      roomId: string,
      send: (event: string, data: unknown) => void,
    ): () => void {
      const room = getRoomOrThrow(roomId);
      requireMember(room, caller.uid);

      const subscriber: DrawSubscriber = { uid: caller.uid, send };
      let set = subscribers.get(room.roomId);
      if (!set) {
        set = new Set();
        subscribers.set(room.roomId, set);
      }
      set.add(subscriber);

      // Immediately deliver complete state and canvas replay log
      send('init', {
        room: buildViewForUser(room, caller.uid),
        drawOps: [...room.drawOps],
      });

      return () => {
        const currentSet = subscribers.get(room.roomId);
        if (currentSet) {
          currentSet.delete(subscriber);
          if (currentSet.size === 0) {
            subscribers.delete(room.roomId);
          }
        }
      };
    },

    leaveRoom(
      caller: CallerIdentity,
      roomId: string,
    ): { deleted: boolean; room: DrawRoomView | null } {
      const room = rooms.get(roomId.trim());
      if (!room) return { deleted: true, room: null };

      const idx = room.players.findIndex((p) => p.uid === caller.uid);
      if (idx === -1) {
        return { deleted: false, room: null };
      }

      const [removed] = room.players.splice(idx, 1);
      if (room.players.length === 0) {
        deleteRoomInternal(room.roomId);
        return { deleted: true, room: null };
      }

      if (room.hostUid === caller.uid) {
        room.hostUid = room.players[0].uid;
      }

      const wasDrawer = room.drawerUid === caller.uid;
      if (idx < room.turnIndex) {
        room.turnIndex = Math.max(0, room.turnIndex - 1);
      }

      if (room.phase === 'lobby' && room.settings.targetScore === null) {
        room.effectiveTargetScore = getAutoTargetScore(Math.max(2, room.players.length));
      }
      pushFeed(room, { kind: 'system', text: `${removed.displayName} odadan ayrıldı.` });
      room.version += 1;
      room.updatedAt = Date.now();

      if (wasDrawer && (room.phase === 'picking' || room.phase === 'drawing')) {
        if (room.players.length < 2) {
          enterPickingPhase(room);
        } else {
          enterRoundEnd(room, 'Çizen oyuncu ayrıldığı için tur sonlandırıldı.');
        }
      } else {
        broadcastState(room);
      }

      return { deleted: false, room: null };
    },

    closeRoom(caller: CallerIdentity, roomId: string): { deleted: true } {
      const room = getRoomOrThrow(roomId);
      if (room.hostUid !== caller.uid) {
        throw makeRoomError(403, 'HOST_ONLY', 'Odayı yalnızca oda sahibi kapatabilir.');
      }
      deleteRoomInternal(room.roomId);
      return { deleted: true };
    },

    kickPlayer(caller: CallerIdentity, roomId: string, targetUid: string): DrawRoomView {
      const room = getRoomOrThrow(roomId);
      if (room.hostUid !== caller.uid) {
        throw makeRoomError(403, 'HOST_ONLY', 'Oyuncu çıkarma yetkisi yalnızca oda sahibindedir.');
      }
      if (!targetUid || targetUid === caller.uid) {
        throw makeRoomError(400, 'INVALID_TARGET', 'Geçersiz oyuncu seçimi.');
      }
      const idx = room.players.findIndex((p) => p.uid === targetUid);
      if (idx === -1) {
        throw makeRoomError(404, 'PLAYER_NOT_FOUND', 'Oyuncu odada bulunamadı.');
      }

      const [kicked] = room.players.splice(idx, 1);
      // Disconnect kicked user's SSE stream cleanly
      const subs = subscribers.get(room.roomId);
      if (subs) {
        for (const sub of [...subs]) {
          if (sub.uid === targetUid) {
            sub.send('room-deleted', { roomId: room.roomId, reason: 'kicked' });
            subs.delete(sub);
          }
        }
      }

      pushFeed(room, { kind: 'system', text: `${kicked.displayName} odadan çıkarıldı.` });
      room.version += 1;
      room.updatedAt = Date.now();

      if (room.drawerUid === targetUid && (room.phase === 'picking' || room.phase === 'drawing')) {
        enterRoundEnd(room, 'Çizen oyuncu odadan çıkarıldığı için tur bitti.');
      } else {
        broadcastState(room);
      }

      return buildViewForUser(room, caller.uid);
    },

    startGame(caller: CallerIdentity, roomId: string): DrawRoomView {
      const room = getRoomOrThrow(roomId);
      if (room.hostUid !== caller.uid) {
        throw makeRoomError(403, 'HOST_ONLY', 'Oyunu yalnızca oda sahibi başlatabilir.');
      }
      if (room.players.length < 2) {
        throw makeRoomError(409, 'NOT_ENOUGH_PLAYERS', 'Oyunu başlatmak için en az 2 oyuncu gerekli.');
      }
      if (room.phase !== 'lobby' && room.phase !== 'game-end') {
        throw makeRoomError(409, 'INVALID_PHASE', 'Oyun zaten devam ediyor.');
      }

      if (room.settings.targetScore === null) {
        room.effectiveTargetScore = getAutoTargetScore(room.players.length);
      }
      room.roundNumber = 1;
      room.turnIndex = 0;
      room.usedWords.clear();
      room.lastRoundWord = null;
      for (const p of room.players) {
        p.score = 0;
        p.roundScore = 0;
        p.hasGuessed = false;
        p.guessedAt = undefined;
      }

      enterPickingPhase(room);
      return buildViewForUser(room, caller.uid);
    },

    restartGame(caller: CallerIdentity, roomId: string): DrawRoomView {
      return this.startGame(caller, roomId);
    },

    pickWord(caller: CallerIdentity, roomId: string, choiceIndex: number): DrawRoomView {
      const room = getRoomOrThrow(roomId);
      requireMember(room, caller.uid);
      if (room.phase !== 'picking') {
        throw makeRoomError(409, 'INVALID_PHASE', 'Şu anda kelime seçme aşamasında değil.');
      }
      if (room.drawerUid !== caller.uid) {
        throw makeRoomError(403, 'NOT_DRAWER', 'Kelimeyi yalnızca sıradaki çizer seçebilir.');
      }
      const chosen = room.wordChoices[choiceIndex];
      if (!chosen) {
        throw makeRoomError(400, 'INVALID_CHOICE', 'Geçersiz kelime seçimi.');
      }

      startDrawingWithWord(room, chosen);
      return buildViewForUser(room, caller.uid);
    },

    pushDrawOps(caller: CallerIdentity, roomId: string, rawOps: unknown): { accepted: number } {
      const room = getRoomOrThrow(roomId);
      requireMember(room, caller.uid);
      if (room.phase !== 'drawing') {
        throw makeRoomError(409, 'INVALID_PHASE', 'Çizim yalnızca çizim aşamasında gönderilebilir.');
      }
      if (room.drawerUid !== caller.uid) {
        throw makeRoomError(403, 'NOT_DRAWER', 'Şu anda yalnızca sıradaki çizer çizim yapabilir.');
      }
      if (!Array.isArray(rawOps) || rawOps.length === 0) {
        return { accepted: 0 };
      }

      const sanitized: DrawOp[] = [];
      for (const raw of rawOps.slice(0, 60)) {
        const op = sanitizeDrawOp(raw);
        if (op) sanitized.push(op);
      }
      if (sanitized.length === 0) return { accepted: 0 };

      for (const op of sanitized) {
        if (op.kind === 'clear') {
          room.drawOps = [];
        } else if (room.drawOps.length < MAX_DRAW_OPS) {
          room.drawOps.push(op);
        }
      }
      room.updatedAt = Date.now();
      broadcastRaw(room.roomId, 'draw-ops', { ops: sanitized }, caller.uid);
      return { accepted: sanitized.length };
    },

    submitGuess(
      caller: CallerIdentity,
      roomId: string,
      rawText: unknown,
      clientMessageId?: unknown,
    ): DrawGuessResponse {
      const room = getRoomOrThrow(roomId);
      const player = requireMember(room, caller.uid);

      const text =
        typeof rawText === 'string'
          ? rawText.replace(/\s+/g, ' ').trim().slice(0, MAX_GUESS_LENGTH)
          : '';
      if (!text) {
        throw makeRoomError(400, 'EMPTY_GUESS', 'Tahmin metni boş olamaz.');
      }

      const cid =
        typeof clientMessageId === 'string' && COMMAND_ID_PATTERN.test(clientMessageId.trim())
          ? clientMessageId.trim()
          : null;
      if (cid && room.processedGuessIds.has(cid)) {
        return {
          result: room.processedGuessIds.get(cid)!,
          room: buildViewForUser(room, caller.uid),
        };
      }

      if (room.phase !== 'drawing' || !room.secretWord) {
        pushFeed(room, {
          kind: 'guess',
          senderUid: player.uid,
          senderName: player.displayName,
          text,
        });
        room.version += 1;
        room.updatedAt = Date.now();
        if (cid) room.processedGuessIds.set(cid, 'chat');
        broadcastState(room);
        return { result: 'chat', room: buildViewForUser(room, caller.uid) };
      }

      if (room.drawerUid === caller.uid) {
        throw makeRoomError(403, 'DRAWER_CANNOT_GUESS', 'Çizerken sohbete yazamaz veya tahmin gönderemezsin.');
      }

      if (player.hasGuessed) {
        // Spoiler-protected chat visible only to drawer and players who already guessed
        pushFeed(room, {
          kind: 'guessed-chat',
          senderUid: player.uid,
          senderName: player.displayName,
          text,
        });
        room.version += 1;
        room.updatedAt = Date.now();
        if (cid) room.processedGuessIds.set(cid, 'chat');
        broadcastState(room);
        return { result: 'chat', room: buildViewForUser(room, caller.uid) };
      }

      const verdict = evaluateGuess(text, room.secretWord, room.settings.language);
      if (cid) room.processedGuessIds.set(cid, verdict);

      if (verdict === 'exact') {
        const now = Date.now();
        const totalMs = room.settings.drawDurationSec * 1000;
        const remainingMs = Math.max(0, (room.phaseEndsAt ?? now) - now);
        const alreadyGuessedCount = room.players.filter((p) => p.hasGuessed).length;
        const guessPoints = calculateGuesserPoints({
          remainingMs,
          totalMs,
          guessOrderIndex: alreadyGuessedCount,
          targetScore: room.effectiveTargetScore,
          playerCount: room.players.length,
        });

        player.hasGuessed = true;
        player.guessedAt = now;
        player.roundScore += guessPoints;
        player.score += guessPoints;

        const totalGuessers = room.players.filter((p) => p.uid !== room.drawerUid).length;
        const newGuessedCount = alreadyGuessedCount + 1;
        const drawer = room.players.find((p) => p.uid === room.drawerUid);
        if (drawer) {
          const drawerInc = calculateDrawerIncrement({
            guessedCount: newGuessedCount,
            totalGuessers,
            targetScore: room.effectiveTargetScore,
            playerCount: room.players.length,
          });
          drawer.roundScore += drawerInc;
          drawer.score += drawerInc;
        }

        pushFeed(room, {
          kind: 'correct',
          senderUid: player.uid,
          senderName: player.displayName,
          text: `${player.displayName} doğru bildi! (+${guessPoints})`,
        });

        room.version += 1;
        room.updatedAt = now;

        const reachedTarget = room.players.some((p) => p.score >= room.effectiveTargetScore);
        if (newGuessedCount >= totalGuessers) {
          enterRoundEnd(
            room,
            reachedTarget
              ? `Hedef puana ulaşıldı! Kelime: "${room.secretWord}"`
              : `Herkes doğru bildi! Kelime: "${room.secretWord}"`,
          );
        } else {
          broadcastState(room);
        }

        return { result: 'exact', room: buildViewForUser(room, caller.uid) };
      }

      if (verdict === 'close') {
        // Keep close guess private so we never spoil the secret word for other players
        return { result: 'close', room: buildViewForUser(room, caller.uid) };
      }

      pushFeed(room, {
        kind: 'guess',
        senderUid: player.uid,
        senderName: player.displayName,
        text,
      });
      room.version += 1;
      room.updatedAt = Date.now();
      broadcastState(room);
      return { result: 'miss', room: buildViewForUser(room, caller.uid) };
    },

    sendReaction(caller: CallerIdentity, roomId: string, emoji: unknown): DrawReaction {
      const room = getRoomOrThrow(roomId);
      const player = requireMember(room, caller.uid);
      const clean = typeof emoji === 'string' ? emoji.trim() : '';
      if (!VALID_REACTIONS_SET.has(clean)) {
        throw makeRoomError(400, 'INVALID_REACTION', 'Geçersiz tepki.');
      }
      const reaction: DrawReaction = {
        id: `r_${crypto.randomBytes(5).toString('hex')}`,
        senderUid: player.uid,
        senderName: player.displayName,
        emoji: clean,
        createdAt: Date.now(),
      };
      broadcastRaw(room.roomId, 'reaction', { reaction });
      return reaction;
    },
  };
}
