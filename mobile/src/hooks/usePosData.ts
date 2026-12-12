import { useEffect, useState } from "react";
import { accountKey, getAccountSession, getAccountStorage } from "../lib/accountStorage";
import { apiFetch, apiJson } from "../lib/api";
import { refreshOfflineFiscalCache } from "../lib/fiscalStorage";

// ── Module-level in-memory cache (instant on re-mounts) ──────────────────────
const memCache: Record<string, any> = {};

const CACHE_KEYS = {
  products: (companyId: number, branchId?: number | null) =>
    `pos:cache:products:${companyId}:${branchId ?? "all"}`,
  customers: (companyId: number) => `pos:cache:customers:${companyId}`,
  suppliers: (companyId: number) => `pos:cache:suppliers:${companyId}`,
  currencies: (companyId: number) => `pos:cache:currencies:${companyId}`,
  company: (companyId: number) => `pos:cache:company:${companyId}`,
} as const;

function normalizeProductImage<T extends Record<string, any>>(product: T): T {
  if (!product) return product;
  const imageUrl =
    product.imageUrl ??
    product.image_url ??
    product.image ??
    product.photoUrl ??
    null;
  return { ...product, imageUrl } as T;
}

export function useProducts(companyId: number | null, branchId?: number | null) {
  const storage = getAccountStorage();
  const key = CACHE_KEYS.products(companyId || 0, branchId);
  const memoryKey = accountKey(key) ?? "signed-out:" + key;
  const [data, setData] = useState<any[] | null>(() => memCache[memoryKey] ?? null);
  const [isLoading, setLoading] = useState(!memCache[memoryKey]);
  const [error, setError] = useState<string | null>(null);
  const [fromCache, setFromCache] = useState(!!memCache[memoryKey]);
  const productsUrl = `/api/companies/${companyId}/products${branchId ? `?branchId=${branchId}` : ""}`;

  useEffect(() => {
    if (!companyId) return;
    let cancelled = false;

    const load = async () => {
      // If already in memory, skip the loading state
      if (memCache[memoryKey]) {
        setData(memCache[memoryKey]);
        setFromCache(true);
        setLoading(false);
      } else {
        setLoading(true);
      }
      setError(null);
      
      // 1. Load from AsyncStorage if not in memory already
      if (!memCache[memoryKey]) {
        try {
          const cached = await storage.getItem(key);
          if (cached && !cancelled) {
            const parsedRaw = JSON.parse(cached);
            const parsed = Array.isArray(parsedRaw) ? parsedRaw.map(normalizeProductImage) : parsedRaw;
            memCache[memoryKey] = parsed;
            setData(parsed);
            setFromCache(true);
            setLoading(false);
          }
        } catch (e) {
          console.warn("[Cache] Failed to load products:", e);
        }
      }

      // 2. Fetch from network in background
      try {
        const resRaw = await apiJson<any[]>(productsUrl);
        const res = Array.isArray(resRaw) ? resRaw.map(normalizeProductImage) : resRaw;
        if (!cancelled) {
          memCache[memoryKey] = res;
          setData(res);
          setFromCache(false);
          await storage.setItem(key, JSON.stringify(res));
        }
      } catch (e: any) {
        if (!cancelled) {
          setError(e?.message ?? "Failed to refresh products");
        }
      } finally {
        if (!cancelled) setLoading(false);
      }
    };

    load();
    return () => { cancelled = true; };
  }, [companyId, branchId, key, productsUrl]);

  const refresh = async () => {
    try {
      setLoading(true);
      const resRaw = await apiJson<any[]>(productsUrl);
      const res = Array.isArray(resRaw) ? resRaw.map(normalizeProductImage) : resRaw;
      memCache[memoryKey] = res;
      setData(res);
      setFromCache(false);
      await storage.setItem(key, JSON.stringify(res));
    } catch (e: any) {
      setError(e?.message ?? "Failed to refresh products");
    } finally {
      setLoading(false);
    }
  };

  const decrementLocalStock = (soldItems: { productId: number; quantity: number }[]) => {
    if (!soldItems || soldItems.length === 0) return;
    const qtyByProduct = new Map<number, number>();
    for (const item of soldItems) {
      const id = Number(item.productId);
      const q = Number(item.quantity || 0);
      if (!Number.isFinite(id) || !Number.isFinite(q) || q <= 0) continue;
      qtyByProduct.set(id, (qtyByProduct.get(id) ?? 0) + q);
    }
    if (qtyByProduct.size === 0) return;

    setData((prev) => {
      if (!Array.isArray(prev)) return prev;
      const updated = prev.map((p: any) => {
        if (!p || !p.isTracked) return p;
        const soldQty = qtyByProduct.get(Number(p.id));
        if (!soldQty) return p;
        const next: any = { ...p };
        if (p.branchStock !== undefined && p.branchStock !== null) {
          next.branchStock = +(Number(p.branchStock) - soldQty).toFixed(3);
        }
        if (p.stockLevel !== undefined && p.stockLevel !== null) {
          next.stockLevel = +(Number(p.stockLevel) - soldQty).toFixed(3);
        }
        return next;
      });
      memCache[memoryKey] = updated;
      storage.setItem(key, JSON.stringify(updated)).catch(() => {});
      return updated;
    });
  };

  return { data, isLoading, error, fromCache, refresh, decrementLocalStock };
}

export function useCustomers(companyId: number | null) {
  const storage = getAccountStorage();
  const key = CACHE_KEYS.customers(companyId || 0);
  const memoryKey = accountKey(key) ?? "signed-out:" + key;
  const [data, setData] = useState<any[] | null>(() => memCache[memoryKey] ?? null);
  const [error, setError] = useState<string | null>(null);
  const [fromCache, setFromCache] = useState(!!memCache[memoryKey]);

  useEffect(() => {
    if (!companyId) return;
    let cancelled = false;

    const load = async () => {
      setError(null);
      
      if (!memCache[memoryKey]) {
        try {
          const cached = await storage.getItem(key);
          if (cached && !cancelled) {
            const parsed = JSON.parse(cached);
            memCache[memoryKey] = parsed;
            setData(parsed);
            setFromCache(true);
          }
        } catch (e) {
          console.warn("[Cache] Failed to load customers:", e);
        }
      }

      try {
        const res = await apiJson<any[]>(`/api/companies/${companyId}/customers`);
        if (!cancelled) {
          memCache[memoryKey] = res;
          setData(res);
          setFromCache(false);
          await storage.setItem(key, JSON.stringify(res));
        }
      } catch (e: any) {
        if (!cancelled) setError(e?.message ?? "Failed to refresh customers");
      }
    };

    load();
    return () => { cancelled = true; };
  }, [companyId]);

  const refresh = async () => {
    try {
      const res = await apiJson<any[]>(`/api/companies/${companyId}/customers`);
      memCache[memoryKey] = res;
      setData(res);
      setFromCache(false);
      await storage.setItem(key, JSON.stringify(res));
    } catch (e: any) {
      setError(e?.message ?? "Failed to refresh customers");
    }
  };

  return { data, error, fromCache, refresh };
}

export function useSuppliers(companyId: number | null) {
  const storage = getAccountStorage();
  const [data, setData] = useState<any[] | null>(null);
  const [isLoading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [fromCache, setFromCache] = useState(false);

  const key = CACHE_KEYS.suppliers(companyId || 0);

  useEffect(() => {
    if (!companyId) return;
    let cancelled = false;

    const load = async () => {
      setLoading(true);
      setError(null);
      try {
        const cached = await storage.getItem(key);
        if (cached && !cancelled) {
          setData(JSON.parse(cached));
          setFromCache(true);
          setLoading(false);
        }

        const res = await apiJson<any[]>(`/api/companies/${companyId}/suppliers`);
        if (!cancelled) {
          setData(res);
          setFromCache(false);
          await storage.setItem(key, JSON.stringify(res));
        }
      } catch (e: any) {
        if (!cancelled) setError(e?.message ?? "Failed to load suppliers");
      } finally {
        if (!cancelled) setLoading(false);
      }
    };

    load();
    return () => { cancelled = true; };
  }, [companyId]);

  const refresh = async () => {
    try {
      setLoading(true);
      const res = await apiJson<any[]>(`/api/companies/${companyId}/suppliers`);
      setData(res);
      setFromCache(false);
      await storage.setItem(key, JSON.stringify(res));
    } catch (e: any) {
      setError(e?.message ?? "Failed to refresh suppliers");
    } finally {
      setLoading(false);
    }
  };

  return { data, isLoading, error, fromCache, refresh };
}

export function useCompany(companyId: number | null) {
  const storage = getAccountStorage();
  const key = `pos:cache:company:${companyId || 0}`;
  const memoryKey = accountKey(key) ?? "signed-out:" + key;
  const [data, setData] = useState<any | null>(() => memCache[memoryKey] ?? null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!companyId) return;
    let cancelled = false;
    setError(null);

    // Serve from memory cache immediately if available
    if (memCache[memoryKey]) {
      setData(memCache[memoryKey]);
      // Still refresh in background so data stays fresh
    } else {
      // Try disk cache first for instant startup
      storage.getItem(key).then((cached) => {
        if (cached && !cancelled) {
          try {
            const parsed = JSON.parse(cached);
            memCache[memoryKey] = parsed;
            setData(parsed);
          } catch { /* ignore corrupt cache */ }
        }
      }).catch(() => {});
    }

    // Always refresh from network in background
    apiJson<any>(`/api/companies/${companyId}`)
      .then((res) => {
        if (!cancelled) {
          memCache[memoryKey] = res;
          setData(res);
          storage.setItem(key, JSON.stringify(res)).catch(() => {});
          refreshOfflineFiscalCache(companyId).catch(() => {});
        }
      })
      .catch((e: any) => !cancelled && setError(e?.message ?? "Failed to load company"));

    return () => { cancelled = true; };
  }, [companyId]);

  return { data, error };
}


export function useCurrencies(companyId: number | null) {
  const storage = getAccountStorage();
  const key = CACHE_KEYS.currencies(companyId || 0);
  const memoryKey = accountKey(key) ?? "signed-out:" + key;
  const [data, setData] = useState<any[] | null>(() => memCache[memoryKey] ?? null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!companyId) return;
    let cancelled = false;
    setError(null);

    if (memCache[memoryKey]) return; // already have data

    apiJson<any[]>(`/api/companies/${companyId}/currencies`)
      .then((res) => {
        if (!cancelled) {
          memCache[memoryKey] = res;
          setData(res);
        }
      })
      .catch((e: any) => !cancelled && setError(e?.message ?? "Failed to load currencies"));
    return () => { cancelled = true; };
  }, [companyId]);

  return { data, error };
}

export function useBranches(companyId: number | null) {
  const storage = getAccountStorage();
  const key = `pos:cache:branches:${companyId || 0}`;
  const memoryKey = accountKey(key) ?? "signed-out:" + key;
  const [data, setData] = useState<any[] | null>(() => memCache[memoryKey] ?? null);
  const [error, setError] = useState<string | null>(null);
  const [isLoading, setLoading] = useState(false);

  useEffect(() => {
    if (!companyId) return;
    let cancelled = false;
    setError(null);
    setLoading(true);

    if (memCache[memoryKey]) {
      setData(memCache[memoryKey]);
      setLoading(false);
    } else {
      storage.getItem(key).then((cached) => {
        if (cached && !cancelled) {
          try {
            const parsed = JSON.parse(cached);
            memCache[memoryKey] = parsed;
            setData(parsed);
          } catch { /* ignore */ }
        }
      }).catch(() => {});
    }

    apiJson<any[]>(`/api/branches?companyId=${companyId}`)
      .then((res) => {
        if (!cancelled) {
          memCache[memoryKey] = res;
          setData(res);
          storage.setItem(key, JSON.stringify(res)).catch(() => {});
        }
      })
      .catch((e: any) => !cancelled && setError(e?.message ?? "Failed to load branches"))
      .finally(() => !cancelled && setLoading(false));

    return () => { cancelled = true; };
  }, [companyId]);

  return { data, error, isLoading };
}

export function useTaxTypes(companyId: number | null) {
  const [data, setData] = useState<any[] | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!companyId) return;
    let cancelled = false;
    setError(null);
    apiJson<any[]>(`/api/tax/types?companyId=${companyId}`)
      .then((res) => {
        if (!cancelled) setData(res);
      })
      .catch((e: any) => !cancelled && setError(e?.message ?? "Failed to load tax types"));
    return () => {
      cancelled = true;
    };
  }, [companyId]);

  return { data, error };
}

export function useCreateInvoice(companyId: number | null) {
  const session = getAccountSession();
  const create = async (payload: any) => {
    if (session !== getAccountSession()) throw new Error("Account changed.");
    if (!companyId) {
      throw new Error("Missing companyId");
    }
    const res = await apiFetch(`/api/companies/${companyId}/invoices`, {
      method: "POST",
      headers: {
        "Idempotency-Key": payload.idempotencyKey || `invoice-${companyId}-${payload.invoiceNumber || payload.issueDate || Date.now()}`
      },
      body: JSON.stringify(payload)
    });
    if (!res.ok) {
      const text = await res.text().catch(() => "");
      throw new Error(text || "Failed to create invoice");
    }
    return res.json();
  };
  return { create };
}

export function usePosSales(companyId: number | null, startDate: Date, endDate: Date, ownerGroup?: string) {
  const start = startDate.toISOString();
  const end = endDate.toISOString();
  const ownerGroupParam = ownerGroup ? `&ownerGroup=${encodeURIComponent(ownerGroup)}` : "";
  const url = companyId ? `/api/pos/all-sales?companyId=${companyId}&startDate=${start}&endDate=${end}${ownerGroupParam}` : null;
  const [result, setResult] = useState<{ url: string; data: any[] | null; error: string | null } | null>(null);

  useEffect(() => {
    if (!url) return;
    let cancelled = false;
    apiJson<any[]>(url)
      .then(data => { if (!cancelled) setResult({ url, data, error: null }); })
      .catch(error => { if (!cancelled) setResult({ url, data: null, error: error?.message ?? "Failed to load sales" }); });
    return () => { cancelled = true; };
  }, [url]);

  const current = result?.url === url ? result : null;
  return { data: current?.data ?? null, isLoading: Boolean(url && !current), error: current?.error ?? null };
}

export function useInvoiceItems(invoiceId: number | null) {
  const [data, setData] = useState<any[] | null>(null);
  const [isLoading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!invoiceId) {
      setData(null);
      return;
    }
    let cancelled = false;
    const fetchItems = async () => {
      setLoading(true);
      setError(null);
      try {
        const res = await apiJson<any>(`/api/invoices/${invoiceId}`);
        if (!cancelled) setData(res.items || []);
      } catch (e: any) {
        if (!cancelled) setError(e?.message ?? "Failed to load items");
      } finally {
        if (!cancelled) setLoading(false);
      }
    };
    fetchItems();
    return () => { cancelled = true; };
  }, [invoiceId]);

  return { data, isLoading, error };
}

