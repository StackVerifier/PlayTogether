import type {
  DrawCreateRoomRequest,
  DrawCreateRoomResponse,
  DrawGuessResponse,
  DrawJoinRoomResponse,
  DrawOp,
  DrawPublicRoomSummary,
  DrawReaction,
  DrawRoomView,
  DrawSnapshotResponse,
} from '../draw/types';
import { rememberRoomToken } from './guestSession';
import { getAuthBearerToken, type ApiError } from './roomApi';

async function parseError(res: Response): Promise<ApiError> {
  const data = (await res.json().catch(() => ({}))) as Record<string, unknown>;
  const err = new Error(
    typeof data.message === 'string' ? data.message : 'İşlem tamamlanamadı.',
  ) as ApiError;
  err.status = res.status;
  err.code = typeof data.code === 'string' ? data.code : 'REQUEST_FAILED';
  return err;
}

async function drawFetchWithToken<T>(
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
  if (!res.ok) throw await parseError(res);
  return { data: (await res.json()) as T, token };
}

async function drawFetch<T>(
  url: string,
  init: RequestInit = {},
  roomId?: string,
): Promise<T> {
  const { data } = await drawFetchWithToken<T>(url, init, undefined, roomId);
  return data;
}

export async function getPublicDrawRoomsApi(): Promise<DrawPublicRoomSummary[]> {
  const res = await fetch('/api/draw/rooms/public', { method: 'GET', cache: 'no-store' });
  if (!res.ok) throw await parseError(res);
  const data = (await res.json()) as { rooms?: DrawPublicRoomSummary[] };
  return Array.isArray(data.rooms) ? data.rooms : [];
}

export async function createDrawRoomApi(
  input: DrawCreateRoomRequest,
): Promise<DrawCreateRoomResponse> {
  const { data, token } = await drawFetchWithToken<DrawCreateRoomResponse>(
    '/api/draw/rooms',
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

export async function joinDrawRoomApi(
  roomId: string,
  inviteToken?: string | null,
  displayName?: string,
  profile?: { avatar?: string; color?: string },
): Promise<DrawJoinRoomResponse> {
  const { data, token } = await drawFetchWithToken<DrawJoinRoomResponse>(
    `/api/draw/rooms/${encodeURIComponent(roomId)}/join`,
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

export async function getDrawSnapshotApi(roomId: string): Promise<DrawSnapshotResponse> {
  return drawFetch<DrawSnapshotResponse>(
    `/api/draw/rooms/${encodeURIComponent(roomId)}/snapshot`,
    { method: 'GET', cache: 'no-store' },
    roomId,
  );
}

export async function leaveDrawRoomApi(roomId: string): Promise<{ deleted: boolean }> {
  return drawFetch(
    `/api/draw/rooms/${encodeURIComponent(roomId)}/leave`,
    { method: 'POST', keepalive: true },
    roomId,
  );
}

export async function closeDrawRoomApi(roomId: string): Promise<{ deleted: true }> {
  return drawFetch(
    `/api/draw/rooms/${encodeURIComponent(roomId)}/close`,
    { method: 'POST' },
    roomId,
  );
}

export async function kickDrawPlayerApi(
  roomId: string,
  targetUid: string,
): Promise<{ room: DrawRoomView }> {
  return drawFetch(
    `/api/draw/rooms/${encodeURIComponent(roomId)}/kick`,
    { method: 'POST', body: JSON.stringify({ targetUid }) },
    roomId,
  );
}

export async function startDrawGameApi(roomId: string): Promise<{ room: DrawRoomView }> {
  return drawFetch(
    `/api/draw/rooms/${encodeURIComponent(roomId)}/start`,
    { method: 'POST' },
    roomId,
  );
}

export async function restartDrawGameApi(roomId: string): Promise<{ room: DrawRoomView }> {
  return drawFetch(
    `/api/draw/rooms/${encodeURIComponent(roomId)}/restart`,
    { method: 'POST' },
    roomId,
  );
}

export async function pickDrawWordApi(
  roomId: string,
  choiceIndex: number,
): Promise<{ room: DrawRoomView }> {
  return drawFetch(
    `/api/draw/rooms/${encodeURIComponent(roomId)}/pick`,
    { method: 'POST', body: JSON.stringify({ choiceIndex }) },
    roomId,
  );
}

export async function pushDrawOpsApi(
  roomId: string,
  ops: DrawOp[],
): Promise<{ accepted: number }> {
  return drawFetch(
    `/api/draw/rooms/${encodeURIComponent(roomId)}/stroke`,
    { method: 'POST', body: JSON.stringify({ ops }) },
    roomId,
  );
}

export async function submitDrawGuessApi(
  roomId: string,
  text: string,
  clientMessageId?: string,
): Promise<DrawGuessResponse> {
  return drawFetch(
    `/api/draw/rooms/${encodeURIComponent(roomId)}/guess`,
    {
      method: 'POST',
      body: JSON.stringify({
        text,
        ...(clientMessageId ? { clientMessageId } : {}),
      }),
    },
    roomId,
  );
}

export async function sendDrawReactionApi(
  roomId: string,
  emoji: string,
): Promise<{ reaction: DrawReaction }> {
  return drawFetch(
    `/api/draw/rooms/${encodeURIComponent(roomId)}/reaction`,
    { method: 'POST', body: JSON.stringify({ emoji }) },
    roomId,
  );
}

export interface DrawStreamHandlers {
  getToken: () => Promise<string>;
  onOpen?: () => void;
  onInit: (room: DrawRoomView, drawOps: DrawOp[]) => void;
  onState: (room: DrawRoomView) => void;
  onDrawOps: (ops: DrawOp[]) => void;
  onReaction: (reaction: DrawReaction) => void;
  onRoomDeleted: (reason?: string) => void;
  onError?: (err: Error) => void;
}

export function subscribeDrawStream(
  roomId: string,
  handlers: DrawStreamHandlers,
): () => void {
  const controller = new AbortController();
  let stopped = false;

  const dispatchFrame = (eventName: string, rawData: string) => {
    if (!rawData) return;
    try {
      const data = JSON.parse(rawData) as Record<string, unknown>;
      if (eventName === 'init' && data.room) {
        handlers.onInit(
          data.room as DrawRoomView,
          Array.isArray(data.drawOps) ? (data.drawOps as DrawOp[]) : [],
        );
      } else if (eventName === 'state' && data.room) {
        handlers.onState(data.room as DrawRoomView);
      } else if (eventName === 'draw-ops' && Array.isArray(data.ops)) {
        handlers.onDrawOps(data.ops as DrawOp[]);
      } else if (eventName === 'reaction' && data.reaction) {
        handlers.onReaction(data.reaction as DrawReaction);
      } else if (eventName === 'room-deleted') {
        stopped = true;
        handlers.onRoomDeleted(typeof data.reason === 'string' ? data.reason : undefined);
      }
    } catch {
      // ignore malformed SSE chunk
    }
  };

  void (async () => {
    try {
      const token = await handlers.getToken();
      if (stopped) return;

      const res = await fetch(`/api/draw/rooms/${encodeURIComponent(roomId)}/stream`, {
        method: 'GET',
        headers: {
          Accept: 'text/event-stream',
          Authorization: `Bearer ${token}`,
        },
        cache: 'no-store',
        signal: controller.signal,
      });

      if (res.status === 404 || res.status === 403) {
        stopped = true;
        handlers.onRoomDeleted();
        return;
      }

      if (!res.ok || !res.body) {
        throw new Error(`Stream HTTP ${res.status}`);
      }

      handlers.onOpen?.();

      const reader = res.body.getReader();
      const decoder = new TextDecoder('utf-8');
      let buffer = '';

      while (!stopped) {
        const { value, done } = await reader.read();
        if (done) break;
        buffer += decoder.decode(value, { stream: true });

        let boundary = buffer.indexOf('\n\n');
        while (boundary !== -1) {
          const block = buffer.slice(0, boundary);
          buffer = buffer.slice(boundary + 2);

          let eventName = 'message';
          const dataLines: string[] = [];
          for (const line of block.split('\n')) {
            if (line.startsWith(':')) continue;
            if (line.startsWith('event:')) {
              eventName = line.slice(6).trim();
            } else if (line.startsWith('data:')) {
              dataLines.push(line.slice(5).trim());
            }
          }

          if (dataLines.length > 0) {
            dispatchFrame(eventName, dataLines.join('\n'));
          }

          boundary = buffer.indexOf('\n\n');
        }
      }

      if (!stopped) {
        handlers.onError?.(new Error('Stream closed'));
      }
    } catch (err) {
      if (stopped || controller.signal.aborted) return;
      handlers.onError?.(err instanceof Error ? err : new Error(String(err)));
    }
  })();

  return () => {
    stopped = true;
    controller.abort();
  };
}
