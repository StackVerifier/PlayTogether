import {
  GoogleAuthProvider,
  onAuthStateChanged,
  signInWithPopup,
  signOut,
  type User,
} from 'firebase/auth';
import { createContext, useCallback, useContext, useEffect, useState, type ReactNode } from 'react';
import { auth } from './firebase';

interface AuthContextValue {
  user: User | null;
  loading: boolean;
  authError: string | null;
  showBrowserFallback: boolean;
  signInWithGoogle: () => Promise<User | null>;
  ensureSignedIn: () => Promise<User | null>;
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

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<User | null>(null);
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
      setUser(nextUser);
      setLoading(false);
    });
    return () => unsub();
  }, []);

  const signInWithGoogle = useCallback(async (): Promise<User | null> => {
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
      return result.user;
    } catch (err: unknown) {
      const code = (err as { code?: string })?.code ?? '';
      if (isEmbedded || FALLBACK_CODES.has(code)) {
        setShowBrowserFallback(true);
        setAuthError(
          code === 'auth/unauthorized-domain'
            ? 'Bu alan adı giriş için yetkilendirilmemiş. Lütfen uygulamayı tarayıcıda açın.'
            : 'Giriş penceresi engellendi veya kapatıldı. Yeni sekmede açarak giriş yapabilirsiniz.',
        );
      } else {
        setAuthError('Google ile giriş yapılamadı. Lütfen tekrar deneyin.');
      }
      return null;
    }
  }, []);

  const ensureSignedIn = useCallback(async (): Promise<User | null> => {
    if (auth.currentUser) return auth.currentUser;
    return signInWithGoogle();
  }, [signInWithGoogle]);

  const logout = useCallback(async () => {
    setAuthError(null);
    await signOut(auth);
  }, []);

  const clearAuthError = useCallback(() => {
    setAuthError(null);
    setShowBrowserFallback(false);
  }, []);

  return (
    <AuthContext.Provider
      value={{
        user,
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
