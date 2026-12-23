import { describe, expect, test, vi } from "vitest";
vi.mock("../lib/permissions.js", () => ({ getUserPermissions: vi.fn(async () => new Set()) }));
import { keepHiddenEmailSecrets, roleMayHoldSigningKey, withoutSecrets } from "../lib/company-secrets.js";

const row = { id: 1, name: "Shop", zimraPrivateKey: "KEY", fdmsApiKey: "F", apiKey: "A", emailSettings: { provider: "smtp", apiKey: "M", fromEmail: "a@example.test" } };

describe("company secrets", () => {
  test("nothing secret by default", () => {
    expect(withoutSecrets(row)).toEqual({ id: 1, name: "Shop", emailSettings: { provider: "smtp", fromEmail: "a@example.test" } });
  });
  test("the signing key stays out even for administrators", () => {
    const shown = withoutSecrets(row, { organization: true, fiscal: true });
    expect(shown).not.toHaveProperty("zimraPrivateKey");
    expect(shown).toMatchObject({ fdmsApiKey: "F", apiKey: "A", emailSettings: { apiKey: "M" } });
  });
  test("saving a form that did not show the mail key keeps it", () => {
    expect(keepHiddenEmailSecrets({ provider: "smtp", fromEmail: "b@example.test" }, row.emailSettings))
      .toEqual({ provider: "smtp", fromEmail: "b@example.test", apiKey: "M" });
  });
  test("only a manager's till may sign offline", () => {
    expect(["owner", "admin", "manager", "cashier", "sales", null].map((role) => roleMayHoldSigningKey({}, role)))
      .toEqual([true, true, true, false, false, false]);
  });
});
