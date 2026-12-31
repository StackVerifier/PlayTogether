import { describe, expect, it } from 'vitest';
import { isValidAlphabet, normalizeWord } from '../normalize';

describe('normalizeWord & isValidAlphabet', () => {
  it('converts Turkish lowercase i to İ and ı to I accurately', () => {
    expect(normalizeWord('iyi', 'tr')).toBe('İYİ');
    expect(normalizeWord('ışık', 'tr')).toBe('IŞIK');
    expect(normalizeWord('keyif', 'tr')).toBe('KEYİF');
    expect(normalizeWord('çağdaş', 'tr')).toBe('ÇAĞDAŞ');
    expect(normalizeWord('özgür', 'tr')).toBe('ÖZGÜR');
    expect(normalizeWord('  yıldız  ', 'tr')).toBe('YILDIZ');
  });

  it('converts English lowercase words to uppercase', () => {
    expect(normalizeWord('play', 'en')).toBe('PLAY');
    expect(normalizeWord('  quiz ', 'en')).toBe('QUIZ');
    expect(normalizeWord('score', 'en')).toBe('SCORE');
  });

  it('returns empty string for blank inputs', () => {
    expect(normalizeWord('   ', 'tr')).toBe('');
    expect(normalizeWord('', 'en')).toBe('');
  });

  it('validates characters strictly per language alphabet', () => {
    expect(isValidAlphabet('KEYİF', 'tr')).toBe(true);
    expect(isValidAlphabet('ĞÜŞİÖÇ', 'tr')).toBe(true);
    expect(isValidAlphabet('WORD', 'tr')).toBe(false); // W is not in Turkish alphabet
    expect(isValidAlphabet('QUIZ', 'tr')).toBe(false); // Q is not in Turkish alphabet

    expect(isValidAlphabet('WORD', 'en')).toBe(true);
    expect(isValidAlphabet('QUIZ', 'en')).toBe(true);
    expect(isValidAlphabet('KEYİF', 'en')).toBe(false); // İ is not in English alphabet
    expect(isValidAlphabet('ÇAĞ', 'en')).toBe(false);
    expect(isValidAlphabet('AB12', 'en')).toBe(false);
  });
});
