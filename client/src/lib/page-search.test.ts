import { describe, expect, test } from "vitest";
import { findPages } from "./page-search";

const menu = [
  { label: "Dashboard", href: "/dashboard" },
  { label: "Sales", children: [{ label: "Invoices", href: "/invoices" }, { label: "Sales Reports", href: "/sales-reports" }] },
  { label: "Reports", children: [{ label: "VAT Return", href: "/vat" }, { label: "Invoices", href: "/invoices" }] },
];

describe("header page search", () => {
  test("finds nested pages once, whatever the case", () => {
    expect(findPages(menu, "INVOICE").map((page) => page.href)).toEqual(["/invoices"]);
  });
  test("puts name matches ahead of section matches", () => {
    expect(findPages(menu, "reports").map((page) => page.href)).toEqual(["/sales-reports", "/vat"]);
  });
  test("returns nothing for a blank or unknown query", () => {
    expect(findPages(menu, "  ")).toEqual([]);
    expect(findPages(menu, "zebra")).toEqual([]);
  });
});
