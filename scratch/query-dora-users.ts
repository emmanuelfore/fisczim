import "dotenv/config";
import { db } from "../server/db.js";
import { sql } from "drizzle-orm";

async function main() {
  const users = await db.execute(sql`
    select u.id, u.username, u.name, u.email, cu.company_id, cu.role as company_role,
           u.owner_group_scope, cu.access_role_id
    from users u
    left join company_users cu on cu.user_id = u.id
    where cu.company_id = 163
    order by u.id
  `);
  console.log("USERS", users.rows);

  const bu = await db.execute(sql`
    select bu.*, b.name as branch_name
    from branch_users bu
    join branches b on b.id = bu.branch_id
    where b.company_id = 163
    order by bu.user_id, bu.branch_id
  `);
  console.log("BRANCH USERS", bu.rows);

  const roles = await db.execute(sql`
    select id, company_id, name, permissions from company_access_roles where company_id = 163 order by id
  `);
  console.log("ROLES", roles.rows);

  const company = await db.execute(sql`
    select id, name, currency, vat_enabled, vat_registered, app_mode, pos_settings, restaurant_settings
    from companies where id = 163
  `);
  console.log("COMPANY", company.rows);

  process.exit(0);
}
main().catch((e) => { console.error(e); process.exit(1); });
