import { useState } from 'react';
import { ErrorBoundary } from './components/ErrorBoundary';
import { Footer } from './components/Footer';
import { HomePage } from './components/HomePage';
import { LibraryPage } from './components/LibraryPage';
import { Navbar, type AppRoute } from './components/Navbar';
import { RoomLobby } from './components/rooms/RoomLobby';
import { WordGamePage } from './components/word-game/WordGamePage';
import { AuthProvider } from './lib/authContext';
import type { RoomDoc } from './lib/roomApi';

function readInitialInvite(): { roomId: string; inviteToken: string | null } | null {
  try {
    const params = new URLSearchParams(window.location.search);
    const roomId = params.get('room')?.trim();
    if (!roomId) return null;
    return {
      roomId,
      inviteToken: params.get('invite')?.trim() || null,
    };
  } catch {
    return null;
  }
}

export function App() {
  const [initialInvite, setInitialInvite] = useState(readInitialInvite);
  const [route, setRoute] = useState<AppRoute>(() => (initialInvite ? 'rooms' : 'home'));
  const [libraryQuery, setLibraryQuery] = useState('');
  const [activeGameId, setActiveGameId] = useState('word-game');
  const [activeRoom, setActiveRoom] = useState<RoomDoc | null>(null);
  const [activeInviteToken, setActiveInviteToken] = useState<string | null>(null);

  const handleNavigate = (nextRoute: AppRoute, searchQuery?: string) => {
    if (typeof searchQuery === 'string') {
      setLibraryQuery(searchQuery);
    } else if (nextRoute !== 'library') {
      setLibraryQuery('');
    }
    if (nextRoute === 'word-game' && !activeRoom) {
      setActiveGameId('word-game');
      setRoute('rooms');
    } else {
      setRoute(nextRoute);
    }
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleEnterRoom = (room: RoomDoc, inviteToken: string | null) => {
    setActiveRoom(room);
    setActiveInviteToken(inviteToken);
    setActiveGameId(room.gameId);
    // Keep URL shareable without leaking invite token in history unnecessarily after joining
    const nextUrl =
      room.visibility === 'private' && inviteToken
        ? `/?room=${encodeURIComponent(room.roomId)}&invite=${encodeURIComponent(inviteToken)}`
        : `/?room=${encodeURIComponent(room.roomId)}`;
    window.history.replaceState({}, '', nextUrl);
    setRoute('word-game');
  };

  const handleExitRoom = () => {
    setActiveRoom(null);
    setActiveInviteToken(null);
    window.history.replaceState({}, '', '/');
    setRoute('rooms');
  };

  return (
    <ErrorBoundary>
      <AuthProvider>
        <div className="app-shell">
          <Navbar route={route} onNavigate={handleNavigate} />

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
                window.history.replaceState({}, '', '/');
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

          <Footer onNavigate={handleNavigate} />
        </div>
      </AuthProvider>
    </ErrorBoundary>
  );
}

export default App;
