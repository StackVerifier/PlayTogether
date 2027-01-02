import { BookA, CircleDot, Crown, Grid3x3, Palette } from 'lucide-react';
import type { GameIconKey } from '../data/games';

interface GameIconProps {
  icon: GameIconKey;
  bg: string;
  color: string;
  size?: 'sm' | 'md';
}

const ICON_COMPONENTS = {
  word: BookA,
  draw: Palette,
  chess: Crown,
  connect4: CircleDot,
  sudoku: Grid3x3,
};

export function GameIcon({ icon, bg, color, size = 'md' }: GameIconProps) {
  const Icon = ICON_COMPONENTS[icon];
  const dim = size === 'sm' ? 30 : 38;
  const glyph = size === 'sm' ? 16 : 20;

  return (
    <span
      className="game-icon-badge"
      aria-hidden="true"
      style={{
        width: dim,
        height: dim,
        background: bg,
        color,
      }}
    >
      <Icon size={glyph} strokeWidth={2.2} />
    </span>
  );
}
