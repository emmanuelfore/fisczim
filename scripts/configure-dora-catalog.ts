/**
 * One-off configuration for Dora's Kitchen (company 163).
 *
 * Branch catalogues:
 *   Ranking                    -> Ranking / Parking / Vending fees
 *   Pay Toilets and Bathrooms  -> Toilet and Bath
 *   Restaurant                 -> food and beverage products
 *
 * Also re-enables POS visibility for the ranking and toilet services, which
 * were previously saved with is_for_sale = false.
 */
import "dotenv/config";
import { and, eq } from "drizzle-orm";
import { db, pool } from "../server/db.js";
import { branches, products } from "../shared/schema.js";
import { storage } from "../server/storage.js";

const COMPANY_ID = 163;

const RANKING_CATEGORIES = new Set(["Ranking Fees", "Parking Fees", "Vending Fees"]);
const TOILET_CATEGORIES = new Set(["Pay Toilets and Bathrooms"]);

function isTestProduct(name: string) {
  return /^test\b/i.test(name.trim());
}

async function main() {
  const companyBranches = await db
    .select()
    .from(branches)
    .where(eq(branches.companyId, COMPANY_ID));

  const companyProducts = await db
    .select()
    .from(products)
    .where(and(eq(products.companyId, COMPANY_ID), eq(products.isActive, true)));

  const branchByName = new Map(companyBranches.map((branch) => [branch.name.toLowerCase(), branch]));

  const ranking = companyProducts.filter(
    (product) => product.category && RANKING_CATEGORIES.has(product.category),
  );
  const toilets = companyProducts.filter(
    (product) => product.category && TOILET_CATEGORIES.has(product.category),
  );
  const restaurant = companyProducts.filter((product) => {
    if (isTestProduct(product.name)) return false;
    return !(
      product.category &&
      (RANKING_CATEGORIES.has(product.category) || TOILET_CATEGORIES.has(product.category))
    );
  });

  const assignments: Array<{ branchName: string; productIds: number[] }> = [
    { branchName: "ranking", productIds: ranking.map((product) => product.id) },
    { branchName: "pay toilets and bathrooms", productIds: toilets.map((product) => product.id) },
    { branchName: "restaurant", productIds: restaurant.map((product) => product.id) },
  ];

  // Services do not need stock tracking, but they must be marked for sale to
  // appear on the POS product grid.
  for (const product of [...ranking, ...toilets]) {
    if (product.isForSale !== true) {
      await db.update(products).set({ isForSale: true }).where(eq(products.id, product.id));
    }
  }

  for (const assignment of assignments) {
    const branch = branchByName.get(assignment.branchName);
    if (!branch) {
      console.warn(`Branch not found: ${assignment.branchName}`);
      continue;
    }
    await storage.setBranchProductIds(branch.id, assignment.productIds, true);
    console.log(
      `${branch.name}: ${assignment.productIds.length} product(s) assigned`,
    );
  }

  const bakery = branchByName.get("bakery");
  if (bakery) {
    const bakeryProducts = companyProducts.filter(
      (product) =>
        /bakery|bread|cake|pastr|doughnut|donut|bun\b/i.test(
          `${product.name} ${product.category ?? ""}`,
        ),
    );
    await storage.setBranchProductIds(
      bakery.id,
      bakeryProducts.map((product) => product.id),
      true,
    );
    console.log(`${bakery.name}: ${bakeryProducts.length} bakery product(s) assigned`);
  } else {
    console.log("No Bakery branch exists for this company; nothing to assign.");
  }

  await pool.end();
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
