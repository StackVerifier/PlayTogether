import { ENGLISH_SAMPLE_WORDS } from './dictionaries/en';
import { TURKISH_SAMPLE_WORDS } from './dictionaries/tr';
import { isValidAlphabet, normalizeWord } from './normalize';
import type { Language } from './types';

export interface WordDictionary {
  readonly language: Language;
  readonly size: number;
  has(word: string): boolean;
  getSampleWords(limit?: number): string[];
}

const BASE_WORD_LISTS: Record<Language, string[]> = {
  tr: TURKISH_SAMPLE_WORDS,
  en: ENGLISH_SAMPLE_WORDS,
};

const EXAMPLE_SHOWCASE: Record<Language, string[]> = {
  tr: ['OYUN', 'KEYİF', 'KELİME', 'PUAN', 'TAŞ', 'SIRA', 'YILDIZ', 'RENK', 'BİLİM', 'MUTLU'],
  en: ['PLAY', 'WORD', 'GAME', 'SCORE', 'TILE', 'STAR', 'FUN', 'BOARD', 'QUIZ', 'PRIZE'],
};

/**
 * Dil bazlı, normalize edilmiş Set tabanlı sözlük oluşturur.
 * İsteğe bağlı olarak özel kelimeler (`customWords`) eklenebilir; bu sayede
 * birim testlerde deterministik sözlükler veya üretimde harici kaynaklar kullanılabilir.
 */
export function createDictionary(language: Language, customWords?: string[]): WordDictionary {
  const words = new Set<string>();
  const source = [...BASE_WORD_LISTS[language], ...(customWords ?? [])];

  for (const raw of source) {
    const normalized = normalizeWord(raw, language);
    if (normalized.length >= 2 && isValidAlphabet(normalized, language)) {
      words.add(normalized);
    }
  }

  return {
    language,
    get size() {
      return words.size;
    },
    has(word: string): boolean {
      const normalized = normalizeWord(word, language);
      if (normalized.length < 2) return false;
      if (!isValidAlphabet(normalized, language)) return false;
      return words.has(normalized);
    },
    getSampleWords(limit = 8): string[] {
      return EXAMPLE_SHOWCASE[language].slice(0, limit);
    },
  };
}

const dictionaryCache: Partial<Record<Language, WordDictionary>> = {};

export function getDefaultDictionary(language: Language): WordDictionary {
  if (!dictionaryCache[language]) {
    dictionaryCache[language] = createDictionary(language);
  }
  return dictionaryCache[language]!;
}
