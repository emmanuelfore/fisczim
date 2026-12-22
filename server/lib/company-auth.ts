import type { NextFunction, Request, Response } from "express";
import { guardMiddleware } from "./guard-middleware.js";

type CompanyLike = {
  id: number;
  name?: string | null;
  tradingName?: string | null;
  cfg1?: boolean | null;
};

type CompanyMembership = {
  id: number;
  role?: string | null;
};

type UserLike = {
  id?: string | null;
  email?: string | null;
  isSuperAdmin?: boolean | null;
};

export type CompanyScopedRequest = Request & {
  company?: CompanyLike;
  apiKeyCompanyId?: number;
  user?: UserLike & { companyId?: number | null; isApiKey?: boolean };
  isAuthenticated?: () => boolean;
};

export interface CompanyAuthStorage {
  getCompanyByApiKey(apiKey: string): Promise<CompanyLike | undefined>;
  getCompany(companyId: number): Promise<CompanyLike | undefined>;
  getCompanies(userId: string): Promise<CompanyMembership[]>;
}

// Removed: hardcoded Base64 email check — use isSuperAdmin role instead
const SYSTEM_ADMIN_ONLY_COMPANIES = new Set([
  "goosehill trading",
  "glorious tire services",
  "spares arena",
]);

const API_KEY_PATH_ALLOWLIST = [
  /^\/api\/v1(?:\/|$)/,
  /^\/api\/zimra(?:\/|$)/,
  // The /api/fiscal alias always rewrites to /api/companies/{key company}/zimra
  // before dispatch, so the tenant cannot be influenced by the caller.
  /^\/api\/fiscal(?:\/|$)/,
  /^\/api\/companies\/\d+\/zimra(?:\/|$)/,
];

function normalizePath(req: Pick<Request, "originalUrl" | "path">): string {
  return String(req.originalUrl || req.path || "").split("?")[0];
}

// Deprecated: use user.isSuperAdmin instead of email-based check
export function isSystemAdminEmail(email?: string | null): boolean {
  if (!email) return false;
  return email.trim().toLowerCase() === "admin@zimra.co.zw";
}

function extractCompanyPathSegment(req: Pick<Request, "originalUrl" | "path">): string | undefined {
  const path = normalizePath(req);
  const match = path.match(/^\/api\/companies\/([^/]+)(?:\/|$)/);
  return match ? match[1] : undefined;
}

function isCanonicalNumericSegment(segment: string): boolean {
  return /^\d+$/.test(segment);
}

export function resolveRequestedCompanyId(
  req: Pick<Request, "params" | "originalUrl" | "path">,
): number | undefined {
  const companyIdParam = req.params?.companyId;
  if (companyIdParam !== undefined) {
    const parsed = Number(companyIdParam);
    return Number.isInteger(parsed) && parsed > 0 ? parsed : undefined;
  }

  const rawSegment = extractCompanyPathSegment(req);
  if (rawSegment !== undefined) {
    let decoded = rawSegment;
    try {
      decoded = decodeURIComponent(rawSegment);
    } catch {
      return undefined;
    }
    const parsed = Number(decoded);
    return Number.isInteger(parsed) && parsed > 0 ? parsed : undefined;
  }

  return undefined;
}

export function isApiKeyRouteAllowed(req: Pick<Request, "originalUrl" | "path">): boolean {
  const path = normalizePath(req);
  return API_KEY_PATH_ALLOWLIST.some((pattern) => pattern.test(path));
}

export function attachApiKeyContext(req: CompanyScopedRequest, company: CompanyLike) {
  req.company = company;
  req.apiKeyCompanyId = company.id;

  if (!req.user) {
    req.user = { companyId: company.id, isApiKey: true } as any;
  }
}


const COMPANY_MEMBERSHIP_CACHE_TTL_MS = 10_000;
const companyMembershipCache = new Map<string, { expiresAt: number; companies: CompanyMembership[] }>();

export async function getCachedUserCompanies(
  storage: CompanyAuthStorage,
  userId: string,
): Promise<CompanyMembership[]> {
  if (process.env.NODE_ENV !== "production") {
    return storage.getCompanies(userId);
  }
  const now = Date.now();
  const cached = companyMembershipCache.get(userId);
  if (cached && cached.expiresAt > now) {
    return cached.companies;
  }
  const companies = await storage.getCompanies(userId);
  if (companyMembershipCache.size > 500) {
    companyMembershipCache.clear();
  }
  companyMembershipCache.set(userId, { expiresAt: now + COMPANY_MEMBERSHIP_CACHE_TTL_MS, companies });
  return companies;
}

export async function checkCompanyAccess(
  storage: CompanyAuthStorage,
  user: UserLike | undefined,
  companyId: number,
): Promise<boolean> {
  if (!user) return false;

  if (user.isSuperAdmin) {
    if (isSystemAdminEmail(user.email)) return true;

    const company = await storage.getCompany(companyId);
    if (!company || company.cfg1 === false) return false;

    const companyName = (company.name || "").toLowerCase();
    const tradingName = (company.tradingName || "").toLowerCase();
    return !(
      SYSTEM_ADMIN_ONLY_COMPANIES.has(companyName) ||
      SYSTEM_ADMIN_ONLY_COMPANIES.has(tradingName)
    );
  }

  if (!user.id) return false;
  const userCompanies = await getCachedUserCompanies(storage, user.id);
  return userCompanies.some((company) => company.id === companyId);
}

export function createRequireAuthOrApiKey(storage: CompanyAuthStorage) {
  return guardMiddleware("requireAuthOrApiKey", async function requireAuthOrApiKey(
    req: CompanyScopedRequest,
    res: Response,
    next: NextFunction,
  ) {
    const apiKey = req.headers["x-api-key"];
    const rawCompanySegment = extractCompanyPathSegment(req);
    if (rawCompanySegment !== undefined && !isCanonicalNumericSegment(rawCompanySegment)) {
      return res.status(400).json({ message: "Invalid company ID" });
    }
    const requestedCompanyId = resolveRequestedCompanyId(req);

    if (typeof apiKey === "string" && apiKey.trim()) {
      const company = await storage.getCompanyByApiKey(apiKey);
      if (!company) {
        return res.status(401).json({ message: "Unauthorized: Invalid API key" });
      }

      if (!isApiKeyRouteAllowed(req)) {
        return res.status(403).json({ message: "Forbidden: API key access is not allowed for this route" });
      }

      if (requestedCompanyId && requestedCompanyId !== company.id) {
        return res.status(403).json({ message: "Forbidden: API key does not belong to this company" });
      }

      attachApiKeyContext(req, company);
      return next();
    }

    if (!req.isAuthenticated || !req.isAuthenticated()) {
      return res.status(401).json({ message: "Unauthorized: Authentication required" });
    }

    if (rawCompanySegment !== undefined && !requestedCompanyId) {
      return res.status(400).json({ message: "Invalid company ID" });
    }

    if (requestedCompanyId) {
      const hasAccess = await checkCompanyAccess(storage, req.user, requestedCompanyId);
      if (!hasAccess) {
        return res.status(403).json({
          code: "COMPANY_ACCESS_DENIED",
          message: "Forbidden: You do not have access to this company",
        });
      }
    }

    return next();
  });
}

export function createRequireOwner(storage: CompanyAuthStorage) {
  return guardMiddleware("requireOwner", async function requireOwner(
    req: CompanyScopedRequest,
    res: Response,
    next: NextFunction,
  ) {
    if (!req.isAuthenticated || !req.isAuthenticated()) {
      return res.status(401).json({ message: "Unauthorized: Authentication required" });
    }

    const rawCompanySegment = extractCompanyPathSegment(req);
    if (rawCompanySegment !== undefined && !isCanonicalNumericSegment(rawCompanySegment)) {
      return res.status(400).json({ message: "Invalid company ID" });
    }

    const companyId = resolveRequestedCompanyId(req);
    if (rawCompanySegment !== undefined && !companyId) {
      return res.status(400).json({ message: "Invalid company ID" });
    }
    if (companyId) {
      const hasAccess = await checkCompanyAccess(storage, req.user, companyId);
      if (!hasAccess) {
        return res.status(403).json({
          code: "COMPANY_ACCESS_DENIED",
          message: "Forbidden: You do not have access to this company",
        });
      }
    }

    if (req.user?.isSuperAdmin) {
      return next();
    }

    if (!companyId || !req.user?.id) {
      return res.status(403).json({ message: "Forbidden: Company ownership required" });
    }

    const companies = await storage.getCompanies(req.user.id);
    const userCompany = companies.find((company) => company.id === companyId);
    if (!userCompany || (userCompany.role !== "owner" && userCompany.role !== "admin")) {
      return res.status(403).json({ message: "Forbidden: Owner or admin access required for this company" });
    }

    return next();
  });
}
