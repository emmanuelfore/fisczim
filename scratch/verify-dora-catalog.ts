import "dotenv/config";
import { db, pool } from "../server/db.js";
import { storage } from "../server/storage.js";
import { branches } from "../shared/schema.js";
import { eq } from "drizzle-orm";

async function main() {
  const companyBranches = await db.select().from(branches).where(eq(branches.companyId, 163));
  for (const branch of companyBranches) {
    const items = await storage.getProducts(163, branch.id);
    const byCategory = new Map<string, number>();
    for (const item of items) {
      const key = item.category || "Uncategorised";
      byCategory.set(key, (byCategory.get(key) || 0) + 1);
    }
    console.log(`\n${branch.name} (enabled=${branch.productCatalogEnabled}) -> ${items.length} products`);
    for (const [category, count] of byCategory) console.log(`  ${category}: ${count}`);
    console.log(`  e.g. ${items.slice(0, 5).map((item) => item.name).join(", ")}`);
  }
  await pool.end();
}
main().catch((error) => { console.error(error); process.exit(1); });
