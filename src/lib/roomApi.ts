import {
  CONTRACT_VERSION,
  type ChatMessageDoc,
  type CreateRoomRequest,
  type CreateRoomResponse,
  type HealthResponse,
  type JoinRoomResponse,
  type PlayerRackDoc,
  type PublicRoomSummary,
  type RoomActionResponse,
  type RoomCommand,
  type RoomDoc,
  type RoomMember,
  type RoomSnapshotResponse,
  type RoomStatus,
  type RoomVisibility,
} from '../shared/roomContracts';
import { auth } from './firebase';

export { CONTRACT_VERSION };
export type {
  ChatMessageDoc,
  CreateRoomRequest,
  CreateRoomResponse,
  HealthResponse,
  JoinRoomResponse,
  PlayerRackDoc,
  PublicRoomSummary,
  RoomActionResponse,
  RoomCommand,
  RoomDoc,
  RoomMember,
  RoomSnapshotResponse,
  RoomStatus,
  RoomVisibility,
};

export interface ApiError extends Error {
  status: number;
  code: string;
  invalidWords?: string[];
  currentVersion?: number;
}

async function parseErrorResponse(res: Response): Promise<ApiError> {
  const data = (await res.json().catch(() => ({}))) as Record<string, unknown>;
  const err = new Error(
    typeof data.message === 'string' ? data.message : 'İşlem tamamlanamadı.',
  ) as ApiError;
  err.status = res.status;
  err.code = typeof data.code === 'string' ? data.code : 'REQUEST_FAILED';
  if (Array.isArray(data.invalidWords)) {
    err.invalidWords = data.invalidWords.map(String);
  }
  if (typeof data.currentVersion === 'number') {
    err.currentVersion = data.currentVersion;
  }
  return err;
}

async function authFetch<T>(url: string, init: RequestInit = {}): Promise<T> {
  const user = auth.currentUser;
  if (!user) {
    const err = new Error('Devam etmek için Google ile giriş yapmalısınız.') as ApiError;
    err.status = 401;
    err.code = 'UNAUTHENTICATED';
    throw err;
  }

  const idToken = await user.getIdToken();
  const res = await fetch(url, {
    ...init,
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${idToken}`,
      ...(init.headers ?? {}),
    },
  });

  if (!res.ok) {
    throw await parseErrorResponse(res);
  }

  return (await res.json()) as T;
}

export async function getHealthApi(): Promise<HealthResponse> {
  const res = await fetch('/api/health', { method: 'GET', cache: 'no-store' });
  if (!res.ok) throw await parseErrorResponse(res);
  return (await res.json()) as HealthResponse;
}

export async function getPublicRoomsApi(gameId?: string): Promise<PublicRoomSummary[]> {
  const qs = gameId ? `?gameId=${encodeURIComponent(gameId)}` : '';
  const res = await fetch(`/api/rooms/public${qs}`, { method: 'GET', cache: 'no-store' });
  if (!res.ok) throw await parseErrorResponse(res);
  const data = (await res.json()) as { rooms?: PublicRoomSummary[] };
  return Array.isArray(data.rooms) ? data.rooms : [];
}

export async function createRoomApi(input: CreateRoomRequest): Promise<CreateRoomResponse> {
  return authFetch('/api/rooms', {
    method: 'POST',
    body: JSON.stringify(input),
  });
}

export async function joinRoomApi(
  roomId: string,
  inviteToken?: string | null,
  displayName?: string,
): Promise<JoinRoomResponse> {
  return authFetch(`/api/rooms/${encodeURIComponent(roomId)}/join`, {
    method: 'POST',
    body: JSON.stringify({
      inviteToken: inviteToken ?? null,
      ...(displayName?.trim() ? { displayName: displayName.trim() } : {}),
    }),
  });
}

export async function getRoomSnapshotApi(roomId: string): Promise<RoomSnapshotResponse> {
  return authFetch(`/api/rooms/${encodeURIComponent(roomId)}/snapshot`, {
    method: 'GET',
    cache: 'no-store',
  });
}

export async function getInviteApi(roomId: string): Promise<{ inviteToken: string | null }> {
  return authFetch(`/api/rooms/${encodeURIComponent(roomId)}/invite`, {
    method: 'GET',
  });
}

export async function leaveRoomApi(
  roomId: string,
): Promise<{ deleted: boolean; room: RoomDoc | null }> {
  return authFetch(`/api/rooms/${encodeURIComponent(roomId)}/leave`, {
    method: 'POST',
    keepalive: true,
  });
}

export async function closeRoomApi(roomId: string): Promise<{ deleted: true }> {
  return authFetch(`/api/rooms/${encodeURIComponent(roomId)}/close`, {
    method: 'POST',
  });
}

export async function roomActionApi(
  roomId: string,
  payload: RoomCommand,
): Promise<RoomActionResponse> {
  return authFetch(`/api/rooms/${encodeURIComponent(roomId)}/action`, {
    method: 'POST',
    body: JSON.stringify(payload),
  });
}

export async function sendChatMessageApi(
  roomId: string,
  text: string,
): Promise<{ message: ChatMessageDoc }> {
  return authFetch(`/api/rooms/${encodeURIComponent(roomId)}/messages`, {
    method: 'POST',
    body: JSON.stringify({ text }),
  });
}
