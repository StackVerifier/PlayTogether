import { collection, onSnapshot, query, where } from 'firebase/firestore';
import {
  AlertTriangle,
  ExternalLink,
  Globe2,
  KeyRound,
  Lock,
  Plus,
  RefreshCw,
  Users,
} from 'lucide-react';
import { useCallback, useEffect, useRef, useState, type FormEvent } from 'react';
import { GAME_CATALOG } from '../../data/games';
import type { Language } from '../../game/types';
import { useAuth } from '../../lib/authContext';
import { db, handleFirestoreError, OperationType } from '../../lib/firebase';
import {
  createRoomApi,
  getPublicRoomsApi,
  joinRoomApi,
  type PublicRoomSummary,
  type RoomDoc,
  type RoomVisibility,
} from '../../lib/roomApi';
import { parseInviteInput } from '../../shared/roomContracts';
import { GameIcon } from '../GameIcon';

interface RoomLobbyProps {
  gameId: string;
  initialInvite: { roomId: string; inviteToken: string | null } | null;
  onClearInitialInvite: () => void;
  onEnterRoom: (room: RoomDoc, inviteToken: string | null) => void;
}

const TIMER_OPTIONS = [
  { value: 60, label: '60 sn' },
  { value: 105, label: '105 sn' },
  { value: 120, label: '120 sn' },
  { value: 0, label: 'Süresiz' },
];

const NICKNAME_STORAGE_KEY = 'playtogether_nickname';

function loadSavedNickname(): string {
  try {
    return window.sessionStorage.getItem(NICKNAME_STORAGE_KEY) ?? '';
  } catch {
    return '';
  }
}

function saveNickname(value: string): void {
  try {
    const clean = value.trim().slice(0, 32);
    if (clean) {
      window.sessionStorage.setItem(NICKNAME_STORAGE_KEY, clean);
    } else {
      window.sessionStorage.removeItem(NICKNAME_STORAGE_KEY);
    }
  } catch {
    // ignore storage errors
  }
}

export function RoomLobby({
  gameId,
  initialInvite,
  onClearInitialInvite,
  onEnterRoom,
}: RoomLobbyProps) {
  const { user, firebaseUser, loading, authError, showBrowserFallback, ensureSignedIn } =
    useAuth();
  const gameMeta = GAME_CATALOG.find((g) => g.id === gameId) ?? GAME_CATALOG[0];

  const [visibility, setVisibility] = useState<RoomVisibility>('private');
  const [title, setTitle] = useState('');
  const [nickname, setNickname] = useState(loadSavedNickname);
  const nicknameRef = useRef(nickname);
  const handledInviteKeyRef = useRef<string | null>(null);
  const [maxPlayers, setMaxPlayers] = useState(2);
  const [language, setLanguage] = useState<Language>('tr');
  const [turnDurationSec, setTurnDurationSec] = useState(105);

  const [joinCodeInput, setJoinCodeInput] = useState('');
  const [joinCodeBusy, setJoinCodeBusy] = useState(false);

  const [publicRooms, setPublicRooms] = useState<PublicRoomSummary[]>([]);
  const [memberRoomIds, setMemberRoomIds] = useState<Set<string>>(new Set());
  const [roomsLoading, setRoomsLoading] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [joiningId, setJoiningId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    nicknameRef.current = nickname;
  }, [nickname]);

  // Prefill nickname from active identity once if user hasn't picked one yet
  useEffect(() => {
    if (!user?.displayName || nickname.trim()) return;
    setNickname(user.displayName.slice(0, 32));
  }, [user?.displayName, nickname]);

  const handleNicknameChange = (next: string) => {
    setNickname(next);
    saveNickname(next);
  };

  const fetchGuestPublicRooms = useCallback(async () => {
    setRoomsLoading(true);
    try {
      const list = await getPublicRoomsApi(gameMeta.id);
      setPublicRooms(list);
      setMemberRoomIds(new Set());
    } catch {
      // keep previous list quietly on transient network error
    } finally {
      setRoomsLoading(false);
    }
  }, [gameMeta.id]);

  // Browse public rooms without login wall (sanitized summaries), upgrade to live onSnapshot if signed in with Google
  useEffect(() => {
    if (loading) return;

    if (!firebaseUser) {
      fetchGuestPublicRooms();
      const id = window.setInterval(fetchGuestPublicRooms, 6_000);
      return () => window.clearInterval(id);
    }

    setRoomsLoading(true);
    const q = query(collection(db, 'rooms'), where('visibility', '==', 'public'));

    const unsub = onSnapshot(
      q,
      (snap) => {
        const docs = snap.docs
          .map((d) => d.data() as RoomDoc)
          .filter((r) => r.gameId === gameMeta.id)
          .sort((a, b) => b.updatedAt - a.updatedAt);

        setPublicRooms(
          docs.map((r) => ({
            roomId: r.roomId,
            gameId: r.gameId,
            title: r.title,
            status: r.status,
            memberCount: r.memberIds.length,
            maxPlayers: r.maxPlayers,
            language: r.language,
            turnDurationSec: r.turnDurationSec,
            updatedAt: r.updatedAt,
          })),
        );
        setMemberRoomIds(
          new Set(docs.filter((r) => r.memberIds.includes(firebaseUser.uid)).map((r) => r.roomId)),
        );
        setRoomsLoading(false);
      },
      (err) => {
        setRoomsLoading(false);
        try {
          handleFirestoreError(err, OperationType.LIST, 'rooms');
        } catch {
          setError('Açık odalar listesi yüklenemedi.');
        }
      },
    );

    return () => unsub();
  }, [firebaseUser, loading, gameMeta.id, fetchGuestPublicRooms]);

  // Handle invite deep-link (?room=...&invite=...) or sessionStorage reconnect once per invite key (no double join race)
  useEffect(() => {
    if (!initialInvite || loading) return;

    const inviteKey = `${initialInvite.roomId}:${initialInvite.inviteToken ?? ''}`;
    if (handledInviteKeyRef.current === inviteKey) return;
    handledInviteKeyRef.current = inviteKey;

    let cancelled = false;
    (async () => {
      setJoiningId(initialInvite.roomId);
      setError(null);
      try {
        const desiredName = nicknameRef.current.trim() || undefined;
        const identity = await ensureSignedIn(desiredName);
        if (!identity || cancelled) return;
        const res = await joinRoomApi(
          initialInvite.roomId,
          initialInvite.inviteToken,
          desiredName || identity.displayName,
        );
        if (!cancelled) {
          onClearInitialInvite();
          onEnterRoom(res.room, res.inviteToken);
        }
      } catch (err) {
        if (!cancelled) {
          setError(
            err instanceof Error
              ? err.message
              : 'Bu özel odaya katılmak için geçerli bir davet linki gerekiyor.',
          );
          onClearInitialInvite();
        }
      } finally {
        if (!cancelled) setJoiningId(null);
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [initialInvite, loading, ensureSignedIn, onClearInitialInvite, onEnterRoom]);

  const handleCreateRoom = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    setSubmitting(true);
    try {
      const identity = await ensureSignedIn(nickname.trim() || undefined);
      if (!identity) return;

      const res = await createRoomApi({
        gameId: gameMeta.id,
        title: title.trim() || undefined,
        visibility,
        maxPlayers,
        language,
        turnDurationSec,
        displayName: nickname.trim() || identity.displayName,
      });
      onEnterRoom(res.room, res.inviteToken);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Oda oluşturulamadı.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleJoinPublic = async (roomId: string) => {
    setError(null);
    setJoiningId(roomId);
    try {
      const identity = await ensureSignedIn(nickname.trim() || undefined);
      if (!identity) return;
      const res = await joinRoomApi(roomId, null, nickname.trim() || identity.displayName);
      onEnterRoom(res.room, res.inviteToken);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Odaya katılınamadı.');
    } finally {
      setJoiningId(null);
    }
  };

  const handleJoinByCodeOrLink = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    const parsed = parseInviteInput(joinCodeInput);
    if (!parsed) {
      setError('Lütfen geçerli bir oda kodu veya davet linki yapıştırın.');
      return;
    }

    setJoinCodeBusy(true);
    try {
      const identity = await ensureSignedIn(nickname.trim() || undefined);
      if (!identity) return;
      const res = await joinRoomApi(
        parsed.roomId,
        parsed.inviteToken,
        nickname.trim() || identity.displayName,
      );
      setJoinCodeInput('');
      onEnterRoom(res.room, res.inviteToken);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Odaya katılınamadı.');
    } finally {
      setJoinCodeBusy(false);
    }
  };

  return (
    <main className="main-content rooms-page">
      <div className="container">
        <div className="rooms-hero-bar">
          <div className="rooms-hero-left">
            <GameIcon icon={gameMeta.icon} bg={gameMeta.iconBg} color={gameMeta.iconColor} />
            <div>
              <h1 className="rooms-title">{gameMeta.title} — Odalar</h1>
              <p className="rooms-subtitle">
                Giriş yapmadan hemen oda kurabilirsin; kimliğin tarayıcı önbelleğinde saklanır, oyun
                kapanınca oda verisi tamamen silinir.
              </p>
            </div>
          </div>
        </div>

        {(error || authError) && (
          <div className="game-banner error" style={{ margin: '0 0 16px' }} role="alert">
            <span className="game-banner-content">
              <AlertTriangle size={17} />
              <span>{error || authError}</span>
            </span>
            {showBrowserFallback && (
              <a
                href={window.location.href}
                target="_blank"
                rel="noopener noreferrer"
                className="btn btn-white btn-sm"
              >
                <ExternalLink size={14} />
                Tarayıcıda Aç
              </a>
            )}
          </div>
        )}

        <div className="rooms-grid">
          {/* Oda Kurma Formu */}
          <section className="rooms-card" aria-label="Yeni oda oluştur">
            <h2 style={{ fontSize: '1.22rem', marginBottom: 14 }}>Yeni Oda Kur</h2>

            <form onSubmit={handleCreateRoom}>
              <div className="setup-group">
                <label htmlFor="player-nickname-input" className="setup-label">
                  Oyun İçi Adın (İsteğe Bağlı)
                </label>
                <div className="player-name-field">
                  <input
                    id="player-nickname-input"
                    type="text"
                    maxLength={32}
                    placeholder="Örn: Oyuncu Adı"
                    value={nickname}
                    onChange={(e) => handleNicknameChange(e.target.value)}
                  />
                </div>
              </div>

              <div className="setup-group">
                <span className="setup-label">Oda Gizliliği</span>
                <div className="visibility-toggle">
                  <button
                    id="room-visibility-private"
                    type="button"
                    className={`visibility-btn ${visibility === 'private' ? 'active' : ''}`}
                    onClick={() => setVisibility('private')}
                  >
                    <Lock size={17} />
                    Özel Oda
                    <small>Davet linki zorunlu</small>
                  </button>
                  <button
                    id="room-visibility-public"
                    type="button"
                    className={`visibility-btn ${visibility === 'public' ? 'active' : ''}`}
                    onClick={() => setVisibility('public')}
                  >
                    <Globe2 size={17} />
                    Herkese Açık
                    <small>Açık listede görünür</small>
                  </button>
                </div>
              </div>

              <div className="setup-group">
                <label htmlFor="room-title-input" className="setup-label">
                  Oda Adı (İsteğe Bağlı)
                </label>
                <div className="player-name-field">
                  <input
                    id="room-title-input"
                    type="text"
                    maxLength={60}
                    placeholder="Örn: Akşam Kelime Turu"
                    value={title}
                    onChange={(e) => setTitle(e.target.value)}
                  />
                </div>
              </div>

              <div className="setup-group">
                <span className="setup-label">
                  <Users size={15} style={{ verticalAlign: '-2px', marginRight: 5 }} />
                  Maksimum Oyuncu
                </span>
                <div className="segmented-row">
                  {[2, 3, 4].map((count) => (
                    <button
                      key={count}
                      type="button"
                      className={`seg-btn ${maxPlayers === count ? 'active' : ''}`}
                      onClick={() => setMaxPlayers(count)}
                    >
                      {count} Kişi
                    </button>
                  ))}
                </div>
              </div>

              <div className="setup-group">
                <span className="setup-label">Dil</span>
                <div className="segmented-row">
                  <button
                    type="button"
                    className={`seg-btn ${language === 'tr' ? 'active' : ''}`}
                    onClick={() => setLanguage('tr')}
                  >
                    Türkçe (TR)
                  </button>
                  <button
                    type="button"
                    className={`seg-btn ${language === 'en' ? 'active' : ''}`}
                    onClick={() => setLanguage('en')}
                  >
                    English (EN)
                  </button>
                </div>
              </div>

              <div className="setup-group">
                <span className="setup-label">Tur Süresi</span>
                <div className="segmented-row">
                  {TIMER_OPTIONS.map((opt) => (
                    <button
                      key={opt.value}
                      type="button"
                      className={`seg-btn ${turnDurationSec === opt.value ? 'active' : ''}`}
                      onClick={() => setTurnDurationSec(opt.value)}
                    >
                      {opt.label}
                    </button>
                  ))}
                </div>
              </div>

              <button
                id="create-room-submit-btn"
                type="submit"
                className="btn btn-primary btn-lg"
                style={{ width: '100%' }}
                disabled={submitting}
              >
                <Plus size={18} />
                {submitting ? 'Oda Kuruluyor...' : 'Odayı Oluştur'}
              </button>
            </form>
          </section>

          {/* Oda Kodu / Davet Linki + Herkese Açık Odalar */}
          <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
            <section className="rooms-card" aria-label="Oda kodu veya davet linki ile katıl">
              <h2 style={{ fontSize: '1.12rem', marginBottom: 10, display: 'flex', alignItems: 'center', gap: 8 }}>
                <KeyRound size={18} color="var(--violet-500)" />
                Oda Kodu veya Davet Linki ile Katıl
              </h2>
              <form
                onSubmit={handleJoinByCodeOrLink}
                style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}
              >
                <input
                  id="join-code-input"
                  type="text"
                  className="invite-url-input"
                  style={{ flex: '1 1 200px' }}
                  placeholder="r_xxx kodu veya davet bağlantısı yapıştır..."
                  value={joinCodeInput}
                  onChange={(e) => setJoinCodeInput(e.target.value)}
                  aria-label="Oda kodu veya davet bağlantısı"
                />
                <button
                  id="join-code-submit-btn"
                  type="submit"
                  className="btn btn-violet btn-sm"
                  disabled={joinCodeBusy || !joinCodeInput.trim()}
                >
                  {joinCodeBusy ? 'Katılınıyor...' : 'Katıl'}
                </button>
              </form>
            </section>

            <section className="rooms-card" aria-label="Herkese açık odalar">
              <div
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  marginBottom: 14,
                  gap: 8,
                }}
              >
                <h2 style={{ fontSize: '1.22rem' }}>Açık Odalar</h2>
                <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                  {!user && (
                    <button
                      type="button"
                      className="btn btn-soft btn-sm"
                      onClick={fetchGuestPublicRooms}
                      aria-label="Açık odaları yenile"
                    >
                      <RefreshCw size={14} />
                    </button>
                  )}
                  <span className="badge badge-live">{publicRooms.length} Oda</span>
                </div>
              </div>

              {roomsLoading ? (
                <div className="empty-rooms-box">
                  <p>Açık odalar yükleniyor...</p>
                </div>
              ) : publicRooms.length === 0 ? (
                <div className="empty-rooms-box">
                  <Globe2 size={28} color="var(--ink-400)" />
                  <p>Şu an açık oda yok.</p>
                  <p style={{ fontSize: '0.84rem' }}>
                    Soldan <strong>Herkese Açık</strong> veya <strong>Özel Oda</strong> kurarak ilk
                    oyunu başlatabilirsin.
                  </p>
                </div>
              ) : (
                <div className="public-rooms-list">
                  {publicRooms.map((room) => {
                    const isMember = memberRoomIds.has(room.roomId);
                    const isFull = room.memberCount >= room.maxPlayers;
                    const canJoin = isMember || (room.status === 'waiting' && !isFull);

                    return (
                      <article key={room.roomId} className="room-list-item">
                        <div className="room-item-info">
                          <div className="room-item-title">
                            <span>{room.title}</span>
                            <span
                              className={`badge ${
                                room.status === 'waiting' ? 'badge-live' : 'badge-warm'
                              }`}
                            >
                              {room.status === 'waiting'
                                ? 'Bekliyor'
                                : room.status === 'playing'
                                  ? 'Oyunda'
                                  : 'Bitti'}
                            </span>
                          </div>
                          <div className="room-item-meta">
                            <span>
                              {room.memberCount}/{room.maxPlayers} Oyuncu
                            </span>
                            <span>•</span>
                            <span>{room.language === 'tr' ? 'Türkçe' : 'English'}</span>
                            <span>•</span>
                            <span>
                              {room.turnDurationSec > 0 ? `${room.turnDurationSec} sn` : 'Süresiz'}
                            </span>
                          </div>
                        </div>

                        <button
                          type="button"
                          className={`btn btn-sm ${canJoin ? 'btn-violet' : 'btn-disabled'}`}
                          disabled={!canJoin || joiningId === room.roomId}
                          onClick={() => handleJoinPublic(room.roomId)}
                        >
                          {isMember
                            ? 'Geri Dön'
                            : joiningId === room.roomId
                              ? 'Katılınıyor...'
                              : isFull
                                ? 'Dolu'
                                : room.status !== 'waiting'
                                  ? 'Oyunda'
                                  : 'Katıl'}
                        </button>
                      </article>
                    );
                  })}
                </div>
              )}
            </section>
          </div>
        </div>
      </div>
    </main>
  );
}
