import "dotenv/config";
import { db } from "../server/db.js";
import { sql } from "drizzle-orm";

async function main() {
  const tables = await db.execute(sql`
    select table_name from information_schema.tables
    where table_schema='public' and (table_name ilike '%branch%' or table_name ilike '%product%')
    order by table_name
  `);
  console.log(tables.rows.map((r: any) => r.table_name).join("\n"));
  process.exit(0);
}
main().catch((e) => { console.error(e); process.exit(1); });
