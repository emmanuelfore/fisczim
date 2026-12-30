import "dotenv/config";
import { db } from "../server/db";
import { sql } from "drizzle-orm";

db.execute(
  sql`ALTER TABLE payroll_company_settings
 ADD COLUMN IF NOT EXISTS allow_run_self_approval boolean NOT NULL DEFAULT false,
 ADD COLUMN IF NOT EXISTS bank_templates jsonb NOT NULL DEFAULT '[]'::jsonb`,
)
  .then(() =>
    db.execute(
      sql`ALTER TABLE employees ADD COLUMN IF NOT EXISTS employee_bp_number text`,
    ),
  )
  .then(() => process.exit(0))
  .catch((error) => {
    console.error(error.message);
    process.exit(1);
  });
