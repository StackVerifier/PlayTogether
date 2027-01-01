import {
  ArrowRight,
  ChevronLeft,
  Clock,
  Eraser,
  GraduationCap,
  Info,
  Lightbulb,
  LogOut,
  Pause,
  PencilLine,
  Play,
  RotateCcw,
  Star,
  Trophy,
  Undo2,
  X,
} from 'lucide-react';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { generateSudokuForLevel } from '../../sudoku/generator';
import { getLevelConfig, SUDOKU_TIER_GUIDE, TECHNIQUE_LABELS } from '../../sudoku/levels';
import {
  cleanNotesAroundPlacement,
  cloneGrid,
  cloneNotes,
  createEmptyNotes,
  findConflicts,
  getLogicalHint,
  isBoardSolved,
} from '../../sudoku/solver';
import { loadSudokuProgress, saveSudokuProgress } from '../../sudoku/storage';
import type {
  NotesGrid,
  SudokuActiveSession,
  SudokuGrid,
  SudokuHint,
  SudokuProgress,
} from '../../sudoku/types';
import { SudokuBoard } from './SudokuBoard';
import { SudokuTutorialModal } from './SudokuTutorialModal';

interface SudokuPageProps {
  onExitToLibrary: () => void;
  onExitToHome: () => void;
}

interface HistorySnapshot {
  board: SudokuGrid;
  notes: NotesGrid;
}

function formatTime(seconds: number): string {
  const safe = Math.max(0, Math.floor(seconds));
  const mins = Math.floor(safe / 60);
  const secs = safe % 60;
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}

function computeStars(mistakes: number, hintsUsed: number, maxMistakes: number): number {
  if (mistakes === 0 && hintsUsed === 0) return 3;
  if (mistakes <= Math.max(1, Math.floor(maxMistakes / 2)) && hintsUsed <= 1) return 2;
  return 1;
}

function createSessionForLevel(level: number): SudokuActiveSession {
  const generated = generateSudokuForLevel(level);
  return {
    level: generated.level,
    puzzle: generated.puzzle,
    solution: generated.solution,
    board: cloneGrid(generated.puzzle),
    notes: createEmptyNotes(),
    mistakes: 0,
    hintsUsed: 0,
    elapsedSec: 0,
    grade: generated.grade,
    clueCount: generated.clueCount,
  };
}

export function SudokuPage({ onExitToLibrary, onExitToHome }: SudokuPageProps) {
  const [progress, setProgress] = useState<SudokuProgress>(() => loadSudokuProgress());
  const [session, setSession] = useState<SudokuActiveSession>(() => {
    const initial = loadSudokuProgress();
    if (initial.activeSession) return initial.activeSession;
    return createSessionForLevel(initial.currentLevel);
  });

  const [selected, setSelected] = useState<{ row: number; col: number } | null>(null);
  const [notesMode, setNotesMode] = useState(false);
  const [history, setHistory] = useState<HistorySnapshot[]>([]);
  const [paused, setPaused] = useState(false);
  const [hint, setHint] = useState<SudokuHint | null>(null);
  const [rulesOpen, setRulesOpen] = useState(false);
  const [levelPickerOpen, setLevelPickerOpen] = useState(false);
  const [tutorialOpen, setTutorialOpen] = useState(() => {
    const initial = loadSudokuProgress();
    return !initial.tutorialSeen && initial.totalSolved === 0;
  });
  const [restartModalOpen, setRestartModalOpen] = useState(false);
  const [exitModalOpen, setExitModalOpen] = useState(false);
  const [victoryInfo, setVictoryInfo] = useState<{
    level: number;
    stars: number;
    timeSec: number;
    mistakes: number;
    hintsUsed: number;
    score: number;
  } | null>(null);

  const config = useMemo(() => getLevelConfig(session.level), [session.level]);
  const nextConfig = useMemo(() => getLevelConfig(session.level + 1), [session.level]);
  const conflicts = useMemo(() => findConflicts(session.board), [session.board]);
  const gameOver = session.mistakes >= config.maxMistakes && !victoryInfo;
  const remainingHints = Math.max(0, config.maxHints - session.hintsUsed);
  const anyModalOpen =
    rulesOpen || levelPickerOpen || tutorialOpen || restartModalOpen || exitModalOpen;

  const markTutorialSeen = useCallback(() => {
    setTutorialOpen(false);
    setProgress((prev) => (prev.tutorialSeen ? prev : { ...prev, tutorialSeen: true }));
  }, []);

  const digitCounts = useMemo(() => {
    const counts = Array<number>(10).fill(0);
    for (let r = 0; r < 9; r += 1) {
      for (let c = 0; c < 9; c += 1) {
        const val = session.board[r][c];
        if (val >= 1 && val <= 9 && val === session.solution[r][c]) {
          counts[val] += 1;
        }
      }
    }
    return counts;
  }, [session.board, session.solution]);

  const progressStats = useMemo(() => {
    let emptyTotal = 0;
    let filledCorrect = 0;
    for (let r = 0; r < 9; r += 1) {
      for (let c = 0; c < 9; c += 1) {
        if (session.puzzle[r][c] === 0) {
          emptyTotal += 1;
          if (session.board[r][c] === session.solution[r][c]) filledCorrect += 1;
        }
      }
    }
    return { emptyTotal, filledCorrect };
  }, [session.puzzle, session.board, session.solution]);

  // Persist active session and progress automatically
  useEffect(() => {
    const updated: SudokuProgress = {
      ...progress,
      currentLevel: session.level,
      activeSession: victoryInfo ? null : session,
    };
    saveSudokuProgress(updated);
  }, [progress, session, victoryInfo]);

  // Timer tick when actively playing
  useEffect(() => {
    if (paused || anyModalOpen || Boolean(victoryInfo) || gameOver) return;
    const id = window.setInterval(() => {
      setSession((prev) => ({ ...prev, elapsedSec: prev.elapsedSec + 1 }));
    }, 1000);
    return () => window.clearInterval(id);
  }, [paused, anyModalOpen, victoryInfo, gameOver]);

  const startLevel = useCallback((level: number, regenerate = true) => {
    setPaused(false);
    setHint(null);
    setSelected(null);
    setHistory([]);
    setVictoryInfo(null);
    setLevelPickerOpen(false);
    setRestartModalOpen(false);
    setSession((prev) => {
      if (!regenerate && prev.level === level) {
        return {
          ...prev,
          board: cloneGrid(prev.puzzle),
          notes: createEmptyNotes(),
          mistakes: 0,
          hintsUsed: 0,
          elapsedSec: 0,
        };
      }
      return createSessionForLevel(level);
    });
    setProgress((prev) => ({
      ...prev,
      currentLevel: level,
    }));
  }, []);

  const handleVictory = useCallback(
    (finalSession: SudokuActiveSession) => {
      const cfg = getLevelConfig(finalSession.level);
      const stars = computeStars(finalSession.mistakes, finalSession.hintsUsed, cfg.maxMistakes);
      setVictoryInfo({
        level: finalSession.level,
        stars,
        timeSec: finalSession.elapsedSec,
        mistakes: finalSession.mistakes,
        hintsUsed: finalSession.hintsUsed,
        score: finalSession.grade.difficultyScore,
      });
      setProgress((prev) => {
        const existing = prev.records[finalSession.level];
        const nextRecord = {
          bestTimeSec: existing
            ? Math.min(existing.bestTimeSec, finalSession.elapsedSec)
            : finalSession.elapsedSec,
          stars: existing ? Math.max(existing.stars, stars) : stars,
          bestMistakes: existing
            ? Math.min(existing.bestMistakes, finalSession.mistakes)
            : finalSession.mistakes,
        };
        const updated: SudokuProgress = {
          ...prev,
          highestUnlockedLevel: Math.max(prev.highestUnlockedLevel, finalSession.level + 1),
          currentLevel: finalSession.level + 1,
          totalSolved: prev.totalSolved + 1,
          streak: prev.streak + 1,
          records: {
            ...prev.records,
            [finalSession.level]: nextRecord,
          },
          activeSession: null,
        };
        saveSudokuProgress(updated);
        return updated;
      });
    },
    [],
  );

  const pushHistory = useCallback((curr: SudokuActiveSession) => {
    setHistory((prev) => [
      ...prev.slice(-49),
      { board: cloneGrid(curr.board), notes: cloneNotes(curr.notes) },
    ]);
  }, []);

  const handleInputDigit = useCallback(
    (digit: number) => {
      if (!selected || paused || gameOver || victoryInfo) return;
      const { row, col } = selected;
      if (session.puzzle[row][col] !== 0) return;

      if (notesMode) {
        if (session.board[row][col] !== 0) return;
        pushHistory(session);
        setSession((prev) => {
          const nextNotes = cloneNotes(prev.notes);
          const list = nextNotes[row][col];
          nextNotes[row][col] = list.includes(digit)
            ? list.filter((n) => n !== digit)
            : [...list, digit].sort((a, b) => a - b);
          return { ...prev, notes: nextNotes };
        });
        return;
      }

      if (session.board[row][col] === digit) return;
      pushHistory(session);
      setHint(null);

      const isCorrect = session.solution[row][col] === digit;
      const nextBoard = cloneGrid(session.board);
      nextBoard[row][col] = digit;
      const nextNotes = isCorrect
        ? cleanNotesAroundPlacement(session.notes, row, col, digit)
        : cloneNotes(session.notes);
      const nextMistakes = isCorrect ? session.mistakes : session.mistakes + 1;

      const nextSession: SudokuActiveSession = {
        ...session,
        board: nextBoard,
        notes: nextNotes,
        mistakes: nextMistakes,
      };
      setSession(nextSession);

      if (isCorrect && isBoardSolved(nextBoard, session.solution)) {
        handleVictory(nextSession);
      } else if (nextMistakes >= config.maxMistakes) {
        setProgress((prev) => ({ ...prev, streak: 0 }));
      }
    },
    [selected, paused, gameOver, victoryInfo, session, notesMode, pushHistory, handleVictory, config.maxMistakes],
  );

  const handleErase = useCallback(() => {
    if (!selected || paused || gameOver || victoryInfo) return;
    const { row, col } = selected;
    if (session.puzzle[row][col] !== 0) return;
    if (session.board[row][col] === 0 && session.notes[row][col].length === 0) return;

    pushHistory(session);
    setSession((prev) => {
      const nextBoard = cloneGrid(prev.board);
      const nextNotes = cloneNotes(prev.notes);
      nextBoard[row][col] = 0;
      nextNotes[row][col] = [];
      return { ...prev, board: nextBoard, notes: nextNotes };
    });
  }, [selected, paused, gameOver, victoryInfo, session, pushHistory]);

  const handleUndo = useCallback(() => {
    if (history.length === 0 || paused || gameOver || victoryInfo) return;
    const last = history[history.length - 1];
    setHistory((prev) => prev.slice(0, -1));
    setHint(null);
    setSession((prev) => ({
      ...prev,
      board: last.board,
      notes: last.notes,
    }));
  }, [history, paused, gameOver, victoryInfo]);

  const handleHint = useCallback(() => {
    if (remainingHints <= 0 || paused || gameOver || victoryInfo) return;
    const nextHint = getLogicalHint(session.board, session.solution);
    if (!nextHint) return;

    pushHistory(session);
    const nextBoard = cloneGrid(session.board);
    nextBoard[nextHint.row][nextHint.col] = nextHint.digit;
    const nextNotes = cleanNotesAroundPlacement(
      session.notes,
      nextHint.row,
      nextHint.col,
      nextHint.digit,
    );
    const nextSession: SudokuActiveSession = {
      ...session,
      board: nextBoard,
      notes: nextNotes,
      hintsUsed: session.hintsUsed + 1,
    };

    setSelected({ row: nextHint.row, col: nextHint.col });
    setHint(nextHint);
    setSession(nextSession);

    if (isBoardSolved(nextBoard, session.solution)) {
      handleVictory(nextSession);
    }
  }, [remainingHints, paused, gameOver, victoryInfo, session, pushHistory, handleVictory]);

  // Keyboard shortcuts
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (anyModalOpen || Boolean(victoryInfo)) return;
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'z') {
        e.preventDefault();
        handleUndo();
        return;
      }
      if (e.key.toLowerCase() === 'n') {
        setNotesMode((prev) => !prev);
        return;
      }
      if (e.key.toLowerCase() === 'h') {
        handleHint();
        return;
      }
      if (e.key >= '1' && e.key <= '9') {
        e.preventDefault();
        handleInputDigit(Number(e.key));
        return;
      }
      if (e.key === 'Backspace' || e.key === 'Delete' || e.key === '0') {
        e.preventDefault();
        handleErase();
        return;
      }
      if (
        selected &&
        (e.key === 'ArrowUp' || e.key === 'ArrowDown' || e.key === 'ArrowLeft' || e.key === 'ArrowRight')
      ) {
        e.preventDefault();
        const dr = e.key === 'ArrowUp' ? -1 : e.key === 'ArrowDown' ? 1 : 0;
        const dc = e.key === 'ArrowLeft' ? -1 : e.key === 'ArrowRight' ? 1 : 0;
        setSelected({
          row: (selected.row + dr + 9) % 9,
          col: (selected.col + dc + 9) % 9,
        });
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [
    anyModalOpen,
    victoryInfo,
    selected,
    handleUndo,
    handleHint,
    handleInputDigit,
    handleErase,
  ]);

  const unlockedLevels = useMemo(() => {
    const max = Math.max(progress.highestUnlockedLevel, session.level);
    return Array.from({ length: max }, (_, idx) => idx + 1);
  }, [progress.highestUnlockedLevel, session.level]);

  return (
    <main className="main-content sudoku-page">
      <div className="container">
        <div className="sudoku-shell">
          {/* Header Bar */}
          <header className="sudoku-topbar">
            <div className="sudoku-topbar-left">
              <button
                id="sudoku-back-btn"
                type="button"
                className="topbar-icon-btn"
                onClick={() => setExitModalOpen(true)}
                aria-label="Oyundan çık"
              >
                <ChevronLeft size={21} />
              </button>

              <div className="sudoku-level-head">
                <button
                  id="sudoku-level-picker-btn"
                  type="button"
                  className="sudoku-level-trigger"
                  onClick={() => setLevelPickerOpen(true)}
                  aria-label="Bölüm seç"
                >
                  <span>Bölüm {session.level}</span>
                  <span
                    className="sudoku-tier-pill"
                    style={{ background: config.tierBg, color: config.tierColor }}
                  >
                    {config.tierLabel}
                  </span>
                </button>
              </div>
            </div>

            <div className="sudoku-topbar-right">
              <span
                className={`sudoku-stat-pill ${session.mistakes > 0 ? 'has-mistake' : ''}`}
                aria-label={`Hata ${session.mistakes} bölü ${config.maxMistakes}`}
              >
                Hata: {session.mistakes}/{config.maxMistakes}
              </span>

              <span className="sudoku-stat-pill sudoku-timer-pill" aria-label="Geçen süre">
                <Clock size={14} />
                {formatTime(session.elapsedSec)}
              </span>

              <button
                type="button"
                className="topbar-icon-btn"
                onClick={() => setPaused((p) => !p)}
                aria-label={paused ? 'Oyunu sürdür' : 'Duraklat'}
              >
                {paused ? <Play size={18} /> : <Pause size={18} />}
              </button>

              <button
                id="sudoku-tutorial-btn"
                type="button"
                className="sudoku-topbar-text-btn"
                onClick={() => setTutorialOpen(true)}
                aria-label="Oynanış öğreticisi"
              >
                <GraduationCap size={16} />
                <span>Öğretici</span>
              </button>

              <button
                id="sudoku-rules-btn"
                type="button"
                className="topbar-icon-btn"
                onClick={() => setRulesOpen(true)}
                aria-label="Kurallar ve zorluk seviyeleri"
              >
                <Info size={18} />
              </button>

              <button
                id="sudoku-exit-btn"
                type="button"
                className="sudoku-topbar-text-btn is-exit"
                onClick={() => setExitModalOpen(true)}
                aria-label="Oyundan çık"
              >
                <LogOut size={15} />
                <span>Oyundan Çık</span>
              </button>
            </div>
          </header>

          {/* Compact Progress Strip */}
          <div className="sudoku-meta-strip">
            <span className="sudoku-meta-item">
              İlerleme: <strong>{progressStats.filledCorrect}/{progressStats.emptyTotal}</strong>
            </span>
            <span className="sudoku-meta-item">
              İpucu Karesi: <strong>{session.clueCount}</strong>
            </span>
            <span className="sudoku-meta-item">
              Mantık Puanı: <strong>{session.grade.difficultyScore}</strong>
            </span>
            <span className="sudoku-meta-item sudoku-meta-tech">
              Teknik: <strong>{TECHNIQUE_LABELS[session.grade.maxTechnique]}</strong>
            </span>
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
                aria-label="İpucu açıklamasını kapat"
                onClick={() => setHint(null)}
              >
                <X size={16} />
              </button>
            </div>
          )}

          {/* Main Game Area */}
          <div className="sudoku-layout">
            <SudokuBoard
              puzzle={session.puzzle}
              board={session.board}
              solution={session.solution}
              notes={session.notes}
              conflicts={conflicts}
              selected={selected}
              hintCell={hint ? { row: hint.row, col: hint.col } : null}
              paused={paused}
              onSelect={(r, c) => setSelected({ row: r, col: c })}
            />

            <div className="sudoku-controls-col">
              <div className="sudoku-level-brief">
                <strong>{config.requiredTechniqueLabel}</strong>
                <p>{config.description}</p>
              </div>

              {/* Action Buttons */}
              <div className="sudoku-actions-row">
                <button
                  type="button"
                  className="sudoku-action-btn"
                  disabled={history.length === 0 || paused || gameOver}
                  onClick={handleUndo}
                >
                  <Undo2 size={18} />
                  <span>Geri Al</span>
                </button>
                <button
                  type="button"
                  className="sudoku-action-btn"
                  disabled={!selected || paused || gameOver}
                  onClick={handleErase}
                >
                  <Eraser size={18} />
                  <span>Sil</span>
                </button>
                <button
                  id="sudoku-notes-toggle"
                  type="button"
                  className={`sudoku-action-btn ${notesMode ? 'active' : ''}`}
                  aria-pressed={notesMode}
                  disabled={paused || gameOver}
                  onClick={() => setNotesMode((p) => !p)}
                >
                  <PencilLine size={18} />
                  <span>{notesMode ? 'Not: Açık' : 'Notlar'}</span>
                </button>
                <button
                  id="sudoku-hint-btn"
                  type="button"
                  className="sudoku-action-btn"
                  disabled={remainingHints <= 0 || paused || gameOver}
                  onClick={handleHint}
                >
                  <Lightbulb size={18} />
                  <span>İpucu ({remainingHints})</span>
                </button>
                <button
                  id="sudoku-restart-btn"
                  type="button"
                  className="sudoku-action-btn"
                  onClick={() => setRestartModalOpen(true)}
                >
                  <RotateCcw size={18} />
                  <span>Yeniden Başla</span>
                </button>
              </div>

              {/* Number Pad 1-9 */}
              <div className="sudoku-numpad" aria-label="Rakam tuş takımı">
                {[1, 2, 3, 4, 5, 6, 7, 8, 9].map((num) => {
                  const left = Math.max(0, 9 - digitCounts[num]);
                  const done = left === 0;
                  return (
                    <button
                      key={num}
                      id={`sudoku-num-${num}`}
                      type="button"
                      className={`sudoku-num-btn ${done ? 'is-complete' : ''}`}
                      disabled={paused || gameOver || (done && !notesMode)}
                      aria-label={`${num} rakamı (${left} kaldı)`}
                      onClick={() => handleInputDigit(num)}
                    >
                      <span className="sudoku-num-digit">{num}</span>
                      <span className="sudoku-num-left">{done ? '✓' : left}</span>
                    </button>
                  );
                })}
              </div>

              <div className="sudoku-summary-footer">
                <span>Çözülen: <strong>{progress.totalSolved}</strong></span>
                <span>Seri: <strong>{progress.streak}</strong></span>
                <span>En Yüksek: <strong>Bölüm {progress.highestUnlockedLevel}</strong></span>
              </div>

              <div className="sudoku-footer-actions">
                <button
                  type="button"
                  className="btn btn-soft btn-sm"
                  onClick={() => setRestartModalOpen(true)}
                >
                  <RotateCcw size={15} />
                  Yeniden Başla
                </button>
                <button
                  type="button"
                  className="btn btn-soft btn-sm"
                  onClick={() => setExitModalOpen(true)}
                >
                  <LogOut size={15} />
                  Oyundan Çık
                </button>
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* Victory Modal */}
      {victoryInfo && (
        <div className="modal-backdrop" role="dialog" aria-modal="true" aria-labelledby="sudoku-win-title">
          <div className="modal-card sudoku-modal-card" style={{ textAlign: 'center' }}>
            <div className="sudoku-win-badge">
              <Trophy size={28} color="#8A5A12" />
            </div>
            <h2 id="sudoku-win-title" style={{ fontSize: '1.45rem', marginBottom: 6 }}>
              Bölüm {victoryInfo.level} Tamamlandı!
            </h2>
            <div className="sudoku-stars-row" aria-label={`${victoryInfo.stars} yıldız`}>
              {[1, 2, 3].map((s) => (
                <Star
                  key={s}
                  size={28}
                  fill={s <= victoryInfo.stars ? '#E3A42B' : 'none'}
                  color={s <= victoryInfo.stars ? '#B37B18' : '#C5CCD6'}
                />
              ))}
            </div>
            <div className="sudoku-win-stats">
              <div>
                <small>Süre</small>
                <strong>{formatTime(victoryInfo.timeSec)}</strong>
              </div>
              <div>
                <small>Hata</small>
                <strong>{victoryInfo.mistakes}</strong>
              </div>
              <div>
                <small>Mantık Puanı</small>
                <strong>{victoryInfo.score}</strong>
              </div>
            </div>
            <div className="sudoku-next-preview">
              <span>Sıradaki: <strong>Bölüm {nextConfig.level} — {nextConfig.tierLabel}</strong></span>
              <small>
                ≈ {nextConfig.targetClues} ipucu • En fazla {nextConfig.maxMistakes} hata •{' '}
                {nextConfig.requiredTechniqueLabel}
              </small>
            </div>
            <div style={{ display: 'flex', gap: 10, marginTop: 16 }}>
              <button
                type="button"
                className="btn btn-soft"
                style={{ flex: 1 }}
                onClick={() => startLevel(victoryInfo.level, true)}
              >
                Yeni Tahta
              </button>
              <button
                id="sudoku-next-level-btn"
                type="button"
                className="btn btn-primary"
                style={{ flex: 1.4 }}
                onClick={() => startLevel(victoryInfo.level + 1, true)}
              >
                Sonraki Bölüme Geç
                <ArrowRight size={17} />
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Game Over Modal */}
      {gameOver && (
        <div className="modal-backdrop" role="dialog" aria-modal="true" aria-labelledby="sudoku-lose-title">
          <div className="modal-card sudoku-modal-card" style={{ textAlign: 'center' }}>
            <h2 id="sudoku-lose-title" style={{ fontSize: '1.35rem', marginBottom: 8 }}>
              Hata Hakkı Doldu
            </h2>
            <p style={{ color: 'var(--ink-500)', marginBottom: 18 }}>
              Bölüm {session.level} ({config.tierLabel}) için {config.maxMistakes} hata hakkını
              kullandın. İstersen aynı bulmacayı baştan deneyebilir veya yeni bir bulmaca
              oluşturabilirsin.
            </p>
            <div style={{ display: 'flex', gap: 10 }}>
              <button
                type="button"
                className="btn btn-soft"
                style={{ flex: 1 }}
                onClick={() => startLevel(session.level, true)}
              >
                Yeni Bulmaca
              </button>
              <button
                id="sudoku-retry-btn"
                type="button"
                className="btn btn-primary"
                style={{ flex: 1 }}
                onClick={() => startLevel(session.level, false)}
              >
                Bölümü Tekrar Dene
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Level Picker Modal */}
      {levelPickerOpen && (
        <div
          className="modal-backdrop"
          role="dialog"
          aria-modal="true"
          aria-labelledby="sudoku-levels-modal-title"
          onClick={() => setLevelPickerOpen(false)}
        >
          <div className="modal-card sudoku-modal-card" onClick={(e) => e.stopPropagation()}>
            <div className="profile-modal-header">
              <div>
                <h2 id="sudoku-levels-modal-title" className="profile-modal-title">
                  Bölüm Seç
                </h2>
                <p className="profile-modal-subtitle">
                  Her bölüm geçildiğinde bir sonraki açılır ve zorluk sürekli artar.
                </p>
              </div>
              <button
                type="button"
                className="profile-modal-close"
                onClick={() => setLevelPickerOpen(false)}
                aria-label="Kapat"
              >
                <X size={20} />
              </button>
            </div>
            <div className="sudoku-level-grid">
              {unlockedLevels.map((lvl) => {
                const lvlCfg = getLevelConfig(lvl);
                const rec = progress.records[lvl];
                const isActive = lvl === session.level;
                return (
                  <button
                    key={lvl}
                    type="button"
                    className={`sudoku-level-tile ${isActive ? 'active' : ''}`}
                    onClick={() => startLevel(lvl, true)}
                  >
                    <strong>{lvl}</strong>
                    <small style={{ color: lvlCfg.tierColor }}>{lvlCfg.tierLabel}</small>
                    {rec && (
                      <span className="sudoku-tile-stars" aria-label={`${rec.stars} yıldız`}>
                        {'★'.repeat(rec.stars)}
                      </span>
                    )}
                  </button>
                );
              })}
            </div>
          </div>
        </div>
      )}

      {/* Rules & Difficulty Guide Modal */}
      {rulesOpen && (
        <div
          className="modal-backdrop"
          role="dialog"
          aria-modal="true"
          aria-labelledby="sudoku-rules-title"
          onClick={() => setRulesOpen(false)}
        >
          <div
            className="modal-card sudoku-rules-card"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="profile-modal-header">
              <div>
                <h2 id="sudoku-rules-title" className="profile-modal-title">
                  Sudoku Kuralları &amp; Seviyeler
                </h2>
                <p className="profile-modal-subtitle">
                  Nikoli, HoDoKu ve SudokuWiki standartlarına göre doğrulanmış ilerleme sistemi.
                </p>
              </div>
              <button
                type="button"
                className="profile-modal-close"
                onClick={() => setRulesOpen(false)}
                aria-label="Kapat"
              >
                <X size={20} />
              </button>
            </div>

            <div className="sudoku-rules-list">
              <p>
                <strong>1. Temel Kural:</strong> 9×9 ızgaradaki her satır, her sütun ve her 3×3
                kutu <strong>1’den 9’a</strong> kadar tüm rakamları tekrarsız içermelidir.
              </p>
              <p>
                <strong>2. Tek Çözüm &amp; Tahminsiz Mantık:</strong> Oluşturulan her bulmaca
                matematiksel olarak <strong>yalnızca tek bir çözüme</strong> sahiptir (en az 17
                ipucu kuralı — McGuire ve ark., 2012) ve 180° simetri geleneğine uygun üretilir.
              </p>
              <p>
                <strong>3. Sürekli Artan Zorluk:</strong> Her bölüm geçildiğinde ipucu sayısı
                azalır, hata/ipucu hakkı daralır ve gereken mantık tekniği seviyesi yükselir.
              </p>
            </div>

            <div className="sudoku-tier-table">
              {SUDOKU_TIER_GUIDE.map((entry) => (
                <div key={entry.tier} className="sudoku-tier-row">
                  <span
                    className="sudoku-tier-pill"
                    style={{ background: entry.bg, color: entry.color }}
                  >
                    {entry.label}
                  </span>
                  <div className="sudoku-tier-row-meta">
                    <strong>{entry.levelsRange}</strong> • {entry.clueRange} ipucu • {entry.maxMistakes} hata
                    <small>{entry.techniques} — {entry.summary}</small>
                  </div>
                </div>
              ))}
            </div>

            <button
              type="button"
              className="btn btn-primary"
              style={{ width: '100%', marginTop: 14 }}
              onClick={() => setRulesOpen(false)}
            >
              Oyuna Dön
            </button>
          </div>
        </div>
      )}

      {/* Interactive Step-by-Step Tutorial Modal */}
      <SudokuTutorialModal
        open={tutorialOpen}
        onClose={markTutorialSeen}
        onComplete={markTutorialSeen}
      />

      {/* Restart Modal */}
      {restartModalOpen && (
        <div
          className="modal-backdrop"
          role="dialog"
          aria-modal="true"
          aria-labelledby="sudoku-restart-title"
          onClick={() => setRestartModalOpen(false)}
        >
          <div className="modal-card sudoku-modal-card" onClick={(e) => e.stopPropagation()}>
            <h2 id="sudoku-restart-title" style={{ fontSize: '1.28rem', marginBottom: 8 }}>
              Bölüm {session.level} — Yeniden Başla
            </h2>
            <p style={{ color: 'var(--ink-500)', marginBottom: 16, fontSize: '0.9rem' }}>
              Mevcut tahtayı temizleyip baştan çözmek mi, yoksa bu bölüm için yeni bir bulmaca
              üretmek mi istersin?
            </p>
            <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
              <button
                id="sudoku-restart-same-btn"
                type="button"
                className="btn btn-primary"
                onClick={() => startLevel(session.level, false)}
              >
                <RotateCcw size={16} />
                Aynı Tahtayı Baştan Başlat
              </button>
              <button
                id="sudoku-restart-new-btn"
                type="button"
                className="btn btn-violet"
                onClick={() => startLevel(session.level, true)}
              >
                Bu Bölüm İçin Yeni Bulmaca
              </button>
              <button
                type="button"
                className="btn btn-soft"
                onClick={() => setRestartModalOpen(false)}
              >
                Vazgeç
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Exit Game Confirmation Modal */}
      {exitModalOpen && (
        <div
          className="modal-backdrop"
          role="dialog"
          aria-modal="true"
          aria-labelledby="sudoku-exit-title"
          onClick={() => setExitModalOpen(false)}
        >
          <div className="modal-card sudoku-modal-card" onClick={(e) => e.stopPropagation()}>
            <h2 id="sudoku-exit-title" style={{ fontSize: '1.28rem', marginBottom: 8 }}>
              Sudoku’dan Çıkmak İstiyor musun?
            </h2>
            <p style={{ color: 'var(--ink-500)', marginBottom: 16, fontSize: '0.9rem' }}>
              Bölüm {session.level} ilerlemen otomatik olarak kaydedildi; daha sonra kaldığın yerden
              devam edebilirsin.
            </p>
            <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
              <button
                id="sudoku-exit-stay-btn"
                type="button"
                className="btn btn-primary"
                onClick={() => setExitModalOpen(false)}
              >
                Oyunda Kal
              </button>
              <button
                id="sudoku-exit-library-btn"
                type="button"
                className="btn btn-soft"
                onClick={() => {
                  setExitModalOpen(false);
                  onExitToLibrary();
                }}
              >
                Kütüphaneye Dön
              </button>
              <button
                id="sudoku-exit-home-btn"
                type="button"
                className="btn btn-soft"
                onClick={() => {
                  setExitModalOpen(false);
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
