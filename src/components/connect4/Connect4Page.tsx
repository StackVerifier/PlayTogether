import {
  ArrowRight,
  Bot,
  CheckCircle2,
  ChevronLeft,
  GraduationCap,
  Info,
  Lightbulb,
  LogOut,
  Puzzle,
  RotateCcw,
  Trophy,
  Undo2,
  Users,
  X,
} from 'lucide-react';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { chooseBestMove, getBestMoveHint } from '../../connect4/ai';
import {
  applyDrop,
  applyPopOut,
  cloneBoard,
  createEmptyBoard,
  findWinningLine,
  isBoardFull,
  otherPlayer,
} from '../../connect4/engine';
import { CONNECT4_PUZZLES } from '../../connect4/puzzles';
import { loadConnect4Stats, saveConnect4Stats } from '../../connect4/storage';
import type {
  Connect4Difficulty,
  Connect4Grid,
  Connect4Hint,
  Connect4Mode,
  Connect4Move,
  Connect4Stats,
  Connect4ThemeId,
  Connect4Variant,
  Connect4WinInfo,
  PlayerId,
} from '../../connect4/types';
import { useAuth } from '../../lib/authContext';
import { Connect4Board } from './Connect4Board';
import { Connect4TutorialModal } from './Connect4TutorialModal';

interface Connect4PageProps {
  onExitToLibrary: () => void;
  onExitToHome: () => void;
}

interface HistorySnapshot {
  board: Connect4Grid;
  currentPlayer: PlayerId;
  lastMove: Connect4Move | null;
  winInfo: Connect4WinInfo | null;
  isDraw: boolean;
}

const DIFFICULTY_OPTIONS: Array<{ id: Connect4Difficulty; label: string }> = [
  { id: 'easy', label: 'Başlangıç' },
  { id: 'medium', label: 'Orta' },
  { id: 'hard', label: 'Zor' },
  { id: 'master', label: 'Usta' },
];

const THEME_OPTIONS: Array<{ id: Connect4ThemeId; label: string }> = [
  { id: 'classic', label: 'Klasik' },
  { id: 'pastel', label: 'Pastel' },
  { id: 'wood', label: 'Ahşap' },
];

export function Connect4Page({ onExitToLibrary, onExitToHome }: Connect4PageProps) {
  const { profile } = useAuth();
  const [stats, setStats] = useState<Connect4Stats>(() => loadConnect4Stats());

  const [mode, setMode] = useState<Connect4Mode>('ai');
  const [variant, setVariant] = useState<Connect4Variant>('classic');
  const [difficulty, setDifficulty] = useState<Connect4Difficulty>('medium');
  const [humanStarts, setHumanStarts] = useState(true);
  const [puzzleIndex, setPuzzleIndex] = useState(0);

  const [board, setBoard] = useState<Connect4Grid>(() => createEmptyBoard());
  const [currentPlayer, setCurrentPlayer] = useState<PlayerId>(1);
  const [lastMove, setLastMove] = useState<Connect4Move | null>(null);
  const [winInfo, setWinInfo] = useState<Connect4WinInfo | null>(null);
  const [isDraw, setIsDraw] = useState(false);
  const [history, setHistory] = useState<HistorySnapshot[]>([]);
  const [sessionScore, setSessionScore] = useState({ p1: 0, p2: 0 });
  const [hint, setHint] = useState<Connect4Hint | null>(null);
  const [puzzleFeedback, setPuzzleFeedback] = useState<{
    ok: boolean;
    text: string;
  } | null>(null);
  const [aiThinking, setAiThinking] = useState(false);

  const [tutorialOpen, setTutorialOpen] = useState(() => !loadConnect4Stats().tutorialSeen);
  const [infoOpen, setInfoOpen] = useState(false);
  const [restartOpen, setRestartOpen] = useState(false);
  const [exitOpen, setExitOpen] = useState(false);

  const aiTimerRef = useRef<number | null>(null);
  const activePuzzle = CONNECT4_PUZZLES[puzzleIndex] ?? CONNECT4_PUZZLES[0];
  const effectiveVariant: Connect4Variant = mode === 'puzzle' ? activePuzzle.variant : variant;
  const aiPlayer: PlayerId = humanStarts ? 2 : 1;
  const gameEnded = winInfo !== null || isDraw || Boolean(puzzleFeedback?.ok);
  const anyModalOpen = tutorialOpen || infoOpen || restartOpen || exitOpen;

  const p1Name = useMemo(() => {
    if (mode === 'puzzle') return 'Sen';
    if (profile.configured && profile.displayName) return profile.displayName;
    return mode === 'ai' ? 'Sen' : '1. Oyuncu';
  }, [mode, profile.configured, profile.displayName]);

  const p2Name = useMemo(() => {
    if (mode === 'ai') return `YZ (${DIFFICULTY_OPTIONS.find((d) => d.id === difficulty)?.label ?? 'Orta'})`;
    return '2. Oyuncu';
  }, [mode, difficulty]);

  useEffect(() => {
    saveConnect4Stats(stats);
  }, [stats]);

  const clearAiTimer = useCallback(() => {
    if (aiTimerRef.current !== null) {
      window.clearTimeout(aiTimerRef.current);
      aiTimerRef.current = null;
    }
    setAiThinking(false);
  }, []);

  useEffect(() => () => clearAiTimer(), [clearAiTimer]);

  const resetBoardForCurrentSetup = useCallback(
    (overrides?: {
      nextMode?: Connect4Mode;
      nextPuzzleIndex?: number;
      nextHumanStarts?: boolean;
    }) => {
      clearAiTimer();
      const targetMode = overrides?.nextMode ?? mode;
      const targetPuzzleIdx = overrides?.nextPuzzleIndex ?? puzzleIndex;

      setHint(null);
      setPuzzleFeedback(null);
      setHistory([]);
      setLastMove(null);
      setWinInfo(null);
      setIsDraw(false);
      setRestartOpen(false);

      if (targetMode === 'puzzle') {
        const target = CONNECT4_PUZZLES[targetPuzzleIdx] ?? CONNECT4_PUZZLES[0];
        setBoard(cloneBoard(target.board));
        setCurrentPlayer(target.playerToMove);
      } else {
        setBoard(createEmptyBoard());
        setCurrentPlayer(1);
      }
    },
    [clearAiTimer, mode, puzzleIndex],
  );

  const recordOutcome = useCallback(
    (winner: PlayerId | 'draw') => {
      if (mode === 'puzzle') return;
      if (winner === 'draw') {
        setStats((prev) => ({ ...prev, draws: prev.draws + 1, streak: 0 }));
        return;
      }
      setSessionScore((prev) => ({
        p1: winner === 1 ? prev.p1 + 1 : prev.p1,
        p2: winner === 2 ? prev.p2 + 1 : prev.p2,
      }));
      if (mode === 'ai') {
        const humanWon = winner === (humanStarts ? 1 : 2);
        setStats((prev) => {
          const nextStreak = humanWon ? prev.streak + 1 : 0;
          return {
            ...prev,
            wins: humanWon ? prev.wins + 1 : prev.wins,
            losses: humanWon ? prev.losses : prev.losses + 1,
            streak: nextStreak,
            bestStreak: Math.max(prev.bestStreak, nextStreak),
          };
        });
      }
    },
    [mode, humanStarts],
  );

  const executeMove = useCallback(
    (col: number, type: 'drop' | 'pop', actor: PlayerId) => {
      if (gameEnded) return;

      // Puzzle mode validation
      if (mode === 'puzzle') {
        const expectedType = activePuzzle.solutionType ?? 'drop';
        if (type === expectedType && activePuzzle.solutionCols.includes(col)) {
          const applied =
            type === 'drop' ? applyDrop(board, col, actor) : applyPopOut(board, col, actor);
          if (!applied) return;
          const row = 'row' in applied && typeof applied.row === 'number' ? applied.row : 5;
          setBoard(applied.board);
          setLastMove({ type, col, row, player: actor });
          const win = findWinningLine(applied.board, actor);
          if (win) setWinInfo(win);
          setHint(null);
          setPuzzleFeedback({
            ok: true,
            text: `Doğru çözüm! "${activePuzzle.title}" bulmacasını tamamladın.`,
          });
          setStats((prev) =>
            prev.solvedPuzzleIds.includes(activePuzzle.id)
              ? prev
              : { ...prev, solvedPuzzleIds: [...prev.solvedPuzzleIds, activePuzzle.id] },
          );
        } else {
          setPuzzleFeedback({
            ok: false,
            text:
              expectedType === 'pop' && type === 'drop'
                ? 'Bu bölümde taş bırakmak yerine alttan kendi taşını çıkarmayı (PopOut) dene!'
                : 'Bu hamle hedefe ulaştırmıyor. Tahtayı incele veya İpucu butonuna tıkla.',
          });
        }
        return;
      }

      const applied =
        type === 'drop' ? applyDrop(board, col, actor) : applyPopOut(board, col, actor);
      if (!applied) return;

      const row = 'row' in applied && typeof applied.row === 'number' ? applied.row : 5;
      setHistory((prev) => [
        ...prev.slice(-41),
        {
          board: cloneBoard(board),
          currentPlayer,
          lastMove,
          winInfo,
          isDraw,
        },
      ]);
      setHint(null);
      setBoard(applied.board);
      setLastMove({ type, col, row, player: actor });

      const win = findWinningLine(applied.board, actor);
      if (win) {
        setWinInfo(win);
        recordOutcome(win.winner);
        return;
      }
      if (effectiveVariant === 'classic' && isBoardFull(applied.board)) {
        setIsDraw(true);
        recordOutcome('draw');
        return;
      }
      setCurrentPlayer(otherPlayer(actor));
    },
    [
      gameEnded,
      mode,
      activePuzzle,
      board,
      currentPlayer,
      lastMove,
      winInfo,
      isDraw,
      effectiveVariant,
      recordOutcome,
    ],
  );

  // AI turn trigger
  useEffect(() => {
    if (mode !== 'ai' || gameEnded || anyModalOpen || currentPlayer !== aiPlayer) {
      return;
    }
    setAiThinking(true);
    aiTimerRef.current = window.setTimeout(() => {
      const move = chooseBestMove(board, aiPlayer, difficulty, effectiveVariant);
      setAiThinking(false);
      aiTimerRef.current = null;
      executeMove(move.col, move.type, aiPlayer);
    }, 260);
    return () => clearAiTimer();
  }, [
    mode,
    gameEnded,
    anyModalOpen,
    currentPlayer,
    aiPlayer,
    board,
    difficulty,
    effectiveVariant,
    executeMove,
    clearAiTimer,
  ]);

  // Keyboard 1-7 support
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (anyModalOpen || gameEnded || aiThinking) return;
      if (mode === 'ai' && currentPlayer === aiPlayer) return;
      if (e.key >= '1' && e.key <= '7') {
        e.preventDefault();
        executeMove(Number(e.key) - 1, 'drop', currentPlayer);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [anyModalOpen, gameEnded, aiThinking, mode, currentPlayer, aiPlayer, executeMove]);

  const handleUndo = () => {
    if (history.length === 0 || aiThinking) return;
    clearAiTimer();
    const stepsBack = mode === 'ai' && history.length >= 2 && currentPlayer !== aiPlayer ? 2 : 1;
    const targetIdx = Math.max(0, history.length - stepsBack);
    const snap = history[targetIdx];
    setHistory((prev) => prev.slice(0, targetIdx));
    setBoard(snap.board);
    setCurrentPlayer(snap.currentPlayer);
    setLastMove(snap.lastMove);
    setWinInfo(snap.winInfo);
    setIsDraw(snap.isDraw);
    setHint(null);
  };

  const handleHint = () => {
    if (gameEnded || aiThinking) return;
    if (mode === 'puzzle') {
      setHint({
        col: activePuzzle.solutionCols[0],
        type: activePuzzle.solutionType ?? 'drop',
        title: 'Bulmaca İpucu',
        explanation: activePuzzle.hintText,
      });
      return;
    }
    const nextHint = getBestMoveHint(board, currentPlayer, effectiveVariant);
    if (nextHint) setHint(nextHint);
  };

  const boardDisabled =
    gameEnded || aiThinking || (mode === 'ai' && currentPlayer === aiPlayer);

  const activeTurnLabel = (() => {
    if (winInfo) {
      if (mode === 'puzzle') return 'Bulmaca Çözüldü!';
      const name = winInfo.winner === 1 ? (mode === 'ai' && !humanStarts ? p2Name : p1Name) : (mode === 'ai' && !humanStarts ? p1Name : p2Name);
      return `${name} Kazandı!`;
    }
    if (isDraw) return 'Berabere!';
    if (mode === 'puzzle') return activePuzzle.title;
    if (aiThinking) return 'YZ düşünüyor...';
    const isP1Turn = currentPlayer === 1;
    const label = isP1Turn
      ? mode === 'ai' && !humanStarts
        ? p2Name
        : p1Name
      : mode === 'ai' && !humanStarts
        ? p1Name
        : p2Name;
    return `Sıra: ${label}`;
  })();

  const markTutorialSeen = () => {
    setTutorialOpen(false);
    setStats((prev) => (prev.tutorialSeen ? prev : { ...prev, tutorialSeen: true }));
  };

  return (
    <main className="main-content c4-page">
      <div className="container">
        <div className="c4-shell">
          {/* Header */}
          <header className="sudoku-topbar">
            <div className="sudoku-topbar-left">
              <button
                id="c4-back-btn"
                type="button"
                className="topbar-icon-btn"
                onClick={() => setExitOpen(true)}
                aria-label="Oyundan çık"
              >
                <ChevronLeft size={21} />
              </button>
              <div className="c4-title-wrap">
                <h1 className="c4-title">4 Taş</h1>
                <span className="badge badge-live">
                  {effectiveVariant === 'popout' ? 'PopOut' : 'Klasik 7×6'}
                </span>
              </div>
            </div>

            <div className="sudoku-topbar-right">
              <button
                id="c4-tutorial-btn"
                type="button"
                className="sudoku-topbar-text-btn"
                onClick={() => setTutorialOpen(true)}
                aria-label="Oynanış öğreticisi"
              >
                <GraduationCap size={16} />
                <span>Öğretici</span>
              </button>

              <button
                id="c4-info-btn"
                type="button"
                className="topbar-icon-btn"
                onClick={() => setInfoOpen(true)}
                aria-label="Tarihçe ve kurallar"
              >
                <Info size={18} />
              </button>

              <button
                id="c4-exit-btn"
                type="button"
                className="sudoku-topbar-text-btn is-exit"
                onClick={() => setExitOpen(true)}
                aria-label="Oyundan çık"
              >
                <LogOut size={15} />
                <span>Oyundan Çık</span>
              </button>
            </div>
          </header>

          {/* Mode Tabs */}
          <div className="c4-mode-tabs" role="tablist" aria-label="4 Taş oyun modları">
            <button
              id="c4-mode-ai"
              type="button"
              role="tab"
              aria-selected={mode === 'ai'}
              className={`c4-mode-tab ${mode === 'ai' ? 'active' : ''}`}
              onClick={() => {
                setMode('ai');
                resetBoardForCurrentSetup({ nextMode: 'ai' });
              }}
            >
              <Bot size={16} />
              <span>Yapay Zekâ</span>
            </button>
            <button
              id="c4-mode-local"
              type="button"
              role="tab"
              aria-selected={mode === 'local'}
              className={`c4-mode-tab ${mode === 'local' ? 'active' : ''}`}
              onClick={() => {
                setMode('local');
                resetBoardForCurrentSetup({ nextMode: 'local' });
              }}
            >
              <Users size={16} />
              <span>2 Oyuncu</span>
            </button>
            <button
              id="c4-mode-puzzle"
              type="button"
              role="tab"
              aria-selected={mode === 'puzzle'}
              className={`c4-mode-tab ${mode === 'puzzle' ? 'active' : ''}`}
              onClick={() => {
                setMode('puzzle');
                resetBoardForCurrentSetup({ nextMode: 'puzzle', nextPuzzleIndex: puzzleIndex });
              }}
            >
              <Puzzle size={16} />
              <span>Bulmacalar ({stats.solvedPuzzleIds.length}/{CONNECT4_PUZZLES.length})</span>
            </button>
          </div>

          <div className="c4-layout">
            {/* Board Column */}
            <div className="c4-board-col">
              {/* Active Turn Banner */}
              <div className={`c4-turn-bar ${winInfo ? 'is-win' : isDraw ? 'is-draw' : ''}`}>
                <span className="c4-turn-left">
                  <span className={`c4-turn-swatch p${winInfo ? winInfo.winner : currentPlayer}`} />
                  <strong>{activeTurnLabel}</strong>
                </span>
                {mode !== 'puzzle' && (
                  <span className="c4-score-inline">
                    {sessionScore.p1} — {sessionScore.p2}
                  </span>
                )}
              </div>

              {hint && (
                <div className="sudoku-hint-banner" role="status">
                  <div className="sudoku-hint-body">
                    <Lightbulb size={18} color="#8A5A12" />
                    <div>
                      <strong>{hint.title}:</strong> {hint.explanation}
                    </div>
                  </div>
                  <button
                    type="button"
                    className="sudoku-hint-close"
                    onClick={() => setHint(null)}
                    aria-label="İpucunu kapat"
                  >
                    <X size={16} />
                  </button>
                </div>
              )}

              {puzzleFeedback && (
                <div
                  className={`c4-puzzle-banner ${puzzleFeedback.ok ? 'ok' : 'warn'}`}
                  role="status"
                >
                  <span>
                    {puzzleFeedback.ok && (
                      <CheckCircle2 size={16} style={{ verticalAlign: '-3px', marginRight: 6 }} />
                    )}
                    {puzzleFeedback.text}
                  </span>
                  {puzzleFeedback.ok && puzzleIndex < CONNECT4_PUZZLES.length - 1 && (
                    <button
                      id="c4-next-puzzle-btn"
                      type="button"
                      className="btn btn-primary btn-sm"
                      onClick={() => {
                        const nextIdx = puzzleIndex + 1;
                        setPuzzleIndex(nextIdx);
                        resetBoardForCurrentSetup({ nextMode: 'puzzle', nextPuzzleIndex: nextIdx });
                      }}
                    >
                      Sonraki
                      <ArrowRight size={14} />
                    </button>
                  )}
                </div>
              )}

              <Connect4Board
                board={board}
                currentPlayer={currentPlayer}
                variant={effectiveVariant}
                theme={stats.theme}
                disabled={boardDisabled}
                lastMove={lastMove}
                winInfo={winInfo}
                hint={hint}
                onDrop={(col) => executeMove(col, 'drop', currentPlayer)}
                onPopOut={(col) => executeMove(col, 'pop', currentPlayer)}
              />

              {(winInfo || isDraw) && mode !== 'puzzle' && (
                <div className="c4-end-bar">
                  <span>
                    <Trophy size={16} color="#8A5A12" style={{ verticalAlign: '-3px', marginRight: 6 }} />
                    {activeTurnLabel}
                  </span>
                  <button
                    id="c4-play-again-btn"
                    type="button"
                    className="btn btn-primary btn-sm"
                    onClick={() => resetBoardForCurrentSetup()}
                  >
                    <RotateCcw size={14} />
                    Tekrar Oyna
                  </button>
                </div>
              )}
            </div>

            {/* Side Controls Column */}
            <aside className="c4-controls-col">
              {mode === 'puzzle' ? (
                <div className="c4-panel-card">
                  <div className="c4-panel-head">
                    <strong>{activePuzzle.level}. {activePuzzle.title}</strong>
                    <span className="badge badge-warm">{activePuzzle.subtitle}</span>
                  </div>
                  <p className="c4-panel-desc">{activePuzzle.goal}</p>

                  <div className="c4-puzzle-grid" role="group" aria-label="Taktik bulmacalar">
                    {CONNECT4_PUZZLES.map((p, idx) => {
                      const solved = stats.solvedPuzzleIds.includes(p.id);
                      const active = idx === puzzleIndex;
                      return (
                        <button
                          key={p.id}
                          type="button"
                          className={`c4-puzzle-chip ${active ? 'active' : ''} ${
                            solved ? 'solved' : ''
                          }`}
                          onClick={() => {
                            setPuzzleIndex(idx);
                            resetBoardForCurrentSetup({ nextMode: 'puzzle', nextPuzzleIndex: idx });
                          }}
                        >
                          {p.level}
                          {solved ? ' ✓' : ''}
                        </button>
                      );
                    })}
                  </div>
                </div>
              ) : (
                <div className="c4-panel-card">
                  {mode === 'ai' && (
                    <div className="c4-setting-group">
                      <span className="setup-label">YZ Zorluk</span>
                      <div className="segmented-row">
                        {DIFFICULTY_OPTIONS.map((opt) => (
                          <button
                            key={opt.id}
                            type="button"
                            className={`seg-btn ${difficulty === opt.id ? 'active' : ''}`}
                            onClick={() => {
                              setDifficulty(opt.id);
                              resetBoardForCurrentSetup();
                            }}
                          >
                            {opt.label}
                          </button>
                        ))}
                      </div>
                    </div>
                  )}

                  <div className="c4-setting-group">
                    <span className="setup-label">Oyun Kuralı</span>
                    <div className="segmented-row">
                      <button
                        type="button"
                        className={`seg-btn ${variant === 'classic' ? 'active' : ''}`}
                        onClick={() => {
                          setVariant('classic');
                          resetBoardForCurrentSetup();
                        }}
                      >
                        Klasik
                      </button>
                      <button
                        id="c4-variant-popout"
                        type="button"
                        className={`seg-btn ${variant === 'popout' ? 'active' : ''}`}
                        onClick={() => {
                          setVariant('popout');
                          resetBoardForCurrentSetup();
                        }}
                      >
                        PopOut
                      </button>
                    </div>
                  </div>

                  {mode === 'ai' && (
                    <div className="c4-setting-group">
                      <span className="setup-label">İlk Hamle</span>
                      <div className="segmented-row">
                        <button
                          type="button"
                          className={`seg-btn ${humanStarts ? 'active' : ''}`}
                          onClick={() => {
                            setHumanStarts(true);
                            resetBoardForCurrentSetup({ nextHumanStarts: true });
                          }}
                        >
                          Ben (4★ Avantaj)
                        </button>
                        <button
                          type="button"
                          className={`seg-btn ${!humanStarts ? 'active' : ''}`}
                          onClick={() => {
                            setHumanStarts(false);
                            resetBoardForCurrentSetup({ nextHumanStarts: false });
                          }}
                        >
                          YZ Başlasın
                        </button>
                      </div>
                    </div>
                  )}

                  <div className="c4-setting-group" style={{ marginBottom: 0 }}>
                    <span className="setup-label">Tahta Teması</span>
                    <div className="segmented-row">
                      {THEME_OPTIONS.map((opt) => (
                        <button
                          key={opt.id}
                          type="button"
                          className={`seg-btn ${stats.theme === opt.id ? 'active' : ''}`}
                          onClick={() => setStats((prev) => ({ ...prev, theme: opt.id }))}
                        >
                          {opt.label}
                        </button>
                      ))}
                    </div>
                  </div>
                </div>
              )}

              {/* Actions */}
              <div className="c4-actions-grid">
                <button
                  id="c4-undo-btn"
                  type="button"
                  className="btn btn-soft btn-sm"
                  disabled={history.length === 0 || mode === 'puzzle' || aiThinking}
                  onClick={handleUndo}
                >
                  <Undo2 size={15} />
                  Geri Al
                </button>
                <button
                  id="c4-hint-btn"
                  type="button"
                  className="btn btn-soft btn-sm"
                  disabled={gameEnded || aiThinking}
                  onClick={handleHint}
                >
                  <Lightbulb size={15} />
                  İpucu
                </button>
                <button
                  id="c4-restart-btn"
                  type="button"
                  className="btn btn-soft btn-sm"
                  onClick={() => setRestartOpen(true)}
                >
                  <RotateCcw size={15} />
                  Yeniden Başla
                </button>
                <button
                  type="button"
                  className="btn btn-soft btn-sm"
                  onClick={() => setExitOpen(true)}
                >
                  <LogOut size={15} />
                  Oyundan Çık
                </button>
              </div>

              <div className="sudoku-summary-footer">
                <span>Galibiyet: <strong>{stats.wins}</strong></span>
                <span>Beraberlik: <strong>{stats.draws}</strong></span>
                <span>En İyi Seri: <strong>{stats.bestStreak}</strong></span>
              </div>
            </aside>
          </div>
        </div>
      </div>

      {/* Interactive Tutorial */}
      <Connect4TutorialModal
        open={tutorialOpen}
        onClose={markTutorialSeen}
        onComplete={markTutorialSeen}
      />

      {/* History, Rules & Top 3 Apps Info Modal */}
      {infoOpen && (
        <div
          className="modal-backdrop"
          role="dialog"
          aria-modal="true"
          aria-labelledby="c4-info-title"
          onClick={() => setInfoOpen(false)}
        >
          <div className="modal-card sudoku-rules-card" onClick={(e) => e.stopPropagation()}>
            <div className="profile-modal-header">
              <div>
                <h2 id="c4-info-title" className="profile-modal-title">
                  4 Taş: Tarihçe, Kurallar &amp; Öne Çıkanlar
                </h2>
                <p className="profile-modal-subtitle">
                  Wikipedia, Puzzlebyrinth, Play4Row ve mağaza karşılaştırmalarıyla doğrulanmıştır.
                </p>
              </div>
              <button
                type="button"
                className="profile-modal-close"
                onClick={() => setInfoOpen(false)}
                aria-label="Kapat"
              >
                <X size={20} />
              </button>
            </div>

            <div className="sudoku-rules-list">
              <p>
                <strong>1974 — İcat &amp; İlk Yayın:</strong> Howard Wexler ve Ned Strongin
                tarafından tasarlandı; Milton Bradley (bugün Hasbro) tarafından Şubat 1974’te{' '}
                <em>Connect Four</em> adıyla satışa sunuldu (öncesinde <em>The Captain’s Mistress</em>{' '}
                benzeri versiyonlarla biliniyordu).
              </p>
              <p>
                <strong>1988 — Matematiksel Çözüm:</strong> James Dow Allen (1 Ekim) ve Victor Allis
                (16 Ekim) birbirinden bağımsız olarak oyunun çözülmüş olduğunu kanıtladı.{' '}
                <strong>7×6</strong> tahtada <strong>4.531.985.219.092</strong> yasal konum vardır;
                ilk oyuncu <strong>merkez sütunla (4★)</strong> başlayıp mükemmel oynarsa galibiyeti
                zorlar.
              </p>
              <p>
                <strong>1995–2025 — Yapay Zekâ &amp; Dijital Çağ:</strong> John Tromp’un 8-hamlelik
                veritabanı ve Negamax/Alpha-Beta motorlarının ardından 2025’te Markus Böck tam
                kazanma-beraberlik-kayıp tablosunu yayımladı.
              </p>
              <p>
                <strong>Kategorideki Top 3 Uygulamadan Alınan Özellikler:</strong> <em>Four In A Row</em>{' '}
                (OutOfTheBit), <em>Four In A Row Connect</em> (MobilityWare / California Games) ve{' '}
                <em>4 In A Row Board Game Connect / Play4Row</em> incelemelerinden; çok seviyeli YZ,
                aynı cihazda 2 oyunculu mod, taktik bulmacalar, PopOut varyantı, açıklayıcı ipucu,
                geri alma ve 3 farklı tahta teması birleştirildi.
              </p>
            </div>

            <button
              type="button"
              className="btn btn-primary"
              style={{ width: '100%' }}
              onClick={() => setInfoOpen(false)}
            >
              Oyuna Dön
            </button>
          </div>
        </div>
      )}

      {/* Restart Confirm Modal */}
      {restartOpen && (
        <div
          className="modal-backdrop"
          role="dialog"
          aria-modal="true"
          aria-labelledby="c4-restart-title"
          onClick={() => setRestartOpen(false)}
        >
          <div className="modal-card sudoku-modal-card" onClick={(e) => e.stopPropagation()}>
            <h2 id="c4-restart-title" style={{ fontSize: '1.28rem', marginBottom: 8 }}>
              Oyunu Yeniden Başlat?
            </h2>
            <p style={{ color: 'var(--ink-500)', marginBottom: 16, fontSize: '0.9rem' }}>
              Mevcut tahta temizlenecek ve yeni bir karşılaşma başlayacak.
            </p>
            <div style={{ display: 'flex', gap: 10 }}>
              <button
                type="button"
                className="btn btn-soft"
                style={{ flex: 1 }}
                onClick={() => setRestartOpen(false)}
              >
                Vazgeç
              </button>
              <button
                id="c4-confirm-restart-btn"
                type="button"
                className="btn btn-primary"
                style={{ flex: 1 }}
                onClick={() => resetBoardForCurrentSetup()}
              >
                Yeniden Başla
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Exit Game Confirm Modal */}
      {exitOpen && (
        <div
          className="modal-backdrop"
          role="dialog"
          aria-modal="true"
          aria-labelledby="c4-exit-title"
          onClick={() => setExitOpen(false)}
        >
          <div className="modal-card sudoku-modal-card" onClick={(e) => e.stopPropagation()}>
            <h2 id="c4-exit-title" style={{ fontSize: '1.28rem', marginBottom: 8 }}>
              4 Taş’tan Çıkmak İstiyor musun?
            </h2>
            <p style={{ color: 'var(--ink-500)', marginBottom: 16, fontSize: '0.9rem' }}>
              Galibiyet istatistiklerin, serilerin ve çözdüğün bulmacalar otomatik kaydedilir.
            </p>
            <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
              <button
                type="button"
                className="btn btn-primary"
                onClick={() => setExitOpen(false)}
              >
                Oyunda Kal
              </button>
              <button
                type="button"
                className="btn btn-soft"
                onClick={() => {
                  setExitOpen(false);
                  onExitToLibrary();
                }}
              >
                Kütüphaneye Dön
              </button>
              <button
                type="button"
                className="btn btn-soft"
                onClick={() => {
                  setExitOpen(false);
                  onExitToHome();
                }}
              >
                Ana Sayfaya Dön
              </button>
            </div>
          </div>
        </div>
      )}
    </main>
  );
}
