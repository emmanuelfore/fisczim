import { ListPagination, useListPagination } from "@/components/ui/list-pagination";
import { Layout } from "@/components/layout";
import { useQuery } from "@tanstack/react-query";
import { Link } from "wouter";
import { useActiveCompany } from "@/hooks/use-active-company";
import { Plus, CheckCircle, Clock } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Skeleton } from "@/components/ui/skeleton";
import { format } from "date-fns";
import { PageHeader } from "@/components/page-header";
import { Badge } from "@/components/ui/badge";

export default function ProductionRunList() {
  const { activeCompanyId: companyId } = useActiveCompany();

  const { data: productionRuns, isLoading } = useQuery({
    queryKey: [`/api/companies/${companyId}/manufacturing/production-runs`],
    enabled: !!companyId,
  });
  const productionRunsPage = useListPagination(productionRuns as any[] | undefined, [companyId]);

  return (
    <Layout>
      <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <Button asChild variant="ghost" size="sm">
          <Link href="/manufacturing">← Manufacturing overview</Link>
        </Button>
        <PageHeader 
          title="Production Runs" 
           
        />
        <Button asChild>
          <Link href="/manufacturing/production-runs/new">
            <Plus className="mr-2 h-4 w-4" />
            New Production Run
          </Link>
        </Button>
      </div>

      <div className="rounded-md border">
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>PR #</TableHead>
              <TableHead>Product / BOM</TableHead>
              <TableHead>Planned Qty</TableHead>
              <TableHead>Completed Qty</TableHead>
              <TableHead>Status</TableHead>
              <TableHead>Planned Start</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {isLoading ? (
              <TableRow>
                <TableCell colSpan={6}>
                  <Skeleton className="h-10 w-full" />
                </TableCell>
              </TableRow>
            ) : (productionRuns as any[])?.length === 0 ? (
              <TableRow>
                <TableCell colSpan={6} className="text-center h-32 text-muted-foreground">
                  No production runs found.
                </TableCell>
              </TableRow>
            ) : (
              productionRunsPage.rows.map((pr: any) => (
                <TableRow key={pr.id}>
                  <TableCell>
                    <Link href={`/manufacturing/production-runs/${pr.id}`} className="font-medium text-primary underline-offset-4 hover:underline">PR-{pr.id}</Link>
                  </TableCell>
                  <TableCell>
                    <div className="font-medium">{pr.product?.name ?? pr.bom?.name ?? (pr.type === "SIMPLE" ? "Manual production" : "Product unavailable")}</div>
                    {pr.bom && <div className="text-xs text-muted-foreground">{pr.bom.name} (v{pr.bom.version})</div>}
                  </TableCell>
                  <TableCell>{pr.plannedQuantity}</TableCell>
                  <TableCell>{pr.goodQuantity || pr.completedQuantity || 0}</TableCell>
                  <TableCell>
                    <Badge variant={pr.status === "COMPLETED" || pr.status === "SETTLED" ? "default" : "secondary"} className="flex w-fit items-center gap-1">
                      {pr.status === "COMPLETED" || pr.status === "SETTLED" ? <CheckCircle className="h-3 w-3" /> : <Clock className="h-3 w-3" />}
                      {pr.status}
                    </Badge>
                  </TableCell>
                  <TableCell>{pr.plannedStart ? format(new Date(pr.plannedStart), "MMM d, yyyy") : "N/A"}</TableCell>
                </TableRow>
              ))
            )}
          </TableBody>
        </Table>
        <ListPagination {...productionRunsPage.controls} />
      </div>
    </div>
  
    </Layout>
  );
}
