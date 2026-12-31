import { BINGO_BONUS, RACK_SIZE } from './config';
import type {
  BoardCell,
  ExtractedWord,
  MoveScoreBreakdown,
  MultiplierType,
  PlacedTile,
  WordScoreDetail,
  WordTileScore,
} from './types';

function getLetterMultiplier(multiplier: MultiplierType, isNew: boolean): number {
  if (!isNew) return 1;
  if (multiplier === 'DL') return 2;
  if (multiplier === 'TL') return 3;
  return 1;
}

function getWordMultiplier(multiplier: MultiplierType, isNew: boolean): number {
  if (!isNew) return 1;
  if (multiplier === 'DW' || multiplier === 'CENTER') return 2;
  if (multiplier === 'TW') return 3;
  return 1;
}

/**
 * Bir hamleden doğan tüm kelimelerin puan dökümünü hesaplar.
 * - Harf çarpanları (2H=x2, 3H=x3) yalnızca YENİ konulan taşlara uygulanır.
 * - Boş (BOŞ/BLANK) joker taşları her karede 0 harf puanı getirir; ancak bulundukları
 *   karenin kelime çarpanı (2K/3K) tüm kelimeyi çarpmaya devam eder.
 * - Kelime çarpanları (2K/CENTER=x2, 3K=x3) aynı kelimedeki yeni taşlarda çarpımsal birleşir.
 * - 7 taşın tamamı tek hamlede kullanılırsa +50 bonus puan çarpanlardan SONRA eklenir.
 */
export function calculateMoveScore(
  board: BoardCell[][],
  placements: PlacedTile[],
  formedWords: ExtractedWord[],
): MoveScoreBreakdown {
  const words: WordScoreDetail[] = formedWords.map((fw) => {
    let basePoints = 0;
    let wordMultiplier = 1;
    const tiles: WordTileScore[] = [];

    for (const cellRef of fw.cells) {
      const cellMultiplier = board[cellRef.row][cellRef.col].multiplier;
      const letterMult = getLetterMultiplier(cellMultiplier, cellRef.isNew);
      const wordMult = getWordMultiplier(cellMultiplier, cellRef.isNew);

      basePoints += cellRef.tile.points * letterMult;
      wordMultiplier *= wordMult;

      tiles.push({
        letter: cellRef.tile.letter,
        points: cellRef.tile.points,
        letterMultiplier: letterMult,
        isNew: cellRef.isNew,
      });
    }

    return {
      word: fw.word,
      basePoints,
      wordMultiplier,
      totalPoints: basePoints * wordMultiplier,
      tiles,
    };
  });

  const bingoBonus = placements.length === RACK_SIZE ? BINGO_BONUS : 0;
  const wordsTotal = words.reduce((sum, w) => sum + w.totalPoints, 0);

  return {
    words,
    bingoBonus,
    totalScore: wordsTotal + bingoBonus,
  };
}
