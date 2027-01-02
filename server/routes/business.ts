import { levelError, shift } from "../../shared/business-targets.js";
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
  "collected",
  "reserves",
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
const posted = sql`from journal_entries j join ledger_entries l on j.id=l.journal_entry_id
 join accounts a on a.id=l.account_id and a.company_id=j.company_id
 where j.company_id=${company} and j.status='POSTED' and l.currency='USD'
 and j.id not in (select source_id from accounting_book_history where company_id=${company} and source='journal_entries')`;
const date = sql`(j.entry_date at time zone 'UTC' at time zone 'Africa/Harare')::date`;
const movement = sql`case when l.type='DEBIT' then l.amount else -l.amount end`;
// First day of the internal cash tracker. Historical GL reports retain all postings.
const trackerStart = "2027-01-01";
const balance = () => sql`select coalesce(sum(${movement}),0) total ${posted}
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
          return res.status(400).json({
            message: "Check available cash and cash reserves.",
          });
        if (e instanceof z.ZodError || e.message === "Invalid date")
          return res
            .status(400)
            .json({ message: "Check the date, amount and required fields." });
        console.error("Business workspace", e.code || e.cause?.code || e.name);
        res.status(500).json({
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
        db.execute(sql`select count(*) customers from (select customer_id,min(issue_date)::date first_sale from invoices where company_id=${company} and id not in (select source_id from accounting_book_history where company_id=${company} and source='invoices')
      and currency='USD' and transaction_type in ('Invoice','FiscalInvoice') and status in ('issued','paid','partially_paid','partial','overdue') and customer_id is not null group by customer_id) c
      where first_sale>=${start} and first_sale<${end}`),
        manage(req),
      ]);
      const saved = await db.execute(
        sql`select coalesce(sum(amount),0) saved,coalesce(sum(amount) filter(where amount>0),0) to_reserves,coalesce(-sum(amount) filter(where amount<0),0) from_reserves from business_plans where company_id=${company} and kind='reserve' and starts>=${start} and starts<${end}`,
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
 from invoices i left join customers c on c.id=i.customer_id and c.company_id=i.company_id where i.company_id=${company} and i.id not in (select source_id from accounting_book_history where company_id=${company} and source='invoices') and i.currency='USD' and i.transaction_type in ('FiscalInvoice','Invoice') and i.status in ('issued','partially_paid','partial','overdue'))`;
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
      const direction = z
        .enum(["all", "cash", "to", "from"])
        .parse(req.query.direction || "all");
      const filter = {
        all: sql`true`,
        cash: sql`e.kind='cash'`,
        to: sql`e.kind='reserve' and e.amount>0`,
        from: sql`e.kind='reserve' and e.amount<0`,
      }[direction];
      const result = await db.execute(sql`with entries as (
  select j.id::text id, ${date} as posted_day,j.created_at stamp,j.created_by actor,j.description label,
   sum(${movement}) amount,'cash' kind,
   (select attachment_url from expenses where company_id=${company} and j.reference_type='EXPENSE' and id::text=j.reference_id::text) file
   ${posted} and ${cash} and ${date}>=${start} and ${date}<${end} group by j.id having sum(${movement})<>0
   union all select 'S'||id,starts,created_at at time zone 'UTC',actor,case when amount>0 then 'To reserves' else 'From reserves' end ||case when note='' then '' else ' · '||note end,amount,'reserve',null
   from business_plans where company_id=${company} and kind='reserve' and starts>=${start} and starts<${end})
  select e.*,u.name, to_char(posted_day,'YYYY-MM-DD') as recorded from entries e left join users u on u.id=e.actor
  where (${filter}) and label ilike ${search} order by posted_day desc,stamp desc,e.id desc limit 21 offset ${page * 20}`);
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
   from invoices i left join users u on i.created_by=u.id where i.company_id=${company} and i.id not in (select source_id from accounting_book_history where company_id=${company} and source='invoices') and i.currency='USD' and i.transaction_type in ('Invoice','FiscalInvoice','CreditNote')
   and i.status in ('issued','paid','partially_paid','partial','overdue') and i.issue_date>=${start} and i.issue_date<${end})
   select 'Invoice creator' as type,coalesce(name,'Unassigned') as name,sum(sign*abs(total)) amount from sales group by 2
   union all select 'Invoice lines',coalesce(t.description,'Other'),sum(s.sign*abs(t.line_total)) from sales s join invoice_items t on t.invoice_id=s.id group by 2 order by 3 desc`)
        ).rows,
      );
    }),
  );
  router.get(
    "/targets",
    wrap(async (req, res) => {
      const today = getToday();
      const [goals, activity] = await Promise.all([
        db.execute(sql`select distinct on(starts,period,metric) period,metric,to_char(starts,'YYYY-MM-DD') starts, amount::float8,minimum::float8,stretch::float8,recurring
 from business_plans where company_id=${company} and kind='target' order by starts desc,period,metric,id desc`),
        db.execute(sql`with flows as (
 select j.id,${date} as dt, j.reference_type,
 coalesce(sum(${movement}) filter(where ${cash}),0) change,
 coalesce(-sum(${movement}) filter(where a.type='REVENUE'),0) revenue,
 coalesce(sum(${movement}) filter(where a.type='EXPENSE'),0) expenses
 ${posted} and ${date}>=${trackerStart} and ${date}<=${today} group by j.id),
 customers_first as (select customer_id,min((issue_date at time zone 'UTC' at time zone 'Africa/Harare')::date) as dt from invoices
 where company_id=${company} and currency='USD' and transaction_type in ('Invoice','FiscalInvoice')
 and status in ('issued','paid','sent','partial','partially_paid','overdue','fiscalized') and customer_id is not null
 and id not in (select source_id from accounting_book_history where company_id=${company} and source='invoices') group by customer_id),
 facts as (
 select dt, revenue,expenses,change as net,greatest(change,0) received,
 case when reference_type in ('PAYMENT','CUSTOMER_RECEIPT','INVOICE','RECEIPT') then greatest(change,0) else 0 end collected,0 saved,0 customers from flows
 union all select dt,0,0,0,0,0,0,1 from customers_first
 union all select starts,0,0,0,0,0,amount,0 from business_plans where company_id=${company} and kind='reserve')
 select to_char(dt,'YYYY-MM-DD') as day,sum(revenue)::float8 revenue,sum(expenses)::float8 expenses,sum(net)::float8 net,
 sum(received)::float8 received,sum(collected)::float8 collected,sum(saved)::float8 saved,sum(customers)::integer customers from facts
 where dt between ${trackerStart} and ${today} group by dt order by dt`),
      ]);
      res.json({ today, goals: goals.rows, daily: activity.rows });
    }),
  );
  router.post(
    "/targets/copy",
    wrap(async (req, res) => {
      if (!(await manage(req))) return res.sendStatus(403);
      const { period, on } = z
        .object({ period: z.enum(periods), on: z.string().date() })
        .parse(req.body);
      const [start, end] = bounds(period, on);
      if (end <= getToday() || end <= trackerStart)
        return res.status(400).json({ message: "Choose an open period." });
      const [previous] = bounds(period, shift(start, -1));
      const result = await db.transaction(async (tx) => {
        await tx.execute(sql`select pg_advisory_xact_lock(718,18)`);
        return tx.execute(sql`with prior as (select distinct on(metric) * from business_plans where company_id=${company} and kind='target' and period=${period} and starts=${previous} order by metric,id desc)
 insert into business_plans(company_id,actor,kind,period,metric,starts,amount,minimum,stretch,recurring,request_id,note)
 select ${company},${req.user.id},'target',${period},metric,${start},amount,minimum,stretch,false,gen_random_uuid(),'Copied previous period' from prior p
 where amount>0 and not recurring and not exists(select from business_plans b where b.company_id=p.company_id and b.kind='target' and b.period=p.period and b.metric=p.metric and b.starts=${start})
 returning metric`);
      });
      if (result.rows.length)
        await logAction(
          company,
          req.user.id,
          "TARGETS_COPIED",
          "business_plans",
          start,
          { period, previous, metrics: result.rows },
          req.ip,
        );
      res.json({ count: result.rows.length });
    }),
  );

  router.post(
    "/plan",
    wrap(async (req, res) => {
      if (!(await manage(req))) return res.sendStatus(403);
      const v = z
        .object({
          kind: z.enum(["target", "reserve"]),
          minimum: z.number().finite().nullable().default(null),
          stretch: z.number().finite().nullable().default(null),
          recurring: z.boolean().default(false),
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
      if (!reserve) {
        const [, end] = bounds(v.period, v.on);
        if (end <= getToday() || end <= trackerStart)
          return res
            .status(400)
            .json({ message: "Completed periods are read-only." });
        const message = v.amount === 0 ? "" : levelError(v);
        if (message) return res.status(400).json({ message });
      }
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
          await tx.execute(sql`insert into business_plans(company_id,actor,kind,metric,period,starts,amount,note,request_id,minimum,stretch,recurring) values
    (${company},${req.user.id},${v.kind},${reserve ? "saved" : v.metric},${reserve ? "day" : v.period},${start},${v.amount},${v.note},${v.requestId},${reserve || !v.amount ? null : v.minimum},${reserve || !v.amount ? null : v.stretch},${!reserve && v.amount > 0 && v.recurring}) on conflict(company_id,request_id) do nothing returning id`);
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
  router.get(
    "/history",
    wrap(async (req, res) => {
      if (
        !(await manage(req)) ||
        !(await access(req, res, company, "accounting.view"))
      ) {
        if (!res.headersSent) res.sendStatus(403);
        return;
      }
      const view = z
        .enum([
          "invoices",
          "journal_entries",
          "payments",
          "expenses",
          "balances",
        ])
        .parse(req.query.view);
      const page = z.coerce
        .number()
        .int()
        .min(0)
        .max(100000)
        .parse(req.query.page || 0);
      const q =
        "%" +
        z
          .string()
          .max(100)
          .parse(req.query.q || "") +
        "%";
      const source = view === "balances" ? "journal_entries" : view;
      const select = {
        invoices: sql`select i.id,i.invoice_number label, i.issue_date dt,i.currency,i.total amount, concat_ws(' · ',i.transaction_type,i.status,case when i.synced_with_fdms then 'FDMS synced' end) detail from invoices i join history h on i.id=h.source_id and i.company_id=h.company_id`,
        journal_entries: sql`select j.id,j.description label,j.entry_date dt,j.base_currency currency, (select sum(coalesce(base_amount,amount)) from ledger_entries where journal_entry_id=j.id and type='DEBIT') amount, concat_ws(' · ',j.reference_type,j.reference_id,j.status) detail from journal_entries j join history h on j.id=h.source_id and j.company_id=h.company_id`,
        payments: sql`select p.id,coalesce(nullif(p.reference,''),'Payment #'||p.id) label,p.payment_date dt,p.currency,p.amount,p.payment_method detail from payments p join history h on p.id=h.source_id and p.company_id=h.company_id`,
        expenses: sql`select e.id,e.description label,e.expense_date dt,e.currency,e.amount,e.category detail from expenses e join history h on e.id=h.source_id and e.company_id=h.company_id`,
        balances: sql`select a.id,a.code||' · '||a.name label,null::timestamp dt,'USD' currency,sum(case when l.type='DEBIT' then 1 else -1 end * coalesce(l.base_amount,l.amount)) amount,'Debit less credit' detail from history h join journal_entries j on j.id=h.source_id and j.company_id=h.company_id join ledger_entries l on l.journal_entry_id=j.id join accounts a on l.account_id=a.id and a.company_id=h.company_id where j.status in ('POSTED','REVERSED') group by a.id`,
      }[view];
      const rows = await db.execute(
        sql`with history as (select * from accounting_book_history where company_id=${company} and source=${source}),records as (${select}) select * from records where concat_ws(' ',id,label,detail) ilike ${q} order by dt desc,id desc limit 21 offset ${page * 20}`,
      );
      res.json(rows.rows);
    }),
  );
  return router;
}
