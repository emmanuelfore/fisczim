import "dotenv/config";
import { readFileSync } from "node:fs";
import { db, pool } from "../server/db.js";
import { sql } from "drizzle-orm";

async function main() {
  const migration = readFileSync("migrations/0125_branch_base_currency.sql", "utf8");
  for (const statement of migration.split(";").map((part) => part.trim()).filter(Boolean)) {
    await db.execute(sql.raw(statement));
  }
  console.log("Branch base currency migration applied");
}

main()
  .catch((error) => {
    console.error("Branch base currency migration failed", error);
    process.exitCode = 1;
  })
  .finally(() => pool.end());
