from datetime import datetime
from typing import Any, Dict, List, Optional

from pydantic import BaseModel, field_validator

from app.core.angola_tax import IVA_RATES, TAX_NATURES
from app.schemas.user import UserResponse

# Requested directly: "using the USD as the main price, invoice can be
# issued in any currency, have a section to change currency" — USD plus
# the currencies HMZC actually deals with (Angola and Ghana explicitly
# named, EUR/GBP for other international customers). Validated server-
# side too, not just in the frontend's dropdown, since this value flows
# straight into the printed invoice.
ALLOWED_CURRENCIES = {"USD", "EUR", "GBP", "AOA", "GHS"}


# ---- Dashboard ----
# Was FinanceDashboard.tsx calling GET /finance/dashboard, which had no
# backend route at all — the page has been erroring on load. Built from
# real Invoice/Quotation data where that data exists. `profit_margin` is
# explicitly None rather than a fabricated number: there's no Expense/
# cost-tracking table wired up yet (Expenses.tsx and JobCosting.tsx are
# still backend-pending stubs — see the README), so "profit" isn't a
# real, computable figure yet. Returning 0% would silently claim every
# dollar of revenue is pure profit, which is worse than saying "not
# tracked yet."

class MonthlyRevenuePoint(BaseModel):
    month: str
    revenue: float
    cost: float  # always 0 today — see profit_margin note above


class RecentTransaction(BaseModel):
    id: str
    description: str
    amount: float


class DashboardSummary(BaseModel):
    revenue: float
    outstanding: float
    pending_quotations: int
    profit_margin: Optional[float] = None
    monthly: List[MonthlyRevenuePoint]
    recent_transactions: List[RecentTransaction]


# ---- Catalog ----

class FinanceItemCreate(BaseModel):
    code: str
    name: str
    description: Optional[str] = None
    unit: Optional[str] = None
    unit_price: float
    category: Optional[str] = None
    is_active: bool = True


class FinanceItemUpdate(BaseModel):
    name: Optional[str] = None
    description: Optional[str] = None
    unit: Optional[str] = None
    unit_price: Optional[float] = None
    category: Optional[str] = None
    is_active: Optional[bool] = None


class FinanceItemResponse(BaseModel):
    id: int
    code: str
    name: str
    description: Optional[str] = None
    unit: Optional[str] = None
    unit_price: float
    category: Optional[str] = None
    is_active: bool
    created_at: datetime

    class Config:
        from_attributes = True


# ---- Shared line item shape (quotations and invoices) ----

class LineItem(BaseModel):
    finance_item_id: Optional[int] = None
    code: str
    description: str
    quantity: float
    unit_price: float
    # Requested directly: "the invoice and quotation discount is only
    # accepting discount based on percentages, allow lumpsum discount
    # when need be" — discount_type picks which of discount_percent/
    # discount_amount the frontend actually applied to line_total; both
    # are stored regardless of which is active so reopening the
    # document for editing doesn't lose whichever value isn't currently
    # selected. Defaults to "percent" — the only discount this shape
    # ever supported before — so it stays backward compatible with any
    # in-flight client that hasn't picked up the new field yet.
    discount_type: str = "percent"
    discount_percent: float = 0
    discount_amount: float = 0
    line_total: float


# ---- Quotations ----

class QuotationCreate(BaseModel):
    quotation_no: str
    customer: str
    vessel_name: Optional[str] = None
    imo_no: Optional[str] = None
    status: str = "draft"
    line_items: List[LineItem]
    subtotal: float
    # See LineItem.discount_type's own comment — same idea, one level
    # up: a discount applied to the whole document, on top of whatever
    # the line items already discount, not a replacement for them.
    overall_discount_type: str = "percent"
    overall_discount_percent: float = 0
    overall_discount_amount: float = 0
    discount_total: float
    total: float
    currency: str = "USD"
    exchange_rate: float = 1.0
    conditions: List[str] = []
    version: Optional[int] = None

    @field_validator("currency")
    @classmethod
    def _valid_currency(cls, v: str) -> str:
        if v not in ALLOWED_CURRENCIES:
            raise ValueError(f"Unsupported currency '{v}'. Must be one of: {', '.join(sorted(ALLOWED_CURRENCIES))}.")
        return v

    @field_validator("exchange_rate")
    @classmethod
    def _positive_rate(cls, v: float) -> float:
        if v <= 0:
            raise ValueError("Exchange rate must be greater than zero.")
        return v


class QuotationResponse(BaseModel):
    id: int
    quotation_no: str
    customer: str
    vessel_name: Optional[str] = None
    imo_no: Optional[str] = None
    status: str
    line_items: List[Dict[str, Any]]
    subtotal: float
    overall_discount_type: str = "percent"
    overall_discount_percent: float = 0
    overall_discount_amount: float = 0
    discount_total: float
    total: float
    currency: str = "USD"
    exchange_rate: float = 1.0
    conditions: List[str] = []
    # Number of the invoice created when this quotation was sent/accepted, if any.
    invoice_no: Optional[str] = None
    issued_by: Optional[UserResponse] = None
    version: int
    created_at: datetime
    updated_at: Optional[datetime] = None

    class Config:
        from_attributes = True


class EmailDocumentRequest(BaseModel):
    to_email: str
    message: str = ""


# ---- Invoices ----

class InvoiceCreate(BaseModel):
    invoice_no: str
    quotation_id: Optional[int] = None
    customer: str
    vessel_name: Optional[str] = None
    imo_no: Optional[str] = None
    status: str = "draft"
    line_items: List[LineItem]
    subtotal: float
    overall_discount_type: str = "percent"
    overall_discount_percent: float = 0
    overall_discount_amount: float = 0
    discount_total: float
    total: float
    currency: str = "USD"
    exchange_rate: float = 1.0
    tax_nature: str = "service"
    iva_rate: float = 0.0
    withholding_rate: float = 0.0
    version: Optional[int] = None

    @field_validator("currency")
    @classmethod
    def _valid_currency(cls, v: str) -> str:
        if v not in ALLOWED_CURRENCIES:
            raise ValueError(f"Unsupported currency '{v}'. Must be one of: {', '.join(sorted(ALLOWED_CURRENCIES))}.")
        return v

    @field_validator("exchange_rate")
    @classmethod
    def _positive_rate(cls, v: float) -> float:
        if v <= 0:
            raise ValueError("Exchange rate must be greater than zero.")
        return v

    @field_validator("tax_nature")
    @classmethod
    def _valid_nature(cls, v: str) -> str:
        if v not in TAX_NATURES:
            raise ValueError("Tax nature must be 'service' or 'supply'.")
        return v

    @field_validator("iva_rate")
    @classmethod
    def _valid_iva(cls, v: float) -> float:
        if v not in IVA_RATES:
            raise ValueError("IVA rate must be one of 0, 5, 7 or 14.")
        return v

    @field_validator("withholding_rate")
    @classmethod
    def _valid_withholding(cls, v: float) -> float:
        if v < 0 or v > 25:
            raise ValueError("Withholding rate must be between 0 and 25.")
        return v


class InvoiceResponse(BaseModel):
    id: int
    invoice_no: str
    quotation_id: Optional[int] = None
    customer: str
    vessel_name: Optional[str] = None
    imo_no: Optional[str] = None
    status: str
    line_items: List[Dict[str, Any]]
    subtotal: float
    overall_discount_type: str = "percent"
    overall_discount_percent: float = 0
    overall_discount_amount: float = 0
    discount_total: float
    total: float
    currency: str = "USD"
    exchange_rate: float = 1.0
    tax_nature: str = "service"
    iva_rate: float = 0.0
    withholding_rate: float = 0.0
    issued_by: Optional[UserResponse] = None
    version: int
    created_at: datetime
    updated_at: Optional[datetime] = None

    class Config:
        from_attributes = True


# ---- Invoice attachments ----
# Supporting documents (service report, PO, delivery note, other) —
# see models/finance_attachment.py and api/routes/finance.py's
# multipart upload/list/download/download-all/delete endpoints.

class InvoiceAttachmentResponse(BaseModel):
    id: int
    invoice_id: int
    label: str
    original_filename: str
    content_type: Optional[str] = None
    size_bytes: int
    uploaded_by: Optional[UserResponse] = None
    created_at: datetime

    class Config:
        from_attributes = True


# ---- Expenses ----
# vessel_name is optional on purpose — see models/expense.py's own
# comment: most expenses aren't about any one job, only fill it in when
# a cost should count toward Job Costing below.

class ExpenseCreate(BaseModel):
    category: str
    amount: float
    expense_date: str
    note: Optional[str] = None
    vessel_name: Optional[str] = None


class ExpenseResponse(BaseModel):
    id: int
    category: str
    amount: float
    expense_date: str
    note: Optional[str] = None
    vessel_name: Optional[str] = None
    logged_by: Optional[UserResponse] = None
    created_at: datetime

    class Config:
        from_attributes = True


# ---- Job Costing ----
# One row per distinct vessel_name that appears in either a paid
# invoice or a vessel-tagged expense — revenue and cost are summed
# independently (there's no shared foreign key between Invoice and
# Expense, just the matching vessel_name string, the same loose-match
# convention Finance already uses elsewhere) and profit is simply
# revenue - cost. Deliberately company-wide-all-time per vessel, not
# scoped to one particular visit/date — see api/routes/finance.py's
# job_costing() for why a tighter per-visit match isn't attempted.

class JobCostingRow(BaseModel):
    vessel_name: str
    revenue: float
    cost: float
    profit: float
