import { Check, Clock, RefreshCw, RotateCcw, Shuffle, SkipForward, Sparkles } from 'lucide-react';
import { Fragment, useState, type DragEvent } from 'react';
import { COL_LABELS, MULTIPLIER_LABELS, ROW_LABELS } from '../../game/config';
import type { BoardCell, PlacedTile, Player, Tile } from '../../game/types';

interface LivePreview {
  status: 'empty' | 'valid' | 'invalid';
  label: string;
}

interface GameBoardProps {
  board: BoardCell[][];
  activePlayer: Player;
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

export function GameBoard({
  board,
  activePlayer,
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

  const draftMap = new Map<string, PlacedTile>();
  const draftTileIds = new Set<string>();
  for (const p of draftPlacements) {
    draftMap.set(`${p.row},${p.col}`, p);
    draftTileIds.add(p.tile.id);
  }

  const availableRack = activePlayer.rack.filter((t) => !draftTileIds.has(t.id));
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

  return (
    <section className="board-column" aria-label="Oyun tahtası ve harf karoları">
      {/* Turn Indicator & Live Word Preview */}
      <div className="turn-status-strip">
        <span className="turn-who">
          <span className="turn-dot" style={{ background: activePlayer.color }} />
          Sıra: <strong>{activePlayer.name}</strong>
        </span>

        {livePreview.status === 'valid' && (
          <span id="live-preview-chip" className="preview-chip valid">
            <Sparkles size={14} />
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
      </div>

      {/* 15x15 Board with A-O x 1-15 Coordinates */}
      <div className="board-wrapper">
        <div className="board-scroll-container">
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
                        handleCellClick(cell.row, cell.col, Boolean(draftPlacement), Boolean(committedTile))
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
            <span className="legend-swatch" style={{ background: '#f43f5e' }} /> 3K: Kelimenin 3 Katı
          </span>
          <span className="legend-chip">
            <span className="legend-swatch" style={{ background: '#8b5cf6' }} /> 2K: Kelimenin 2 Katı
          </span>
          <span className="legend-chip">
            <span className="legend-swatch" style={{ background: '#10b981' }} /> 3H: Harfin 3 Katı
          </span>
          <span className="legend-chip">
            <span className="legend-swatch" style={{ background: '#f59e0b' }} /> 2H: Harfin 2 Katı
          </span>
        </div>
      </div>

      {/* Bottom Dock: Timer + Letter Rack + Actions */}
      <div className="bottom-dock">
        <div className="dock-primary-row">
          <div
            id="turn-timer"
            className={`timer-pill ${timeLeftSec !== null && timeLeftSec <= 15 && !isGameFinished ? 'urgent' : ''}`}
            aria-label="Kalan tur süresi"
          >
            <Clock size={18} />
            <span>{timeLeftSec === null ? '∞' : formatTimer(timeLeftSec)}</span>
          </div>

          <div className="rack-tray" aria-label="Oyuncu harf rafı">
            {availableRack.length === 0 ? (
              <span style={{ fontSize: '0.84rem', fontWeight: 700, color: 'var(--ink-400)', padding: '0 8px' }}>
                Tüm taşlar tahtada!
              </span>
            ) : (
              availableRack.map((tile) => {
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
              })
            )}
          </div>

          <button
            id="submit-word-btn"
            type="button"
            className="btn btn-violet"
            disabled={controlsDisabled || swapMode}
            onClick={onSubmitMove}
          >
            <Check size={18} />
            Kelimeyi Onayla
          </button>
        </div>

        {swapMode && (
          <div className="swap-confirm-bar">
            <span>
              Değiştirmek istediğin taşları seç ({swapSelectedIds.length} seçili). Değişim o turu
              puansız pas geçer.
            </span>
            <div style={{ display: 'flex', gap: 8 }}>
              <button
                type="button"
                className="btn btn-pink btn-sm"
                disabled={controlsDisabled || swapSelectedIds.length === 0}
                onClick={onConfirmSwap}
              >
                <RefreshCw size={15} />
                Değişimi Onayla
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
            className="btn btn-white btn-sm"
            disabled={controlsDisabled || draftPlacements.length === 0}
            onClick={onRecallAll}
          >
            <RotateCcw size={15} />
            Geri Al
          </button>
          <button
            id="shuffle-rack-btn"
            type="button"
            className="btn btn-white btn-sm"
            disabled={controlsDisabled}
            onClick={onShuffleRack}
          >
            <Shuffle size={15} />
            Karıştır
          </button>
          <button
            id="swap-tiles-btn"
            type="button"
            className={`btn btn-sm ${swapMode ? 'btn-pink' : 'btn-white'}`}
            disabled={controlsDisabled}
            onClick={onToggleSwapMode}
          >
            <RefreshCw size={15} />
            Taş Değiştir
          </button>
          <button
            id="pass-turn-btn"
            type="button"
            className="btn btn-soft btn-sm"
            disabled={controlsDisabled}
            onClick={onPassTurn}
          >
            <SkipForward size={15} />
            Pas Geç
          </button>
        </div>
      </div>
    </section>
  );
}
