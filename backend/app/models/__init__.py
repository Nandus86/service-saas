"""Export all SQLAlchemy models so Base.metadata registers every table."""
from app.models.tenant import Tenant, DEFAULT_TENANT_SETTINGS
from app.models.whatsapp_instance import WhatsAppInstance, WhatsAppProviderType
from app.models.user import User, UserRole
from app.models.worker import Worker, TenantWorker, TenantWorkerStatus
from app.models.work_site import WorkSite
from app.models.job_order import JobOrder, JobOrderStatus, PayModel
from app.models.job_offer import JobOffer, OfferStatus
from app.models.job_assignment import JobAssignment, AssignmentStatus
from app.models.time_entry import TimeEntry, TimeEntryType, TimeEntrySource, ValidationStatus
from app.models.workday_summary import WorkdaySummary, PaymentStatus
from app.models.message import Message
from app.models.review import Review
from app.models.otp_code import OtpCode

__all__ = [
    "Tenant",
    "DEFAULT_TENANT_SETTINGS",
    "WhatsAppInstance",
    "WhatsAppProviderType",
    "User",
    "UserRole",
    "Worker",
    "TenantWorker",
    "TenantWorkerStatus",
    "WorkSite",
    "JobOrder",
    "JobOrderStatus",
    "PayModel",
    "JobOffer",
    "OfferStatus",
    "JobAssignment",
    "AssignmentStatus",
    "TimeEntry",
    "TimeEntryType",
    "TimeEntrySource",
    "ValidationStatus",
    "WorkdaySummary",
    "PaymentStatus",
    "Message",
    "Review",
    "OtpCode",
]
