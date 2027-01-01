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
import {
  isValidPlayerName,
  loadPlayerProfile,
  normalizePlayerName,
  savePlayerProfile,
  type PlayerProfile,
} from './playerProfile';

export interface PlayerIdentity {
  uid: string;
  displayName: string;
  isGuest: boolean;
  photoURL: string | null;
}

interface AuthContextValue {
  user: PlayerIdentity | null;
  firebaseUser: User | null;
  profile: PlayerProfile;
  loading: boolean;
  authError: string | null;
  showBrowserFallback: boolean;
  signInWithGoogle: () => Promise<PlayerIdentity | null>;
  ensureSignedIn: (
    preferredDisplayName?: string,
    profileOverride?: { avatar?: string; color?: string },
  ) => Promise<PlayerIdentity | null>;
  updateProfile: (input: {
    displayName: string;
    avatar: string;
    color: string;
  }) => Promise<PlayerProfile>;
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

function toGoogleIdentity(fbUser: User, profile: PlayerProfile): PlayerIdentity {
  return {
    uid: fbUser.uid,
    displayName: profile.configured
      ? profile.displayName
      : fbUser.displayName?.trim() || profile.displayName || 'Oyuncu',
    isGuest: false,
    photoURL: fbUser.photoURL ?? null,
  };
}

function toGuestIdentity(session: GuestSessionResponse, profile: PlayerProfile): PlayerIdentity {
  return {
    uid: session.uid,
    displayName: profile.configured ? profile.displayName : session.displayName,
    isGuest: true,
    photoURL: null,
  };
}

export function AuthProvider({ children }: { children: ReactNode }) {
  const [firebaseUser, setFirebaseUser] = useState<User | null>(null);
  const [guestSession, setGuestSession] = useState<GuestSessionResponse | null>(() =>
    loadCachedGuestSession(),
  );
  const [profile, setProfile] = useState<PlayerProfile>(() => loadPlayerProfile());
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
      if (nextUser?.displayName) {
        const cleanGoogle = normalizePlayerName(nextUser.displayName);
        if (isValidPlayerName(cleanGoogle)) {
          setProfile((prev) =>
            prev.configured || prev.displayName
              ? prev
              : { ...prev, displayName: cleanGoogle },
          );
        }
      }
      setLoading(false);
    });
    return () => unsub();
  }, []);

  const user = useMemo<PlayerIdentity | null>(() => {
    if (firebaseUser) return toGoogleIdentity(firebaseUser, profile);
    if (guestSession) return toGuestIdentity(guestSession, profile);
    return null;
  }, [firebaseUser, guestSession, profile]);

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
      return toGoogleIdentity(result.user, profile);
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
  }, [profile]);

  // Zero-friction: never opens a Google popup; uses Firebase user if already signed in, else cached guest session
  const ensureSignedIn = useCallback(
    async (
      preferredDisplayName?: string,
      profileOverride?: { avatar?: string; color?: string },
    ): Promise<PlayerIdentity | null> => {
      setAuthError(null);
      const effectiveName =
        preferredDisplayName?.trim() || (profile.configured ? profile.displayName : undefined);
      const effectiveProfile = {
        avatar: profileOverride?.avatar ?? profile.avatar,
        color: profileOverride?.color ?? profile.color,
      };
      if (auth.currentUser) {
        return toGoogleIdentity(auth.currentUser, profile);
      }
      const session = await ensureGuestSession(effectiveName, undefined, effectiveProfile);
      setGuestSession(session);
      return toGuestIdentity(session, profile);
    },
    [profile],
  );

  const updateProfile = useCallback(
    async (input: {
      displayName: string;
      avatar: string;
      color: string;
    }): Promise<PlayerProfile> => {
      const saved = savePlayerProfile(input);
      setProfile(saved);
      if (!auth.currentUser) {
        try {
          const session = await ensureGuestSession(saved.displayName, undefined, {
            avatar: saved.avatar,
            color: saved.color,
          });
          setGuestSession(session);
        } catch {
          // Keep saved local profile even if offline; next API call syncs it
        }
      }
      return saved;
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
        profile,
        loading,
        authError,
        showBrowserFallback,
        signInWithGoogle,
        ensureSignedIn,
        updateProfile,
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
