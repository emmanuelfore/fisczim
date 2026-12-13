import { useState } from "react";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Layout } from "@/components/layout";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { useActiveCompany } from "@/hooks/use-active-company";
import { apiRequest } from "@/lib/queryClient";
import { Button } from "@/components/ui/button";
import { useToast } from "@/hooks/use-toast";
import { PageHeader } from "@/components/page-header";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Badge } from "@/components/ui/badge";
import { TrendingUp, RefreshCw, AlertTriangle, CheckCircle, ShoppingCart, Wrench } from "lucide-react";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Card, CardContent } from "@/components/ui/card";

export default function MrpDashboard() {
  const { activeCompanyId: companyId } = useActiveCompany();
  const { toast } = useToast();
  const queryClient = useQueryClient();
  const [supplierSelections, setSupplierSelections] = useState<Record<string, number>>({});

  const { data: mrpRuns, isLoading, error: runsError } = useQuery<any[]>({
    queryKey: [`/api/companies/${companyId}/manufacturing/mrp/runs`],
    enabled: !!companyId,
  });

  const latestRun = mrpRuns?.[0];

  const { data: recommendations, isLoading: recommendationsLoading, error: recommendationsError } = useQuery<any[]>({
    queryKey: [`/api/companies/${companyId}/manufacturing/mrp/runs/${latestRun?.id}/recommendations`],
    enabled: !!companyId && !!latestRun?.id,
  });

  const { data: shortages, isLoading: shortagesLoading, error: shortagesError } = useQuery<any[]>({
    queryKey: [`/api/companies/${companyId}/manufacturing/mrp/runs/${latestRun?.id}/shortages`],
    enabled: !!companyId && !!latestRun?.id,
  });
  const { data: suppliers } = useQuery<any[]>({
    queryKey: [`/api/companies/${companyId}/suppliers`], enabled: !!companyId,
  });

  const runMutation = useMutation({
    mutationFn: async () => {
      const res = await apiRequest("POST", `/api/companies/${companyId}/manufacturing/mrp/run`);
      return res.json();
    },
    onSuccess: (data) => {
      queryClient.invalidateQueries({ queryKey: [`/api/companies/${companyId}/manufacturing/mrp/runs`] });
      toast({ title: "Material Check Complete", description: data.message });
    },
    onError: (err: any) => {
      toast({ title: "Error", description: err.message, variant: "destructive" });
    }
  });

  const approveMutation = useMutation({
    mutationFn: async (rec: any) => {
      const supplierId = supplierSelections[`${companyId}:${rec.id}`];
      const res = await apiRequest("POST", `/api/companies/${companyId}/manufacturing/mrp/recommendations/${rec.id}/approve`, rec.type === "PURCHASE" ? { supplierId } : {});
      return res.json();
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: [`/api/companies/${companyId}/manufacturing/mrp/runs/${latestRun?.id}/recommendations`] });
      queryClient.invalidateQueries({ queryKey: [`/api/companies/${companyId}/manufacturing/production-runs`] });
      queryClient.invalidateQueries({ queryKey: [`/api/companies/${companyId}/purchase-orders`] });
      toast({ title: "Success", description: "Recommendation approved; draft document created" });
    },
    onError: (err: any) => {
      toast({ title: "Error", description: err.message, variant: "destructive" });
    }
  });

  return (
    <Layout>
      <div className="space-y-6 max-w-6xl mx-auto">
        <div className="flex justify-between items-center">
          <PageHeader 
            title="Material Planning"
            subtitle="Analyze supply vs demand and generate purchasing/production recommendations" 
          />
          <Button onClick={() => runMutation.mutate()} disabled={runMutation.isPending || !companyId} size="lg">
            {runMutation.isPending ? <RefreshCw className="mr-2 h-4 w-4 animate-spin" /> : <TrendingUp className="mr-2 h-4 w-4" />}
            {runMutation.isPending ? "Checking materials..." : "Check Material Needs"}
          </Button>
        </div>

        <p className="text-sm text-muted-foreground">Checks materials needed for planned runs against current stock. Before ordering more, check for purchases already on the way and stock reserved for other work.</p>
        {runsError && <p role="alert" className="text-destructive">Unable to load material checks. Please retry.</p>}
        {isLoading ? <p>Loading material checks...</p> : latestRun ? (
          <div className="space-y-6">
            <Card className="bg-slate-50 border-slate-200">
              <CardContent className="p-4 flex justify-between items-center">
                <div>
                  <p className="text-sm font-medium text-slate-500">Latest Material Check</p>
                  <p className="text-lg font-bold">Run #{latestRun.id}</p>
                </div>
                <div className="text-right">
                  <p className="text-sm font-medium text-slate-500">Date</p>
                  <p className="text-sm font-bold">{new Date(latestRun.date).toLocaleString()}</p>
                </div>
              </CardContent>
            </Card>

            <Tabs defaultValue="recommendations">
              <TabsList>
                <TabsTrigger value="recommendations">Suggested Actions</TabsTrigger>
                <TabsTrigger value="shortages">Missing Materials</TabsTrigger>
              </TabsList>
              
              <TabsContent value="recommendations" className="pt-4">
                <div className="border rounded-md bg-card">
                  <Table>
                    <TableHeader>
                      <TableRow>
                        <TableHead>Type</TableHead>
                        <TableHead>Product</TableHead>
                        <TableHead className="text-right">Quantity</TableHead>
                        <TableHead>Status</TableHead>
                        <TableHead className="text-right">Action</TableHead>
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      {recommendationsError && <TableRow><TableCell colSpan={5} role="alert">Unable to load recommendations.</TableCell></TableRow>}
                      {recommendationsLoading && <TableRow><TableCell colSpan={5}>Loading recommendations...</TableCell></TableRow>}
                      {recommendations?.map((rec: any) => (
                        <TableRow key={rec.id}>
                          <TableCell>
                            <div className="flex items-center">
                              {rec.type === "PURCHASE" ? <ShoppingCart className="mr-2 h-4 w-4 text-amber-500" /> : <Wrench className="mr-2 h-4 w-4 text-blue-500" />}
                              {rec.type}
                            </div>
                          </TableCell>
                          <TableCell className="font-medium">{rec.product?.name || `Product #${rec.productId}`}</TableCell>
                          <TableCell className="text-right">{rec.quantity}</TableCell>
                          <TableCell>
                            <Badge variant={rec.status === "APPROVED" ? "default" : "secondary"}>
                              {rec.status}
                            </Badge>
                          </TableCell>
                          <TableCell className="text-right">
                            {rec.status === "PENDING" && (
                              <div className="flex gap-2 justify-end">
                                {rec.type === "PURCHASE" && <Select value={supplierSelections[`${companyId}:${rec.id}`]?.toString() || ""} onValueChange={value => setSupplierSelections(previous => ({ ...previous, [`${companyId}:${rec.id}`]: Number(value) }))}>
                                  <SelectTrigger className="w-48" aria-label={`Supplier for ${rec.product?.name || rec.productId}`}><SelectValue placeholder="Choose supplier" /></SelectTrigger>
                                  <SelectContent>{suppliers?.map(supplier => <SelectItem key={supplier.id} value={String(supplier.id)}>{supplier.name}</SelectItem>)}</SelectContent>
                                </Select>}
                                <Button size="sm" variant="outline" onClick={() => approveMutation.mutate(rec)} disabled={approveMutation.isPending || (rec.type === "PURCHASE" && !supplierSelections[`${companyId}:${rec.id}`]) || rec.type === "TRANSFER"}>
                                  <CheckCircle className="mr-2 h-3 w-3" /> Approve
                                </Button>
                              </div>
                            )}
                          </TableCell>
                        </TableRow>
                      ))}
                      {!recommendationsLoading && !recommendationsError && recommendations?.length === 0 && (
                        <TableRow>
                          <TableCell colSpan={5} className="text-center py-8 text-muted-foreground">
                            No recommendations generated in this run. Stock levels are sufficient.
                          </TableCell>
                        </TableRow>
                      )}
                    </TableBody>
                  </Table>
                </div>
              </TabsContent>
              
              <TabsContent value="shortages" className="pt-4">
                <div className="border rounded-md bg-card">
                  <Table>
                    <TableHeader>
                      <TableRow>
                        <TableHead>Product</TableHead>
                        <TableHead className="text-right">Shortage Qty</TableHead>
                        <TableHead>Status</TableHead>
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      {shortagesLoading && <TableRow><TableCell colSpan={3}>Loading shortages...</TableCell></TableRow>}
                      {shortagesError && <TableRow><TableCell colSpan={3} role="alert">Unable to load shortages.</TableCell></TableRow>}
                      {shortages?.map(shortage => <TableRow key={shortage.id}>
                        <TableCell>{shortage.product?.name || `Product #${shortage.productId}`}</TableCell>
                        <TableCell className="text-right">{shortage.shortageQuantity}</TableCell>
                        <TableCell>{shortage.status}</TableCell>
                      </TableRow>)}
                      {!shortagesLoading && !shortagesError && shortages?.length === 0 && <TableRow><TableCell colSpan={3}>No shortages detected.</TableCell></TableRow>}
                    </TableBody>
                  </Table>
                </div>
              </TabsContent>
            </Tabs>
          </div>
        ) : (
          <div className="text-center py-20 border rounded-lg bg-slate-50 border-dashed">
            <AlertTriangle className="h-12 w-12 text-slate-300 mx-auto mb-4" />
            <h3 className="text-lg font-medium text-slate-900">No Material Checks Yet</h3>
            <p className="text-slate-500 mt-2 mb-6">Check the materials needed for your planned production runs.</p>
            <Button onClick={() => runMutation.mutate()} disabled={runMutation.isPending || !companyId}>
              {runMutation.isPending ? "Running..." : "Check Material Needs"}
            </Button>
          </div>
        )}
      </div>
    </Layout>
  );
}
