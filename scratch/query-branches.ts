import "dotenv/config";
import { db } from "../server/db.js";
import { sql } from "drizzle-orm";

async function main() {
  const b = await db.execute(sql`
    select b.id, b.company_id, c.name as company_name, b.name, b.code, b.is_active
    from branches b join companies c on c.id=b.company_id
    where b.name ilike '%bakery%' or b.name ilike '%restaurant%' or b.name ilike '%toilet%' or b.name ilike '%ranking%'
    order by b.company_id, b.id
  `);
  console.log(b.rows);
  process.exit(0);
}
main().catch((e) => { console.error(e); process.exit(1); });
