import { describe, expect, it } from 'vitest';
import { parseInitialRouteState, routeToUrl } from '../../lib/appRouting';

describe('appRouting (clean URLs, invite privacy & predictable navigation)', () => {
  it('maps routes to clean URLs and never leaks invite tokens into the address bar', () => {
    expect(routeToUrl('home')).toBe('/');
    expect(routeToUrl('library')).toBe('/library');
    expect(routeToUrl('rooms')).toBe('/rooms');
    expect(routeToUrl('sudoku')).toBe('/sudoku');
    expect(routeToUrl('connect4')).toBe('/connect4');
    expect(routeToUrl('chess')).toBe('/chess');
    expect(routeToUrl('draw')).toBe('/draw');
    expect(routeToUrl('draw', 'd_abc123')).toBe('/draw?room=d_abc123');
    expect(routeToUrl('draw', 'd_abc123')).not.toContain('invite=');
    expect(routeToUrl('word-game', 'r_abc123')).toBe('/?room=r_abc123');
    expect(routeToUrl('word-game', 'r_abc123')).not.toContain('invite=');
    expect(routeToUrl('word-game', null)).toBe('/rooms');
  });

  it('restores invite query links into Rooms lobby without losing private invite tokens', () => {
    const state = parseInitialRouteState('/', '?room=r_test1&invite=secretTok', null);
    expect(state).toEqual({
      route: 'rooms',
      initialInvite: { roomId: 'r_test1', inviteToken: 'secretTok' },
    });
  });

  it('restores /draw invite deep links directly into DrawGamePage', () => {
    const state = parseInitialRouteState('/draw', '?room=d_xyz&invite=drawSec', null);
    expect(state).toEqual({
      route: 'draw',
      initialInvite: { roomId: 'd_xyz', inviteToken: 'drawSec' },
    });
  });

  it('preserves stored inviteToken when reloading clean /?room=<id> URL for the same room', () => {
    const state = parseInitialRouteState('/', '?room=r_test1', {
      roomId: 'r_test1',
      inviteToken: 'storedSecret',
      inRoom: true,
    });
    expect(state).toEqual({
      route: 'rooms',
      initialInvite: { roomId: 'r_test1', inviteToken: 'storedSecret' },
    });
  });

  it('stays on /sudoku, /connect4, /chess, /draw, /library, /rooms, or / when user navigated out of an active room', () => {
    const storedAway = { roomId: 'r_test1', inviteToken: 'storedSecret', inRoom: false };
    expect(parseInitialRouteState('/sudoku', '', storedAway)).toEqual({
      route: 'sudoku',
      initialInvite: null,
    });
    expect(parseInitialRouteState('/connect4', '', storedAway)).toEqual({
      route: 'connect4',
      initialInvite: null,
    });
    expect(parseInitialRouteState('/chess', '', storedAway)).toEqual({
      route: 'chess',
      initialInvite: null,
    });
    expect(parseInitialRouteState('/draw', '', storedAway)).toEqual({
      route: 'draw',
      initialInvite: null,
    });
    expect(parseInitialRouteState('/library', '', storedAway)).toEqual({
      route: 'library',
      initialInvite: null,
    });
    expect(parseInitialRouteState('/rooms', '', storedAway)).toEqual({
      route: 'rooms',
      initialInvite: null,
    });
    expect(parseInitialRouteState('/', '', storedAway)).toEqual({
      route: 'home',
      initialInvite: null,
    });
  });

  it('auto-resumes stored room on / only when user was actively inside the room', () => {
    const storedIn = { roomId: 'r_test1', inviteToken: 'storedSecret', inRoom: true };
    expect(parseInitialRouteState('/', '', storedIn)).toEqual({
      route: 'rooms',
      initialInvite: { roomId: 'r_test1', inviteToken: 'storedSecret' },
    });
  });
});
