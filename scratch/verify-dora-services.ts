import "dotenv/config";
import { db, pool } from "../server/db.js";
import { and, eq, inArray } from "drizzle-orm";
import { products } from "../shared/schema.js";

async function main() {
  const rows = await db
    .select({
      id: products.id,
      name: products.name,
      category: products.category,
      price: products.price,
      isForSale: products.isForSale,
    })
    .from(products)
    .where(and(eq(products.companyId, 163), inArray(products.category, ["Ranking Fees", "Parking Fees", "Vending Fees", "Pay Toilets and Bathrooms"])));

  console.table(rows);
  await pool.end();
}
main().catch((error) => { console.error(error); process.exit(1); });
