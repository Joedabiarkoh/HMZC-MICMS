export interface Invoice {
  id: number;
  invoice_number: string;
  customer: string;
  vessel: string;
  amount: number;
  currency: string;
  status: string;
  due_date: string;
}

export interface Quotation {
  id: number;
  quotation_number: string;
  customer: string;
  service: string;
  amount: number;
  status: string;
}

// Matches backend-fastapi's ExpenseResponse/JobCostingRow (see
// api/routes/finance.py) — replaced the original chat's Expense/JobCost
// stub shapes, which referenced a "job" field/endpoint that was never
// actually built. vessel_name is optional: most expenses aren't tied to
// one specific vessel/job, only the ones that should count toward Job
// Costing need it filled in (see models/expense.py's own comment).
export interface ExpenseDoc {
  id: number;
  category: string;
  amount: number;
  expense_date: string;
  note: string | null;
  vessel_name: string | null;
  logged_by: FinanceUser | null;
  created_at: string;
}

export interface JobCostingRow {
  vessel_name: string;
  revenue: number;
  cost: number;
  profit: number;
}

// ============================================================
// Added for the item-catalog-driven invoice/quotation feature.
// The catalog ("items provided with the cost... a list with an
// associated id or code") is admin-managed backend data, never shown as
// a public services list — only pulled from when someone building an
// invoice or quotation searches/selects a line item. See
// backend-fastapi/app/models/finance_item.py.
// ============================================================

export interface FinanceItem {
  id: number;
  code: string;
  name: string;
  description: string | null;
  unit: string | null;
  unit_price: number;
  category: string | null;
  is_active: boolean;
  created_at: string;
}

// Requested directly: "the invoice and quotation discount is only
// accepting discount based on percentages, allow lumpsum discount
// when need be" — a line can now discount by either a percentage of
// its own gross (quantity * unit_price) or a flat currency amount,
// picked per line via discount_type. Both discount_percent and
// discount_amount stay on the item even when the other type is
// selected (so switching back and forth doesn't lose whichever value
// isn't currently active) — only the one discount_type points at is
// ever applied to line_total.
export type DiscountType = "percent" | "amount";

export interface LineItem {
  finance_item_id: number | null;
  code: string;
  description: string;
  quantity: number;
  unit_price: number; // may differ from the catalog price — the issuer can override it
  discount_type: DiscountType;
  discount_percent: number; // 0-100, used when discount_type === "percent"
  discount_amount: number; // flat currency amount, used when discount_type === "amount"
  line_total: number; // quantity * unit_price, minus whichever discount is active
}

export interface FinanceUser {
  id: number;
  email: string;
  full_name: string | null;
  role: string;
}

export interface QuotationDoc {
  id: number;
  quotation_no: string;
  // Set once the quotation is sent/accepted and has become an invoice.
  invoice_no?: string | null;
  customer: string;
  vessel_name: string | null;
  imo_no: string | null;
  status: "draft" | "sent" | "accepted" | "rejected";
  line_items: LineItem[];
  subtotal: number;
  // Requested directly: "can we make the discount lumpsum for all the
  // invoice and not each line item" — a second, document-level
  // discount, applied on top of whatever the line items already
  // discount (see computeDocumentTotals in LineItemsEditor.tsx), not a
  // replacement for per-line discounts. Same percent/amount duality as
  // LineItem's own discount fields, and same reasoning for storing
  // both values regardless of which type is active.
  overall_discount_type: DiscountType;
  overall_discount_percent: number;
  overall_discount_amount: number;
  discount_total: number; // line-item discounts + overall_discount, combined
  total: number;
  // Every amount above is always USD — see currencies.ts's own comment.
  // currency/exchange_rate (units of `currency` per 1 USD) are display-
  // only metadata, applied at print/preview time.
  currency: string;
  exchange_rate: number;
  // Short condition bullets printed beside the totals block (e.g.
  // "Overtime rate applies...", "Client is responsible for
  // technician's accommodation, local transportation, and flights") —
  // per-quotation and editable, distinct from the company-wide Terms
  // and Conditions legal text printed on invoices instead
  // (CompanyInfo.terms_conditions). Lives on the quotation, not the
  // invoice — these are standing terms stated up front in the pricing
  // proposal.
  conditions: string[];
  issued_by: FinanceUser | null;
  version: number;
  created_at: string;
  updated_at: string | null;
  // Frontend-only marker set by finance.storage.ts: this copy was saved
  // on this device but hasn't been confirmed synced to the server yet
  // (either mid-request or queued offline — see syncQueue.ts). Never
  // present on data that actually came from the API.
  _pending?: boolean;
}

export interface InvoiceDoc {
  id: number;
  invoice_no: string;
  quotation_id: number | null;
  customer: string;
  vessel_name: string | null;
  imo_no: string | null;
  status: "draft" | "issued" | "paid" | "void";
  line_items: LineItem[];
  subtotal: number;
  // See QuotationDoc's own comment on these three fields.
  overall_discount_type: DiscountType;
  overall_discount_percent: number;
  overall_discount_amount: number;
  discount_total: number; // line-item discounts + overall_discount, combined
  total: number;
  currency: string;
  exchange_rate: number;
  // Angolan tax (AOA invoices only): see data/angolaTax.ts.
  tax_nature: "service" | "supply";
  iva_rate: number;
  withholding_rate: number;
  issued_by: FinanceUser | null;
  version: number;
  created_at: string;
  updated_at: string | null;
  // See QuotationDoc._pending's own comment.
  _pending?: boolean;
}

// Suggested defaults a NEW quotation starts with — matches what was
// requested directly (overtime/standby rates, and who's responsible for
// technician accommodation/transport/flights). Fully editable per
// quotation afterward: remove any that don't apply, add others, or
// clear the list entirely.
export const DEFAULT_QUOTATION_CONDITIONS: string[] = [
  "Overtime rate applies for work carried out outside standard working hours, as per the agreed rate card.",
  "Standby/waiting time is chargeable as per the agreed rate card.",
  "Client is responsible for the technician's accommodation, local transportation, and flights.",
];

// Matches backend-fastapi's InvoiceAttachmentResponse (see
// models/finance_attachment.py / api/routes/finance.py) — supporting
// documents (service report, PO, delivery note, other) uploaded and
// saved against an invoice.
export interface InvoiceAttachment {
  id: number;
  invoice_id: number;
  label: string;
  original_filename: string;
  content_type: string | null;
  size_bytes: number;
  uploaded_by: FinanceUser | null;
  created_at: string;
}

export const INVOICE_ATTACHMENT_LABELS = ["Service Report", "Purchase Order", "Delivery Note", "Other"] as const;

// Matches backend-fastapi's DashboardSummary schema — was previously
// untyped (useFinance.ts's summary was `any`) because GET /finance/dashboard
// didn't exist server-side at all, so there was nothing real to type
// against. profit_margin is nullable on purpose: no expense/cost data is
// tracked yet, so it's genuinely unknown rather than 0%.
export interface MonthlyRevenuePoint {
  month: string;
  revenue: number;
  cost: number;
}

export interface RecentTransaction {
  id: string;
  description: string;
  amount: number;
}

export interface DashboardSummary {
  revenue: number;
  outstanding: number;
  pending_quotations: number;
  profit_margin: number | null;
  monthly: MonthlyRevenuePoint[];
  recent_transactions: RecentTransaction[];
}
