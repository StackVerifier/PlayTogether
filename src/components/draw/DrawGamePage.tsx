import {
  Check,
  Clock,
  Copy,
  Download,
  Globe2,
  GraduationCap,
  KeyRound,
  Lock,
  LogOut,
  Palette,
  Play,
  RefreshCw,
  RotateCcw,
  Send,
  Shuffle,
  Target,
  Trophy,
  UserMinus,
  Users,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react';
import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type CSSProperties,
  type FormEvent,
} from 'react';
import {
  DRAW_MAX_PLAYERS,
  DRAW_MAX_PLAYERS_PRESETS,
  DRAW_MIN_PLAYERS,
  getAutoTargetScore,
  getScoreScale,
  MAX_TARGET_SCORE,
  MIN_TARGET_SCORE,
  sanitizeMaxPlayers,
  sanitizeTargetScore,
  TARGET_SCORE_PRESETS,
} from '../../draw/scoring';
import {
  DRAW_BRUSH_SIZES,
  DRAW_CATEGORY_LABELS,
  DRAW_DIFFICULTY_LABELS,
  DRAW_PALETTE,
  DRAW_REACTIONS,
  type DrawCategory,
  type DrawOp,
  type DrawPublicRoomSummary,
  type DrawReaction,
  type DrawRoomView,
  type DrawTool,
} from '../../draw/types';
import { pickSinglePrompt } from '../../draw/words';
import { useVisualViewport } from '../../hooks/useVisualViewport';
import { useAuth } from '../../lib/authContext';
import { ScreenCountdownFrame } from '../common/ScreenCountdownFrame';
import {
  createDrawRoomApi,
  getDrawSnapshotApi,
  getPublicDrawRoomsApi,
  joinDrawRoomApi,
  kickDrawPlayerApi,
  leaveDrawRoomApi,
  pickDrawWordApi,
  pushDrawOpsApi,
  restartDrawGameApi,
  sendDrawReactionApi,
  startDrawGameApi,
  submitDrawGuessApi,
  subscribeDrawStream,
} from '../../lib/drawApi';
import { forgetRoomToken, getRememberedRoomToken } from '../../lib/guestSession';
import type { PlayerProfile } from '../../lib/playerProfile';
import { getAuthBearerToken } from '../../lib/roomApi';
import { parseInviteInput, type RoomVisibility } from '../../shared/roomContracts';
import { PlayerProfileModal } from '../PlayerProfileModal';
import { DrawCanvas, type DrawCanvasHandle } from './DrawCanvas';
import { DrawToolbar } from './DrawToolbar';
import { DrawTutorialModal } from './DrawTutorialModal';

const TUTORIAL_STORAGE_KEY = 'playtogether_draw_tutorial_seen';

interface DrawGamePageProps {
  initialInvite?: { roomId: string; inviteToken: string | null } | null;
  onClearInitialInvite?: () => void;
  onExitToLibrary: () => void;
  onExitToHome: () => void;
}

type PendingAction =
  | { kind: 'create' }
  | { kind: 'join-public'; roomId: string }
  | { kind: 'join-invite'; roomId: string; inviteToken: string | null; clearInitial?: boolean }
  | { kind: 'join-code'; roomId: string; inviteToken: string | null };

function makeClientMsgId(): string {
  return `gm_${Date.now()}_${Math.random().toString(36).slice(2, 10)}`;
}

export function DrawGamePage({
  initialInvite = null,
  onClearInitialInvite,
  onExitToLibrary,
  onExitToHome,
}: DrawGamePageProps) {
  const { user, profile, loading: authLoading, ensureSignedIn, updateProfile } = useAuth();
  const viewport = useVisualViewport();

  // Lobby / Practice state
  const [lobbyTab, setLobbyTab] = useState<'rooms' | 'practice'>('rooms');
  const [publicRooms, setPublicRooms] = useState<DrawPublicRoomSummary[]>([]);
  const [roomsLoading, setRoomsLoading] = useState(false);
  const [roomTitle, setRoomTitle] = useState('');
  const [visibility, setVisibility] = useState<RoomVisibility>('private');
  const [language, setLanguage] = useState<'tr' | 'en'>('tr');
  const [category, setCategory] = useState<DrawCategory>('mixed');
  const [maxPlayers, setMaxPlayers] = useState(6);
  const [targetScoreMode, setTargetScoreMode] = useState<'auto' | 'custom'>('auto');
  const [customTargetScoreInput, setCustomTargetScoreInput] = useState('130');
  const [drawDurationSec, setDrawDurationSec] = useState(75);
  const [customWordsInput, setCustomWordsInput] = useState('');
  const [joinCodeInput, setJoinCodeInput] = useState('');
  const [creating, setCreating] = useState(false);
  const [joiningId, setJoiningId] = useState<string | null>(null);
  const [lobbyError, setLobbyError] = useState<string | null>(null);

  // Profile modal for unconfigured guests
  const [profileModalOpen, setProfileModalOpen] = useState(false);
  const [profileModalBusy, setProfileModalBusy] = useState(false);
  const [pendingAction, setPendingAction] = useState<PendingAction | null>(null);
  const handledInviteRef = useRef<string | null>(null);

  // Active room state
  const [room, setRoom] = useState<DrawRoomView | null>(null);
  const [inviteToken, setInviteToken] = useState<string | null>(null);
  const [drawOps, setDrawOps] = useState<DrawOp[]>([]);
  const [streamConnected, setStreamConnected] = useState(false);
  const [guessInput, setGuessInput] = useState('');
  const [guessBusy, setGuessBusy] = useState(false);
  const [closeHintVisible, setCloseHintVisible] = useState(false);
  const [canvasToast, setCanvasToast] = useState<string | null>(null);
  const [reactions, setReactions] = useState<DrawReaction[]>([]);
  const [mutedUids, setMutedUids] = useState<Set<string>>(new Set());
  const [copiedInvite, setCopiedInvite] = useState(false);
  const [playersSheetOpen, setPlayersSheetOpen] = useState(false);
  const [exitModalOpen, setExitModalOpen] = useState(false);
  const [roomError, setRoomError] = useState<string | null>(null);
  const [timeLeftSec, setTimeLeftSec] = useState<number | null>(null);
  const [serverOffsetMs, setServerOffsetMs] = useState(0);

  // Drawing tools state (shared by active drawer & practice)
  const [tool, setTool] = useState<DrawTool>('pen');
  const [color, setColor] = useState<string>(DRAW_PALETTE[0]);
  const [brushSize, setBrushSize] = useState<number>(DRAW_BRUSH_SIZES[1]);

  // Solo practice state
  const [practiceOps, setPracticeOps] = useState<DrawOp[]>([]);
  const [practicePrompt, setPracticePrompt] = useState(() => pickSinglePrompt('tr', 'mixed'));

  // Tutorial modal
  const [tutorialOpen, setTutorialOpen] = useState(() => {
    if (typeof window === 'undefined') return false;
    return !window.localStorage.getItem(TUTORIAL_STORAGE_KEY);
  });

  const canvasRef = useRef<DrawCanvasHandle | null>(null);
  const practiceCanvasRef = useRef<DrawCanvasHandle | null>(null);
  const feedEndRef = useRef<HTMLDivElement | null>(null);
  const closeHintTimerRef = useRef<number | null>(null);
  const toastTimerRef = useRef<number | null>(null);
  const prevCorrectCountRef = useRef<number>(0);

  const myUid = user?.uid ?? null;
  const isHost = Boolean(room && myUid && room.hostUid === myUid);
  const isDrawer = Boolean(room && myUid && room.drawerUid === myUid);
  const myPlayer = useMemo(
    () => (room && myUid ? room.players.find((p) => p.uid === myUid) ?? null : null),
    [room, myUid],
  );
  const canDrawInRoom = Boolean(room && room.phase === 'drawing' && isDrawer);

  // Toggle immersive body class while inside a room so mobile hides navbar/footer (zero-scroll single screen)
  useEffect(() => {
    if (!room) {
      document.body.classList.remove('draw-room-immersive');
      return;
    }
    document.body.classList.add('draw-room-immersive');
    return () => {
      document.body.classList.remove('draw-room-immersive');
    };
  }, [room]);

  // Fetch public rooms while in lobby
  const fetchPublicRooms = useCallback(async () => {
    setRoomsLoading(true);
    try {
      const list = await getPublicDrawRoomsApi();
      setPublicRooms(list);
    } catch {
      // ignore transient poll failure
    } finally {
      setRoomsLoading(false);
    }
  }, []);

  useEffect(() => {
    if (room || lobbyTab !== 'rooms') return;
    void fetchPublicRooms();
    const id = window.setInterval(() => void fetchPublicRooms(), 6_000);
    return () => window.clearInterval(id);
  }, [room, lobbyTab, fetchPublicRooms]);

  // Countdown ticker synced to server clock
  useEffect(() => {
    if (!room?.phaseEndsAt) {
      setTimeLeftSec(null);
      return;
    }
    const tick = () => {
      const nowServer = Date.now() + serverOffsetMs;
      const secs = Math.max(0, Math.ceil((room.phaseEndsAt! - nowServer) / 1000));
      setTimeLeftSec(secs);
    };
    tick();
    const id = window.setInterval(tick, 300);
    return () => window.clearInterval(id);
  }, [room?.phaseEndsAt, serverOffsetMs]);

  // Show a brief non-blocking toast on the canvas whenever someone guesses correctly
  useEffect(() => {
    if (!room) {
      prevCorrectCountRef.current = 0;
      return;
    }
    const correctItems = room.feed.filter((f) => f.kind === 'correct');
    if (correctItems.length > prevCorrectCountRef.current) {
      const latest = correctItems[correctItems.length - 1];
      setCanvasToast(latest.text);
      if (toastTimerRef.current) window.clearTimeout(toastTimerRef.current);
      toastTimerRef.current = window.setTimeout(() => setCanvasToast(null), 2_200);
    }
    prevCorrectCountRef.current = correctItems.length;
  }, [room]);

  // Auto-scroll guess feed
  useEffect(() => {
    feedEndRef.current?.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
  }, [room?.feed.length]);

  // Clean up ephemeral timers on unmount
  useEffect(() => {
    return () => {
      if (closeHintTimerRef.current) window.clearTimeout(closeHintTimerRef.current);
      if (toastTimerRef.current) window.clearTimeout(toastTimerRef.current);
    };
  }, []);

  const syncCleanRoomUrl = (nextRoomId: string | null) => {
    const url = nextRoomId ? `/draw?room=${encodeURIComponent(nextRoomId)}` : '/draw';
    window.history.replaceState({}, '', url);
  };

  // Subscribe to real-time SSE stream when inside a room
  useEffect(() => {
    if (!room?.roomId) return;
    const roomId = room.roomId;
    let reconnectTimer: number | null = null;
    let stopped = false;
    let unsub: (() => void) | null = null;

    const connect = () => {
      if (stopped) return;
      unsub = subscribeDrawStream(roomId, {
        getToken: () => getAuthBearerToken(undefined, roomId),
        onOpen: () => {
          setStreamConnected(true);
          setRoomError(null);
        },
        onInit: (initRoom, initOps) => {
          setRoom(initRoom);
          setDrawOps(initOps);
          setServerOffsetMs(initRoom.serverNow - Date.now());
        },
        onState: (nextRoom) => {
          setRoom(nextRoom);
          setServerOffsetMs(nextRoom.serverNow - Date.now());
        },
        onDrawOps: (incoming) => {
          setDrawOps((prev) => {
            if (incoming.some((o) => o.kind === 'clear')) {
              const lastClear = incoming.map((o) => o.kind).lastIndexOf('clear');
              return incoming.slice(lastClear + 1);
            }
            return [...prev, ...incoming];
          });
        },
        onReaction: (reaction) => {
          setReactions((prev) => [...prev.slice(-8), reaction]);
          window.setTimeout(() => {
            setReactions((prev) => prev.filter((r) => r.id !== reaction.id));
          }, 2_200);
        },
        onRoomDeleted: (reason) => {
          stopped = true;
          forgetRoomToken(roomId);
          setRoom(null);
          setInviteToken(null);
          setDrawOps([]);
          setStreamConnected(false);
          syncCleanRoomUrl(null);
          setLobbyError(
            reason === 'kicked'
              ? 'Oda sahibi tarafından odadan çıkarıldın.'
              : 'Oda kapatıldı veya tüm oyuncular ayrıldığı için silindi.',
          );
        },
        onError: () => {
          setStreamConnected(false);
          if (stopped) return;
          reconnectTimer = window.setTimeout(async () => {
            if (stopped) return;
            try {
              const snap = await getDrawSnapshotApi(roomId);
              setRoom(snap.room);
              setDrawOps(snap.drawOps);
              setServerOffsetMs(snap.room.serverNow - Date.now());
            } catch {
              // ignore before reconnect attempt
            }
            connect();
          }, 2_000);
        },
      });
    };

    connect();
    return () => {
      stopped = true;
      if (reconnectTimer) window.clearTimeout(reconnectTimer);
      unsub?.();
    };
  }, [room?.roomId]);

  const executeCreateRoom = useCallback(
    async (activeProfile: PlayerProfile) => {
      setLobbyError(null);
      setCreating(true);
      try {
        const identity = await ensureSignedIn(activeProfile.displayName, {
          avatar: activeProfile.avatar,
          color: activeProfile.color,
        });
        if (!identity) return;

        const resolvedCustomTarget =
          targetScoreMode === 'custom' ? sanitizeTargetScore(customTargetScoreInput) : null;

        const res = await createDrawRoomApi({
          title: roomTitle.trim() || undefined,
          visibility,
          language,
          category,
          maxPlayers: sanitizeMaxPlayers(maxPlayers),
          targetScore: resolvedCustomTarget,
          drawDurationSec,
          customWords: customWordsInput.trim() || undefined,
          displayName: activeProfile.displayName,
          avatar: activeProfile.avatar,
          color: activeProfile.color,
        });
        setRoom(res.room);
        setInviteToken(res.inviteToken);
        setDrawOps([]);
        setServerOffsetMs(res.room.serverNow - Date.now());
        syncCleanRoomUrl(res.room.roomId);
      } catch (err) {
        setLobbyError(err instanceof Error ? err.message : 'Çizim odası oluşturulamadı.');
      } finally {
        setCreating(false);
      }
    },
    [
      category,
      customTargetScoreInput,
      customWordsInput,
      drawDurationSec,
      ensureSignedIn,
      language,
      maxPlayers,
      roomTitle,
      targetScoreMode,
      visibility,
    ],
  );

  const executeJoinRoom = useCallback(
    async (
      targetRoomId: string,
      targetInvite: string | null,
      activeProfile: PlayerProfile,
      clearInitial = false,
    ) => {
      setLobbyError(null);
      setJoiningId(targetRoomId);
      try {
        const identity = await ensureSignedIn(
          activeProfile.configured ? activeProfile.displayName : undefined,
          { avatar: activeProfile.avatar, color: activeProfile.color },
        );
        if (!identity) return;
        const res = await joinDrawRoomApi(
          targetRoomId,
          targetInvite,
          activeProfile.configured ? activeProfile.displayName : identity.displayName,
          { avatar: activeProfile.avatar, color: activeProfile.color },
        );
        setRoom(res.room);
        setInviteToken(res.inviteToken);
        setDrawOps([]);
        setServerOffsetMs(res.room.serverNow - Date.now());
        setJoinCodeInput('');
        if (clearInitial) onClearInitialInvite?.();
        syncCleanRoomUrl(res.room.roomId);
      } catch (err) {
        setLobbyError(
          err instanceof Error
            ? err.message
            : 'Bu özel çizim odasına katılmak için geçerli bir davet linki gerekiyor.',
        );
        if (clearInitial) onClearInitialInvite?.();
      } finally {
        setJoiningId(null);
      }
    },
    [ensureSignedIn, onClearInitialInvite],
  );

  // Handle /draw?room=...&invite=... deep-links
  useEffect(() => {
    if (!initialInvite || authLoading || room) return;
    const key = `${initialInvite.roomId}:${initialInvite.inviteToken ?? ''}`;
    if (handledInviteRef.current === key) return;
    handledInviteRef.current = key;

    const hasAccess = Boolean(getRememberedRoomToken(initialInvite.roomId));
    if (!profile.configured && !hasAccess) {
      setPendingAction({
        kind: 'join-invite',
        roomId: initialInvite.roomId,
        inviteToken: initialInvite.inviteToken,
        clearInitial: true,
      });
      setProfileModalOpen(true);
      return;
    }

    void executeJoinRoom(initialInvite.roomId, initialInvite.inviteToken, profile, true);
  }, [initialInvite, authLoading, room, profile, executeJoinRoom]);

  const handleProfileSave = async (input: { displayName: string; avatar: string; color: string }) => {
    setProfileModalBusy(true);
    try {
      await updateProfile(input);
      const nextProfile: PlayerProfile = { ...input, configured: true };
      setProfileModalOpen(false);
      const act = pendingAction;
      setPendingAction(null);
      if (!act) return;
      if (act.kind === 'create') await executeCreateRoom(nextProfile);
      else if (act.kind === 'join-public') await executeJoinRoom(act.roomId, null, nextProfile);
      else if (act.kind === 'join-invite' || act.kind === 'join-code') {
        await executeJoinRoom(act.roomId, act.inviteToken, nextProfile, act.kind === 'join-invite');
      }
    } finally {
      setProfileModalBusy(false);
    }
  };

  const handleCreateSubmit = (e: FormEvent) => {
    e.preventDefault();
    if (!profile.configured) {
      setPendingAction({ kind: 'create' });
      setProfileModalOpen(true);
      return;
    }
    void executeCreateRoom(profile);
  };

  const handleJoinCodeSubmit = (e: FormEvent) => {
    e.preventDefault();
    const parsed = parseInviteInput(joinCodeInput);
    if (!parsed) {
      setLobbyError('Geçerli bir davet linki veya oda kodu gir.');
      return;
    }
    if (!profile.configured) {
      setPendingAction({ kind: 'join-code', roomId: parsed.roomId, inviteToken: parsed.inviteToken });
      setProfileModalOpen(true);
      return;
    }
    void executeJoinRoom(parsed.roomId, parsed.inviteToken, profile);
  };

  const handleEmitRoomOps = useCallback(
    (newOps: DrawOp[]) => {
      if (!room || !canDrawInRoom) return;
      setDrawOps((prev) => {
        if (newOps.some((o) => o.kind === 'clear')) return [];
        return [...prev, ...newOps];
      });
      void pushDrawOpsApi(room.roomId, newOps).catch((err) => {
        setRoomError(err instanceof Error ? err.message : 'Çizim gönderilemedi.');
      });
    },
    [room, canDrawInRoom],
  );

  const handleGuessSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (!room || guessBusy) return;
    const trimmed = guessInput.trim();
    if (!trimmed) return;

    setGuessInput('');
    setGuessBusy(true);
    setRoomError(null);
    try {
      const res = await submitDrawGuessApi(room.roomId, trimmed, makeClientMsgId());
      setRoom(res.room);
      if (res.result === 'close') {
        setCloseHintVisible(true);
        if (closeHintTimerRef.current) window.clearTimeout(closeHintTimerRef.current);
        closeHintTimerRef.current = window.setTimeout(() => setCloseHintVisible(false), 3_000);
      } else if (res.result === 'exact') {
        setCloseHintVisible(false);
      }
    } catch (err) {
      setRoomError(err instanceof Error ? err.message : 'Tahmin gönderilemedi.');
    } finally {
      setGuessBusy(false);
    }
  };

  const handleCopyInvite = async () => {
    if (!room) return;
    const base = `${window.location.origin}/draw?room=${encodeURIComponent(room.roomId)}`;
    const link = inviteToken ? `${base}&invite=${encodeURIComponent(inviteToken)}` : base;
    try {
      await navigator.clipboard.writeText(link);
      setCopiedInvite(true);
      window.setTimeout(() => setCopiedInvite(false), 2_000);
    } catch {
      window.prompt('Davet linkini kopyala:', link);
    }
  };

  const handleLeaveRoom = async (destination?: 'library' | 'home') => {
    const activeId = room?.roomId;
    setExitModalOpen(false);
    setPlayersSheetOpen(false);
    if (activeId) {
      try {
        await leaveDrawRoomApi(activeId);
      } catch {
        // still clear local state
      }
      forgetRoomToken(activeId);
    }
    setRoom(null);
    setInviteToken(null);
    setDrawOps([]);
    setStreamConnected(false);
    syncCleanRoomUrl(null);
    if (destination === 'library') onExitToLibrary();
    else if (destination === 'home') onExitToHome();
  };

  const handleCloseTutorial = () => {
    setTutorialOpen(false);
    try {
      window.localStorage.setItem(TUTORIAL_STORAGE_KEY, '1');
    } catch {
      // ignore storage errors
    }
  };

  const visibleFeed = useMemo(() => {
    if (!room) return [];
    return room.feed.filter((item) => !item.senderUid || !mutedUids.has(item.senderUid));
  }, [room, mutedUids]);

  const sortedPlayers = useMemo(() => {
    if (!room) return [];
    return [...room.players].sort((a, b) => b.score - a.score);
  }, [room]);

  const drawerPlayer = useMemo(
    () => (room && room.drawerUid ? room.players.find((p) => p.uid === room.drawerUid) ?? null : null),
    [room],
  );

  // ==================== ACTIVE ROOM (Single-screen mobile + 3-col desktop) ====================
  if (room) {
    const immersiveStyle = {
      '--draw-vv-height': `${viewport.viewportHeight}px`,
      '--draw-vv-top': `${viewport.offsetTop}px`,
    } as CSSProperties;

    const scoreScale = getScoreScale(room.effectiveTargetScore, Math.max(2, room.players.length));
    const myScore = myPlayer?.score ?? 0;

    const headerWordLabel = (() => {
      if (room.phase === 'lobby') return 'Oyuncular bekleniyor';
      if (room.phase === 'picking') {
        return isDrawer ? 'Bir kelime seç!' : `${drawerPlayer?.displayName ?? 'Oyuncu'} seçiyor...`;
      }
      if (room.phase === 'round-end') return room.lastRoundWord ?? room.secretWord ?? 'Tur Bitti';
      if (room.phase === 'game-end') return 'Oyun Tamamlandı!';
      if (isDrawer || myPlayer?.hasGuessed) return room.secretWord ?? '';
      return room.wordHint ?? '';
    })();

    const frameActive = Boolean(
      room.phaseEndsAt &&
        (room.phase === 'drawing' || room.phase === 'picking' || room.phase === 'round-end'),
    );
    const frameDurationMs =
      room.phaseDurationMs ??
      (room.phase === 'drawing'
        ? room.settings.drawDurationSec * 1000
        : room.phase === 'picking'
          ? 12_000
          : room.phase === 'round-end'
            ? 5_500
            : 0);

    return (
      <div
        className={`draw-immersive-shell ${viewport.keyboardOpen ? 'is-kb-open' : ''}`}
        style={immersiveStyle}
      >
        <ScreenCountdownFrame
          active={frameActive}
          endsAtMs={room.phaseEndsAt}
          totalDurationMs={frameDurationMs}
          serverOffsetMs={serverOffsetMs}
          viewportTop={viewport.offsetTop}
          viewportHeight={viewport.viewportHeight}
          urgentThresholdSec={room.phase === 'drawing' ? 10 : 4}
          emphasis={room.phase === 'round-end' ? 'passive' : 'primary'}
        />
        {/* Top Compact 2-Row HUD Bar (never truncates word hint on mobile) */}
        <header className="draw-hud-bar">
          <div className="draw-hud-row-top">
            <div className="draw-hud-left">
              <span className={`draw-timer-pill ${(timeLeftSec ?? 99) <= 10 ? 'is-urgent' : ''}`}>
                <Clock size={13} />
                <span>{timeLeftSec !== null ? `${timeLeftSec}s` : `T${room.roundNumber}`}</span>
              </span>
              <span
                className="draw-target-pill"
                title={
                  room.targetScoreMode === 'auto'
                    ? 'Kişi sayısına göre otomatik hedef puan'
                    : 'Özel hedef puan'
                }
              >
                <Target size={13} />
                <span>
                  {myScore}/{room.effectiveTargetScore}
                </span>
              </span>
              <button
                type="button"
                className="draw-hud-players-btn"
                onClick={() => setPlayersSheetOpen(true)}
                aria-label="Oyuncular ve skor tablosu"
              >
                <Users size={13} />
                <span>{room.players.length}</span>
              </button>
            </div>

            <div className="draw-hud-right">
              <button
                type="button"
                className="draw-hud-icon-btn"
                onClick={handleCopyInvite}
                aria-label="Davet linkini kopyala"
              >
                {copiedInvite ? <Check size={15} color="#1E5B4C" /> : <Copy size={15} />}
              </button>
              <button
                type="button"
                className="draw-hud-icon-btn"
                onClick={() => setTutorialOpen(true)}
                aria-label="Nasıl oynanır?"
              >
                <GraduationCap size={15} />
              </button>
              <button
                id="draw-room-exit-btn"
                type="button"
                className="draw-hud-icon-btn is-danger"
                onClick={() => setExitModalOpen(true)}
                aria-label="Odadan çık"
              >
                <LogOut size={15} />
              </button>
            </div>
          </div>

          <div className="draw-hud-row-word" aria-live="polite">
            <span
              className={`draw-word-text ${!isDrawer && room.phase === 'drawing' && !myPlayer?.hasGuessed ? 'is-masked' : ''}`}
            >
              {headerWordLabel}
            </span>
            {room.phase === 'drawing' && !isDrawer && !myPlayer?.hasGuessed && room.wordLength > 0 && (
              <span className="draw-word-len">({room.wordLength})</span>
            )}
          </div>
        </header>

        {!streamConnected && (
          <div className="draw-conn-banner">Yeniden bağlanılıyor...</div>
        )}
        {roomError && <div className="draw-err-banner">{roomError}</div>}

        {/* Main 3-Column Desktop / Single-Screen Mobile Body */}
        <div className="draw-room-grid">
          {/* Desktop Left Column: Players & Scores */}
          <aside className="draw-players-col" aria-label="Oyuncu listesi ve skorlar">
            <div className="draw-col-head">
              <strong>{room.title}</strong>
              <span className="badge badge-live">
                🎯 {room.effectiveTargetScore}p
              </span>
            </div>
            <div className="draw-scale-summary">
              {room.targetScoreMode === 'auto' ? 'Otomatik hedef' : 'Özel hedef'} • Tahmin +
              {scoreScale.minGuesserPoints}–{scoreScale.maxGuesserPoints}p • Çizer maks +
              {scoreScale.maxDrawerPoints}p
            </div>
            <ul className="draw-player-list">
              {sortedPlayers.map((p, idx) => {
                const isActiveDrawer = room.drawerUid === p.uid && (room.phase === 'picking' || room.phase === 'drawing');
                const pct = Math.min(100, Math.round((p.score / Math.max(1, room.effectiveTargetScore)) * 100));
                return (
                  <li
                    key={p.uid}
                    className={`draw-player-row ${isActiveDrawer ? 'is-drawing' : ''} ${p.hasGuessed ? 'is-guessed' : ''}`}
                  >
                    <span className="draw-player-rank">{idx + 1}</span>
                    <span className="draw-player-avatar" style={{ backgroundColor: p.color }}>
                      {p.avatar}
                    </span>
                    <div className="draw-player-info">
                      <span className="draw-player-name">
                        {p.displayName}
                        {p.uid === myUid ? ' (Sen)' : ''}
                      </span>
                      <span className="draw-player-sub">
                        {p.score}/{room.effectiveTargetScore} p
                        {isActiveDrawer ? ' • ✏️ Çiziyor' : p.hasGuessed ? ' • ✅ Bildi' : ''}
                      </span>
                      <div className="draw-player-progress" aria-hidden="true">
                        <div className="draw-player-progress-fill" style={{ width: `${pct}%` }} />
                      </div>
                    </div>
                    {p.uid !== myUid && (
                      <div className="draw-player-actions">
                        <button
                          type="button"
                          className="draw-mini-icon-btn"
                          onClick={() =>
                            setMutedUids((prev) => {
                              const next = new Set(prev);
                              if (next.has(p.uid)) next.delete(p.uid);
                              else next.add(p.uid);
                              return next;
                            })
                          }
                          aria-label={mutedUids.has(p.uid) ? 'Sesi/mesajları aç' : 'Sustur'}
                        >
                          {mutedUids.has(p.uid) ? <VolumeX size={14} /> : <Volume2 size={14} />}
                        </button>
                        {isHost && (
                          <button
                            type="button"
                            className="draw-mini-icon-btn is-danger"
                            onClick={() => void kickDrawPlayerApi(room.roomId, p.uid)}
                            aria-label={`${p.displayName} oyuncusunu çıkar`}
                          >
                            <UserMinus size={14} />
                          </button>
                        )}
                      </div>
                    )}
                  </li>
                );
              })}
            </ul>
          </aside>

          {/* Center Column: Canvas + Overlays + Role Toolbar */}
          <main className={`draw-stage-col ${canDrawInRoom ? 'is-drawing-stage' : ''}`}>
            <div className="draw-canvas-stage">
              <DrawCanvas
                ref={canvasRef}
                ops={drawOps}
                canDraw={canDrawInRoom}
                tool={tool}
                color={color}
                brushSize={brushSize}
                reactions={reactions}
                toastText={canvasToast}
                onEmitOps={handleEmitRoomOps}
              />

              {/* Lobby Waiting Overlay */}
              {room.phase === 'lobby' && (
                <div className="draw-stage-overlay">
                  <div className="draw-overlay-card">
                    <h2>{room.title}</h2>
                    <p>
                      {room.players.length}/{room.settings.maxPlayers} oyuncu hazır •{' '}
                      {room.visibility === 'private' ? 'Özel Davet Linkli' : 'Herkese Açık'}
                    </p>
                    <div className="draw-target-info-chip">
                      <Target size={14} />
                      <span>
                        Hedef: <strong>{room.effectiveTargetScore} puan</strong>{' '}
                        ({room.targetScoreMode === 'auto' ? 'Otomatik' : 'Özel'}) • Tahmin +
                        {scoreScale.minGuesserPoints}–{scoreScale.maxGuesserPoints}p
                      </span>
                    </div>
                    <div className="draw-overlay-actions">
                      <button type="button" className="btn btn-soft btn-sm" onClick={handleCopyInvite}>
                        {copiedInvite ? <Check size={15} /> : <Copy size={15} />}
                        {copiedInvite ? 'Link Kopyalandı!' : 'Davet Linki Kopyala'}
                      </button>
                      {isHost ? (
                        <button
                          id="draw-start-game-btn"
                          type="button"
                          className="btn btn-primary btn-sm"
                          disabled={room.players.length < 2}
                          onClick={() => void startDrawGameApi(room.roomId).catch((e) => setRoomError(e.message))}
                        >
                          <Play size={15} />
                          Oyunu Başlat
                        </button>
                      ) : (
                        <span className="draw-waiting-badge">Oda sahibinin başlatması bekleniyor...</span>
                      )}
                    </div>
                  </div>
                </div>
              )}

              {/* Picking Overlay */}
              {room.phase === 'picking' && (
                <div className="draw-stage-overlay">
                  <div className="draw-overlay-card">
                    {isDrawer && room.wordChoices ? (
                      <>
                        <h2>Çizmek istediğin kelimeyi seç</h2>
                        <div className="draw-word-choice-grid">
                          {room.wordChoices.map((choice, idx) => (
                            <button
                              key={`${choice.word}-${idx}`}
                              type="button"
                              className="draw-word-choice-btn"
                              onClick={() =>
                                void pickDrawWordApi(room.roomId, idx).catch((e) => setRoomError(e.message))
                              }
                            >
                              <strong>{choice.word}</strong>
                              <span>{DRAW_DIFFICULTY_LABELS[choice.difficulty]}</span>
                            </button>
                          ))}
                        </div>
                      </>
                    ) : (
                      <>
                        <h2>{drawerPlayer?.displayName ?? 'Oyuncu'} kelime seçiyor...</h2>
                        <p>Hazır ol, çizim birazdan başlayacak!</p>
                      </>
                    )}
                  </div>
                </div>
              )}

              {/* Round End Overlay */}
              {room.phase === 'round-end' && (
                <div className="draw-stage-overlay">
                  <div className="draw-overlay-card">
                    <span className="badge badge-live">Tur Özeti</span>
                    <h2 style={{ marginTop: 6 }}>
                      Kelime: <strong>{room.lastRoundWord}</strong>
                    </h2>
                    <div className="draw-round-scores">
                      {sortedPlayers.slice(0, 4).map((p) => (
                        <div key={p.uid} className="draw-round-score-chip">
                          <span>{p.avatar} {p.displayName}</span>
                          <strong>+{p.roundScore}</strong>
                        </div>
                      ))}
                    </div>
                    <button
                      type="button"
                      className="btn btn-soft btn-sm"
                      onClick={() => canvasRef.current?.exportPng(`playtogether-${room.lastRoundWord || 'cizim'}.png`)}
                    >
                      <Download size={15} />
                      Çizimi Kaydet (PNG)
                    </button>
                  </div>
                </div>
              )}

              {/* Game End Overlay */}
              {room.phase === 'game-end' && (
                <div className="draw-stage-overlay">
                  <div className="draw-overlay-card">
                    <Trophy size={30} color="#C4842C" />
                    <h2>Oyun Bitti!</h2>
                    <div className="draw-round-scores">
                      {sortedPlayers.map((p, idx) => (
                        <div key={p.uid} className="draw-round-score-chip">
                          <span>
                            #{idx + 1} {p.avatar} {p.displayName}
                          </span>
                          <strong>{p.score} p</strong>
                        </div>
                      ))}
                    </div>
                    <div className="draw-overlay-actions">
                      {isHost && (
                        <button
                          type="button"
                          className="btn btn-primary btn-sm"
                          onClick={() => void restartDrawGameApi(room.roomId)}
                        >
                          <RotateCcw size={15} />
                          Tekrar Oyna
                        </button>
                      )}
                      <button type="button" className="btn btn-soft btn-sm" onClick={() => void handleLeaveRoom()}>
                        Odadan Ayrıl
                      </button>
                    </div>
                  </div>
                </div>
              )}
            </div>

            {/* Role-Based Bottom Area (Drawer gets Toolbar, Guesser gets Reactions/Status on desktop) */}
            {canDrawInRoom && (
              <DrawToolbar
                tool={tool}
                color={color}
                brushSize={brushSize}
                onToolChange={setTool}
                onColorChange={setColor}
                onBrushSizeChange={setBrushSize}
                onUndo={() => handleEmitRoomOps([{ kind: 'undo' }])}
                onRedo={() => handleEmitRoomOps([{ kind: 'redo' }])}
                onClear={() => handleEmitRoomOps([{ kind: 'clear' }])}
              />
            )}
          </main>

          {/* Guess Feed & Input Column (Compact bottom dock on mobile when NOT drawing) */}
          <section
            className={`draw-feed-col ${canDrawInRoom ? 'is-drawer-hidden-mobile' : ''}`}
            aria-label="Tahmin ve sohbet akışı"
          >
            <div className="draw-feed-scroll">
              {visibleFeed.map((item) => (
                <div key={item.id} className={`draw-feed-item is-${item.kind}`}>
                  {item.senderName && item.kind !== 'correct' && item.kind !== 'system' && (
                    <strong>{item.senderName}: </strong>
                  )}
                  <span>{item.text}</span>
                </div>
              ))}
              <div ref={feedEndRef} />
            </div>

            {closeHintVisible && (
              <div className="draw-close-hint" role="status">
                🔥 Çok yaklaştın! Biraz daha dikkatli yaz.
              </div>
            )}

            {room.phase === 'drawing' && !isDrawer && myPlayer?.hasGuessed && (
              <div className="draw-reactions-bar" aria-label="Hızlı tepkiler">
                {DRAW_REACTIONS.map((emoji) => (
                  <button
                    key={emoji}
                    type="button"
                    className="draw-reaction-btn"
                    onClick={() => void sendDrawReactionApi(room.roomId, emoji)}
                  >
                    {emoji}
                  </button>
                ))}
              </div>
            )}

            {canDrawInRoom ? (
              <div className="draw-drawer-lock-note">
                Sıra sende — kelimeyi yazmadan çizerek anlat!
              </div>
            ) : (
              <form className="draw-guess-form" onSubmit={handleGuessSubmit}>
                <input
                  id="draw-guess-input"
                  type="text"
                  className="draw-guess-input"
                  placeholder={
                    room.phase !== 'drawing'
                      ? 'Sohbete yaz...'
                      : myPlayer?.hasGuessed
                        ? 'Bilenlerle konuş...'
                        : 'Tahminini yaz...'
                  }
                  value={guessInput}
                  onChange={(e) => setGuessInput(e.target.value)}
                  onFocus={() => {
                    window.setTimeout(() => window.scrollTo(0, 0), 60);
                    window.setTimeout(() => window.scrollTo(0, 0), 250);
                  }}
                  onBlur={() => {
                    window.setTimeout(() => window.scrollTo(0, 0), 80);
                  }}
                  maxLength={80}
                  autoComplete="off"
                  autoCorrect="off"
                  spellCheck={false}
                />
                <button
                  type="submit"
                  className="draw-guess-send-btn"
                  disabled={guessBusy || !guessInput.trim()}
                  aria-label="Gönder"
                >
                  <Send size={18} />
                </button>
              </form>
            )}
          </section>
        </div>

        {/* Mobile Players Bottom Sheet */}
        {playersSheetOpen && (
          <div className="modal-backdrop" role="dialog" aria-modal="true" aria-label="Oyuncular">
            <div className="modal-card draw-sheet-card">
              <div className="modal-header">
                <h2 className="modal-title">
                  Oyuncular ({room.players.length}/{room.settings.maxPlayers})
                </h2>
                <button type="button" className="modal-close-btn" onClick={() => setPlayersSheetOpen(false)}>
                  <X size={18} />
                </button>
              </div>
              <div className="draw-scale-summary" style={{ marginBottom: 8 }}>
                Hedef: <strong>{room.effectiveTargetScore}p</strong> (
                {room.targetScoreMode === 'auto' ? 'Otomatik' : 'Özel'}) • Tahmin +
                {scoreScale.minGuesserPoints}–{scoreScale.maxGuesserPoints}p • Çizer maks +
                {scoreScale.maxDrawerPoints}p
              </div>
              <ul className="draw-player-list">
                {sortedPlayers.map((p, idx) => {
                  const pct = Math.min(100, Math.round((p.score / Math.max(1, room.effectiveTargetScore)) * 100));
                  return (
                    <li key={p.uid} className="draw-player-row">
                      <span className="draw-player-rank">{idx + 1}</span>
                      <span className="draw-player-avatar" style={{ backgroundColor: p.color }}>
                        {p.avatar}
                      </span>
                      <div className="draw-player-info">
                        <span className="draw-player-name">{p.displayName}</span>
                        <span className="draw-player-sub">
                          {p.score}/{room.effectiveTargetScore} p {p.hasGuessed ? '• ✅ Bildi' : ''}
                        </span>
                        <div className="draw-player-progress" aria-hidden="true">
                          <div className="draw-player-progress-fill" style={{ width: `${pct}%` }} />
                        </div>
                      </div>
                      {isHost && p.uid !== myUid && (
                        <button
                          type="button"
                          className="draw-mini-icon-btn is-danger"
                          onClick={() => void kickDrawPlayerApi(room.roomId, p.uid)}
                        >
                          <UserMinus size={14} />
                        </button>
                      )}
                    </li>
                  );
                })}
              </ul>
              <div className="modal-actions">
                <button type="button" className="btn btn-soft btn-sm" onClick={handleCopyInvite}>
                  <Copy size={14} />
                  {copiedInvite ? 'Kopyalandı' : 'Davet Linki'}
                </button>
                <button type="button" className="btn btn-primary btn-sm" onClick={() => setPlayersSheetOpen(false)}>
                  Tamam
                </button>
              </div>
            </div>
          </div>
        )}

        {/* Exit Confirmation */}
        {exitModalOpen && (
          <div className="modal-backdrop" role="dialog" aria-modal="true" aria-label="Odadan çık">
            <div className="modal-card">
              <h2 className="modal-title">Çizim Odasından Çık</h2>
              <p style={{ color: 'var(--ink-500)', margin: '8px 0 18px' }}>
                Odadan ayrıldığında son oyuncuysan oda verileri tamamen silinir.
              </p>
              <div className="modal-actions">
                <button type="button" className="btn btn-soft btn-sm" onClick={() => setExitModalOpen(false)}>
                  Devam Et
                </button>
                <button type="button" className="btn btn-soft btn-sm" onClick={() => void handleLeaveRoom('home')}>
                  Ana Sayfa
                </button>
                <button type="button" className="btn btn-primary btn-sm" onClick={() => void handleLeaveRoom('library')}>
                  Kütüphane
                </button>
              </div>
            </div>
          </div>
        )}

        <DrawTutorialModal open={tutorialOpen} onClose={handleCloseTutorial} />
      </div>
    );
  }

  // ==================== LOBBY & SOLO PRACTICE ====================
  return (
    <main className="main-content draw-lobby-page">
      <div className="container">
        <div className="draw-lobby-shell">
          <header className="chess-header">
            <div className="chess-title-group">
              <div className="c4-title-wrap">
                <h1 className="c4-title">Çiz &amp; Tahmin</h1>
                <span className="badge badge-live">Canlı</span>
              </div>
              <p className="chess-subtitle">
                Gartic tarzı gerçek zamanlı çizim oyunu — web ve mobil tek ekranda sıfır kaydırmayla oyna.
              </p>
            </div>
            <div className="chess-header-actions">
              <button
                type="button"
                className="btn btn-soft btn-sm"
                onClick={() => setTutorialOpen(true)}
              >
                <GraduationCap size={15} />
                <span>Rehber</span>
              </button>
              <button type="button" className="btn btn-soft btn-sm" onClick={onExitToLibrary}>
                <LogOut size={15} />
                <span>Kütüphane</span>
              </button>
            </div>
          </header>

          <div className="c4-mode-tabs" role="tablist" aria-label="Çizim modları">
            <button
              type="button"
              role="tab"
              aria-selected={lobbyTab === 'rooms'}
              className={`c4-mode-tab ${lobbyTab === 'rooms' ? 'active' : ''}`}
              onClick={() => setLobbyTab('rooms')}
            >
              <Users size={16} />
              <span>Canlı Odalar</span>
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={lobbyTab === 'practice'}
              className={`c4-mode-tab ${lobbyTab === 'practice' ? 'active' : ''}`}
              onClick={() => setLobbyTab('practice')}
            >
              <Palette size={16} />
              <span>Serbest Çizim (Pratik)</span>
            </button>
          </div>

          {lobbyError && <div className="draw-err-banner" style={{ marginBottom: 14 }}>{lobbyError}</div>}

          {lobbyTab === 'rooms' ? (
            <div className="draw-lobby-grid">
              {/* Create Room Form */}
              <form className="draw-lobby-card" onSubmit={handleCreateSubmit}>
                <h2 className="chess-panel-title">Yeni Çizim Odası Kur</h2>

                <label className="draw-field">
                  <span>Oda Başlığı (opsiyonel)</span>
                  <input
                    type="text"
                    className="draw-input"
                    placeholder="Örn: Akşam Çizim Keyfi"
                    value={roomTitle}
                    onChange={(e) => setRoomTitle(e.target.value)}
                    maxLength={50}
                  />
                </label>

                <div className="draw-field">
                  <span>Görünürlük</span>
                  <div className="draw-seg-row">
                    <button
                      type="button"
                      className={`chess-mini-pill ${visibility === 'private' ? 'active' : ''}`}
                      onClick={() => setVisibility('private')}
                    >
                      <Lock size={13} /> Özel (Davet Linkli)
                    </button>
                    <button
                      type="button"
                      className={`chess-mini-pill ${visibility === 'public' ? 'active' : ''}`}
                      onClick={() => setVisibility('public')}
                    >
                      <Globe2 size={13} /> Herkese Açık
                    </button>
                  </div>
                </div>

                <div className="draw-two-col">
                  <label className="draw-field">
                    <span>Dil</span>
                    <select
                      className="draw-input"
                      value={language}
                      onChange={(e) => setLanguage(e.target.value === 'en' ? 'en' : 'tr')}
                    >
                      <option value="tr">Türkçe</option>
                      <option value="en">English</option>
                    </select>
                  </label>
                  <label className="draw-field">
                    <span>Kategori</span>
                    <select
                      className="draw-input"
                      value={category}
                      onChange={(e) => setCategory(e.target.value as DrawCategory)}
                    >
                      {(Object.keys(DRAW_CATEGORY_LABELS) as DrawCategory[]).map((cat) => (
                        <option key={cat} value={cat}>
                          {DRAW_CATEGORY_LABELS[cat]}
                        </option>
                      ))}
                    </select>
                  </label>
                </div>

                <div className="draw-two-col">
                  <div className="draw-field">
                    <span>Maks. Oyuncu ({DRAW_MIN_PLAYERS}–{DRAW_MAX_PLAYERS})</span>
                    <div className="draw-max-players-row">
                      <input
                        id="draw-max-players-input"
                        type="number"
                        inputMode="numeric"
                        min={DRAW_MIN_PLAYERS}
                        max={DRAW_MAX_PLAYERS}
                        className="draw-input"
                        value={maxPlayers}
                        onChange={(e) => {
                          const raw = e.target.value;
                          if (raw === '') {
                            setMaxPlayers(DRAW_MIN_PLAYERS);
                            return;
                          }
                          setMaxPlayers(sanitizeMaxPlayers(raw));
                        }}
                      />
                    </div>
                  </div>
                  <label className="draw-field">
                    <span>Çizim Süresi</span>
                    <select
                      className="draw-input"
                      value={drawDurationSec}
                      onChange={(e) => setDrawDurationSec(Number(e.target.value))}
                    >
                      {[60, 75, 90].map((s) => (
                        <option key={s} value={s}>{s} sn</option>
                      ))}
                    </select>
                  </label>
                </div>

                <div className="draw-seg-row" aria-label="Hızlı oyuncu sayısı seçimi">
                  {DRAW_MAX_PLAYERS_PRESETS.map((n) => (
                    <button
                      key={n}
                      type="button"
                      id={`draw-max-players-preset-${n}`}
                      className={`chess-mini-pill ${maxPlayers === n ? 'active' : ''}`}
                      onClick={() => setMaxPlayers(n)}
                    >
                      {n} kişi
                    </button>
                  ))}
                </div>

                {/* Target Score Selector with Auto-Scaling Preview */}
                <div className="draw-field">
                  <span>Hedef Puan (Kazanma Sınırı)</span>
                  <div className="draw-seg-row">
                    <button
                      type="button"
                      id="draw-target-auto-btn"
                      className={`chess-mini-pill ${targetScoreMode === 'auto' ? 'active' : ''}`}
                      onClick={() => setTargetScoreMode('auto')}
                    >
                      <Target size={13} /> Otomatik (Kişi Sayısına Göre)
                    </button>
                    <button
                      type="button"
                      id="draw-target-custom-btn"
                      className={`chess-mini-pill ${targetScoreMode === 'custom' ? 'active' : ''}`}
                      onClick={() => setTargetScoreMode('custom')}
                    >
                      Özel Puan
                    </button>
                  </div>

                  {targetScoreMode === 'custom' ? (
                    <div className="draw-target-custom-row">
                      <div className="draw-seg-row">
                        {TARGET_SCORE_PRESETS.map((preset) => (
                          <button
                            key={preset}
                            type="button"
                            className={`chess-mini-pill ${Number(customTargetScoreInput) === preset ? 'active' : ''}`}
                            onClick={() => setCustomTargetScoreInput(String(preset))}
                          >
                            {preset}p
                          </button>
                        ))}
                      </div>
                      <input
                        id="draw-target-score-input"
                        type="number"
                        inputMode="numeric"
                        min={MIN_TARGET_SCORE}
                        max={MAX_TARGET_SCORE}
                        className="draw-input"
                        placeholder="Örn: 130"
                        value={customTargetScoreInput}
                        onChange={(e) => setCustomTargetScoreInput(e.target.value)}
                      />
                    </div>
                  ) : null}

                  <div className="draw-target-preview">
                    {(() => {
                      const safeCount = sanitizeMaxPlayers(maxPlayers);
                      const previewTarget =
                        targetScoreMode === 'custom'
                          ? (sanitizeTargetScore(customTargetScoreInput) ?? getAutoTargetScore(safeCount))
                          : getAutoTargetScore(safeCount);
                      const previewScale = getScoreScale(previewTarget, safeCount);
                      if (targetScoreMode === 'auto') {
                        return `${safeCount} kişi için otomatik hedef: ${previewTarget}p (tahmin +${previewScale.minGuesserPoints}–${previewScale.maxGuesserPoints}p, çizer maks +${previewScale.maxDrawerPoints}p, ~${previewScale.estimatedTurnsMin}–${previewScale.estimatedTurnsMax} tur). Örnekler: 2 kişi → ${getAutoTargetScore(2)}p • 12 kişi → ${getAutoTargetScore(12)}p • 30 kişi → ${getAutoTargetScore(30)}p`;
                      }
                      return `${previewTarget} puan hedefi (${safeCount} kişi): Tahmin başına +${previewScale.minGuesserPoints}–${previewScale.maxGuesserPoints}p, çizer maks +${previewScale.maxDrawerPoints}p (tahmini ~${previewScale.estimatedTurnsMin}–${previewScale.estimatedTurnsMax} tur)`;
                    })()}
                  </div>
                </div>

                <label className="draw-field">
                  <span>Özel Kelime Paketi (opsiyonel, virgülle ayır)</span>
                  <textarea
                    className="draw-input draw-textarea"
                    placeholder="Örn: kedi, çaydanlık, bisiklet..."
                    value={customWordsInput}
                    onChange={(e) => setCustomWordsInput(e.target.value)}
                    rows={2}
                  />
                </label>

                <button
                  id="draw-create-room-btn"
                  type="submit"
                  className="btn btn-primary"
                  disabled={creating}
                  style={{ width: '100%' }}
                >
                  {creating ? 'Oda Kuruluyor...' : 'Oda Kur & Başla'}
                </button>
              </form>

              {/* Right Column: Join with Invite + Public Rooms */}
              <div className="draw-lobby-side">
                <form className="draw-lobby-card" onSubmit={handleJoinCodeSubmit}>
                  <h2 className="chess-panel-title">Davet Linki / Oda Kodu ile Katıl</h2>
                  <div className="draw-join-row">
                    <KeyRound size={16} color="var(--ink-400)" />
                    <input
                      type="text"
                      className="draw-input"
                      placeholder="https://.../draw?room=d_...&invite=..."
                      value={joinCodeInput}
                      onChange={(e) => setJoinCodeInput(e.target.value)}
                    />
                    <button type="submit" className="btn btn-soft btn-sm">
                      Katıl
                    </button>
                  </div>
                </form>

                <section className="draw-lobby-card">
                  <div className="draw-col-head">
                    <h2 className="chess-panel-title" style={{ margin: 0 }}>Herkese Açık Odalar</h2>
                    <button
                      type="button"
                      className="btn btn-soft btn-sm"
                      onClick={() => void fetchPublicRooms()}
                      disabled={roomsLoading}
                    >
                      <RefreshCw size={14} />
                    </button>
                  </div>

                  {publicRooms.length === 0 ? (
                    <p className="chess-empty-history">
                      Şu anda açık çizim odası yok. Soldan ilk odayı sen kur!
                    </p>
                  ) : (
                    <div className="draw-public-list">
                      {publicRooms.map((r) => (
                        <div key={r.roomId} className="draw-public-item">
                          <div>
                            <strong>{r.title}</strong>
                            <span>
                              {DRAW_CATEGORY_LABELS[r.category]} • {r.language.toUpperCase()} •{' '}
                              {r.playerCount}/{r.maxPlayers} • 🎯{' '}
                              {r.targetScoreMode === 'auto'
                                ? `Oto (${r.effectiveTargetScore}p)`
                                : `${r.effectiveTargetScore}p`}
                            </span>
                          </div>
                          <button
                            type="button"
                            className="btn btn-primary btn-sm"
                            disabled={joiningId === r.roomId || r.playerCount >= r.maxPlayers}
                            onClick={() => {
                              if (!profile.configured) {
                                setPendingAction({ kind: 'join-public', roomId: r.roomId });
                                setProfileModalOpen(true);
                                return;
                              }
                              void executeJoinRoom(r.roomId, null, profile);
                            }}
                          >
                            {joiningId === r.roomId ? '...' : 'Katıl'}
                          </button>
                        </div>
                      ))}
                    </div>
                  )}
                </section>
              </div>
            </div>
          ) : (
            <div className="draw-practice-shell">
              <div className="draw-practice-bar">
                <div>
                  <span className="draw-control-label">Çizim Fikri:</span>{' '}
                  <strong>{practicePrompt.word}</strong>{' '}
                  <span className="badge badge-warm">
                    {DRAW_DIFFICULTY_LABELS[practicePrompt.difficulty]}
                  </span>
                </div>
                <div className="draw-practice-actions">
                  <button
                    type="button"
                    className="btn btn-soft btn-sm"
                    onClick={() => setPracticePrompt(pickSinglePrompt(language, category))}
                  >
                    <Shuffle size={14} /> Yeni Kelime
                  </button>
                  <button
                    type="button"
                    className="btn btn-soft btn-sm"
                    onClick={() =>
                      practiceCanvasRef.current?.exportPng(`playtogether-${practicePrompt.word}.png`)
                    }
                  >
                    <Download size={14} /> PNG İndir
                  </button>
                </div>
              </div>

              <div className="draw-practice-canvas">
                <DrawCanvas
                  ref={practiceCanvasRef}
                  ops={practiceOps}
                  canDraw
                  tool={tool}
                  color={color}
                  brushSize={brushSize}
                  onEmitOps={(newOps) =>
                    setPracticeOps((prev) =>
                      newOps.some((o) => o.kind === 'clear') ? [] : [...prev, ...newOps],
                    )
                  }
                />
              </div>

              <DrawToolbar
                tool={tool}
                color={color}
                brushSize={brushSize}
                onToolChange={setTool}
                onColorChange={setColor}
                onBrushSizeChange={setBrushSize}
                onUndo={() => setPracticeOps((prev) => [...prev, { kind: 'undo' }])}
                onRedo={() => setPracticeOps((prev) => [...prev, { kind: 'redo' }])}
                onClear={() => setPracticeOps([])}
              />
            </div>
          )}
        </div>
      </div>

      <PlayerProfileModal
        open={profileModalOpen}
        title="Çizer Profilini Seç"
        subtitle="Çizim odasında görünecek adını ve avatarını belirle."
        submitLabel="Devam Et"
        initialProfile={profile}
        busy={profileModalBusy}
        onSave={handleProfileSave}
        onClose={() => {
          setProfileModalOpen(false);
          setPendingAction(null);
        }}
      />

      <DrawTutorialModal open={tutorialOpen} onClose={handleCloseTutorial} />
    </main>
  );
}
