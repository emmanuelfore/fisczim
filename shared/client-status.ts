/** Kept in companies.subscriptionStatus. Buying or recording a new licence sets it back to "active". */
export const NON_OPERATIONAL = "non_operational";

export function isNonOperational(company: { subscriptionStatus?: string | null } | null | undefined): boolean {
  return company?.subscriptionStatus === NON_OPERATIONAL;
}

/** The status a client goes back to: active while the licence already paid for still runs. */
export function statusOnReturn(subscriptionEndDate: Date | string | null | undefined, now = new Date()): "active" | "inactive" {
  return subscriptionEndDate && new Date(subscriptionEndDate) > now ? "active" : "inactive";
}
