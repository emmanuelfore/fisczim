import CreateInvoicePage from "./create-invoice";
import { useRoute } from "wouter";

export default function CreateQuotationPage() {
  const [, params] = useRoute("/quotations/:id");
  const quotationId = params?.id !== "new" ? params?.id : undefined;
  return <CreateInvoicePage key={quotationId || "new"} quotation quotationId={quotationId} />;
}
