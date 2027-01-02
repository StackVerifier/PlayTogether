import express, { type NextFunction, type Request, type Response } from 'express';
import { getApps, initializeApp } from 'firebase-admin/app';
import { getAuth } from 'firebase-admin/auth';
import { getFirestore, type Transaction } from 'firebase-admin/firestore';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  CONTRACT_VERSION,
  type GuestSessionResponse,
  type HealthResponse,
} from '../src/shared/roomContracts';
import {
  createGuestToken,
  generateGuestUid,
  isGuestToken,
  verifyGuestToken,
} from './guestAuth';
import { createDrawService } from './drawService';
import { createRateLimiter } from './rateLimit';
import {
  createRoomService,
  makeRoomError,
  ROOM_ID_PATTERN,
  type CallerIdentity,
  type ChatMessageDoc,
  type PlayerRackDoc,
  type RoomDoc,
  type RoomEngineDoc,
  type RoomError,
  type RoomRepository,
  type RoomSecretDoc,
} from './roomService';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const configPath = path.resolve(__dirname, 'firebase-applet-config.json');
const fallbackConfigPath = path.resolve(__dirname, '..', 'firebase-applet-config.json');
const resolvedConfigPath = fs.existsSync(configPath) ? configPath : fallbackConfigPath;
const firebaseConfig = JSON.parse(fs.readFileSync(resolvedConfigPath, 'utf8')) as {
  projectId: string;
  firestoreDatabaseId: string;
};

const adminApp =
  getApps().length > 0
    ? getApps()[0]
    : initializeApp({ projectId: firebaseConfig.projectId });

const adminAuth = getAuth(adminApp);
const adminDb = getFirestore(adminApp, firebaseConfig.firestoreDatabaseId);
adminDb.settings({ ignoreUndefinedProperties: true });

let cachedGuestSecret: string | null = null;
let guestSecretPromise: Promise<string> | null = null;

async function getGuestSigningSecret(): Promise<string> {
  if (cachedGuestSecret) return cachedGuestSecret;
  if (guestSecretPromise) return guestSecretPromise;

  guestSecretPromise = adminDb
    .runTransaction(async (tx) => {
      const ref = adminDb.collection('app_secrets').doc('guest_signing_key');
      const snap = await tx.get(ref);
      const existing = snap.exists ? (snap.data()?.secret as unknown) : null;
      if (typeof existing === 'string' && existing.length >= 32) {
        return existing;
      }
      const created = crypto.randomBytes(32).toString('hex');
      tx.set(ref, { secret: created, createdAt: Date.now() });
      return created;
    })
    .then((secret) => {
      cachedGuestSecret = secret;
      return secret;
    })
    .catch((err) => {
      guestSecretPromise = null;
      throw err;
    });

  return guestSecretPromise;
}

async function deleteSubcollectionInBatches(
  colRef: FirebaseFirestore.CollectionReference,
): Promise<void> {
  while (true) {
    const snap = await colRef.limit(200).get();
    if (snap.empty) break;
    const batch = adminDb.batch();
    snap.docs.forEach((doc) => batch.delete(doc.ref));
    await batch.commit();
    if (snap.size < 200) break;
  }
}

function createFirestoreRepo(tx?: Transaction): RoomRepository {
  return {
    async getRoom(roomId: string): Promise<RoomDoc | null> {
      const ref = adminDb.collection('rooms').doc(roomId);
      const snap = tx ? await tx.get(ref) : await ref.get();
      return snap.exists ? (snap.data() as RoomDoc) : null;
    },

    async saveRoom(room: RoomDoc): Promise<void> {
      const ref = adminDb.collection('rooms').doc(room.roomId);
      if (tx) {
        tx.set(ref, room);
      } else {
        await ref.set(room);
      }
    },

    async listPublicRooms(gameId?: string): Promise<RoomDoc[]> {
      const q: FirebaseFirestore.Query = adminDb
        .collection('rooms')
        .where('visibility', '==', 'public')
        .limit(50);
      const snap = await q.get();
      const rows = snap.docs.map((d) => d.data() as RoomDoc);
      return gameId ? rows.filter((r) => r.gameId === gameId) : rows;
    },

    async getSecret(roomId: string): Promise<RoomSecretDoc | null> {
      const ref = adminDb.collection('room_secrets').doc(roomId);
      const snap = tx ? await tx.get(ref) : await ref.get();
      return snap.exists ? (snap.data() as RoomSecretDoc) : null;
    },

    async saveSecret(secret: RoomSecretDoc): Promise<void> {
      const ref = adminDb.collection('room_secrets').doc(secret.roomId);
      if (tx) {
        tx.set(ref, secret);
      } else {
        await ref.set(secret);
      }
    },

    async getEngineState(roomId: string): Promise<RoomEngineDoc | null> {
      const ref = adminDb.collection('room_engine').doc(roomId);
      const snap = tx ? await tx.get(ref) : await ref.get();
      return snap.exists ? (snap.data() as RoomEngineDoc) : null;
    },

    async saveEngineState(state: RoomEngineDoc): Promise<void> {
      const ref = adminDb.collection('room_engine').doc(state.roomId);
      if (tx) {
        tx.set(ref, state);
      } else {
        await ref.set(state);
      }
    },

    async getPlayerRack(roomId: string, uid: string): Promise<PlayerRackDoc | null> {
      const ref = adminDb.collection('rooms').doc(roomId).collection('racks').doc(uid);
      const snap = tx ? await tx.get(ref) : await ref.get();
      return snap.exists ? (snap.data() as PlayerRackDoc) : null;
    },

    async savePlayerRack(rack: PlayerRackDoc): Promise<void> {
      const ref = adminDb.collection('rooms').doc(rack.roomId).collection('racks').doc(rack.uid);
      if (tx) {
        tx.set(ref, rack);
      } else {
        await ref.set(rack);
      }
    },

    async deletePlayerRack(roomId: string, uid: string): Promise<void> {
      const ref = adminDb.collection('rooms').doc(roomId).collection('racks').doc(uid);
      if (tx) {
        tx.delete(ref);
      } else {
        await ref.delete();
      }
    },

    async getMessage(roomId: string, messageId: string): Promise<ChatMessageDoc | null> {
      const ref = adminDb.collection('rooms').doc(roomId).collection('messages').doc(messageId);
      const snap = tx ? await tx.get(ref) : await ref.get();
      return snap.exists ? (snap.data() as ChatMessageDoc) : null;
    },

    async addMessage(msg: ChatMessageDoc): Promise<void> {
      const ref = adminDb.collection('rooms').doc(msg.roomId).collection('messages').doc(msg.id);
      if (tx) {
        tx.set(ref, msg);
      } else {
        await ref.set(msg);
      }
    },

    async listMessages(roomId: string): Promise<ChatMessageDoc[]> {
      const q = adminDb
        .collection('rooms')
        .doc(roomId)
        .collection('messages')
        .orderBy('createdAt', 'asc')
        .limitToLast(100);
      const snap = tx ? await tx.get(q) : await q.get();
      return snap.docs.map((d) => d.data() as ChatMessageDoc);
    },

    async deleteRoomDoc(roomId: string): Promise<void> {
      const ref = adminDb.collection('rooms').doc(roomId);
      if (tx) {
        tx.delete(ref);
      } else {
        await ref.delete();
      }
    },

    async deleteRoomCompletely(roomId: string): Promise<void> {
      const roomRef = adminDb.collection('rooms').doc(roomId);
      await deleteSubcollectionInBatches(roomRef.collection('messages'));
      await deleteSubcollectionInBatches(roomRef.collection('racks'));

      const finalBatch = adminDb.batch();
      finalBatch.delete(adminDb.collection('room_secrets').doc(roomId));
      finalBatch.delete(adminDb.collection('room_engine').doc(roomId));
      finalBatch.delete(roomRef);
      await finalBatch.commit();
    },

    async runInTransaction<T>(fn: (txRepo: RoomRepository) => Promise<T>): Promise<T> {
      return adminDb.runTransaction(async (innerTx) => fn(createFirestoreRepo(innerTx)));
    },
  };
}

const roomService = createRoomService(createFirestoreRepo());
const drawService = createDrawService();

const limiters = {
  guestSession: createRateLimiter({ windowMs: 60_000, maxRequests: 30 }),
  publicList: createRateLimiter({ windowMs: 60_000, maxRequests: 60 }),
  create: createRateLimiter({ windowMs: 60_000, maxRequests: 15 }),
  join: createRateLimiter({ windowMs: 60_000, maxRequests: 20 }),
  action: createRateLimiter({ windowMs: 60_000, maxRequests: 60 }),
  messages: createRateLimiter({ windowMs: 60_000, maxRequests: 30 }),
  drawStroke: createRateLimiter({ windowMs: 60_000, maxRequests: 360 }),
  drawGuess: createRateLimiter({ windowMs: 60_000, maxRequests: 45 }),
  drawReaction: createRateLimiter({ windowMs: 60_000, maxRequests: 30 }),
};

interface AuthedRequest extends Request {
  caller?: CallerIdentity;
}

function makeRateLimitMiddleware(limiter: ReturnType<typeof createRateLimiter>) {
  return (req: AuthedRequest, res: Response, next: NextFunction): void => {
    const key = req.caller?.uid || req.ip || 'anon';
    const result = limiter.check(key);
    if (!result.allowed) {
      res.setHeader('Retry-After', String(Math.ceil(result.retryAfterMs / 1000)));
      res.status(429).json({
        code: 'RATE_LIMITED',
        message: 'Çok fazla istek gönderdiniz. Lütfen birkaç saniye bekleyip tekrar deneyin.',
      });
      return;
    }
    next();
  };
}

function requireValidRoomId(raw: unknown): string {
  const roomId = String(raw || '').trim();
  if (!ROOM_ID_PATTERN.test(roomId)) {
    throw makeRoomError(400, 'INVALID_ROOM', 'Geçersiz oda kimliği.');
  }
  return roomId;
}

function extractBearerToken(req: Request): string | null {
  const authHeader = req.headers.authorization ?? '';
  const match = authHeader.match(/^Bearer\s+(.+)$/i);
  return match ? match[1].trim() : null;
}

async function requireAuth(req: AuthedRequest, res: Response, next: NextFunction): Promise<void> {
  try {
    const token = extractBearerToken(req);
    if (!token) {
      res.status(401).json({
        code: 'UNAUTHENTICATED',
        message: 'Devam etmek için geçerli bir oturum gerekiyor.',
      });
      return;
    }

    if (isGuestToken(token)) {
      const secret = await getGuestSigningSecret();
      const verified = verifyGuestToken(token, secret);
      if (!verified) {
        res.status(401).json({
          code: 'INVALID_TOKEN',
          message: 'Misafir oturumu doğrulanamadı. Lütfen sayfayı yenileyin.',
        });
        return;
      }
      req.caller = {
        uid: verified.uid,
        displayName: verified.displayName,
        ...(verified.avatar ? { avatar: verified.avatar } : {}),
        ...(verified.color ? { color: verified.color } : {}),
      };
      next();
      return;
    }

    const decoded = await adminAuth.verifyIdToken(token);
    req.caller = {
      uid: decoded.uid,
      displayName: (decoded.name as string | undefined)?.trim() || 'Oyuncu',
    };
    next();
  } catch (err) {
    console.error('Auth verification failed:', err instanceof Error ? err.message : String(err));
    res.status(401).json({
      code: 'INVALID_TOKEN',
      message: 'Oturum doğrulanamadı. Lütfen yeniden deneyin.',
    });
  }
}

function handleApiError(res: Response, err: unknown): void {
  const roomErr = err as Partial<RoomError>;
  if (typeof roomErr?.status === 'number' && roomErr.code) {
    res.status(roomErr.status).json({
      code: roomErr.code,
      message: roomErr.message,
      ...(roomErr.invalidWords ? { invalidWords: roomErr.invalidWords } : {}),
      ...(roomErr.currentVersion !== undefined ? { currentVersion: roomErr.currentVersion } : {}),
    });
    return;
  }
  console.error('Unhandled API error:', err instanceof Error ? err.message : String(err));
  res.status(500).json({ code: 'INTERNAL_ERROR', message: 'Beklenmedik bir sunucu hatası oluştu.' });
}

const app = express();
app.set('trust proxy', 1);
app.use(express.json({ limit: '256kb' }));

app.get('/api/health', (_req: Request, res: Response) => {
  const payload: HealthResponse = {
    ok: true,
    serverTime: Date.now(),
    contractVersion: CONTRACT_VERSION,
  };
  res.json(payload);
});

app.post(
  '/api/guest/session',
  makeRateLimitMiddleware(limiters.guestSession),
  async (req: Request, res: Response) => {
    try {
      const secret = await getGuestSigningSecret();
      const existingToken = extractBearerToken(req);
      const existing =
        existingToken && isGuestToken(existingToken)
          ? verifyGuestToken(existingToken, secret)
          : null;

      const requestedName =
        typeof req.body?.displayName === 'string'
          ? req.body.displayName.replace(/\s+/g, ' ').trim().slice(0, 24)
          : '';
      const requestedAvatar =
        typeof req.body?.avatar === 'string' ? req.body.avatar.trim() : undefined;
      const requestedColor =
        typeof req.body?.color === 'string' ? req.body.color.trim() : undefined;

      const uid = existing ? existing.uid : generateGuestUid();
      const displayName = requestedName || existing?.displayName || 'Oyuncu';
      const avatar = requestedAvatar ?? existing?.avatar;
      const color = requestedColor ?? existing?.color;

      const { token, expiresAt } = createGuestToken({ uid, displayName, avatar, color }, secret);
      const payload: GuestSessionResponse = {
        uid,
        displayName,
        token,
        expiresAt,
        ...(avatar ? { avatar } : {}),
        ...(color ? { color } : {}),
      };
      res.json(payload);
    } catch (err) {
      handleApiError(res, err);
    }
  },
);

app.get(
  '/api/rooms/public',
  makeRateLimitMiddleware(limiters.publicList),
  async (req: Request, res: Response) => {
    try {
      const gameId = typeof req.query.gameId === 'string' ? req.query.gameId : undefined;
      const rooms = await roomService.listPublicRooms(gameId);
      res.json({ rooms });
    } catch (err) {
      handleApiError(res, err);
    }
  },
);

app.post(
  '/api/rooms',
  requireAuth,
  makeRateLimitMiddleware(limiters.create),
  async (req: AuthedRequest, res: Response) => {
    try {
      const result = await roomService.createRoom(req.caller!, req.body ?? {});
      res.status(201).json(result);
    } catch (err) {
      handleApiError(res, err);
    }
  },
);

app.post(
  '/api/rooms/:roomId/join',
  requireAuth,
  makeRateLimitMiddleware(limiters.join),
  async (req: AuthedRequest, res: Response) => {
    try {
      const roomId = requireValidRoomId(req.params.roomId);
      const result = await roomService.joinRoom(
        req.caller!,
        roomId,
        req.body?.inviteToken,
        req.body?.displayName,
        req.body?.avatar,
        req.body?.color,
      );
      res.json(result);
    } catch (err) {
      handleApiError(res, err);
    }
  },
);

app.post(
  '/api/rooms/:roomId/profile',
  requireAuth,
  makeRateLimitMiddleware(limiters.action),
  async (req: AuthedRequest, res: Response) => {
    try {
      const roomId = requireValidRoomId(req.params.roomId);
      const result = await roomService.updateMemberProfile(req.caller!, roomId, req.body ?? {});
      res.json(result);
    } catch (err) {
      handleApiError(res, err);
    }
  },
);

app.get('/api/rooms/:roomId/snapshot', requireAuth, async (req: AuthedRequest, res: Response) => {
  try {
    const roomId = requireValidRoomId(req.params.roomId);
    const includeMessages =
      req.query.includeMessages === '1' || req.query.includeMessages === 'true';
    const result = await roomService.getRoomSnapshot(req.caller!, roomId, { includeMessages });
    res.json(result);
  } catch (err) {
    handleApiError(res, err);
  }
});

app.get('/api/rooms/:roomId/stream', requireAuth, async (req: AuthedRequest, res: Response) => {
  try {
    const roomId = requireValidRoomId(req.params.roomId);
    const uid = req.caller!.uid;
    const roomRef = adminDb.collection('rooms').doc(roomId);
    const initialSnap = await roomRef.get();
    if (!initialSnap.exists) {
      throw makeRoomError(404, 'ROOM_NOT_FOUND', 'Oda bulunamadı veya kapatılıp silinmiş.');
    }
    const initialRoom = initialSnap.data() as RoomDoc;
    if (!initialRoom.memberIds.includes(uid)) {
      throw makeRoomError(403, 'NOT_A_MEMBER', 'Bu odaya erişim yetkiniz yok.');
    }

    res.setHeader('Content-Type', 'text/event-stream; charset=utf-8');
    res.setHeader('Cache-Control', 'no-cache, no-transform');
    res.setHeader('Connection', 'keep-alive');
    res.setHeader('X-Accel-Buffering', 'no');
    res.flushHeaders();
    res.write(': connected\n\n');

    let closed = false;
    const unsubs: (() => void)[] = [];
    let pingTimer: NodeJS.Timeout | null = null;

    const cleanup = () => {
      if (closed) return;
      closed = true;
      if (pingTimer) {
        clearInterval(pingTimer);
        pingTimer = null;
      }
      while (unsubs.length > 0) {
        const fn = unsubs.pop();
        try {
          fn?.();
        } catch {
          // ignored
        }
      }
    };

    const sendEvent = (event: string, data: unknown) => {
      if (closed || res.writableEnded) return;
      res.write(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`);
    };

    req.on('close', cleanup);
    res.on('error', cleanup);

    const unsubRoom = roomRef.onSnapshot(
      (snap) => {
        if (!snap.exists) {
          sendEvent('room-deleted', { roomId });
          cleanup();
          if (!res.writableEnded) res.end();
          return;
        }
        const data = snap.data() as RoomDoc;
        if (!Array.isArray(data.memberIds) || !data.memberIds.includes(uid)) {
          sendEvent('room-deleted', { roomId });
          cleanup();
          if (!res.writableEnded) res.end();
          return;
        }
        sendEvent('room', { room: data, serverNow: Date.now() });
      },
      () => {
        cleanup();
        if (!res.writableEnded) res.end();
      },
    );
    unsubs.push(unsubRoom);

    const unsubRack = roomRef
      .collection('racks')
      .doc(uid)
      .onSnapshot(
        (snap) => {
          const rack = snap.exists ? ((snap.data() as PlayerRackDoc).rack ?? []) : [];
          sendEvent('rack', { rack });
        },
        () => {
          // ignore transient rack listener errors
        },
      );
    unsubs.push(unsubRack);

    const unsubMessages = roomRef
      .collection('messages')
      .orderBy('createdAt', 'asc')
      .limitToLast(100)
      .onSnapshot(
        (snap) => {
          const messages = snap.docs.map((d) => d.data() as ChatMessageDoc);
          sendEvent('messages', { messages });
        },
        () => {
          // ignore transient messages listener errors
        },
      );
    unsubs.push(unsubMessages);

    pingTimer = setInterval(() => {
      if (closed || res.writableEnded) return;
      res.write(': ping\n\n');
    }, 15_000);
  } catch (err) {
    if (!res.headersSent) {
      handleApiError(res, err);
    } else if (!res.writableEnded) {
      res.end();
    }
  }
});

app.get('/api/rooms/:roomId/invite', requireAuth, async (req: AuthedRequest, res: Response) => {
  try {
    const roomId = requireValidRoomId(req.params.roomId);
    const result = await roomService.getInvite(req.caller!, roomId);
    res.json(result);
  } catch (err) {
    handleApiError(res, err);
  }
});

app.post('/api/rooms/:roomId/leave', requireAuth, async (req: AuthedRequest, res: Response) => {
  try {
    const roomId = requireValidRoomId(req.params.roomId);
    const result = await roomService.leaveRoom(req.caller!, roomId);
    res.json(result);
  } catch (err) {
    handleApiError(res, err);
  }
});

app.post('/api/rooms/:roomId/close', requireAuth, async (req: AuthedRequest, res: Response) => {
  try {
    const roomId = requireValidRoomId(req.params.roomId);
    const result = await roomService.closeRoom(req.caller!, roomId);
    res.json(result);
  } catch (err) {
    handleApiError(res, err);
  }
});

app.post(
  '/api/rooms/:roomId/action',
  requireAuth,
  makeRateLimitMiddleware(limiters.action),
  async (req: AuthedRequest, res: Response) => {
    try {
      const roomId = requireValidRoomId(req.params.roomId);
      const result = await roomService.performAction(req.caller!, roomId, req.body ?? {});
      res.json(result);
    } catch (err) {
      handleApiError(res, err);
    }
  },
);

app.post(
  '/api/rooms/:roomId/messages',
  requireAuth,
  makeRateLimitMiddleware(limiters.messages),
  async (req: AuthedRequest, res: Response) => {
    try {
      const roomId = requireValidRoomId(req.params.roomId);
      const message = await roomService.sendChatMessage(
        req.caller!,
        roomId,
        req.body?.text ?? '',
        req.body?.clientMessageId,
      );
      res.status(201).json({ message });
    } catch (err) {
      handleApiError(res, err);
    }
  },
);

// === Real-Time Draw & Guess (Çiz & Tahmin) API + SSE ===
app.get(
  '/api/draw/rooms/public',
  makeRateLimitMiddleware(limiters.publicList),
  (_req: Request, res: Response) => {
    res.json({ rooms: drawService.listPublicRooms() });
  },
);

app.post(
  '/api/draw/rooms',
  requireAuth,
  makeRateLimitMiddleware(limiters.create),
  (req: AuthedRequest, res: Response) => {
    try {
      const result = drawService.createRoom(req.caller!, req.body ?? {});
      res.status(201).json(result);
    } catch (err) {
      handleApiError(res, err);
    }
  },
);

app.post(
  '/api/draw/rooms/:roomId/join',
  requireAuth,
  makeRateLimitMiddleware(limiters.join),
  (req: AuthedRequest, res: Response) => {
    try {
      const roomId = requireValidRoomId(req.params.roomId);
      const result = drawService.joinRoom(req.caller!, roomId, req.body ?? {});
      res.json(result);
    } catch (err) {
      handleApiError(res, err);
    }
  },
);

app.post('/api/draw/rooms/:roomId/leave', requireAuth, (req: AuthedRequest, res: Response) => {
  try {
    const roomId = requireValidRoomId(req.params.roomId);
    res.json(drawService.leaveRoom(req.caller!, roomId));
  } catch (err) {
    handleApiError(res, err);
  }
});

app.post('/api/draw/rooms/:roomId/close', requireAuth, (req: AuthedRequest, res: Response) => {
  try {
    const roomId = requireValidRoomId(req.params.roomId);
    res.json(drawService.closeRoom(req.caller!, roomId));
  } catch (err) {
    handleApiError(res, err);
  }
});

app.post('/api/draw/rooms/:roomId/kick', requireAuth, (req: AuthedRequest, res: Response) => {
  try {
    const roomId = requireValidRoomId(req.params.roomId);
    const targetUid = typeof req.body?.targetUid === 'string' ? req.body.targetUid.trim() : '';
    const room = drawService.kickPlayer(req.caller!, roomId, targetUid);
    res.json({ room });
  } catch (err) {
    handleApiError(res, err);
  }
});

app.get('/api/draw/rooms/:roomId/snapshot', requireAuth, (req: AuthedRequest, res: Response) => {
  try {
    const roomId = requireValidRoomId(req.params.roomId);
    res.json(drawService.getSnapshot(req.caller!, roomId));
  } catch (err) {
    handleApiError(res, err);
  }
});

app.get('/api/draw/rooms/:roomId/stream', requireAuth, (req: AuthedRequest, res: Response) => {
  try {
    const roomId = requireValidRoomId(req.params.roomId);
    // Validate membership before flushing SSE headers
    drawService.getSnapshot(req.caller!, roomId);

    res.setHeader('Content-Type', 'text/event-stream; charset=utf-8');
    res.setHeader('Cache-Control', 'no-cache, no-transform');
    res.setHeader('Connection', 'keep-alive');
    res.setHeader('X-Accel-Buffering', 'no');
    res.flushHeaders();
    res.write(': connected\n\n');

    let closed = false;
    let pingTimer: NodeJS.Timeout | null = null;
    let unsubscribe: (() => void) | null = null;

    const cleanup = () => {
      if (closed) return;
      closed = true;
      if (pingTimer) {
        clearInterval(pingTimer);
        pingTimer = null;
      }
      unsubscribe?.();
      unsubscribe = null;
    };

    const sendEvent = (event: string, data: unknown) => {
      if (closed || res.writableEnded) return;
      res.write(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`);
      if (event === 'room-deleted') {
        cleanup();
        if (!res.writableEnded) res.end();
      }
    };

    req.on('close', cleanup);
    res.on('error', cleanup);

    unsubscribe = drawService.subscribe(req.caller!, roomId, sendEvent);

    pingTimer = setInterval(() => {
      if (closed || res.writableEnded) return;
      res.write(': ping\n\n');
    }, 15_000);
  } catch (err) {
    if (!res.headersSent) {
      handleApiError(res, err);
    } else if (!res.writableEnded) {
      res.end();
    }
  }
});

app.post(
  '/api/draw/rooms/:roomId/start',
  requireAuth,
  makeRateLimitMiddleware(limiters.action),
  (req: AuthedRequest, res: Response) => {
    try {
      const roomId = requireValidRoomId(req.params.roomId);
      const room = drawService.startGame(req.caller!, roomId);
      res.json({ room });
    } catch (err) {
      handleApiError(res, err);
    }
  },
);

app.post(
  '/api/draw/rooms/:roomId/restart',
  requireAuth,
  makeRateLimitMiddleware(limiters.action),
  (req: AuthedRequest, res: Response) => {
    try {
      const roomId = requireValidRoomId(req.params.roomId);
      const room = drawService.restartGame(req.caller!, roomId);
      res.json({ room });
    } catch (err) {
      handleApiError(res, err);
    }
  },
);

app.post(
  '/api/draw/rooms/:roomId/pick',
  requireAuth,
  makeRateLimitMiddleware(limiters.action),
  (req: AuthedRequest, res: Response) => {
    try {
      const roomId = requireValidRoomId(req.params.roomId);
      const choiceIndex = Number(req.body?.choiceIndex);
      const room = drawService.pickWord(req.caller!, roomId, choiceIndex);
      res.json({ room });
    } catch (err) {
      handleApiError(res, err);
    }
  },
);

app.post(
  '/api/draw/rooms/:roomId/stroke',
  requireAuth,
  makeRateLimitMiddleware(limiters.drawStroke),
  (req: AuthedRequest, res: Response) => {
    try {
      const roomId = requireValidRoomId(req.params.roomId);
      const result = drawService.pushDrawOps(req.caller!, roomId, req.body?.ops);
      res.json(result);
    } catch (err) {
      handleApiError(res, err);
    }
  },
);

app.post(
  '/api/draw/rooms/:roomId/guess',
  requireAuth,
  makeRateLimitMiddleware(limiters.drawGuess),
  (req: AuthedRequest, res: Response) => {
    try {
      const roomId = requireValidRoomId(req.params.roomId);
      const result = drawService.submitGuess(
        req.caller!,
        roomId,
        req.body?.text,
        req.body?.clientMessageId,
      );
      res.json(result);
    } catch (err) {
      handleApiError(res, err);
    }
  },
);

app.post(
  '/api/draw/rooms/:roomId/reaction',
  requireAuth,
  makeRateLimitMiddleware(limiters.drawReaction),
  (req: AuthedRequest, res: Response) => {
    try {
      const roomId = requireValidRoomId(req.params.roomId);
      const reaction = drawService.sendReaction(req.caller!, roomId, req.body?.emoji);
      res.json({ reaction });
    } catch (err) {
      handleApiError(res, err);
    }
  },
);

// Serve Vite production bundle
const distDir = path.resolve(__dirname, 'dist');
const fallbackDistDir = path.resolve(__dirname, '..', 'dist');
const staticDir = fs.existsSync(distDir) ? distDir : fallbackDistDir;

app.use(express.static(staticDir));

app.get('/{*splat}', (req: Request, res: Response) => {
  if (req.path.startsWith('/api/')) {
    res.status(404).json({ code: 'NOT_FOUND', message: 'API endpoint bulunamadı.' });
    return;
  }
  res.sendFile(path.join(staticDir, 'index.html'));
});

const port = Number(process.env.PORT || 8080);
const host = process.env.K_SERVICE ? '0.0.0.0' : '127.0.0.1';

app.listen(port, host, () => {
  console.log(`PlayTogether server listening on http://localhost:${port}`);
});
