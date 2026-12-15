import { afterEach, beforeEach, expect, test, vi } from "vitest";

const user = { id: "1", email: "test@example.com", name: "Test", username: "test" };
const fresh = { user, accessToken: "new", refreshToken: "rotated" };
const request = vi.fn();
beforeEach(() => {
  vi.resetModules();
  request.mockReset();
  const storage = new Map([
    ["access_token", "x." + btoa(JSON.stringify({exp: Date.now()/1000 + 20})) + ".x"],
    ["refresh_token", "original"], ["auth_user", JSON.stringify(user)]
  ]);
  vi.stubGlobal("localStorage", {
    getItem: (key: string) => storage.get(key) ?? null,
    setItem: (key: string, value: string) => storage.set(key, value),
    removeItem: (key: string) => storage.delete(key)
  });
  vi.stubGlobal("fetch", request);
});
afterEach(() => vi.unstubAllGlobals());

test("concurrent requests renew once before sending", async () => {
  const { apiFetch } = await import("./api");
  request.mockResolvedValueOnce(Response.json(fresh)).mockResolvedValue(Response.json({}));
  await Promise.all([apiFetch("/api/user"), apiFetch("/api/companies")]);
  expect(request).toHaveBeenCalledTimes(3);
  expect(request.mock.calls[0][0]).toContain("/auth/refresh");
  for (const [, init] of request.mock.calls.slice(1)) {
    expect(init.headers.get("Authorization")).toBe("Bearer new");
  }
});

test("server outage preserves renewal credentials", async () => {
  const { auth } = await import("./auth");
  request.mockResolvedValueOnce(new Response(null, {status: 503}));
  await auth.refreshTokens();
  expect(localStorage.getItem("refresh_token")).toBe("original");
  expect(auth.isAuthenticated()).toBe(true);
});

test("a late rejection cannot erase a newer session", async () => {
  const { auth } = await import("./auth");
  request.mockImplementationOnce(async () => {
    localStorage.setItem("refresh_token", fresh.refreshToken);
    localStorage.setItem("access_token", fresh.accessToken);
    return new Response(null, {status: 401});
  });
  await auth.refreshTokens();
  expect(auth.getAccessToken()).toBe("new");
});

test("logout wins over a pending renewal", async () => {
  const { auth } = await import("./auth");
  request.mockImplementationOnce(async () => {
    await auth.logout();
    return Response.json(fresh);
  });
  await auth.refreshTokens();
  expect(auth.isAuthenticated()).toBe(false);
  expect(localStorage.getItem("refresh_token")).toBeNull();
});

test("a revoked session is cleared", async () => {
  const { auth } = await import("./auth");
  request.mockResolvedValueOnce(new Response(null, {status: 401}));
  await auth.refreshTokens();
  expect(auth.isAuthenticated()).toBe(false);
});

test("offline sign-out clears the session without a network call", async () => {
  const { auth } = await import("./auth");
  const { getCachedSession } = await import("./api");
  await auth.logout(false);
  expect(await getCachedSession()).toBeNull();
  expect(request).not.toHaveBeenCalled();
});
