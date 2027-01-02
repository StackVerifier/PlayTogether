import { doc, onSnapshot } from 'firebase/firestore';
import {
  AlertTriangle,
  BookOpen,
  Check,
  CheckCircle2,
  ChevronLeft,
  Clock,
  Copy,
  Globe2,
  History,
  Info,
  Lock,
  LogOut,
  MessageSquare,
  Package,
  Pencil,
  Play,
  RefreshCw,
  Settings,
  Share2,
  Table2,
  Trash2,
  Users,
  WifiOff,
  X,
} from 'lucide-react';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { clearStoredActiveRoom } from '../../App';
import { ALPHABET_ORDER, BINGO_BONUS, LANGUAGE_LABELS } from '../../game/config';
import { useRoomConnection } from '../../game/connection';
import { getDefaultDictionary } from '../../game/dictionary';
import { calculateMoveScore } from '../../game/scoring';
import type { PlacedTile, Tile } from '../../game/types';
import { validateMove } from '../../game/validation';
import { useAuth } from '../../lib/authContext';
import { db, handleFirestoreError, OperationType } from '../../lib/firebase';
import { forgetRoomToken } from '../../lib/guestSession';
import {
  closeRoomApi,
  getAuthBearerToken,
  getInviteApi,
  getRoomSnapshotApi,
  joinRoomApi,
  leaveRoomApi,
  roomActionApi,
  updateRoomProfileApi,
  type ApiError,
  type ChatMessageDoc,
  type PlayerRackDoc,
  type RoomDoc,
} from '../../lib/roomApi';
import { subscribeRoomStream } from '../../lib/roomStream';

import { ScreenCountdownFrame } from '../common/ScreenCountdownFrame';
import { PlayerProfileModal } from '../PlayerProfileModal';
import { MiniChat } from '../rooms/MiniChat';
import { GameBoard } from './GameBoard';
import { GameOverModal } from './GameOverModal';
import { InvalidWordModal } from './InvalidWordModal';
import { RulesAndScoresPanel } from './RulesAndScoresPanel';
import { Scoreboard } from './Scoreboard';

interface WordGamePageProps {
  initialRoom: RoomDoc;
  initialInviteToken: string | null;
  onExitToLobby: () => void;
}

interface FeedbackBanner {
  type: 'error' | 'success';
  text: string;
}

interface PendingBlankPlacement {
  tile: Tile;
  row: number;
  col: number;
}

type MobileSheet = 'rules' | 'scores' | 'history' | 'chat' | null;
type DesktopSideTab = 'rules' | 'scores' | 'chat';

function makeCommandId(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return `cmd_${crypto.randomUUID()}`;
  }
  return `cmd_${Date.now()}_${Math.random().toString(36).slice(2, 12)}`;
}

function formatTimer(seconds: number): string {
  const safe = Math.max(0, seconds);
  const mins = Math.floor(safe / 60);
  const secs = safe % 60;
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}

export function WordGamePage({
  initialRoom,
  initialInviteToken,
  onExitToLobby,
}: WordGamePageProps) {
  const { user, firebaseUser, profile, updateProfile } = useAuth();

  const [room, setRoom] = useState<RoomDoc>(initialRoom);
  const [myRack, setMyRack] = useState<Tile[]>([]);
  const [streamMessages, setStreamMessages] = useState<ChatMessageDoc[]>([]);
  const [inviteToken, setInviteToken] = useState<string | null>(initialInviteToken);
  const [closedReason, setClosedReason] = useState<'deleted' | 'access-lost' | null>(null);
  const roomDeleted = closedReason !== null;
  const [copiedInvite, setCopiedInvite] = useState(false);
  const [copiedCode, setCopiedCode] = useState(false);
  const [busy, setBusy] = useState(false);
  const [rejoining, setRejoining] = useState(false);
  const [leaveConfirmOpen, setLeaveConfirmOpen] = useState(false);
  const [profileModalOpen, setProfileModalOpen] = useState(false);
  const [profileModalBusy, setProfileModalBusy] = useState(false);
  const [serverOffsetMs, setServerOffsetMs] = useState(0);

  const [infoOpen, setInfoOpen] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [pendingBlank, setPendingBlank] = useState<PendingBlankPlacement | null>(null);
  const [invalidWordsPopup, setInvalidWordsPopup] = useState<string[] | null>(null);
  const [mobileSheet, setMobileSheet] = useState<MobileSheet>(null);
  const [desktopSideTab, setDesktopSideTab] = useState<DesktopSideTab>('chat');

  const [draftPlacements, setDraftPlacements] = useState<PlacedTile[]>([]);
  const [selectedTileId, setSelectedTileId] = useState<string | null>(null);
  const [swapMode, setSwapMode] = useState(false);
  const [swapSelectedIds, setSwapSelectedIds] = useState<string[]>([]);
  const [feedback, setFeedback] = useState<FeedbackBanner | null>(null);
  const [timeLeftSec, setTimeLeftSec] = useState<number | null>(
    initialRoom.turnDurationSec > 0 ? initialRoom.turnDurationSec : null,
  );
  const timeoutSentKeyRef = useRef<string | null>(null);
  const timeoutRetryTimerRef = useRef<number | null>(null);
  const streamOpenRef = useRef(false);
  const lastStreamActivityRef = useRef(0);
  const attemptedRecoveryRef = useRef(false);

  const markRoomClosed = useCallback(
    (reason: 'deleted' | 'access-lost' = 'deleted') => {
      if (reason === 'deleted') {
        clearStoredActiveRoom();
        forgetRoomToken(room.roomId);
      }
      setClosedReason(reason);
    },
    [room.roomId],
  );

  const probeRoom = useCallback(async (): Promise<'ok' | 'room-closed'> => {
    try {
      const snap = await getRoomSnapshotApi(room.roomId, { includeMessages: !firebaseUser });
      attemptedRecoveryRef.current = false;
      setRoom(snap.room);
      if (snap.room.status !== 'waiting') {
        setMyRack(snap.rack);
      }
      if (snap.inviteToken) {
        setInviteToken(snap.inviteToken);
      }
      if (snap.messages) {
        setStreamMessages(snap.messages);
      }
      setServerOffsetMs(snap.serverNow - Date.now());
      return 'ok';
    } catch (err) {
      const apiErr = err as Partial<ApiError>;
      if (apiErr.status === 404 || apiErr.code === 'ROOM_NOT_FOUND') {
        markRoomClosed('deleted');
        return 'room-closed';
      }
      if (apiErr.status === 403 || apiErr.code === 'NOT_A_MEMBER') {
        if (!attemptedRecoveryRef.current) {
          attemptedRecoveryRef.current = true;
          try {
            const rejoined = await joinRoomApi(room.roomId, inviteToken);
            setRoom(rejoined.room);
            if (rejoined.inviteToken) {
              setInviteToken(rejoined.inviteToken);
            }
            const retrySnap = await getRoomSnapshotApi(room.roomId, {
              includeMessages: !firebaseUser,
            });
            setRoom(retrySnap.room);
            if (retrySnap.room.status !== 'waiting') setMyRack(retrySnap.rack);
            if (retrySnap.messages) setStreamMessages(retrySnap.messages);
            setServerOffsetMs(retrySnap.serverNow - Date.now());
            return 'ok';
          } catch {
            // Fall through to access-lost state instead of falsely saying room was deleted
          }
        }
        markRoomClosed('access-lost');
        return 'room-closed';
      }
      throw err;
    }
  }, [room.roomId, firebaseUser, inviteToken, markRoomClosed]);

  const connection = useRoomConnection({
    enabled: Boolean(user && room.roomId && !roomDeleted),
    probe: probeRoom,
  });

  // Realtime room subscription: direct Firestore onSnapshot for Google users
  useEffect(() => {
    if (!firebaseUser || !room.roomId || roomDeleted) return;

    const unsub = onSnapshot(
      doc(db, 'rooms', room.roomId),
      (snap) => {
        if (!snap.exists()) {
          markRoomClosed();
          return;
        }
        const next = snap.data() as RoomDoc;
        setRoom(next);
      },
      (err) => {
        if ((err as { code?: string })?.code === 'permission-denied') {
          void probeRoom().catch(() => {
            // transient error handled by useRoomConnection backoff
          });
          return;
        }
        try {
          handleFirestoreError(err, OperationType.GET, `rooms/${room.roomId}`);
        } catch {
          setFeedback({ type: 'error', text: 'Oda senkronizasyonunda bir hata oluştu.' });
        }
      },
    );

    return () => unsub();
  }, [firebaseUser, room.roomId, roomDeleted, markRoomClosed, probeRoom]);

  const isHost = Boolean(user && room.hostUid === user.uid);
  const isMember = Boolean(user && room.memberIds.includes(user.uid));

  // Private per-player rack subscription (direct Firestore for Google users)
  useEffect(() => {
    if (!firebaseUser || !isMember || !room.roomId || room.status === 'waiting' || roomDeleted) {
      return;
    }

    const unsub = onSnapshot(
      doc(db, 'rooms', room.roomId, 'racks', firebaseUser.uid),
      (snap) => {
        if (!snap.exists()) {
          setMyRack([]);
          return;
        }
        const data = snap.data() as PlayerRackDoc;
        setMyRack(Array.isArray(data.rack) ? data.rack : []);
      },
      (err) => {
        if ((err as { code?: string })?.code === 'permission-denied') {
          return;
        }
        try {
          handleFirestoreError(
            err,
            OperationType.GET,
            `rooms/${room.roomId}/racks/${firebaseUser.uid}`,
          );
        } catch {
          setMyRack([]);
        }
      },
    );

    return () => unsub();
  }, [firebaseUser, isMember, room.roomId, room.status, roomDeleted]);

  const handleLocalMessageSent = useCallback((msg: ChatMessageDoc) => {
    setStreamMessages((prev) =>
      prev.some((m) => m.id === msg.id)
        ? prev
        : [...prev, msg].sort((a, b) => a.createdAt - b.createdAt),
    );
  }, []);

  // Authenticated SSE real-time stream (+ 3s fallback polling if stream disconnects or stalls) for cached guest users
  useEffect(() => {
    if (!user || firebaseUser || !room.roomId || roomDeleted) {
      streamOpenRef.current = false;
      return;
    }

    lastStreamActivityRef.current = Date.now();
    const unsubscribe = subscribeRoomStream(room.roomId, {
      getToken: () => getAuthBearerToken(undefined, room.roomId),
      onOpen: () => {
        streamOpenRef.current = true;
        lastStreamActivityRef.current = Date.now();
      },
      onActivity: () => {
        lastStreamActivityRef.current = Date.now();
      },
      onRoom: (nextRoom, serverNow) => {
        lastStreamActivityRef.current = Date.now();
        setRoom(nextRoom);
        setServerOffsetMs(serverNow - Date.now());
      },
      onRack: (nextRack) => {
        lastStreamActivityRef.current = Date.now();
        setMyRack(nextRack);
      },
      onMessages: (nextMessages) => {
        lastStreamActivityRef.current = Date.now();
        setStreamMessages(nextMessages);
      },
      onRoomDeleted: () => {
        streamOpenRef.current = false;
        markRoomClosed();
      },
      onError: () => {
        streamOpenRef.current = false;
      },
    });

    const fallbackPollId = window.setInterval(() => {
      const stalled = Date.now() - lastStreamActivityRef.current > 18_000;
      if ((streamOpenRef.current && !stalled) || document.visibilityState !== 'visible') return;
      void probeRoom().catch(() => {
        // retry on next tick
      });
    }, 3_000);

    return () => {
      streamOpenRef.current = false;
      window.clearInterval(fallbackPollId);
      unsubscribe();
    };
  }, [user, firebaseUser, room.roomId, roomDeleted, markRoomClosed, probeRoom]);

  // Fetch invite token for private room members if missing
  useEffect(() => {
    if (!user || room.visibility !== 'private' || inviteToken || roomDeleted) return;
    getInviteApi(room.roomId)
      .then((res) => setInviteToken(res.inviteToken))
      .catch(() => {
        // ignored
      });
  }, [user, room.roomId, room.visibility, inviteToken, roomDeleted]);

  const gameState = useMemo(() => {
    if (!room.gameState) return null;
    if (!user) return room.gameState;
    return {
      ...room.gameState,
      players: room.gameState.players.map((p) =>
        p.id === user.uid ? { ...p, rack: myRack } : p,
      ),
    };
  }, [room.gameState, user, myRack]);

  const bagCount = room.bagCount ?? gameState?.bag.length ?? 0;

  const activePlayer = gameState ? gameState.players[gameState.currentPlayerIndex] : null;
  const myPlayer = useMemo(() => {
    if (!gameState || !user) return null;
    return gameState.players.find((p) => p.id === user.uid) ?? null;
  }, [gameState, user]);
  const isMyTurn = Boolean(user && activePlayer && activePlayer.id === user.uid);

  const dictionary = useMemo(
    () => getDefaultDictionary(gameState?.language ?? room.language),
    [gameState?.language, room.language],
  );

  // Clear local draft tiles when server advances the turn
  useEffect(() => {
    if (!gameState || gameState.status !== 'playing') return;
    setDraftPlacements([]);
    setSelectedTileId(null);
    setSwapMode(false);
    setSwapSelectedIds([]);
  }, [gameState?.turnNumber, gameState?.status]);

  // Authoritative server-synced countdown clock derived from room.turnStartedAt
  useEffect(() => {
    if (
      !gameState ||
      gameState.status !== 'playing' ||
      room.turnDurationSec <= 0 ||
      typeof room.turnStartedAt !== 'number'
    ) {
      setTimeLeftSec(room.turnDurationSec > 0 ? room.turnDurationSec : null);
      return;
    }

    const turnKey = `${room.roomId}:${gameState.turnNumber}:${room.turnStartedAt}`;
    const tick = () => {
      const serverNow = Date.now() + serverOffsetMs;
      const elapsedMs = serverNow - room.turnStartedAt!;
      const remainingSec = Math.max(0, Math.ceil((room.turnDurationSec * 1000 - elapsedMs) / 1000));
      setTimeLeftSec(remainingSec);

      // Active player triggers timeout at 0s; other members act as fallback at 0s + 2s grace
      const thresholdMs = isMyTurn
        ? room.turnDurationSec * 1000
        : (room.turnDurationSec + 2) * 1000;
      if (
        connection.isConnected &&
        elapsedMs >= thresholdMs &&
        timeoutSentKeyRef.current !== turnKey
      ) {
        timeoutSentKeyRef.current = turnKey;
        void roomActionApi(room.roomId, {
          type: 'timeout',
          commandId: makeCommandId(),
          expectedVersion: room.version,
        }).catch(() => {
          // Wait 5s before retrying so transient errors never spam /action every second
          if (timeoutRetryTimerRef.current !== null) {
            window.clearTimeout(timeoutRetryTimerRef.current);
          }
          timeoutRetryTimerRef.current = window.setTimeout(() => {
            if (timeoutSentKeyRef.current === turnKey) {
              timeoutSentKeyRef.current = null;
            }
          }, 5_000);
        });
      }
    };

    tick();
    const id = window.setInterval(tick, 1000);
    return () => {
      window.clearInterval(id);
      if (timeoutRetryTimerRef.current !== null) {
        window.clearTimeout(timeoutRetryTimerRef.current);
        timeoutRetryTimerRef.current = null;
      }
    };
  }, [
    gameState?.status,
    gameState?.turnNumber,
    room.roomId,
    room.turnDurationSec,
    room.turnStartedAt,
    room.version,
    serverOffsetMs,
    isMyTurn,
    connection.isConnected,
  ]);

  useEffect(() => {
    if (!feedback || feedback.type !== 'success') return;
    const timer = window.setTimeout(() => setFeedback(null), 4500);
    return () => window.clearTimeout(timer);
  }, [feedback]);

  const livePreview = useMemo(() => {
    if (!gameState || !activePlayer) {
      return { status: 'empty' as const, label: 'Oyun bekleniyor' };
    }
    if (!isMyTurn) {
      return { status: 'empty' as const, label: `${activePlayer.name} oynuyor...` };
    }
    if (draftPlacements.length === 0) {
      return {
        status: 'empty' as const,
        label: gameState.isFirstMove ? 'İlk hamle: H8 (★)' : 'Sıra sende!',
      };
    }

    const res = validateMove(gameState, activePlayer.id, draftPlacements, dictionary, {
      isConnected: connection.isConnected,
    });
    if (!res.valid) {
      return {
        status: 'invalid' as const,
        label:
          res.errorCode === 'INVALID_WORD' && res.invalidWords
            ? `Sözlükte yok: ${res.invalidWords.join(', ')}`
            : res.errorCode === 'MUST_COVER_CENTER'
              ? 'H8 (★) gerekli'
              : res.errorCode === 'FIRST_MOVE_TOO_SHORT'
                ? 'En az 2 harf'
                : res.errorCode === 'BLANK_LETTER_REQUIRED'
                  ? 'Joker harf seç'
                  : res.errorCode === 'GAP_IN_WORD'
                    ? 'Boşluk bırakma'
                    : res.errorCode === 'NOT_IN_LINE'
                      ? 'Aynı hizada olmalı'
                      : res.errorCode === 'NOT_CONNECTED'
                        ? 'Mevcut harfe bağla'
                        : 'Hamleyi kontrol et',
      };
    }

    const breakdown = calculateMoveScore(gameState.board, draftPlacements, res.formedWords);
    return {
      status: 'valid' as const,
      label: `${breakdown.words.map((w) => w.word).join(', ')} → +${breakdown.totalScore} P`,
    };
  }, [draftPlacements, gameState, activePlayer, isMyTurn, dictionary, connection.isConnected]);

  const inviteUrl = useMemo(() => {
    const base = `${window.location.origin}/?room=${encodeURIComponent(room.roomId)}`;
    return room.visibility === 'private' && inviteToken
      ? `${base}&invite=${encodeURIComponent(inviteToken)}`
      : base;
  }, [room.roomId, room.visibility, inviteToken]);

  const handleCopyInvite = async () => {
    try {
      await navigator.clipboard.writeText(inviteUrl);
      setCopiedInvite(true);
      window.setTimeout(() => setCopiedInvite(false), 2000);
    } catch {
      setFeedback({ type: 'error', text: 'Bağlantı kopyalanamadı, lütfen manuel kopyalayın.' });
    }
  };

  const handleCopyRoomCode = async () => {
    try {
      await navigator.clipboard.writeText(room.roomId);
      setCopiedCode(true);
      window.setTimeout(() => setCopiedCode(false), 2000);
    } catch {
      setFeedback({ type: 'error', text: 'Oda kodu kopyalanamadı, lütfen manuel kopyalayın.' });
    }
  };

  const canNativeShare = typeof navigator !== 'undefined' && typeof navigator.share === 'function';

  const handleShareInvite = async () => {
    if (!canNativeShare) {
      await handleCopyInvite();
      return;
    }
    try {
      await navigator.share({
        title: `PlayTogether — ${room.title}`,
        text: `${room.title} odasına katıl!`,
        url: inviteUrl,
      });
    } catch {
      // user cancelled share sheet
    }
  };

  const handleActionError = (err: unknown, fallbackMessage: string) => {
    const apiErr = err as Partial<ApiError>;
    if (apiErr.code === 'VERSION_CONFLICT') {
      connection.reconnectNow();
      setFeedback({ type: 'success', text: 'Oyun durumu güncellendi, en son hamle yüklendi.' });
      return;
    }
    if (apiErr.code === 'INVALID_WORD' && apiErr.invalidWords?.length) {
      setInvalidWordsPopup(apiErr.invalidWords);
      setFeedback(null);
      return;
    }
    if (apiErr.code === 'ROOM_NOT_FOUND') {
      markRoomClosed('deleted');
      return;
    }
    if (apiErr.code === 'NOT_A_MEMBER') {
      markRoomClosed('access-lost');
      return;
    }
    setFeedback({ type: 'error', text: apiErr.message || fallbackMessage });
  };

  const handleStartGame = async () => {
    if (!connection.isConnected || busy) return;
    setBusy(true);
    setFeedback(null);
    try {
      const res = await roomActionApi(room.roomId, {
        type: 'start',
        commandId: makeCommandId(),
        expectedVersion: room.version,
      });
      setRoom(res.room);
      setFeedback({ type: 'success', text: 'Oyun başladı! İyi eğlenceler.' });
    } catch (err) {
      handleActionError(err, 'Oyun başlatılamadı.');
    } finally {
      setBusy(false);
    }
  };

  const handleLeaveRoom = async () => {
    setLeaveConfirmOpen(false);
    setBusy(true);
    try {
      await leaveRoomApi(room.roomId);
    } catch {
      // still exit cleanly
    } finally {
      forgetRoomToken(room.roomId);
      setBusy(false);
      onExitToLobby();
    }
  };

  const requestLeaveRoom = () => {
    if (room.status === 'playing' && !roomDeleted) {
      setLeaveConfirmOpen(true);
      return;
    }
    void handleLeaveRoom();
  };

  const handleCloseRoom = async () => {
    setBusy(true);
    try {
      await closeRoomApi(room.roomId);
    } catch (err) {
      setFeedback({
        type: 'error',
        text: err instanceof Error ? err.message : 'Oda kapatılamadı.',
      });
      setBusy(false);
      return;
    }
    forgetRoomToken(room.roomId);
    setBusy(false);
    onExitToLobby();
  };

  const handleSelectRackTile = useCallback(
    (tileId: string) => {
      if (!isMyTurn) return;
      if (swapMode) {
        setSwapSelectedIds((prev) =>
          prev.includes(tileId) ? prev.filter((id) => id !== tileId) : [...prev, tileId],
        );
        return;
      }
      setSelectedTileId((prev) => (prev === tileId ? null : tileId));
    },
    [isMyTurn, swapMode],
  );

  const handlePlaceTile = useCallback(
    (tileId: string, row: number, col: number) => {
      if (!gameState || !myPlayer || !isMyTurn) return;
      if (!connection.isConnected) {
        setFeedback({ type: 'error', text: 'Bağlantı koptu. Lütfen yeniden bağlanın.' });
        return;
      }
      if (gameState.board[row][col].tile !== null) return;
      if (draftPlacements.some((p) => p.row === row && p.col === col)) return;

      const tile = myPlayer.rack.find((t) => t.id === tileId);
      if (!tile) return;

      if (tile.isBlank) {
        setPendingBlank({ tile, row, col });
        setSelectedTileId(null);
        return;
      }

      setDraftPlacements((prev) => [...prev.filter((p) => p.tile.id !== tileId), { row, col, tile }]);
      setSelectedTileId(null);
      setFeedback(null);
    },
    [gameState, myPlayer, isMyTurn, connection.isConnected, draftPlacements],
  );

  const handleConfirmBlankLetter = (letter: string) => {
    if (!pendingBlank) return;
    const { tile, row, col } = pendingBlank;
    setDraftPlacements((prev) => [
      ...prev.filter((p) => p.tile.id !== tile.id),
      { row, col, tile, assignedLetter: letter },
    ]);
    setPendingBlank(null);
  };

  const handleRecallDraftAt = (row: number, col: number) => {
    setDraftPlacements((prev) => prev.filter((p) => !(p.row === row && p.col === col)));
  };

  const handleRecallAll = () => {
    setDraftPlacements([]);
    setSelectedTileId(null);
  };

  const handleSubmitMove = async () => {
    if (!isMyTurn || busy || !connection.isConnected) return;
    setBusy(true);
    try {
      const res = await roomActionApi(room.roomId, {
        type: 'play',
        placements: draftPlacements,
        commandId: makeCommandId(),
        expectedVersion: room.version,
      });
      setRoom(res.room);
      setDraftPlacements([]);
      setSelectedTileId(null);
      setFeedback({
        type: 'success',
        text: `Harika hamle! +${res.totalScore ?? 0} puan kazandın.`,
      });
    } catch (err) {
      handleActionError(err, 'Hamle gönderilemedi.');
    } finally {
      setBusy(false);
    }
  };

  const handleShuffleRack = async () => {
    if (!connection.isConnected) return;
    try {
      const res = await roomActionApi(room.roomId, {
        type: 'shuffle',
        commandId: makeCommandId(),
      });
      setRoom(res.room);
    } catch {
      // ignored
    }
  };

  const handlePassTurn = async () => {
    if (!isMyTurn || busy || !connection.isConnected) return;
    setBusy(true);
    try {
      const res = await roomActionApi(room.roomId, {
        type: 'pass',
        commandId: makeCommandId(),
        expectedVersion: room.version,
      });
      setRoom(res.room);
      setDraftPlacements([]);
      setSelectedTileId(null);
    } catch (err) {
      handleActionError(err, 'Pas geçilemedi.');
    } finally {
      setBusy(false);
    }
  };

  const handleToggleSwapMode = () => {
    setDraftPlacements([]);
    setSelectedTileId(null);
    setSwapSelectedIds([]);
    setSwapMode((prev) => !prev);
  };

  const handleConfirmSwap = async () => {
    if (!isMyTurn || busy || !connection.isConnected) return;
    setBusy(true);
    try {
      const res = await roomActionApi(room.roomId, {
        type: 'swap',
        tileIds: swapSelectedIds,
        commandId: makeCommandId(),
        expectedVersion: room.version,
      });
      setRoom(res.room);
      setSwapMode(false);
      setSwapSelectedIds([]);
      setFeedback({ type: 'success', text: `${swapSelectedIds.length} taş değiştirildi.` });
    } catch (err) {
      handleActionError(err, 'Taş değişimi yapılamadı.');
    } finally {
      setBusy(false);
    }
  };

  const handleSaveRoomProfile = async (input: {
    displayName: string;
    avatar: string;
    color: string;
  }) => {
    setProfileModalBusy(true);
    try {
      const saved = await updateProfile(input);
      const res = await updateRoomProfileApi(room.roomId, {
        displayName: saved.displayName,
        avatar: saved.avatar,
        color: saved.color,
      });
      setRoom(res.room);
      setProfileModalOpen(false);
      setFeedback({ type: 'success', text: 'Oyuncu adın ve avatarın güncellendi.' });
    } catch (err) {
      handleActionError(err, 'Profil güncellenemedi.');
    } finally {
      setProfileModalBusy(false);
    }
  };

  const handleRetryRejoin = async () => {
    setRejoining(true);
    try {
      const rejoined = await joinRoomApi(room.roomId, inviteToken);
      setRoom(rejoined.room);
      if (rejoined.inviteToken) {
        setInviteToken(rejoined.inviteToken);
      }
      attemptedRecoveryRef.current = false;
      setClosedReason(null);
      setFeedback({ type: 'success', text: 'Odaya yeniden bağlandın.' });
    } catch (err) {
      const apiErr = err as Partial<ApiError>;
      if (apiErr.status === 404 || apiErr.code === 'ROOM_NOT_FOUND') {
        markRoomClosed('deleted');
      } else {
        setFeedback({
          type: 'error',
          text: apiErr.message || 'Odaya yeniden katılınamadı.',
        });
      }
    } finally {
      setRejoining(false);
    }
  };

  if (closedReason === 'deleted') {
    return (
      <main className="main-content rooms-page">
        <div className="container" style={{ maxWidth: 520 }}>
          <div className="rooms-card" style={{ textAlign: 'center', padding: 32 }}>
            <h1 style={{ fontSize: '1.5rem', marginBottom: 10 }}>Oda Kapatıldı</h1>
            <p style={{ color: 'var(--ink-500)', marginBottom: 20 }}>
              Oyun sonlandırıldığı veya odada kimse kalmadığı için oda ve sohbet verileri tamamen
              silindi.
            </p>
            <button type="button" className="btn btn-primary" onClick={onExitToLobby}>
              Odalara Dön
            </button>
          </div>
        </div>
      </main>
    );
  }

  if (closedReason === 'access-lost') {
    return (
      <main className="main-content rooms-page">
        <div className="container" style={{ maxWidth: 520 }}>
          <div className="rooms-card" style={{ textAlign: 'center', padding: 32 }}>
            <h1 style={{ fontSize: '1.5rem', marginBottom: 10 }}>Odaya Bağlantı Kesildi</h1>
            <p style={{ color: 'var(--ink-500)', marginBottom: 20 }}>
              Tarayıcı oturumu değiştiği veya bağlantı koptuğu için oda erişimi yenilenemedi. Oyun
              hâlâ devam ediyor olabilir; tekrar katılmayı deneyebilirsin.
            </p>
            <div style={{ display: 'flex', gap: 10, justifyContent: 'center', flexWrap: 'wrap' }}>
              <button
                type="button"
                className="btn btn-primary"
                disabled={rejoining}
                onClick={handleRetryRejoin}
              >
                <RefreshCw size={16} />
                {rejoining ? 'Bağlanıyor...' : 'Tekrar Katıl'}
              </button>
              <button type="button" className="btn btn-soft" onClick={onExitToLobby}>
                Odalara Dön
              </button>
            </div>
          </div>
        </div>
      </main>
    );
  }

  const turnCountdownActive = Boolean(
    gameState &&
      gameState.status === 'playing' &&
      room.turnDurationSec > 0 &&
      typeof room.turnStartedAt === 'number',
  );
  const turnEndsAtMs =
    typeof room.turnStartedAt === 'number' && room.turnDurationSec > 0
      ? room.turnStartedAt + room.turnDurationSec * 1000
      : null;

  return (
    <main className="main-content word-game-shell">
      <ScreenCountdownFrame
        active={turnCountdownActive}
        endsAtMs={turnEndsAtMs}
        totalDurationMs={room.turnDurationSec * 1000}
        serverOffsetMs={serverOffsetMs}
        urgentThresholdSec={15}
        emphasis={isMyTurn ? 'primary' : 'passive'}
      />
      <div className="container">
        <div className="game-frame">
          {/* Header Bar */}
          <header className="game-topbar">
            <div className="game-topbar-left">
              <button
                id="game-back-btn"
                type="button"
                className="topbar-icon-btn"
                aria-label="Odalara dön ve çık"
                onClick={requestLeaveRoom}
              >
                <ChevronLeft size={21} />
              </button>
              <h1 className="game-topbar-title">{room.title}</h1>
              <button
                id="game-info-btn"
                type="button"
                className="topbar-icon-btn desktop-only-btn"
                aria-label="Oyun kuralları"
                onClick={() => setInfoOpen(true)}
              >
                <Info size={18} />
              </button>
            </div>

            <div className="game-topbar-right">
              <span className="topbar-pill desktop-only-pill">
                {room.visibility === 'private' ? <Lock size={13} /> : <Globe2 size={13} />}
                {room.visibility === 'private' ? 'Özel Oda' : 'Açık Oda'}
              </span>

              <span className="topbar-pill desktop-only-pill">
                <Users size={13} />
                {room.members.length}/{room.maxPlayers}
              </span>

              <span
                id="connection-status-pill"
                className={`topbar-pill ${connection.status === 'connected' ? 'status-online' : 'status-offline'}`}
              >
                <span className="status-dot" />
                <span className="status-text">
                  {connection.status === 'connected'
                    ? 'Çevrimiçi'
                    : connection.status === 'loading'
                      ? 'Bağlanıyor...'
                      : connection.status === 'reconnecting'
                        ? 'Yeniden bağlanıyor...'
                        : 'Çevrimdışı'}
                </span>
              </span>

              <div className="settings-popover-wrap">
                <button
                  id="game-settings-btn"
                  type="button"
                  className="topbar-icon-btn"
                  aria-label="Oda ayarları"
                  aria-expanded={settingsOpen}
                  onClick={() => setSettingsOpen((prev) => !prev)}
                >
                  <Settings size={18} />
                </button>

                {settingsOpen && (
                  <div className="settings-popover" role="menu">
                    <button
                      id="settings-edit-profile-btn"
                      type="button"
                      className="settings-item"
                      onClick={() => {
                        setSettingsOpen(false);
                        setProfileModalOpen(true);
                      }}
                    >
                      <Pencil size={16} />
                      Ad & Avatar Değiştir
                    </button>

                    <button
                      type="button"
                      className="settings-item"
                      onClick={() => {
                        setSettingsOpen(false);
                        requestLeaveRoom();
                      }}
                    >
                      <LogOut size={16} />
                      Odadan Ayrıl
                    </button>

                    {isHost && (
                      <button
                        type="button"
                        className="settings-item danger"
                        onClick={() => {
                          setSettingsOpen(false);
                          handleCloseRoom();
                        }}
                      >
                        <Trash2 size={16} />
                        Odayı Kapat ve Sil
                      </button>
                    )}
                  </div>
                )}
              </div>
            </div>
          </header>

          {/* Banners */}
          {(connection.status === 'offline' || connection.status === 'reconnecting') && (
            <div
              className={`game-banner ${connection.status === 'reconnecting' ? 'reconnecting' : 'offline'}`}
              role="alert"
            >
              <span className="game-banner-content">
                <WifiOff size={17} />
                {connection.status === 'reconnecting'
                  ? `Bağlantı yenileniyor (deneme ${connection.retryCount})... Hamleler geçici olarak duraklatıldı.`
                  : 'Çevrimdışısın. İnternet bağlantın gelince oyun kaldığı yerden devam eder.'}
              </span>
              <button
                type="button"
                className="btn btn-white btn-sm"
                onClick={connection.reconnectNow}
              >
                <RefreshCw size={14} /> Yeniden Bağlan
              </button>
            </div>
          )}

          {feedback && (
            <div
              id="game-feedback-banner"
              className={`game-banner ${feedback.type}`}
              role={feedback.type === 'error' ? 'alert' : 'status'}
            >
              <span className="game-banner-content">
                {feedback.type === 'error' ? (
                  <AlertTriangle size={17} />
                ) : (
                  <CheckCircle2 size={17} />
                )}
                <span>{feedback.text}</span>
              </span>
              <button
                type="button"
                aria-label="Bildirimi kapat"
                onClick={() => setFeedback(null)}
                style={{ color: 'inherit', padding: 4 }}
              >
                <X size={16} />
              </button>
            </div>
          )}

          {/* WAITING ROOM */}
          {room.status === 'waiting' || !gameState ? (
            <div className="waiting-room-grid">
              <section className="panel-card">
                <div className="panel-title">
                  <span className="panel-title-left">
                    <Users size={18} color="var(--violet-500)" />
                    Katılan Oyuncular ({room.members.length}/{room.maxPlayers})
                  </span>
                  <span className="badge badge-warm">
                    {LANGUAGE_LABELS[room.language]} •{' '}
                    {room.turnDurationSec > 0 ? `${room.turnDurationSec} sn` : 'Süresiz'}
                  </span>
                </div>

                <div className="players-list">
                  {room.members.map((m) => (
                    <div key={m.uid} className={`player-row ${m.uid === room.hostUid ? 'active' : ''}`}>
                      <span className="player-avatar" style={{ background: m.color }}>
                        {m.avatar}
                      </span>
                      <span className="player-meta">
                        <span className="player-name">{m.displayName}</span>
                        <span className="player-turn-tag">
                          {m.uid === room.hostUid ? 'Oda Kurucusu' : 'Oyuncu'}
                        </span>
                      </span>
                      {m.uid === user?.uid && (
                        <button
                          id="waiting-room-edit-profile-btn"
                          type="button"
                          className="player-edit-inline-btn"
                          onClick={() => setProfileModalOpen(true)}
                          aria-label="Adını ve avatarını düzenle"
                        >
                          <Pencil size={13} />
                          Düzenle
                        </button>
                      )}
                    </div>
                  ))}
                </div>

                <div className="invite-box">
                  <strong style={{ fontSize: '0.88rem', color: 'var(--violet-700)' }}>
                    {room.visibility === 'private'
                      ? 'Özel Davet Linki (Linki olmayan bu odaya giremez)'
                      : 'Oda Kodu ve Paylaşım Linki (Herkese açık)'}
                  </strong>
                  <div className="invite-box-row">
                    <input
                      id="room-code-input"
                      type="text"
                      readOnly
                      className="invite-url-input"
                      style={{ maxWidth: 180, fontWeight: 700 }}
                      value={room.roomId}
                      aria-label="Oda kodu"
                    />
                    <button
                      id="copy-room-code-btn"
                      type="button"
                      className="btn btn-soft btn-sm"
                      onClick={handleCopyRoomCode}
                    >
                      {copiedCode ? <Check size={15} /> : <Copy size={15} />}
                      {copiedCode ? 'Kopyalandı' : 'Kodu Kopyala'}
                    </button>
                  </div>
                  <div className="invite-box-row">
                    <input
                      id="invite-url-input"
                      type="text"
                      readOnly
                      className="invite-url-input"
                      value={inviteUrl}
                      aria-label="Davet linki"
                    />
                    <button
                      id="copy-invite-btn"
                      type="button"
                      className="btn btn-primary btn-sm"
                      onClick={handleCopyInvite}
                    >
                      {copiedInvite ? <Check size={15} /> : <Copy size={15} />}
                      {copiedInvite ? 'Kopyalandı' : 'Linki Kopyala'}
                    </button>
                    {canNativeShare && (
                      <button
                        id="share-invite-btn"
                        type="button"
                        className="btn btn-violet btn-sm"
                        onClick={handleShareInvite}
                      >
                        <Share2 size={15} />
                        Paylaş
                      </button>
                    )}
                  </div>
                </div>

                <div style={{ display: 'flex', flexWrap: 'wrap', gap: 10 }}>
                  {isHost ? (
                    <button
                      id="start-room-game-btn"
                      type="button"
                      className="btn btn-primary btn-lg"
                      disabled={busy || room.members.length < 2}
                      onClick={handleStartGame}
                    >
                      <Play size={18} />
                      Oyunu Başlat ({room.members.length}/2+)
                    </button>
                  ) : (
                    <span className="badge badge-warm" style={{ padding: '10px 14px', fontSize: '0.86rem' }}>
                      Oda kurucusunun oyunu başlatması bekleniyor...
                    </span>
                  )}

                  <button
                    type="button"
                    className="btn btn-white"
                    disabled={busy}
                    onClick={handleLeaveRoom}
                  >
                    <LogOut size={16} />
                    Ayrıl
                  </button>

                  {isHost && (
                    <button
                      type="button"
                      className="btn btn-soft"
                      disabled={busy}
                      onClick={handleCloseRoom}
                    >
                      <Trash2 size={16} />
                      Odayı Kapat
                    </button>
                  )}
                </div>
              </section>

              <MiniChat
  roomId={room.roomId}
  isMember={isMember}
  externalMessages={firebaseUser ? undefined : streamMessages}
  onMessageSent={firebaseUser ? undefined : handleLocalMessageSent}
/>
            </div>
          ) : (
            <>
              {/* Mobile Compact HUD */}
              <div className="mobile-hud" aria-label="Mobil skor ve hızlı erişim çubuğu">
                <div className="mobile-score-row">
                  {gameState.players.map((player, idx) => {
                    const isActive = idx === gameState.currentPlayerIndex;
                    return (
                      <div
                        key={player.id}
                        className={`mobile-player-chip ${isActive ? 'active' : ''}`}
                      >
                        <span className="mobile-avatar" style={{ background: player.color }}>
                          {player.avatar}
                        </span>
                        <span className="mobile-player-name">{player.name}</span>
                        <span className="mobile-player-score">{player.score}</span>
                      </div>
                    );
                  })}
                </div>

                <div className="mobile-tools-row" style={{ gridTemplateColumns: 'auto auto repeat(4, minmax(0, 1fr))' }}>
                  <span className="mobile-stat-pill">
                    <Package size={12} /> {bagCount}
                  </span>
                  <span
                    className={`mobile-stat-pill timer ${timeLeftSec !== null && timeLeftSec <= 15 && gameState.status === 'playing' ? 'urgent' : ''}`}
                  >
                    <Clock size={12} /> {timeLeftSec === null ? '∞' : formatTimer(timeLeftSec)}
                  </span>
                  <button
                    id="mobile-chat-btn"
                    type="button"
                    className="mobile-sheet-btn"
                    onClick={() => setMobileSheet('chat')}
                  >
                    <MessageSquare size={13} /> Sohbet
                  </button>
                  <button
                    id="mobile-rules-btn"
                    type="button"
                    className="mobile-sheet-btn"
                    onClick={() => setMobileSheet('rules')}
                  >
                    <BookOpen size={13} /> Kural
                  </button>
                  <button
                    id="mobile-scores-btn"
                    type="button"
                    className="mobile-sheet-btn"
                    onClick={() => setMobileSheet('scores')}
                  >
                    <Table2 size={13} /> Puan
                  </button>
                  <button
                    id="mobile-history-btn"
                    type="button"
                    className="mobile-sheet-btn"
                    onClick={() => setMobileSheet('history')}
                  >
                    <History size={13} /> Skor
                  </button>
                </div>
              </div>

              {/* 3-Column Active Game Arena */}
              <div className="game-arena">
                <div className="desktop-sidebar-slot">
                  <Scoreboard
                    players={gameState.players}
                    currentPlayerIndex={gameState.currentPlayerIndex}
                    bagCount={bagCount}
                    turnNumber={gameState.turnNumber}
                    history={gameState.history}
                    startingDraw={gameState.startingDraw}
                  />
                </div>

                {myPlayer ? (
                  <GameBoard
                    board={gameState.board}
                    activePlayer={myPlayer}
                    turnPlayer={activePlayer ?? myPlayer}
                    draftPlacements={draftPlacements}
                    selectedTileId={selectedTileId}
                    swapMode={swapMode}
                    swapSelectedIds={swapSelectedIds}
                    timeLeftSec={timeLeftSec}
                    isConnected={connection.isConnected && isMyTurn && !busy}
                    isGameFinished={gameState.status === 'finished'}
                    livePreview={livePreview}
                    onSelectRackTile={handleSelectRackTile}
                    onPlaceTile={handlePlaceTile}
                    onRecallDraftAt={handleRecallDraftAt}
                    onRecallAll={handleRecallAll}
                    onSubmitMove={handleSubmitMove}
                    onShuffleRack={handleShuffleRack}
                    onPassTurn={handlePassTurn}
                    onToggleSwapMode={handleToggleSwapMode}
                    onConfirmSwap={handleConfirmSwap}
                  />
                ) : (
                  <div className="panel-card" style={{ display: 'grid', placeItems: 'center', minHeight: 320, textAlign: 'center', padding: 24 }}>
                    <p style={{ color: 'var(--ink-500)', fontWeight: 600 }}>
                      Bu oyunun oyuncu kadrosunda yer almıyorsunuz. Hamle yapmak için bir odaya katılın.
                    </p>
                  </div>
                )}

                <div className="desktop-sidebar-slot">
                  <div className="sidebar-tabs" role="tablist">
                    <button
                      type="button"
                      role="tab"
                      aria-selected={desktopSideTab === 'chat'}
                      className={`sidebar-tab-btn ${desktopSideTab === 'chat' ? 'active' : ''}`}
                      onClick={() => setDesktopSideTab('chat')}
                    >
                      Sohbet
                    </button>
                    <button
                      type="button"
                      role="tab"
                      aria-selected={desktopSideTab === 'rules'}
                      className={`sidebar-tab-btn ${desktopSideTab === 'rules' ? 'active' : ''}`}
                      onClick={() => setDesktopSideTab('rules')}
                    >
                      Kurallar
                    </button>
                    <button
                      type="button"
                      role="tab"
                      aria-selected={desktopSideTab === 'scores'}
                      className={`sidebar-tab-btn ${desktopSideTab === 'scores' ? 'active' : ''}`}
                      onClick={() => setDesktopSideTab('scores')}
                    >
                      Puanlar
                    </button>
                  </div>

                  {desktopSideTab === 'chat' && (
                    <MiniChat
  roomId={room.roomId}
  isMember={isMember}
  externalMessages={firebaseUser ? undefined : streamMessages}
  onMessageSent={firebaseUser ? undefined : handleLocalMessageSent}
/>
                  )}
                  {desktopSideTab === 'rules' && (
                    <RulesAndScoresPanel activeLanguage={gameState.language} mode="rules" />
                  )}
                  {desktopSideTab === 'scores' && (
                    <RulesAndScoresPanel activeLanguage={gameState.language} mode="scores" />
                  )}
                </div>
              </div>
            </>
          )}
        </div>
      </div>

      {/* Centered Invalid Word Popup */}
      {invalidWordsPopup && (
        <InvalidWordModal
          language={gameState?.language ?? room.language}
          invalidWords={invalidWordsPopup}
          onClose={() => setInvalidWordsPopup(null)}
          onRecallAll={handleRecallAll}
        />
      )}

      {/* Mobile Slide-Up Sheets */}
      {mobileSheet && gameState && (
        <div
          className="modal-backdrop mobile-sheet-backdrop"
          role="dialog"
          aria-modal="true"
          onClick={() => setMobileSheet(null)}
        >
          <div className="modal-card mobile-sheet-card" onClick={(e) => e.stopPropagation()}>
            <div className="modal-header">
              <h2>
                {mobileSheet === 'chat' && 'Mini Sohbet'}
                {mobileSheet === 'rules' && 'Nasıl Oynanır?'}
                {mobileSheet === 'scores' && 'Harf Puanları (100 Taş)'}
                {mobileSheet === 'history' && 'Skor & Son Hamleler'}
              </h2>
              <button
                type="button"
                className="modal-close"
                aria-label="Kapat"
                onClick={() => setMobileSheet(null)}
              >
                <X size={20} />
              </button>
            </div>

            {mobileSheet === 'chat' && <MiniChat
  roomId={room.roomId}
  isMember={isMember}
  externalMessages={firebaseUser ? undefined : streamMessages}
  onMessageSent={firebaseUser ? undefined : handleLocalMessageSent}
/>}
            {mobileSheet === 'rules' && (
              <RulesAndScoresPanel activeLanguage={gameState.language} mode="rules" />
            )}
            {mobileSheet === 'scores' && (
              <RulesAndScoresPanel activeLanguage={gameState.language} mode="scores" />
            )}
            {mobileSheet === 'history' && (
              <Scoreboard
                players={gameState.players}
                currentPlayerIndex={gameState.currentPlayerIndex}
                bagCount={bagCount}
                turnNumber={gameState.turnNumber}
                history={gameState.history}
                startingDraw={gameState.startingDraw}
              />
            )}
          </div>
        </div>
      )}

      {/* Joker / BOŞ Harf Seçici */}
      {pendingBlank && gameState && (
        <div
          className="modal-backdrop"
          role="dialog"
          aria-modal="true"
          onClick={() => setPendingBlank(null)}
        >
          <div className="modal-card" onClick={(e) => e.stopPropagation()}>
            <div className="modal-header">
              <div>
                <h2>BOŞ (Joker) Harf Seç</h2>
                <p style={{ color: 'var(--ink-500)', fontSize: '0.9rem' }}>
                  Bu taş hangi harfin yerine geçsin? (Her karede 0 puan değerindedir.)
                </p>
              </div>
              <button
                type="button"
                className="modal-close"
                aria-label="İptal"
                onClick={() => setPendingBlank(null)}
              >
                <X size={20} />
              </button>
            </div>

            <div className="joker-alphabet-grid">
              {ALPHABET_ORDER[gameState.language].map((letter) => (
                <button
                  key={letter}
                  type="button"
                  className="joker-letter-btn"
                  onClick={() => handleConfirmBlankLetter(letter)}
                >
                  {letter}
                </button>
              ))}
            </div>

            <button
              type="button"
              className="btn btn-soft"
              style={{ width: '100%' }}
              onClick={() => setPendingBlank(null)}
            >
              Vazgeç
            </button>
          </div>
        </div>
      )}

      {/* Detailed Info Modal */}
      {infoOpen && (
        <div
          className="modal-backdrop"
          role="dialog"
          aria-modal="true"
          onClick={() => setInfoOpen(false)}
        >
          <div className="modal-card" onClick={(e) => e.stopPropagation()}>
            <div className="modal-header">
              <h2>Kelime Oyunu Kılavuzu</h2>
              <button
                type="button"
                className="modal-close"
                aria-label="Kapat"
                onClick={() => setInfoOpen(false)}
              >
                <X size={20} />
              </button>
            </div>
            <div className="scoring-guide-body" style={{ marginTop: 0 }}>
              <p>
                <strong>1. Başlangıç:</strong> 15×15 tahta ve 100 harf taşı (2 BOŞ joker dahil)
                kullanılır. BOŞ çeken veya A harfine en yakın olan ilk başlar.
              </p>
              <p>
                <strong>2. Geçerli Dizilim:</strong> İlk kelime <code>H8 (★)</code> karesinden
                geçmelidir. Kelimeler soldan sağa veya yukarıdan aşağı oluşturulur.
              </p>
              <p>
                <strong>3. Puanlama:</strong> Önce harf katları (<code>2H/3H</code>), sonra kelime
                katları (<code>2K/3K</code>). Tek elde 7 taş <strong>+{BINGO_BONUS} bonus</strong>.
              </p>
              <p>
                <strong>4. Oda Temizliği:</strong> Oda boşalınca veya oyun kapatılınca tüm oda ve
                sohbet verileri kalıcı olarak silinir.
              </p>
            </div>
            <button
              type="button"
              className="btn btn-primary"
              style={{ marginTop: 18, width: '100%' }}
              onClick={() => setInfoOpen(false)}
            >
              Anladım
            </button>
          </div>
        </div>
      )}

      {/* Active Match Leave Confirmation */}
      {leaveConfirmOpen && (
        <div
          className="modal-backdrop"
          role="dialog"
          aria-modal="true"
          aria-labelledby="leave-confirm-title"
          onClick={() => setLeaveConfirmOpen(false)}
        >
          <div className="modal-card" style={{ maxWidth: 420 }} onClick={(e) => e.stopPropagation()}>
            <h2 id="leave-confirm-title" style={{ fontSize: '1.25rem', marginBottom: 8 }}>
              Oyundan ayrılmak istiyor musun?
            </h2>
            <p style={{ color: 'var(--ink-500)', marginBottom: 18 }}>
              Sayfayı yenilemek veya sekme değiştirmek seni oyundan çıkarmaz. Yalnızca{' '}
              <strong>Odadan Ayrıl</strong> seçersen odadan çıkarsın.
            </p>
            <div style={{ display: 'flex', gap: 10, justifyContent: 'flex-end', flexWrap: 'wrap' }}>
              <button
                type="button"
                className="btn btn-soft"
                onClick={() => setLeaveConfirmOpen(false)}
              >
                Oyunda Kal
              </button>
              <button
                id="confirm-leave-room-btn"
                type="button"
                className="btn btn-primary"
                onClick={handleLeaveRoom}
              >
                Odadan Ayrıl
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Game Over Modal */}
      {gameState && gameState.status === 'finished' && (
        <GameOverModal
          state={gameState}
          onPlayAgain={handleCloseRoom}
          onBackToLibrary={handleCloseRoom}
        />
      )}

      <PlayerProfileModal
        open={profileModalOpen}
        title="Ad & Avatar Değiştir"
        subtitle="Yaptığın değişiklik odadaki tüm oyunculara anında yansır."
        submitLabel="Güncelle"
        initialProfile={profile}
        busy={profileModalBusy}
        onSave={handleSaveRoomProfile}
        onClose={() => setProfileModalOpen(false)}
      />
    </main>
  );
}
