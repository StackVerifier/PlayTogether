import type { Tile } from '../game/types';
import type { ChatMessageDoc, RoomDoc } from '../shared/roomContracts';

export interface RoomStreamHandlers {
  getToken: () => Promise<string>;
  onOpen?: () => void;
  onActivity?: () => void;
  onRoom: (room: RoomDoc, serverNow: number) => void;
  onRack: (rack: Tile[]) => void;
  onMessages: (messages: ChatMessageDoc[]) => void;
  onRoomDeleted: () => void;
  onError?: (err: Error) => void;
}

/**
 * Opens an authenticated Server-Sent Events stream for real-time room, rack,
 * and mini-chat updates without requiring a browser Firebase Auth session.
 */
export function subscribeRoomStream(
  roomId: string,
  handlers: RoomStreamHandlers,
): () => void {
  const controller = new AbortController();
  let stopped = false;

  const dispatchFrame = (eventName: string, rawData: string) => {
    if (!rawData) return;
    try {
      const data = JSON.parse(rawData) as Record<string, unknown>;
      if (eventName === 'room' && data.room) {
        handlers.onRoom(
          data.room as RoomDoc,
          typeof data.serverNow === 'number' ? data.serverNow : Date.now(),
        );
      } else if (eventName === 'rack' && Array.isArray(data.rack)) {
        handlers.onRack(data.rack as Tile[]);
      } else if (eventName === 'messages' && Array.isArray(data.messages)) {
        handlers.onMessages(data.messages as ChatMessageDoc[]);
      } else if (eventName === 'room-deleted') {
        stopped = true;
        handlers.onRoomDeleted();
      }
    } catch {
      // ignore malformed SSE chunk
    }
  };

  void (async () => {
    try {
      const token = await handlers.getToken();
      if (stopped) return;

      const res = await fetch(`/api/rooms/${encodeURIComponent(roomId)}/stream`, {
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
      handlers.onActivity?.();

      const reader = res.body.getReader();
      const decoder = new TextDecoder('utf-8');
      let buffer = '';

      while (!stopped) {
        const { value, done } = await reader.read();
        if (done) break;
        handlers.onActivity?.();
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
