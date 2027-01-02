import { afterEach, describe, expect, it } from 'vitest';
import { createDrawService } from '../../../server/drawService';
import { resolveEffectiveOps } from '../../draw/canvasEngine';
import {
  buildMaskedHint,
  evaluateGuess,
  normalizeGuessText,
  pickNextRevealIndex,
} from '../../draw/guessMatcher';
import { calculateDrawerIncrement, calculateGuesserPoints } from '../../draw/scoring';
import type { DrawOp } from '../../draw/types';
import { parseCustomWords, pickWordChoices } from '../../draw/words';

describe('Çiz & Tahmin engine (guessMatcher, scoring, words, canvasEngine)', () => {
  it('normalizes Turkish diacritics and classifies exact, close, and miss guesses', () => {
    expect(normalizeGuessText('İSTANBUL', 'tr')).toBe('istanbul');
    expect(normalizeGuessText('  Köpek! ', 'tr')).toBe('kopek');

    expect(evaluateGuess('kopek', 'köpek', 'tr')).toBe('exact');
    expect(evaluateGuess('AĞAÇ', 'ağaç', 'tr')).toBe('exact');
    expect(evaluateGuess('kpek', 'köpek', 'tr')).toBe('close');
    expect(evaluateGuess('kaplumba', 'kaplumbağa', 'tr')).toBe('close');
    expect(evaluateGuess('araba', 'köpek', 'tr')).toBe('miss');
  });

  it('builds masked hints and caps progressive reveals at 40%', () => {
    expect(buildMaskedHint('kedi', [])).toBe('_ _ _ _');
    expect(buildMaskedHint('kedi', [0, 3])).toBe('K _ _ İ');

    const revealed: number[] = [];
    for (let i = 0; i < 10; i += 1) {
      const idx = pickNextRevealIndex('kaplumbağa', revealed, () => 0.2);
      if (idx === null) break;
      revealed.push(idx);
    }
    expect(revealed.length).toBeLessThanOrEqual(4);
    expect(revealed.length).toBeGreaterThanOrEqual(1);
  });

  it('scores faster guessers higher and rewards drawer completion', () => {
    const firstFast = calculateGuesserPoints(60_000, 60_000, 0);
    const secondMid = calculateGuesserPoints(30_000, 60_000, 1);
    const thirdSlow = calculateGuesserPoints(5_000, 60_000, 2);

    expect(firstFast).toBeGreaterThan(secondMid);
    expect(secondMid).toBeGreaterThan(thirdSlow);
    expect(calculateDrawerIncrement(1, 3)).toBe(35);
    expect(calculateDrawerIncrement(3, 3)).toBe(70);
  });

  it('generates 3 diverse choices from TR/EN banks and parses custom words', () => {
    const trChoices = pickWordChoices('tr', 'mixed', new Set());
    expect(trChoices).toHaveLength(3);
    expect(new Set(trChoices.map((c) => c.word)).size).toBe(3);

    const enChoices = pickWordChoices('en', 'animals', new Set());
    expect(enChoices).toHaveLength(3);

    const custom = parseCustomWords('kedi, KEDİ\n çaydanlık ; x ; bisiklet');
    expect(custom).toEqual(['kedi', 'çaydanlık', 'bisiklet']);
  });

  it('resolves streaming stroke chunks, undo, redo, and clear accurately', () => {
    const ops: DrawOp[] = [
      { kind: 'stroke', id: 's1', tool: 'pen', color: '#000000', widthNorm: 0.01, points: [0.1, 0.1] },
      { kind: 'stroke', id: 's1', tool: 'pen', color: '#000000', widthNorm: 0.01, points: [0.2, 0.2] },
      { kind: 'fill', id: 'f1', color: '#ff0000', x: 0.5, y: 0.5 },
      { kind: 'undo' },
    ];
    const afterUndo = resolveEffectiveOps(ops);
    expect(afterUndo).toHaveLength(1);
    expect(afterUndo[0].kind === 'stroke' && afterUndo[0].points).toEqual([0.1, 0.1, 0.2, 0.2]);

    const afterRedo = resolveEffectiveOps([...ops, { kind: 'redo' }]);
    expect(afterRedo).toHaveLength(2);

    const afterClear = resolveEffectiveOps([...ops, { kind: 'clear' }]);
    expect(afterClear).toHaveLength(0);
  });
});

describe('server/drawService real-time room lifecycle & anti-cheat', () => {
  let service = createDrawService({ pickDurationMs: 5_000, roundEndDurationMs: 5_000 });

  afterEach(() => {
    service.destroyAllTimers();
    service = createDrawService({ pickDurationMs: 5_000, roundEndDurationMs: 5_000 });
  });

  const host = { uid: 'u_host', displayName: 'Ayşe' };
  const p2 = { uid: 'u_p2', displayName: 'Mehmet' };
  const p3 = { uid: 'u_p3', displayName: 'Zeynep' };

  it('protects private rooms with invite tokens and deletes empty rooms completely', () => {
    const { room, inviteToken } = service.createRoom(host, {
      visibility: 'private',
      language: 'tr',
      maxPlayers: 4,
    });
    expect(inviteToken).toBeTruthy();
    expect(service.getRoomCount()).toBe(1);

    expect(() => service.joinRoom(p2, room.roomId, {})).toThrowError(/davet linki/i);
    expect(() => service.joinRoom(p2, room.roomId, { inviteToken: 'wrong' })).toThrowError(
      /davet linki/i,
    );

    const joined = service.joinRoom(p2, room.roomId, { inviteToken });
    expect(joined.room.players).toHaveLength(2);

    service.leaveRoom(host, room.roomId);
    expect(service.getRoomCount()).toBe(1);
    const lastLeave = service.leaveRoom(p2, room.roomId);
    expect(lastLeave.deleted).toBe(true);
    expect(service.getRoomCount()).toBe(0);
  });

  it('runs full pick -> draw SSE -> close guess privacy -> exact guess -> replay -> kick flow', () => {
    const { room } = service.createRoom(host, {
      visibility: 'public',
      language: 'tr',
      customWords: ['elma', 'armut', 'kiraz'],
      drawDurationSec: 60,
    });
    service.joinRoom(p2, room.roomId, {});
    service.joinRoom(p3, room.roomId, {});

    const p2Events: Array<{ event: string; data: unknown }> = [];
    const unsubP2 = service.subscribe(p2, room.roomId, (event, data) => {
      p2Events.push({ event, data });
    });

    // Start game: drawer (host) receives 3 word choices, guessers do not
    const startedHost = service.startGame(host, room.roomId);
    expect(startedHost.phase).toBe('picking');
    expect(startedHost.wordChoices).toHaveLength(3);
    const p2ViewPicking = service.getSnapshot(p2, room.roomId).room;
    expect(p2ViewPicking.wordChoices).toBeNull();
    expect(p2ViewPicking.secretWord).toBeNull();

    const chosenWord = startedHost.wordChoices![0].word;

    // Pick word -> enters drawing phase
    const drawingHost = service.pickWord(host, room.roomId, 0);
    expect(drawingHost.phase).toBe('drawing');
    expect(drawingHost.secretWord).toBe(chosenWord);
    expect(service.getSnapshot(p2, room.roomId).room.secretWord).toBeNull();

    // Only drawer can push strokes
    expect(() =>
      service.pushDrawOps(p2, room.roomId, [
        { kind: 'stroke', id: 'bad', tool: 'pen', color: '#000000', widthNorm: 0.01, points: [0.1, 0.1, 0.2, 0.2] },
      ]),
    ).toThrowError(/çizer/i);

    service.pushDrawOps(host, room.roomId, [
      { kind: 'stroke', id: 's1', tool: 'pen', color: '#112233', widthNorm: 0.012, points: [0.2, 0.3, 0.4, 0.5] },
    ]);
    expect(p2Events.some((e) => e.event === 'draw-ops')).toBe(true);

    // Reconnect snapshot replays drawOps
    expect(service.getSnapshot(p3, room.roomId).drawOps.length).toBeGreaterThanOrEqual(1);

    // Drawer cannot submit guesses
    expect(() => service.submitGuess(host, room.roomId, chosenWord)).toThrowError(/Çizerken/i);

    // Close guess stays private (never leaked to public feed)
    const closeWord = chosenWord.slice(0, -1); // 1 char missing -> Levenshtein 1
    const closeRes = service.submitGuess(p2, room.roomId, closeWord, 'cid_close_12345');
    expect(closeRes.result).toBe('close');
    expect(closeRes.room.feed.some((f) => f.text === closeWord)).toBe(false);

    // Exact guess awards points without spoiling word in public feed
    const exactP2 = service.submitGuess(p2, room.roomId, chosenWord, 'cid_exact_p2_12345');
    expect(exactP2.result).toBe('exact');
    expect(exactP2.room.players.find((p) => p.uid === p2.uid)?.score).toBeGreaterThan(100);
    expect(
      service.getSnapshot(p3, room.roomId).room.feed.some((f) =>
        f.text.toLocaleLowerCase('tr-TR').includes(chosenWord.toLocaleLowerCase('tr-TR')),
      ),
    ).toBe(false);

    // Spoiler-protected chat from p2 is hidden from p3 while p3 hasn't guessed yet
    service.submitGuess(p2, room.roomId, 'çok güzel çizdin elmayı');
    expect(
      service.getSnapshot(p3, room.roomId).room.feed.some((f) => f.text.includes('elmayı')),
    ).toBe(false);
    expect(
      service.getSnapshot(host, room.roomId).room.feed.some((f) => f.text.includes('elmayı')),
    ).toBe(true);

    // Last guesser solves -> round ends immediately
    const exactP3 = service.submitGuess(p3, room.roomId, chosenWord);
    expect(exactP3.room.phase).toBe('round-end');
    expect(exactP3.room.lastRoundWord).toBe(chosenWord);

    // Non-host cannot kick; host can kick
    expect(() => service.kickPlayer(p2, room.roomId, p3.uid)).toThrowError(/oda sahibi/i);
    const afterKick = service.kickPlayer(host, room.roomId, p3.uid);
    expect(afterKick.players.some((p) => p.uid === p3.uid)).toBe(false);

    unsubP2();
  });
});
