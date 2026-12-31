export type GameCategory = 'Tümü' | 'Kelime' | 'Strateji' | 'Bulmaca';

export interface GameCatalogItem {
  id: string;
  title: string;
  category: Exclude<GameCategory, 'Tümü'>;
  tagline: string;
  description: string;
  players: string;
  languages?: string;
  image: string;
  playable: boolean;
}

export const GAME_CATEGORIES: GameCategory[] = ['Tümü', 'Kelime', 'Strateji', 'Bulmaca'];

export const GAME_CATALOG: GameCatalogItem[] = [
  {
    id: 'word-game',
    title: 'Kelime Oyunu',
    category: 'Kelime',
    tagline: 'Kelime gücünü göster!',
    description:
      '2–4 oyunculu sıra tabanlı kelime rekabeti! Türkçe ve İngilizce sözlük desteği, kelime/harf çarpanları ve ayrı harf puan tablolarıyla oyna.',
    players: '2–4 Oyuncu',
    languages: 'Türkçe & English',
    image: '/images/card_word_game.jpg',
    playable: true,
  },
  {
    id: 'chess',
    title: 'Satranç',
    category: 'Strateji',
    tagline: 'Zekanı konuştur!',
    description:
      'Klasik tahta stratejisi. Açılışlarını planla, rakibinin hamlelerini öngör ve şah mat ile galibiyete ulaş.',
    players: '2 Oyuncu',
    image: '/images/card_chess.jpg',
    playable: false,
  },
  {
    id: 'connect4',
    title: '4 Taş',
    category: 'Strateji',
    tagline: 'Stratejini kur!',
    description:
      'Renkli taşları sırayla bırak, yatay, dikey veya çapraz olarak dört taşı aynı hizaya getiren ilk oyuncu ol.',
    players: '2 Oyuncu',
    image: '/images/card_connect4.jpg',
    playable: false,
  },
  {
    id: 'sudoku',
    title: 'Sudoku',
    category: 'Bulmaca',
    tagline: 'Mantığını zorla!',
    description:
      '9×9 ızgaradaki boş kareleri 1’den 9’a kadar rakamlarla satır, sütun ve blok tekrarı olmadan doldur.',
    players: '1–4 Oyuncu',
    image: '/images/card_sudoku.jpg',
    playable: false,
  },
];
