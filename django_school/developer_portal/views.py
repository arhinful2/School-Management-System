import base64
import hashlib
import json
import os
import re
import smtplib
import urllib.error
import urllib.request
from functools import wraps

from django.conf import settings
from django.contrib import messages
from django.contrib.auth import get_user_model
from django.contrib.auth import authenticate, login, logout
from django.core.mail import EmailMultiAlternatives, get_connection
from django.db import connection, transaction
from django.http import HttpResponseForbidden
from django.shortcuts import redirect, render
from django.utils import timezone
from django.utils.html import escape
from django.views.decorators.http import require_http_methods, require_POST


SENSITIVE_COLUMN = re.compile(r"(password|secret|token|key|credential|private|ciphertext|hash|otp|reset)", re.I)
PAGE_SIZE = 100


def developer_access_allowed(user):
    configured_email = getattr(settings, "DEVELOPER_ADMIN_EMAIL", "").strip().casefold()
    return bool(
        configured_email
        and user
        and user.is_authenticated
        and user.is_active
        and user.is_superuser
        and (user.email or "").strip().casefold() == configured_email
    )


def developer_required(view):
    @wraps(view)
    def wrapped(request, *args, **kwargs):
        if not request.user.is_authenticated:
            return redirect("developer_portal:login")
        if not developer_access_allowed(request.user):
            return HttpResponseForbidden("Developer access is not authorized.")
        return view(request, *args, **kwargs)

    return wrapped


def _quote(name):
    return connection.ops.quote_name(name)


def _table_names():
    return sorted(
        name
        for name in connection.introspection.table_names()
        if not name.startswith("sqlite_") and name not in {"django_migrations", "django_session"}
    )


def _columns(table):
    with connection.cursor() as cursor:
        return [col.name for col in connection.introspection.get_table_description(cursor, table)]


def _audit(actor, action, school_id=None, details=""):
    with connection.cursor() as cursor:
        cursor.execute(
            "INSERT INTO developer_audit_logs (actor_email, action, school_id, details) "
            "VALUES (%s, %s, %s, %s)",
            [actor.email, action, school_id, str(details)[:1000]],
        )


def _system_settings():
    with connection.cursor() as cursor:
        cursor.execute(
            "SELECT system_name, system_email, system_phone, system_logo_url, system_brand_color, "
            "gmail_host, gmail_port, gmail_username, gmail_password, arkesel_api_key, arkesel_sender_id "
            "FROM system_provider_settings WHERE id = 1"
        )
        row = cursor.fetchone()
        if not row:
            return {}
        keys = [col[0] for col in cursor.description]
    return dict(zip(keys, row))


def _encrypt_secret(value):
    from cryptography.hazmat.primitives.ciphers.aead import AESGCM

    master_key = os.environ.get("ENCRYPTION_MASTER_KEY", "")
    if len(master_key) < 32:
        raise ValueError("Set the stable ENCRYPTION_MASTER_KEY (at least 32 characters) before saving provider credentials.")
    iv = os.urandom(12)
    encrypted = AESGCM(hashlib.sha256(master_key.encode("utf-8")).digest()).encrypt(
        iv, value.encode("utf-8"), None
    )
    ciphertext, tag = encrypted[:-16], encrypted[-16:]
    return f"enc:v1:{iv.hex()}:{tag.hex()}:{base64.b64encode(ciphertext).decode('ascii')}"


def _decrypt_secret(value):
    if not value or not value.startswith("enc:v1:"):
        return value or ""
    from cryptography.hazmat.primitives.ciphers.aead import AESGCM

    master_key = os.environ.get("ENCRYPTION_MASTER_KEY", "")
    if len(master_key) < 32:
        raise ValueError("ENCRYPTION_MASTER_KEY is required to use saved provider credentials.")
    _, _, iv_hex, tag_hex, ciphertext_b64 = value.split(":", 4)
    ciphertext = base64.b64decode(ciphertext_b64, validate=True)
    payload = ciphertext + bytes.fromhex(tag_hex)
    return AESGCM(hashlib.sha256(master_key.encode("utf-8")).digest()).decrypt(
        bytes.fromhex(iv_hex), payload, None
    ).decode("utf-8")


def _safe_value(column, value):
    if SENSITIVE_COLUMN.search(column):
        return "•••••• (redacted)"
    if isinstance(value, bytes):
        return f"[binary data: {len(value)} bytes]"
    text = str(value) if value is not None else "NULL"
    return text if len(text) <= 500 else f"{text[:500]}…"


def _school(school_id):
    with connection.cursor() as cursor:
        cursor.execute(
            "SELECT id, name, slug, email, phone, account_status, account_status_reason "
            "FROM schools WHERE id = %s",
            [school_id],
        )
        row = cursor.fetchone()
        return dict(zip([col[0] for col in cursor.description], row)) if row else None


def login_view(request):
    if request.user.is_authenticated and developer_access_allowed(request.user):
        return redirect("developer_portal:dashboard")
    error = ""
    if request.method == "POST":
        configured_email = getattr(settings, "DEVELOPER_ADMIN_EMAIL", "").strip().casefold()
        email = request.POST.get("email", "").strip().casefold()
        password = request.POST.get("password", "")
        user = None
        if configured_email and email == configured_email:
            User = get_user_model()
            account = User.objects.filter(email__iexact=email, is_active=True, is_superuser=True).first()
            if account:
                user = authenticate(request, username=account.get_username(), password=password)
        if user and developer_access_allowed(user):
            login(request, user)
            return redirect("developer_portal:dashboard")
        error = "Sign-in failed or this account is not authorized for the developer portal."
    return render(request, "developer_portal/login.html", {"error": error})


@require_POST
def logout_view(request):
    if developer_access_allowed(request.user):
        logout(request)
    return redirect("developer_portal:login")


@developer_required
@require_http_methods(["GET", "POST"])
def dashboard(request):
    if request.method == "POST":
        action = request.POST.get("action", "")
        if action == "school_status":
            school_id = request.POST.get("school_id", "")
            status = request.POST.get("status", "")
            reason = request.POST.get("reason", "").strip()[:500]
            if status not in {"Active", "Suspended", "Archived"}:
                messages.error(request, "Choose a valid school status.")
            elif status != "Active" and not reason:
                messages.error(request, "A reason is required when suspending or archiving a school.")
            else:
                try:
                    with transaction.atomic(), connection.cursor() as cursor:
                        cursor.execute(
                            "UPDATE schools SET account_status = %s, account_status_reason = %s, "
                            "account_status_changed_at = %s, account_status_changed_by = %s WHERE id = %s",
                            [status, reason, timezone.now().isoformat(), request.user.email, school_id],
                        )
                        if cursor.rowcount:
                            _audit(request.user, f"SCHOOL_{status.upper()}", int(school_id), reason)
                            messages.success(request, f"School status updated to {status}.")
                        else:
                            messages.error(request, "School not found.")
                except (TypeError, ValueError):
                    messages.error(request, "Invalid school identifier.")
            return redirect("developer_portal:dashboard")

        if action == "provider_settings":
            try:
                current = _system_settings()
                name = request.POST.get("system_name", "").strip()[:120] or "Sirbus Campus OS"
                email = request.POST.get("system_email", "").strip()[:180]
                phone = request.POST.get("system_phone", "").strip()[:40]
                logo = request.POST.get("system_logo_url", "").strip()[:500]
                color = request.POST.get("system_brand_color", "#047857").strip()
                if not re.fullmatch(r"#[0-9a-fA-F]{6}", color):
                    raise ValueError("Brand color must be a six-digit hex color.")
                gmail_host = request.POST.get("gmail_host", "smtp.gmail.com").strip().lower() or "smtp.gmail.com"
                gmail_port = int(request.POST.get("gmail_port", "465"))
                if gmail_host != "smtp.gmail.com" or gmail_port not in {465, 587}:
                    raise ValueError("Gmail SMTP must use smtp.gmail.com on port 465 or 587.")
                gmail_username = request.POST.get("gmail_username", "").strip()[:180]
                gmail_password = current.get("gmail_password", "")
                new_gmail_password = request.POST.get("gmail_password", "")
                if new_gmail_password:
                    gmail_password = _encrypt_secret(new_gmail_password)
                if request.POST.get("clear_gmail") == "1":
                    gmail_password = ""
                    gmail_username = ""
                if gmail_username and not gmail_password:
                    raise ValueError("Provide the Gmail app password or clear the existing Gmail provider.")
                arkesel_key = current.get("arkesel_api_key", "")
                new_arkesel_key = request.POST.get("arkesel_api_key", "")
                if new_arkesel_key:
                    arkesel_key = _encrypt_secret(new_arkesel_key)
                if request.POST.get("clear_arkesel") == "1":
                    arkesel_key = ""
                arkesel_sender = request.POST.get("arkesel_sender_id", "").strip()[:20]
                if arkesel_key and not arkesel_sender:
                    raise ValueError("Provide the Arkesel sender ID when an API key is configured.")
                with transaction.atomic(), connection.cursor() as cursor:
                    cursor.execute(
                        "UPDATE system_provider_settings SET system_name=%s, system_email=%s, system_phone=%s, "
                        "system_logo_url=%s, system_brand_color=%s, gmail_host=%s, gmail_port=%s, gmail_username=%s, "
                        "gmail_password=%s, arkesel_api_key=%s, arkesel_sender_id=%s, updated_at=%s, updated_by=%s "
                        "WHERE id=1",
                        [
                            name, email, phone, logo, color, gmail_host, gmail_port, gmail_username,
                            gmail_password, arkesel_key, arkesel_sender, timezone.now().isoformat(), request.user.email,
                        ],
                    )
                    if cursor.rowcount == 0:
                        cursor.execute(
                            "INSERT INTO system_provider_settings "
                            "(id, system_name, system_email, system_phone, system_logo_url, system_brand_color, "
                            "gmail_host, gmail_port, gmail_username, gmail_password, arkesel_api_key, arkesel_sender_id, updated_by) "
                            "VALUES (1, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s)",
                            [
                                name, email, phone, logo, color, gmail_host, gmail_port, gmail_username,
                                gmail_password, arkesel_key, arkesel_sender, request.user.email,
                            ],
                        )
                    _audit(request.user, "UPDATE_SYSTEM_PROVIDER_SETTINGS", details="Updated system branding and provider configuration.")
                messages.success(request, "System branding and provider settings saved.")
            except (ValueError, TypeError) as exc:
                messages.error(request, str(exc))
            return redirect("developer_portal:dashboard")

        if action == "send_communication":
            try:
                school_id = int(request.POST.get("school_id", ""))
            except ValueError:
                messages.error(request, "Choose a valid school.")
                return redirect("developer_portal:dashboard")
            channel = request.POST.get("channel", "")
            subject = request.POST.get("subject", "").strip()[:180]
            body = request.POST.get("message", "").strip()[:4000]
            school = _school(school_id)
            if not school or channel not in {"Email", "SMS"} or not body:
                messages.error(request, "Choose a valid school, a supported channel, and provide a message.")
                return redirect("developer_portal:dashboard")
            config = _system_settings()
            provider = ""
            status = "Failed"
            error = ""
            recipient = school.get("email") if channel == "Email" else school.get("phone")
            try:
                if not recipient:
                    raise ValueError(f"The selected school has no {channel.lower()} contact configured.")
                if channel == "Email":
                    if not config.get("gmail_username") or not config.get("gmail_password"):
                        raise ValueError("Configure the global Gmail provider before sending system email.")
                    password = _decrypt_secret(config["gmail_password"])
                    port = int(config.get("gmail_port") or 465)
                    mail_connection = get_connection(
                        backend="django.core.mail.backends.smtp.EmailBackend",
                        host=config.get("gmail_host") or "smtp.gmail.com",
                        port=port,
                        username=config["gmail_username"],
                        password=password,
                        use_ssl=port == 465,
                        use_tls=port != 465,
                        timeout=15,
                    )
                    brand = config.get("system_name") or "Sirbus Campus OS"
                    email = EmailMultiAlternatives(
                        subject=f"[{brand}] {subject or 'System communication'}",
                        body=body,
                        from_email=f"{brand} <{config['gmail_username']}>",
                        to=[recipient],
                        connection=mail_connection,
                    )
                    accent = config.get("system_brand_color") or "#047857"
                    escaped_brand = escape(brand)
                    escaped_body = "<br>".join(escape(line) for line in body.splitlines())
                    logo_url = config.get("system_logo_url") or ""
                    logo = (
                        f'<img src="{escape(logo_url)}" alt="" width="56" height="56" '
                        'style="object-fit:contain;background:#fff;border-radius:8px;padding:4px">'
                        if logo_url.startswith("https://")
                        else ""
                    )
                    email.attach_alternative(
                        "<!doctype html><html><body style=\"margin:0;background:#f1f5f9;"
                        "font-family:Arial,sans-serif;padding:24px;color:#172033\">"
                        "<table role=\"presentation\" style=\"max-width:620px;width:100%;margin:auto;"
                        "background:#fff;border:1px solid #dbe3ee;border-radius:12px;border-collapse:collapse\">"
                        f"<tr><td style=\"background:{escape(accent)};color:#fff;padding:22px\">"
                        f"{logo}<h1 style=\"font-size:20px;margin:12px 0 0\">{escaped_brand}</h1></td></tr>"
                        f"<tr><td style=\"padding:24px\"><h2 style=\"font-size:16px\">{escape(subject or 'System communication')}</h2>"
                        f"<p style=\"line-height:1.7\">{escaped_body}</p></td></tr>"
                        f"<tr><td style=\"padding:14px 24px;background:#f8fafc;color:#64748b;font-size:12px\">"
                        f"{escaped_brand} · Official system communication</td></tr>"
                        "</table></body></html>",
                        "text/html",
                    )
                    email.send(fail_silently=False)
                    provider, status = "Gmail SMTP", "Sent"
                else:
                    if not config.get("arkesel_api_key") or not config.get("arkesel_sender_id"):
                        raise ValueError("Configure the global Arkesel API key and sender ID before sending system SMS.")
                    api_key = _decrypt_secret(config["arkesel_api_key"])
                    phone = re.sub(r"\D", "", str(recipient))
                    if phone.startswith("0"):
                        phone = "233" + phone[1:]
                    if not phone:
                        raise ValueError("The selected school's phone number is invalid.")
                    payload = json.dumps({
                        "sender": config["arkesel_sender_id"],
                        "message": body,
                        "recipients": [f"+{phone}"],
                    }).encode("utf-8")
                    http_request = urllib.request.Request(
                        "https://sms.arkesel.com/api/v2/sms/send",
                        data=payload,
                        headers={"api-key": api_key, "Content-Type": "application/json"},
                        method="POST",
                    )
                    with urllib.request.urlopen(http_request, timeout=15) as response:
                        result = json.loads(response.read().decode("utf-8"))
                        if (
                            response.status >= 300
                            or not isinstance(result, dict)
                            or str(result.get("status", "")).casefold() != "success"
                        ):
                            raise ValueError("Arkesel did not confirm delivery.")
                    provider, status = "Arkesel SMS", "Sent"
            except (
                ValueError,
                TypeError,
                KeyError,
                urllib.error.URLError,
                TimeoutError,
                json.JSONDecodeError,
                smtplib.SMTPException,
                OSError,
            ) as exc:
                error = str(exc)[:500]
                messages.error(request, f"System communication was not sent: {error}")
            with transaction.atomic(), connection.cursor() as cursor:
                cursor.execute(
                    "INSERT INTO developer_communications "
                    "(actor_email, school_id, channel, recipient, subject, message, provider, status, error_message) "
                    "VALUES (%s, %s, %s, %s, %s, %s, %s, %s, %s)",
                    [
                        request.user.email, school_id, channel, str(recipient or "")[:180], subject,
                        body, provider, status, error,
                    ],
                )
                _audit(request.user, "SYSTEM_COMMUNICATION", school_id, f"{channel}: {status}; {error}")
            if status == "Sent":
                messages.success(request, f"System {channel.lower()} sent to {school['name']}.")
            return redirect("developer_portal:dashboard")

        messages.error(request, "Unknown developer portal action.")
        return redirect("developer_portal:dashboard")

    tables = _table_names()
    schools = []
    with connection.cursor() as cursor:
        if "schools" in tables:
            cursor.execute(
                "SELECT id, name, slug, email, phone, account_status, account_status_reason "
                "FROM schools ORDER BY name"
            )
            cols = [col[0] for col in cursor.description]
            schools = [dict(zip(cols, row)) for row in cursor.fetchall()]

    chosen_table = request.GET.get("table", "")
    table_data = None
    if chosen_table in tables:
        columns = _columns(chosen_table)
        try:
            offset = max(0, int(request.GET.get("offset", "0")))
        except ValueError:
            offset = 0
        with connection.cursor() as cursor:
            cursor.execute(f"SELECT COUNT(*) FROM {_quote(chosen_table)}")
            total_rows = cursor.fetchone()[0]
            cursor.execute(
                f"SELECT * FROM {_quote(chosen_table)} LIMIT %s OFFSET %s",
                [PAGE_SIZE, offset],
            )
            rows = [
                [_safe_value(column, value) for column, value in zip(columns, row)]
                for row in cursor.fetchall()
            ]
        table_data = {
            "name": chosen_table,
            "columns": columns,
            "rows": rows,
            "total": total_rows,
            "offset": offset,
            "next_offset": offset + PAGE_SIZE if offset + PAGE_SIZE < total_rows else None,
            "previous_offset": max(0, offset - PAGE_SIZE) if offset else None,
        }

    settings_row = _system_settings()
    provider_status = {
        "gmail_configured": bool(settings_row.get("gmail_username") and settings_row.get("gmail_password")),
        "arkesel_configured": bool(settings_row.get("arkesel_api_key")),
        "gmail_username": settings_row.get("gmail_username", ""),
        "arkesel_sender_id": settings_row.get("arkesel_sender_id", ""),
    }
    public_system_settings = {
        key: value
        for key, value in settings_row.items()
        if key not in {"gmail_password", "arkesel_api_key"}
    }
    with connection.cursor() as cursor:
        cursor.execute(
            "SELECT id, actor_email, action, school_id, details, created_at "
            "FROM developer_audit_logs ORDER BY id DESC LIMIT 20"
        )
        audit_logs = cursor.fetchall()
        cursor.execute(
            "SELECT id, school_id, channel, recipient, subject, provider, status, error_message, created_at "
            "FROM developer_communications ORDER BY id DESC LIMIT 15"
        )
        communications = cursor.fetchall()
    context = {
        "schools": schools,
        "tables": tables,
        "table_data": table_data,
        "system": public_system_settings,
        "provider_status": provider_status,
        "audit_logs": audit_logs,
        "communications": communications,
        "page_size": PAGE_SIZE,
    }
    return render(request, "developer_portal/dashboard.html", context)
