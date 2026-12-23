import { getUserPermissions } from "./permissions.js";

/**
 * Company and branch rows also hold credentials. Everybody who can sign in reads
 * those rows (name, logo, receipt settings), so credentials are removed on the way
 * out and only shown to the people who administer them.
 *
 * The fiscal signing key is never part of a company or branch response. Tills that
 * sign while offline get it from /fiscal-context, which has its own role check.
 */
export type SecretAccess = { organization: boolean; fiscal: boolean };

const NO_SECRETS: SecretAccess = { organization: false, fiscal: false };

export async function secretAccessFor(user: any, companyId: number): Promise<SecretAccess> {
  if (!user?.id) return NO_SECRETS;
  if (user.isSuperAdmin) return { organization: true, fiscal: true };
  const held = await getUserPermissions(user.id, companyId, false);
  const organization = held.has("settings.organization");
  return { organization, fiscal: organization || held.has("settings.zimra") || held.has("compliance.manage") };
}

const EMAIL_SECRET = /key|pass|secret|token/i;

export function withoutSecrets<T extends Record<string, any>>(row: T, access: SecretAccess = NO_SECRETS): T {
  const { zimraPrivateKey: _signingKey, _x: _hidden, ...safe } = row as any;
  if (!access.fiscal) delete safe.fdmsApiKey;
  if (!access.organization) {
    delete safe.apiKey;
    if (safe.emailSettings && typeof safe.emailSettings === "object") {
      safe.emailSettings = Object.fromEntries(
        Object.entries(safe.emailSettings).filter(([name]) => !EMAIL_SECRET.test(name)),
      );
    }
  }
  return safe;
}

/** Someone who was not shown an email credential must not erase it by saving the form. */
export function keepHiddenEmailSecrets(incoming: any, stored: any): any {
  if (!incoming || typeof incoming !== "object" || !stored || typeof stored !== "object") return incoming;
  const hidden = Object.entries(stored).filter(([name]) => EMAIL_SECRET.test(name) && !incoming[name]);
  return { ...incoming, ...Object.fromEntries(hidden) };
}

/** Same as withoutSecrets for a list that may span several companies. */
export async function listWithoutSecrets<T extends Record<string, any>>(rows: T[], user: any, companyIdOf: (row: T) => number): Promise<T[]> {
  const byCompany = new Map<number, SecretAccess>();
  const result: T[] = [];
  for (const row of rows) {
    const companyId = companyIdOf(row);
    let access = byCompany.get(companyId);
    if (!access) byCompany.set(companyId, access = await secretAccessFor(user, companyId));
    result.push(withoutSecrets(row, access));
  }
  return result;
}

/** Roles whose device may sign receipts without the server. */
export function roleMayHoldSigningKey(user: any, role: string | null | undefined): boolean {
  return Boolean(user?.isSuperAdmin || role === "owner" || role === "admin" || role === "manager");
}
