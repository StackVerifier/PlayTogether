import { useState } from 'react';
import { ErrorBoundary } from './components/ErrorBoundary';
import { Footer } from './components/Footer';
import { HomePage } from './components/HomePage';
import { LibraryPage } from './components/LibraryPage';
import { Navbar, type AppRoute } from './components/Navbar';
import { RoomLobby } from './components/rooms/RoomLobby';
import { SudokuPage } from './components/sudoku/SudokuPage';
import { WordGamePage } from './components/word-game/WordGamePage';
import { AuthProvider } from './lib/authContext';
import type { RoomDoc } from './lib/roomApi';

const ACTIVE_ROOM_STORAGE_KEY = 'playtogether_active_room';

export function clearStoredActiveRoom(): void {
  try {
    window.sessionStorage.removeItem(ACTIVE_ROOM_STORAGE_KEY);
  } catch {
    // ignore storage errors
  }
}

function storeActiveRoom(roomId: string, inviteToken: string | null): void {
  try {
    window.sessionStorage.setItem(
      ACTIVE_ROOM_STORAGE_KEY,
      JSON.stringify({ roomId, inviteToken }),
    );
  } catch {
    // ignore storage errors
  }
}

function readInitialInvite(): { roomId: string; inviteToken: string | null } | null {
  try {
    const params = new URLSearchParams(window.location.search);
    const roomId = params.get('room')?.trim();
    if (roomId) {
      return {
        roomId,
        inviteToken: params.get('invite')?.trim() || null,
      };
    }

    const raw = window.sessionStorage.getItem(ACTIVE_ROOM_STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as { roomId?: unknown; inviteToken?: unknown };
    if (typeof parsed.roomId === 'string' && parsed.roomId.trim()) {
      return {
        roomId: parsed.roomId.trim(),
        inviteToken: typeof parsed.inviteToken === 'string' ? parsed.inviteToken.trim() || null : null,
      };
    }
    return null;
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
    storeActiveRoom(room.roomId, room.visibility === 'private' ? inviteToken : null);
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
    clearStoredActiveRoom();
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
                clearStoredActiveRoom();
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
          {route === 'sudoku' && (
            <SudokuPage onExitToLibrary={() => handleNavigate('library')} />
          )}

          <Footer onNavigate={handleNavigate} />
        </div>
      </AuthProvider>
    </ErrorBoundary>
  );
}

export default App;
