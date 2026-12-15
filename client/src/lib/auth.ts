const API_URL = import.meta.env.VITE_API_URL || '';

// Helper: must check both the bridge and UA fallback (preload may not have injected yet)
function shouldClearElectronSession(): boolean {
  if (typeof window === 'undefined') return false;
  if ((window as any).electronAPI?.clearSessionOnLaunch) return true;
  // Fallback UA check for the narrow window before preload bridges
  try {
    return window.navigator.userAgent.toLowerCase().includes('electron/');
  } catch {
    return false;
  }
}

// In Electron, always start unauthenticated so the POS login page is shown on every launch.
// The offline IndexedDB cache (PIN credentials, products, customers) is preserved — ONLY user_cache is cleared.
function clearElectronSessionSync() {
  try {
    localStorage.removeItem('access_token');
    localStorage.removeItem('refresh_token');
    localStorage.removeItem('auth_user');
    // Marker checked by use-auth.ts to skip the IndexedDB user_cache on first query
    sessionStorage.setItem('__electron_forced_logout', '1');
  } catch (_e) {
    // Ignore — storage may be unavailable in some edge cases
  }
  // IndexedDB is reserved for the POS offline flow and is not opened at app startup.
}

if (shouldClearElectronSession()) {
  clearElectronSessionSync();
}

export interface AuthUser {
  id: string;
  email: string;
  name: string;
  username: string;
  isSuperAdmin?: boolean;
}

export interface AuthTokens {
  accessToken: string;
  refreshToken: string;
  user: AuthUser;
}

export interface AuthResponse {
  user: AuthUser;
  accessToken: string;
  refreshToken: string;
}

class AuthClient {
  private accessToken: string | null = null;
  private refreshToken: string | null = null;
  private user: AuthUser | null = null;
  private listeners: Set<(user: AuthUser | null) => void> = new Set();
  // Single-flight: concurrent refreshTokens() calls share one request so
  // overlapping rotations can't invalidate each other (multi-tab / intervals).
  private refreshInFlight: Promise<AuthResponse | null> | null = null;
  private lastRefreshAt = 0;

  constructor() {
    // If we detected a forced Electron logout but the bridge wasn't ready at module eval,
    // re-run the sync clear now that the constructor runs after preload
    if (shouldClearElectronSession()) {
      clearElectronSessionSync();
    }
    this.loadFromStorage();
    // Notify listeners asynchronously so subscribers registered after construction still get the event
    if (this.user) {
      Promise.resolve().then(() => this.notifyListeners());
    }
  }

  private loadFromStorage() {
    try {
      const accessToken = localStorage.getItem('access_token');
      const refreshToken = localStorage.getItem('refresh_token');
      const userStr = localStorage.getItem('auth_user');

      this.accessToken = accessToken;
      this.refreshToken = refreshToken;
      this.user = userStr ? JSON.parse(userStr) : null;
    } catch (error) {
      console.error('[Auth] Failed to load from storage:', error);
    }
  }

  private saveToStorage() {
    try {
      if (this.accessToken) {
        localStorage.setItem('access_token', this.accessToken);
      } else {
        localStorage.removeItem('access_token');
      }

      if (this.refreshToken) {
        localStorage.setItem('refresh_token', this.refreshToken);
      } else {
        localStorage.removeItem('refresh_token');
      }

      if (this.user) {
        localStorage.setItem('auth_user', JSON.stringify(this.user));
      } else {
        localStorage.removeItem('auth_user');
      }
    } catch (error) {
      console.error('[Auth] Failed to save to storage:', error);
    }
  }

  private notifyListeners() {
    this.listeners.forEach(listener => listener(this.user));
  }

  onAuthStateChange(callback: (user: AuthUser | null) => void) {
    this.listeners.add(callback);
    return () => this.listeners.delete(callback);
  }

  getUser(): AuthUser | null {
    return this.user;
  }

  getAccessToken(): string | null {
    return this.accessToken;
  }

  canRefresh(): boolean {
    return !!this.refreshToken;
  }

  isAuthenticated(): boolean {
    return !!this.accessToken && !!this.user;
  }

  async register(email: string, password: string, name: string): Promise<AuthResponse> {
    const response = await fetch(`${API_URL}/api/auth/register`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email, password, name }),
    });

    if (!response.ok) {
      const error = await response.json().catch(() => ({} as any));
      const err = new Error((error as any).message || 'Registration failed');
      (err as any).status = response.status;
      throw err;
    }

    const data: AuthResponse = await response.json();
    this.accessToken = data.accessToken;
    this.refreshToken = data.refreshToken;
    this.user = data.user;
    this.saveToStorage();
    try { sessionStorage.removeItem('__electron_forced_logout'); } catch {}
    try { (window as any).__authRedirecting = false; } catch {}
    this.notifyListeners();

    return data;
  }

  async login(email: string, password: string, signal?: AbortSignal): Promise<AuthResponse> {
    const request = { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ email, password }), signal };
    let response: Response;
    try {
      response = await fetch(`${API_URL}/api/auth/login`, request);
    } catch (error) {
      // Some embedded browsers fail a same-subdomain request before exposing the
      // response. Retry through the canonical API host; the server explicitly
      // allows Payroll and Bus Ticketing origins and returns token auth.
      if (!API_URL && typeof window !== 'undefined' && /^(payroll|busticketing)\.fiscalstack\.co\.zw$/.test(window.location.hostname)) {
        response = await fetch('https://fiscalstack.co.zw/api/auth/login', request);
      } else {
        throw error;
      }
    }

    if (!response.ok) {
      const error = await response.json().catch(() => ({} as any));
      const err = new Error((error as any).message || 'Login failed');
      (err as any).status = response.status;
      throw err;
    }

    const data: AuthResponse = await response.json();
    this.accessToken = data.accessToken;
    this.refreshToken = data.refreshToken;
    this.user = data.user;
    this.saveToStorage();
    try { sessionStorage.removeItem('__electron_forced_logout'); } catch {}
    try { (window as any).__authRedirecting = false; } catch {}
    this.notifyListeners();

    return data;
  }

  async logout(revokeOnServer = true): Promise<void> {
    const refreshToken = this.refreshToken;
    this.clearSession();
    if (!revokeOnServer) return;
    try {
      if (refreshToken) {
        await fetch(`${API_URL}/api/auth/logout`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ refreshToken }),
        });
      }
    } catch (error) {
      console.error('[Auth] Logout request failed:', error);
    }

  }

  private clearSession() {
    this.lastRefreshAt = 0;
    this.accessToken = null;
    this.refreshToken = null;
    this.user = null;
    this.saveToStorage();
    this.notifyListeners();
  }

  /** Seconds until the current access token expires (Infinity if none/undecodable). */
  getAccessTokenExpiresIn(): number {
    try {
      if (!this.accessToken) return 0;
      const payload = JSON.parse(atob(this.accessToken.split('.')[1].replace(/-/g, '+').replace(/_/g, '/')));
      if (!payload.exp) return Infinity;
      return payload.exp - Math.floor(Date.now() / 1000);
    } catch {
      return 0;
    }
  }

  async waitForPendingRefresh(): Promise<void> {
    if (this.refreshInFlight) await this.refreshInFlight;
  }

  async refreshTokens(): Promise<AuthResponse | null> {
    if (!this.refreshToken) {
      console.warn('[Auth] No refresh token available');
      return null;
    }

    // Single-flight: share one in-flight rotation across concurrent callers.
    if (this.refreshInFlight) return this.refreshInFlight;
    // Recently rotated (e.g. app foregrounded on mobile and N queries 401'd
    // at once): reuse the fresh tokens instead of churning the rotation chain.
    if (this.accessToken && this.user && Date.now() - this.lastRefreshAt < 10_000) {
      return { user: this.user, accessToken: this.accessToken, refreshToken: this.refreshToken };
    }
    const refresh = async () => {
      const savedRefreshToken = localStorage.getItem('refresh_token');
      if (!savedRefreshToken) return null;
      // Another tab may have completed rotation while this tab was idle or
      // waiting for the browser-wide lock.
      if (savedRefreshToken !== this.refreshToken) {
        this.loadFromStorage();
        if (this.user && this.accessToken && this.getAccessTokenExpiresIn() > 30) {
          this.lastRefreshAt = Date.now();
          this.notifyListeners();
          return { user: this.user, accessToken: this.accessToken, refreshToken: savedRefreshToken };
        }
      }
      return this.doRefresh();
    };
    this.refreshInFlight = typeof navigator !== 'undefined' && navigator.locks
      ? navigator.locks.request('fiscalstack-session-refresh', refresh)
      : refresh();
    try {
      return await this.refreshInFlight;
    } finally {
      this.refreshInFlight = null;
    }
  }

  private async doRefresh(): Promise<AuthResponse | null> {
    const requestedToken = this.refreshToken;
    try {
      const response = await fetch(`${API_URL}/api/auth/refresh`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ refreshToken: this.refreshToken }),
      });

      const data: AuthResponse | null = response.ok ? await response.json() : null;
      // Ignore responses superseded by logout, login or another tab's renewal.
      if (requestedToken !== this.refreshToken) return null;
      if (localStorage.getItem('refresh_token') !== requestedToken) {
        this.loadFromStorage();
        this.notifyListeners();
        return null;
      }
      if (!data) {
        // Only a definitive 401 means the refresh token itself is dead.
        // Network errors / 5xx are transient — keep the session, let the
        // caller fall back to the existing token and retry later.
        if (response.status === 401) {
          console.error('[Auth] Refresh token rejected (401) — logging out');
          this.clearSession();
        } else {
          console.warn(`[Auth] Token refresh returned ${response.status} — keeping existing session`);
        }
        return null;
      }

      this.accessToken = data.accessToken;
      this.refreshToken = data.refreshToken;
      this.user = data.user;
      this.lastRefreshAt = Date.now();
      this.saveToStorage();
      try { (window as any).__authRedirecting = false; } catch {}
      this.notifyListeners();

      return data;
    } catch (error) {
      // Network failure — NOT a logout. Session tokens stay intact.
      console.warn('[Auth] Token refresh network error — keeping existing session:', error);
      return null;
    }
  }

  async getCurrentUser(): Promise<AuthUser | null> {
    const requestedAccess = this.accessToken;
    if (!this.accessToken) {
      return null;
    }

    try {
      const response = await fetch(`${API_URL}/api/auth/me`, {
        headers: {
          'Authorization': `Bearer ${this.accessToken}`,
        },
      });

      if (!response.ok) {
        // Try to refresh token
        const refreshed = await this.refreshTokens();
        if (refreshed) {
          return this.user;
        }
        return null;
      }

      const data = await response.json();
      if (this.accessToken !== requestedAccess || localStorage.getItem('access_token') !== requestedAccess) return this.user;
      this.user = data.user;
      localStorage.setItem('auth_user', JSON.stringify(this.user));
      this.notifyListeners();

      return this.user;
    } catch (error) {
      console.error('[Auth] Get current user error:', error);
      return null;
    }
  }

  async changePassword(currentPassword: string, newPassword: string): Promise<void> {
    if (!this.accessToken) {
      throw new Error('Not authenticated');
    }

    const response = await fetch(`${API_URL}/api/auth/change-password`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Authorization': `Bearer ${this.accessToken}`,
      },
      body: JSON.stringify({ currentPassword, newPassword }),
    });

    if (!response.ok) {
      const error = await response.json();
      throw new Error(error.message || 'Password change failed');
    }
  }
}

// Singleton instance
export const auth = new AuthClient();
