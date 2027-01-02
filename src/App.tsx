import { ArrowRight, LogOut } from 'lucide-react';
import { useState } from 'react';
import { ErrorBoundary } from './components/ErrorBoundary';
import { Footer } from './components/Footer';
import { HomePage } from './components/HomePage';
import { LibraryPage } from './components/LibraryPage';
import { Navbar, type AppRoute } from './components/Navbar';
import { ChessPage } from './components/chess/ChessPage';
import { Connect4Page } from './components/connect4/Connect4Page';
import { DrawGamePage } from './components/draw/DrawGamePage';
import { RoomLobby } from './components/rooms/RoomLobby';
import { SudokuPage } from './components/sudoku/SudokuPage';
import { WordGamePage } from './components/word-game/WordGamePage';
import {
  clearStoredActiveRoom,
  loadStoredActiveRoom,
  parseInitialRouteState,
  routeToUrl,
  setStoredActiveRoomInRoom,
  storeActiveRoom,
} from './lib/appRouting';
import { AuthProvider } from './lib/authContext';
import { forgetRoomToken } from './lib/guestSession';
import { leaveRoomApi, type RoomDoc } from './lib/roomApi';

export { clearStoredActiveRoom };

export function App() {
  const [initialState] = useState(() =>
    parseInitialRouteState(
      window.location.pathname,
      window.location.search,
      loadStoredActiveRoom(),
    ),
  );
  const [initialInvite, setInitialInvite] = useState(initialState.initialInvite);
  const [route, setRoute] = useState<AppRoute>(initialState.route);
  const [libraryQuery, setLibraryQuery] = useState('');
  const [activeGameId, setActiveGameId] = useState('word-game');
  const [activeRoom, setActiveRoom] = useState<RoomDoc | null>(null);
  const [activeInviteToken, setActiveInviteToken] = useState<string | null>(null);
  const [leavingActiveRoom, setLeavingActiveRoom] = useState(false);

  const handleNavigate = (nextRoute: AppRoute, searchQuery?: string) => {
    if (typeof searchQuery === 'string') {
      setLibraryQuery(searchQuery);
    } else if (nextRoute !== 'library') {
      setLibraryQuery('');
    }

    // "Hemen Başla" and game CTAs always go predictably to Rooms lobby;
    // returning to an existing active room is explicit via the Active Room bar.
    const resolvedRoute: AppRoute = nextRoute === 'word-game' ? 'rooms' : nextRoute;
    if (resolvedRoute === 'rooms') {
      setActiveGameId('word-game');
    }

    if (activeRoom) {
      setStoredActiveRoomInRoom(false);
    }
    window.history.replaceState({}, '', routeToUrl(resolvedRoute));
    setRoute(resolvedRoute);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleEnterRoom = (room: RoomDoc, inviteToken: string | null) => {
    setActiveRoom(room);
    setActiveInviteToken(inviteToken);
    setActiveGameId(room.gameId);
    setInitialInvite(null);
    storeActiveRoom(room.roomId, room.visibility === 'private' ? inviteToken : null, true);
    // Keep secret invite token out of the address bar (it stays in sessionStorage & copy button)
    window.history.replaceState({}, '', routeToUrl('word-game', room.roomId));
    setRoute('word-game');
  };

  const handleReturnToActiveRoom = () => {
    if (!activeRoom) return;
    setStoredActiveRoomInRoom(true);
    window.history.replaceState({}, '', routeToUrl('word-game', activeRoom.roomId));
    setRoute('word-game');
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleLeaveActiveRoomFromBanner = async () => {
    if (!activeRoom || leavingActiveRoom) return;
    const roomId = activeRoom.roomId;
    setLeavingActiveRoom(true);
    try {
      await leaveRoomApi(roomId);
    } catch {
      // still clear local state cleanly
    } finally {
      forgetRoomToken(roomId);
      setActiveRoom(null);
      setActiveInviteToken(null);
      clearStoredActiveRoom();
      setLeavingActiveRoom(false);
    }
  };

  const handleExitRoom = () => {
    setActiveRoom(null);
    setActiveInviteToken(null);
    clearStoredActiveRoom();
    window.history.replaceState({}, '', routeToUrl('rooms'));
    setRoute('rooms');
  };

  return (
    <ErrorBoundary>
      <AuthProvider>
        <div className="app-shell">
          <Navbar route={route} onNavigate={handleNavigate} />

          {activeRoom && route !== 'word-game' && (
            <div className="active-room-bar" role="region" aria-label="Aktif oda çubuğu">
              <div className="container active-room-bar-inner">
                <div className="active-room-bar-info">
                  <span className="status-dot" aria-hidden="true" />
                  <span>
                    Aktif odan devam ediyor:{' '}
                    <strong>{activeRoom.title}</strong>
                  </span>
                  <span
                    className={`badge ${activeRoom.status === 'waiting' ? 'badge-warm' : 'badge-live'}`}
                  >
                    {activeRoom.status === 'waiting' ? 'Bekliyor' : 'Oyunda'}
                  </span>
                </div>

                <div className="active-room-bar-actions">
                  <button
                    id="active-room-return-btn"
                    type="button"
                    className="btn btn-primary btn-sm"
                    onClick={handleReturnToActiveRoom}
                  >
                    Odaya Dön
                    <ArrowRight size={15} />
                  </button>
                  <button
                    id="active-room-leave-btn"
                    type="button"
                    className="btn btn-soft btn-sm"
                    disabled={leavingActiveRoom}
                    onClick={handleLeaveActiveRoomFromBanner}
                  >
                    <LogOut size={14} />
                    {leavingActiveRoom ? 'Ayrılınıyor...' : 'Odadan Ayrıl'}
                  </button>
                </div>
              </div>
            </div>
          )}

          {route === 'home' && <HomePage onNavigate={handleNavigate} />}
          {route === 'library' && (
            <LibraryPage initialQuery={libraryQuery} onNavigate={handleNavigate} />
          )}
          {route === 'rooms' && (
            <RoomLobby
              gameId={activeGameId}
              initialInvite={initialInvite}
              onClearInitialInvite={() => {
                setInitialInvite(null);
                clearStoredActiveRoom();
                window.history.replaceState({}, '', routeToUrl('rooms'));
              }}
              onEnterRoom={handleEnterRoom}
            />
          )}
          {route === 'word-game' && activeRoom && (
            <WordGamePage
              initialRoom={activeRoom}
              initialInviteToken={activeInviteToken}
              onExitToLobby={handleExitRoom}
            />
          )}
          {route === 'sudoku' && (
            <SudokuPage
              onExitToLibrary={() => handleNavigate('library')}
              onExitToHome={() => handleNavigate('home')}
            />
          )}
          {route === 'connect4' && (
            <Connect4Page
              onExitToLibrary={() => handleNavigate('library')}
              onExitToHome={() => handleNavigate('home')}
            />
          )}
          {route === 'chess' && (
            <ChessPage
              onExitToLibrary={() => handleNavigate('library')}
              onExitToHome={() => handleNavigate('home')}
            />
          )}
          {route === 'draw' && (
            <DrawGamePage
              initialInvite={initialInvite}
              onClearInitialInvite={() => {
                setInitialInvite(null);
                window.history.replaceState({}, '', routeToUrl('draw'));
              }}
              onExitToLibrary={() => handleNavigate('library')}
              onExitToHome={() => handleNavigate('home')}
            />
          )}

          <Footer onNavigate={handleNavigate} />
        </div>
      </AuthProvider>
    </ErrorBoundary>
  );
}

export default App;
