import {
  ArrowRight,
  ArrowUpDown,
  Bot,
  CheckCircle2,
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
import { chooseBestMove, getBestMoveHint } from '../../chess/ai';
import {
  applyMove,
  createInitialState,
  findKing,
  getCapturedAndMaterial,
  getGameStatus,
  getLegalMovesFrom,
  isGameOverStatus,
  isInCheck,
  isSquareAttacked,
  otherColor,
  parseFen,
  squareToAlgebraic,
} from '../../chess/engine';
import { CHESS_PUZZLES } from '../../chess/puzzles';
import { loadChessStats, saveChessStats } from '../../chess/storage';
import type {
  ChessDifficulty,
  ChessHint,
  ChessMode,
  ChessMove,
  ChessState,
  ChessStats,
  ChessThemeId,
  Color,
  PromotionPiece,
  Square,
} from '../../chess/types';
import { useAuth } from '../../lib/authContext';
import { ChessBoard } from './ChessBoard';
import { ChessPieceSvg, PIECE_NAMES_TR } from './ChessPieces';
import { ChessTutorialModal } from './ChessTutorialModal';

interface ChessPageProps {
  onExitToLibrary: () => void;
  onExitToHome: () => void;
}

const DIFFICULTY_OPTIONS: Array<{ id: ChessDifficulty; label: string }> = [
  { id: 'easy', label: 'Başlangıç' },
  { id: 'medium', label: 'Orta' },
  { id: 'hard', label: 'Zor' },
  { id: 'master', label: 'Usta' },
];

const THEME_OPTIONS: Array<{ id: ChessThemeId; label: string }> = [
  { id: 'classic', label: 'Klasik' },
  { id: 'pastel', label: 'Pastel' },
  { id: 'wood', label: 'Ahşap' },
];

export function ChessPage({ onExitToLibrary, onExitToHome }: ChessPageProps) {
  const { profile } = useAuth();
  const [stats, setStats] = useState<ChessStats>(() => loadChessStats());

  const [mode, setMode] = useState<ChessMode>('ai');
  const [difficulty, setDifficulty] = useState<ChessDifficulty>('medium');
  const [humanColor, setHumanColor] = useState<Color>('w');
  const [manualFlip, setManualFlip] = useState(false);
  const [autoFlipLocal, setAutoFlipLocal] = useState(false);
  const [puzzleIndex, setPuzzleIndex] = useState(0);

  const [gameState, setGameState] = useState<ChessState>(() => createInitialState());
  const [snapshots, setSnapshots] = useState<ChessState[]>([]);
  const [selectedSquare, setSelectedSquare] = useState<Square | null>(null);
  const [pendingPromotion, setPendingPromotion] = useState<{
    from: Square;
    to: Square;
    color: Color;
  } | null>(null);
  const [hint, setHint] = useState<ChessHint | null>(null);
  const [puzzleHintText, setPuzzleHintText] = useState<string | null>(null);
  const [puzzleFeedback, setPuzzleFeedback] = useState<{ ok: boolean; text: string } | null>(null);
  const [aiThinking, setAiThinking] = useState(false);

  const [tutorialOpen, setTutorialOpen] = useState(() => !loadChessStats().tutorialSeen);
  const [infoOpen, setInfoOpen] = useState(false);
  const [restartOpen, setRestartOpen] = useState(false);
  const [exitOpen, setExitOpen] = useState(false);

  const aiTimerRef = useRef<number | null>(null);
  const moveListEndRef = useRef<HTMLDivElement | null>(null);
  const recordedOutcomeRef = useRef<boolean>(false);

  const activePuzzle = CHESS_PUZZLES[puzzleIndex] ?? CHESS_PUZZLES[0];
  const aiColor: Color = otherColor(humanColor);
  const status = useMemo(() => getGameStatus(gameState), [gameState]);
  const gameOver = isGameOverStatus(status) || Boolean(puzzleFeedback?.ok);
  const anyModalOpen = tutorialOpen || infoOpen || restartOpen || exitOpen;

  const isBoardFlipped = useMemo(() => {
    if (mode === 'puzzle') return activePuzzle.fen.split(' ')[1] === 'b' ? !manualFlip : manualFlip;
    if (mode === 'ai') return humanColor === 'b' ? !manualFlip : manualFlip;
    if (autoFlipLocal) return gameState.turn === 'b' ? !manualFlip : manualFlip;
    return manualFlip;
  }, [mode, activePuzzle.fen, humanColor, autoFlipLocal, gameState.turn, manualFlip]);

  const legalTargets = useMemo(() => {
    if (!selectedSquare || gameOver) return [];
    return getLegalMovesFrom(gameState, selectedSquare.row, selectedSquare.col);
  }, [gameState, selectedSquare, gameOver]);

  const checkedKingSquare = useMemo(() => {
    if (status === 'check' || status === 'checkmate') {
      return findKing(gameState.board, gameState.turn);
    }
    return null;
  }, [gameState.board, gameState.turn, status]);

  const { capturedByWhite, capturedByBlack, whiteAdvantage } = useMemo(
    () => getCapturedAndMaterial(gameState),
    [gameState],
  );

  const movePairs = useMemo(() => {
    const pairs: Array<{ num: number; white?: string; black?: string }> = [];
    const hist = gameState.moveHistory;
    for (let i = 0; i < hist.length; i += 2) {
      pairs.push({
        num: Math.floor(i / 2) + 1,
        white: hist[i]?.san ?? `${squareToAlgebraic(hist[i].from)}-${squareToAlgebraic(hist[i].to)}`,
        black: hist[i + 1]
          ? hist[i + 1].san ??
            `${squareToAlgebraic(hist[i + 1].from)}-${squareToAlgebraic(hist[i + 1].to)}`
          : undefined,
      });
    }
    return pairs;
  }, [gameState.moveHistory]);

  const whiteName = useMemo(() => {
    if (mode === 'puzzle') return 'Sen (Beyaz)';
    if (mode === 'ai') {
      if (humanColor === 'w') return profile.configured && profile.displayName ? profile.displayName : 'Sen';
      return `YZ (${DIFFICULTY_OPTIONS.find((d) => d.id === difficulty)?.label ?? 'Orta'})`;
    }
    return profile.configured && profile.displayName ? `${profile.displayName} (Beyaz)` : 'Beyaz Oyuncu';
  }, [mode, humanColor, difficulty, profile.configured, profile.displayName]);

  const blackName = useMemo(() => {
    if (mode === 'puzzle') return 'Siyah';
    if (mode === 'ai') {
      if (humanColor === 'b') return profile.configured && profile.displayName ? profile.displayName : 'Sen';
      return `YZ (${DIFFICULTY_OPTIONS.find((d) => d.id === difficulty)?.label ?? 'Orta'})`;
    }
    return 'Siyah Oyuncu';
  }, [mode, humanColor, difficulty, profile.configured, profile.displayName]);

  useEffect(() => {
    saveChessStats(stats);
  }, [stats]);

  useEffect(() => {
    moveListEndRef.current?.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
  }, [movePairs.length]);

  const clearAiTimer = useCallback(() => {
    if (aiTimerRef.current !== null) {
      window.clearTimeout(aiTimerRef.current);
      aiTimerRef.current = null;
    }
  }, []);

  useEffect(() => clearAiTimer, [clearAiTimer]);

  const resetForMode = useCallback(
    (nextMode: ChessMode, nextPuzzleIndex = puzzleIndex) => {
      clearAiTimer();
      recordedOutcomeRef.current = false;
      setAiThinking(false);
      setSelectedSquare(null);
      setPendingPromotion(null);
      setHint(null);
      setPuzzleHintText(null);
      setPuzzleFeedback(null);
      setSnapshots([]);
      setManualFlip(false);

      if (nextMode === 'puzzle') {
        const puzzle = CHESS_PUZZLES[nextPuzzleIndex] ?? CHESS_PUZZLES[0];
        setGameState(parseFen(puzzle.fen));
      } else {
        setGameState(createInitialState());
      }
    },
    [clearAiTimer, puzzleIndex],
  );

  // Record AI match outcome once per game
  useEffect(() => {
    if (mode !== 'ai' || !isGameOverStatus(status) || recordedOutcomeRef.current) return;
    recordedOutcomeRef.current = true;

    setStats((prev) => {
      if (status === 'checkmate') {
        const winner = otherColor(gameState.turn);
        if (winner === humanColor) {
          const streak = prev.streak + 1;
          return {
            ...prev,
            wins: prev.wins + 1,
            streak,
            bestStreak: Math.max(prev.bestStreak, streak),
          };
        }
        return {
          ...prev,
          losses: prev.losses + 1,
          streak: 0,
        };
      }
      return {
        ...prev,
        draws: prev.draws + 1,
        streak: 0,
      };
    });
  }, [mode, status, gameState.turn, humanColor]);

  // AI move trigger
  useEffect(() => {
    if (mode !== 'ai' || anyModalOpen || isGameOverStatus(status)) return;
    if (gameState.turn !== aiColor) return;

    setAiThinking(true);
    clearAiTimer();
    aiTimerRef.current = window.setTimeout(() => {
      const best = chooseBestMove(gameState, difficulty);
      if (best) {
        setSnapshots((prev) => [...prev, gameState]);
        setGameState((curr) => applyMove(curr, best));
        setHint(null);
      }
      setAiThinking(false);
    }, 260);

    return clearAiTimer;
  }, [mode, gameState, aiColor, difficulty, status, anyModalOpen, clearAiTimer]);

  const executePlayerMove = useCallback(
    (move: ChessMove) => {
      setSelectedSquare(null);
      setPendingPromotion(null);
      setHint(null);

      if (mode === 'puzzle') {
        const next = applyMove(gameState, move);
        const nextStatus = getGameStatus(next);
        const fromAlg = squareToAlgebraic(move.from);
        const toAlg = squareToAlgebraic(move.to);

        const isExactSolution = activePuzzle.solution.some(
          (sol) =>
            sol.from === fromAlg &&
            sol.to === toAlg &&
            (!sol.promotion || sol.promotion === move.promotion),
        );
        const isMatePass = activePuzzle.goal === 'mate-in-1' && nextStatus === 'checkmate';

        if (isExactSolution || isMatePass) {
          setSnapshots((prev) => [...prev, gameState]);
          setGameState(next);
          setPuzzleFeedback({
            ok: true,
            text:
              nextStatus === 'checkmate'
                ? `Tebrikler! "${activePuzzle.title}" bulmacasını şah mat (${next.lastMove?.san ?? toAlg}) ile çözdün!`
                : `Harika hamle! "${activePuzzle.title}" taktiğini (${next.lastMove?.san ?? toAlg}) başarıyla buldun!`,
          });
          setStats((prev) =>
            prev.solvedPuzzleIds.includes(activePuzzle.id)
              ? prev
              : { ...prev, solvedPuzzleIds: [...prev.solvedPuzzleIds, activePuzzle.id] },
          );
        } else {
          const checkHint = isInCheck(next.board, next.turn)
            ? 'Şah çektin ama aranan mat/taktik hamlesi bu değil.'
            : 'Bu hamle bulmacanın hedefini sağlamıyor.';
          setPuzzleFeedback({
            ok: false,
            text: `${checkHint} Tekrar dene veya ipucu al.`,
          });
        }
        return;
      }

      setSnapshots((prev) => [...prev, gameState]);
      setGameState(applyMove(gameState, move));
    },
    [mode, gameState, activePuzzle],
  );

  const handleSquareClick = (row: number, col: number) => {
    if (gameOver || aiThinking || pendingPromotion) return;
    if (mode === 'ai' && gameState.turn !== humanColor) return;

    const matchingMoves = legalTargets.filter((m) => m.to.row === row && m.to.col === col);
    if (matchingMoves.length > 0 && selectedSquare) {
      const hasPromo = matchingMoves.some((m) => Boolean(m.promotion));
      if (hasPromo) {
        setPendingPromotion({
          from: selectedSquare,
          to: { row, col },
          color: gameState.turn,
        });
        return;
      }
      executePlayerMove(matchingMoves[0]);
      return;
    }

    const clickedPiece = gameState.board[row][col];
    if (clickedPiece && clickedPiece.color === gameState.turn) {
      if (selectedSquare?.row === row && selectedSquare?.col === col) {
        setSelectedSquare(null);
      } else {
        setSelectedSquare({ row, col });
        if (mode === 'puzzle' && !puzzleFeedback?.ok) {
          setPuzzleFeedback(null);
        }
      }
    } else {
      setSelectedSquare(null);
    }
  };

  const handleSelectPromotion = (promo: PromotionPiece) => {
    if (!pendingPromotion) return;
    const moves = getLegalMovesFrom(gameState, pendingPromotion.from.row, pendingPromotion.from.col);
    const chosen = moves.find(
      (m) =>
        m.to.row === pendingPromotion.to.row &&
        m.to.col === pendingPromotion.to.col &&
        m.promotion === promo,
    );
    if (chosen) {
      executePlayerMove(chosen);
    } else {
      setPendingPromotion(null);
    }
  };

  const handleUndo = () => {
    if (snapshots.length === 0 || aiThinking) return;
    clearAiTimer();
    setSelectedSquare(null);
    setPendingPromotion(null);
    setHint(null);
    setPuzzleFeedback(null);
    recordedOutcomeRef.current = false;

    if (mode === 'ai' && snapshots.length >= 2 && gameState.turn === humanColor) {
      const prev = snapshots[snapshots.length - 2];
      setSnapshots((s) => s.slice(0, -2));
      setGameState(prev);
      return;
    }

    const prev = snapshots[snapshots.length - 1];
    setSnapshots((s) => s.slice(0, -1));
    setGameState(prev);
  };

  const handleHint = () => {
    if (gameOver || aiThinking) return;
    if (mode === 'puzzle') {
      setPuzzleHintText(activePuzzle.hintText);
      const sol = activePuzzle.solution[0];
      if (sol) {
        const fromCol = 'abcdefgh'.indexOf(sol.from[0] ?? 'a');
        const fromRow = 8 - Number(sol.from[1] ?? 1);
        const toCol = 'abcdefgh'.indexOf(sol.to[0] ?? 'a');
        const toRow = 8 - Number(sol.to[1] ?? 1);
        setHint({
          move: {
            from: { row: fromRow, col: fromCol },
            to: { row: toRow, col: toCol },
            piece: { color: gameState.turn, type: 'p' },
          },
          reason: activePuzzle.hintText,
        });
      }
      return;
    }
    const result = getBestMoveHint(gameState);
    if (result) {
      setHint(result);
    }
  };

  const handleRequestRestart = () => {
    if (gameState.moveHistory.length === 0) {
      resetForMode(mode, puzzleIndex);
      return;
    }
    setRestartOpen(true);
  };

  const handleCloseTutorial = () => {
    setTutorialOpen(false);
    if (!stats.tutorialSeen) {
      setStats((prev) => ({ ...prev, tutorialSeen: true }));
    }
  };

  const handleNextPuzzle = () => {
    const nextIdx = (puzzleIndex + 1) % CHESS_PUZZLES.length;
    setPuzzleIndex(nextIdx);
    resetForMode('puzzle', nextIdx);
  };

  const statusText = useMemo(() => {
    if (mode === 'puzzle' && puzzleFeedback?.ok) {
      return 'Bulmaca Çözüldü!';
    }
    if (status === 'checkmate') {
      const winner = otherColor(gameState.turn) === 'w' ? 'Beyaz' : 'Siyah';
      return `Şah Mat! ${winner} kazandı.`;
    }
    if (status === 'stalemate') return 'Pat! Beraberlik (yasal hamle yok).';
    if (status === 'draw-50') return 'Beraberlik (50 hamle kuralı).';
    if (status === 'draw-repetition') return 'Beraberlik (3 kez konum tekrarı).';
    if (status === 'draw-insufficient') return 'Beraberlik (yetersiz materyal).';
    if (aiThinking) return 'Yapay zekâ hamlesini düşünüyor...';
    const turnLabel = gameState.turn === 'w' ? 'Beyazın sırası' : 'Siyahın sırası';
    if (status === 'check') return `Şah! ${turnLabel}`;
    return turnLabel;
  }, [mode, puzzleFeedback, status, gameState.turn, aiThinking]);

  const topPlayerIsBlack = !isBoardFlipped;
  const topPlayerInfo = topPlayerIsBlack
    ? {
        name: blackName,
        color: 'b' as Color,
        captured: capturedByBlack,
        adv: whiteAdvantage < 0 ? Math.abs(whiteAdvantage) : 0,
      }
    : {
        name: whiteName,
        color: 'w' as Color,
        captured: capturedByWhite,
        adv: whiteAdvantage > 0 ? whiteAdvantage : 0,
      };
  const bottomPlayerInfo = topPlayerIsBlack
    ? {
        name: whiteName,
        color: 'w' as Color,
        captured: capturedByWhite,
        adv: whiteAdvantage > 0 ? whiteAdvantage : 0,
      }
    : {
        name: blackName,
        color: 'b' as Color,
        captured: capturedByBlack,
        adv: whiteAdvantage < 0 ? Math.abs(whiteAdvantage) : 0,
      };

  // Extra quick visual sanity cue for puzzle 5 fork in subtitle
  const forkBonusActive = useMemo(() => {
    if (mode !== 'puzzle' || activePuzzle.id !== 'chess-p5' || !puzzleFeedback?.ok) return false;
    return isSquareAttacked(gameState.board, 0, 2, 'w');
  }, [mode, activePuzzle.id, puzzleFeedback?.ok, gameState.board]);

  return (
    <main className="main-content chess-page">
      <div className="container">
        <div className="chess-shell">
          {/* Header */}
          <header className="chess-header">
            <div className="chess-title-group">
              <div className="c4-title-wrap">
                <h1 className="c4-title">Satranç</h1>
                <span className="badge badge-live">FIDE</span>
              </div>
              <p className="chess-subtitle">
                {mode === 'ai' &&
                  `Yapay zekâya karşı (${DIFFICULTY_OPTIONS.find((d) => d.id === difficulty)?.label ?? 'Orta'})`}
                {mode === 'local' && 'Aynı cihazda 2 oyuncu'}
                {mode === 'puzzle' &&
                  `${activePuzzle.title} • ${activePuzzle.difficultyLabel} (${puzzleIndex + 1}/${CHESS_PUZZLES.length})`}
              </p>
            </div>

            <div className="chess-header-actions">
              <button
                id="chess-flip-btn"
                type="button"
                className="btn btn-soft btn-sm"
                onClick={() => setManualFlip((f) => !f)}
                aria-label="Tahtayı çevir"
              >
                <ArrowUpDown size={15} />
                <span>Çevir</span>
              </button>
              <button
                id="chess-tutorial-btn"
                type="button"
                className="btn btn-soft btn-sm"
                onClick={() => setTutorialOpen(true)}
              >
                <GraduationCap size={15} />
                <span>Öğretici</span>
              </button>
              <button
                id="chess-info-btn"
                type="button"
                className="btn btn-soft btn-sm"
                onClick={() => setInfoOpen(true)}
              >
                <Info size={15} />
                <span>Kurallar</span>
              </button>
              <button
                id="chess-exit-btn"
                type="button"
                className="btn btn-soft btn-sm"
                onClick={() => setExitOpen(true)}
              >
                <LogOut size={15} />
                <span>Çık</span>
              </button>
            </div>
          </header>

          {/* Mode Tabs */}
          <div className="c4-mode-tabs" role="tablist" aria-label="Satranç modları">
            <button
              id="chess-mode-ai"
              type="button"
              role="tab"
              aria-selected={mode === 'ai'}
              className={`c4-mode-tab ${mode === 'ai' ? 'active' : ''}`}
              onClick={() => {
                setMode('ai');
                resetForMode('ai');
              }}
            >
              <Bot size={16} />
              <span>Yapay Zekâ</span>
            </button>
            <button
              id="chess-mode-local"
              type="button"
              role="tab"
              aria-selected={mode === 'local'}
              className={`c4-mode-tab ${mode === 'local' ? 'active' : ''}`}
              onClick={() => {
                setMode('local');
                resetForMode('local');
              }}
            >
              <Users size={16} />
              <span>2 Oyuncu</span>
            </button>
            <button
              id="chess-mode-puzzle"
              type="button"
              role="tab"
              aria-selected={mode === 'puzzle'}
              className={`c4-mode-tab ${mode === 'puzzle' ? 'active' : ''}`}
              onClick={() => {
                setMode('puzzle');
                resetForMode('puzzle', puzzleIndex);
              }}
            >
              <Puzzle size={16} />
              <span>
                Bulmacalar ({stats.solvedPuzzleIds.length}/{CHESS_PUZZLES.length})
              </span>
            </button>
          </div>

          {/* Control Strip */}
          <section className="chess-controls" aria-label="Oyun ayarları">
            {mode === 'ai' && (
              <>
                <div className="chess-control-group">
                  <span className="chess-control-label">Zorluk:</span>
                  <div className="chess-pill-row">
                    {DIFFICULTY_OPTIONS.map((opt) => (
                      <button
                        key={opt.id}
                        type="button"
                        className={`chess-mini-pill ${difficulty === opt.id ? 'active' : ''}`}
                        onClick={() => {
                          setDifficulty(opt.id);
                          resetForMode('ai');
                        }}
                      >
                        {opt.label}
                      </button>
                    ))}
                  </div>
                </div>

                <div className="chess-control-group">
                  <span className="chess-control-label">Taraf:</span>
                  <div className="chess-pill-row">
                    <button
                      type="button"
                      className={`chess-mini-pill ${humanColor === 'w' ? 'active' : ''}`}
                      onClick={() => {
                        setHumanColor('w');
                        resetForMode('ai');
                      }}
                    >
                      Beyaz
                    </button>
                    <button
                      type="button"
                      className={`chess-mini-pill ${humanColor === 'b' ? 'active' : ''}`}
                      onClick={() => {
                        setHumanColor('b');
                        resetForMode('ai');
                      }}
                    >
                      Siyah
                    </button>
                  </div>
                </div>
              </>
            )}

            {mode === 'local' && (
              <div className="chess-control-group">
                <label className="chess-toggle-label">
                  <input
                    type="checkbox"
                    checked={autoFlipLocal}
                    onChange={(e) => setAutoFlipLocal(e.target.checked)}
                  />
                  <span>Sıra değiştikçe tahtayı çevir</span>
                </label>
              </div>
            )}

            {mode === 'puzzle' && (
              <div className="chess-puzzle-strip">
                <div className="chess-pill-row chess-puzzle-pills">
                  {CHESS_PUZZLES.map((p, idx) => {
                    const isSolved = stats.solvedPuzzleIds.includes(p.id);
                    return (
                      <button
                        key={p.id}
                        type="button"
                        className={`chess-mini-pill ${idx === puzzleIndex ? 'active' : ''} ${isSolved ? 'is-solved' : ''}`}
                        onClick={() => {
                          setPuzzleIndex(idx);
                          resetForMode('puzzle', idx);
                        }}
                      >
                        {isSolved && <CheckCircle2 size={13} />}
                        <span>{idx + 1}</span>
                      </button>
                    );
                  })}
                </div>
                <p className="chess-puzzle-desc">
                  <strong>{activePuzzle.title}</strong> ({activePuzzle.categoryLabel}):{' '}
                  {activePuzzle.description}
                </p>
              </div>
            )}

            <div className="chess-control-group">
              <span className="chess-control-label">Tema:</span>
              <div className="chess-pill-row">
                {THEME_OPTIONS.map((t) => (
                  <button
                    key={t.id}
                    type="button"
                    className={`chess-mini-pill ${stats.theme === t.id ? 'active' : ''}`}
                    onClick={() => setStats((prev) => ({ ...prev, theme: t.id }))}
                  >
                    {t.label}
                  </button>
                ))}
              </div>
            </div>
          </section>

          {/* Main 2-column layout */}
          <div className="chess-layout">
            {/* Board Column */}
            <div className="chess-board-col">
              {/* Top Player Bar */}
              <div
                className={`chess-player-bar ${gameState.turn === topPlayerInfo.color && !gameOver ? 'is-active' : ''}`}
              >
                <div className="chess-player-meta">
                  <span
                    className={`chess-color-dot ${topPlayerInfo.color === 'w' ? 'is-white' : 'is-black'}`}
                    aria-hidden="true"
                  />
                  <span className="chess-player-name">{topPlayerInfo.name}</span>
                  {topPlayerInfo.adv > 0 && (
                    <span className="chess-material-badge">+{topPlayerInfo.adv}</span>
                  )}
                </div>
                <div className="chess-captured-row" aria-label="Alınan taşlar">
                  {topPlayerInfo.captured.slice(0, 10).map((type, i) => (
                    <ChessPieceSvg
                      key={`${type}-${i}`}
                      piece={{ color: otherColor(topPlayerInfo.color), type }}
                      size={18}
                    />
                  ))}
                  {topPlayerInfo.captured.length > 10 && (
                    <span className="chess-cap-more">+{topPlayerInfo.captured.length - 10}</span>
                  )}
                </div>
              </div>

              {/* Board */}
              <ChessBoard
                board={gameState.board}
                flipped={isBoardFlipped}
                theme={stats.theme}
                selectedSquare={selectedSquare}
                legalTargets={legalTargets}
                lastMove={gameState.lastMove}
                checkedKingSquare={checkedKingSquare}
                hintSquares={hint ? { from: hint.move.from, to: hint.move.to } : null}
                pendingPromotion={pendingPromotion}
                disabled={gameOver || aiThinking}
                onSquareClick={handleSquareClick}
                onSelectPromotion={handleSelectPromotion}
                onCancelPromotion={() => setPendingPromotion(null)}
              />

              {/* Bottom Player Bar */}
              <div
                className={`chess-player-bar ${gameState.turn === bottomPlayerInfo.color && !gameOver ? 'is-active' : ''}`}
              >
                <div className="chess-player-meta">
                  <span
                    className={`chess-color-dot ${bottomPlayerInfo.color === 'w' ? 'is-white' : 'is-black'}`}
                    aria-hidden="true"
                  />
                  <span className="chess-player-name">{bottomPlayerInfo.name}</span>
                  {bottomPlayerInfo.adv > 0 && (
                    <span className="chess-material-badge">+{bottomPlayerInfo.adv}</span>
                  )}
                </div>
                <div className="chess-captured-row" aria-label="Alınan taşlar">
                  {bottomPlayerInfo.captured.slice(0, 10).map((type, i) => (
                    <ChessPieceSvg
                      key={`${type}-${i}`}
                      piece={{ color: otherColor(bottomPlayerInfo.color), type }}
                      size={18}
                    />
                  ))}
                  {bottomPlayerInfo.captured.length > 10 && (
                    <span className="chess-cap-more">+{bottomPlayerInfo.captured.length - 10}</span>
                  )}
                </div>
              </div>
            </div>

            {/* Side Panel */}
            <aside className="chess-side-col">
              {/* Status Card */}
              <div
                className={`chess-status-card ${
                  status === 'checkmate' || puzzleFeedback?.ok
                    ? 'is-win'
                    : status === 'check'
                      ? 'is-check'
                      : isGameOverStatus(status)
                        ? 'is-draw'
                        : ''
                }`}
                role="status"
                aria-live="polite"
              >
                <div className="chess-status-top">
                  <strong>{statusText}</strong>
                  <span className="chess-move-count">
                    Hamle {gameState.fullmoveNumber}
                  </span>
                </div>

                {puzzleFeedback && (
                  <p className="chess-feedback-text">
                    {puzzleFeedback.text}
                    {forkBonusActive ? ' Şah ve vezir aynı anda tehdit altında!' : ''}
                  </p>
                )}

                {hint && !puzzleFeedback?.ok && (
                  <div className="chess-hint-box">
                    <Lightbulb size={16} />
                    <span>{puzzleHintText ?? hint.reason}</span>
                  </div>
                )}

                {gameOver && (
                  <div className="chess-end-actions">
                    {mode === 'puzzle' ? (
                      <button
                        type="button"
                        className="btn btn-primary btn-sm"
                        onClick={handleNextPuzzle}
                      >
                        Sonraki Bulmaca
                        <ArrowRight size={15} />
                      </button>
                    ) : (
                      <button
                        type="button"
                        className="btn btn-primary btn-sm"
                        onClick={() => resetForMode(mode)}
                      >
                        <RotateCcw size={15} />
                        Yeni Oyun
                      </button>
                    )}
                  </div>
                )}
              </div>

              {/* Action Buttons */}
              <div className="chess-action-row">
                <button
                  id="chess-undo-btn"
                  type="button"
                  className="btn btn-soft btn-sm"
                  disabled={snapshots.length === 0 || aiThinking}
                  onClick={handleUndo}
                >
                  <Undo2 size={15} />
                  <span>Geri Al</span>
                </button>
                <button
                  id="chess-hint-btn"
                  type="button"
                  className="btn btn-soft btn-sm"
                  disabled={gameOver || aiThinking}
                  onClick={handleHint}
                >
                  <Lightbulb size={15} />
                  <span>İpucu</span>
                </button>
                <button
                  id="chess-restart-btn"
                  type="button"
                  className="btn btn-soft btn-sm"
                  onClick={handleRequestRestart}
                >
                  <RotateCcw size={15} />
                  <span>Yeniden</span>
                </button>
              </div>

              {/* Move History */}
              <section className="chess-panel-card" aria-label="Hamle geçmişi">
                <h2 className="chess-panel-title">Hamle Geçmişi</h2>
                {movePairs.length === 0 ? (
                  <p className="chess-empty-history">
                    Tahta üzerinde bir taş seçerek ilk hamleni yap.
                  </p>
                ) : (
                  <div className="chess-history-scroll">
                    <table className="chess-history-table">
                      <tbody>
                        {movePairs.map((pair) => (
                          <tr key={pair.num}>
                            <td className="chess-history-num">{pair.num}.</td>
                            <td className="chess-history-san">{pair.white}</td>
                            <td className="chess-history-san">{pair.black ?? ''}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                    <div ref={moveListEndRef} />
                  </div>
                )}
              </section>

              {/* Stats Card */}
              <section className="chess-panel-card" aria-label="Satranç istatistikleri">
                <div className="chess-stats-header">
                  <Trophy size={16} color="#C4842C" />
                  <h2 className="chess-panel-title" style={{ margin: 0 }}>
                    İstatistikler
                  </h2>
                </div>
                <div className="chess-stats-grid">
                  <div className="chess-stat-box">
                    <strong>{stats.wins}</strong>
                    <span>Galibiyet</span>
                  </div>
                  <div className="chess-stat-box">
                    <strong>{stats.draws}</strong>
                    <span>Beraberlik</span>
                  </div>
                  <div className="chess-stat-box">
                    <strong>{stats.losses}</strong>
                    <span>Mağlubiyet</span>
                  </div>
                  <div className="chess-stat-box">
                    <strong>{stats.bestStreak}</strong>
                    <span>En İyi Seri</span>
                  </div>
                </div>
              </section>
            </aside>
          </div>
        </div>
      </div>

      {/* Tutorial Modal */}
      <ChessTutorialModal open={tutorialOpen} theme={stats.theme} onClose={handleCloseTutorial} />

      {/* Rules Modal */}
      {infoOpen && (
        <div className="modal-backdrop" role="dialog" aria-modal="true" aria-label="Satranç Kuralları">
          <div className="modal-card chess-info-modal">
            <div className="modal-header">
              <h2 className="modal-title">Satranç Kuralları &amp; Taş Değerleri</h2>
              <button
                type="button"
                className="modal-close-btn"
                onClick={() => setInfoOpen(false)}
                aria-label="Kapat"
              >
                <X size={18} />
              </button>
            </div>
            <div className="chess-rule-list">
              <div className="chess-rule-item">
                <strong>Taş Değerleri</strong>
                <div className="chess-info-values">
                  {(['p', 'n', 'b', 'r', 'q'] as const).map((t) => (
                    <span key={t} className="chess-info-chip">
                      <ChessPieceSvg piece={{ color: 'w', type: t }} size={22} />
                      {PIECE_NAMES_TR[t]}: {t === 'p' ? 1 : t === 'n' || t === 'b' ? 3 : t === 'r' ? 5 : 9}
                    </span>
                  ))}
                </div>
              </div>
              <div className="chess-rule-item">
                <strong>Rok (Kısa / Uzun)</strong>
                <p>Şah ve ilgili kale henüz oynamadıysa, arada taş yoksa ve şah tehdit altından geçmiyorsa yapılabilir.</p>
              </div>
              <div className="chess-rule-item">
                <strong>Geçerken Alma (En Passant)</strong>
                <p>İki kare ilerleyip piyonunun yanına gelen rakip piyonu yalnızca bir sonraki hamlede çaprazdan alabilirsin.</p>
              </div>
              <div className="chess-rule-item">
                <strong>Terfi</strong>
                <p>Son yataya ulaşan piyon Vezir, Kale, Fil veya At olarak terfi eder.</p>
              </div>
              <div className="chess-rule-item">
                <strong>Beraberlik Kuralları</strong>
                <p>Pat, yetersiz materyal (Şah-Şah, Şah+Fil-Şah vb.), 50 hamle kuralı ve 3 kez aynı konumun tekrarı beraberlikle sonuçlanır.</p>
              </div>
            </div>
            <div className="modal-actions">
              <button type="button" className="btn btn-primary btn-sm" onClick={() => setInfoOpen(false)}>
                Tamam
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Restart Confirmation Modal */}
      {restartOpen && (
        <div className="modal-backdrop" role="dialog" aria-modal="true" aria-label="Oyunu yeniden başlat">
          <div className="modal-card">
            <h2 className="modal-title">Yeniden Başlat</h2>
            <p style={{ color: 'var(--ink-500)', margin: '8px 0 18px' }}>
              Mevcut satranç tahtası sıfırlanacak ve yeni bir oyun başlatılacak. Emin misin?
            </p>
            <div className="modal-actions">
              <button type="button" className="btn btn-soft btn-sm" onClick={() => setRestartOpen(false)}>
                Vazgeç
              </button>
              <button
                id="chess-confirm-restart-btn"
                type="button"
                className="btn btn-primary btn-sm"
                onClick={() => {
                  setRestartOpen(false);
                  resetForMode(mode, puzzleIndex);
                }}
              >
                Yeniden Başlat
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Exit Confirmation Modal */}
      {exitOpen && (
        <div className="modal-backdrop" role="dialog" aria-modal="true" aria-label="Oyundan çık">
          <div className="modal-card">
            <h2 className="modal-title">Oyundan Çık</h2>
            <p style={{ color: 'var(--ink-500)', margin: '8px 0 18px' }}>
              Satrançtan ayrılmak istiyor musun? İstatistiklerin ve çözdüğün bulmacalar kaydedildi.
            </p>
            <div className="modal-actions">
              <button type="button" className="btn btn-soft btn-sm" onClick={() => setExitOpen(false)}>
                Devam Et
              </button>
              <button type="button" className="btn btn-soft btn-sm" onClick={onExitToHome}>
                Ana Sayfaya Dön
              </button>
              <button
                id="chess-confirm-exit-btn"
                type="button"
                className="btn btn-primary btn-sm"
                onClick={onExitToLibrary}
              >
                Kütüphaneye Dön
              </button>
            </div>
          </div>
        </div>
      )}
    </main>
  );
}
