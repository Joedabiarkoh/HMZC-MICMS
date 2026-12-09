from sqlalchemy import Column, DateTime, Float, ForeignKey, Integer, JSON, String, func
from sqlalchemy.orm import relationship

from app.models.base import BaseModel

# Quotations and Invoices share the same shape (customer/vessel details,
# a set of line items, subtotal/discount/total, who issued it and when)
# so they're defined together here rather than duplicated across two
# files with copy-pasted drift between them.
#
# Line items are stored as JSON (each: {code, description, quantity,
# unit_price, discount_percent, line_total, finance_item_id}) rather than
# a child table, the same deliberate choice made for Certificate.payload
# — they're written and read as a whole document, not queried
# item-by-item server-side. If per-line financial reporting/aggregation
# becomes a real requirement later, that's the point to promote line
# items to a real relational child table; JSON is the right call today.
#
# `version` supports the optimistic-concurrency check in
# app/api/routes/finance.py: a PATCH must send back the version it read,
# and the server rejects (409) if someone else has since updated the
# record — rather than one edit silently overwriting another.


class Quotation(BaseModel):
    __tablename__ = "quotations"

    id = Column(Integer, primary_key=True, index=True)
    quotation_no = Column(String, unique=True, index=True, nullable=False)
    customer = Column(String, nullable=False)
    vessel_name = Column(String, nullable=True)
    imo_no = Column(String, nullable=True, index=True)
    status = Column(String, nullable=False, default="draft")  # draft | sent | accepted | rejected

    line_items = Column(JSON, nullable=False, default=list)
    subtotal = Column(Float, nullable=False, default=0)
    # Requested directly: "can we make the discount lumpsum for all the
    # invoice and not each line item" — a second discount, applied to
    # the whole document on top of whatever each line item already
    # discounts (see LineItem.discount_type's own comment for that
    # per-line version, added first). Same percent/amount duality;
    # discount_total below is the two combined, still the one number
    # the printed document and Finance Dashboard actually sum/display.
    overall_discount_type = Column(String, nullable=False, default="percent")
    overall_discount_percent = Column(Float, nullable=False, default=0)
    overall_discount_amount = Column(Float, nullable=False, default=0)
    discount_total = Column(Float, nullable=False, default=0)
    total = Column(Float, nullable=False, default=0)
    # Every stored amount above (line items, subtotal, discount_total,
    # total) is always USD — "the main price," per the direct request —
    # regardless of what currency this document is actually issued in.
    # `currency`/`exchange_rate` (units of `currency` per 1 USD) are
    # display-only metadata: FinanceDocumentPreview.tsx, invoice_pdf.py,
    # and the list tables multiply the stored USD figures by this rate
    # to show what the customer actually sees. Kept this way (rather
    # than storing amounts in the issued currency directly) so the
    # Finance Dashboard/Job Costing's SUM() queries across many documents
    # stay correct without caring what currency any one of them was
    # issued in.
    currency = Column(String, nullable=False, default="USD")
    exchange_rate = Column(Float, nullable=False, default=1.0)
    # Requested directly: short condition bullets ("Overtime rate
    # applies...", "Client is responsible for technician's
    # accommodation, local transportation, and flights") printed beside
    # the totals block — a plain list of strings, editable per quotation
    # (unlike NotificationSettings.terms_conditions, which is one
    # company-wide legal text block, printed on invoices instead). Lives
    # on Quotation, not Invoice — "put the condition in the quotation not
    # the invoice," since these are standing terms stated up front in the
    # pricing proposal, not something restated after the fact on the
    # invoice. See DEFAULT_INVOICE_CONDITIONS on the frontend for the
    # suggested defaults a new quotation starts with.
    conditions = Column(JSON, nullable=False, default=list)

    issued_by_id = Column(Integer, ForeignKey("users.id"), nullable=True)
    issued_by = relationship("User")
    # Invoices created from this quotation (see api/routes/finance.py,
    # _ensure_invoice_for_quotation). Read-only: invoices are written via their own routes.
    invoices = relationship("Invoice", primaryjoin="Quotation.id == Invoice.quotation_id", viewonly=True, order_by="Invoice.id")

    @property
    def invoice_no(self):
        return self.invoices[0].invoice_no if self.invoices else None

    version = Column(Integer, nullable=False, default=1)
    created_at = Column(DateTime(timezone=True), server_default=func.now())
    updated_at = Column(DateTime(timezone=True), server_default=func.now(), onupdate=func.now())


class Invoice(BaseModel):
    __tablename__ = "invoices"

    id = Column(Integer, primary_key=True, index=True)
    invoice_no = Column(String, unique=True, index=True, nullable=False)
    quotation_id = Column(Integer, ForeignKey("quotations.id"), nullable=True)
    customer = Column(String, nullable=False)
    vessel_name = Column(String, nullable=True)
    imo_no = Column(String, nullable=True, index=True)
    status = Column(String, nullable=False, default="draft")  # draft | issued | paid | void

    line_items = Column(JSON, nullable=False, default=list)
    subtotal = Column(Float, nullable=False, default=0)
    # See Quotation.overall_discount_type's own comment above.
    overall_discount_type = Column(String, nullable=False, default="percent")
    overall_discount_percent = Column(Float, nullable=False, default=0)
    overall_discount_amount = Column(Float, nullable=False, default=0)
    discount_total = Column(Float, nullable=False, default=0)
    total = Column(Float, nullable=False, default=0)
    # Same USD-is-the-stored-truth design as Quotation.currency above.
    currency = Column(String, nullable=False, default="USD")
    exchange_rate = Column(Float, nullable=False, default=1.0)
    # Angolan tax, only meaningful on AOA invoices (see core/angola_tax.py):
    # service | supply, the IVA rate %, and the customer's withholding %.
    tax_nature = Column(String, nullable=False, default="service")
    iva_rate = Column(Float, nullable=False, default=0.0)
    withholding_rate = Column(Float, nullable=False, default=0.0)

    issued_by_id = Column(Integer, ForeignKey("users.id"), nullable=True)
    issued_by = relationship("User")

    version = Column(Integer, nullable=False, default=1)
    created_at = Column(DateTime(timezone=True), server_default=func.now())
    updated_at = Column(DateTime(timezone=True), server_default=func.now(), onupdate=func.now())
