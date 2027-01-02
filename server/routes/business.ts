import { Router } from "express";
import { randomUUID } from "node:crypto";
import { z } from "zod";
import { sql } from "drizzle-orm";
import { db } from "../db.js";
import { logAction } from "../audit.js";
import { userHasPermission } from "../lib/permissions.js";

const periods = ["day", "week", "month", "year"] as const;
const metrics = [
  "received",
  "revenue",
  "expenses",
  "saved",
  "net",
  "customers",
] as const;
const company = 18; // Internal opt-in for FiscalStack Solutions only.
const getToday = () =>
  new Intl.DateTimeFormat("sv-SE", { timeZone: "Africa/Harare" }).format(
    new Date(),
  );
const cash = sql`a.code in ('1000','1001')`;
// FiscalStack Solutions excluded the 2 Jan 2027 expense #103 from this tracker only.
const excludedJournal = 74893;
const posted = sql`from journal_entries j join ledger_entries l on j.id=l.journal_entry_id
 join accounts a on a.id=l.account_id and a.company_id=j.company_id
 where j.company_id=${company} and j.status='POSTED' and l.currency='USD'
 and j.id <> ${excludedJournal} and j.reversal_of_journal_entry_id is distinct from ${excludedJournal}`;
const date = sql`(j.entry_date at time zone 'UTC' at time zone 'Africa/Harare')::date`;
const movement = sql`case when l.type='DEBIT' then l.amount else -l.amount end`;
// First day of the internal cash tracker. Historical GL reports retain all postings.
const trackerStart = "2027-01-01";
const balance =
  () => sql`select coalesce(sum(${movement}),0) total ${posted}
   and ${cash} and ${date}>=${trackerStart} and ${date}<=${getToday()}`;
const savings = sql`select coalesce(sum(amount),0) total from business_plans where company_id=${company} and kind='reserve' and starts>=${trackerStart}`;
function bounds(period: (typeof periods)[number], on: string) {
  const start = new Date(on + "T00:00:00Z");
  if (!Number.isFinite(+start) || start.toISOString().slice(0, 10) !== on)
    throw new Error("Invalid date");
  if (period === "week")
    start.setUTCDate(start.getUTCDate() - ((start.getUTCDay() + 6) % 7));
  if (period === "month" || period === "year") start.setUTCDate(1);
  if (period === "year") start.setUTCMonth(0);
  const end = new Date(start);
  if (period === "month" || period === "year")
    end.setUTCMonth(end.getUTCMonth() + (period === "year" ? 12 : 1));
  else end.setUTCDate(end.getUTCDate() + (period === "week" ? 7 : 1));
  return [start.toISOString().slice(0, 10), end.toISOString().slice(0, 10)];
}

export function businessRoutes(
  access: (
    req: any,
    res: any,
    id: number,
    permission: string,
  ) => Promise<boolean>,
) {
  const router = Router({ mergeParams: true });
  const wrap =
    (fn: (req: any, res: any) => Promise<any>) =>
    async (req: any, res: any) => {
      try {
        if (Number(req.params.companyId) !== company)
          return res.sendStatus(404);
        if (!(await access(req, res, company, "nav.dashboard"))) return;
        const ok = await db.execute(
          sql`select id from companies where id=${company} and name='FiscalStack Solutions' and currency='USD'`,
        );
        if (!ok.rows.length) return res.sendStatus(404);
        res.setHeader("Cache-Control", "private, no-store");
        await fn(req, res);
      } catch (e: any) {
        if (e.message === "Invalid reserve")
          return res
            .status(400)
            .json({
              message:
                "Check money available and the amount already set aside.",
            });
        if (e instanceof z.ZodError || e.message === "Invalid date")
          return res
            .status(400)
            .json({ message: "Check the date, amount and required fields." });
        console.error("Business workspace", e.code || e.cause?.code || e.name);
        res
          .status(500)
          .json({
            message:
              "Unable to complete this request. Refresh and check the activity before retrying.",
          });
      }
    };
  const manage = (req: any) =>
    userHasPermission(
      req.user.id,
      company,
      "settings.accounting",
      !!req.user.isSuperAdmin,
    );
  router.get(
    "/",
    wrap(async (req, res) => {
      const period = z.enum(periods).parse(req.query.period || "month");
      const on = z
        .string()
        .date()
        .parse(req.query.on || getToday());
      const [start, end] = bounds(period, on);
      const within = sql`${date} >= ${start} and ${date} < ${end}`;
      const [
        funds,
        planned,
        goals,
        summary,
        groups,
        invoices,
        counts,
        canManage,
      ] = await Promise.all([
        db.execute(balance()),
        db.execute(savings),
        db.execute(
          sql`select distinct on(metric) metric, amount from business_plans where company_id=${company} and kind='target' and starts=${start} and period=${period} order by metric,id desc`,
        ),
        db.execute(sql`with flows as (
      select j.id,coalesce(sum(${movement}) filter(where ${cash}),0) change,
        coalesce(-sum(${movement}) filter(where a.type='REVENUE'),0) revenue,
        coalesce(sum(${movement}) filter(where a.type='EXPENSE'),0) expense
      ${posted} and ${within} group by j.id)
      select coalesce(sum(greatest(change,0)),0) received,coalesce(sum(greatest(-change,0)),0) spent,
       coalesce(sum(change),0) net,coalesce(sum(revenue),0) revenue,coalesce(sum(expense),0) expenses from flows`),
        db.execute(sql`select a.name,a.type,sum(case when a.type='REVENUE' then -1 else 1 end * (${movement})) amount
      ${posted} and ${within} and a.type in ('REVENUE','EXPENSE') group by a.id order by amount desc`),
        db.execute(
          sql`${due} select count(*) n,coalesce(sum(due),0) due from outstanding where due>0 and issue_date>=${trackerStart}`,
        ),
        db.execute(sql`select count(*) customers from (select customer_id,min(issue_date)::date first_sale from invoices where company_id=${company}
      and currency='USD' and transaction_type in ('Invoice','FiscalInvoice') and status in ('issued','paid','partially_paid','partial','overdue') and customer_id is not null group by customer_id) c
      where first_sale>=${start} and first_sale<${end}`),
        manage(req),
      ]);
      const saved = await db.execute(
        sql`select coalesce(sum(amount),0) saved from business_plans where company_id=${company} and kind='reserve' and starts>=${start} and starts<${end}`,
      );
      res.json({
        today: getToday(),
        start,
        end,
        period,
        total: funds.rows[0].total,
        reserved: planned.rows[0].total,
        categories: (
          await db.execute(
            sql`select id,name from accounts where company_id=${company} and is_active and code in ('5003','5005','5006','5008','5009','5010','5011','5012','5013','5100') and type='EXPENSE' order by name`,
          )
        ).rows,
        goals: goals.rows,
        stats: { ...summary.rows[0], ...counts.rows[0], ...saved.rows[0] },
        groups: groups.rows,
        open: invoices.rows[0],
        canManage,
      });
    }),
  );

  const due = sql`with outstanding as (select i.id,i.issue_date,i.invoice_number,coalesce(c.name,i.customer_name,'') customer,
 i.total-i.paid_amount-coalesce((select sum(abs(n.total)) from invoices n where n.company_id=i.company_id and n.related_invoice_id=i.id and n.transaction_type='CreditNote' and n.status in ('issued','paid')),0) due
 from invoices i left join customers c on c.id=i.customer_id and c.company_id=i.company_id where i.company_id=${company} and i.currency='USD' and i.transaction_type in ('FiscalInvoice','Invoice') and i.status in ('issued','partially_paid','partial','overdue'))`;
  router.get(
    "/invoices",
    wrap(async (req, res) => {
      if (!(await access(req, res, company, "accounting.receipts"))) return;
      const search =
        "%" +
        z
          .string()
          .max(100)
          .parse(req.query.q || "") +
        "%";
      res.json(
        (
          await db.execute(
            sql`${due} select * from outstanding where due>0 and (invoice_number ilike ${search} or customer ilike ${search}) order by id desc limit 30`,
          )
        ).rows,
      );
    }),
  );
  router.get(
    "/activity",
    wrap(async (req, res) => {
      const [start, end] = bounds(
        z.enum(periods).parse(req.query.period),
        z.string().date().parse(req.query.on),
      );
      const page = z.coerce
        .number()
        .int()
        .min(0)
        .max(100000)
        .parse(req.query.page || 0);
      const search =
        "%" +
        z
          .string()
          .max(100)
          .parse(req.query.q || "") +
        "%";
      const result = await db.execute(sql`with entries as (
  select j.id::text id, ${date} as posted_day,j.created_at stamp,j.created_by actor,j.description label,
   sum(${movement}) amount,'cash' kind,
   (select attachment_url from expenses where company_id=${company} and j.reference_type='EXPENSE' and id::text=j.reference_id::text) file
   ${posted} and ${cash} and ${date}>=${start} and ${date}<${end} group by j.id having sum(${movement})<>0
   union all select 'S'||id,starts,created_at at time zone 'UTC',actor,case when amount>0 then 'Set aside' else 'Released' end ||' '||note,amount,'reserve',null
   from business_plans where company_id=${company} and kind='reserve' and starts>=${start} and starts<${end})
  select e.*,u.name, to_char(posted_day,'YYYY-MM-DD') as recorded from entries e left join users u on u.id=e.actor
  where label ilike ${search} order by posted_day desc,stamp desc,e.id desc limit 21 offset ${page * 20}`);
      res.json(result.rows);
    }),
  );
  router.get(
    "/sales",
    wrap(async (req, res) => {
      const [start, end] = bounds(
        z.enum(periods).parse(req.query.period),
        z.string().date().parse(req.query.on),
      );
      res.json(
        (
          await db.execute(sql`with sales as (
   select i.id,case when i.transaction_type='CreditNote' then -1 else 1 end sign,i.total,u.name
   from invoices i left join users u on i.created_by=u.id where i.company_id=${company} and i.currency='USD' and i.transaction_type in ('Invoice','FiscalInvoice','CreditNote')
   and i.status in ('issued','paid','partially_paid','partial','overdue') and i.issue_date>=${start} and i.issue_date<${end})
   select 'Invoice creator' as type,coalesce(name,'Unassigned') as name,sum(sign*abs(total)) amount from sales group by 2
   union all select 'Invoice lines',coalesce(t.description,'Other'),sum(s.sign*abs(t.line_total)) from sales s join invoice_items t on t.invoice_id=s.id group by 2 order by 3 desc`)
        ).rows,
      );
    }),
  );
  router.post(
    "/plan",
    wrap(async (req, res) => {
      if (!(await manage(req))) return res.sendStatus(403);
      const v = z
        .object({
          kind: z.enum(["target", "reserve"]),
          amount: z
            .number()
            .finite()
            .min(-999999999)
            .max(999999999)
            .multipleOf(0.01),
          period: z.enum(periods),
          on: z.string().date(),
          metric: z.enum(metrics),
          note: z.string().trim().max(160),
          requestId: z.string().uuid(),
        })
        .parse(req.body);
      const reserve = v.kind === "reserve";
      const start = reserve ? getToday() : bounds(v.period, v.on)[0];
      if (
        reserve
          ? !v.amount
          : v.amount < 0 ||
            (v.metric === "customers" && !Number.isInteger(v.amount))
      )
        return res.status(400).json({ message: "Check the amount." });
      const result = await db.transaction(async (tx) => {
        await tx.execute(sql`select pg_advisory_xact_lock(718,18)`);
        const added =
          await tx.execute(sql`insert into business_plans(company_id,actor,kind,metric,period,starts,amount,note,request_id) values
    (${company},${req.user.id},${v.kind},${reserve ? "saved" : v.metric},${reserve ? "day" : v.period},${start},${v.amount},${v.note},${v.requestId}) on conflict(company_id,request_id) do nothing returning id`);
        if (reserve && added.rows.length) {
          const check = await tx.execute(
            sql`select s.total<0 or (cast(${v.amount} as numeric)>0 and s.total>b.total) bad from (${balance()}) b cross join (${savings}) s`,
          );
          if (check.rows[0].bad) throw new Error("Invalid reserve");
        }
        return added.rows[0];
      });
      if (result)
        await logAction(
          company,
          req.user.id,
          "BUSINESS_" + v.kind.toUpperCase(),
          "business_plans",
          String(result.id),
          { ...v, start },
          req.ip,
        );
      res.json({ ok: true });
    }),
  );
  router.post(
    "/evidence",
    wrap(async (req, res) => {
      if (!(await access(req, res, company, "expenses.create"))) return;
      const data = Buffer.from(
        z
          .string()
          .max(5600000)
          .regex(/^[a-zA-Z0-9+/=]+$/)
          .parse(req.body.data),
        "base64",
      );
      const mime =
        data.subarray(0, 5).toString() === "%PDF-"
          ? "application/pdf"
          : data.subarray(0, 3).toString("hex") === "ffd8ff"
            ? "image/jpeg"
            : data.subarray(0, 8).toString("hex") === "89504e470d0a1a0a"
              ? "image/png"
              : null;
      if (!mime || data.length > 4194304)
        return res
          .status(400)
          .json({ message: "Use a PDF, PNG or JPEG up to 4 MB." });
      const id = randomUUID();
      await db.execute(
        sql`insert into business_evidence(id,company_id,actor,mime,data) values(${id},${company},${req.user.id},${mime},decode(${data.toString("base64")},'base64'))`,
      );
      res.json({ url: "/api/companies/18/business/evidence/" + id });
    }),
  );
  router.get(
    "/evidence/:id",
    wrap(async (req, res) => {
      const id = z.string().uuid().parse(req.params.id);
      const row = (
        await db.execute(
          sql`select data,mime from business_evidence where company_id=${company} and id=${id} and (actor=${req.user.id} or ${await manage(req)})`,
        )
      ).rows[0];
      if (!row) return res.sendStatus(404);
      res.setHeader("X-Content-Type-Options", "nosniff");
      res
        .attachment("receipt." + String(row.mime).split("/")[1])
        .type(String(row.mime))
        .send(row.data);
    }),
  );
  return router;
}
