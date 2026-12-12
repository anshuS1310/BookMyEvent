import { createContext, useCallback, useContext, useEffect, useState, type ReactNode } from 'react';
import { api, RequestError } from '../lib/api';
import type { User } from '../types';

const tokenKey = 'evc-access-token';

interface AuthState {
  user: User | null;
  token: string | null;
  loading: boolean;
  login: (email: string, password: string) => Promise<void>;
  register: (name: string, email: string, password: string) => Promise<void>;
  logout: () => void;
}

const AuthContext = createContext<AuthState | null>(null);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [token, setToken] = useState<string | null>(() => localStorage.getItem(tokenKey));
  const [user, setUser] = useState<User | null>(null);
  const [loading, setLoading] = useState(Boolean(token));

  const logout = useCallback(() => {
    localStorage.removeItem(tokenKey);
    setToken(null);
    setUser(null);
    setLoading(false);
  }, []);

  useEffect(() => {
    if (!token) return;
    let active = true;
    api<{ user: User }>('/api/auth/me', token).then(({ user }) => {
      if (active) setUser(user);
    }).catch((error) => {
      if (active && error instanceof RequestError && error.status === 401) logout();
    }).finally(() => {
      if (active) setLoading(false);
    });
    return () => { active = false; };
  }, [token, logout]);

  useEffect(() => {
    const sync = (event: StorageEvent) => {
      if (event.key === tokenKey && !event.newValue) logout();
      if (event.key === tokenKey && event.newValue) {
        setToken(event.newValue);
        setLoading(true);
      }
    };
    window.addEventListener('storage', sync);
    return () => window.removeEventListener('storage', sync);
  }, [logout]);

  async function login(email: string, password: string) {
    const result = await api<{ token: string; user: User }>('/api/auth/login', null, {
      method: 'POST', body: JSON.stringify({ email, password }),
    });
    localStorage.setItem(tokenKey, result.token);
    setToken(result.token);
    setUser(result.user);
    setLoading(false);
  }

  async function register(name: string, email: string, password: string) {
    await api('/api/auth/register', null, { method: 'POST', body: JSON.stringify({ name, email, password }) });
    await login(email, password);
  }

  return <AuthContext.Provider value={{ user, token, loading, login, register, logout }}>{children}</AuthContext.Provider>;
}

export function useAuth(): AuthState {
  const context = useContext(AuthContext);
  if (!context) throw new Error('useAuth must be used inside AuthProvider');
  return context;
}
