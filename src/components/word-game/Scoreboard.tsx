import { Crown, Package, Trophy } from 'lucide-react';
import type { MoveRecord, Player, StartingDrawEntry } from '../../game/types';

interface ScoreboardProps {
  players: Player[];
  currentPlayerIndex: number;
  bagCount: number;
  turnNumber: number;
  history: MoveRecord[];
  startingDraw?: StartingDrawEntry[];
}

export function Scoreboard({
  players,
  currentPlayerIndex,
  bagCount,
  turnNumber,
  history,
  startingDraw,
}: ScoreboardProps) {
  const maxScore = Math.max(...players.map((p) => p.score));

  return (
    <aside className="panel-card" aria-label="Skor tablosu">
      <div className="panel-title">
        <span className="panel-title-left">
          <Trophy size={18} color="#F59E0B" />
          Skor Tablosu
        </span>
        <span className="badge badge-warm">Tur {turnNumber}</span>
      </div>

      <div className="players-list">
        {players.map((player, idx) => {
          const isActive = idx === currentPlayerIndex;
          const isLeader = maxScore > 0 && player.score === maxScore;

          return (
            <div
              key={player.id}
              id={`scoreboard-player-${idx + 1}`}
              className={`player-row ${isActive ? 'active' : ''}`}
              aria-current={isActive ? 'true' : undefined}
            >
              <span className="player-avatar" style={{ background: player.color }}>
                {player.avatar}
              </span>
              <span className="player-meta">
                <span className="player-name">
                  {player.name}
                  {isLeader && <Crown size={14} color="#D97706" fill="#FCD34D" aria-label="Lider" />}
                </span>
                {isActive && <span className="player-turn-tag">Sıra sende!</span>}
              </span>
              <span className="player-score">{player.score}</span>
            </div>
          );
        })}
      </div>

      <div className="bag-stat">
        <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
          <Package size={16} />
          Kalan Taş
        </span>
        <span id="bag-count-value">{bagCount}</span>
      </div>

      {startingDraw && startingDraw.length > 0 && (
        <div className="history-box">
          <div className="history-heading">Başlangıç Çekilişi</div>
          <div className="draw-list">
            {startingDraw.map((entry, idx) => (
              <span
                key={entry.playerId}
                className={`draw-pill ${turnNumber === 1 && idx === currentPlayerIndex ? 'starter' : ''}`}
              >
                {entry.playerName}: {entry.letter}
              </span>
            ))}
          </div>
        </div>
      )}

      <div className="history-box">
        <div className="history-heading">Son Hamleler</div>
        {history.length === 0 ? (
          <p style={{ fontSize: '0.82rem', fontWeight: 600, color: 'var(--ink-400)' }}>
            İlk kelimeyi merkezdeki H8 (★) karesinden geçirerek başlat!
          </p>
        ) : (
          <div className="history-list">
            {history.slice(0, 6).map((item) => (
              <div key={item.id} className="history-entry">
                <span>
                  <strong>{item.playerName}:</strong>{' '}
                  {item.type === 'play' && item.words?.join(', ')}
                  {item.type === 'pass' && 'Pas'}
                  {item.type === 'swap' && 'Taş değişimi'}
                  {item.type === 'timeout' && 'Süre doldu'}
                </span>
                <span className="pts">{item.type === 'play' ? `+${item.score}` : '—'}</span>
              </div>
            ))}
          </div>
        )}
      </div>
    </aside>
  );
}
