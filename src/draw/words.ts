import type { Language } from '../game/types';
import type { DrawCategory, DrawDifficulty, DrawWordCategory, DrawWordOption } from './types';

type RawWordBank = Record<DrawWordCategory, Record<DrawDifficulty, string[]>>;

const TR_WORDS: RawWordBank = {
  animals: {
    easy: ['kedi', 'köpek', 'kuş', 'balık', 'tavşan', 'ördek', 'at', 'inek', 'fare', 'arı'],
    medium: ['fil', 'zürafa', 'penguen', 'kaplumbağa', 'kelebek', 'yunus', 'aslan', 'baykuş', 'kurbağa', 'yılan'],
    hard: ['bukalemun', 'ahtapot', 'flamingo', 'kirpi', 'kanguru', 'sincap', 'kunduz', 'denizatı', 'leylek', 'denizanası'],
  },
  objects: {
    easy: ['ev', 'araba', 'kitap', 'masa', 'saat', 'anahtar', 'kalem', 'bardak', 'kapı', 'gözlük'],
    medium: ['bisiklet', 'şemsiye', 'gitar', 'telefon', 'kamera', 'merdiven', 'çadır', 'roket', 'sandalye', 'mum'],
    hard: ['mikroskop', 'pusula', 'paraşüt', 'trambolin', 'akordeon', 'dürbün', 'helikopter', 'kum saati', 'daktilo', 'fener'],
  },
  food: {
    easy: ['elma', 'muz', 'ekmek', 'pasta', 'pizza', 'peynir', 'yumurta', 'havuç', 'çay', 'su'],
    medium: ['dondurma', 'hamburger', 'karpuz', 'çilek', 'patates', 'makarna', 'simit', 'ananas', 'limon', 'mantar'],
    hard: ['kruvasan', 'suşi', 'avokado', 'enginar', 'brokoli', 'mısır koçanı', 'pankek', 'waffle', 'nar', 'kestane'],
  },
  nature: {
    easy: ['güneş', 'ay', 'yıldız', 'ağaç', 'çiçek', 'bulut', 'dağ', 'deniz', 'yağmur', 'yaprak'],
    medium: ['gökkuşağı', 'şelale', 'volkan', 'ada', 'kaktüs', 'kar tanesi', 'yıldırım', 'çöl', 'orman', 'dalga'],
    hard: ['buzdağı', 'tornado', 'kuzey ışıkları', 'krater', 'mağara', 'mercan', 'palmiye', 'gün batımı', 'mantar bulutu', 'geyzer'],
  },
  actions: {
    easy: ['koşmak', 'uyumak', 'yüzmek', 'okumak', 'gülmek', 'yürümek', 'içmek', 'zıplamak', 'yazmak', 'dans'],
    medium: ['balık tutmak', 'kamp yapmak', 'kayak', 'bisiklete binmek', 'fotoğraf çekmek', 'yemek pişirmek', 'şarkı söylemek', 'fırçalamak', 'boyamak', 'ütü yapmak'],
    hard: ['dalgıçlık', 'ip atlamak', 'jonglörlük', 'kaykay', 'okçuluk', 'tırmanış', 'satranç oynamak', 'eskrim', 'kürek çekmek', 'paraşütle atlamak'],
  },
};

const EN_WORDS: RawWordBank = {
  animals: {
    easy: ['cat', 'dog', 'bird', 'fish', 'rabbit', 'duck', 'horse', 'cow', 'mouse', 'bee'],
    medium: ['elephant', 'giraffe', 'penguin', 'turtle', 'butterfly', 'dolphin', 'lion', 'owl', 'frog', 'snake'],
    hard: ['chameleon', 'octopus', 'flamingo', 'hedgehog', 'kangaroo', 'squirrel', 'beaver', 'seahorse', 'pelican', 'jellyfish'],
  },
  objects: {
    easy: ['house', 'car', 'book', 'table', 'clock', 'key', 'pencil', 'cup', 'door', 'glasses'],
    medium: ['bicycle', 'umbrella', 'guitar', 'phone', 'camera', 'ladder', 'tent', 'rocket', 'chair', 'candle'],
    hard: ['microscope', 'compass', 'parachute', 'trampoline', 'accordion', 'binoculars', 'helicopter', 'hourglass', 'typewriter', 'lighthouse'],
  },
  food: {
    easy: ['apple', 'banana', 'bread', 'cake', 'pizza', 'cheese', 'egg', 'carrot', 'tea', 'soup'],
    medium: ['ice cream', 'burger', 'watermelon', 'strawberry', 'fries', 'pasta', 'donut', 'pineapple', 'lemon', 'mushroom'],
    hard: ['croissant', 'sushi', 'avocado', 'artichoke', 'broccoli', 'popcorn', 'pancake', 'waffle', 'pretzel', 'coconut'],
  },
  nature: {
    easy: ['sun', 'moon', 'star', 'tree', 'flower', 'cloud', 'mountain', 'ocean', 'rain', 'leaf'],
    medium: ['rainbow', 'waterfall', 'volcano', 'island', 'cactus', 'snowflake', 'lightning', 'desert', 'forest', 'wave'],
    hard: ['iceberg', 'tornado', 'aurora', 'canyon', 'cave', 'coral', 'palm tree', 'sunset', 'geyser', 'meteor'],
  },
  actions: {
    easy: ['run', 'sleep', 'swim', 'read', 'laugh', 'walk', 'drink', 'jump', 'write', 'dance'],
    medium: ['fishing', 'camping', 'skiing', 'cycling', 'cooking', 'singing', 'painting', 'ironing', 'surfing', 'rowing'],
    hard: ['diving', 'juggling', 'skateboard', 'archery', 'climbing', 'fencing', 'bowling', 'golfing', 'skydiving', 'hiking'],
  },
};

const ALL_CATEGORIES: DrawWordCategory[] = ['animals', 'objects', 'food', 'nature', 'actions'];

export function parseCustomWords(raw: string | string[] | undefined): string[] {
  if (!raw) return [];
  const items = Array.isArray(raw) ? raw : raw.split(/[\n,;]+/);
  const seen = new Set<string>();
  const result: string[] = [];

  for (const entry of items) {
    const clean = entry.replace(/\s+/g, ' ').trim();
    if (clean.length < 2 || clean.length > 28) continue;
    const key = clean.toLocaleLowerCase('tr-TR');
    if (seen.has(key)) continue;
    seen.add(key);
    result.push(clean);
    if (result.length >= 80) break;
  }

  return result;
}

function getAllWordsForCategory(language: Language, category: DrawCategory): DrawWordOption[] {
  const bank = language === 'en' ? EN_WORDS : TR_WORDS;
  const cats = category === 'mixed' ? ALL_CATEGORIES : [category];
  const out: DrawWordOption[] = [];

  for (const cat of cats) {
    for (const diff of ['easy', 'medium', 'hard'] as const) {
      for (const word of bank[cat][diff]) {
        out.push({ word, difficulty: diff, category: cat });
      }
    }
  }
  return out;
}

export function pickWordChoices(
  language: Language,
  category: DrawCategory,
  usedWords: Set<string>,
  customWords?: string[],
  rng: () => number = Math.random,
): DrawWordOption[] {
  const pickRandom = <T,>(arr: T[]): T | null => {
    if (arr.length === 0) return null;
    const idx = Math.floor(rng() * arr.length);
    return arr[Math.max(0, Math.min(arr.length - 1, idx))] ?? null;
  };

  if (customWords && customWords.length >= 3) {
    const unusedCustom = customWords.filter((w) => !usedWords.has(w.toLocaleLowerCase('tr-TR')));
    const pool = unusedCustom.length >= 3 ? [...unusedCustom] : [...customWords];
    const picked: DrawWordOption[] = [];

    while (picked.length < 3 && pool.length > 0) {
      const idx = Math.floor(rng() * pool.length);
      const [word] = pool.splice(Math.max(0, Math.min(pool.length - 1, idx)), 1);
      if (word) {
        picked.push({ word, difficulty: 'medium', category: 'objects' });
      }
    }
    if (picked.length > 0) return picked;
  }

  const all = getAllWordsForCategory(language, category);
  const unused = all.filter((item) => !usedWords.has(item.word.toLocaleLowerCase('tr-TR')));
  const source = unused.length >= 3 ? unused : all;

  const chosen: DrawWordOption[] = [];
  const chosenKeys = new Set<string>();

  for (const diff of ['easy', 'medium', 'hard'] as const) {
    const tier = source.filter(
      (item) => item.difficulty === diff && !chosenKeys.has(item.word.toLocaleLowerCase('tr-TR')),
    );
    const pick = pickRandom(tier);
    if (pick) {
      chosen.push(pick);
      chosenKeys.add(pick.word.toLocaleLowerCase('tr-TR'));
    }
  }

  // Fallback fill if a tier ran out
  while (chosen.length < 3) {
    const remaining = source.filter(
      (item) => !chosenKeys.has(item.word.toLocaleLowerCase('tr-TR')),
    );
    const pick = pickRandom(remaining);
    if (!pick) break;
    chosen.push(pick);
    chosenKeys.add(pick.word.toLocaleLowerCase('tr-TR'));
  }

  return chosen;
}

export function pickSinglePrompt(language: Language, category: DrawCategory = 'mixed'): DrawWordOption {
  const choices = pickWordChoices(language, category, new Set());
  return choices[Math.floor(Math.random() * choices.length)] ?? {
    word: language === 'en' ? 'cat' : 'kedi',
    difficulty: 'easy',
    category: 'animals',
  };
}
