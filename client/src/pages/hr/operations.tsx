import { useQuery } from '@tanstack/react-query';
import { HRLayout } from './layout';
import { useActiveCompany } from '@/hooks/use-active-company';
import { usePermissions } from '@/hooks/use-permissions';
import { apiFetch } from '@/lib/api';

export default function HROperations() {
  const { activeCompanyId } = useActiveCompany();
  const { can } = usePermissions();
  const query = useQuery<{ emailConfigured: boolean; activity: { id: number; action: string; entityId: string; createdAt: string }[] }>({
    queryKey: ['hr-operations', activeCompanyId], enabled: !!activeCompanyId && can('payroll.approve'),
    queryFn: async () => { const r = await apiFetch(`/api/companies/${activeCompanyId}/payroll/operations`); if (!r.ok) throw new Error('Unable to load payroll activity'); return r.json(); },
  });
  return <HRLayout><div className="space-y-6"><h1 className="text-2xl font-bold">Activity &amp; Support</h1>
    {!can('payroll.approve') ? <p>Payroll administrator access is required.</p> : query.isLoading ? <p>Loading payroll activity…</p> : query.isError ? <p role="alert">Unable to load activity. <button onClick={() => void query.refetch()} className="underline">Retry</button></p> : <>
      <section className="rounded-xl border bg-white p-5"><h2 className="font-semibold">Payslip email</h2><p className="mt-2 text-sm">{query.data?.emailConfigured ? 'Sender credentials are configured. Delivery is confirmed by the email provider when you send payslips.' : 'Email is not configured. Contact your administrator to connect a verified sender before sending payslips.'}</p></section>
      <section className="rounded-xl border bg-white p-5"><h2 className="font-semibold">Recent payroll activity</h2><p className="mb-4 text-sm text-slate-500">Latest 100 payroll events for this company.</p>{query.data?.activity.length ? <ul className="divide-y">{query.data.activity.map(event => <li key={event.id} className="py-3 text-sm"><p className="font-medium">{event.action.replaceAll('_', ' ')}</p><p className="text-slate-500">{new Date(event.createdAt).toLocaleString()} · Record {event.entityId}</p></li>)}</ul> : <p className="text-sm text-slate-500">No payroll activity yet.</p>}</section>
    </>}
    <a href="mailto:info@fiscalstack.co.zw" className="inline-block text-[#6545df] underline">Contact FiscalStack support</a>
  </div></HRLayout>;
}
