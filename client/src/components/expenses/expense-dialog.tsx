import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import {
  insertExpenseSchema,
  type InsertExpense,
  type Expense,
} from "@shared/schema";
import { EXPENSE_CATEGORIES } from "@shared/expense-categories";
import { useCreateExpense, useUpdateExpense } from "@/hooks/use-expenses";
import { useSuppliers } from "@/hooks/use-suppliers";
import { useDepartments } from "@/hooks/use-departments";
import { useCostCenters } from "@/hooks/use-cost-centers";
import { isLesothoInstance } from "@/lib/country-detect";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import {
  Form,
  FormControl,
  FormField,
  FormItem,
  FormLabel,
  FormMessage,
} from "@/components/ui/form";
import { Input } from "@/components/ui/input";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import { Plus, Loader2, ReceiptText } from "lucide-react";
import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { apiFetch } from "@/lib/api";
import { useToast } from "@/hooks/use-toast";

const expenseCategories = EXPENSE_CATEGORIES;

const paymentMethods = [
  "Cash",
  "Bank Transfer",
  "Card",
  "Mobile Money",
  "Other",
];

interface Props {
  companyId: number;
  expense?: Expense;
  trigger?: React.ReactNode;
}

export function ExpenseDialog({ companyId, expense, trigger }: Props) {
  const { toast } = useToast();
  const [open, setOpen] = useState(false);
  const createExpense = useCreateExpense(companyId);
  const updateExpense = useUpdateExpense();
  const { data: suppliers } = useSuppliers(companyId);
  const { data: departments = [] } = useDepartments(companyId);
  const { data: costCenters = [] } = useCostCenters(companyId);

  const { data: segments } = useQuery<any[]>({
    queryKey: ["/api/accounting/segments", companyId],
    enabled: !!companyId,
    queryFn: async () => {
      const res = await apiFetch(`/api/accounting/segments`);
      if (!res.ok) return [];
      return res.json();
    },
  });

  const { data: productionRuns } = useQuery<any[]>({
    queryKey: [`/api/companies/${companyId}/manufacturing/production-runs`],
    enabled: !!companyId,
    queryFn: async () => {
      const res = await apiFetch(`/api/companies/${companyId}/manufacturing/production-runs`);
      if (!res.ok) return [];
      return res.json();
    },
  });

  const isEditing = !!expense;

  const form = useForm<InsertExpense>({
    resolver: zodResolver(insertExpenseSchema),
    defaultValues: {
      companyId: companyId,
      description: expense?.description || "",
      amount: expense?.amount || "0",
      category: expense?.category || "Other",
      departmentId: expense?.departmentId || undefined,
      costCenterId: expense?.costCenterId || undefined,
      currency: expense?.currency || (isLesothoInstance() ? "LSL" : "USD"),
      supplierId: expense?.supplierId || undefined,
      segmentId: expense?.segmentId || undefined,
      productionRunId: expense?.productionRunId || undefined,
      expenseDate: expense?.expenseDate
        ? new Date(expense.expenseDate)
        : new Date(),
      paymentMethod: expense?.paymentMethod || "Cash",
      reference: expense?.reference || "",
      status: expense?.status || "paid",
      notes: expense?.notes || "",
    },
  });

  const onSubmit = async (data: InsertExpense) => {
    try {
      const result = isEditing
        ? await updateExpense.mutateAsync({ id: expense.id, data })
        : await createExpense.mutateAsync(data);
      const pendingApproval = result?.status === 202 || Boolean(result?.data?.approval);
      toast({
        title: pendingApproval
          ? "Expense submitted for approval"
          : isEditing
            ? "Expense updated"
            : "Expense recorded",
        description: pendingApproval
          ? result?.data?.message || "Your expense is waiting in the approvals inbox."
          : undefined,
      });
      setOpen(false);
      if (!isEditing) form.reset();
    } catch (error: any) {
      toast({
        title: "Failed to save expense",
        description: error?.message || "Please check the form values and try again.",
        variant: "destructive",
      });
    }
  };

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        {trigger ? (
          trigger
        ) : (
          <Button className="gap-2 bg-gradient-to-r from-amber-600 to-orange-600 hover:from-amber-700 hover:to-orange-700 text-white shadow-lg shadow-amber-500/20 rounded-xl transition-all duration-300 hover:-translate-y-0.5">
            <Plus className="w-4 h-4" />
            Record Expense
          </Button>
        )}
      </DialogTrigger>
      <DialogContent className="max-w-2xl max-h-[90vh] overflow-y-auto rounded-3xl">
        <DialogHeader>
          <div className="w-12 h-12 rounded-2xl bg-amber-100 flex items-center justify-center text-amber-600 mb-4">
            <ReceiptText className="w-6 h-6" />
          </div>
          <DialogTitle className="text-2xl font-display font-bold text-slate-900">
            {isEditing ? "Edit Expense" : "Record New Expense"}
          </DialogTitle>
          <DialogDescription>
            Track your business spending for accurate profit and loss reporting.
          </DialogDescription>
        </DialogHeader>

        <Form {...form}>
          <form
            onSubmit={form.handleSubmit(onSubmit)}
            className="space-y-5 py-4"
          >
            <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
              <FormField
                control={form.control}
                name="description"
                render={({ field }) => (
                  <FormItem>
                    <FormLabel className="text-slate-700 font-semibold">
                      Description
                    </FormLabel>
                    <FormControl>
                      <Input
                        placeholder="What was this for?"
                        {...field}
                        className="rounded-xl bg-slate-50 border-slate-200 focus-visible:ring-amber-500/20"
                      />
                    </FormControl>
                    <FormMessage />
                  </FormItem>
                )}
              />

              <FormField
                control={form.control}
                name="category"
                render={({ field }) => (
                  <FormItem>
                    <FormLabel className="text-slate-700 font-semibold">
                      Category
                    </FormLabel>
                    <Select
                      onValueChange={field.onChange}
                      value={field.value ?? "Other"}
                    >
                      <FormControl>
                        <SelectTrigger className="rounded-xl bg-slate-50 border-slate-200 focus:ring-amber-500/20">
                          <SelectValue placeholder="Select category" />
                        </SelectTrigger>
                      </FormControl>
                      <SelectContent className="rounded-xl shadow-xl">
                        {expenseCategories.map((c) => (
                          <SelectItem key={c} value={c}>
                            {c}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                    <FormMessage />
                  </FormItem>
                )}
              />

              <FormField
                control={form.control}
                name="departmentId"
                render={({ field }) => (
                  <FormItem>
                    <FormLabel className="text-slate-700 font-semibold">Department</FormLabel>
                    <Select
                      onValueChange={(v) => field.onChange(v === "none" ? undefined : Number(v))}
                      value={field.value ? String(field.value) : "none"}
                    >
                      <FormControl>
                        <SelectTrigger className="rounded-xl bg-slate-50 border-slate-200 focus:ring-amber-500/20">
                          <SelectValue placeholder="Select department" />
                        </SelectTrigger>
                      </FormControl>
                      <SelectContent className="rounded-xl shadow-xl">
                        <SelectItem value="none">No Department</SelectItem>
                        {departments.map((d) => (
                          <SelectItem key={d.id} value={String(d.id)}>
                            {d.name}{d.code ? ` (${d.code})` : ""}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                    <FormMessage />
                  </FormItem>
                )}
              />

              <FormField
                control={form.control}
                name="costCenterId"
                render={({ field }) => (
                  <FormItem>
                    <FormLabel className="text-slate-700 font-semibold">Cost Centre</FormLabel>
                    <Select
                      onValueChange={(v) => field.onChange(v === "none" ? undefined : Number(v))}
                      value={field.value ? String(field.value) : "none"}
                    >
                      <FormControl>
                        <SelectTrigger className="rounded-xl bg-slate-50 border-slate-200 focus:ring-amber-500/20">
                          <SelectValue placeholder="Select cost centre" />
                        </SelectTrigger>
                      </FormControl>
                      <SelectContent className="rounded-xl shadow-xl">
                        <SelectItem value="none">No Cost Centre</SelectItem>
                        {costCenters.map((cc) => (
                          <SelectItem key={cc.id} value={String(cc.id)}>
                            {cc.name}{cc.code ? ` (${cc.code})` : ""}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                    <FormMessage />
                  </FormItem>
                )}
              />
            </div>

            <div className="grid grid-cols-1 md:grid-cols-3 gap-5">
              <FormField
                control={form.control}
                name="amount"
                render={({ field }) => (
                  <FormItem>
                    <FormLabel className="text-slate-700 font-semibold">
                      Amount
                    </FormLabel>
                    <FormControl>
                      <Input
                        type="number"
                        step="0.01"
                        placeholder="0.00"
                        {...field}
                        className="rounded-xl bg-slate-50 border-slate-200 focus-visible:ring-amber-500/20"
                      />
                    </FormControl>
                    <FormMessage />
                  </FormItem>
                )}
              />
              <FormField
                control={form.control}
                name="currency"
                render={({ field }) => (
                  <FormItem>
                    <FormLabel className="text-slate-700 font-semibold">
                      Currency
                    </FormLabel>
                    <Select
                      onValueChange={field.onChange}
                      value={field.value ?? "USD"}
                    >
                      <FormControl>
                        <SelectTrigger className="rounded-xl bg-slate-50 border-slate-200 focus:ring-amber-500/20">
                          <SelectValue placeholder="Cur" />
                        </SelectTrigger>
                      </FormControl>
                      <SelectContent className="rounded-xl shadow-xl">
                        {isLesothoInstance() ? (
                          <SelectItem value="LSL">LSL</SelectItem>
                        ) : (
                          <>
                            <SelectItem value="USD">USD</SelectItem>
                            <SelectItem value="ZWG">ZWG</SelectItem>
                            <SelectItem value="ZAR">ZAR</SelectItem>
                          </>
                        )}
                      </SelectContent>
                    </Select>
                    <FormMessage />
                  </FormItem>
                )}
              />
              <FormField
                control={form.control}
                name="status"
                render={({ field }) => (
                  <FormItem>
                    <FormLabel className="text-slate-700 font-semibold">
                      Status
                    </FormLabel>
                    <Select
                      onValueChange={field.onChange}
                      value={field.value ?? "paid"}
                    >
                      <FormControl>
                        <SelectTrigger className="rounded-xl bg-slate-50 border-slate-200 focus:ring-amber-500/20">
                          <SelectValue placeholder="Status" />
                        </SelectTrigger>
                      </FormControl>
                      <SelectContent className="rounded-xl shadow-xl">
                        <SelectItem value="paid">Paid</SelectItem>
                        <SelectItem value="pending">Pending</SelectItem>
                      </SelectContent>
                    </Select>
                    <FormMessage />
                  </FormItem>
                )}
              />
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
              <FormField
                control={form.control}
                name="expenseDate"
                render={({ field }) => (
                  <FormItem>
                    <FormLabel className="text-slate-700 font-semibold">
                      Date
                    </FormLabel>
                    <FormControl>
                      <Input
                        type="date"
                        value={
                          field.value instanceof Date && !Number.isNaN(field.value.getTime())
                            ? field.value.toISOString().split("T")[0]
                            : typeof field.value === "string"
                              ? field.value
                              : ""
                        }
                        onChange={(e) => {
                          if (!e.target.value) return;
                          const parsed = new Date(e.target.value);
                          if (!Number.isNaN(parsed.getTime())) {
                            field.onChange(parsed);
                          }
                        }}
                        className="rounded-xl bg-slate-50 border-slate-200 focus-visible:ring-amber-500/20"
                      />
                    </FormControl>
                    <FormMessage />
                  </FormItem>
                )}
              />
              <FormField
                control={form.control}
                name="supplierId"
                render={({ field }) => (
                  <FormItem>
                    <FormLabel className="text-slate-700 font-semibold">
                      Vendor / Supplier
                    </FormLabel>
                    <Select
                      onValueChange={(v) =>
                        field.onChange(v === "none" ? undefined : parseInt(v))
                      }
                      value={field.value?.toString() || "none"}
                    >
                      <FormControl>
                        <SelectTrigger className="rounded-xl bg-slate-50 border-slate-200 focus:ring-amber-500/20">
                          <SelectValue placeholder="Select vendor" />
                        </SelectTrigger>
                      </FormControl>
                      <SelectContent className="rounded-xl shadow-xl">
                        <SelectItem value="none">None</SelectItem>
                        {suppliers?.map((s) => (
                          <SelectItem key={s.id} value={s.id.toString()}>
                            {s.name}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                    <FormMessage />
                  </FormItem>
                )}
              />
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
              <FormField
                control={form.control}
                name="segmentId"
                render={({ field }) => (
                  <FormItem>
                    <FormLabel className="text-slate-700 font-semibold">
                      Segment / Dimension
                    </FormLabel>
                    <Select
                      onValueChange={(v) =>
                        field.onChange(v === "none" ? undefined : parseInt(v))
                      }
                      value={field.value?.toString() || "none"}
                    >
                      <FormControl>
                        <SelectTrigger className="rounded-xl bg-slate-50 border-slate-200 focus:ring-amber-500/20">
                          <SelectValue placeholder="Select segment" />
                        </SelectTrigger>
                      </FormControl>
                      <SelectContent className="rounded-xl shadow-xl">
                        <SelectItem value="none">None</SelectItem>
                        {segments?.map((s) => (
                          <SelectItem key={s.id} value={s.id.toString()}>
                            {s.name}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                    <FormMessage />
                  </FormItem>
                )}
              />
              <FormField
                control={form.control}
                name="productionRunId"
                render={({ field }) => (
                  <FormItem>
                    <FormLabel className="text-slate-700 font-semibold">
                      Production Run
                    </FormLabel>
                    <Select
                      onValueChange={(v) =>
                        field.onChange(v === "none" ? undefined : parseInt(v))
                      }
                      value={field.value?.toString() || "none"}
                    >
                      <FormControl>
                        <SelectTrigger className="rounded-xl bg-slate-50 border-slate-200 focus:ring-amber-500/20">
                          <SelectValue placeholder="Map to Production Run" />
                        </SelectTrigger>
                      </FormControl>
                      <SelectContent className="rounded-xl shadow-xl">
                        <SelectItem value="none">None</SelectItem>
                        {productionRuns?.map((pr) => (
                          <SelectItem key={pr.id} value={pr.id.toString()}>
                            {pr.id} - {pr.status}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                    <FormMessage />
                  </FormItem>
                )}
              />
            </div>


            <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
              <FormField
                control={form.control}
                name="paymentMethod"
                render={({ field }) => (
                  <FormItem>
                    <FormLabel className="text-slate-700 font-semibold">
                      Payment Method
                    </FormLabel>
                    <Select
                      onValueChange={field.onChange}
                      value={field.value ?? "Cash"}
                    >
                      <FormControl>
                        <SelectTrigger className="rounded-xl bg-slate-50 border-slate-200 focus:ring-amber-500/20">
                          <SelectValue placeholder="Select method" />
                        </SelectTrigger>
                      </FormControl>
                      <SelectContent className="rounded-xl shadow-xl">
                        {paymentMethods.map((m) => (
                          <SelectItem key={m} value={m}>
                            {m}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                    <FormMessage />
                  </FormItem>
                )}
              />
              <FormField
                control={form.control}
                name="reference"
                render={({ field }) => (
                  <FormItem>
                    <FormLabel className="text-slate-700 font-semibold">
                      Reference #
                    </FormLabel>
                    <FormControl>
                      <Input
                        placeholder="Receipt, Ref ID, etc."
                        {...field}
                        value={field.value || ""}
                        className="rounded-xl bg-slate-50 border-slate-200 focus-visible:ring-amber-500/20"
                      />
                    </FormControl>
                    <FormMessage />
                  </FormItem>
                )}
              />
            </div>

            <FormField
              control={form.control}
              name="notes"
              render={({ field }) => (
                <FormItem>
                  <FormLabel className="text-slate-700 font-semibold">
                    Additional Notes
                  </FormLabel>
                  <FormControl>
                    <Textarea
                      placeholder="Additional details..."
                      className="resize-none rounded-xl bg-slate-50 border-slate-200 focus-visible:ring-amber-500/20"
                      {...field}
                      value={field.value || ""}
                    />
                  </FormControl>
                  <FormMessage />
                </FormItem>
              )}
            />

            <div className="flex justify-end gap-3 pt-4 border-t border-slate-100">
              <Button
                type="button"
                variant="outline"
                onClick={() => setOpen(false)}
                className="rounded-xl border-slate-200"
              >
                Cancel
              </Button>
              <Button
                type="submit"
                disabled={createExpense.isPending || updateExpense.isPending}
                className="rounded-xl bg-amber-600 hover:bg-amber-700 text-white shadow-lg shadow-amber-500/20"
              >
                {(createExpense.isPending || updateExpense.isPending) && (
                  <Loader2 className="w-4 h-4 mr-2 animate-spin" />
                )}
                {isEditing ? "Update Expense" : "Record Expense"}
              </Button>
            </div>
          </form>
        </Form>
      </DialogContent>
    </Dialog>
  );
}
