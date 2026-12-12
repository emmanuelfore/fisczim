import { Layout } from "@/components/layout";
import { useQuery } from "@tanstack/react-query";
import { useActiveCompany } from "@/hooks/use-active-company";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Factory, Wrench, TrendingUp } from "lucide-react";
import { Link } from "wouter";
import { Button } from "@/components/ui/button";

export default function ManufacturingDashboard() {
  const { activeCompanyId: companyId } = useActiveCompany();

  const { data: wos, isLoading, isError } = useQuery<any[]>({
    queryKey: [`/api/companies/${companyId}/manufacturing/production-runs`],
    enabled: !!companyId,
  });

  const activeWos = wos?.filter((wo: any) => wo.status === "IN_PROGRESS")?.length || 0;
  const plannedWos = wos?.filter((wo: any) => wo.status === "PLANNED")?.length || 0;

  return (
    <Layout headerTitle="Manufacturing">
      <div className="space-y-6 max-w-6xl mx-auto">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h2 className="text-lg font-semibold">Production workflow</h2>
          <Button asChild><Link href="/manufacturing/production-runs/new"><Wrench className="mr-2 h-4 w-4" /> New Production Run</Link></Button>
        </div>

        <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
          <Card>
            <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
              <CardTitle className="text-sm font-medium">Production Runs</CardTitle>
              <Wrench className="h-4 w-4 text-muted-foreground" />
            </CardHeader>
            <CardContent>
              <p className="text-sm text-muted-foreground">{wos ? `${activeWos} in progress · ${plannedWos} planned` : "Start, track, and complete runs."}</p>
              <Button asChild variant="link" className="mt-1 h-auto p-0"><Link href="/manufacturing/production-runs">View production runs</Link></Button>
            </CardContent>
          </Card>
          <Card>
            <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
              <CardTitle className="text-sm font-medium">Materials Planning</CardTitle>
              <TrendingUp className="h-4 w-4 text-muted-foreground" />
            </CardHeader>
            <CardContent>
              <p className="text-sm text-muted-foreground">Review shortages and supply recommendations.</p>
              <Button asChild variant="link" className="mt-1 h-auto p-0"><Link href="/manufacturing/mrp">Open materials planning</Link></Button>
            </CardContent>
          </Card>
          <Card>
            <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
              <CardTitle className="text-sm font-medium">Production Reports</CardTitle>
              <Factory className="h-4 w-4 text-muted-foreground" />
            </CardHeader>
            <CardContent>
              <p className="text-sm text-muted-foreground">Review output, yield, and production costs.</p>
              <Button asChild variant="link" className="mt-1 h-auto p-0"><Link href="/manufacturing/reports">View production reports</Link></Button>
            </CardContent>
          </Card>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
          <Card>
            <CardHeader><CardTitle>Recent Production Runs</CardTitle></CardHeader>
            <CardContent>
              <div className="space-y-4">
                {wos?.slice(0, 5).map((wo: any) => (
                  <div key={wo.id} className="flex justify-between items-center border-b pb-2 last:border-0">
                    <div>
                      <Link href={`/manufacturing/production-runs/${wo.id}`} className="text-sm font-medium text-primary underline-offset-4 hover:underline">PR-{wo.id}</Link>
                      <p className="text-xs text-muted-foreground">{wo.product?.name ?? wo.bom?.name ?? "Manual production"}</p>
                    </div>
                    <div className="text-right">
                      <p className="text-sm font-medium capitalize">{wo.status.toLowerCase().replaceAll("_", " ")}</p>
                      <p className="text-xs text-muted-foreground">Qty: {wo.plannedQuantity}</p>
                    </div>
                  </div>
                ))}
                {isLoading && <p className="text-sm text-muted-foreground" role="status">Loading production runs…</p>}
                {isError && <p className="text-sm text-muted-foreground" role="status">Production runs could not be loaded.</p>}
                {wos?.length === 0 && <p className="text-sm text-muted-foreground">No production runs yet.</p>}
              </div>
            </CardContent>
          </Card>
          <Card>
            <CardHeader><CardTitle>Manufacturing Setup</CardTitle></CardHeader>
            <CardContent className="grid justify-items-start gap-3">
              <Link className="text-sm font-medium text-primary hover:underline" href="/manufacturing/bom">Bills of Materials</Link>
              <Link className="text-sm font-medium text-primary hover:underline" href="/manufacturing/work-centers">Work Centers</Link>
              <Link className="text-sm font-medium text-primary hover:underline" href="/manufacturing/routings">Routings</Link>
              <Link className="text-sm font-medium text-primary hover:underline" href="/manufacturing/standard-costs">Standard Costs</Link>
            </CardContent>
          </Card>
        </div>
      </div>
    </Layout>
  );
}
