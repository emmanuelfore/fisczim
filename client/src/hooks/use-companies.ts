import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { useEffect } from "react";
import { api, buildUrl } from "@shared/routes";
import { type InsertCompany, type Company } from "@shared/schema";
import { apiFetch } from "@/lib/api";
import { cacheCompaniesList, getCachedCompaniesList, cacheCompanySettings, getCachedCompanySettings } from "@/lib/offline-db";
import { getIsOnline } from "@/lib/online-state";

// Super-admin accounts can legitimately receive a large company list. Eight
// seconds was shorter than a healthy local query (about nine seconds), which
// turned a successful response into a permanent client-side loading state.
// Measured p95 on the remote link is ~17s (each DB round-trip costs seconds),
// so allow 30s before giving up; the server keeps working past this anyway.
const COMPANY_LOAD_TIMEOUT_MS = 30_000;

class CompanyListAccessError extends Error {}

const cachedCompanyReads = new Map<string | number, ReturnType<typeof getCachedCompaniesList>>();

function readScopedCompanies(userId: string | number) {
  const pending = cachedCompanyReads.get(userId);
  if (pending) return pending;
  const read = getCachedCompaniesList(userId)
    .catch(() => undefined)
    .finally(() => cachedCompanyReads.delete(userId));
  cachedCompanyReads.set(userId, read);
  return read;
}

export function useCompanies(
  enabled: boolean = true,
  userScopeKey: string | number | null = null,
) {
  const queryClient = useQueryClient();
  const result = useQuery({
    queryKey: [api.companies.list.path, userScopeKey ?? "anon"],
    queryFn: async ({ signal }) => {
      if (!getIsOnline()) {
        const cached = userScopeKey == null
          ? await getCachedCompaniesList()
          : await readScopedCompanies(userScopeKey);
        if (cached?.length) return cached;
        throw new Error("Offline and no cached companies available");
      }

      const controller = new AbortController();
      const cancel = () => controller.abort(signal.reason);
      signal.addEventListener("abort", cancel, { once: true });
      const timeout = window.setTimeout(
        () => controller.abort(new DOMException("Company list request timed out", "TimeoutError")),
        COMPANY_LOAD_TIMEOUT_MS,
      );
      try {
        const res = await apiFetch(api.companies.list.path + api.companies.list.summary.query, {
          signal: controller.signal,
        });
        if (res.status === 401 || res.status === 403) {
          throw new CompanyListAccessError(`Access denied while fetching companies (${res.status})`);
        }
        if (!res.ok) throw new Error(`Failed to fetch companies (${res.status})`);
        const companies = api.companies.list.summary.response.parse(await res.json());
        if (controller.signal.aborted) throw controller.signal.reason;
        void cacheCompaniesList(companies, userScopeKey).catch((error) =>
          console.warn("Could not update company cache:", error),
        );
        return companies;
      } finally {
        window.clearTimeout(timeout);
        signal.removeEventListener("abort", cancel);
      }
    },
    enabled,
    networkMode: "offlineFirst",
    refetchOnReconnect: "always",
    retry: (failureCount, error) =>
      getIsOnline() && !(error instanceof CompanyListAccessError) && failureCount < 1,
  });

  useEffect(() => {
    if (!enabled || userScopeKey == null) return;
    const key = [api.companies.list.path, userScopeKey];
    if (queryClient.getQueryData(key) !== undefined) return;

    let active = true;
    void readScopedCompanies(userScopeKey).then((cached) => {
      const state = queryClient.getQueryState(key);
      if (active && cached?.length && state && state.data === undefined &&
          !(state.error instanceof CompanyListAccessError)) {
        // Seed the live query without cancelling its fetch or marking the disk data fresh.
        queryClient.setQueryData(key, cached, { updatedAt: 0 });
      }
    });
    return () => { active = false; };
  }, [enabled, queryClient, userScopeKey]);

  return result;
}

export function useCompany(id: number, repairQrUrl = true) {
  return useQuery({
    queryKey: [api.companies.get.path, id, ...(repairQrUrl ? [] : ["skip-qr-repair"])],
    queryFn: async () => {
      if (!getIsOnline()) {
        const cached = await getCachedCompanySettings(id);
        if (cached) return cached;
        const list = await getCachedCompaniesList();
        return list?.find((c: any) => c.id === id) ?? null;
      }
      try {
        const url = buildUrl(api.companies.get.path, { id });
        const res = await apiFetch(repairQrUrl ? url : url + "?repairQrUrl=false");
        if (res.status === 401) {
          const cached = await getCachedCompanySettings(id);
          if (cached) return cached;
          const list = await getCachedCompaniesList();
          return list?.find((c: any) => c.id === id) ?? null;
        }
        if (!res.ok) throw new Error("Failed to fetch company");
        const company = api.companies.get.responses[200].parse(await res.json());
        void cacheCompanySettings(id, company).catch((error) =>
          console.warn("Could not update offline company settings:", error),
        );
        return company;
      } catch (err) {
        console.warn("Company fetch failed, trying offline cache...", err);
        const cached = await getCachedCompanySettings(id);
        if (cached) return cached;
        const list = await getCachedCompaniesList();
        return list?.find((c: any) => c.id === id) ?? null;
      }
    },
    enabled: !!id,
    retry: false,
    staleTime: 0,
  });
}

export function useCreateCompany() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (data: InsertCompany) => {
      const res = await apiFetch(api.companies.create.path, {
        method: "POST",
        body: JSON.stringify(data),
      });
      if (!res.ok) {
        const errData = await res.json().catch(() => ({}));
        throw new Error(errData.message || "Failed to create company");
      }
      return api.companies.create.responses[201].parse(await res.json());
    },
    onSuccess: () => {
      // Keep creation pending until route guards can see the new organization.
      return queryClient.invalidateQueries({ queryKey: [api.companies.list.path] });
    },
  });
}

export function useUpdateCompany(id: number) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (data: Partial<InsertCompany>) => {
      const res = await apiFetch(`/api/companies/${id}`, {
        method: "PATCH",
        body: JSON.stringify(data),
      });
      if (!res.ok) {
        const errData = await res.json().catch(() => ({}));
        throw new Error(errData.message || "Failed to update company");
      }
      return await res.json() as Company;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: [api.companies.list.path] });
      queryClient.invalidateQueries({ queryKey: [api.companies.get.path, id] });
    },
  });
}
