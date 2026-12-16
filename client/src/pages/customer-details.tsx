import { InvoiceCustomFields } from "@/components/invoice-custom-fields";
import { useCurrencies } from "@/hooks/use-currencies";
import { Layout } from "@/components/layout";
import { useQuery } from "@tanstack/react-query";
import { useRoute, useLocation } from "wouter";
import { useCustomers, useUpdateCustomer, useCustomerStatement } from "@/hooks/use-customers";
import { type Customer } from "@shared/schema";
import { formatCurrencyAmount } from "@shared/currency";
import { getDefaultCurrency, isLesothoInstance } from "@/lib/country-detect";
import { useCompany } from "@/hooks/use-companies";
import { useInvoices } from "@/hooks/use-invoices";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardHeader,
  CardTitle,
  CardDescription,
} from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import {
  Loader2,
  ArrowLeft,
  Save,
  Download,
  Printer,
  Calendar as CalendarIcon,
  FileText,
  ShoppingCart,
  FileEdit,
  Plus,
} from "lucide-react";
import { useState, useEffect } from "react";
import { useToast } from "@/hooks/use-toast";
import { format, startOfMonth, endOfMonth, subMonths } from "date-fns";
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "@/components/ui/popover";
import { Calendar } from "@/components/ui/calendar";
import { cn } from "@/lib/utils";
import { PDFDownloadLink } from "@react-pdf/renderer";
import { CustomerStatementPDF } from "@/components/reports/customer-statement-pdf";
import { CustomerProductsTab } from "@/components/customer-products-tab";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";

import { LoadingRows, PageSkeleton } from "@/components/ui/page-skeleton";

export default function CustomerDetailsPage() {
  const [, params] = useRoute("/customers/:id");
  const [, setLocation] = useLocation();
  const customerId = parseInt(params?.id || "0");
  const { toast } = useToast();

  const companyId = parseInt(localStorage.getItem("selectedCompanyId") || "0");
  const { data: company } = useCompany(companyId);
  const { data: customer, isLoading: isLoadingCustomer } = useQuery<Customer>({
    queryKey: [`/api/companies/${companyId}/customers/${customerId}`],
    enabled: !!companyId && !!customerId,
  });
  const updateCustomer = useUpdateCustomer();

  // We will fetch up to 100 recent invoices for this customer
  const { data: invoicesResult, isLoading: isLoadingInvoices } = useInvoices(
    companyId,
    { limit: 100 },
  );

  const customerInvoices = invoicesResult?.data?.filter(
    (inv: any) => inv.customerId === customerId,
  );

  // Form State
  const [formData, setFormData] = useState<any>({});

  // Statement State
  const [dateRange, setDateRange] = useState<{ from: Date; to: Date }>({
    from: startOfMonth(new Date()),
    to: endOfMonth(new Date()),
  });
  const { data: currencies = [] } = useCurrencies(companyId);
  const [chosenCurrency, setSelectedCurrency] = useState("");
  const selectedCurrency = chosenCurrency || customer?.currency || company?.currency || getDefaultCurrency();

  const {
    data: statementData,
    isLoading: isLoadingStatement,
    refetch: refetchStatement,
  } = useCustomerStatement(
    customerId,
    dateRange.from,
    dateRange.to,
    selectedCurrency,
  );

  useEffect(() => {
    if (customer) {
      setFormData({
        name: customer.name,
        customFields: customer.customFields || [],
        email: customer.email || "",
        phone: customer.phone || "",
        address: customer.address || "",
        city: customer.city || "",
        tin: customer.tin || "",
        vatNumber: customer.vatNumber || "",
        bpNumber: customer.bpNumber || "",
        currency: customer.currency || "USD",
      });
    }
  }, [customer]);

  const handleSave = async () => {
    try {
      await updateCustomer.mutateAsync({ id: customerId, data: formData });
      toast({ title: "Success", description: "Customer updated successfully" });
    } catch (error) {
      toast({
        title: "Error",
        description: "Failed to update customer",
        variant: "destructive",
      });
    }
  };

  const printStatement = () => {
    if (!statementData || !company || !customer) return;
    const win = window.open("", "_blank", "width=900,height=700");
    if (!win) return;
    const rows = statementData.transactions
      .map(
        (tx: any) => `
            <tr>
                <td>${format(new Date(tx.date), "dd MMM yyyy")}</td>
                <td>${tx.reference}</td>
                <td>${tx.description}</td>
                <td style="text-align:right">${tx.debit > 0 ? Number(tx.debit).toFixed(2) : "-"}</td>
                <td style="text-align:right">${tx.credit > 0 ? Number(tx.credit).toFixed(2) : "-"}</td>
                <td style="text-align:right;font-weight:bold">${Number(tx.balance).toFixed(2)}</td>
            </tr>`,
      )
      .join("");
    win.document.write(`
            <html><head><title>Statement - ${customer.name}</title>
            <style>
                body { font-family: Arial, sans-serif; font-size: 11px; color: #000; padding: 20px; }
                h1 { font-size: 18px; margin: 0; } h2 { font-size: 13px; margin: 0; }
                .header { display: flex; justify-content: space-between; border-bottom: 2px solid #000; padding-bottom: 10px; margin-bottom: 16px; }
                .company-info { text-align: right; font-size: 10px; }
                .customer-box { background: #f5f5f5; padding: 10px; margin-bottom: 16px; border-radius: 4px; }
                .balances { display: flex; justify-content: space-between; margin-bottom: 12px; font-size: 12px; }
                table { width: 100%; border-collapse: collapse; margin-bottom: 16px; }
                th { background: #f0f0f0; padding: 6px 8px; text-align: left; font-size: 10px; text-transform: uppercase; border-bottom: 1px solid #ccc; }
                td { padding: 5px 8px; border-bottom: 1px solid #eee; }
                .closing { text-align: right; font-size: 13px; font-weight: bold; border-top: 2px solid #000; padding-top: 8px; }
                @media print { body { padding: 0; } }
            </style></head>
            <body>
                <div class="header">
                    <div><h1>Statement of Account</h1><p>${format(dateRange.from, "dd MMM yyyy")} – ${format(dateRange.to, "dd MMM yyyy")}</p></div>
                    <div class="company-info">
                        <h2>${company.tradingName || company.name}</h2>
                        ${company.address ? `<p>${company.address}</p>` : ""}
                        ${company.city ? `<p>${company.city}</p>` : ""}
                        ${company.phone ? `<p>Tel: ${company.phone}</p>` : ""}
                        ${company.tin ? `<p>TIN: ${company.tin}</p>` : ""}
                    </div>
                </div>
                <div class="customer-box">
                    <strong>${customer.name}</strong>
                    ${customer.address ? `<br/>${customer.address}` : ""}
                    ${customer.city ? `<br/>${customer.city}` : ""}
                </div>
                <div class="balances">
                    <span>Opening Balance: <strong>${formatCurrencyAmount(statementData.openingBalance, selectedCurrency)}</strong></span>
                </div>
                <table>
                    <thead><tr><th>Date</th><th>Reference</th><th>Description</th><th style="text-align:right">Debit</th><th style="text-align:right">Credit</th><th style="text-align:right">Balance</th></tr></thead>
                    <tbody>${rows || '<tr><td colspan="6" style="text-align:center">No transactions</td></tr>'}</tbody>
                </table>
                <div class="closing">Closing Balance: ${formatCurrencyAmount(statementData.closingBalance, selectedCurrency)}</div>
            </body></html>`);
    win.document.close();
    win.focus();
    win.print();
    win.close();
  };

  if (isLoadingCustomer)
    return (
      <Layout>
        <PageSkeleton stats={0} />
      </Layout>
    );
  if (!customer)
    return (
      <Layout>
        <div className="p-8">Customer not found</div>
      </Layout>
    );

  return (
    <Layout>
      <div className="flex items-center gap-4 mb-6">
        <Button
          variant="ghost"
          onClick={() => setLocation("/customers")}
          className="pl-0 text-slate-500"
        >
          <ArrowLeft className="w-4 h-4 mr-2" /> Back to Customers
        </Button>
      </div>

      <div className="flex justify-between items-start mb-6">
        <div>
          <h1 className="text-3xl font-bold text-slate-900">{customer.name}</h1>
          <p className="text-slate-500">{customer.email || "No email"}</p>
        </div>
        <div className="flex gap-2">
          <Button
            variant="outline"
            size="sm"
            onClick={() => setLocation(`/sales-orders/new?customerId=${customerId}`)}
            className="gap-2"
          >
            <ShoppingCart className="w-4 h-4" />
            Create Sales Order
          </Button>
          <Button
            variant="outline"
            size="sm"
            onClick={() => setLocation(`/invoices/new?customerId=${customerId}`)}
            className="gap-2"
          >
            <FileEdit className="w-4 h-4" />
            Create Invoice
          </Button>
          <Button
            variant="outline"
            size="sm"
            onClick={() => setLocation(`/quotations/new?customerId=${customerId}`)}
            className="gap-2"
          >
            <Plus className="w-4 h-4" />
            Create Quotation
          </Button>
        </div>
      </div>

      <Tabs defaultValue="overview" className="space-y-4">
        <TabsList>
          <TabsTrigger value="overview">Overview</TabsTrigger>
          <TabsTrigger value="statement">Statement of Account</TabsTrigger>
          <TabsTrigger value="products">Exclusive Products</TabsTrigger>
        </TabsList>

        <TabsContent value="overview">
          <div className="space-y-4">
            <Card>
              <CardHeader>
                <CardTitle>Customer Details</CardTitle>
                <CardDescription>
                  View and edit customer information
                </CardDescription>
              </CardHeader>
              <CardContent className="space-y-4">
                  <InvoiceCustomFields settings={company?.featureSettings} values={formData.customFields} onChange={customFields => setFormData({ ...formData, customFields })} />
                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <div className="space-y-2">
                  <Label>Name</Label>
                  <Input
                    value={formData.name}
                    onChange={(e) =>
                      setFormData({ ...formData, name: e.target.value })
                    }
                  />
                </div>
                <div className="space-y-2">
                  <Label>Email</Label>
                  <Input
                    value={formData.email}
                    onChange={(e) =>
                      setFormData({ ...formData, email: e.target.value })
                    }
                  />
                </div>
                <div className="space-y-2">
                  <Label>Phone</Label>
                  <Input
                    value={formData.phone}
                    onChange={(e) =>
                      setFormData({ ...formData, phone: e.target.value })
                    }
                  />
                </div>
                <div className="space-y-2">
                  <Label>TIN</Label>
                  <Input
                    value={formData.tin}
                    onChange={(e) =>
                      setFormData({ ...formData, tin: e.target.value })
                    }
                  />
                </div>
                <div className="space-y-2">
                  <Label htmlFor="customer-bp-number">BP Number (optional)</Label>
                  <Input id="customer-bp-number" value={formData.bpNumber || ""} maxLength={10} inputMode="numeric"
                    onChange={(e) => setFormData({ ...formData, bpNumber: e.target.value })} />
                </div>
                <div className="space-y-2">
                  <Label>Address</Label>
                  <Input
                    value={formData.address}
                    onChange={(e) =>
                      setFormData({ ...formData, address: e.target.value })
                    }
                  />
                </div>
                <div className="space-y-2">
                  <Label>City</Label>
                  <Input
                    value={formData.city}
                    onChange={(e) =>
                      setFormData({ ...formData, city: e.target.value })
                    }
                  />
                </div>
              </div>
              <div className="flex justify-end pt-4">
                <Button
                  onClick={handleSave}
                  disabled={updateCustomer.isPending}
                >
                  {updateCustomer.isPending ? (
                    <Loader2 className="w-4 h-4 animate-spin mr-2" />
                  ) : (
                    <Save className="w-4 h-4 mr-2" />
                  )}
                  Save Changes
                </Button>
              </div>
            </CardContent>
          </Card>
          
          <Card>
            <CardHeader>
              <CardTitle>Quick Actions</CardTitle>
              <CardDescription>
                View related documents and transactions
              </CardDescription>
            </CardHeader>
            <CardContent>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                <Button
                  variant="outline"
                  className="justify-start h-auto py-3"
                  onClick={() => setLocation(`/invoices?customerId=${customerId}`)}
                >
                  <FileText className="w-5 h-5 mr-3" />
                  <div className="text-left">
                    <div className="font-semibold">View All Invoices</div>
                    <div className="text-xs text-slate-500">
                      {customerInvoices?.length || 0} invoices
                    </div>
                  </div>
                </Button>
                <Button
                  variant="outline"
                  className="justify-start h-auto py-3"
                  onClick={() => setLocation(`/sales-orders?customerId=${customerId}`)}
                >
                  <ShoppingCart className="w-5 h-5 mr-3" />
                  <div className="text-left">
                    <div className="font-semibold">View All Sales Orders</div>
                    <div className="text-xs text-slate-500">
                      Customer order history
                    </div>
                  </div>
                </Button>
              </div>
            </CardContent>
          </Card>
          </div>
        </TabsContent>

        <TabsContent value="statement">
          <Card>
            <CardHeader>
              <div className="flex justify-between items-center">
                <div>
                  <CardTitle>Statement of Account</CardTitle>
                  <CardDescription>
                    View transaction history and running balance
                  </CardDescription>
                </div>
                <div className="flex items-center gap-2">
                  <Select
                    value={selectedCurrency}
                    onValueChange={setSelectedCurrency}
                  >
                    <SelectTrigger className="w-[120px]">
                      <SelectValue placeholder="Currency" />
                    </SelectTrigger>
                    <SelectContent>
                      {Array.from(new Set([selectedCurrency, ...currencies.map(c => c.code)])).map((code) => (
                        <SelectItem key={code} value={code}>{code}</SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                  <Popover>
                    <PopoverTrigger asChild>
                      <Button
                        variant="outline"
                        className={cn(
                          "justify-start text-left font-normal",
                          !dateRange && "text-muted-foreground",
                        )}
                      >
                        <CalendarIcon className="mr-2 h-4 w-4" />
                        {dateRange.from ? (
                          dateRange.to ? (
                            <>
                              {format(dateRange.from, "LLL dd, y")} -{" "}
                              {format(dateRange.to, "LLL dd, y")}
                            </>
                          ) : (
                            format(dateRange.from, "LLL dd, y")
                          )
                        ) : (
                          <span>Pick a date</span>
                        )}
                      </Button>
                    </PopoverTrigger>
                    <PopoverContent className="w-auto p-0" align="end">
                      <Calendar
                        initialFocus
                        mode="range"
                        defaultMonth={dateRange.from}
                        selected={{ from: dateRange.from, to: dateRange.to }}
                        onSelect={(range: any) => {
                          if (range?.from) {
                            setDateRange({
                              from: range.from,
                              to: range.to || range.from,
                            });
                            // Could auto-refetch or let effect/query key do it
                          }
                        }}
                        numberOfMonths={2}
                      />
                    </PopoverContent>
                  </Popover>

                  {statementData && company && (
                    <>
                      <Button
                        variant="outline"
                        className="bg-primary/5 text-primary border-primary/20 hover:bg-primary/10"
                        onClick={() =>
                          setLocation(
                            `/reports/customer-statements?customerId=${customerId}`,
                          )
                        }
                      >
                        <FileText className="w-4 h-4 mr-2" />
                        View Full Report
                      </Button>
                      <Button variant="outline" onClick={printStatement}>
                        <Printer className="w-4 h-4 mr-2" />
                        Print
                      </Button>
                      <PDFDownloadLink
                        document={
                          <CustomerStatementPDF
                            data={statementData}
                            company={company}
                            startDate={dateRange.from}
                            endDate={dateRange.to}
                            currency={selectedCurrency}
                          />
                        }
                        fileName={`Statement-${customer.name}-${format(new Date(), "yyyyMMdd")}.pdf`}
                      >
                        {({ loading, error }) => (
                          <Button
                            variant="outline"
                            disabled={loading}
                            title={error ? String(error) : undefined}
                          >
                            {loading ? (
                              <Loader2 className="w-4 h-4 animate-spin mr-2" />
                            ) : (
                              <Download className="w-4 h-4 mr-2" />
                            )}
                            {error ? "PDF Error" : "Download PDF"}
                          </Button>
                        )}
                      </PDFDownloadLink>
                    </>
                  )}
                </div>
              </div>
            </CardHeader>
            <CardContent>
              {isLoadingStatement ? (
                <div className="flex justify-center p-8">
                  <LoadingRows rows={4} />
                </div>
              ) : statementData ? (
                <div className="space-y-6">
                  <div className="bg-slate-50 p-4 rounded-lg flex justify-between items-center border border-slate-100">
                    <div>
                      <p className=" text-slate-500">Opening Balance</p>
                      <p className="text-xl font-bold text-slate-700">
                        {selectedCurrency}{" "}
                        {Number(statementData.openingBalance).toFixed(2)}
                      </p>
                    </div>
                    <div>
                      <p className=" text-slate-500 text-right">
                        Closing Balance
                      </p>
                      <p
                        className={cn(
                          "text-2xl font-bold text-right",
                          statementData.closingBalance > 0
                            ? "text-red-600"
                            : "text-emerald-600",
                        )}
                      >
                        {selectedCurrency}{" "}
                        {Number(statementData.closingBalance).toFixed(2)}
                      </p>
                    </div>
                  </div>

                  <Table>
                    <TableHeader>
                      <TableRow>
                        <TableHead>Date</TableHead>
                        <TableHead>Reference</TableHead>
                        <TableHead>Description</TableHead>
                        <TableHead className="text-right">Debit</TableHead>
                        <TableHead className="text-right">Credit</TableHead>
                        <TableHead className="text-right">Balance</TableHead>
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      {statementData.transactions.length === 0 ? (
                        <TableRow>
                          <TableCell
                            colSpan={6}
                            className="text-center py-8 text-muted-foreground"
                          >
                            No transactions found in this period.
                          </TableCell>
                        </TableRow>
                      ) : (
                        statementData.transactions.map((tx: any, i: number) => (
                          <TableRow key={i}>
                            <TableCell>
                              {format(new Date(tx.date), "dd MMM yyyy")}
                            </TableCell>
                            <TableCell className="font-medium text-slate-700">
                              {tx.reference}
                            </TableCell>
                            <TableCell>{tx.description}</TableCell>
                            <TableCell className="text-right">
                              {tx.debit > 0 ? Number(tx.debit).toFixed(2) : "-"}
                            </TableCell>
                            <TableCell className="text-right">
                              {tx.credit > 0
                                ? Number(tx.credit).toFixed(2)
                                : "-"}
                            </TableCell>
                            <TableCell className="text-right font-bold text-slate-900">
                              {Number(tx.balance).toFixed(2)}
                            </TableCell>
                          </TableRow>
                        ))
                      )}
                    </TableBody>
                  </Table>
                </div>
              ) : (
                <div className="text-center p-8 text-muted-foreground">
                  Failed to load statement data.
                </div>
              )}
            </CardContent>
          </Card>
        </TabsContent>

        <TabsContent value="products">
          <CustomerProductsTab customerId={customerId} />
        </TabsContent>
      </Tabs>
    </Layout>
  );
}
