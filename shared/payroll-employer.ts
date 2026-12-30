import { z } from "zod";
export const employerLabels = {
  name: "Employer name",
  bpNumber: "Employer BP",
  tin: "Employer TIN",
  nssaEmployerNumber: "NSSA registration",
  address: "Address",
  phone: "Payroll phone",
  email: "Payroll email",
};
export const employerKeys = Object.keys(
  employerLabels,
) as (keyof typeof employerLabels)[];
const line = z
  .string()
  .trim()
  .max(100)
  .regex(/^[^\u0000-\u001F]*$/);
const code = line.refine(
  (s) => /^[A-Za-z0-9 /-]{0,32}$/.test(s),
  "Use letters, numbers, spaces, / or -",
);
export const employerSchema = z
  .object({
    name: line,
    bpNumber: code,
    tin: code,
    nssaEmployerNumber: code,
    address: line,
    phone: line.max(32),
    email: z.union([z.literal(""), z.string().email().max(100)]),
    logoUrl: z
      .string()
      .max(190000)
      .regex(/^(?:data:image\/png;base64,iVBORw0KGgo[A-Za-z0-9+/]*={0,2})?$/),
  })
  .strict();
export type Employer = z.infer<typeof employerSchema>;
export function resolveEmployer(
  company: any,
  profile: Partial<Employer> = {},
): Employer {
  const resolved = {} as Employer;
  for (const k of employerKeys)
    resolved[k] = profile[k]?.trim() || company?.[k] || "";
  const src = profile.logoUrl || company?.logoUrl || "";
  resolved.logoUrl =
    /^(?:data:image\/(?:png|jpeg);base64,[A-Za-z0-9+/]+=*|\/uploads\/(?:logos\/)?[\w.-]+\.(?:jpe?g|png))$/i.test(
      src,
    )
      ? src
      : "";
  return resolved;
}
export function employerLines(e: Employer) {
  return [
    [
      e.bpNumber && "Employer BP " + e.bpNumber,
      e.tin && "TIN " + e.tin,
      e.nssaEmployerNumber && "NSSA registration " + e.nssaEmployerNumber,
    ],
    [e.address, e.phone, e.email],
  ]
    .map((a) => a.filter(Boolean).join("  |  "))
    .filter(Boolean);
}
