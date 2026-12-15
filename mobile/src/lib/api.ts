import { auth } from "./auth";
import { ENV } from "./env";

type Json = null | boolean | number | string | Json[] | { [key: string]: Json };

function joinUrl(base: string, path: string) {
  if (!base) return path;
  if (path.startsWith("http://") || path.startsWith("https://")) return path;
  const p = path.startsWith("/") ? path : `/${path}`;
  return `${base}${p}`;
}

import { getSelectedBranchId } from "./storage";

// ── In-memory Session Cache for Offline-First Speed ──
let cachedToken: string | null = null;
let sessionInitialized = false;

type NativeHeaders = Array<[string, string]>;

/** Expo SDK 58's native fetch bridge expects headers as tuple arrays. */
function toNativeHeaders(input?: HeadersInit): NativeHeaders {
  if (!input) return [];
  if (Array.isArray(input)) {
    return input.map(([key, value]) => [String(key), String(value)]);
  }
  if (typeof (input as Headers).forEach === "function") {
    const result: NativeHeaders = [];
    (input as Headers).forEach((value, key) => result.push([String(key), String(value)]));
    return result;
  }
  return Object.entries(input as Record<string, string>).map(([key, value]) => [key, String(value)]);
}

function setNativeHeader(headers: NativeHeaders, name: string, value: string) {
  const index = headers.findIndex(([key]) => key.toLowerCase() === name.toLowerCase());
  if (index >= 0) headers[index] = [name, value];
  else headers.push([name, value]);
}

function hasNativeHeader(headers: NativeHeaders, name: string) {
  return headers.some(([key]) => key.toLowerCase() === name.toLowerCase());
}

function nativeRequestInit(init: RequestInit | undefined, headers: NativeHeaders, signal?: AbortSignal) {
  const request: Record<string, unknown> = { headers };
  if (init?.method) request.method = init.method;
  if (init?.body !== undefined) request.body = init.body;
  if (init?.credentials) request.credentials = init.credentials;
  if (init?.mode) request.mode = init.mode;
  if (init?.cache) request.cache = init.cache;
  if (signal) request.signal = signal;
  return request;
}

// 1. Kick off an initial token fetch
try {
  cachedToken = auth.getAccessToken();
  sessionInitialized = true;
} catch (e) {
  sessionInitialized = true;
}

// 2. Keep the cache perfectly synced with auth events (login, logout, token refresh)
auth.onAuthStateChange((user) => {
  cachedToken = auth.getAccessToken();
  sessionInitialized = true;
});

export async function apiFetch(path: string, init?: RequestInit & { timeout?: number }) {
  let token = null;
  let branchId = null;
  
  // Skip session check for health endpoint to speed up online detection
  if (path !== "/api/health") {
    try {
      // Always get a fresh token for write operations to ensure valid token
      const isWriteOperation = init?.method && ['POST', 'PUT', 'PATCH', 'DELETE'].includes(init.method);
      
      if (isWriteOperation || !sessionInitialized || !cachedToken) {
        // For write ops or if cache not ready, force a fresh token
        token = auth.getAccessToken();
        
        // If token is null or expired, try to refresh it
        if (!token) {
          console.warn("[API] No valid token, attempting refresh...");
          try {
            const refreshed = await auth.refreshTokens();
            if (refreshed) {
              token = refreshed.accessToken;
              console.log("[API] Token refreshed successfully");
            }
          } catch (refreshErr) {
            console.error("[API] Token refresh exception:", refreshErr);
          }
        }
        
        if (token) {
          cachedToken = token;
          sessionInitialized = true;
        }
      } else {
        token = cachedToken;
      }
      
      // Get branch ID for scoping
      branchId = await getSelectedBranchId();
    } catch (e) {
      console.warn("[API] Context fetch failed:", e);
    }
  }


  const headers = toNativeHeaders(init?.headers);

  if (token) {
    setNativeHeader(headers, "Authorization", `Bearer ${token}`);
  }

  if (branchId) {
    setNativeHeader(headers, "X-Branch-ID", branchId.toString());
  }

  if (init?.body && !(init.body instanceof FormData) && !hasNativeHeader(headers, "Content-Type")) {
    setNativeHeader(headers, "Content-Type", "application/json");
  }

  const timeoutMs = init?.timeout ?? 15000;
  
  // AbortController is polyfilled globally in polyfills.ts for older devices
  const controller = init?.signal ? null : new AbortController();
  const timeoutId = controller ? setTimeout(() => controller.abort(), timeoutMs) : null;

  try {
    const url = joinUrl(ENV.apiBaseUrl, path);
    // console.log(`[API] Fetching ${url}...`);
    const response = await fetch(url, nativeRequestInit(init, headers, init?.signal ?? controller?.signal));
    
    // If we get a 401, try to refresh token and retry once
    if (response.status === 401) {
      console.warn("[API] Got 401, attempting token refresh and retry...");
      try {
        let refreshed = await auth.refreshTokens();
        // refreshTokens() will silently re-login if refresh token is expired
        if (!refreshed) {
          // Give silent re-login one explicit attempt
          refreshed = await (auth as any).silentReLogin?.();
        }
        if (refreshed) {
          cachedToken = refreshed.accessToken;
          sessionInitialized = true;
          // Retry with fresh token
          const retryHeaders = toNativeHeaders(init?.headers);
          setNativeHeader(retryHeaders, "Authorization", `Bearer ${refreshed.accessToken}`);
          if (branchId) setNativeHeader(retryHeaders, "X-Branch-ID", branchId.toString());
          if (init?.body && !(init.body instanceof FormData) && !hasNativeHeader(retryHeaders, "Content-Type")) {
            setNativeHeader(retryHeaders, "Content-Type", "application/json");
          }
          console.log("[API] Retrying request with refreshed token...");
          // Do not reuse the first request's timeout signal: a slow token refresh
          // can otherwise abort the retry immediately and leave the screen waiting.
          const retryController = init?.signal ? null : new AbortController();
          const retryTimeoutId = retryController ? setTimeout(() => retryController.abort(), timeoutMs) : null;
          try {
            return await fetch(url, nativeRequestInit(init, retryHeaders, init?.signal ?? retryController?.signal));
          } finally {
            if (retryTimeoutId) clearTimeout(retryTimeoutId);
          }
        }
      } catch (retryErr) {
        console.error("[API] Retry after 401 failed:", retryErr);
      }
    }
    
    return response;
  } catch (e: any) {
    if (e.name === 'AbortError' || e.message === 'Aborted') {
      console.debug(`[API] Request aborted: ${path}`);
    } else {
      console.error(`[API] Fetch error for ${path}:`, e.message || e);
    }
    throw e;
  } finally {
    if (timeoutId) clearTimeout(timeoutId);
  }
}

export async function apiJson<T = Json>(path: string, init?: RequestInit & { timeout?: number }): Promise<T> {
  try {
    const res = await apiFetch(path, init);
    if (!res.ok) {
      const text = await res.text().catch(() => "");
      console.warn(`[API] Request to ${path} failed with ${res.status}:`, text);
      
      let errorMsg = text || `Request failed (${res.status})`;
      try {
        const json = JSON.parse(text);
        if (json.message) errorMsg = json.message;
        else if (json.error) errorMsg = typeof json.error === 'string' ? json.error : errorMsg;
      } catch(e) {}
      
      if (res.status === 401) {
        // Don't surface auth errors to the user — the retry logic above handles it
        throw new Error("Authentication failed. Please check your connection and try again.");
      }
      throw new Error(errorMsg);
    }
    return (await res.json()) as T;
  } catch (e: any) {
    if (e.message === "Aborted" || e.name === "AbortError") {
      throw new Error("Request timed out. Please check your connection.");
    }
    if (e.message?.includes("Network request failed")) {
      const url = joinUrl(ENV.apiBaseUrl, path);
      console.error(`[API] Network failure while reaching ${url}. Check SSL, firewall, or device connection.`);
      throw new Error(`Connection error: Unable to reach server. Please ensure you have an active internet connection.`);
    }
    throw e;
  }
}
