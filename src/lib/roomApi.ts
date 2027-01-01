import {
  CONTRACT_VERSION,
  type ChatMessageDoc,
  type CreateRoomRequest,
  type CreateRoomResponse,
  type GuestSessionResponse,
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
  type UpdateProfileRequest,
  type UpdateProfileResponse,
} from '../shared/roomContracts';
import { auth } from './firebase';
import { getGuestTokenForRoom, rememberRoomToken } from './guestSession';

export { CONTRACT_VERSION };
export type {
  ChatMessageDoc,
  CreateRoomRequest,
  CreateRoomResponse,
  GuestSessionResponse,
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
  UpdateProfileRequest,
  UpdateProfileResponse,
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

export async function getAuthBearerToken(
  preferredDisplayName?: string,
  roomId?: string,
  profile?: { avatar?: string; color?: string },
): Promise<string> {
  const firebaseUser = auth.currentUser;
  if (firebaseUser) {
    return firebaseUser.getIdToken();
  }
  return getGuestTokenForRoom(preferredDisplayName, roomId, profile);
}

async function authFetchWithToken<T>(
  url: string,
  init: RequestInit = {},
  preferredDisplayName?: string,
  roomId?: string,
  profile?: { avatar?: string; color?: string },
): Promise<{ data: T; token: string }> {
  const token = await getAuthBearerToken(preferredDisplayName, roomId, profile);
  const res = await fetch(url, {
    ...init,
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${token}`,
      ...(init.headers ?? {}),
    },
  });

  if (!res.ok) {
    throw await parseErrorResponse(res);
  }

  return { data: (await res.json()) as T, token };
}

async function authFetch<T>(
  url: string,
  init: RequestInit = {},
  preferredDisplayName?: string,
  roomId?: string,
  profile?: { avatar?: string; color?: string },
): Promise<T> {
  const { data } = await authFetchWithToken<T>(url, init, preferredDisplayName, roomId, profile);
  return data;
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
  const { data, token } = await authFetchWithToken<CreateRoomResponse>(
    '/api/rooms',
    {
      method: 'POST',
      body: JSON.stringify(input),
    },
    input.displayName,
    undefined,
    { avatar: input.avatar, color: input.color },
  );
  if (token.startsWith('gt.')) {
    rememberRoomToken(data.room.roomId, token);
  }
  return data;
}

export async function joinRoomApi(
  roomId: string,
  inviteToken?: string | null,
  displayName?: string,
  profile?: { avatar?: string; color?: string },
): Promise<JoinRoomResponse> {
  const { data, token } = await authFetchWithToken<JoinRoomResponse>(
    `/api/rooms/${encodeURIComponent(roomId)}/join`,
    {
      method: 'POST',
      body: JSON.stringify({
        inviteToken: inviteToken ?? null,
        ...(displayName?.trim() ? { displayName: displayName.trim() } : {}),
        ...(profile?.avatar ? { avatar: profile.avatar } : {}),
        ...(profile?.color ? { color: profile.color } : {}),
      }),
    },
    displayName,
    roomId,
    profile,
  );
  if (token.startsWith('gt.')) {
    rememberRoomToken(data.room.roomId, token);
  }
  return data;
}

export async function updateRoomProfileApi(
  roomId: string,
  payload: UpdateProfileRequest,
): Promise<UpdateProfileResponse> {
  return authFetch(
    `/api/rooms/${encodeURIComponent(roomId)}/profile`,
    {
      method: 'POST',
      body: JSON.stringify(payload),
    },
    payload.displayName,
    roomId,
    { avatar: payload.avatar, color: payload.color },
  );
}

export async function getRoomSnapshotApi(
  roomId: string,
  options?: { includeMessages?: boolean },
): Promise<RoomSnapshotResponse> {
  const qs = options?.includeMessages ? '?includeMessages=1' : '';
  return authFetch(
    `/api/rooms/${encodeURIComponent(roomId)}/snapshot${qs}`,
    {
      method: 'GET',
      cache: 'no-store',
    },
    undefined,
    roomId,
  );
}

export async function getInviteApi(roomId: string): Promise<{ inviteToken: string | null }> {
  return authFetch(
    `/api/rooms/${encodeURIComponent(roomId)}/invite`,
    {
      method: 'GET',
    },
    undefined,
    roomId,
  );
}

export async function leaveRoomApi(
  roomId: string,
): Promise<{ deleted: boolean; room: RoomDoc | null }> {
  return authFetch(
    `/api/rooms/${encodeURIComponent(roomId)}/leave`,
    {
      method: 'POST',
      keepalive: true,
    },
    undefined,
    roomId,
  );
}

export async function closeRoomApi(roomId: string): Promise<{ deleted: true }> {
  return authFetch(
    `/api/rooms/${encodeURIComponent(roomId)}/close`,
    {
      method: 'POST',
    },
    undefined,
    roomId,
  );
}

export async function roomActionApi(
  roomId: string,
  payload: RoomCommand,
): Promise<RoomActionResponse> {
  return authFetch(
    `/api/rooms/${encodeURIComponent(roomId)}/action`,
    {
      method: 'POST',
      body: JSON.stringify(payload),
    },
    undefined,
    roomId,
  );
}

export async function sendChatMessageApi(
  roomId: string,
  text: string,
  clientMessageId?: string,
): Promise<{ message: ChatMessageDoc }> {
  return authFetch(
    `/api/rooms/${encodeURIComponent(roomId)}/messages`,
    {
      method: 'POST',
      body: JSON.stringify({
        text,
        ...(clientMessageId ? { clientMessageId } : {}),
      }),
    },
    undefined,
    roomId,
  );
}
