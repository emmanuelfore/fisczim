import { Router } from "express";
import { z } from "zod";
import { storage } from "../storage.js";
import { normalizePartnershipSettings, partnershipSettingsSchema } from "../../shared/partnership.js";

const partnerSchema = z.object({
  name: z.string().trim().min(2),
  tradingName: z.string().nullish(),
  logoUrl: z.string().nullish(),
  tin: z.string().nullish(),
  vatNumber: z.string().nullish(),
  displayLabel: z.string().nullish(),
  // The column comes back from the database as text and the form returns it unchanged.
  defaultRevenueSharePercent: z.coerce.number().min(0).max(100).optional(),
  ownerGroupMatch: z.string().nullish(),
  invoiceTemplate: z.string().nullish(),
  notes: z.string().nullish(),
});

const fail = (res: any, err: any) => {
  if (err instanceof z.ZodError) {
    return res.status(400).json({ message: err.errors.map((e) => `${e.path.join(".")}: ${e.message}`).join(", ") });
  }
  if (err?.message === "Partner not found") return res.status(404).json({ message: err.message });
  console.error("[partnerships]", err);
  return res.status(500).json({ message: "The partner change could not be saved" });
};

// The guard must verify that the caller belongs to the company in the path, not only
// that they are signed in.
export function createPartnershipsRouter(requireCompanyAccess: (req: any, res: any, next: any) => void) {
  const router = Router();

  router.get("/companies/:companyId/partners", requireCompanyAccess, async (req: any, res) => {
    try {
      const companyId = Number(req.params.companyId);
      const partners = await storage.getCompanyPartners(companyId);
      res.json(partners);
    } catch (err: any) {
      res.status(500).json({ message: err.message });
    }
  });

  router.post("/companies/:companyId/partners", requireCompanyAccess, async (req: any, res) => {
    try {
      const companyId = Number(req.params.companyId);
      const body = partnerSchema.parse(req.body);

      const partner = await storage.createCompanyPartner(companyId, {
        ...body,
        defaultRevenueSharePercent: body.defaultRevenueSharePercent != null
          ? String(body.defaultRevenueSharePercent)
          : undefined,
      });
      res.status(201).json(partner);
    } catch (err: any) {
      fail(res, err);
    }
  });

  router.patch("/companies/:companyId/partners/:partnerId", requireCompanyAccess, async (req: any, res) => {
    try {
      const companyId = Number(req.params.companyId);
      const partnerId = Number(req.params.partnerId);
      const { defaultRevenueSharePercent, ...rest } = partnerSchema.partial()
        .extend({ isActive: z.boolean().optional() }).parse(req.body);
      const partner = await storage.updateCompanyPartner(partnerId, companyId, {
        ...rest,
        ...(defaultRevenueSharePercent === undefined ? {} : { defaultRevenueSharePercent: String(defaultRevenueSharePercent) }),
      } as any);
      res.json(partner);
    } catch (err: any) {
      fail(res, err);
    }
  });

  router.delete("/companies/:companyId/partners/:partnerId", requireCompanyAccess, async (req: any, res) => {
    try {
      const companyId = Number(req.params.companyId);
      const partnerId = Number(req.params.partnerId);
      await storage.deactivateCompanyPartner(partnerId, companyId);
      res.json({ message: "Partner deactivated" });
    } catch (err: any) {
      fail(res, err);
    }
  });

  router.get("/companies/:companyId/partnership-settings", requireCompanyAccess, async (req: any, res) => {
    try {
      const companyId = Number(req.params.companyId);
      const company = await storage.getCompany(companyId);
      if (!company) return res.status(404).json({ message: "Company not found" });
      res.json(normalizePartnershipSettings(company.partnershipSettings));
    } catch (err: any) {
      res.status(500).json({ message: err.message });
    }
  });

  router.patch("/companies/:companyId/partnership-settings", requireCompanyAccess, async (req: any, res) => {
    try {
      const companyId = Number(req.params.companyId);
      const settings = partnershipSettingsSchema.parse(req.body);
      const company = await storage.updateCompany(companyId, { partnershipSettings: settings as any });
      res.json(normalizePartnershipSettings(company.partnershipSettings));
    } catch (err: any) {
      res.status(400).json({ message: err.message });
    }
  });

  router.get("/companies/:companyId/reports/partnership-sales", requireCompanyAccess, async (req: any, res) => {
    try {
      const companyId = Number(req.params.companyId);
      const startDate = req.query.startDate ? new Date(req.query.startDate as string) : new Date(0);
      const endDate = req.query.endDate ? new Date(req.query.endDate as string) : new Date();
      endDate.setHours(23, 59, 59, 999);
      const partnerId = req.query.partnerId ? Number(req.query.partnerId) : undefined;
      const data = await storage.getReportPartnershipSales(companyId, startDate, endDate, partnerId);
      res.json(data);
    } catch (err: any) {
      res.status(500).json({ message: err.message });
    }
  });

  return router;
}
