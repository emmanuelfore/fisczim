import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { api, buildUrl } from "@shared/routes";
import { type CreateInvoiceRequest } from "@shared/schema";
import { apiFetch } from "@/lib/api";
import { useToast } from "@/hooks/use-toast";

export interface InvoiceFilters {
  page?: number;
  limit?: number;
  search?: string;
  status?: string;
  type?: string;
  documentScope?: "invoice" | "quotation";
  dateFrom?: Date;
  dateTo?: Date;
  branchId?: number;
  customerId?: string;
}

export function useInvoices(companyId: number, filters: InvoiceFilters = {}) {
  return useQuery({
    queryKey: [api.invoices.list.path, companyId, filters],
    queryFn: async () => {
      const queryParams: any = { companyId, ...filters };
      // Convert dates to strings
      if (filters.dateFrom) queryParams.dateFrom = filters.dateFrom.toISOString();
      if (filters.dateTo) queryParams.dateTo = filters.dateTo.toISOString();
      if (filters.branchId) queryParams.branchId = filters.branchId;
      if (filters.customerId) queryParams.customerId = filters.customerId;

      const url = buildUrl(api.invoices.list.path, queryParams);
      const res = await apiFetch(url);
      if (!res.ok) throw new Error("Failed to fetch invoices");
      return await res.json();
    },
    enabled: !!companyId,
    placeholderData: (previousData) => previousData, // keepPreviousData logic
  });
}

export function useInvoice(id: number) {
  return useQuery({
    queryKey: [api.invoices.get.path, id],
    queryFn: async () => {
      const url = buildUrl(api.invoices.get.path, { id });
      const res = await apiFetch(url);
      if (!res.ok) throw new Error("Failed to fetch invoice");
      return api.invoices.get.responses[200].parse(await res.json());
    },
    enabled: !!id,
  });
}

type CreateInvoicePayload = CreateInvoiceRequest & {
  idempotencyKey?: string;
};

export function useCreateInvoice(companyId: number) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (data: CreateInvoicePayload) => {
      // normalize any Date objects to ISO strings
      const payload: any = { ...data };
      if (payload.issueDate instanceof Date) payload.issueDate = payload.issueDate.toISOString();
      if (payload.dueDate instanceof Date) payload.dueDate = payload.dueDate.toISOString();
      const idempotencyKey = payload.idempotencyKey;
      delete payload.idempotencyKey;

      const url = buildUrl(api.invoices.create.path, { companyId });
      const res = await apiFetch(url, {
        method: "POST",
        headers: idempotencyKey ? { "Idempotency-Key": idempotencyKey } : undefined,
        body: JSON.stringify(payload),
      });
      if (!res.ok) {
        const error = await res.json();
        throw new Error(error.message || "Failed to create invoice");
      }
      // HTTP 202 means the document is in the approval inbox, not yet posted.
      return await res.json() as any;
    },
    onSuccess: (data) => {
      queryClient.invalidateQueries({ queryKey: [api.invoices.list.path, companyId] });
      if (data?.approval) {
        queryClient.invalidateQueries({ queryKey: ["/api/approvals"] });
      }
    },
  });
}

import { getZimraErrorMessage } from "@/lib/zimra-errors";

export function useUpdateInvoice() {
  const queryClient = useQueryClient();
  const { toast } = useToast();

  return useMutation({
    mutationFn: async ({ id, data }: { id: number; data: Partial<CreateInvoiceRequest> }) => {
      // ensure dates are serialized properly
      const payload: any = { ...data };
      if (payload.issueDate instanceof Date) payload.issueDate = payload.issueDate.toISOString();
      if (payload.dueDate instanceof Date) payload.dueDate = payload.dueDate.toISOString();

      const url = buildUrl(api.invoices.update.path, { id });
      const res = await apiFetch(url, {
        method: "PUT",
        body: JSON.stringify(payload),
      });
      if (!res.ok) {
        throw await res.json();
      }
      return api.invoices.update.responses[200].parse(await res.json());
    },
    onSuccess: (data) => {
      queryClient.invalidateQueries({ queryKey: [api.invoices.list.path] });
      queryClient.invalidateQueries({ queryKey: [api.invoices.get.path, data.id] });
      toast({
        title: "Success",
        description: "Invoice updated successfully",
      });
    },
    onError: (err: any) => {
      const zimraErr = getZimraErrorMessage(err.zimraErrorCode);
      toast({
        title: zimraErr.title,
        description: err.message || zimraErr.message,
        variant: "destructive",
      });
    },
  });
}

export function useFiscalizeInvoice() {
  const queryClient = useQueryClient();
  const { toast } = useToast();

  return useMutation({
    mutationFn: async (id: number) => {
      const url = buildUrl(api.invoices.fiscalize.path, { id });
      const res = await apiFetch(url, { method: "POST" });
      if (!res.ok) {
        throw await res.json();
      }
      return api.invoices.fiscalize.responses[200].parse(await res.json());
    },
    onSuccess: (data, id) => {
      const fiscalizedInvoice = data as typeof data & { validationErrors?: unknown[] };
      queryClient.invalidateQueries({ queryKey: [api.invoices.get.path, id] });
      // Also invalidate list if we are viewing the list
      queryClient.invalidateQueries({ queryKey: [api.invoices.list.path] });

      // Filter out RCPT041 (Minor "after fiscal day end" warning) that the user wants to ignore
      const significantErrors = (fiscalizedInvoice.validationErrors || []).filter(
        (err: any) => err.errorCode !== "RCPT041"
      );

      // Check if there are validation errors
      if (significantErrors.length > 0) {
        toast({
          title: "Fiscalization Completed with Errors",
          description: `Receipt submitted but ${significantErrors.length} validation error(s) found.`,
          variant: "destructive"
        });
      } else {
        toast({
          title: "Invoice Fiscalized Successfully",
          description: `Fiscal Number: ${data.fiscalCode}`,
          className: "bg-green-100 text-green-900"
        });
      }
    },
    onError: (err: any) => {
      // Invalidate queries so UI updates with "Failed" status and validation errors
      queryClient.invalidateQueries({ queryKey: [api.invoices.get.path] }); // Invalidate all invoice details
      queryClient.invalidateQueries({ queryKey: [api.invoices.list.path] });

      if (err?.code === "FISCAL_PREFLIGHT_FAILED") {
        if (err.invoiceId) {
          queryClient.invalidateQueries({ queryKey: [api.invoices.get.path, err.invoiceId] });
        }
        const count = Array.isArray(err.validationErrors)
          ? err.validationErrors.length
          : Array.isArray(err.issues)
            ? err.issues.length
            : 0;
        toast({
          title: "Preflight Checks Failed",
          description: count > 0
            ? `${count} issue(s) were saved on the invoice. Use "Correct & Fiscalize" to edit the highlighted data, then fiscalize again.`
            : err.message || 'Use "Correct & Fiscalize" to review the invoice details, then fiscalize again.',
          variant: "destructive"
        });
        return;
      }

      const zimraErr = getZimraErrorMessage(err.zimraErrorCode);
      toast({
        title: zimraErr.title,
        description: err.message || zimraErr.message,
        variant: "destructive"
      });
    }
  });
}

export function useDeleteInvoice() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (id: number) => {
      const url = buildUrl("/api/invoices/:id", { id });
      const res = await apiFetch(url, { method: "DELETE" });
      if (!res.ok) throw new Error("Failed to delete invoice");
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: [api.invoices.list.path] });
    },
  });
}

export function useCreateCreditNote() {
  const queryClient = useQueryClient();
  const { toast } = useToast();

  return useMutation({
    mutationFn: async ({ invoiceId, reason }: { invoiceId: number; reason: string }) => {
      const res = await apiFetch(`/api/invoices/${invoiceId}/credit-note`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ reason }),
      });
      if (!res.ok) {
        const error = await res.json();
        throw new Error(error.message || "Failed to create credit note");
      }
      return await res.json(); // New invoice object or approval receipt
    },
    onSuccess: (data) => {
      queryClient.invalidateQueries({ queryKey: [api.invoices.list.path] });
      if (data?.approval) {
        queryClient.invalidateQueries({ queryKey: ["/api/approvals"] });
        toast({
          title: "Credit Note Submitted",
          description: data.message || "An approver must authorise this credit note before it is issued.",
        });
        return;
      }
      queryClient.invalidateQueries({ queryKey: [api.products.list.path, data.companyId] });
      queryClient.invalidateQueries({ queryKey: [api.inventory.transactions.path, data.companyId] });
      queryClient.invalidateQueries({ queryKey: [api.reports.stockValuation.path, data.companyId] });
      toast({
        title: "Credit Note Created",
        description: `Draft CN-${data.id} created successfully.`,
      });
    },
    onError: (error: Error) => {
      toast({
        title: "Error",
        description: error.message,
        variant: "destructive",
      });
    },
  });
}

export function useCreateDebitNote() {
  const queryClient = useQueryClient();
  const { toast } = useToast();

  return useMutation({
    mutationFn: async ({ invoiceId, reason }: { invoiceId: number; reason: string }) => {
      const res = await apiFetch(`/api/invoices/${invoiceId}/debit-note`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ reason }),
      });
      if (!res.ok) {
        const error = await res.json();
        throw new Error(error.message || "Failed to create debit note");
      }
      return await res.json(); // Returns the new invoice object
    },
    onSuccess: (data) => {
      queryClient.invalidateQueries({ queryKey: [api.invoices.list.path] });
      queryClient.invalidateQueries({ queryKey: [api.products.list.path, data.companyId] });
      queryClient.invalidateQueries({ queryKey: [api.inventory.transactions.path, data.companyId] });
      queryClient.invalidateQueries({ queryKey: [api.reports.stockValuation.path, data.companyId] });
      toast({
        title: "Debit Note Created",
        description: `Draft DN-${data.id} created successfully.`,
      });
    },
    onError: (error: Error) => {
      toast({
        title: "Error",
        description: error.message,
        variant: "destructive",
      });
    },
  });
}

export function useConvertQuotation() {
  const queryClient = useQueryClient();
  const { toast } = useToast();

  return useMutation({
    mutationFn: async (id: number) => {
      const res = await apiFetch(`/api/invoices/${id}/convert`, {
        method: "POST",
      });
      if (!res.ok) {
        const error = await res.json();
        throw new Error(error.message || "Failed to convert quotation");
      }
      return await res.json();
    },
    onSuccess: (data) => {
      queryClient.invalidateQueries({ queryKey: [api.invoices.list.path] });
      queryClient.invalidateQueries({ queryKey: [api.invoices.get.path, data.id] });
      toast({
        title: "Quotation Converted",
        description: "Your quotation has been converted to a draft invoice.",
      });
    },
    onError: (error: Error) => {
      toast({
        title: "Conversion Failed",
        description: error.message,
        variant: "destructive",
      });
    },
  });
}

export function usePayments(invoiceId: number) {
  return useQuery({
    queryKey: [api.payments.list.path, invoiceId],
    queryFn: async () => {
      const url = buildUrl(api.payments.list.path, { invoiceId });
      const res = await apiFetch(url);
      if (!res.ok) throw new Error("Failed to fetch payments");
      return api.payments.list.responses[200].parse(await res.json());
    },
    enabled: !!invoiceId,
  });
}

export function useInvoiceReceiptHistory(invoiceId: number) {
  return useQuery({
    queryKey: ["/api/invoices", invoiceId, "payment-summary"],
    queryFn: async () => {
      const response = await apiFetch(`/api/invoices/${invoiceId}/payment-summary`);
      if (!response.ok) throw new Error("Failed to fetch invoice receipt history");
      return response.json();
    },
    select: (summary) => {
      const history = new Map<number, {
        id: number;
        amount: number;
        paymentAmount: number;
        allocatedToThisInvoice: number;
        paymentDate: string;
        paymentMethod: string;
      }>();
      for (const row of summary.receiptHistory ?? []) {
        const amount = Number(row.allocatedToThisInvoice ?? row.amount);
        const existing = history.get(row.paymentId);
        if (existing) {
          existing.allocatedToThisInvoice += amount;
        } else {
          history.set(row.paymentId, {
            ...row,
            id: row.paymentId,
            allocatedToThisInvoice: amount,
          });
        }
      }
      return Array.from(history.values());
    },
    enabled: !!invoiceId,
  });
}

export function useAddPayment() {
  const queryClient = useQueryClient();
  const { toast } = useToast();

  return useMutation({
    mutationFn: async ({ invoiceId, data }: { invoiceId: number; data: any }) => {
      const url = buildUrl(api.payments.create.path, { invoiceId });
      const res = await apiFetch(url, {
        method: "POST",
        body: JSON.stringify(data),
      });
      if (!res.ok) {
        const error = await res.json();
        throw new Error(error.message || "Failed to add payment");
      }
      return await res.json() as any;
    },
    onSuccess: (data, variables) => {
      queryClient.invalidateQueries({ queryKey: [api.payments.list.path, variables.invoiceId] });
      queryClient.invalidateQueries({ queryKey: [api.invoices.get.path, variables.invoiceId] });
      queryClient.invalidateQueries({ queryKey: [api.invoices.list.path] });
      if (data?.approval) {
        queryClient.invalidateQueries({ queryKey: ["/api/approvals"] });
        toast({
          title: "Payment Submitted",
          description: data.message || "An approver must authorise this payment before it is posted.",
        });
        return;
      }
      toast({
        title: "Payment Recorded",
        description: "Payment has been successfully recorded.",
      });
    },
    onError: (error: Error) => {
      toast({
        title: "Error",
        description: error.message,
        variant: "destructive",
      });
    },
  });
}

export function useOrderStatus(companyId: number) {
  return useQuery({
    queryKey: [api.invoices.orderStatus.path, companyId],
    queryFn: async () => {
      const url = buildUrl(api.invoices.orderStatus.path, { companyId });
      const res = await apiFetch(url);
      if (!res.ok) throw new Error("Failed to fetch order status");
      return api.invoices.orderStatus.responses[200].parse(await res.json());
    },
    enabled: !!companyId,
    refetchInterval: false, // was 10s – on-demand only to avoid 429
    staleTime: 60_000,
    refetchOnWindowFocus: false,
  });
}

export function useUpdateOrderStatus() {
  const queryClient = useQueryClient();
  const { toast } = useToast();

  return useMutation({
    mutationFn: async ({ id, status, companyId }: { id: number; status: string; companyId: number }) => {
      const url = buildUrl(api.invoices.updateOrderStatus.path, { id });
      const res = await apiFetch(url, {
        method: "PATCH",
        body: JSON.stringify({ status }),
      });
      if (!res.ok) throw new Error("Failed to update status");
      return { success: true, status, companyId };
    },
    onSuccess: (data) => {
      queryClient.invalidateQueries({ queryKey: [api.invoices.orderStatus.path, data.companyId] });
      toast({
        title: "Status Updated",
        description: `Order status changed to ${data.status}`,
      });
    },
  });
}
