import { PayrollElementRulesDialog } from "@/components/hr/PayrollElementRulesDialog";
import {PagedRows} from "@/components/hr/pagination";
import { useState } from "react";
import { useQuery, useMutation } from "@tanstack/react-query";
import { Plus, Search, Loader2, Save, Lock } from "lucide-react";
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { useActiveCompany } from "@/hooks/use-active-company";
import { useAuth } from "@/hooks/use-auth";
import { usePermissions } from "@/hooks/use-permissions";
import { useToast } from "@/hooks/use-toast";
import { queryClient, apiRequest } from "@/lib/queryClient";
import { cn } from "@/lib/utils";

import { LoadingRows } from "@/components/ui/page-skeleton";

const CAT_COLORS: Record<string, string> = {
  STATUTORY: "bg-rose-100 text-rose-700 dark:bg-rose-900/30 dark:text-rose-400",
  COMPANY: "bg-blue-100 text-blue-700 dark:bg-blue-900/30 dark:text-blue-400",
  VOLUNTARY: "bg-emerald-100 text-emerald-700 dark:bg-emerald-900/30 dark:text-emerald-400",
  OTHER: "bg-slate-100 text-slate-700 dark:bg-slate-900/30 dark:text-slate-400",
};

const BLANK_FORM = {
  code: "",
  name: "",
  category: "COMPANY",
  timing: "POST_TAX",
  employeeRate: "0",
};

// Rates arrive as decimal strings; a blank or unparsable one reads as "—" rather
// than "NaN%" in the table.
function rateLabel(value: unknown): string {
  const rate = Number(value);
  return Number.isFinite(rate) && rate > 0 ? `${rate.toFixed(2)}%` : "—";
}

export function DeductionsTab() {
  const { user } = useAuth();
  const { activeCompanyId } = useActiveCompany(!!user, user?.id ?? null);
  const companyId = activeCompanyId ?? null;
  const { toast } = useToast();
  const { can } = usePermissions();
  const [assignment,assign]=useState<React.ComponentProps<typeof PayrollElementRulesDialog>["template"]>();
  // POST /deduction-types is requirePayrollApproval on the server.
  const canManage = can("payroll.approve");

  const [search, setSearch] = useState("");
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [form, setForm] = useState(BLANK_FORM);

  const { data: deductionTypes = [], isLoading } = useQuery({
    queryKey: [`/api/companies/${companyId}/payroll/deduction-types`],
    enabled: !!companyId,
  });

  const saveMutation = useMutation({
    mutationFn: async (data: typeof BLANK_FORM) => {
      const res = await apiRequest("POST", `/api/companies/${companyId}/payroll/deduction-types`, {
        ...data,
        companyId,
      });
      return res.json();
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: [`/api/companies/${companyId}/payroll/deduction-types`] });
      toast({ title: "Saved successfully" });
      setIsModalOpen(false);
      setForm(BLANK_FORM);
    },
    onError: (e: any) => toast({ title: "Save failed", description: e.message, variant: "destructive" }),
  });

  const filtered = (deductionTypes as any[]).filter((d: any) => {
    const q = search.toLowerCase();
    return !q || d.name?.toLowerCase().includes(q) || d.code?.toLowerCase().includes(q);
  });

  function handleSave(e: React.FormEvent) {
    e.preventDefault();
    saveMutation.mutate(form);
  }

  return (
    <div className="flex flex-col gap-6 max-w-7xl mx-auto w-full">
      {assignment && <PayrollElementRulesDialog companyId={companyId} open={true} template={assignment}
        onOpenChange={open=>{if(!open)assign(undefined)}} onSaved={()=>assign(undefined)}/>}
      <div className="flex flex-col md:flex-row items-start md:items-center justify-between gap-4">
        <div>
          <h2 className="text-2xl font-bold bg-clip-text text-transparent bg-gradient-to-r from-slate-900 to-slate-600 dark:from-slate-100 dark:to-slate-400">Deductions</h2>
          <p className="text-sm text-muted-foreground mt-1">Saving a type does not deduct pay. Assign a recurring deduction and confirm who it applies to. Changes to a type do not update existing rules.</p>
        </div>

          {canManage ? (
          <Dialog open={isModalOpen} onOpenChange={setIsModalOpen}>
            <DialogTrigger asChild>
              <Button onClick={() => setForm(BLANK_FORM)} className="bg-gradient-to-r from-indigo-600 to-blue-600 hover:from-indigo-700 hover:to-blue-700 text-white shadow-md shadow-indigo-200 dark:shadow-none gap-2">
                <Plus className="h-4 w-4" /> Create New
              </Button>
            </DialogTrigger>
            <DialogContent className="sm:max-w-[425px]">
              <DialogHeader>
                <DialogTitle>Add Deduction Type</DialogTitle>
              </DialogHeader>
              <form onSubmit={handleSave} className="space-y-4 pt-4">
                <div className="space-y-2">
                  <Label>Code</Label>
                  <Input 
                    required 
                    value={form.code} 
                    onChange={e => setForm(f => ({ ...f, code: e.target.value.toUpperCase() }))} 
                    placeholder="e.g. NSSA"
                    className="font-mono uppercase" 
                  />
                </div>
                <div className="space-y-2">
                  <Label>Name</Label>
                  <Input 
                    required 
                    value={form.name} 
                    onChange={e => setForm(f => ({ ...f, name: e.target.value }))} 
                    placeholder="e.g. National Social Security" 
                  />
                </div>
                <div className="space-y-2">
                  <Label>Category</Label>
                  <Select value={form.category} onValueChange={v => setForm(f => ({ ...f, category: v }))}>
                    <SelectTrigger><SelectValue /></SelectTrigger>
                    <SelectContent>
                      <SelectItem value="COMPANY">Company</SelectItem>
                      <SelectItem value="VOLUNTARY">Voluntary</SelectItem>
                      <SelectItem value="OTHER">Other</SelectItem>
                    </SelectContent>
                  </Select>
                </div>
                <div className="space-y-2">
                  <Label>Timing</Label>
                  <Select value={form.timing} onValueChange={v => setForm(f => ({ ...f, timing: v }))}>
                    <SelectTrigger><SelectValue /></SelectTrigger>
                    <SelectContent>
                      <SelectItem value="PRE_TAX">Pre-Tax</SelectItem>
                      <SelectItem value="POST_TAX">Post-Tax</SelectItem>
                    </SelectContent>
                  </Select>
                </div>
                <div className="space-y-2">
                  <Label>Employee Rate (%)</Label>
                  <Input 
                    type="number" 
                    step="0.01" 
                    min="0"
                    max="100"
                    value={form.employeeRate} 
                    onChange={e => setForm(f => ({ ...f, employeeRate: e.target.value }))} 
                    className="font-mono"
                  />
                </div>
                <div className="flex justify-end gap-2 pt-4">
                  <Button type="button" variant="ghost" onClick={() => setIsModalOpen(false)}>Cancel</Button>
                  <Button type="submit" disabled={saveMutation.isPending} className="bg-indigo-600 hover:bg-indigo-700 text-white gap-2">
                    {saveMutation.isPending ? <Loader2 className="h-4 w-4 animate-spin" /> : <Save className="h-4 w-4" />}
                    Save Record
                  </Button>
                </div>
              </form>
            </DialogContent>
          </Dialog>
          ) : (
            <Badge variant="outline" className="px-3 py-2 text-xs font-medium text-slate-500 border-slate-200 dark:border-slate-800 inline-flex items-center gap-2">
              <Lock className="h-3.5 w-3.5" /> View only
            </Badge>
          )}
        </div>

        <Card className="border-slate-200/60 dark:border-slate-800 shadow-sm overflow-hidden">
          <CardHeader className="bg-slate-50/50 dark:bg-slate-900/20 border-b border-slate-100 dark:border-slate-800 py-3">
            <div className="flex items-center gap-2 max-w-sm">
              <div className="relative w-full">
                <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-slate-400" />
                <Input 
                  placeholder="Search deductions..." 
                  value={search} 
                  onChange={e => setSearch(e.target.value)}
                  className="pl-9 h-9 bg-white dark:bg-slate-950" 
                />
              </div>
            </div>
          </CardHeader>
          <CardContent className="p-0">
            <PagedRows items={filtered}>{shown=>(
<Table>
              <TableHeader>
                <TableRow className="bg-slate-50 dark:bg-slate-900/50 hover:bg-slate-50 dark:hover:bg-slate-900/50">
                  <TableHead className="w-[100px]">Code</TableHead>
                  <TableHead>Name</TableHead>
                  <TableHead>Category</TableHead>
                  <TableHead>Timing</TableHead>
                  <TableHead className="text-right">Employee Rate</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {isLoading ? (
                  <TableRow>
                    <TableCell colSpan={5} className="h-24 text-center text-muted-foreground">
                      <LoadingRows rows={4} />
                    </TableCell>
                  </TableRow>
                ) : filtered.length === 0 ? (
                  <TableRow>
                    <TableCell colSpan={5} className="h-24 text-center text-muted-foreground">
                      No deductions found.
                    </TableCell>
                  </TableRow>
                ) : (
                  shown.map((d: any) => (
                    <TableRow key={d.id} className="hover:bg-slate-50 dark:hover:bg-slate-800/50 transition-colors">
                      <TableCell className="font-mono font-medium text-slate-700 dark:text-slate-300">{d.code}</TableCell>
                      <TableCell className="font-medium text-slate-900 dark:text-slate-100">
                        {d.name}
                        {can("payroll.write") && d.isActive!==false && !["STATUTORY","LOAN","PENSION"].includes(d.category) &&
                          <Button type="button" variant="outline" size="sm" className="ml-2" onClick={()=>assign({
                            type:"DEDUCTION",name:d.name,isTaxable:false,isTaxDeductible:d.timing==="PRE_TAX",appliesToAll:false,
                            calculationMethod:Number(d.employeeRate)>0?"PERCENTAGE":"FIXED",
                            percentageRate:Number(d.employeeRate)>0?String(Number(d.employeeRate)):""
                          })}>Assign deduction</Button>}
                        {d.companyId == null && (
                          <Badge variant="secondary" className="ml-2 text-[9px] uppercase tracking-wider font-semibold px-1.5 py-0 border-0 text-slate-500">
                            Built-in
                          </Badge>
                        )}
                      </TableCell>
                      <TableCell>
                        <Badge className={cn("font-medium", CAT_COLORS[d.category] || CAT_COLORS.OTHER)}>
                          {d.category}
                        </Badge>
                      </TableCell>
                      <TableCell className="text-slate-500">{d.timing ? String(d.timing).replace('_', '-') : "—"}</TableCell>
                      <TableCell className="text-right font-mono">
                        {rateLabel(d.employeeRate)}
                      </TableCell>
                    </TableRow>
                  ))
                )}
              </TableBody>
            </Table>
          )}</PagedRows>
          </CardContent>
        </Card>
      </div>
  );
}
