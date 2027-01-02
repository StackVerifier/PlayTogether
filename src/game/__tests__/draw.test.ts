import { afterEach, describe, expect, it } from 'vitest';
import { createDrawService } from '../../../server/drawService';
import { resolveEffectiveOps } from '../../draw/canvasEngine';
import {
  buildMaskedHint,
  evaluateGuess,
  normalizeGuessText,
  pickNextRevealIndex,
} from '../../draw/guessMatcher';
import {
  calculateDrawerIncrement,
  calculateGuesserPoints,
  getAutoTargetScore,
  getScoreScale,
  sanitizeMaxPlayers,
  sanitizeTargetScore,
} from '../../draw/scoring';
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

  it('selects balanced auto target scores by player count and sanitizes custom targets', () => {
    expect(getAutoTargetScore(2)).toBe(100);
    expect(getAutoTargetScore(3)).toBe(120);
    expect(getAutoTargetScore(4)).toBe(140);
    expect(getAutoTargetScore(6)).toBe(180);
    expect(getAutoTargetScore(8)).toBe(200);

    expect(sanitizeTargetScore(null)).toBeNull();
    expect(sanitizeTargetScore('')).toBeNull();
    expect(sanitizeTargetScore('auto')).toBeNull();
    expect(sanitizeTargetScore(130)).toBe(130);
    expect(sanitizeTargetScore(10)).toBe(40);
    expect(sanitizeTargetScore(5000)).toBe(1000);
  });

  it('scales guesser and drawer gains proportionally to target score and player count', () => {
    const scale130 = getScoreScale(130, 2);
    const firstFast130 = calculateGuesserPoints({
      remainingMs: 60_000,
      totalMs: 60_000,
      guessOrderIndex: 0,
      targetScore: 130,
      playerCount: 2,
    });
    const secondMid130 = calculateGuesserPoints({
      remainingMs: 30_000,
      totalMs: 60_000,
      guessOrderIndex: 1,
      targetScore: 130,
      playerCount: 2,
    });
    const thirdSlow130 = calculateGuesserPoints({
      remainingMs: 5_000,
      totalMs: 60_000,
      guessOrderIndex: 2,
      targetScore: 130,
      playerCount: 2,
    });

    expect(firstFast130).toBeLessThan(25);
    expect(firstFast130).toBeGreaterThan(secondMid130);
    expect(secondMid130).toBeGreaterThan(thirdSlow130);

    // Cumulative drawer points across all guessers matches maxDrawerPoints exactly
    let drawerTotal = 0;
    for (let k = 1; k <= 3; k += 1) {
      drawerTotal += calculateDrawerIncrement({
        guessedCount: k,
        totalGuessers: 3,
        targetScore: 130,
        playerCount: 4,
      });
    }
    expect(drawerTotal).toBe(getScoreScale(130, 4).maxDrawerPoints);

    // Higher target score scales rewards proportionally
    const gain60 = calculateGuesserPoints({
      remainingMs: 60_000,
      totalMs: 60_000,
      guessOrderIndex: 0,
      targetScore: 60,
      playerCount: 3,
    });
    const gain500 = calculateGuesserPoints({
      remainingMs: 60_000,
      totalMs: 60_000,
      guessOrderIndex: 0,
      targetScore: 500,
      playerCount: 3,
    });
    expect(gain500).toBeGreaterThan(gain60 * 5);
    expect(scale130.estimatedTurnsMin).toBeGreaterThanOrEqual(5);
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
    expect(room.targetScoreMode).toBe('auto');
    expect(room.effectiveTargetScore).toBe(100);
    expect(service.getRoomCount()).toBe(1);

    expect(() => service.joinRoom(p2, room.roomId, {})).toThrowError(/davet linki/i);
    expect(() => service.joinRoom(p2, room.roomId, { inviteToken: 'wrong' })).toThrowError(
      /davet linki/i,
    );

    const joined = service.joinRoom(p2, room.roomId, { inviteToken });
    expect(joined.room.players).toHaveLength(2);
    expect(joined.room.effectiveTargetScore).toBe(100);

    // Joining a 3rd player dynamically updates auto target score in lobby
    const joined3 = service.joinRoom(p3, room.roomId, { inviteToken });
    expect(joined3.room.effectiveTargetScore).toBe(120);

    service.leaveRoom(p3, room.roomId);
    service.leaveRoom(host, room.roomId);
    expect(service.getRoomCount()).toBe(1);
    const lastLeave = service.leaveRoom(p2, room.roomId);
    expect(lastLeave.deleted).toBe(true);
    expect(service.getRoomCount()).toBe(0);
  });

  it('runs full pick -> draw SSE -> scaled guess scoring -> close privacy -> replay -> kick flow', () => {
    const { room } = service.createRoom(host, {
      visibility: 'public',
      language: 'tr',
      targetScore: 130,
      customWords: ['elma', 'armut', 'kiraz'],
      drawDurationSec: 60,
    });
    expect(room.targetScoreMode).toBe('custom');
    expect(room.effectiveTargetScore).toBe(130);

    service.joinRoom(p2, room.roomId, {});
    service.joinRoom(p3, room.roomId, {});

    const p2Events: Array<{ event: string; data: unknown }> = [];
    const unsubP2 = service.subscribe(p2, room.roomId, (event, data) => {
      p2Events.push({ event, data });
    });

    // Start game: drawer (host) receives 3 word choices, guessers do not
    const startedHost = service.startGame(host, room.roomId);
    expect(startedHost.phase).toBe('picking');
    expect(startedHost.phaseDurationMs).toBe(5_000);
    expect(startedHost.wordChoices).toHaveLength(3);
    const p2ViewPicking = service.getSnapshot(p2, room.roomId).room;
    expect(p2ViewPicking.wordChoices).toBeNull();
    expect(p2ViewPicking.secretWord).toBeNull();

    const chosenWord = startedHost.wordChoices![0].word;

    // Pick word -> enters drawing phase
    const drawingHost = service.pickWord(host, room.roomId, 0);
    expect(drawingHost.phase).toBe('drawing');
    expect(drawingHost.phaseDurationMs).toBe(60_000);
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

    // Exact guess awards scaled points for targetScore=130 (never oversized 250+!)
    const exactP2 = service.submitGuess(p2, room.roomId, chosenWord, 'cid_exact_p2_12345');
    expect(exactP2.result).toBe('exact');
    const p2Score = exactP2.room.players.find((p) => p.uid === p2.uid)?.score ?? 0;
    expect(p2Score).toBeGreaterThanOrEqual(8);
    expect(p2Score).toBeLessThanOrEqual(22);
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

  it('ends the match with game-end once a player reaches the custom target score', async () => {
    const fast = createDrawService({ pickDurationMs: 2_000, roundEndDurationMs: 20 });
    try {
      const { room } = fast.createRoom(host, {
        visibility: 'public',
        language: 'tr',
        targetScore: 40,
        customWords: ['elma', 'armut', 'kiraz'],
        drawDurationSec: 60,
      });
      fast.joinRoom(p2, room.roomId, {});

      // Play turns until p2 or host crosses 40 points
      fast.startGame(host, room.roomId);
      for (let i = 0; i < 12; i += 1) {
        const snap = fast.getSnapshot(host, room.roomId).room;
        if (snap.phase === 'game-end') break;
        if (snap.phase === 'picking') {
          const drawer = snap.drawerUid === host.uid ? host : p2;
          const guesser = snap.drawerUid === host.uid ? p2 : host;
          const picked = fast.pickWord(drawer, room.roomId, 0);
          const word = picked.secretWord!;
          fast.submitGuess(guesser, room.roomId, word);
        }
        await new Promise((r) => setTimeout(r, 35));
      }

      const finalRoom = fast.getSnapshot(host, room.roomId).room;
      expect(finalRoom.phase).toBe('game-end');
      expect(Math.max(...finalRoom.players.map((p) => p.score))).toBeGreaterThanOrEqual(40);
    } finally {
      fast.destroyAllTimers();
    }
  });

  it('supports up to 30 players with sanitized maxPlayers, monotonic auto target scores, and exact drawer cap', () => {
    expect(sanitizeMaxPlayers(undefined)).toBe(6);
    expect(sanitizeMaxPlayers('')).toBe(6);
    expect(sanitizeMaxPlayers('bad')).toBe(6);
    expect(sanitizeMaxPlayers(1)).toBe(2);
    expect(sanitizeMaxPlayers(2)).toBe(2);
    expect(sanitizeMaxPlayers(30)).toBe(30);
    expect(sanitizeMaxPlayers(99)).toBe(30);

    expect(getAutoTargetScore(8)).toBe(200);
    expect(getAutoTargetScore(12)).toBe(260);
    expect(getAutoTargetScore(20)).toBe(340);
    expect(getAutoTargetScore(30)).toBe(420);

    // Strictly monotonic non-decreasing across 2..30
    for (let n = 3; n <= 30; n += 1) {
      expect(getAutoTargetScore(n)).toBeGreaterThanOrEqual(getAutoTargetScore(n - 1));
    }

    // In a 30-player room (29 guessers), cumulative drawer points must equal maxDrawerPoints exactly
    for (const targetScore of [420, 130]) {
      let total = 0;
      for (let k = 1; k <= 29; k += 1) {
        const inc = calculateDrawerIncrement({
          guessedCount: k,
          totalGuessers: 29,
          targetScore,
          playerCount: 30,
        });
        if (k === 1) expect(inc).toBeGreaterThanOrEqual(1);
        expect(inc).toBeGreaterThanOrEqual(0);
        total += inc;
      }
      expect(total).toBe(getScoreScale(targetScore, 30).maxDrawerPoints);
    }
  });

  it('allows 30 players to join a room, scales auto target to 420, and rejects the 31st player', () => {
    const { room } = service.createRoom(host, {
      visibility: 'public',
      language: 'tr',
      maxPlayers: 30,
    });
    expect(room.settings.maxPlayers).toBe(30);
    expect(room.effectiveTargetScore).toBe(100);

    for (let i = 2; i <= 30; i += 1) {
      const joined = service.joinRoom(
        { uid: `u_p${i}`, displayName: `Oyuncu ${i}` },
        room.roomId,
        {},
      );
      expect(joined.room.players).toHaveLength(i);
    }

    const fullSnap = service.getSnapshot(host, room.roomId).room;
    expect(fullSnap.players).toHaveLength(30);
    expect(fullSnap.effectiveTargetScore).toBe(420);

    expect(() =>
      service.joinRoom({ uid: 'u_p31', displayName: 'Oyuncu 31' }, room.roomId, {}),
    ).toThrowError(/dolu/i);
  });
});
