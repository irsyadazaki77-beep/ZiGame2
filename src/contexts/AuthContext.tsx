import React, { createContext, useContext, useEffect, useState, useCallback, useMemo } from 'react';
import { isFirebaseReady, auth, provider, signInWithPopup, fbSignOut, onAuthStateChanged } from '../services/firebase';
import { authService } from '../services/authService';
import { logger } from '../utils/logger';
import { fetchWithTimeout } from '../utils/resilience';

export type AuthMode = 'cloud' | 'guest';

export interface AuthUser {
  uid: string;
  email: string | null;
  displayName: string | null;
  photoURL: string | null;
  isAnonymous: boolean;
  isFirebase: boolean;
  isAdmin: boolean;
}

export interface AuthContextType {
  user: AuthUser | null;
  loading: boolean;
  isAdmin: boolean;
  isAuthenticated: boolean;
  isFirebaseUser: boolean;
  isGuestMode: boolean;
  authMode: AuthMode;
  loginWithGoogle: () => Promise<{ success: boolean; message: string; user?: AuthUser }>;
  loginOffline: (username: string, passwordPlain: string) => Promise<{ success: boolean; message: string }>;
  registerOffline: (username: string, displayName: string, passwordPlain: string) => Promise<{ success: boolean; message: string }>;
  logout: () => Promise<void>;
  getIdToken: () => Promise<string | null>;
}

const AuthContext = createContext<AuthContextType | undefined>(undefined);

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [user, setUser] = useState<AuthUser | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let isMounted = true;
    let activeVerifyController: AbortController | null = null;

    if (!isFirebaseReady() || !auth) {
      const activeUser = localStorage.getItem('zigame_active_user');
      if (activeUser && isMounted) {
        localStorage.setItem('zigame_auth_mode', 'guest');
        setUser({
          uid: 'local_' + activeUser,
          email: null,
          displayName: activeUser.toUpperCase(),
          photoURL: null,
          isAnonymous: true,
          isFirebase: false,
          isAdmin: false
        });
      } else {
        localStorage.setItem('zigame_auth_mode', 'guest');
      }
      setLoading(false);
      return;
    }

    const unsubscribe = onAuthStateChanged(auth, async (fbUser: any) => {
      if (!isMounted) return;
      activeVerifyController?.abort();
      activeVerifyController = null;

      if (fbUser) {
        try {
          const tokenResult = await fbUser.getIdTokenResult();
          const hasAdminClaim = Boolean(tokenResult?.claims?.admin === true || tokenResult?.claims?.role === 'admin');

          const authUser: AuthUser = {
            uid: fbUser.uid,
            email: fbUser.email || null,
            displayName: fbUser.displayName || 'Player',
            photoURL: fbUser.photoURL || null,
            isAnonymous: Boolean(fbUser.isAnonymous),
            isFirebase: true,
            isAdmin: hasAdminClaim
          };

          if (isMounted) {
            setUser(authUser);
            localStorage.setItem('zigame_active_user', fbUser.uid);
            localStorage.setItem('zigame_auth_mode', 'cloud');
            setLoading(false);
          }

          // Background non-blocking admin verification with timeout
          const token = tokenResult?.token;
          if (token && isMounted) {
            const verifyController = new AbortController();
            activeVerifyController = verifyController;
            fetchWithTimeout('/api/admin/verify', {
              headers: { Authorization: `Bearer ${token}` },
              timeoutMs: 4000,
              signal: verifyController.signal
            })
              .then(async (res) => {
                if (!res.ok || !isMounted) return;
                const data = await res.json();
                const verifiedAdmin = Boolean(data.isAdmin);
                if (isMounted && verifiedAdmin !== hasAdminClaim) {
                  setUser((prev) =>
                    prev && prev.uid === fbUser.uid ? { ...prev, isAdmin: verifiedAdmin } : prev
                  );
                }
              })
              .catch(() => {
                // Keep token-claim fallback cleanly on timeout or offline state
              });
          }
          return;
        } catch (err) {
          logger.warn('Error reading auth state token claims', { error: err });
          if (isMounted) {
            setUser({
              uid: fbUser.uid,
              email: fbUser.email || null,
              displayName: fbUser.displayName || 'Player',
              photoURL: fbUser.photoURL || null,
              isAnonymous: Boolean(fbUser.isAnonymous),
              isFirebase: true,
              isAdmin: false
            });
            localStorage.setItem('zigame_auth_mode', 'cloud');
          }
        }
      } else {
        const activeLocal = localStorage.getItem('zigame_active_user');
        localStorage.setItem('zigame_auth_mode', 'guest');
        if (activeLocal && isMounted && !activeLocal.startsWith('fb_') && activeLocal.length < 32) {
          setUser({
            uid: 'local_' + activeLocal,
            email: null,
            displayName: activeLocal.toUpperCase(),
            photoURL: null,
            isAnonymous: true,
            isFirebase: false,
            isAdmin: false
          });
        } else if (isMounted) {
          setUser(null);
        }
      }

      if (isMounted) {
        setLoading(false);
      }
    });

    return () => {
      isMounted = false;
      activeVerifyController?.abort();
      unsubscribe();
    };
  }, []);

  const getIdToken = useCallback(async (): Promise<string | null> => {
    if (isFirebaseReady() && auth?.currentUser) {
      try {
        return await auth.currentUser.getIdToken();
      } catch (err) {
        logger.warn('Failed to retrieve Firebase ID token', { error: err });
      }
    }
    return null;
  }, []);

  const loginWithGoogle = useCallback(async (): Promise<{ success: boolean; message: string; user?: AuthUser }> => {
    if (!isFirebaseReady() || !auth || !provider) {
      return { success: false, message: 'Firebase Authentication tidak tersedia di lingkungan ini.' };
    }

    try {
      setLoading(true);
      const result = await signInWithPopup(auth, provider);
      const fbUser = result.user;

      const tokenResult = await fbUser.getIdTokenResult();
      const hasAdminClaim = Boolean(tokenResult?.claims?.admin === true || tokenResult?.claims?.role === 'admin');

      const authUser: AuthUser = {
        uid: fbUser.uid,
        email: fbUser.email || null,
        displayName: fbUser.displayName || 'Player',
        photoURL: fbUser.photoURL || null,
        isAnonymous: false,
        isFirebase: true,
        isAdmin: hasAdminClaim
      };

      setUser(authUser);
      localStorage.setItem('zigame_active_user', fbUser.uid);
      localStorage.setItem('zigame_auth_mode', 'cloud');

      return {
        success: true,
        message: `Selamat datang, ${authUser.displayName}! Mode Cloud & Ranked aktif.`,
        user: authUser
      };
    } catch (err: any) {
      logger.error('Google login failed', { error: err });
      return {
        success: false,
        message: err?.message || 'Gagal masuk dengan Google.'
      };
    } finally {
      setLoading(false);
    }
  }, []);

  const loginOffline = useCallback(async (username: string, passwordPlain: string): Promise<{ success: boolean; message: string }> => {
    const res = await authService.loginLocal(username, passwordPlain, {
      profile: { name: username.toUpperCase(), avatar: '👾', colorTheme: '#ef4444', coins: 100 },
      games: [],
      achievements: [],
      recentlyPlayed: []
    });

    if (res.success && res.session) {
      const cleanUser = username.trim().toLowerCase();
      const offlineUser: AuthUser = {
        uid: 'local_' + cleanUser,
        email: null,
        displayName: res.session.displayName || cleanUser.toUpperCase(),
        photoURL: null,
        isAnonymous: true,
        isFirebase: false,
        isAdmin: false
      };
      setUser(offlineUser);
      localStorage.setItem('zigame_active_user', cleanUser);
      localStorage.setItem('zigame_auth_mode', 'guest');
    }

    return { success: res.success, message: res.message };
  }, []);

  const registerOffline = useCallback(async (username: string, displayName: string, passwordPlain: string): Promise<{ success: boolean; message: string }> => {
    const res = await authService.registerLocal(username, displayName, passwordPlain, {
      profile: { name: displayName.trim().toUpperCase() || username.toUpperCase(), avatar: '👾', colorTheme: '#ef4444', coins: 100 },
      games: [],
      achievements: [],
      recentlyPlayed: []
    });

    if (res.success && res.session) {
      const cleanUser = username.trim().toLowerCase();
      const offlineUser: AuthUser = {
        uid: 'local_' + cleanUser,
        email: null,
        displayName: res.session.displayName || cleanUser.toUpperCase(),
        photoURL: null,
        isAnonymous: true,
        isFirebase: false,
        isAdmin: false
      };
      setUser(offlineUser);
      localStorage.setItem('zigame_active_user', cleanUser);
      localStorage.setItem('zigame_auth_mode', 'guest');
    }

    return { success: res.success, message: res.message };
  }, []);

  const logout = useCallback(async (): Promise<void> => {
    if (isFirebaseReady() && auth) {
      try {
        await fbSignOut(auth);
      } catch (err) {
        logger.warn('Firebase signout warning', { error: err });
      }
    }

    localStorage.removeItem('zigame_active_user');
    localStorage.setItem('zigame_auth_mode', 'guest');
    sessionStorage.clear();
    setUser(null);
    await authService.logout();
  }, []);

  const isFirebaseUser = Boolean(user?.isFirebase);
  const authMode: AuthMode = isFirebaseUser ? 'cloud' : 'guest';
  const isGuestMode = !isFirebaseUser;

  const value = useMemo<AuthContextType>(() => ({
    user,
    loading,
    isAdmin: Boolean(user?.isAdmin),
    isAuthenticated: isFirebaseUser,
    isFirebaseUser,
    isGuestMode,
    authMode,
    loginWithGoogle,
    loginOffline,
    registerOffline,
    logout,
    getIdToken
  }), [user, loading, isFirebaseUser, isGuestMode, authMode, loginWithGoogle, loginOffline, registerOffline, logout, getIdToken]);

  return (
    <AuthContext.Provider value={value}>
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth(): AuthContextType {
  const context = useContext(AuthContext);
  if (!context) {
    throw new Error('useAuth must be used within an AuthProvider');
  }
  return context;
}
