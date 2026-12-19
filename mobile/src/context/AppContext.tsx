import React, { createContext, useCallback, useContext, useEffect, useState } from 'react';
import {
  apiRequest,
  getDefaultApiUrl,
  getEnvApiUrl,
  isAuthFailureError,
  setApiBaseUrl,
  setAuthToken,
} from '../api';
import {
  clearStoredSession,
  getStoredApiUrl,
  getStoredSession,
  setStoredApiUrl,
  setStoredSnapshot,
  setStoredToken,
  setStoredUserData,
} from '../storage';
import {
  CurrencyCode,
  DashboardSnapshot,
  FinancialProfile,
  TabKey,
  User,
} from '../types';

export type AppRoute = 'loading' | 'splash' | 'auth' | 'onboarding' | 'main';

interface ToastState {
  message: string;
  tone: 'mint' | 'coral' | 'gold' | 'ink';
}

interface AppContextValue {
  route: AppRoute;
  setRoute: (r: AppRoute) => void;
  authMode: 'login' | 'signup';
  setAuthMode: (m: 'login' | 'signup') => void;
  activeTab: TabKey;
  setActiveTab: (t: TabKey) => void;
  user: User | null;
  profile: FinancialProfile | null;
  snapshot: DashboardSnapshot | null;
  currency: CurrencyCode;
  loadingSnapshot: boolean;
  isOffline: boolean;
  pendingChatPrompt: string | null;
  clearPendingChatPrompt: () => void;
  openChatWithPrompt: (prompt: string) => void;
  editingOnboarding: boolean;
  setEditingOnboarding: (v: boolean) => void;
  statementModalOpen: boolean;
  setStatementModalOpen: (v: boolean) => void;
  toast: ToastState | null;
  showToast: (message: string, tone?: ToastState['tone']) => void;
  login: (email: string, password: string) => Promise<void>;
  register: (name: string, email: string, password: string, currency: CurrencyCode) => Promise<void>;
  loginDemo: () => Promise<void>;
  logout: () => Promise<void>;
  refreshDashboard: () => Promise<DashboardSnapshot | null>;
  applySnapshot: (snap: DashboardSnapshot | null | undefined) => void;
  updateUserProfile: (u: User, p: FinancialProfile) => void;
  updateServerUrl: (url: string) => Promise<void>;
}

const AppContext = createContext<AppContextValue | null>(null);

export function AppProvider({ children }: { children: React.ReactNode }) {
  const [route, setRoute] = useState<AppRoute>('loading');
  const [authMode, setAuthMode] = useState<'login' | 'signup'>('signup');
  const [activeTab, setActiveTab] = useState<TabKey>('home');
  const [user, setUser] = useState<User | null>(null);
  const [profile, setProfile] = useState<FinancialProfile | null>(null);
  const [snapshot, setSnapshot] = useState<DashboardSnapshot | null>(null);
  const [loadingSnapshot, setLoadingSnapshot] = useState(false);
  const [isOffline, setIsOffline] = useState(false);
  const [pendingChatPrompt, setPendingChatPrompt] = useState<string | null>(null);
  const [editingOnboarding, setEditingOnboarding] = useState(false);
  const [statementModalOpen, setStatementModalOpen] = useState(false);
  const [toast, setToast] = useState<ToastState | null>(null);

  const showToast = useCallback((message: string, tone: ToastState['tone'] = 'ink') => {
    setToast({ message, tone });
    setTimeout(() => {
      setToast((prev) => (prev?.message === message ? null : prev));
    }, 3400);
  }, []);

  const clearSessionAndGoSplash = useCallback(async (reason?: string) => {
    setAuthToken(null);
    await clearStoredSession();
    setUser(null);
    setProfile(null);
    setSnapshot(null);
    setEditingOnboarding(false);
    setIsOffline(false);
    setActiveTab('home');
    setRoute('splash');
    if (reason) showToast(reason, 'gold');
  }, [showToast]);

  const applySnapshot = useCallback((snap: DashboardSnapshot | null | undefined) => {
    if (!snap) return;
    setSnapshot(snap);
    setIsOffline(false);
    void setStoredSnapshot(snap);
    if (snap.user) setUser(snap.user);
    if (snap.profile) setProfile(snap.profile);
    if (snap.user || snap.profile) {
      void setStoredUserData(snap.user || null, snap.profile || null);
    }
  }, []);

  const refreshDashboard = useCallback(async () => {
    setLoadingSnapshot(true);
    try {
      const snap = await apiRequest<DashboardSnapshot>('/api/dashboard');
      applySnapshot(snap);
      return snap;
    } catch (err: any) {
      if (isAuthFailureError(err)) {
        await clearSessionAndGoSplash(err?.message || 'Session expired — please sign in again.');
        return null;
      }
      setIsOffline(true);
      showToast(err?.message || 'Could not reach server — showing saved data.', 'gold');
      return null;
    } finally {
      setLoadingSnapshot(false);
    }
  }, [applySnapshot, clearSessionAndGoSplash, showToast]);

  const bootSession = useCallback(async () => {
    try {
      const savedUrl = await getStoredApiUrl();
      // Prefer EXPO_PUBLIC_API_URL from the build unless the user explicitly saved a non-local override
      const envUrl = getEnvApiUrl();
      if (savedUrl && (!envUrl || (!savedUrl.includes('localhost') && !savedUrl.includes('10.0.2.2')))) {
        setApiBaseUrl(savedUrl);
      } else {
        setApiBaseUrl(getDefaultApiUrl());
      }

      const stored = await getStoredSession();
      if (!stored.token) {
        setRoute('splash');
        return;
      }

      setAuthToken(stored.token);

      // Hydrate immediately from AsyncStorage so returning users never get kicked to Splash
      // during a slow Render cold start or temporary offline moment.
      let hydratedFromCache = false;
      if (stored.user) {
        setUser(stored.user);
        setProfile(stored.profile);
        if (stored.snapshot) setSnapshot(stored.snapshot);
        setRoute(stored.user.onboarding_completed ? 'main' : 'onboarding');
        hydratedFromCache = true;
      }

      try {
        const data = await apiRequest<{ user: User; profile: FinancialProfile }>('/api/auth/me', {
          timeoutMs: 45000,
        });
        setUser(data.user);
        setProfile(data.profile);
        setIsOffline(false);
        await setStoredUserData(data.user, data.profile);

        if (data.user.onboarding_completed) {
          if (!hydratedFromCache) setRoute('main');
          await refreshDashboard();
        } else {
          setRoute('onboarding');
        }
      } catch (err: any) {
        // ONLY clear session & force logout on explicit HTTP 401/403 from backend.
        // Keep the user logged in on network errors, timeouts, or 5xx Render wake-ups.
        if (isAuthFailureError(err)) {
          await clearSessionAndGoSplash('Your session expired. Please sign in again.');
          return;
        }
        setIsOffline(true);
        if (hydratedFromCache) {
          showToast('Offline or server waking up — showing saved data.', 'gold');
        } else {
          // We have a valid token but no cached user yet; keep the token and show splash gently
          // so the user can retry once connectivity returns.
          showToast(err?.message || 'Waiting for Nemo server to wake up…', 'gold');
          setRoute('splash');
        }
      }
    } catch {
      setRoute('splash');
    }
  }, [clearSessionAndGoSplash, refreshDashboard, showToast]);

  useEffect(() => {
    bootSession();
  }, [bootSession]);

  const login = useCallback(async (email: string, password: string) => {
    const data = await apiRequest<{ token: string; user: User; profile: FinancialProfile }>('/api/auth/login', {
      method: 'POST',
      body: JSON.stringify({ email, password }),
    });
    setAuthToken(data.token);
    await Promise.all([
      setStoredToken(data.token),
      setStoredUserData(data.user, data.profile),
      setStoredSnapshot(null),
    ]);
    setUser(data.user);
    setProfile(data.profile);
    setIsOffline(false);
    if (data.user.onboarding_completed) {
      await refreshDashboard();
      setActiveTab('home');
      setRoute('main');
    } else {
      setRoute('onboarding');
    }
    showToast(`Welcome back, ${data.user.name}!`, 'mint');
  }, [refreshDashboard, showToast]);

  const register = useCallback(async (name: string, email: string, password: string, currency: CurrencyCode) => {
    const data = await apiRequest<{ token: string; user: User; profile: FinancialProfile }>('/api/auth/register', {
      method: 'POST',
      body: JSON.stringify({ name, email, password, currency }),
    });
    setAuthToken(data.token);
    await Promise.all([
      setStoredToken(data.token),
      setStoredUserData(data.user, data.profile),
      setStoredSnapshot(null),
    ]);
    setUser(data.user);
    setProfile(data.profile);
    setIsOffline(false);
    setEditingOnboarding(false);
    setRoute('onboarding');
    showToast(`Hi ${data.user.name}, let's build your picture!`, 'mint');
  }, [showToast]);

  const loginDemo = useCallback(async () => {
    const data = await apiRequest<{ token: string; user: User; profile: FinancialProfile }>('/api/auth/demo', {
      method: 'POST',
    });
    setAuthToken(data.token);
    await Promise.all([
      setStoredToken(data.token),
      setStoredUserData(data.user, data.profile),
      setStoredSnapshot(null),
    ]);
    setUser(data.user);
    setProfile(data.profile);
    setIsOffline(false);
    await refreshDashboard();
    setActiveTab('home');
    setRoute('main');
    showToast('Exploring Maya’s demo workspace', 'mint');
  }, [refreshDashboard, showToast]);

  const logout = useCallback(async () => {
    await clearSessionAndGoSplash();
  }, [clearSessionAndGoSplash]);

  const updateUserProfile = useCallback((u: User, p: FinancialProfile) => {
    setUser(u);
    setProfile(p);
    void setStoredUserData(u, p);
  }, []);

  const openChatWithPrompt = useCallback((prompt: string) => {
    setPendingChatPrompt(prompt);
    setActiveTab('chat');
  }, []);

  const clearPendingChatPrompt = useCallback(() => setPendingChatPrompt(null), []);

  const updateServerUrl = useCallback(async (url: string) => {
    setApiBaseUrl(url);
    await setStoredApiUrl(url);
    showToast('Server URL updated', 'mint');
  }, [showToast]);

  const currency: CurrencyCode = user?.currency || snapshot?.currency || 'USD';

  return (
    <AppContext.Provider
      value={{
        route,
        setRoute,
        authMode,
        setAuthMode,
        activeTab,
        setActiveTab,
        user,
        profile,
        snapshot,
        currency,
        loadingSnapshot,
        isOffline,
        pendingChatPrompt,
        clearPendingChatPrompt,
        openChatWithPrompt,
        editingOnboarding,
        setEditingOnboarding,
        statementModalOpen,
        setStatementModalOpen,
        toast,
        showToast,
        login,
        register,
        loginDemo,
        logout,
        refreshDashboard,
        applySnapshot,
        updateUserProfile,
        updateServerUrl,
      }}
    >
      {children}
    </AppContext.Provider>
  );
}

export function useApp() {
  const ctx = useContext(AppContext);
  if (!ctx) throw new Error('useApp must be used inside AppProvider');
  return ctx;
}
