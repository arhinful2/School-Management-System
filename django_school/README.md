# Northbridge Academy — Python Django Backend

This directory contains the complete Python Django + Django REST Framework implementation for the School Management System, sharing the same SQLite database schema (`../school_management.db`) as the live React web application.

## Setup & Run Locally

```bash
cd django_school
python3 -m venv .venv
source .venv/bin/activate
pip install -r requirements.txt
python manage.py migrate --fake-initial
python manage.py createsuperuser
python manage.py runserver 8000
```

- Django Admin Console: `http://127.0.0.1:8000/admin/`
- REST API Root: `http://127.0.0.1:8000/api/`
