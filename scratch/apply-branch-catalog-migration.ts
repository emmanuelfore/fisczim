import "dotenv/config";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { db, pool } from "../server/db.js";
import { sql } from "drizzle-orm";

async function main() {
  const file = resolve(process.cwd(), "migrations/0123_branch_product_catalog.sql");
  const migration = readFileSync(file, "utf8");
  await db.execute(sql.raw(migration));
  console.log("Applied migrations/0123_branch_product_catalog.sql");
  await pool.end();
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
