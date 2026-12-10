import React from "react";
import { renderToFile } from "@react-pdf/renderer";
import { PaymentReceiptPDF } from "../client/src/components/invoices/payment-receipt-pdf";
const company={name:"ABC Enterprises (Pvt) Ltd",city:"Harare",country:"Zimbabwe",email:"accounts@example.com",tin:"200XXXXXXX"};
const customer={name:"XYZ Holdings (Pvt) Ltd",city:"Harare",country:"Zimbabwe",email:"finance@example.com"};
const invoice={invoiceNumber:"INV-000245",issueDate:"2026-12-01",total:"1500",currency:"USD"};
const payment={id:128,amount:"750",allocatedToThisInvoice:"750",previousPayments:250,balanceDue:500,currency:"USD",paymentMethod:"BANK_TRANSFER",paymentDate:"2026-12-09",reference:"TRX-008291",notes:"Payment towards invoice INV-000245."};
await renderToFile(<PaymentReceiptPDF payment={payment} company={company} customer={customer} invoice={invoice}/>,process.argv[2]);
const previous={id:128,amount:"750",allocatedToThisInvoice:"750",paymentMethod:"BANK_TRANSFER",paymentDate:"2026-12-09"};
const earlier={id:127,amount:"250",paymentMethod:"BANK_TRANSFER",paymentDate:"2026-12-02"};
const finalPayment={id:129,amount:"500",paymentMethod:"BANK_TRANSFER",paymentDate:"2026-12-09",currency:"USD"};
await renderToFile(<PaymentReceiptPDF payment={finalPayment} allPayments={[earlier,previous,finalPayment]} company={company} customer={customer} invoice={invoice}/>,process.argv[3]);

