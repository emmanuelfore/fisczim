import { auth } from "./auth";
import { getAccountSession } from "./accountStorage";
import { ENV } from "./env";

type Json = null | boolean | number | string | Json[] | { [key: string]: Json };

function joinUrl(base: string, path: string) {
  if (!base) return path;
  if (path.startsWith("http://") || path.startsWith("https://")) return path;
  const p = path.startsWith("/") ? path : `/${path}`;
  return `${base}${p}`;
}

import { getSelectedBranchId } from "./storage";

export async function apiFetch(path: string, init?: RequestInit & { timeout?: number }) {
  const session = getAccountSession();
  const requiresAccount = path !== "/api/health";
  const checkAccount = () => {
    if (requiresAccount && session !== getAccountSession()) throw new Error("Account changed. Try again.");
  };
  const token = requiresAccount ? auth.getAccessToken() : null;
  const branchId = requiresAccount ? await getSelectedBranchId().catch(() => null) : null;
  checkAccount();

  const headers = new Headers(init?.headers);

  if (token) {
    headers.set("Authorization", `Bearer ${token}`);
  }

  if (branchId) {
    headers.set("X-Branch-ID", branchId.toString());
  }

  if (init?.body && !(init.body instanceof FormData) && !headers.has("Content-Type")) {
    headers.set("Content-Type", "application/json");
  }

  const timeoutMs = init?.timeout ?? 15000;
  
  // AbortController is polyfilled globally in polyfills.ts for older devices
  const controller = init?.signal ? null : new AbortController();
  const timeoutId = controller ? setTimeout(() => controller.abort(), timeoutMs) : null;

  try {
    const url = joinUrl(ENV.apiBaseUrl, path);
    // console.log(`[API] Fetching ${url}...`);
    const response = await fetch(url, {
      ...init,
      headers,
      signal: init?.signal ?? (controller ? controller.signal : undefined)
    });
    
    checkAccount();
    if (response.status === 401 && session.userId) {
      const refreshed = await auth.refreshTokens().catch(() => null);
      checkAccount();
      if (refreshed) {
        headers.set("Authorization", `Bearer ${refreshed.accessToken}`);
        const retry = await fetch(url, {
          ...init,
          headers,
          signal: init?.signal ?? controller?.signal,
        });
        checkAccount();
        return retry;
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
  const session = getAccountSession();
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
    const data = await res.json() as T;
    if (session !== getAccountSession()) throw new Error("Account changed. Try again.");
    return data;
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
