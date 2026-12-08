import "dotenv/config";
import { db } from "../server/db.js";
import { sql } from "drizzle-orm";

async function main() {
  const companies = await db.execute(sql`
    select id, name, trading_name, city, app_mode, restaurant_settings
    from companies
    where name ilike '%dora%' or trading_name ilike '%dora%'
    order by id
  `);
  console.log("COMPANIES", companies.rows);

  const ids = (companies.rows as any[]).map((r) => r.id);
  if (!ids.length) {
    const all = await db.execute(sql`select id, name, trading_name from companies order by id desc limit 20`);
    console.log("LATEST COMPANIES", all.rows);
    process.exit(0);
  }

  const branchRows = await db.execute(sql`
    select b.id, b.company_id, b.name, b.code, b.is_active,
           (select count(*) from branch_stocks bs where bs.branch_id = b.id) as branch_stock_rows,
           (select count(*) from inventory_locations il where il.branch_id = b.id) as locations
    from branches b
    where b.company_id = any(${sql.raw(`array[${ids.join(",")}]`)})
    order by b.id
  `);
  console.log("BRANCHES", branchRows.rows);

  const products = await db.execute(sql`
    select id, company_id, name, sku, category, price, product_type, is_active, is_for_sale,
           is_tracked, stock_level
    from products
    where company_id = any(${sql.raw(`array[${ids.join(",")}]`)})
    order by category nulls last, name
  `);
  console.log("PRODUCTS", JSON.stringify(products.rows, null, 2));

  const locs = await db.execute(sql`
    select il.id, il.company_id, il.branch_id, il.name, il.type
    from inventory_locations il
    where il.company_id = any(${sql.raw(`array[${ids.join(",")}]`)})
    order by il.branch_id nulls first, il.id
  `);
  console.log("LOCATIONS", locs.rows);

  process.exit(0);
}
main().catch((e) => {
  console.error(e);
  process.exit(1);
});
