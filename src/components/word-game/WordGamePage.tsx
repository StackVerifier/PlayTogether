import {
  AlertTriangle,
  BookOpen,
  CheckCircle2,
  ChevronLeft,
  Clock,
  Globe2,
  History,
  Info,
  Package,
  RefreshCw,
  Settings,
  Table2,
  Users,
  Wifi,
  WifiOff,
  X,
} from 'lucide-react';
import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  ALPHABET_ORDER,
  BINGO_BONUS,
  DEFAULT_PLAYER_PRESETS,
  LANGUAGE_LABELS,
} from '../../game/config';
import { useConnectionManager } from '../../game/connection';
import { getDefaultDictionary } from '../../game/dictionary';
import {
  createGame,
  handleTurnTimeout,
  passTurn,
  playMove,
  shufflePlayerRack,
  swapTiles,
} from '../../game/engine';
import { calculateMoveScore } from '../../game/scoring';
import { clearGameState, loadGameState, saveGameState } from '../../game/storage';
import type { GameState, Language, PlacedTile, PlayerSetupInput, Tile } from '../../game/types';
import { validateMove } from '../../game/validation';
import { GameBoard } from './GameBoard';
import { GameOverModal } from './GameOverModal';
import { GameSetupModal } from './GameSetupModal';
import { InvalidWordModal } from './InvalidWordModal';
import { RulesAndScoresPanel } from './RulesAndScoresPanel';
import { Scoreboard } from './Scoreboard';

interface WordGamePageProps {
  onBack: () => void;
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

type MobileSheet = 'rules' | 'scores' | 'history' | null;

function formatTimer(seconds: number): string {
  const safe = Math.max(0, seconds);
  const mins = Math.floor(safe / 60);
  const secs = safe % 60;
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}

export function WordGamePage({ onBack }: WordGamePageProps) {
  const connection = useConnectionManager();

  const [savedSnapshot] = useState(() => loadGameState());
  const [gameState, setGameState] = useState<GameState>(() =>
    createGame({
      language: 'tr',
      players: DEFAULT_PLAYER_PRESETS.slice(0, 4).map((p, i) => ({
        id: `player-${i + 1}`,
        name: p.name,
        color: p.color,
      })),
    }),
  );
  const [setupOpen, setSetupOpen] = useState(true);
  const [infoOpen, setInfoOpen] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [pendingBlank, setPendingBlank] = useState<PendingBlankPlacement | null>(null);
  const [invalidWordsPopup, setInvalidWordsPopup] = useState<string[] | null>(null);
  const [mobileSheet, setMobileSheet] = useState<MobileSheet>(null);

  const [draftPlacements, setDraftPlacements] = useState<PlacedTile[]>([]);
  const [selectedTileId, setSelectedTileId] = useState<string | null>(null);
  const [swapMode, setSwapMode] = useState(false);
  const [swapSelectedIds, setSwapSelectedIds] = useState<string[]>([]);
  const [feedback, setFeedback] = useState<FeedbackBanner | null>(() =>
    savedSnapshot.corrupted
      ? {
          type: 'error',
          text: 'Önceki oyun kaydı okunamadığı için temiz bir oyun başlatıldı.',
        }
      : null,
  );
  const [timeLeftSec, setTimeLeftSec] = useState<number | null>(
    gameState.turnDurationSec > 0 ? gameState.turnDurationSec : null,
  );

  const dictionary = useMemo(
    () => getDefaultDictionary(gameState.language),
    [gameState.language],
  );
  const activePlayer = gameState.players[gameState.currentPlayerIndex];

  useEffect(() => {
    if (!setupOpen && gameState.status === 'playing') {
      saveGameState(gameState);
    }
  }, [gameState, setupOpen]);

  useEffect(() => {
    if (setupOpen || gameState.status !== 'playing' || gameState.turnDurationSec <= 0) {
      setTimeLeftSec(gameState.turnDurationSec > 0 ? gameState.turnDurationSec : null);
      return;
    }
    setTimeLeftSec(gameState.turnDurationSec);
  }, [gameState.turnNumber, gameState.turnDurationSec, gameState.status, gameState.id, setupOpen]);

  useEffect(() => {
    if (
      setupOpen ||
      gameState.status !== 'playing' ||
      !connection.isConnected ||
      timeLeftSec === null ||
      timeLeftSec <= 0
    ) {
      return;
    }

    const id = window.setInterval(() => {
      setTimeLeftSec((prev) => (prev !== null ? Math.max(0, prev - 1) : null));
    }, 1000);
    return () => window.clearInterval(id);
  }, [setupOpen, gameState.status, connection.isConnected, timeLeftSec === null]);

  useEffect(() => {
    if (setupOpen || gameState.status !== 'playing' || !connection.isConnected) return;
    if (timeLeftSec !== 0) return;

    const currentName = activePlayer.name;
    const res = handleTurnTimeout(gameState, { isConnected: connection.isConnected });
    if (res.ok) {
      setGameState(res.state);
      setDraftPlacements([]);
      setSelectedTileId(null);
      setSwapMode(false);
      setSwapSelectedIds([]);
      setFeedback({
        type: 'error',
        text: `${currentName} için süre doldu! Sıra otomatik olarak sonraki oyuncuya geçti.`,
      });
    }
  }, [timeLeftSec, setupOpen, gameState, activePlayer.name, connection.isConnected]);

  useEffect(() => {
    if (!feedback || feedback.type !== 'success') return;
    const timer = window.setTimeout(() => setFeedback(null), 5000);
    return () => window.clearTimeout(timer);
  }, [feedback]);

  const livePreview = useMemo(() => {
    if (draftPlacements.length === 0) {
      return {
        status: 'empty' as const,
        label: gameState.isFirstMove ? 'İlk hamle: H8 (★)' : 'Mevcut harfe bağla',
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
    const wordList = breakdown.words.map((w) => w.word).join(', ');
    return {
      status: 'valid' as const,
      label: `${wordList} → +${breakdown.totalScore} P`,
    };
  }, [draftPlacements, gameState, activePlayer.id, dictionary, connection.isConnected]);

  const handleStartNewGame = useCallback(
    (config: { language: Language; players: PlayerSetupInput[]; turnDurationSec: number }) => {
      const fresh = createGame(config);
      clearGameState();
      setGameState(fresh);
      setDraftPlacements([]);
      setSelectedTileId(null);
      setPendingBlank(null);
      setInvalidWordsPopup(null);
      setSwapMode(false);
      setSwapSelectedIds([]);

      const starter = fresh.players[fresh.currentPlayerIndex];
      const drawn = fresh.startingDraw?.[fresh.currentPlayerIndex];
      const drawSummary = drawn
        ? ` Çekiliş: ${starter.name} (${drawn.letter}) ilk başlar.`
        : '';

      setFeedback({
        type: 'success',
        text: `${config.players.length} oyunculu ${LANGUAGE_LABELS[config.language]} oyunu başladı.${drawSummary}`,
      });
      setSetupOpen(false);
      setSettingsOpen(false);
    },
    [],
  );

  const handleResumeSaved = useCallback(() => {
    if (!savedSnapshot.state) return;
    setGameState(savedSnapshot.state);
    setDraftPlacements([]);
    setSelectedTileId(null);
    setPendingBlank(null);
    setInvalidWordsPopup(null);
    setSwapMode(false);
    setSwapSelectedIds([]);
    setFeedback({ type: 'success', text: 'Kaydedilmiş oyun yüklendi. Kaldığın yerden devam!' });
    setSetupOpen(false);
  }, [savedSnapshot.state]);

  const handleSelectRackTile = useCallback(
    (tileId: string) => {
      if (swapMode) {
        setSwapSelectedIds((prev) =>
          prev.includes(tileId) ? prev.filter((id) => id !== tileId) : [...prev, tileId],
        );
        return;
      }
      setSelectedTileId((prev) => (prev === tileId ? null : tileId));
    },
    [swapMode],
  );

  const handlePlaceTile = useCallback(
    (tileId: string, row: number, col: number) => {
      if (!connection.isConnected) {
        setFeedback({
          type: 'error',
          text: 'Bağlantı koptu. Taş yerleştirmek için önce yeniden bağlanın.',
        });
        return;
      }

      if (gameState.board[row][col].tile !== null) return;
      if (draftPlacements.some((p) => p.row === row && p.col === col)) return;

      const tile = activePlayer.rack.find((t) => t.id === tileId);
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
    [activePlayer.rack, connection.isConnected, draftPlacements, gameState.board],
  );

  const handleConfirmBlankLetter = useCallback(
    (letter: string) => {
      if (!pendingBlank) return;
      const { tile, row, col } = pendingBlank;
      setDraftPlacements((prev) => [
        ...prev.filter((p) => p.tile.id !== tile.id),
        { row, col, tile, assignedLetter: letter },
      ]);
      setPendingBlank(null);
      setFeedback(null);
    },
    [pendingBlank],
  );

  const handleRecallDraftAt = useCallback((row: number, col: number) => {
    setDraftPlacements((prev) => prev.filter((p) => !(p.row === row && p.col === col)));
    setFeedback(null);
  }, []);

  const handleRecallAll = useCallback(() => {
    setDraftPlacements([]);
    setSelectedTileId(null);
    setFeedback(null);
  }, []);

  const handleSubmitMove = useCallback(() => {
    const res = playMove(gameState, activePlayer.id, draftPlacements, dictionary, {
      isConnected: connection.isConnected,
    });

    if (!res.ok) {
      if (res.errorCode === 'INVALID_WORD' && res.invalidWords && res.invalidWords.length > 0) {
        setInvalidWordsPopup(res.invalidWords);
        setFeedback(null);
        return;
      }
      setFeedback({ type: 'error', text: res.message });
      return;
    }

    setGameState(res.state);
    setDraftPlacements([]);
    setSelectedTileId(null);
    setInvalidWordsPopup(null);

    if (res.state.status === 'finished') {
      clearGameState();
    }

    const words = res.breakdown?.words.map((w) => w.word).join(', ') ?? '';
    const bonusText =
      res.breakdown && res.breakdown.bingoBonus > 0
        ? ` (+${res.breakdown.bingoBonus} tam el bonusu)`
        : '';
    setFeedback({
      type: 'success',
      text: `${activePlayer.name}, "${words}" ile +${res.breakdown?.totalScore ?? 0} puan kazandı.${bonusText}`,
    });
  }, [activePlayer, connection.isConnected, dictionary, draftPlacements, gameState]);

  const handleShuffleRack = useCallback(() => {
    if (!connection.isConnected) return;
    setGameState((prev) => shufflePlayerRack(prev, activePlayer.id));
  }, [activePlayer.id, connection.isConnected]);

  const handlePassTurn = useCallback(() => {
    const res = passTurn(gameState, activePlayer.id, { isConnected: connection.isConnected });
    if (!res.ok) {
      setFeedback({ type: 'error', text: res.message });
      return;
    }
    setGameState(res.state);
    setDraftPlacements([]);
    setSelectedTileId(null);
    setSwapMode(false);
    setSwapSelectedIds([]);
    if (res.state.status === 'finished') {
      clearGameState();
    }
    setFeedback({
      type: 'error',
      text: `${activePlayer.name} sırasını pas geçti.`,
    });
  }, [activePlayer, connection.isConnected, gameState]);

  const handleToggleSwapMode = useCallback(() => {
    setDraftPlacements([]);
    setSelectedTileId(null);
    setSwapSelectedIds([]);
    setSwapMode((prev) => !prev);
  }, []);

  const handleConfirmSwap = useCallback(() => {
    const res = swapTiles(gameState, activePlayer.id, swapSelectedIds, {
      isConnected: connection.isConnected,
    });
    if (!res.ok) {
      setFeedback({ type: 'error', text: res.message });
      return;
    }
    setGameState(res.state);
    setSwapMode(false);
    setSwapSelectedIds([]);
    setFeedback({
      type: 'success',
      text: `${activePlayer.name}, ${swapSelectedIds.length} harf taşını değiştirdi.`,
    });
  }, [activePlayer, connection.isConnected, gameState, swapSelectedIds]);

  return (
    <main className="main-content word-game-shell">
      <div className="container">
        <div className="game-frame">
          {/* Calm Header Bar */}
          <header className="game-topbar">
            <div className="game-topbar-left">
              <button
                id="game-back-btn"
                type="button"
                className="topbar-icon-btn"
                aria-label="Kütüphaneye dön"
                onClick={onBack}
              >
                <ChevronLeft size={21} />
              </button>
              <h1 className="game-topbar-title">Kelime Oyunu</h1>
              <button
                id="game-info-btn"
                type="button"
                className="topbar-icon-btn desktop-only-btn"
                aria-label="Oyun kuralları ve puanlama bilgisi"
                onClick={() => setInfoOpen(true)}
              >
                <Info size={18} />
              </button>
            </div>

            <div className="game-topbar-right">
              <span className="topbar-pill desktop-only-pill" aria-label="Oyun dili">
                <Globe2 size={14} />
                {LANGUAGE_LABELS[gameState.language]}
              </span>

              <span id="player-count-badge" className="topbar-pill desktop-only-pill">
                <Users size={14} />
                {gameState.players.length} Oyuncu
              </span>

              <span
                id="connection-status-pill"
                className={`topbar-pill ${
                  connection.status === 'connected'
                    ? 'status-online'
                    : connection.status === 'reconnecting'
                      ? 'status-reconnecting'
                      : 'status-offline'
                }`}
              >
                <span className="status-dot" />
                <span className="status-text">
                  {connection.status === 'connected'
                    ? 'Çevrimiçi'
                    : connection.status === 'reconnecting'
                      ? 'Bağlanıyor'
                      : 'Koptu'}
                </span>
              </span>

              <div className="settings-popover-wrap">
                <button
                  id="game-settings-btn"
                  type="button"
                  className="topbar-icon-btn"
                  aria-label="Oyun ayarları"
                  aria-expanded={settingsOpen}
                  onClick={() => setSettingsOpen((prev) => !prev)}
                >
                  <Settings size={18} />
                </button>

                {settingsOpen && (
                  <div className="settings-popover" role="menu">
                    <button
                      id="settings-new-game-btn"
                      type="button"
                      className="settings-item"
                      onClick={() => {
                        setSettingsOpen(false);
                        setSetupOpen(true);
                      }}
                    >
                      <Users size={16} />
                      Yeni Oyun / Oyuncu &amp; Dil Seç
                    </button>

                    <button
                      id="settings-toggle-connection-btn"
                      type="button"
                      className={`settings-item ${connection.isConnected ? 'danger' : ''}`}
                      onClick={() => {
                        setSettingsOpen(false);
                        if (connection.isConnected) {
                          connection.simulateDisconnect();
                        } else {
                          connection.reconnect();
                        }
                      }}
                    >
                      {connection.isConnected ? <WifiOff size={16} /> : <Wifi size={16} />}
                      {connection.isConnected
                        ? 'Bağlantı Kopmasını Simüle Et'
                        : 'Yeniden Bağlan'}
                    </button>
                  </div>
                )}
              </div>
            </div>
          </header>

          {/* Compact Mobile Quick Strip: Scores + Bag + Timer + 1-Tap Sheets */}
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

            <div className="mobile-tools-row">
              <span className="mobile-stat-pill" aria-label="Kalan taş sayısı">
                <Package size={13} /> {gameState.bag.length}
              </span>
              <span
                className={`mobile-stat-pill timer ${timeLeftSec !== null && timeLeftSec <= 15 && gameState.status === 'playing' ? 'urgent' : ''}`}
                aria-label="Kalan tur süresi"
              >
                <Clock size={13} /> {timeLeftSec === null ? '∞' : formatTimer(timeLeftSec)}
              </span>

              <button
                id="mobile-rules-btn"
                type="button"
                className="mobile-sheet-btn"
                onClick={() => setMobileSheet('rules')}
              >
                <BookOpen size={14} /> Kurallar
              </button>
              <button
                id="mobile-scores-btn"
                type="button"
                className="mobile-sheet-btn"
                onClick={() => setMobileSheet('scores')}
              >
                <Table2 size={14} /> Puanlar
              </button>
              <button
                id="mobile-history-btn"
                type="button"
                className="mobile-sheet-btn"
                onClick={() => setMobileSheet('history')}
              >
                <History size={14} /> Geçmiş
              </button>
            </div>
          </div>

          {/* Connection Alert Banner */}
          {connection.status !== 'connected' && (
            <div
              id="connection-alert-banner"
              className={`game-banner ${connection.status === 'reconnecting' ? 'reconnecting' : 'offline'}`}
              role="alert"
            >
              <span className="game-banner-content">
                <WifiOff size={18} />
                {connection.status === 'reconnecting'
                  ? 'Yeniden bağlanılıyor, lütfen bekleyin...'
                  : 'Bağlantı koptu. Hamleler duraklatıldı.'}
              </span>
              {connection.status === 'disconnected' && (
                <button
                  id="reconnect-btn"
                  type="button"
                  className="btn btn-white btn-sm"
                  onClick={connection.reconnect}
                >
                  <RefreshCw size={15} />
                  Yeniden Bağlan
                </button>
              )}
            </div>
          )}

          {/* Action Feedback Banner */}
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

          {/* Main 3-Column Game Arena (Desktop) / Single Zero-Ping-Pong Flow (Mobile) */}
          <div className="game-arena">
            <div className="desktop-sidebar-slot">
              <Scoreboard
                players={gameState.players}
                currentPlayerIndex={gameState.currentPlayerIndex}
                bagCount={gameState.bag.length}
                turnNumber={gameState.turnNumber}
                history={gameState.history}
                startingDraw={gameState.startingDraw}
              />
            </div>

            <GameBoard
              board={gameState.board}
              activePlayer={activePlayer}
              draftPlacements={draftPlacements}
              selectedTileId={selectedTileId}
              swapMode={swapMode}
              swapSelectedIds={swapSelectedIds}
              timeLeftSec={timeLeftSec}
              isConnected={connection.isConnected}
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

            <div className="desktop-sidebar-slot">
              <RulesAndScoresPanel activeLanguage={gameState.language} />
            </div>
          </div>
        </div>
      </div>

      {/* Centered Invalid Word Popup (TR & EN, easy dismiss on mobile & desktop) */}
      {invalidWordsPopup && (
        <InvalidWordModal
          language={gameState.language}
          invalidWords={invalidWordsPopup}
          onClose={() => setInvalidWordsPopup(null)}
          onRecallAll={handleRecallAll}
        />
      )}

      {/* Mobile Slide-Up Sheet for Kurallar / Harf Puanları / Geçmiş */}
      {mobileSheet && (
        <div
          className="modal-backdrop mobile-sheet-backdrop"
          role="dialog"
          aria-modal="true"
          onClick={() => setMobileSheet(null)}
        >
          <div className="modal-card mobile-sheet-card" onClick={(e) => e.stopPropagation()}>
            <div className="modal-header">
              <h2>
                {mobileSheet === 'rules' && 'Nasıl Oynanır?'}
                {mobileSheet === 'scores' && 'Harf Puanları (100 Taş)'}
                {mobileSheet === 'history' && 'Skor & Son Hamleler'}
              </h2>
              <button
                id="mobile-sheet-close-btn"
                type="button"
                className="modal-close"
                aria-label="Kapat"
                onClick={() => setMobileSheet(null)}
              >
                <X size={20} />
              </button>
            </div>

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
                bagCount={gameState.bag.length}
                turnNumber={gameState.turnNumber}
                history={gameState.history}
                startingDraw={gameState.startingDraw}
              />
            )}
          </div>
        </div>
      )}

      {/* Joker / BOŞ Harf Seçici Modal */}
      {pendingBlank && (
        <div
          className="modal-backdrop"
          role="dialog"
          aria-modal="true"
          aria-labelledby="joker-modal-title"
          onClick={() => setPendingBlank(null)}
        >
          <div className="modal-card" onClick={(e) => e.stopPropagation()}>
            <div className="modal-header">
              <div>
                <h2 id="joker-modal-title">BOŞ (Joker) Harf Seç</h2>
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

      {/* Setup Modal */}
      {setupOpen && (
        <GameSetupModal
          hasSavedGame={Boolean(savedSnapshot.state && savedSnapshot.state.status === 'playing')}
          canClose={gameState.turnNumber > 1 || gameState.history.length > 0}
          defaultLanguage={gameState.language}
          defaultPlayerCount={gameState.players.length}
          onStart={handleStartNewGame}
          onResumeSaved={handleResumeSaved}
          onClose={() => setSetupOpen(false)}
        />
      )}

      {/* Detailed Info Modal */}
      {infoOpen && (
        <div
          className="modal-backdrop"
          role="dialog"
          aria-modal="true"
          aria-labelledby="info-modal-title"
          onClick={() => setInfoOpen(false)}
        >
          <div className="modal-card" onClick={(e) => e.stopPropagation()}>
            <div className="modal-header">
              <h2 id="info-modal-title">Kelime Oyunu Kılavuzu</h2>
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
                <strong>1. Başlangıç:</strong> 15×15 (A–O × 1–15) tahta ve 100 harf taşı (2 BOŞ joker
                dahil) kullanılır. Torbadan çekilen taşlarda BOŞ çeken veya A harfine en yakın olan
                oyuncu ilk başlar.
              </p>
              <p>
                <strong>2. Geçerli Dizilim:</strong> İlk kelime merkezdeki <code>H8 (★)</code>{' '}
                karesinden geçmeli ve en az 2 harfli olmalıdır. Kelimeler soldan sağa veya yukarıdan
                aşağı yazılır; çapraz veya sağdan sola kabul edilmez.
              </p>
              <p>
                <strong>3. İzin Verilmeyen Kelimeler:</strong> Özel isimler (<em>Bahar</em> gibi
                cins isim olanlar hariç), kısaltmalar (<em>TDK</em>) ve kesme işaretli kelimeler
                geçersizdir.
              </p>
              <p>
                <strong>4. Çarpanlar &amp; Bonus:</strong> Önce harf katları (<code>2H</code>,{' '}
                <code>3H</code>), ardından kelime katları (<code>2K</code>, <code>3K</code>)
                hesaplanır. Tek elde 7 taşın tamamını kullanan <strong>+{BINGO_BONUS} bonus puan</strong>{' '}
                alır.
              </p>
              <p>
                <strong>5. Oyun Sonu:</strong> Kalan taş puanları düşülür; taşlarını bitiren
                oyuncu varsa diğerlerinin toplamı ona eklenir.
              </p>
            </div>

            <button
              type="button"
              className="btn btn-primary"
              style={{ marginTop: 18, width: '100%' }}
              onClick={() => setInfoOpen(false)}
            >
              Anladım, Oyuna Dön
            </button>
          </div>
        </div>
      )}

      {/* Game Over Modal */}
      {gameState.status === 'finished' && !setupOpen && (
        <GameOverModal
          state={gameState}
          onPlayAgain={() => setSetupOpen(true)}
          onBackToLibrary={onBack}
        />
      )}
    </main>
  );
}
