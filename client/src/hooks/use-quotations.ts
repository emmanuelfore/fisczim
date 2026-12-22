import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { type Quotation, type InsertQuotation, type InsertQuotationItem } from "@shared/schema";
import { apiFetch } from "@/lib/api";
import { useToast } from "./use-toast";
import { api } from "@shared/routes";

export function useQuotations(companyId: number) {
    return useQuery<Quotation[]>({
        queryKey: ["quotations", companyId],
        queryFn: async () => {
            if (!companyId) return [];
            const res = await apiFetch(`/api/companies/${companyId}/quotations`);
            if (!res.ok) throw new Error("Failed to fetch quotations");
            return await res.json();
        },
        enabled: !!companyId,
        staleTime: 0,
        refetchOnMount: "always",
    });
}

export function useQuotation(id: number) {
    return useQuery<Quotation & { items: any[]; customer: any; linkedInvoice?: { id: number; invoiceNumber: string; status: string | null } }>({
        queryKey: ["quotations", "detail", id],
        queryFn: async () => {
            const res = await apiFetch(`/api/quotations/${id}`);
            if (!res.ok) throw new Error("Failed to fetch quotation");
            return await res.json();
        },
        enabled: !!id,
    });
}

export function useCreateQuotation() {
    const queryClient = useQueryClient();
    const { toast } = useToast();

    return useMutation({
        mutationFn: async (data: InsertQuotation & { items: InsertQuotationItem[] }) => {
            const res = await apiFetch("/api/quotations", {
                method: "POST",
                body: JSON.stringify(data),
            });
            if (!res.ok) {
                const err = await res.json();
                throw new Error(err.message || "Failed to create quotation");
            }
            // 202 means the quotation is awaiting authorisation.
            return await res.json() as any;
        },
        onSuccess: (data) => {
            queryClient.invalidateQueries({ queryKey: ["quotations"] });
            if (data?.approval) {
                queryClient.invalidateQueries({ queryKey: ["/api/approvals"] });
                toast({ title: "Quotation Submitted", description: data.message || "An approver must authorise this quotation." });
                return;
            }
            toast({ title: "Quotation Created", description: `Quotation ${data.quotationNumber} saved.` });
        },
        onError: (error: Error) => {
            toast({ title: "Error", description: error.message, variant: "destructive" });
        },
    });
}

export function useUpdateQuotation() {
    const queryClient = useQueryClient();
    const { toast } = useToast();

    return useMutation({
        mutationFn: async ({ id, data, reviseIssued = false }: { id: number; data: Partial<InsertQuotation> & { items?: InsertQuotationItem[] }; reviseIssued?: boolean }) => {
            const res = await apiFetch(`/api/quotations/${id}`, {
                method: "PATCH",
                body: JSON.stringify({ ...data, reviseIssued }),
            });
            if (!res.ok) {
                const err = await res.json();
                throw new Error(err.message || "Failed to update quotation");
            }
            return await res.json();
        },
        onSuccess: (data) => {
            queryClient.invalidateQueries({ queryKey: ["quotations"] });
            toast({ title: "Quotation Updated", description: `Quotation ${data.quotationNumber} updated successfully.` });
        },
        onError: (error: Error) => {
            toast({ title: "Error", description: error.message, variant: "destructive" });
        },
    });
}

export function useIssueQuotation() {
    const queryClient = useQueryClient();
    const { toast } = useToast();

    return useMutation({
        mutationFn: async (id: number) => {
            const res = await apiFetch(`/api/quotations/${id}/authorize`, { method: "POST" });
            const data = await res.json();
            if (!res.ok) throw new Error(data.message || "Failed to issue quotation");
            return data;
        },
        onSuccess: (data) => {
            queryClient.invalidateQueries({ queryKey: ["quotations"] });
            if (data.approval) queryClient.invalidateQueries({ queryKey: ["/api/approvals"] });
            toast({
                title: data.approval ? "Quotation submitted for approval" : "Quotation issued",
                description: data.approval ? data.message : data.quotationNumber,
            });
        },
        onError: (error: Error) => {
            toast({ title: "Could not issue quotation", description: error.message, variant: "destructive" });
        },
    });
}

export function useDeleteQuotation() {
    const queryClient = useQueryClient();
    const { toast } = useToast();

    return useMutation({
        mutationFn: async (id: number) => {
            const res = await apiFetch(`/api/quotations/${id}`, { method: "DELETE" });
            if (!res.ok) throw new Error("Failed to delete quotation");
        },
        onSuccess: () => {
            queryClient.invalidateQueries({ queryKey: ["quotations"] });
            toast({ title: "Quotation Deleted" });
        },
        onError: (error: Error) => {
            toast({ title: "Error", description: error.message, variant: "destructive" });
        },
    });
}

export function useConvertToInvoice() {
    const queryClient = useQueryClient();
    const { toast } = useToast();

    return useMutation({
        mutationFn: async (id: number) => {
            const res = await apiFetch(`/api/quotations/${id}/convert`, { method: "POST" });
            if (!res.ok) {
                const err = await res.json();
                throw new Error(err.message || "Failed to convert quotation");
            }
            // 202 means an approver must release the conversion before an
            // invoice exists. Do not suggest the invoice was created.
            return await res.json() as any;
        },
        onSuccess: (data) => {
            queryClient.invalidateQueries({ queryKey: ["quotations"] });
            queryClient.invalidateQueries({ queryKey: [api.invoices.list.path] });
            if (data?.approval) {
                queryClient.invalidateQueries({ queryKey: ["/api/approvals"] });
                toast({ title: "Conversion Submitted", description: data.message || "An approver must authorise this conversion." });
                return;
            }
            toast({ title: "Conversion Successful", description: `Created Invoice ${data.invoiceNumber}.` });
        },
        onError: (error: Error) => {
            toast({ title: "Error", description: error.message, variant: "destructive" });
        },
    });
}

export function useConvertQuotationToSalesOrder() {
    const queryClient = useQueryClient();
    const { toast } = useToast();
    return useMutation({
        mutationFn: async (quotationId: number) => {
            const res = await apiFetch("/api/sales-orders/from-quotation", {
                method: "POST",
                body: JSON.stringify({ quotationId }),
            });
            const data = await res.json();
            if (!res.ok) throw new Error(data.message || data.error || "Failed to convert quotation");
            return data;
        },
        onSuccess: (data) => {
            queryClient.invalidateQueries({ queryKey: ["quotations"] });
            queryClient.invalidateQueries({ queryKey: ["/api/sales-orders"] });
            if (data.approval) {
                queryClient.invalidateQueries({ queryKey: ["/api/approvals"] });
                toast({ title: "Conversion submitted", description: data.message });
            }
        },
        onError: (error: Error) => {
            toast({ title: "Could not convert quotation", description: error.message, variant: "destructive" });
        },
    });
}
