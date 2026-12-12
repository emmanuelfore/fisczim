import * as SecureStore from 'expo-secure-store';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { ENV } from './env';
import { setAccountUser } from './accountStorage';

function getApiUrl(): string {
  // ENV.apiBaseUrl may not be populated yet at module load time (env reads are async
  // on some devices). We read it lazily inside methods instead.
  return ENV.apiBaseUrl || '';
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

class AuthClient {
  private accessToken: string | null = null;
  private refreshToken: string | null = null;
  private user: AuthUser | null = null;
  private listeners: Set<(user: AuthUser | null) => void> = new Set();
  private _refreshPromise: Promise<AuthTokens | null> | null = null;
  private revision = 0;
  private ready: Promise<void>;
  private storageWrites = Promise.resolve();

  constructor() {
    this.ready = this.loadFromStorage();
  }

  private async loadFromStorage() {
    const revision = this.revision;
    try {
      const accessToken = await SecureStore.getItemAsync('access_token');
      const refreshToken = await SecureStore.getItemAsync('refresh_token');
      const userStr = await AsyncStorage.getItem('auth_user');

      if (revision !== this.revision || !accessToken || !userStr) return;
      const user = JSON.parse(userStr) as AuthUser;
      if (!user.id) return;
      this.accessToken = accessToken;
      this.refreshToken = refreshToken;
      this.user = user;
      setAccountUser(user.id);
    } catch (error) {
      console.error('[Auth] Failed to load from storage:', error);
    }
  }

  /** Reload tokens and user from SecureStore — used after offline login verification. */
  async restoreSession(): Promise<boolean> {
    await this.ready;
    const restored = !!this.user;
    if (restored) this.notifyListeners();
    return restored;
  }

  private persist(operation: () => Promise<void>) {
    const pending = this.storageWrites.then(operation);
    this.storageWrites = pending.catch(() => {});
    return pending;
  }

  private saveToStorage() {
    const revision = this.revision;
    return this.persist(async () => {
      if (revision === this.revision) await this.writeSession();
    });
  }

  private async writeSession() {
    try {
      if (this.accessToken) {
        await SecureStore.setItemAsync('access_token', this.accessToken);
      } else {
        await SecureStore.deleteItemAsync('access_token');
      }

      if (this.refreshToken) {
        await SecureStore.setItemAsync('refresh_token', this.refreshToken);
      } else {
        await SecureStore.deleteItemAsync('refresh_token');
      }

      if (this.user) {
        await AsyncStorage.setItem('auth_user', JSON.stringify(this.user));
      } else {
        await AsyncStorage.removeItem('auth_user');
      }
    } catch (error) {
      console.error('[Auth] Failed to save to storage:', error);
    }
  }

  /**
   * Store credentials securely so we can silently re-login if both tokens expire.
   * Only stored when user explicitly logs in (not on token refresh).
   */
  private async saveCachedCredentials(email: string, password: string) {
    try {
      await SecureStore.setItemAsync('cached_email', email);
      await SecureStore.setItemAsync('cached_password', password);
    } catch (error) {
      console.error('[Auth] Failed to cache credentials:', error);
    }
  }

  private async loadCachedCredentials(): Promise<{ email: string; password: string } | null> {
    try {
      const email = await SecureStore.getItemAsync('cached_email');
      const password = await SecureStore.getItemAsync('cached_password');
      if (email && password) return { email, password };
      return null;
    } catch {
      return null;
    }
  }

  private async clearCachedCredentials() {
    try {
      await SecureStore.deleteItemAsync('cached_email');
      await SecureStore.deleteItemAsync('cached_password');
    } catch {}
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

  isAuthenticated(): boolean {
    return !!this.accessToken && !!this.user;
  }

  async register(email: string, password: string, name: string): Promise<AuthTokens> {
    await this.ready;
    const revision = ++this.revision;
    const response = await fetch(`${getApiUrl()}/api/auth/register`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email, password, name }),
    });

    if (!response.ok) {
      const error = await response.json();
      throw new Error(error.message || 'Registration failed');
    }

    const data: AuthTokens = await response.json();
    if (revision !== this.revision) throw new Error("Sign-up session changed.");
    this.accessToken = data.accessToken;
    this.refreshToken = data.refreshToken;
    this.user = data.user;
    setAccountUser(data.user.id);
    await this.saveToStorage();
    await this.persist(async () => {
      if (revision === this.revision) await this.clearCachedCredentials();
    });
    if (revision !== this.revision) throw new Error("Sign-up session changed.");
    this.notifyListeners();

    return data;
  }

  async login(email: string, password: string): Promise<AuthTokens> {
    await this.ready;
    return this.signIn(email, password, ++this.revision);
  }

  private async signIn(email: string, password: string, revision: number, expectedUserId?: string): Promise<AuthTokens> {
    const response = await fetch(`${getApiUrl()}/api/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email, password }),
    });

    if (!response.ok) {
      const error = await response.json().catch(() => ({}));
      throw new Error(error.message || 'Login failed');
    }

    const data: AuthTokens = await response.json();
    if (revision !== this.revision || (expectedUserId && data.user.id !== expectedUserId)) {
      throw new Error("Sign-in session changed.");
    }
    this.accessToken = data.accessToken;
    this.refreshToken = data.refreshToken;
    this.user = data.user;
    setAccountUser(data.user.id);

    // Persist tokens + user profile
    await this.saveToStorage();

    // Cache credentials securely for silent re-login after token expiry
    await this.persist(async () => {
      if (revision === this.revision) await this.saveCachedCredentials(email, password);
    });
    if (revision !== this.revision) throw new Error("Sign-in session changed.");

    this.notifyListeners();
    return data;
  }

  /**
   * Silent background re-login using cached credentials.
   * Called automatically when the refresh token is also expired.
   * The user never sees a login screen — they stay in the POS.
   */
  async silentReLogin(): Promise<AuthTokens | null> {
    await this.ready;
    const revision = this.revision;
    const userId = this.user?.id;
    if (!userId) return null;
    const creds = await this.loadCachedCredentials();
    if (!creds || revision !== this.revision) {
      console.warn('[Auth] No cached credentials for silent re-login');
      return null;
    }

    try {
      console.log('[Auth] Attempting silent re-login in background...');
      const data = await this.signIn(creds.email, creds.password, revision, userId);
      console.log('[Auth] Silent re-login successful');
      return data;
    } catch (error) {
      console.error('[Auth] Silent re-login failed:', error);
      // Only clear credentials if the password itself is wrong (401), not network errors
      return null;
    }
  }

  async logout(): Promise<void> {
    await this.ready;
    ++this.revision;
    const refreshToken = this.refreshToken;
    this._refreshPromise = null;
    this.accessToken = null;
    this.refreshToken = null;
    this.user = null;
    setAccountUser(null);
    this.notifyListeners();

    const revocation = refreshToken
      ? fetch(`${getApiUrl()}/api/auth/logout`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ refreshToken }),
        }).catch(error => console.error('[Auth] Logout request failed:', error))
      : null;
    await this.persist(async () => {
      await this.clearCachedCredentials();
      await this.writeSession();
    });
    void revocation;
  }

  async refreshTokens(): Promise<AuthTokens | null> {
    await this.ready;
    // Deduplicate concurrent refresh calls
    if (this._refreshPromise) return this._refreshPromise;

    const promise = this._doRefresh().finally(() => {
      if (this._refreshPromise === promise) this._refreshPromise = null;
    });
    this._refreshPromise = promise;
    return promise;
  }

  private async _doRefresh(): Promise<AuthTokens | null> {
    const revision = this.revision;
    if (!this.refreshToken) {
      console.warn('[Auth] No refresh token — attempting silent re-login...');
      return this.silentReLogin();
    }

    try {
      const response = await fetch(`${getApiUrl()}/api/auth/refresh`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ refreshToken: this.refreshToken }),
      });
      if (revision !== this.revision) return null;

      if (!response.ok) {
        console.warn('[Auth] Token refresh returned non-OK — attempting silent re-login...');
        // Don't logout — try silent re-login instead
        return this.silentReLogin();
      }

      const data: AuthTokens = await response.json();
      if (revision !== this.revision || data.user.id !== this.user?.id) return null;
      this.accessToken = data.accessToken;
      this.refreshToken = data.refreshToken;
      this.user = data.user;
      await this.saveToStorage();
      this.notifyListeners();

      console.log('[Auth] Token refreshed successfully');
      return data;
    } catch (error) {
      console.error('[Auth] Token refresh network error:', error);
      // Network error: don't clear session — device might be offline
      // Just return null so the caller can decide what to do
      return null;
    }
  }

  async getCurrentUser(): Promise<AuthUser | null> {
    await this.ready;
    const revision = this.revision;
    if (!this.accessToken) {
      return null;
    }

    try {
      const response = await fetch(`${getApiUrl()}/api/auth/me`, {
        headers: {
          'Authorization': `Bearer ${this.accessToken}`,
        },
      });
      if (revision !== this.revision) return null;

      if (!response.ok) {
        // Try to refresh token
        const refreshed = await this.refreshTokens();
        if (refreshed) {
          return this.user;
        }
        return null;
      }

      const data = await response.json();
      if (revision !== this.revision || data.user?.id !== this.user?.id) return null;
      this.user = data.user;
      await this.saveToStorage();
      this.notifyListeners();

      return this.user;
    } catch (error) {
      console.error('[Auth] Get current user error:', error);
      return null;
    }
  }

  async changePassword(currentPassword: string, newPassword: string): Promise<void> {
    const revision = this.revision;
    if (!this.accessToken) {
      throw new Error('Not authenticated');
    }

    const response = await fetch(`${getApiUrl()}/api/auth/change-password`, {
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

    // Update cached credentials with new password
    const cachedEmail = (await this.loadCachedCredentials())?.email;
    await this.persist(async () => {
      if (cachedEmail && revision === this.revision) await this.saveCachedCredentials(cachedEmail, newPassword);
    });
  }
}

// Singleton instance
export const auth = new AuthClient();
