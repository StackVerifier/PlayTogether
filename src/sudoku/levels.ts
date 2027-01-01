import type {
  SudokuDifficultyTier,
  SudokuLevelConfig,
  SudokuTechnique,
  SudokuTierGuideEntry,
} from './types';

export const TECHNIQUE_ORDER: SudokuTechnique[] = [
  'fullHouse',
  'nakedSingle',
  'hiddenSingle',
  'lockedCandidates',
  'nakedPair',
  'hiddenPair',
  'nakedTriple',
  'xWing',
  'advancedChain',
];

export const TECHNIQUE_LABELS: Record<SudokuTechnique, string> = {
  fullHouse: 'Son Rakam',
  nakedSingle: 'Açık Tekli',
  hiddenSingle: 'Gizli Tekli',
  lockedCandidates: 'Kilitli Adaylar',
  nakedPair: 'Açık İkili',
  hiddenPair: 'Gizli İkili',
  nakedTriple: 'Açık Üçlü',
  xWing: 'X-Wing',
  advancedChain: 'Derin Mantık Zinciri',
};

const TIER_META: Record<
  SudokuDifficultyTier,
  { label: string; color: string; bg: string }
> = {
  beginner: { label: 'Başlangıç', color: '#1E5B4C', bg: '#E3F1EC' },
  easy: { label: 'Kolay', color: '#2F6846', bg: '#E7F4E8' },
  medium: { label: 'Orta', color: '#305D82', bg: '#E4EEF6' },
  hard: { label: 'Zor', color: '#8A5A12', bg: '#FBF1DC' },
  expert: { label: 'Uzman', color: '#8F3E6E', bg: '#F6E6EF' },
  master: { label: 'Usta', color: '#352F7C', bg: '#ECEAF9' },
};

/**
 * Returns a strictly escalating Sudoku configuration for any level >= 1.
 * Lower clue bounds never fall below 17 (McGuire, Tugemann & Civario 2012 theorem:
 * no 16-clue 9x9 Sudoku has a unique solution).
 */
export function getLevelConfig(rawLevel: number): SudokuLevelConfig {
  const level = Math.max(1, Math.floor(Number.isFinite(rawLevel) ? rawLevel : 1));

  if (level <= 2) {
    const targetClues = level === 1 ? 46 : 44;
    const meta = TIER_META.beginner;
    return {
      level,
      tier: 'beginner',
      tierLabel: meta.label,
      tierColor: meta.color,
      tierBg: meta.bg,
      targetClues,
      minClues: targetClues - 1,
      maxClues: targetClues + 2,
      minLogicScore: 120 + (level - 1) * 40,
      maxMistakes: 5,
      maxHints: 4,
      requiredTechniqueLabel: 'Son Rakam & Açık Tekli',
      description: 'Satır, sütun ve 3×3 kutularda tek boş kalan ya da tek adayı olan kareleri doldur.',
    };
  }

  if (level <= 5) {
    const clueMap = [42, 40, 38];
    const targetClues = clueMap[level - 3];
    const meta = TIER_META.easy;
    return {
      level,
      tier: 'easy',
      tierLabel: meta.label,
      tierColor: meta.color,
      tierBg: meta.bg,
      targetClues,
      minClues: targetClues - 1,
      maxClues: targetClues + 2,
      minLogicScore: 220 + (level - 3) * 55,
      maxMistakes: 4,
      maxHints: 3,
      requiredTechniqueLabel: 'Açık Tekli & Gizli Tekli',
      description: 'Çapraz tarama yaparak bir rakamın satır, sütun veya kutuda yalnızca tek yere sığdığı kareleri bul.',
    };
  }

  if (level <= 9) {
    const clueMap = [36, 35, 33, 32];
    const targetClues = clueMap[level - 6];
    const meta = TIER_META.medium;
    return {
      level,
      tier: 'medium',
      tierLabel: meta.label,
      tierColor: meta.color,
      tierBg: meta.bg,
      targetClues,
      minClues: targetClues - 1,
      maxClues: targetClues + 2,
      minLogicScore: 420 + (level - 6) * 75,
      maxMistakes: 3,
      maxHints: 3,
      requiredTechniqueLabel: 'Gizli Tekli & Kilitli Adaylar',
      description: 'Notlar (kalem işaretleri) modunu kullan; aynı 3×3 kutuda tek çizgiye hizalanan adayları ele.',
    };
  }

  if (level <= 14) {
    const clueMap = [31, 30, 29, 28, 28];
    const targetClues = clueMap[level - 10];
    const meta = TIER_META.hard;
    return {
      level,
      tier: 'hard',
      tierLabel: meta.label,
      tierColor: meta.color,
      tierBg: meta.bg,
      targetClues,
      minClues: targetClues - 1,
      maxClues: targetClues + 2,
      minLogicScore: 750 + (level - 10) * 95,
      maxMistakes: 3,
      maxHints: 2,
      requiredTechniqueLabel: 'Kilitli Adaylar, Açık & Gizli İkili',
      description: 'Tekliler tükendiğinde aynı iki adayı paylaşan çiftleri tespit edip diğer karelerden temizle.',
    };
  }

  if (level <= 20) {
    const clueMap = [27, 26, 26, 25, 25, 24];
    const targetClues = clueMap[level - 15];
    const meta = TIER_META.expert;
    return {
      level,
      tier: 'expert',
      tierLabel: meta.label,
      tierColor: meta.color,
      tierBg: meta.bg,
      targetClues,
      minClues: Math.max(22, targetClues - 1),
      maxClues: targetClues + 2,
      minLogicScore: 1250 + (level - 15) * 120,
      maxMistakes: 3,
      maxHints: 2,
      requiredTechniqueLabel: 'İkili/Üçlü Eleme & X-Wing',
      description: 'Seyrek tahtalarda üçlü kümeleri ve iki satır/sütun boyunca eşleşen X-Wing kalıplarını ara.',
    };
  }

  const targetClues = Math.max(21, 24 - Math.floor((level - 21) / 3));
  const meta = TIER_META.master;
  return {
    level,
    tier: 'master',
    tierLabel: meta.label,
    tierColor: meta.color,
    tierBg: meta.bg,
    targetClues,
    minClues: Math.max(17, targetClues - 2),
    maxClues: targetClues + 2,
    minLogicScore: 2000 + (level - 21) * 140,
    maxMistakes: 2,
    maxHints: 1,
    requiredTechniqueLabel: 'İleri Eleme & Derin Aday Zincirleri',
    description: 'Minimum hata hakkı ve derin mantık zincirleriyle gerçek ustalık sınavı. Her bulmacanın tek çözümü vardır.',
  };
}

export const SUDOKU_TIER_GUIDE: SudokuTierGuideEntry[] = [
  {
    tier: 'beginner',
    levelsRange: 'Bölüm 1–2',
    label: TIER_META.beginner.label,
    clueRange: '44–46',
    maxMistakes: '5',
    maxHints: '4',
    techniques: 'Son Rakam, Açık Tekli',
    summary: 'Kurallara ısınma; her adımda hızlıca tek adaylı kareler bulunur.',
    color: TIER_META.beginner.color,
    bg: TIER_META.beginner.bg,
  },
  {
    tier: 'easy',
    levelsRange: 'Bölüm 3–5',
    label: TIER_META.easy.label,
    clueRange: '38–42',
    maxMistakes: '4',
    maxHints: '3',
    techniques: 'Açık & Gizli Tekli',
    summary: 'Satır, sütun ve 3×3 kutu çapraz tarama alışkanlığı kazandırır.',
    color: TIER_META.easy.color,
    bg: TIER_META.easy.bg,
  },
  {
    tier: 'medium',
    levelsRange: 'Bölüm 6–9',
    label: TIER_META.medium.label,
    clueRange: '32–36',
    maxMistakes: '3',
    maxHints: '3',
    techniques: 'Gizli Tekli, Kilitli Adaylar',
    summary: 'Notlar (kalem işaretleri) önem kazanır; kutu-çizgi etkileşimleri başlar.',
    color: TIER_META.medium.color,
    bg: TIER_META.medium.bg,
  },
  {
    tier: 'hard',
    levelsRange: 'Bölüm 10–14',
    label: TIER_META.hard.label,
    clueRange: '28–31',
    maxMistakes: '3',
    maxHints: '2',
    techniques: 'Kilitli Adaylar, Açık & Gizli İkili',
    summary: 'Sadece tekliler yetmez; aday çiftleriyle eleme gerekir.',
    color: TIER_META.hard.color,
    bg: TIER_META.hard.bg,
  },
  {
    tier: 'expert',
    levelsRange: 'Bölüm 15–20',
    label: TIER_META.expert.label,
    clueRange: '24–27',
    maxMistakes: '3',
    maxHints: '2',
    techniques: 'Üçlü Eleme & X-Wing',
    summary: 'İki satır/sütun boyunca uzanan ileri örüntü tarama gerektirir.',
    color: TIER_META.expert.color,
    bg: TIER_META.expert.bg,
  },
  {
    tier: 'master',
    levelsRange: 'Bölüm 21+',
    label: TIER_META.master.label,
    clueRange: '21–24 (≥17)',
    maxMistakes: '2',
    maxHints: '1',
    techniques: 'Derin Aday Zincirleri',
    summary: 'Bölüm arttıkça mantık puanı eşiği sürekli yükselir; her tahta tek çözümlüdür.',
    color: TIER_META.master.color,
    bg: TIER_META.master.bg,
  },
];

export function compareTechniques(a: SudokuTechnique, b: SudokuTechnique): number {
  return TECHNIQUE_ORDER.indexOf(a) - TECHNIQUE_ORDER.indexOf(b);
}
