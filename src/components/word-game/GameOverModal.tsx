import { Crown, Trash2, Trophy } from 'lucide-react';
import type { GameState } from '../../game/types';

interface GameOverModalProps {
  state: GameState;
  onPlayAgain: () => void;
  onBackToLibrary: () => void;
}

export function GameOverModal({ state, onPlayAgain, onBackToLibrary }: GameOverModalProps) {
  const sortedPlayers = [...state.players].sort((a, b) => b.score - a.score);
  const winners = sortedPlayers.filter((p) => state.winnerIds.includes(p.id));
  const bestMove = state.history
    .filter((h) => h.type === 'play')
    .sort((a, b) => b.score - a.score)[0];

  return (
    <div className="modal-backdrop" role="dialog" aria-modal="true" aria-labelledby="gameover-title">
      <div className="modal-card" style={{ textAlign: 'center' }}>
        <div
          style={{
            width: 60,
            height: 60,
            borderRadius: '50%',
            background: 'var(--amber-100)',
            border: '2px solid var(--amber-500)',
            display: 'grid',
            placeItems: 'center',
            margin: '0 auto 14px',
          }}
        >
          <Trophy size={30} color="var(--amber-700)" />
        </div>

        <h2 id="gameover-title" style={{ fontSize: '1.6rem', marginBottom: 6 }}>
          {winners.length > 1 ? 'Berabere Bitti!' : `Tebrikler, ${winners[0]?.name}!`}
        </h2>
        <p style={{ color: 'var(--ink-500)' }}>
          {winners.length > 1
            ? `${winners.map((w) => w.name).join(' ve ')} zirveyi paylaştı!`
            : 'Harika kelimelerle oyunu birinci tamamladın.'}
        </p>

        <div className="standings-list">
          {sortedPlayers.map((player, idx) => {
            const isWinner = state.winnerIds.includes(player.id);
            const adj = state.endAdjustments?.find((a) => a.playerId === player.id);

            return (
              <div key={player.id} className={`standing-row ${isWinner ? 'winner' : ''}`}>
                <span className="standing-rank">{idx + 1}</span>
                <span className="player-avatar" style={{ background: player.color }}>
                  {player.avatar}
                </span>
                <span className="player-meta" style={{ textAlign: 'left' }}>
                  <span className="player-name">
                    {player.name}
                    {isWinner && <Crown size={15} color="#7A4B12" fill="#F3DFB6" />}
                  </span>
                  {adj && (
                    <span
                      style={{
                        display: 'block',
                        fontSize: '0.76rem',
                        fontWeight: 700,
                        color: adj.delta >= 0 ? 'var(--success-ink)' : 'var(--danger-ink)',
                      }}
                    >
                      {adj.delta > 0
                        ? `Bitirme bonusu: +${adj.delta} kalan taş puanı`
                        : adj.delta < 0
                          ? `Kalan taş kesintisi: ${adj.delta} puan`
                          : 'Kalan taş etkisi: 0 puan'}
                    </span>
                  )}
                </span>
                <span className="player-score">{player.score} puan</span>
              </div>
            );
          })}
        </div>

        {bestMove && (
          <div className="scoring-example" style={{ marginBottom: 18 }}>
            En yüksek hamle: <strong>{bestMove.playerName}</strong> —{' '}
            {bestMove.words?.join(', ')} (+{bestMove.score} puan)
          </div>
        )}

        <p style={{ fontSize: '0.8rem', color: 'var(--ink-500)', marginBottom: 14 }}>
          Odayı kapattığında oda ve mini sohbet verileri tamamen silinir.
        </p>

        <div style={{ display: 'flex', gap: 10, justifyContent: 'center', flexWrap: 'wrap' }}>
          <button type="button" className="btn btn-primary" onClick={onPlayAgain}>
            <Trash2 size={16} />
            Odayı Kapat ve Odalara Dön
          </button>
          <button type="button" className="btn btn-soft" onClick={onBackToLibrary}>
            Çıkış Yap
          </button>
        </div>
      </div>
    </div>
  );
}
