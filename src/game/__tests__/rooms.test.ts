import { describe, expect, it } from 'vitest';
import { createRateLimiter } from '../../../server/rateLimit';
import {
  createRoomService,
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

    // Snapshot returns caller's own rack + serverNow
    const hostSnap = await svc.getRoomSnapshot(host, room.roomId);
    expect(hostSnap.rack).toHaveLength(7);
    expect(hostSnap.serverNow).toBeTypeOf('number');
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
});
