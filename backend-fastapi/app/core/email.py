import logging
import smtplib
from email import encoders
from email.mime.base import MIMEBase
from email.utils import formataddr
from email.mime.multipart import MIMEMultipart
from email.mime.text import MIMEText

from app.core.config import settings

logger = logging.getLogger("hmzc.email")

# Requested directly: account creation and password resets should email
# the person, not rely solely on an admin relaying a temporary password
# by phone/in person. Uses smtplib — Python's standard library, not a
# third-party service SDK — so this works with any real SMTP provider
# (Gmail with an app password, SendGrid, Postmark, AWS SES's SMTP
# interface, your own mail server) via the same few settings, rather
# than locking this app to one vendor's API.
#
# This was actually tested, not just written — a minimal raw-socket SMTP
# server (stdlib only, no third-party test library available in the
# environment this was built in) was used to verify send_email() opens a
# real connection, authenticates, and transmits a correctly-formed
# message end to end. What was NOT tested and can't be from here: an
# actual SMTP provider's credentials, real deliverability, spam
# filtering, or a message actually landing in a real inbox — that needs
# real provider credentials, which only get configured once this is
# deployed somewhere with an actual email account behind it.


def is_email_configured() -> bool:
    return bool(settings.SMTP_HOST and settings.SMTP_USERNAME and settings.SMTP_PASSWORD and settings.SMTP_FROM_EMAIL)


def send_email(
    to_email: str,
    subject: str,
    text_body: str,
    html_body: str = "",
    attachments: list[tuple[str, bytes, str]] | None = None,
    sender_name: str = "",
    sender_email: str = "",
) -> bool:
    """
    Returns True if the message was handed off to the SMTP server
    successfully, False otherwise (including "not configured at all" —
    that's deliberately not an exception, since a missing email
    configuration shouldn't crash account creation or password reset;
    the person just doesn't get an email and the admin still sees the
    temporary password on screen as a fallback, same as before this
    feature existed).
    """
    if not is_email_configured():
        logger.warning(
            "Email not sent to %s (SMTP not configured — set SMTP_HOST/SMTP_USERNAME/"
            "SMTP_PASSWORD/SMTP_FROM_EMAIL in .env). Subject was: %s",
            to_email, subject,
        )
        return False

    body = MIMEMultipart("alternative")
    body.attach(MIMEText(text_body, "plain"))
    if html_body:
        body.attach(MIMEText(html_body, "html"))
    if attachments:
        # `attachments` are (filename, bytes, "maintype/subtype") triples, e.g. a PDF.
        msg = MIMEMultipart("mixed")
        msg.attach(body)
        for filename, data, mimetype in attachments:
            maintype, _, subtype = mimetype.partition("/")
            part = MIMEBase(maintype or "application", subtype or "octet-stream")
            part.set_payload(data)
            encoders.encode_base64(part)
            part.add_header("Content-Disposition", "attachment", filename=filename)
            msg.attach(part)
    else:
        msg = body
    msg["Subject"] = subject
    # When a person is sending (an invoice, say) the mail is shown as theirs: their
    # name as the sender and their account email as Reply-To, so the customer's reply
    # goes to them. The From ADDRESS stays the company mailbox unless
    # SMTP_SEND_AS_USER is on, because most providers reject or spam-flag a From
    # address they don't host or haven't verified.
    from_address = settings.SMTP_FROM_EMAIL
    if sender_email and settings.SMTP_SEND_AS_USER:
        from_address = sender_email
    msg["From"] = formataddr((sender_name, from_address)) if sender_name else from_address
    if sender_email:
        msg["Reply-To"] = formataddr((sender_name, sender_email)) if sender_name else sender_email
    msg["To"] = to_email

    try:
        with smtplib.SMTP(settings.SMTP_HOST, settings.SMTP_PORT, timeout=10) as server:
            if settings.SMTP_USE_TLS:
                server.starttls()
            server.login(settings.SMTP_USERNAME, settings.SMTP_PASSWORD)
            server.sendmail(settings.SMTP_FROM_EMAIL, [to_email], msg.as_string())
        return True
    except Exception:
        logger.exception("Failed to send email to %s", to_email)
        return False


def send_account_created_email(to_email: str, full_name: str, temporary_password: str, login_url: str) -> bool:
    subject = "Your HMZC Certification Platform account"
    text = (
        f"Hi {full_name or to_email},\n\n"
        f"An administrator has created an account for you on the HMZC Certification Platform.\n\n"
        f"Email: {to_email}\n"
        f"Temporary password: {temporary_password}\n\n"
        f"Sign in here: {login_url}\n\n"
        f"You'll be asked to choose your own password the moment you sign in with the "
        f"temporary one above — after that, only you will know it.\n\n"
        f"If you weren't expecting this account, contact your administrator."
    )
    html = (
        f"<p>Hi {full_name or to_email},</p>"
        f"<p>An administrator has created an account for you on the <strong>HMZC Certification Platform</strong>.</p>"
        f"<p><strong>Email:</strong> {to_email}<br>"
        f"<strong>Temporary password:</strong> <code>{temporary_password}</code></p>"
        f"<p><a href=\"{login_url}\">Sign in here</a></p>"
        f"<p>You'll be asked to choose your own password the moment you sign in with the "
        f"temporary one above — after that, only you will know it.</p>"
        f"<p style=\"color:#6B7480;font-size:12px;\">If you weren't expecting this account, "
        f"contact your administrator.</p>"
    )
    return send_email(to_email, subject, text, html)


def send_expiry_reminder_email(to_emails: list[str], certificates: list[dict]) -> bool:
    """
    One digest email per scheduled check (see core/expiry_reminders.py),
    not one email per certificate — a technician renewing five
    certificates for the same vessel visit shouldn't get five separate
    emails. `certificates` is a list of plain dicts (cert_no,
    equipment_type, vessel_name, expiry_date) built by the caller, kept
    simple here rather than passing ORM objects into this module.
    """
    if not to_emails:
        return False
    subject = f"{len(certificates)} certificate(s) expiring soon — HMZC Certification Platform"
    rows_text = "\n".join(
        f"- {c['cert_no']} ({c['equipment_type']}) — {c['vessel_name'] or 'no vessel name'} — expires {c['expiry_date']}"
        for c in certificates
    )
    rows_html = "".join(
        f"<tr><td>{c['cert_no']}</td><td>{c['equipment_type']}</td>"
        f"<td>{c['vessel_name'] or '—'}</td><td>{c['expiry_date']}</td></tr>"
        for c in certificates
    )
    text = (
        f"The following certificate(s) are approaching their one-year expiry:\n\n"
        f"{rows_text}\n\n"
        f"Sign in to the HMZC Certification Platform to review and schedule renewals."
    )
    html = (
        f"<p>The following certificate(s) are approaching their one-year expiry:</p>"
        f"<table border=\"1\" cellpadding=\"6\" style=\"border-collapse:collapse;font-size:13px;\">"
        f"<tr><th>Certificate No.</th><th>Type</th><th>Vessel</th><th>Expires</th></tr>"
        f"{rows_html}"
        f"</table>"
        f"<p>Sign in to the HMZC Certification Platform to review and schedule renewals.</p>"
    )
    sent_all = True
    for to_email in to_emails:
        if not send_email(to_email, subject, text, html):
            sent_all = False
    return sent_all


# Requested directly, from a security review's additional-layers list:
# a 2FA state change is exactly the kind of event that should surface
# somewhere the account holder will actually see it even if they're not
# the one who's currently signed in — someone who's genuinely lost
# their device needs to know it happened; someone who DIDN'T do it
# needs a channel to find out their account was touched at all. Same
# fire-and-forget pattern as every other email here (see send_email's
# own comment) — the actual enable/disable already succeeded server-
# side before either of these is called, so a failed send never blocks
# or reverts it.


def send_2fa_enabled_email(to_email: str, full_name: str) -> bool:
    subject = "Two-factor authentication enabled — HMZC Certification Platform"
    text = (
        f"Hi {full_name or to_email},\n\n"
        f"Two-factor authentication was just turned on for your HMZC Certification Platform account.\n\n"
        f"From now on, signing in will also ask for a code from your authenticator app. Keep the "
        f"recovery codes you were just shown somewhere safe — they're the only way back in if you "
        f"ever lose access to that app, and they won't be shown again.\n\n"
        f"If you didn't do this, contact your administrator right away."
    )
    html = (
        f"<p>Hi {full_name or to_email},</p>"
        f"<p>Two-factor authentication was just turned on for your <strong>HMZC Certification Platform</strong> account.</p>"
        f"<p>From now on, signing in will also ask for a code from your authenticator app. Keep the "
        f"recovery codes you were just shown somewhere safe — they're the only way back in if you "
        f"ever lose access to that app, and they won't be shown again.</p>"
        f"<p style=\"color:#6B7480;font-size:12px;\">If you didn't do this, contact your "
        f"administrator right away.</p>"
    )
    return send_email(to_email, subject, text, html)


def send_2fa_disabled_email(to_email: str, full_name: str, by_admin: bool = False) -> bool:
    subject = "Two-factor authentication turned off — HMZC Certification Platform"
    who = "An administrator" if by_admin else "You"
    admin_note = (
        " If you didn't lose access to your authenticator app and ask for this, someone may have "
        "impersonated you to your administrator — contact them to confirm and consider changing your password."
        if by_admin else
        " If this wasn't you, your password may be compromised — change it immediately and contact "
        "your administrator."
    )
    text = (
        f"Hi {full_name or to_email},\n\n"
        f"{who} just turned off two-factor authentication on your HMZC Certification Platform account. "
        f"Signing in now only needs your password.\n\n"
        f"{admin_note.strip()}"
    )
    html = (
        f"<p>Hi {full_name or to_email},</p>"
        f"<p>{who} just turned off two-factor authentication on your <strong>HMZC Certification Platform</strong> "
        f"account. Signing in now only needs your password.</p>"
        f"<p style=\"color:#B3382C;font-size:12px;\">{admin_note.strip()}</p>"
    )
    return send_email(to_email, subject, text, html)


def send_password_reset_email(to_email: str, full_name: str, temporary_password: str, login_url: str) -> bool:
    subject = "Your HMZC Certification Platform password was reset"
    text = (
        f"Hi {full_name or to_email},\n\n"
        f"An administrator has reset your password on the HMZC Certification Platform.\n\n"
        f"Temporary password: {temporary_password}\n\n"
        f"Sign in here: {login_url}\n\n"
        f"You'll be asked to choose a new password the moment you sign in with the "
        f"temporary one above.\n\n"
        f"If you didn't expect this, contact your administrator right away."
    )
    html = (
        f"<p>Hi {full_name or to_email},</p>"
        f"<p>An administrator has reset your password on the <strong>HMZC Certification Platform</strong>.</p>"
        f"<p><strong>Temporary password:</strong> <code>{temporary_password}</code></p>"
        f"<p><a href=\"{login_url}\">Sign in here</a></p>"
        f"<p>You'll be asked to choose a new password the moment you sign in with the "
        f"temporary one above.</p>"
        f"<p style=\"color:#B3382C;font-size:12px;\">If you didn't expect this, contact your "
        f"administrator right away.</p>"
    )
    return send_email(to_email, subject, text, html)
