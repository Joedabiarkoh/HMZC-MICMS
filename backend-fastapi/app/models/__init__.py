from app.models.user import User  # noqa: F401
from app.models.certificate import Certificate  # noqa: F401
from app.models.finance_item import FinanceItem  # noqa: F401
from app.models.finance_document import Quotation, Invoice  # noqa: F401
from app.models.audit_log import AuditLog  # noqa: F401
from app.models.notification_settings import NotificationSettings  # noqa: F401
from app.models.expense import Expense  # noqa: F401
from app.models.finance_attachment import InvoiceAttachment  # noqa: F401
from app.models.purchase_order import PurchaseOrder, PurchaseOrderAttachment  # noqa: F401
from app.models.supplier_boarding import SupplierBoardingSubmission  # noqa: F401
from app.models.job import Job  # noqa: F401
from app.models.job_attachment import JobAttachment  # noqa: F401
from app.models.cert_number_counter import CertNumberCounter  # noqa: F401
from app.models.trusted_device import TrustedDevice  # noqa: F401

# Empty before this — meant Base.metadata.create_all(bind=engine) in
# main.py only picked up whichever models happened to already be
# imported via the route modules. Explicit imports here make table
# creation reliable regardless of import order.
