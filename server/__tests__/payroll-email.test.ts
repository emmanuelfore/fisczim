import { afterEach, describe, it, expect, vi } from "vitest";

const send = vi.hoisted(() => vi.fn());
vi.mock("resend", () => ({ Resend: class { emails = { send }; } }));
import { sendPayslipEmail } from "../email.js";

afterEach(() => { vi.unstubAllEnvs(); send.mockReset(); });

describe("payslip delivery reporting", () => {
  it("fails without credentials instead of reporting delivery", async () => {
    vi.stubEnv("RESEND_API_KEY", "");
    await expect(sendPayslipEmail("test@example.com", "Employee", "December", Buffer.from("pdf"))).rejects.toThrow("not configured");
    expect(send).not.toHaveBeenCalled();
  });

  it("reports provider refusal as failure", async () => {
    send.mockResolvedValue({ error: { message: "Sender unverified" } });
    await expect(sendPayslipEmail("test@example.com", "Employee", "December", Buffer.from("pdf"), { apiKey: "test", fromEmail: "payroll@example.com" })).rejects.toThrow("Sender unverified");
  });

  it("returns acceptance only when the provider accepts", async () => {
    send.mockResolvedValue({ data: { id: "test" }, error: null });
    await expect(sendPayslipEmail("test@example.com", "Employee", "December", Buffer.from("pdf"), { apiKey: "test", fromEmail: "payroll@example.com" })).resolves.toEqual({ data: { id: "test" }, error: null });
  });

  it("sends a private link without attaching a PDF", async () => {
    send.mockResolvedValue({ data: { id: "test" }, error: null });
    await sendPayslipEmail("test@example.com", "Employee", "December", Buffer.alloc(0), { apiKey: "test", fromEmail: "payroll@example.com" }, "https://payroll.fiscalstack.co.zw/api/public/payroll/payslip/signed-token");
    const payload = send.mock.calls[0][0];
    expect(payload.html).toContain("/payslip/signed-token");
    expect(payload.attachments).toEqual([]);
  });
});
