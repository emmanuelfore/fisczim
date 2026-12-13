import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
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

function withCompanyLoadTimeout<T>(promise: Promise<T>): Promise<T> {
  return Promise.race([
    promise,
    new Promise<T>((_, reject) => {
      window.setTimeout(
        () => reject(new Error("Company list request timed out")),
        COMPANY_LOAD_TIMEOUT_MS,
      );
    }),
  ]);
}

export function useCompanies(
  enabled: boolean = true,
  userScopeKey: string | number | null = null,
) {
  return useQuery({
    queryKey: [api.companies.list.path, userScopeKey ?? "anon"],
    queryFn: async () => {
      if (!getIsOnline()) {
        const cached = await getCachedCompaniesList(userScopeKey);
        if (cached && cached.length > 0) return cached;
        throw new Error("Offline and no cached companies available");
      }
      try {
        const res = await withCompanyLoadTimeout(apiFetch(api.companies.list.path + api.companies.list.summary.query));
        if (res.status === 401) {
          throw new Error("Unauthorized while fetching companies");
        }
        if (!res.ok) throw new Error(`Failed to fetch companies (${res.status})`);
        const companies = api.companies.list.summary.response.parse(await res.json());
        // POS storage is useful offline, but it must never hold the primary
        // application route in a loading state.
        if (companies) {
          void cacheCompaniesList(companies, userScopeKey).catch((error) =>
            console.warn("Could not update POS company cache:", error),
          );
        }
        return companies;
      } catch (err) {
        // Login can land while the database is still warming up. A failed
        // membership fetch must not strand the user: the last list cached for
        // this user is enough to open the workspace and route them. The query
        // still revalidates on the next mount.
        console.warn("Companies fetch failed, trying the cached list:", err);
        const cached = await getCachedCompaniesList(userScopeKey).catch(() => undefined);
        if (cached && cached.length > 0) return cached;
        throw err instanceof Error ? err : new Error("Failed to load companies");
      }
    },
    enabled,
    retry: (failureCount, error) => {
      // A rejected session is definitive — apiFetch already refreshed or
      // redirected to the login screen, so retrying cannot help.
      if (/Unauthorized/i.test(error?.message ?? "")) return false;
      return failureCount < 4;
    },
    retryDelay: (attempt) => Math.min(1000 * 2 ** attempt, 8000),
  });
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
