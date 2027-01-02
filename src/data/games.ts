export type GameCategory = 'Tümü' | 'Kelime' | 'Çizim' | 'Strateji' | 'Bulmaca';
export type GameIconKey = 'word' | 'draw' | 'chess' | 'connect4' | 'sudoku';

export interface GameCatalogItem {
  id: string;
  title: string;
  category: Exclude<GameCategory, 'Tümü'>;
  tagline: string;
  description: string;
  players: string;
  languages?: string;
  image: string;
  icon: GameIconKey;
  iconBg: string;
  iconColor: string;
  playable: boolean;
}

export const GAME_CATEGORIES: GameCategory[] = ['Tümü', 'Kelime', 'Çizim', 'Strateji', 'Bulmaca'];

export const GAME_CATALOG: GameCatalogItem[] = [
  {
    id: 'word-game',
    title: 'Kelime Oyunu',
    category: 'Kelime',
    tagline: 'Kelime gücünü göster!',
    description:
      '2–4 oyunculu sıra tabanlı kelime rekabeti. Türkçe ve İngilizce sözlük desteği, 15×15 çarpanlı tahta ve ayrı harf puan tabloları.',
    players: '2–4 Oyuncu',
    languages: 'Türkçe & English',
    image: '/images/card_word_game.jpg',
    icon: 'word',
    iconBg: '#E3F1EC',
    iconColor: '#1E5B4C',
    playable: true,
  },
  {
    id: 'draw-guess',
    title: 'Çiz & Tahmin',
    category: 'Çizim',
    tagline: 'Çiz, tahmin et, yarış!',
    description:
      'Gartic tarzı gerçek zamanlı çizim oyunu. Türkçe karakter toleranslı tahmin, kova/geri al araçları, özel kelime paketi ve tek ekran mobil deneyim.',
    players: '2–30 Oyuncu • Canlı & Pratik',
    languages: 'Türkçe & English',
    image: '/images/card_draw.jpg',
    icon: 'draw',
    iconBg: '#FDF0E4',
    iconColor: '#B55B24',
    playable: true,
  },
  {
    id: 'chess',
    title: 'Satranç',
    category: 'Strateji',
    tagline: 'Zekanı konuştur!',
    description:
      'FIDE kurallarına tam uyumlu klasik satranç. YZ’ye karşı 2 rehberli öğrenme maçı, 4 seviyeli yapay zekâ, aynı cihazda 2 oyuncu ve 8 taktik bulmaca.',
    players: '1–2 Oyuncu • YZ & Bulmaca',
    image: '/images/card_chess.jpg',
    icon: 'chess',
    iconBg: '#ECEAF9',
    iconColor: '#352F7C',
    playable: true,
  },
  {
    id: 'connect4',
    title: '4 Taş',
    category: 'Strateji',
    tagline: 'Stratejini kur!',
    description:
      '4 seviyeli Negamax yapay zekâ, aynı cihazda 2 oyuncu, PopOut modu, 8 taktik bulmaca ve 3 tahta temasıyla klasik 7×6 4 Taş deneyimi.',
    players: '1–2 Oyuncu • YZ & Bulmaca',
    image: '/images/card_connect4.jpg',
    icon: 'connect4',
    iconBg: '#F9E6E9',
    iconColor: '#9F3948',
    playable: true,
  },
  {
    id: 'sudoku',
    title: 'Sudoku',
    category: 'Bulmaca',
    tagline: 'Mantığını zorla!',
    description:
      'Bölüm geçtikçe zorluğu sürekli artan klasik 9×9 Sudoku. Tek çözümlü bulmacalar, notlar modu, mantık puanı ve açıklamalı ipuçları.',
    players: 'Tek Oyunculu • Bölümlü',
    image: '/images/card_sudoku.jpg',
    icon: 'sudoku',
    iconBg: '#E4EEF6',
    iconColor: '#305D82',
    playable: true,
  },
];
