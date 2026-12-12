import { useQuery } from "@tanstack/react-query";
import { Link, useParams } from "wouter";
import { Layout } from "@/components/layout";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { useActiveCompany } from "@/hooks/use-active-company";
import type { BillOfMaterial, BomItem } from "@shared/schema";

type Recipe = BillOfMaterial & {
  lines: (BomItem & { componentProduct: { name: string } | null })[];
};

const itemTypes: Record<string, string> = {
  COMPONENT: "Component",
  BY_PRODUCT: "By-product",
  CO_PRODUCT: "Co-product",
};

export default function BomDetailsPage() {
  const { id } = useParams();
  const { activeCompanyId: companyId } = useActiveCompany();
  const { data: bom, isLoading, isError } = useQuery<Recipe>({
    queryKey: [`/api/companies/${companyId}/manufacturing/bom/${id}`],
    enabled: !!companyId && !!id,
  });

  return (
    <Layout headerTitle={bom?.name ?? "Bill of Materials"}>
      <div className="mx-auto max-w-4xl space-y-5">
        <Button asChild variant="ghost" size="sm">
          <Link href="/manufacturing/bom">← Bills of Materials</Link>
        </Button>
        {isLoading ? (
          <Skeleton className="h-48 w-full" />
        ) : isError || !bom ? (
          <p className="text-sm text-muted-foreground" role="status">This bill of materials could not be loaded.</p>
        ) : (
          <Card>
            <CardHeader className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
              <div className="space-y-2">
                <CardTitle>Recipe components</CardTitle>
                <Badge variant="secondary">v{bom.version} · {bom.isActive ? "Active" : "Inactive"}</Badge>
              </div>
              <Button asChild>
                <Link href={`/manufacturing/production-runs/new?bomId=${bom.id}`}>Plan Production Run</Link>
              </Button>
            </CardHeader>
            <CardContent>
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Item</TableHead>
                    <TableHead>Type</TableHead>
                    <TableHead className="text-right">Quantity per unit</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {bom.lines.map((line) => (
                    <TableRow key={line.id}>
                      <TableCell>{line.componentProduct?.name ?? `Product #${line.componentProductId}`}</TableCell>
                      <TableCell>{itemTypes[line.type] ?? line.type}</TableCell>
                      <TableCell className="text-right">{Number(line.quantity)} {line.unitOfMeasure}</TableCell>
                    </TableRow>
                  ))}
                  {bom.lines.length === 0 && (
                    <TableRow><TableCell colSpan={3} className="text-center text-muted-foreground">No components recorded.</TableCell></TableRow>
                  )}
                </TableBody>
              </Table>
            </CardContent>
          </Card>
        )}
      </div>
    </Layout>
  );
}
