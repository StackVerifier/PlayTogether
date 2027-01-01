import {
  Check,
  Clock,
  Crosshair,
  Maximize2,
  Minimize2,
  RefreshCw,
  RotateCcw,
  Shuffle,
  SkipForward,
  Sparkles,
} from 'lucide-react';
import { Fragment, useCallback, useEffect, useRef, useState, type DragEvent } from 'react';
import { COL_LABELS, MULTIPLIER_LABELS, RACK_SIZE, ROW_LABELS } from '../../game/config';
import type { BoardCell, PlacedTile, Player, Tile } from '../../game/types';

type BoardZoomMode = 'fit' | 'comfort' | 'large';

interface LivePreview {
  status: 'empty' | 'valid' | 'invalid';
  label: string;
}

interface GameBoardProps {
  board: BoardCell[][];
  activePlayer: Player;
  turnPlayer?: Player;
  draftPlacements: PlacedTile[];
  selectedTileId: string | null;
  swapMode: boolean;
  swapSelectedIds: string[];
  timeLeftSec: number | null;
  isConnected: boolean;
  isGameFinished: boolean;
  livePreview: LivePreview;
  onSelectRackTile: (tileId: string) => void;
  onPlaceTile: (tileId: string, row: number, col: number) => void;
  onRecallDraftAt: (row: number, col: number) => void;
  onRecallAll: () => void;
  onSubmitMove: () => void;
  onShuffleRack: () => void;
  onPassTurn: () => void;
  onToggleSwapMode: () => void;
  onConfirmSwap: () => void;
}

function formatTimer(seconds: number): string {
  const safe = Math.max(0, seconds);
  const mins = Math.floor(safe / 60);
  const secs = safe % 60;
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}

function getInitialZoomMode(): BoardZoomMode {
  if (typeof window !== 'undefined' && window.innerWidth <= 768) {
    return 'comfort';
  }
  return 'fit';
}

export function GameBoard({
  board,
  activePlayer,
  turnPlayer,
  draftPlacements,
  selectedTileId,
  swapMode,
  swapSelectedIds,
  timeLeftSec,
  isConnected,
  isGameFinished,
  livePreview,
  onSelectRackTile,
  onPlaceTile,
  onRecallDraftAt,
  onRecallAll,
  onSubmitMove,
  onShuffleRack,
  onPassTurn,
  onToggleSwapMode,
  onConfirmSwap,
}: GameBoardProps) {
  const [dragOverKey, setDragOverKey] = useState<string | null>(null);
  const [zoomMode, setZoomMode] = useState<BoardZoomMode>(getInitialZoomMode);
  const scrollContainerRef = useRef<HTMLDivElement | null>(null);

  const centerBoard = useCallback((behavior: ScrollBehavior = 'smooth') => {
    const el = scrollContainerRef.current;
    if (!el) return;
    const left = Math.max(0, (el.scrollWidth - el.clientWidth) / 2);
    const top = Math.max(0, (el.scrollHeight - el.clientHeight) / 2);
    el.scrollTo({ left, top, behavior });
  }, []);

  // Center on H8 (★) when opening in zoomed mode on mobile
  useEffect(() => {
    if (zoomMode === 'fit') return;
    const id = window.requestAnimationFrame(() => centerBoard('auto'));
    return () => window.cancelAnimationFrame(id);
  }, [zoomMode, centerBoard]);

  const cycleZoomMode = () => {
    setZoomMode((prev) => {
      if (prev === 'comfort') return 'large';
      if (prev === 'large') return 'fit';
      return 'comfort';
    });
  };

  const displayTurnPlayer = turnPlayer ?? activePlayer;

  const draftMap = new Map<string, PlacedTile>();
  const draftTileIds = new Set<string>();
  for (const p of draftPlacements) {
    draftMap.set(`${p.row},${p.col}`, p);
    draftTileIds.add(p.tile.id);
  }

  // Always preserve exactly 7 fixed rack slots so placing tiles NEVER shifts layout or buttons
  const rackSlots: Array<Tile | null> = Array.from({ length: RACK_SIZE }, (_, idx) => {
    return activePlayer.rack[idx] ?? null;
  });

  const controlsDisabled = !isConnected || isGameFinished;

  const handleDragStart = (e: DragEvent<HTMLButtonElement>, tile: Tile) => {
    if (controlsDisabled || swapMode) {
      e.preventDefault();
      return;
    }
    e.dataTransfer.setData('text/plain', tile.id);
    e.dataTransfer.effectAllowed = 'move';
    onSelectRackTile(tile.id);
  };

  const handleDropOnCell = (e: DragEvent<HTMLButtonElement>, row: number, col: number) => {
    e.preventDefault();
    setDragOverKey(null);
    if (controlsDisabled || swapMode) return;
    const draggedId = e.dataTransfer.getData('text/plain') || selectedTileId;
    if (draggedId) {
      onPlaceTile(draggedId, row, col);
    }
  };

  const handleCellClick = (row: number, col: number, hasDraft: boolean, hasCommitted: boolean) => {
    if (controlsDisabled || swapMode) return;
    if (hasDraft) {
      onRecallDraftAt(row, col);
      return;
    }
    if (!hasCommitted && selectedTileId) {
      onPlaceTile(selectedTileId, row, col);
    }
  };

  const zoomLabel =
    zoomMode === 'comfort' ? 'Büyük' : zoomMode === 'large' ? 'Sığdır' : 'Yakınlaştır';

  return (
    <section className="board-column" aria-label="Oyun tahtası ve harf karoları">
      {/* Turn Indicator, Live Word Preview & Mobile Board Zoom Controls */}
      <div className="turn-status-strip">
        <span className="turn-who">
          <span className="turn-dot" style={{ background: displayTurnPlayer.color }} />
          Sıra: <strong>{displayTurnPlayer.name}</strong>
        </span>

        {livePreview.status === 'valid' && (
          <span id="live-preview-chip" className="preview-chip valid">
            <Sparkles size={13} />
            {livePreview.label}
          </span>
        )}
        {livePreview.status === 'invalid' && (
          <span id="live-preview-chip" className="preview-chip invalid">
            {livePreview.label}
          </span>
        )}
        {livePreview.status === 'empty' && (
          <span id="live-preview-chip" className="preview-chip hint">
            {livePreview.label}
          </span>
        )}

        <div className="zoom-controls-group">
          {zoomMode !== 'fit' && (
            <button
              id="board-center-btn"
              type="button"
              className="zoom-toggle-btn"
              onClick={() => centerBoard('smooth')}
              title="Merkeze (H8) dön"
              aria-label="Merkeze dön"
            >
              <Crosshair size={14} />
              <span>★</span>
            </button>
          )}
          <button
            id="board-zoom-toggle"
            type="button"
            className="zoom-toggle-btn"
            aria-pressed={zoomMode !== 'fit'}
            onClick={cycleZoomMode}
            title="Tahta boyutunu değiştir"
          >
            {zoomMode === 'large' ? <Minimize2 size={14} /> : <Maximize2 size={14} />}
            <span>{zoomLabel}</span>
          </button>
        </div>
      </div>

      {/* 15x15 Board with A-O x 1-15 Coordinates */}
      <div className="board-wrapper">
        <div
          ref={scrollContainerRef}
          className={`board-scroll-container is-${zoomMode}`}
        >
          <div className="board-with-coords" role="grid" aria-label="15'e 15 standart kelime tahtası">
            <span className="coord-corner" aria-hidden="true" />
            {COL_LABELS.map((label) => (
              <span key={`col-${label}`} className="coord-col" aria-hidden="true">
                {label}
              </span>
            ))}

            {board.map((rowCells, rowIdx) => (
              <Fragment key={`row-${rowIdx}`}>
                <span className="coord-row" aria-hidden="true">
                  {ROW_LABELS[rowIdx]}
                </span>
                {rowCells.map((cell) => {
                  const key = `${cell.row},${cell.col}`;
                  const draftPlacement = draftMap.get(key) ?? null;
                  const committedTile = cell.tile;
                  const hasTile = Boolean(committedTile || draftPlacement);
                  const multLabel = MULTIPLIER_LABELS[cell.multiplier];
                  const isDragOver = dragOverKey === key;
                  const coordLabel = `${ROW_LABELS[cell.row]}${COL_LABELS[cell.col]}`;

                  const cellClasses = [
                    'board-cell',
                    !hasTile ? 'empty' : '',
                    !hasTile && cell.multiplier !== 'NONE' ? `mult-${cell.multiplier}` : '',
                    isDragOver ? 'drag-over' : '',
                    !hasTile && selectedTileId && !swapMode ? 'has-selected-target' : '',
                  ]
                    .filter(Boolean)
                    .join(' ');

                  const draftDisplayLetter = draftPlacement
                    ? draftPlacement.tile.isBlank
                      ? (draftPlacement.assignedLetter ?? '?')
                      : draftPlacement.tile.letter
                    : '';

                  return (
                    <button
                      key={key}
                      id={`cell-${cell.row}-${cell.col}`}
                      type="button"
                      role="gridcell"
                      title={
                        committedTile
                          ? `${coordLabel}: ${committedTile.letter}${committedTile.isBlank ? ' (Joker 0 P)' : ` (${committedTile.points} P)`}`
                          : draftPlacement
                            ? `${coordLabel}: ${draftDisplayLetter} (geri almak için tıkla)`
                            : multLabel.fullTitle
                              ? `${coordLabel} — ${multLabel.fullTitle}`
                              : coordLabel
                      }
                      className={cellClasses}
                      disabled={Boolean(committedTile)}
                      aria-label={
                        committedTile
                          ? `${coordLabel} ${committedTile.letter} taşı`
                          : draftPlacement
                            ? `${coordLabel} yerleştirilen ${draftDisplayLetter} taşı, geri almak için tıkla`
                            : `${coordLabel}${multLabel.fullTitle ? ` ${multLabel.fullTitle}` : ''}`
                      }
                      onClick={() =>
                        handleCellClick(
                          cell.row,
                          cell.col,
                          Boolean(draftPlacement),
                          Boolean(committedTile),
                        )
                      }
                      onDragOver={(e) => {
                        if (!hasTile && !controlsDisabled && !swapMode) {
                          e.preventDefault();
                          setDragOverKey(key);
                        }
                      }}
                      onDragLeave={() => {
                        if (dragOverKey === key) setDragOverKey(null);
                      }}
                      onDrop={(e) => handleDropOnCell(e, cell.row, cell.col)}
                    >
                      {committedTile && (
                        <span className={`tile ${committedTile.isBlank ? 'is-blank' : ''}`}>
                          <span className="tile-letter">{committedTile.letter}</span>
                          <span className="tile-points">{committedTile.points}</span>
                        </span>
                      )}

                      {!committedTile && draftPlacement && (
                        <span
                          className={`tile draft ${draftPlacement.tile.isBlank ? 'is-blank' : ''}`}
                        >
                          <span className="tile-letter">{draftDisplayLetter}</span>
                          <span className="tile-points">{draftPlacement.tile.points}</span>
                        </span>
                      )}

                      {!hasTile && cell.multiplier === 'CENTER' && (
                        <span className="mult-star" aria-hidden="true">
                          ★
                        </span>
                      )}

                      {!hasTile && cell.multiplier !== 'NONE' && cell.multiplier !== 'CENTER' && (
                        <>
                          <span className="mult-top">{multLabel.top}</span>
                          <span className="mult-bottom">{multLabel.bottom}</span>
                        </>
                      )}
                    </button>
                  );
                })}
              </Fragment>
            ))}
          </div>
        </div>

        <div className="board-legend" aria-label="Özel kare açıklamaları">
          <span className="legend-chip">
            <span className="legend-swatch" style={{ background: 'var(--mult-tw-bg)' }} /> 3K:
            Kelime ×3
          </span>
          <span className="legend-chip">
            <span className="legend-swatch" style={{ background: 'var(--mult-dw-bg)' }} /> 2K:
            Kelime ×2
          </span>
          <span className="legend-chip">
            <span className="legend-swatch" style={{ background: 'var(--mult-tl-bg)' }} /> 3H:
            Harf ×3
          </span>
          <span className="legend-chip">
            <span className="legend-swatch" style={{ background: 'var(--mult-dl-bg)' }} /> 2H:
            Harf ×2
          </span>
        </div>
      </div>

      {/* Fixed Tabular Bottom Dock (Sticky Thumb Zone on Mobile) */}
      <div className="bottom-dock">
        <div className="dock-primary-row">
          <div
            id="turn-timer"
            className={`timer-pill ${timeLeftSec !== null && timeLeftSec <= 15 && !isGameFinished ? 'urgent' : ''}`}
            aria-label="Kalan tur süresi"
          >
            <Clock size={17} />
            <span>{timeLeftSec === null ? '∞' : formatTimer(timeLeftSec)}</span>
          </div>

          <div className="rack-tray" aria-label="Oyuncu harf rafı">
            {rackSlots.map((tile, slotIdx) => {
              if (!tile || draftTileIds.has(tile.id)) {
                return (
                  <span
                    key={`empty-slot-${slotIdx}`}
                    className="rack-slot-empty"
                    aria-hidden="true"
                  />
                );
              }

              const isSelected = !swapMode && selectedTileId === tile.id;
              const isSwapPicked = swapMode && swapSelectedIds.includes(tile.id);

              return (
                <button
                  key={tile.id}
                  id={`rack-tile-${tile.id}`}
                  type="button"
                  draggable={!controlsDisabled && !swapMode}
                  className={`rack-tile-btn ${isSelected ? 'selected' : ''} ${isSwapPicked ? 'swap-selected' : ''}`}
                  disabled={controlsDisabled}
                  aria-pressed={isSelected || isSwapPicked}
                  aria-label={
                    tile.isBlank
                      ? 'BOŞ joker taşı, istediğin harf yerine kullanılır, 0 puan'
                      : `${tile.letter} harf taşı, ${tile.points} puan`
                  }
                  onClick={() => onSelectRackTile(tile.id)}
                  onDragStart={(e) => handleDragStart(e, tile)}
                >
                  <span className={`tile ${tile.isBlank ? 'is-blank' : ''}`}>
                    {tile.isBlank ? (
                      <span className="blank-tag">BOŞ</span>
                    ) : (
                      <span className="tile-letter">{tile.letter}</span>
                    )}
                    <span className="tile-points">{tile.points}</span>
                  </span>
                </button>
              );
            })}
          </div>

          <button
            id="submit-word-btn"
            type="button"
            className="btn btn-violet dock-submit-btn"
            disabled={controlsDisabled || swapMode}
            onClick={onSubmitMove}
          >
            <Check size={18} />
            Kelimeyi Onayla
          </button>
        </div>

        {swapMode && (
          <div className="swap-confirm-bar">
            <span>Değişim ({swapSelectedIds.length} seçili) — tur puansız pas geçilir.</span>
            <div style={{ display: 'flex', gap: 8 }}>
              <button
                type="button"
                className="btn btn-pink btn-sm"
                disabled={controlsDisabled || swapSelectedIds.length === 0}
                onClick={onConfirmSwap}
              >
                <RefreshCw size={15} />
                Onayla
              </button>
              <button type="button" className="btn btn-white btn-sm" onClick={onToggleSwapMode}>
                İptal
              </button>
            </div>
          </div>
        )}

        <div className="dock-secondary-row">
          <button
            id="recall-tiles-btn"
            type="button"
            className="btn btn-white btn-sm dock-action-btn"
            disabled={controlsDisabled || draftPlacements.length === 0}
            onClick={onRecallAll}
          >
            <RotateCcw size={15} />
            <span>Geri Al</span>
          </button>
          <button
            id="shuffle-rack-btn"
            type="button"
            className="btn btn-white btn-sm dock-action-btn"
            disabled={controlsDisabled}
            onClick={onShuffleRack}
          >
            <Shuffle size={15} />
            <span>Karıştır</span>
          </button>
          <button
            id="swap-tiles-btn"
            type="button"
            className={`btn btn-sm dock-action-btn ${swapMode ? 'btn-pink' : 'btn-white'}`}
            disabled={controlsDisabled}
            onClick={onToggleSwapMode}
          >
            <RefreshCw size={15} />
            <span>Değiştir</span>
          </button>
          <button
            id="pass-turn-btn"
            type="button"
            className="btn btn-soft btn-sm dock-action-btn"
            disabled={controlsDisabled}
            onClick={onPassTurn}
          >
            <SkipForward size={15} />
            <span>Pas Geç</span>
          </button>
        </div>
      </div>
    </section>
  );
}
