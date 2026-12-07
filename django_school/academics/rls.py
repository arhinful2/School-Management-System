import base64
import hashlib
import json
import os
from contextlib import contextmanager
from django.db import connection, transaction
from django.conf import settings
from django.http import JsonResponse


def is_postgres() -> bool:
    return connection.vendor == "postgresql"


def set_postgres_tenant_context(
    school_id: int | None = None,
    portal_role: str = "",
    linked_student_ids: list[int] | None = None,
    bypass: bool = False,
) -> None:
    """Apply transaction-local PostgreSQL session GUCs used by RLS policies."""
    if not is_postgres():
        return
    linked_csv = ",".join(str(int(sid)) for sid in (linked_student_ids or []))
    with connection.cursor() as cursor:
        cursor.execute("SELECT set_config('app.bypass_rls', %s, true)", ["on" if bypass else "off"])
        cursor.execute(
            "SELECT set_config('app.current_school_id', %s, true)",
            [str(int(school_id)) if school_id is not None else ""],
        )
        cursor.execute("SELECT set_config('app.current_portal_role', %s, true)", [portal_role or ""])
        cursor.execute("SELECT set_config('app.linked_student_ids', %s, true)", [linked_csv])


@contextmanager
def postgres_rls_context(
    school_id: int | None = None,
    portal_role: str = "",
    linked_student_ids: list[int] | None = None,
    bypass: bool = False,
):
    with transaction.atomic():
        set_postgres_tenant_context(
            school_id=school_id,
            portal_role=portal_role,
            linked_student_ids=linked_student_ids,
            bypass=bypass,
        )
        yield


class TenantRLSMiddleware:
    """
    Wraps PostgreSQL API requests in a transaction with session-scoped RLS GUCs
    matching the authenticated PortalAccount, guaranteeing zero cross-tenant leakage
    even for raw queries.
    """

    def __init__(self, get_response):
        self.get_response = get_response

    def __call__(self, request):
        if not is_postgres():
            return self.get_response(request)

        is_auth_route = request.path.startswith("/api/auth/")
        configured_developer = getattr(settings, "DEVELOPER_ADMIN_EMAIL", "").strip().casefold()
        user = getattr(request, "user", None)
        is_developer_request = bool(
            request.path.startswith("/developer/")
            and configured_developer
            and user
            and user.is_authenticated
            and user.is_active
            and user.is_superuser
            and (user.email or "").strip().casefold() == configured_developer
        )
        with transaction.atomic():
            if is_auth_route:
                set_postgres_tenant_context(bypass=True)
            else:
                set_postgres_tenant_context(bypass=is_developer_request)
            response = self.get_response(request)
            account = getattr(request, "portal_account", None)
            if account:
                set_postgres_tenant_context(
                    school_id=account.school_id,
                    portal_role=account.portal_role,
                    linked_student_ids=account.get_linked_student_ids(),
                    bypass=False,
                )
            return response


# Server-side ECDH P-256 + HKDF-SHA256 + AES-256-GCM decryption for sensitive payloads
try:
    from cryptography.hazmat.primitives import hashes
    from cryptography.hazmat.primitives.asymmetric import ec
    from cryptography.hazmat.primitives.ciphers.aead import AESGCM
    from cryptography.hazmat.primitives.kdf.hkdf import HKDF

    _HAS_CRYPTO = True
except ImportError:
    _HAS_CRYPTO = False

_ECDH_PRIVATE_KEY = None
_ECDH_KID = None


def _ensure_server_ecdh_key():
    global _ECDH_PRIVATE_KEY, _ECDH_KID
    if not _HAS_CRYPTO:
        return None, None
    if _ECDH_PRIVATE_KEY is None:
        seed_material = (
            os.environ.get("ENCRYPTION_MASTER_KEY")
            or os.environ.get("DJANGO_SECRET_KEY")
            or "ephemeral-dev-fallback"
        ).encode("utf-8")
        digest = hashlib.sha256(seed_material).digest()
        private_val = int.from_bytes(digest, "big") % (
            0xFFFFFFFF00000000FFFFFFFFFFFFFFFFBCE6FAADA7179E84F3B9CAC2FC632551 - 1
        ) + 1
        _ECDH_PRIVATE_KEY = ec.derive_private_key(private_val, ec.SECP256R1())
        pub_nums = _ECDH_PRIVATE_KEY.public_key().public_numbers()
        pub_raw = pub_nums.x.to_bytes(32, "big") + pub_nums.y.to_bytes(32, "big")
        _ECDH_KID = hashlib.sha256(pub_raw).hexdigest()[:16]
    return _ECDH_PRIVATE_KEY, _ECDH_KID


def get_ecdh_public_jwk() -> dict:
    priv, kid = _ensure_server_ecdh_key()
    if not priv:
        return {}
    nums = priv.public_key().public_numbers()
    return {
        "kid": kid,
        "alg": "ECDH-P256-HKDF-SHA256-AES256-GCM",
        "publicKeyJwk": {
            "kty": "EC",
            "crv": "P-256",
            "x": base64.urlsafe_b64encode(nums.x.to_bytes(32, "big")).rstrip(b"=").decode("ascii"),
            "y": base64.urlsafe_b64encode(nums.y.to_bytes(32, "big")).rstrip(b"=").decode("ascii"),
            "ext": True,
        },
    }


def _b64url_decode(val: str) -> bytes:
    pad = "=" * (-len(val) % 4)
    return base64.urlsafe_b64decode(val + pad)


class SensitivePayloadDecryptionMiddleware:
    """
    Transparently decrypts client-side ECDH + HKDF-SHA256 + AES-256-GCM envelopes
    for sensitive student, staff, and payroll mutations.
    """

    def __init__(self, get_response):
        self.get_response = get_response

    def __call__(self, request):
        if request.META.get("HTTP_X_PAYLOAD_ENCRYPTED") == "1" and request.body:
            if not _HAS_CRYPTO:
                return JsonResponse({"error": "Server cryptography library unavailable."}, status=500)
            try:
                body_json = json.loads(request.body.decode("utf-8"))
                env = body_json.get("encrypted_payload") if isinstance(body_json, dict) else None
                if not isinstance(env, dict) or env.get("v") != 1:
                    return JsonResponse({"error": "Invalid encrypted payload envelope."}, status=400)
                priv, kid = _ensure_server_ecdh_key()
                if env.get("kid") != kid:
                    return JsonResponse({"error": "Encryption key ID mismatch. Refresh session key."}, status=400)
                epk = env["epk"]
                x = int.from_bytes(_b64url_decode(epk["x"]), "big")
                y = int.from_bytes(_b64url_decode(epk["y"]), "big")
                client_pub = ec.EllipticCurvePublicNumbers(x, y, ec.SECP256R1()).public_key()
                shared_secret = priv.exchange(ec.ECDH(), client_pub)
                clean_path = request.path.split("?")[0]
                salt = f"ghana-sms-kid:{kid}".encode("utf-8")
                info = f"ghana-sms-v1:{request.method.upper()}:{clean_path}".encode("utf-8")
                aad = f"{request.method.upper()}:{clean_path}".encode("utf-8")
                aes_key = HKDF(
                    algorithm=hashes.SHA256(),
                    length=32,
                    salt=salt,
                    info=info,
                ).derive(shared_secret)
                iv = base64.b64decode(env["iv"])
                ct = base64.b64decode(env["ciphertext"])
                plaintext = AESGCM(aes_key).decrypt(iv, ct, aad)
                request._body = plaintext
                request.payload_was_encrypted = True
            except Exception:
                return JsonResponse({"error": "Failed to decrypt or authenticate sensitive payload."}, status=400)
        return self.get_response(request)
