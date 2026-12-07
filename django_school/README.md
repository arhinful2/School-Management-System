# Django Developer Portal & API

The main school application is React/TypeScript with an Express/SQLite backend. Django provides the restricted cross-school developer portal and the existing DRF service; it is not the primary school application server. The portal uses the same database as Express so account controls take effect immediately.

## Local setup

```bash
cd django_school
python -m venv .venv
.venv\Scripts\Activate.ps1
pip install -r requirements.txt
```

Set `SQLITE_DB_PATH` to the exact database file used by Express (by default, `school_management.db` in the repository root). Set a strong `DJANGO_SECRET_KEY`, the same stable `ENCRYPTION_MASTER_KEY` used by Express, and the exact `DEVELOPER_ADMIN_EMAIL` that will be assigned to the Django superuser. The portal is fail-closed when the allowlist is empty. Never commit real secrets.

Start the Express application once so it can initialize its additive developer/provider tables, then prepare Django's own authentication/session tables and the allowlisted account:

```powershell
python manage.py migrate --noinput
python manage.py createsuperuser
python manage.py collectstatic --noinput
python manage.py runserver 127.0.0.1:8000
```

Only Django's built-in auth/session tables are required. Do not run `migrate --run-syncdb` or fake migrations against the school database. Back up the shared database before initial setup. Configure `DEVELOPER_DJANGO_ORIGIN=http://127.0.0.1:8000` for Express; Express proxies `/developer/` and Django `/static/` on the same host as the school app.

Open `http://127.0.0.1:3000/developer/` through the Express application. `/admin/` is intentionally not exposed. The developer portal requires an active Django superuser whose email exactly matches `DEVELOPER_ADMIN_EMAIL`; ordinary school administrators, staff, and Django staff accounts are denied.

## Portal operations and deployment

- School status is reversible (`Active`, `Suspended`, `Archived`); suspension/archive block new login and existing Express API sessions. Physical deletion is not provided.
- Cross-school table browsing is read-only, paginated, and redacts columns that may contain credentials, hashes, tokens, or verification codes.
- Global branding, Gmail SMTP, and Arkesel settings are managed in the portal. Credentials are encrypted at rest using the shared `ENCRYPTION_MASTER_KEY`; the key must remain stable across both services.
- School-specific Gmail/Arkesel settings override global sending credentials for school-to-user communications. If a school has not configured its provider, the global provider is used. System-to-school messages use system branding and global credentials.
- Both Express and Django must run in production. Set `DJANGO_DEBUG=False`, secure cookies, a strong Django secret, explicit `DJANGO_ALLOWED_HOSTS`, and the HTTPS `DJANGO_CSRF_TRUSTED_ORIGINS`. Run Django behind a production WSGI server and keep it bound to a private interface; only Express should expose `/developer/`.

The Django API remains under `/api/`; it is separate from the active Express API.
