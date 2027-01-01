import {
  GoogleAuthProvider,
  onAuthStateChanged,
  signInWithPopup,
  signOut,
  type User,
} from 'firebase/auth';
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from 'react';
import type { GuestSessionResponse } from '../shared/roomContracts';
import { auth } from './firebase';
import {
  clearCachedGuestSession,
  ensureGuestSession,
  loadCachedGuestSession,
} from './guestSession';

export interface PlayerIdentity {
  uid: string;
  displayName: string;
  isGuest: boolean;
  photoURL: string | null;
}

interface AuthContextValue {
  user: PlayerIdentity | null;
  firebaseUser: User | null;
  loading: boolean;
  authError: string | null;
  showBrowserFallback: boolean;
  signInWithGoogle: () => Promise<PlayerIdentity | null>;
  ensureSignedIn: (preferredDisplayName?: string) => Promise<PlayerIdentity | null>;
  logout: () => Promise<void>;
  clearAuthError: () => void;
}

const AuthContext = createContext<AuthContextValue | null>(null);

const FALLBACK_CODES = new Set([
  'auth/popup-blocked',
  'auth/popup-closed-by-user',
  'auth/cancelled-popup-request',
  'auth/unauthorized-domain',
]);

function toGoogleIdentity(fbUser: User): PlayerIdentity {
  return {
    uid: fbUser.uid,
    displayName: fbUser.displayName?.trim() || 'Oyuncu',
    isGuest: false,
    photoURL: fbUser.photoURL ?? null,
  };
}

function toGuestIdentity(session: GuestSessionResponse): PlayerIdentity {
  return {
    uid: session.uid,
    displayName: session.displayName,
    isGuest: true,
    photoURL: null,
  };
}

export function AuthProvider({ children }: { children: ReactNode }) {
  const [firebaseUser, setFirebaseUser] = useState<User | null>(null);
  const [guestSession, setGuestSession] = useState<GuestSessionResponse | null>(() =>
    loadCachedGuestSession(),
  );
  const [loading, setLoading] = useState(true);
  const [authError, setAuthError] = useState<string | null>(null);
  const [showBrowserFallback, setShowBrowserFallback] = useState(false);

  useEffect(() => {
    const standaloneUrl = new URL(window.location.href);
    if (standaloneUrl.hostname === '127.0.0.1') {
      standaloneUrl.hostname = 'localhost';
      window.location.replace(standaloneUrl.toString());
      return;
    }

    const unsub = onAuthStateChanged(auth, (nextUser) => {
      setFirebaseUser(nextUser);
      setLoading(false);
    });
    return () => unsub();
  }, []);

  const user = useMemo<PlayerIdentity | null>(() => {
    if (firebaseUser) return toGoogleIdentity(firebaseUser);
    if (guestSession) return toGuestIdentity(guestSession);
    return null;
  }, [firebaseUser, guestSession]);

  const signInWithGoogle = useCallback(async (): Promise<PlayerIdentity | null> => {
    setAuthError(null);
    setShowBrowserFallback(false);

    const standaloneUrl = new URL(window.location.href);
    if (standaloneUrl.hostname === '127.0.0.1') {
      standaloneUrl.hostname = 'localhost';
      window.location.replace(standaloneUrl.toString());
      return null;
    }

    const isEmbedded = typeof window !== 'undefined' && window.self !== window.top;
    try {
      const result = await signInWithPopup(auth, new GoogleAuthProvider());
      return toGoogleIdentity(result.user);
    } catch (err: unknown) {
      const code = (err as { code?: string })?.code ?? '';
      if (isEmbedded || FALLBACK_CODES.has(code)) {
        setShowBrowserFallback(true);
        setAuthError(
          code === 'auth/unauthorized-domain'
            ? 'Bu alan adında Google girişi kapalı; misafir olarak giriş yapmadan oynayabilirsin.'
            : 'Giriş penceresi engellendi. Misafir olarak giriş yapmadan hemen oynayabilirsin.',
        );
      } else {
        setAuthError('Google ile giriş yapılamadı. Misafir olarak devam edebilirsin.');
      }
      return null;
    }
  }, []);

  // Zero-friction: never opens a Google popup; uses Firebase user if already signed in, else cached guest session
  const ensureSignedIn = useCallback(
    async (preferredDisplayName?: string): Promise<PlayerIdentity | null> => {
      setAuthError(null);
      if (auth.currentUser) {
        return toGoogleIdentity(auth.currentUser);
      }
      const session = await ensureGuestSession(preferredDisplayName);
      setGuestSession(session);
      return toGuestIdentity(session);
    },
    [],
  );

  const logout = useCallback(async () => {
    setAuthError(null);
    if (auth.currentUser) {
      await signOut(auth);
      return;
    }
    clearCachedGuestSession();
    setGuestSession(null);
  }, []);

  const clearAuthError = useCallback(() => {
    setAuthError(null);
    setShowBrowserFallback(false);
  }, []);

  return (
    <AuthContext.Provider
      value={{
        user,
        firebaseUser,
        loading,
        authError,
        showBrowserFallback,
        signInWithGoogle,
        ensureSignedIn,
        logout,
        clearAuthError,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) {
    throw new Error('useAuth must be used inside AuthProvider');
  }
  return ctx;
}
