import { describe, expect, it } from 'vitest';
import { createRateLimiter } from '../../../server/rateLimit';
import {
  createRoomService,
  type CallerIdentity,
  type ChatMessageDoc,
  type PlayerRackDoc,
  type RoomDoc,
  type RoomEngineDoc,
  type RoomRepository,
  type RoomSecretDoc,
} from '../../../server/roomService';
import { parseInviteInput, ROOM_STALE_TTL_MS } from '../../shared/roomContracts';

function createMemoryRepo() {
  const rooms = new Map<string, RoomDoc>();
  const secrets = new Map<string, RoomSecretDoc>();
  const engineStates = new Map<string, RoomEngineDoc>();
  const racks = new Map<string, PlayerRackDoc>();
  const messages = new Map<string, ChatMessageDoc[]>();

  const rackKey = (roomId: string, uid: string) => `${roomId}::${uid}`;

  const repo: RoomRepository = {
    async getRoom(id) {
      return rooms.get(id) ?? null;
    },
    async saveRoom(room) {
      rooms.set(room.roomId, room);
    },
    async listPublicRooms(gameId) {
      return [...rooms.values()].filter(
        (r) => r.visibility === 'public' && (!gameId || r.gameId === gameId),
      );
    },
    async getSecret(id) {
      return secrets.get(id) ?? null;
    },
    async saveSecret(secret) {
      secrets.set(secret.roomId, secret);
    },
    async getEngineState(id) {
      return engineStates.get(id) ?? null;
    },
    async saveEngineState(state) {
      engineStates.set(state.roomId, state);
    },
    async getPlayerRack(roomId, uid) {
      return racks.get(rackKey(roomId, uid)) ?? null;
    },
    async savePlayerRack(rack) {
      racks.set(rackKey(rack.roomId, rack.uid), rack);
    },
    async deletePlayerRack(roomId, uid) {
      racks.delete(rackKey(roomId, uid));
    },
    async getMessage(roomId, messageId) {
      const list = messages.get(roomId) ?? [];
      return list.find((m) => m.id === messageId) ?? null;
    },
    async addMessage(msg) {
      const list = messages.get(msg.roomId) ?? [];
      list.push(msg);
      messages.set(msg.roomId, list);
    },
    async listMessages(roomId) {
      return messages.get(roomId) ?? [];
    },
    async deleteRoomDoc(roomId) {
      rooms.delete(roomId);
    },
    async deleteRoomCompletely(roomId) {
      rooms.delete(roomId);
      secrets.delete(roomId);
      engineStates.delete(roomId);
      messages.delete(roomId);
      for (const key of [...racks.keys()]) {
        if (key.startsWith(`${roomId}::`)) {
          racks.delete(key);
        }
      }
    },
  };

  return { repo, rooms, secrets, engineStates, racks, messages };
}

describe('roomService (Phase 0: contracts, invite security, public lobby, lifecycle & TTL)', () => {
  const host = { uid: 'u-host', displayName: 'Host User' };
  const guest = { uid: 'u-guest', displayName: 'Guest User' };
  const third = { uid: 'u-third', displayName: 'Third User' };

  it('strictly blocks joining a private room without, wrong, or non-string invite token', async () => {
    const { repo } = createMemoryRepo();
    const svc = createRoomService(repo);

    const { room, inviteToken } = await svc.createRoom(host, {
      gameId: 'word-game',
      title: 'Özel Oda',
      visibility: 'private',
      maxPlayers: 2,
      language: 'tr',
    });
    expect(inviteToken).toBeTruthy();

    await expect(svc.joinRoom(guest, room.roomId, null)).rejects.toMatchObject({
      status: 403,
      code: 'INVITE_REQUIRED',
    });

    await expect(svc.joinRoom(guest, room.roomId, { bad: 123 })).rejects.toMatchObject({
      status: 403,
      code: 'INVITE_REQUIRED',
    });

    await expect(svc.joinRoom(guest, room.roomId, 'wrong-token-123')).rejects.toMatchObject({
      status: 403,
      code: 'INVITE_REQUIRED',
    });

    const joined = await svc.joinRoom(guest, room.roomId, inviteToken, 'MisafirTakma');
    expect(joined.room.memberIds).toEqual(['u-host', 'u-guest']);
    expect(joined.room.members[1].displayName).toBe('MisafirTakma');
    expect(joined.room.version).toBe(2);
  });

  it('rejects invalid visibility or language values strictly on room creation', async () => {
    const { repo } = createMemoryRepo();
    const svc = createRoomService(repo);

    await expect(
      svc.createRoom(host, { gameId: 'word-game', visibility: 'privte' }),
    ).rejects.toMatchObject({ status: 400, code: 'INVALID_VISIBILITY' });

    await expect(
      svc.createRoom(host, { gameId: 'word-game', visibility: 'public', language: 'de' }),
    ).rejects.toMatchObject({ status: 400, code: 'INVALID_LANGUAGE' });
  });

  it('lists sanitized public rooms without private rooms and purges expired rooms', async () => {
    let now = 1_000_000;
    const { repo, rooms } = createMemoryRepo();
    const svc = createRoomService(repo, () => now);

    const pub = await svc.createRoom(host, {
      gameId: 'word-game',
      title: 'Açık Oyun',
      visibility: 'public',
      maxPlayers: 4,
    });
    await svc.createRoom(host, {
      gameId: 'word-game',
      title: 'Gizli Oyun',
      visibility: 'private',
      maxPlayers: 2,
    });

    const list1 = await svc.listPublicRooms('word-game');
    expect(list1).toHaveLength(1);
    expect(list1[0]).toMatchObject({
      roomId: pub.room.roomId,
      title: 'Açık Oyun',
      memberCount: 1,
    });
    expect('memberIds' in list1[0]).toBe(false);

    // Advance past stale TTL
    now += ROOM_STALE_TTL_MS + 1;
    const list2 = await svc.listPublicRooms('word-game');
    expect(list2).toHaveLength(0);
    expect(rooms.has(pub.room.roomId)).toBe(false);
  });

  it('allows joining a public room without invite token and rejects when full', async () => {
    const { repo } = createMemoryRepo();
    const svc = createRoomService(repo);

    const { room, inviteToken } = await svc.createRoom(host, {
      gameId: 'word-game',
      title: 'Açık Oda',
      visibility: 'public',
      maxPlayers: 2,
      language: 'en',
    });
    expect(inviteToken).toBeNull();

    const joined = await svc.joinRoom(guest, room.roomId);
    expect(joined.room.memberIds).toHaveLength(2);

    await expect(svc.joinRoom(third, room.roomId)).rejects.toMatchObject({
      status: 409,
      code: 'ROOM_FULL',
    });
  });

  it('completely deletes room, invite secret, engine state, racks, and chat messages when last player leaves', async () => {
    const { repo, rooms, secrets, engineStates, racks, messages } = createMemoryRepo();
    const svc = createRoomService(repo);

    const { room, inviteToken } = await svc.createRoom(host, {
      gameId: 'word-game',
      title: 'Geçici Oda',
      visibility: 'private',
      maxPlayers: 2,
    });
    await svc.joinRoom(guest, room.roomId, inviteToken);
    await svc.performAction(host, room.roomId, { type: 'start' });
    await svc.sendChatMessage(host, room.roomId, 'Selam!');
    await svc.sendChatMessage(guest, room.roomId, 'Hazırım.');

    expect(rooms.size).toBe(1);
    expect(secrets.size).toBe(1);
    expect(engineStates.size).toBe(1);
    expect(racks.size).toBe(2);
    expect(messages.get(room.roomId)).toHaveLength(2);

    // Host leaves first -> guest becomes host, host rack removed
    const firstLeave = await svc.leaveRoom(host, room.roomId);
    expect(firstLeave.deleted).toBe(false);
    expect(firstLeave.room?.hostUid).toBe('u-guest');
    expect(racks.has(`${room.roomId}::u-host`)).toBe(false);

    // Last member leaves -> EVERYTHING deleted completely
    const finalLeave = await svc.leaveRoom(guest, room.roomId);
    expect(finalLeave.deleted).toBe(true);
    expect(rooms.size).toBe(0);
    expect(secrets.size).toBe(0);
    expect(engineStates.size).toBe(0);
    expect(racks.size).toBe(0);
    expect(messages.get(room.roomId)).toBeUndefined();
  });

  it('completely deletes room and mini chat when host closes the room', async () => {
    const { repo, rooms, secrets, engineStates, racks, messages } = createMemoryRepo();
    const svc = createRoomService(repo);

    const { room } = await svc.createRoom(host, {
      gameId: 'word-game',
      visibility: 'public',
      maxPlayers: 4,
    });
    await svc.joinRoom(guest, room.roomId);
    await svc.sendChatMessage(guest, room.roomId, 'Güzel oyundu');

    await expect(svc.closeRoom(guest, room.roomId)).rejects.toMatchObject({
      status: 403,
      code: 'HOST_ONLY',
    });

    await svc.closeRoom(host, room.roomId);
    expect(rooms.size).toBe(0);
    expect(secrets.size).toBe(0);
    expect(engineStates.size).toBe(0);
    expect(racks.size).toBe(0);
    expect(messages.get(room.roomId)).toBeUndefined();
  });

  it('blocks non-members from sending mini chat messages or fetching snapshot', async () => {
    const { repo } = createMemoryRepo();
    const svc = createRoomService(repo);

    const { room } = await svc.createRoom(host, {
      gameId: 'word-game',
      visibility: 'public',
      maxPlayers: 4,
    });

    await expect(svc.sendChatMessage(guest, room.roomId, 'Selam')).rejects.toMatchObject({
      status: 403,
      code: 'NOT_A_MEMBER',
    });
    await expect(svc.getRoomSnapshot(guest, room.roomId)).rejects.toMatchObject({
      status: 403,
      code: 'NOT_A_MEMBER',
    });
  });

  it('starts a real multiplayer word game with private racks and server-only tile bag separated from room doc', async () => {
    const { repo, rooms, engineStates, racks } = createMemoryRepo();
    const svc = createRoomService(repo);

    const { room } = await svc.createRoom(host, {
      gameId: 'word-game',
      visibility: 'public',
      maxPlayers: 3,
      language: 'tr',
    });

    await expect(svc.performAction(host, room.roomId, { type: 'start' })).rejects.toMatchObject({
      status: 400,
      code: 'NOT_ENOUGH_PLAYERS',
    });

    await svc.joinRoom(guest, room.roomId);
    const started = await svc.performAction(host, room.roomId, { type: 'start' });
    expect(started.room.status).toBe('playing');
    expect(started.room.version).toBe(3);
    expect(started.room.turnStartedAt).toBeTypeOf('number');
    expect(started.room.gameState?.players.map((p) => p.id)).toEqual(['u-host', 'u-guest']);

    // Public room doc must NEVER leak tile bag or any player's private rack
    const storedRoom = rooms.get(room.roomId)!;
    expect(storedRoom.gameState?.bag).toEqual([]);
    expect(storedRoom.bagCount).toBe(86);
    expect(storedRoom.gameState?.players.every((p) => p.rack.length === 0)).toBe(true);

    // Real bag lives in server-only engineStates and each player's 7 tiles live in their own rack doc
    expect(engineStates.get(room.roomId)?.bag).toHaveLength(86);
    expect(racks.get(`${room.roomId}::u-host`)?.rack).toHaveLength(7);
    expect(racks.get(`${room.roomId}::u-guest`)?.rack).toHaveLength(7);

    // Snapshot returns caller's own rack + serverNow (+ optional messages)
    const hostSnap = await svc.getRoomSnapshot(host, room.roomId);
    expect(hostSnap.rack).toHaveLength(7);
    expect(hostSnap.serverNow).toBeTypeOf('number');
    expect(hostSnap.messages).toBeUndefined();

    await svc.sendChatMessage(host, room.roomId, 'Merhaba!');
    const hostSnapWithChat = await svc.getRoomSnapshot(host, room.roomId, {
      includeMessages: true,
    });
    expect(hostSnapWithChat.messages).toHaveLength(1);
    expect(hostSnapWithChat.messages?.[0].text).toBe('Merhaba!');
  });

  it('parses bare room codes, query strings, and full invite URLs safely', () => {
    expect(parseInviteInput('r_abc123XYZ')).toEqual({ roomId: 'r_abc123XYZ', inviteToken: null });
    expect(
      parseInviteInput('https://playtogether.app/?room=r_abc123&invite=secretToken99'),
    ).toEqual({ roomId: 'r_abc123', inviteToken: 'secretToken99' });
    expect(parseInviteInput('?room=r_abc123')).toEqual({ roomId: 'r_abc123', inviteToken: null });
    expect(parseInviteInput('invalid room id!!')).toBeNull();
    expect(parseInviteInput('')).toBeNull();
  });

  it('enforces sliding-window rate limiting and recovers after window elapses', () => {
    let now = 0;
    const limiter = createRateLimiter({ windowMs: 1000, maxRequests: 2, nowFn: () => now });

    expect(limiter.check('u1').allowed).toBe(true);
    expect(limiter.check('u1').allowed).toBe(true);
    const blocked = limiter.check('u1');
    expect(blocked.allowed).toBe(false);
    expect(blocked.retryAfterMs).toBeGreaterThan(0);

    // Different key unaffected
    expect(limiter.check('u2').allowed).toBe(true);

    // Window slides past
    now = 1001;
    expect(limiter.check('u1').allowed).toBe(true);
  });

  it('deduplicates repeated commandId and rejects stale expectedVersion with 409 VERSION_CONFLICT', async () => {
    const { repo } = createMemoryRepo();
    const svc = createRoomService(repo);

    const { room } = await svc.createRoom(host, {
      gameId: 'word-game',
      visibility: 'public',
      maxPlayers: 2,
      language: 'tr',
    });
    await svc.joinRoom(guest, room.roomId);
    const started = await svc.performAction(host, room.roomId, {
      type: 'start',
      commandId: 'cmd_start_0001',
      expectedVersion: 2,
    });

    const gs = started.room.gameState!;
    const activeUid = gs.players[gs.currentPlayerIndex].id;
    const activeCaller = activeUid === host.uid ? host : guest;
    const startVersion = started.room.version;

    // Repeated start command is deduplicated safely
    const replayStart = await svc.performAction(host, room.roomId, {
      type: 'start',
      commandId: 'cmd_start_0001',
      expectedVersion: 2,
    });
    expect(replayStart.deduplicated).toBe(true);
    expect(replayStart.room.version).toBe(startVersion);

    // Valid pass with commandId advances turn once
    const firstPass = await svc.performAction(activeCaller, room.roomId, {
      type: 'pass',
      commandId: 'cmd_pass_0001',
      expectedVersion: startVersion,
    });
    expect(firstPass.deduplicated).toBeUndefined();
    expect(firstPass.room.version).toBe(startVersion + 1);
    const turnAfterFirstPass = firstPass.room.gameState!.turnNumber;

    // Retrying exact same pass commandId must NOT advance turn a second time
    const replayPass = await svc.performAction(activeCaller, room.roomId, {
      type: 'pass',
      commandId: 'cmd_pass_0001',
      expectedVersion: startVersion,
    });
    expect(replayPass.deduplicated).toBe(true);
    expect(replayPass.room.gameState!.turnNumber).toBe(turnAfterFirstPass);

    // New commandId with stale expectedVersion must return 409 VERSION_CONFLICT
    await expect(
      svc.performAction(activeCaller, room.roomId, {
        type: 'pass',
        commandId: 'cmd_pass_0002',
        expectedVersion: startVersion,
      }),
    ).rejects.toMatchObject({
      status: 409,
      code: 'VERSION_CONFLICT',
      currentVersion: startVersion + 1,
    });
  });

  it('preserves turnStartedAt across shuffle/chat/leave and enforces strict server timeout clock', async () => {
    let now = 5_000_000;
    const { repo } = createMemoryRepo();
    const svc = createRoomService(repo, () => now);

    const { room } = await svc.createRoom(host, {
      gameId: 'word-game',
      visibility: 'public',
      maxPlayers: 3,
      language: 'tr',
      turnDurationSec: 60,
    });
    await svc.joinRoom(guest, room.roomId);
    await svc.joinRoom(third, room.roomId);
    const started = await svc.performAction(host, room.roomId, { type: 'start' });
    const initialTurnStart = started.room.turnStartedAt;
    expect(initialTurnStart).toBe(now);

    const gs = started.room.gameState!;
    const activeUid = gs.players[gs.currentPlayerIndex].id;
    const activeCaller = activeUid === host.uid ? host : activeUid === guest.uid ? guest : third;
    const otherCaller = activeUid === host.uid ? guest : host;

    // Advance 30s -> shuffle, chat, and another player leaving must NOT reset turnStartedAt
    now += 30_000;
    const afterShuffle = await svc.performAction(activeCaller, room.roomId, { type: 'shuffle' });
    expect(afterShuffle.room.turnStartedAt).toBe(initialTurnStart);

    await svc.sendChatMessage(activeCaller, room.roomId, 'Düşünüyorum');
    const afterChat = await svc.getRoomSnapshot(activeCaller, room.roomId);
    expect(afterChat.room.turnStartedAt).toBe(initialTurnStart);

    // Non-active third player leaves -> timer still anchored to initialTurnStart
    const leavingPlayer = activeUid === third.uid ? guest : third;
    const afterLeave = await svc.leaveRoom(leavingPlayer, room.roomId);
    expect(afterLeave.room?.turnStartedAt).toBe(initialTurnStart);

    // Premature timeout rejected even for the active turn owner (at 30s of 60s)
    await expect(
      svc.performAction(activeCaller, room.roomId, { type: 'timeout' }),
    ).rejects.toMatchObject({ status: 403, code: 'TIMEOUT_NOT_ELAPSED' });

    // Still rejected at 59.9s (no early buffer)
    now = initialTurnStart! + 59_900;
    await expect(
      svc.performAction(otherCaller, room.roomId, { type: 'timeout' }),
    ).rejects.toMatchObject({ status: 403, code: 'TIMEOUT_NOT_ELAPSED' });

    // Allowed at exact 60s even when triggered by another member (unblocks offline player)
    now = initialTurnStart! + 60_000;
    const afterTimeout = await svc.performAction(otherCaller, room.roomId, { type: 'timeout' });
    expect(afterTimeout.room.gameState?.turnNumber).toBe(gs.turnNumber + 1);
    expect(afterTimeout.room.turnStartedAt).toBe(now);
  });

  it('rejects malformed command payloads with clear 400 error codes', async () => {
    const { repo } = createMemoryRepo();
    const svc = createRoomService(repo);

    const { room } = await svc.createRoom(host, {
      gameId: 'word-game',
      visibility: 'public',
      maxPlayers: 2,
    });
    await svc.joinRoom(guest, room.roomId);
    await svc.performAction(host, room.roomId, { type: 'start' });

    await expect(svc.performAction(host, room.roomId, null)).rejects.toMatchObject({
      status: 400,
      code: 'INVALID_ACTION',
    });
    await expect(
      svc.performAction(host, room.roomId, { type: 'pass', commandId: 'bad' }),
    ).rejects.toMatchObject({ status: 400, code: 'INVALID_COMMAND_ID' });
    await expect(
      svc.performAction(host, room.roomId, { type: 'pass', expectedVersion: 0 }),
    ).rejects.toMatchObject({ status: 400, code: 'INVALID_VERSION' });
    await expect(
      svc.performAction(host, room.roomId, { type: 'swap', tileIds: [] }),
    ).rejects.toMatchObject({ status: 400, code: 'INVALID_PAYLOAD' });
    await expect(
      svc.performAction(host, room.roomId, { type: 'play', placements: [] }),
    ).rejects.toMatchObject({ status: 400, code: 'NO_TILES_PLACED' });
  });

  it('never writes explicit undefined properties into Firestore-bound room, engine, or rack docs', async () => {
    function assertNoUndefined(value: unknown, path = 'root'): void {
      if (value === undefined) {
        throw new Error(`Found forbidden undefined value at ${path}`);
      }
      if (Array.isArray(value)) {
        value.forEach((item, idx) => assertNoUndefined(item, `${path}[${idx}]`));
        return;
      }
      if (value && typeof value === 'object') {
        for (const [k, v] of Object.entries(value as Record<string, unknown>)) {
          if (v === undefined) {
            throw new Error(`Found forbidden undefined value at ${path}.${k}`);
          }
          assertNoUndefined(v, `${path}.${k}`);
        }
      }
    }

    let now = 9_000_000;
    const { repo, rooms, engineStates, racks } = createMemoryRepo();
    const svc = createRoomService(repo, () => now);

    const { room } = await svc.createRoom(host, {
      gameId: 'word-game',
      visibility: 'public',
      maxPlayers: 2,
      language: 'tr',
      turnDurationSec: 60,
    });
    assertNoUndefined(rooms.get(room.roomId), 'room.create');

    await svc.joinRoom(guest, room.roomId);
    await svc.performAction(host, room.roomId, { type: 'start' });
    assertNoUndefined(rooms.get(room.roomId), 'room.start');
    assertNoUndefined(engineStates.get(room.roomId), 'engine.start');
    for (const [k, r] of racks.entries()) assertNoUndefined(r, `rack.start.${k}`);

    const gs1 = rooms.get(room.roomId)!.gameState!;
    const active1 = gs1.players[gs1.currentPlayerIndex].id === host.uid ? host : guest;
    await svc.performAction(active1, room.roomId, { type: 'shuffle' });
    assertNoUndefined(rooms.get(room.roomId), 'room.shuffle');

    await svc.performAction(active1, room.roomId, { type: 'pass' });
    assertNoUndefined(rooms.get(room.roomId), 'room.pass');

    const gs2 = rooms.get(room.roomId)!.gameState!;
    const active2 = gs2.players[gs2.currentPlayerIndex].id === host.uid ? host : guest;
    const active2Rack = racks.get(`${room.roomId}::${active2.uid}`)!.rack;
    await svc.performAction(active2, room.roomId, { type: 'swap', tileIds: [active2Rack[0].id] });
    assertNoUndefined(rooms.get(room.roomId), 'room.swap');

    now += 61_000;
    await svc.performAction(active1, room.roomId, { type: 'timeout' });
    assertNoUndefined(rooms.get(room.roomId), 'room.timeout');
    assertNoUndefined(engineStates.get(room.roomId), 'engine.timeout');
    for (const [k, r] of racks.entries()) assertNoUndefined(r, `rack.timeout.${k}`);
  });

  it('stores custom avatar/color, disambiguates duplicate names, and avoids identical generic Oyuncu labels', async () => {
    const { repo } = createMemoryRepo();
    const svc = createRoomService(repo);

    // Custom avatar + color on create
    const { room } = await svc.createRoom(host, {
      gameId: 'word-game',
      visibility: 'public',
      maxPlayers: 4,
      displayName: '  Deniz  ',
      avatar: '🦊',
      color: '#C4633E',
    });
    expect(room.members[0].displayName).toBe('Deniz');
    expect(room.members[0].avatar).toBe('🦊');
    expect(room.members[0].color).toBe('#C4633E');

    // Duplicate name gets disambiguated cleanly
    const afterGuest = await svc.joinRoom(guest, room.roomId, null, 'Deniz', '🦉', '#4E47A8');
    expect(afterGuest.room.members[1].displayName).toBe('Deniz (2)');
    expect(afterGuest.room.members[1].avatar).toBe('🦉');
    expect(afterGuest.room.members[1].color).toBe('#4E47A8');

    // Empty / generic 'Oyuncu' falls back to numbered Oyuncu N
    const genericCaller1: CallerIdentity = { uid: 'u_gen1', displayName: 'Oyuncu' };
    const genericCaller2: CallerIdentity = { uid: 'u_gen2', displayName: '' };
    const afterGen1 = await svc.joinRoom(genericCaller1, room.roomId, null, 'oyuncu');
    const afterGen2 = await svc.joinRoom(genericCaller2, room.roomId, null, '  ');
    expect(afterGen1.room.members[2].displayName).toBe('Oyuncu 3');
    expect(afterGen2.room.members[3].displayName).toBe('Oyuncu 4');
  });

  it('updates member profile across room.members and active gameState while preserving turnStartedAt', async () => {
    let now = 2_000_000;
    const { repo } = createMemoryRepo();
    const svc = createRoomService(repo, () => now);

    const { room } = await svc.createRoom(host, {
      gameId: 'word-game',
      visibility: 'public',
      maxPlayers: 2,
      turnDurationSec: 60,
      displayName: 'Mert',
      avatar: '🦁',
      color: '#B37B18',
    });
    await svc.joinRoom(guest, room.roomId, null, 'Zeynep', '🐱', '#BE4E5D');
    const started = await svc.performAction(host, room.roomId, { type: 'start' });
    const initialTurnStart = started.room.turnStartedAt;

    now += 25_000;
    const updated = await svc.updateMemberProfile(guest, room.roomId, {
      displayName: '  Zeynep   Kaya ',
      avatar: '🦋',
      color: '#3B6E9C',
    });

    // Preserves turnStartedAt and increments version
    expect(updated.room.turnStartedAt).toBe(initialTurnStart);
    expect(updated.room.version).toBe(started.room.version + 1);

    // Syncs room.members
    const member = updated.room.members.find((m) => m.uid === guest.uid);
    expect(member).toMatchObject({
      displayName: 'Zeynep Kaya',
      avatar: '🦋',
      color: '#3B6E9C',
    });

    // Syncs gameState.players and startingDraw
    const gsPlayer = updated.room.gameState?.players.find((p) => p.id === guest.uid);
    expect(gsPlayer).toMatchObject({
      name: 'Zeynep Kaya',
      avatar: '🦋',
      color: '#3B6E9C',
    });
    const drawEntry = updated.room.gameState?.startingDraw?.find((d) => d.playerId === guest.uid);
    if (drawEntry) {
      expect(drawEntry.playerName).toBe('Zeynep Kaya');
    }

    // Disambiguates when renaming to existing member's name
    const collision = await svc.updateMemberProfile(guest, room.roomId, {
      displayName: 'mert',
      avatar: '🐼',
      color: '#2E5B4F',
    });
    expect(collision.room.members.find((m) => m.uid === guest.uid)?.displayName).toBe('mert (2)');

    // Rejects non-members, generic 'Oyuncu', too-short names, and invalid avatars
    await expect(
      svc.updateMemberProfile(third, room.roomId, {
        displayName: 'Selin',
        avatar: '🦄',
        color: '#6E4BA8',
      }),
    ).rejects.toMatchObject({ status: 403, code: 'NOT_A_MEMBER' });

    await expect(
      svc.updateMemberProfile(host, room.roomId, { displayName: 'Oyuncu' }),
    ).rejects.toMatchObject({ status: 400, code: 'INVALID_NAME' });

    await expect(
      svc.updateMemberProfile(host, room.roomId, { displayName: 'A' }),
    ).rejects.toMatchObject({ status: 400, code: 'INVALID_NAME' });

    await expect(
      svc.updateMemberProfile(host, room.roomId, {
        displayName: 'Mert',
        avatar: 'not-an-avatar',
      }),
    ).rejects.toMatchObject({ status: 400, code: 'INVALID_AVATAR' });
  });

  it('deduplicates repeated sendChatMessage requests with the same clientMessageId', async () => {
    const { repo, rooms, messages } = createMemoryRepo();
    const svc = createRoomService(repo);

    const { room } = await svc.createRoom(host, {
      gameId: 'word-game',
      visibility: 'public',
      maxPlayers: 2,
    });
    await svc.joinRoom(guest, room.roomId);

    const first = await svc.sendChatMessage(host, room.roomId, 'Selam!', 'cmsg_unique_0001');
    const duplicate = await svc.sendChatMessage(host, room.roomId, 'Selam!', 'cmsg_unique_0001');

    expect(duplicate.id).toBe(first.id);
    expect(messages.get(room.roomId)).toHaveLength(1);
    expect(rooms.get(room.roomId)?.messageCount).toBe(1);

    // Different caller using same clientMessageId produces a separate deterministic message ID
    const fromGuest = await svc.sendChatMessage(guest, room.roomId, 'Selam!', 'cmsg_unique_0001');
    expect(fromGuest.id).not.toBe(first.id);
    expect(messages.get(room.roomId)).toHaveLength(2);
    expect(rooms.get(room.roomId)?.messageCount).toBe(2);

    // Rejects invalid clientMessageId
    await expect(
      svc.sendChatMessage(host, room.roomId, 'Test', 'bad'),
    ).rejects.toMatchObject({ status: 400, code: 'INVALID_COMMAND_ID' });
  });
});
