import { LETTER_TABLES } from './config';
import type { Language } from './types';

const TURKISH_LOWER_TO_UPPER: Record<string, string> = {
  i: 'İ',
  ı: 'I',
  ğ: 'Ğ',
  ş: 'Ş',
  ö: 'Ö',
  ü: 'Ü',
  ç: 'Ç',
};

const ALPHABET_SETS: Record<Language, Set<string>> = {
  tr: new Set(LETTER_TABLES.tr.filter((spec) => !spec.isBlank).map((spec) => spec.letter)),
  en: new Set(LETTER_TABLES.en.filter((spec) => !spec.isBlank).map((spec) => spec.letter)),
};

/**
 * Dil kurallarına göre kelime normalizasyonu yapar.
 * Özellikle Türkçede 'i' -> 'İ' ve 'ı' -> 'I' dönüşümünü locale bağımlı
 * tutarsızlıklardan kaçınmak için açıkça uygular.
 */
export function normalizeWord(input: string, language: Language): string {
  const trimmed = input.trim().normalize('NFC');
  if (!trimmed) return '';

  if (language === 'tr') {
    let result = '';
    for (const char of trimmed) {
      result += TURKISH_LOWER_TO_UPPER[char] ?? char.toUpperCase();
    }
    return result;
  }

  return trimmed.toUpperCase();
}

/**
 * Verilen kelimenin sadece seçili dilin alfabesindeki geçerli harflerden
 * oluşup oluşmadığını kontrol eder.
 */
export function isValidAlphabet(word: string, language: Language): boolean {
  const normalized = normalizeWord(word, language);
  if (!normalized) return false;
  const alphabet = ALPHABET_SETS[language];
  for (const char of normalized) {
    if (!alphabet.has(char)) {
      return false;
    }
  }
  return true;
}
