interface ReceiptOrganization {
  name?: string | null;
  tradingName?: string | null;
  address?: string | null;
  city?: string | null;
  province?: string | null;
  phone?: string | null;
  email?: string | null;
}

interface ReceiptBranch extends ReceiptOrganization {
  receiptName?: string | null;
  receiptLegalName?: string | null;
}

export function getReceiptIdentity(company: ReceiptOrganization, branch?: ReceiptBranch | null) {
  const legalName = branch?.receiptLegalName?.trim() || company.name?.trim() || "";
  const displayName = (branch
    ? branch.receiptName?.trim() || branch.name?.trim()
    : company.tradingName?.trim()) || "";
  const branchAddress = [branch?.address, branch?.city, branch?.province]
    .map(value => value?.trim() || "").filter(Boolean);
  const companyAddress = [company.address, company.city, company.province]
    .map(value => value?.trim() || "").filter(Boolean);

  return {
    legalName,
    displayName: displayName.toLowerCase() === legalName.toLowerCase() ? "" : displayName,
    addressLines: branchAddress.length ? branchAddress : companyAddress,
    phone: branch?.phone?.trim() || company.phone?.trim(),
    email: branch?.email?.trim() || company.email?.trim(),
  };
}
