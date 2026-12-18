import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from 'react';
import { api, registerAuthCallbacks, setAuthToken } from '../lib/api';
import {
  ACCESS_KEY,
  REFRESH_KEY,
  USER_KEY,
  clearSession,
  readAccessToken,
  readRefreshToken,
  readStoredUser,
  writeSession,
  writeStoredUser,
  type AuthSession,
  type AuthUser,
} from '../lib/authStorage';

type AuthContextValue = {
  accessToken: string | null;
  refreshToken: string | null;
  user: AuthUser | null;
  login: (email: string, password: string) => Promise<void>;
  logout: () => Promise<void>;
};

const AuthContext = createContext<AuthContextValue | null>(null);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [accessToken, setAccessToken] = useState<string | null>(() => {
    const token = readAccessToken();
    setAuthToken(token);
    return token;
  });
  const [refreshToken, setRefreshToken] = useState<string | null>(() =>
    readRefreshToken(),
  );
  const [user, setUser] = useState<AuthUser | null>(() => readStoredUser());

  useEffect(() => {
    setAuthToken(accessToken);
  }, [accessToken]);

  useEffect(() => {
    return registerAuthCallbacks({
      onTokensRefreshed: (session: AuthSession) => {
        setAccessToken(session.accessToken);
        setRefreshToken(session.refreshToken);
        setUser(session.user);
      },
      onSessionExpired: () => {
        setAccessToken(null);
        setRefreshToken(null);
        setUser(null);
      },
    });
  }, []);

  // Stay in sync across browser tabs when another tab logs in, refreshes, or logs out.
  useEffect(() => {
    const onStorage = (e: StorageEvent) => {
      if (
        e.key !== null &&
        e.key !== ACCESS_KEY &&
        e.key !== REFRESH_KEY &&
        e.key !== USER_KEY
      ) {
        return;
      }
      const nextAccess = readAccessToken();
      setAuthToken(nextAccess);
      setAccessToken(nextAccess);
      setRefreshToken(readRefreshToken());
      setUser(readStoredUser());
    };
    window.addEventListener('storage', onStorage);
    return () => window.removeEventListener('storage', onStorage);
  }, []);

  useEffect(() => {
    if (!accessToken) return;
    let cancelled = false;
    api
      .get<AuthUser>('/auth/me')
      .then(({ data }) => {
        if (cancelled) return;
        setUser(data);
        writeStoredUser(data);
      })
      .catch(() => {
        /* 401 refresh & expiry are handled by api response interceptor */
      });
    return () => {
      cancelled = true;
    };
  }, [accessToken]);

  const login = useCallback(async (email: string, password: string) => {
    const { data } = await api.post<AuthSession>('/auth/login', {
      email,
      password,
    });

    writeSession(data);
    setAuthToken(data.accessToken);
    setAccessToken(data.accessToken);
    setRefreshToken(data.refreshToken);
    setUser(data.user);
  }, []);

  const logout = useCallback(async () => {
    const rt = readRefreshToken();
    try {
      if (rt) await api.post('/auth/logout', { refreshToken: rt });
    } catch {
      // ignore logout network errors
    }
    clearSession();
    setAuthToken(null);
    setAccessToken(null);
    setRefreshToken(null);
    setUser(null);
  }, []);

  const value = useMemo(
    () => ({
      accessToken,
      refreshToken,
      user,
      login,
      logout,
    }),
    [accessToken, refreshToken, user, login, logout],
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used within AuthProvider');
  return ctx;
}
