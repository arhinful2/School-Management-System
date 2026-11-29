from copy import deepcopy
from typing import Dict, List, Optional, Tuple
from django.core import signing
from rest_framework.authentication import BaseAuthentication
from rest_framework.exceptions import AuthenticationFailed, PermissionDenied
from rest_framework.permissions import BasePermission


GHANA_EDUCATION_LEVELS: List[dict] = [
    {
        "key": "creche",
        "label": "Creche",
        "classes": ["Creche"],
        "subjects": [
            {"code": "CRC-101", "title": "Sensory Play & Motor Skills", "department": "Early Childhood"},
            {"code": "CRC-102", "title": "Rhyme, Rhythm & Discovery", "department": "Early Childhood"},
        ],
    },
    {
        "key": "daycare",
        "label": "Daycare",
        "classes": ["Daycare"],
        "subjects": [
            {"code": "DAY-101", "title": "Early Socialization & Care", "department": "Early Childhood"},
            {"code": "DAY-102", "title": "Storytelling & Playgroup", "department": "Early Childhood"},
        ],
    },
    {
        "key": "nursery",
        "label": "Nursery",
        "classes": ["Nursery 1", "Nursery 2"],
        "subjects": [
            {"code": "NUR-101", "title": "Pre-Literacy & Phonics", "department": "Early Childhood"},
            {"code": "NUR-102", "title": "Pre-Numeracy & Shapes", "department": "Early Childhood"},
            {"code": "NUR-103", "title": "Creative Play & Drawing", "department": "Creative Arts"},
        ],
    },
    {
        "key": "kindergarten",
        "label": "Kindergarten (KG 1 - KG 2)",
        "classes": ["KG 1", "KG 2"],
        "subjects": [
            {"code": "KG-101", "title": "Language & Literacy (KG)", "department": "Languages"},
            {"code": "KG-102", "title": "Numeracy (KG)", "department": "Mathematics"},
            {"code": "KG-103", "title": "Our World & Our People", "department": "Social Studies"},
            {"code": "KG-104", "title": "Creative Arts (KG)", "department": "Creative Arts"},
        ],
    },
    {
        "key": "primary",
        "label": "Primary School (Basic 1 - Basic 6)",
        "classes": ["Basic 1", "Basic 2", "Basic 3", "Basic 4", "Basic 5", "Basic 6"],
        "subjects": [
            {"code": "ENG-P", "title": "English Language", "department": "Languages"},
            {"code": "MTH-P", "title": "Mathematics", "department": "Mathematics"},
            {"code": "SCI-P", "title": "Integrated Science", "department": "Sciences"},
            {"code": "GHL-P", "title": "Ghanaian Language (Twi)", "department": "Languages"},
            {"code": "CMP-P", "title": "Computing", "department": "Technology"},
            {"code": "RME-P", "title": "Religious and Moral Education", "department": "Humanities"},
            {"code": "HIS-P", "title": "History of Ghana", "department": "Humanities"},
            {"code": "CRA-P", "title": "Creative Arts", "department": "Creative Arts"},
        ],
    },
    {
        "key": "jhs",
        "label": "Junior High School (JHS 1 - JHS 3)",
        "classes": ["JHS 1", "JHS 2", "JHS 3"],
        "subjects": [
            {"code": "ENG-J", "title": "English Language (JHS)", "department": "Languages"},
            {"code": "MTH-J", "title": "Core Mathematics (JHS)", "department": "Mathematics"},
            {"code": "SCI-J", "title": "Integrated Science (JHS)", "department": "Sciences"},
            {"code": "SOC-J", "title": "Social Studies (JHS)", "department": "Humanities"},
            {"code": "CMP-J", "title": "Computing (JHS)", "department": "Technology"},
            {"code": "CAD-J", "title": "Career Technology", "department": "Vocational"},
            {"code": "CRE-J", "title": "Creative Arts & Design", "department": "Creative Arts"},
            {"code": "RME-J", "title": "Religious and Moral Education (JHS)", "department": "Humanities"},
        ],
    },
]

PERMISSION_ACTIONS = ("view", "create", "edit", "delete", "approve", "export", "print")

SYSTEM_MODULES: List[dict] = [
    {"key": "student_management", "label": "Student Management", "depends_on": [], "default_enabled": True},
    {"key": "admissions_enrolment", "label": "Admissions & Enrolment", "depends_on": ["student_management", "class_department"], "default_enabled": True},
    {"key": "parent_guardian", "label": "Parent & Guardian Management", "depends_on": ["student_management"], "default_enabled": True},
    {"key": "staff_management", "label": "Staff Management", "depends_on": [], "default_enabled": True},
    {"key": "teacher_management", "label": "Teacher Management", "depends_on": ["staff_management"], "default_enabled": True},
    {"key": "class_department", "label": "Class & Department Management", "depends_on": [], "default_enabled": True},
    {"key": "attendance", "label": "Attendance Management", "depends_on": ["student_management", "academic_management"], "default_enabled": True},
    {"key": "academic_management", "label": "Academic Management", "depends_on": ["class_department"], "default_enabled": True},
    {"key": "subject_management", "label": "Subject Management", "depends_on": ["academic_management"], "default_enabled": True},
    {"key": "examination_assessment", "label": "Examination & Assessment Management", "depends_on": ["academic_management", "subject_management", "student_management"], "default_enabled": True},
    {"key": "results_reports", "label": "Results & Report Cards", "depends_on": ["examination_assessment"], "default_enabled": True},
    {"key": "fees_financial", "label": "Fees & Financial Management", "depends_on": ["student_management"], "default_enabled": True},
    {"key": "payments_receipts", "label": "Payments & Receipts", "depends_on": ["fees_financial"], "default_enabled": True},
    {"key": "expenses_accounting", "label": "Expenses & Accounting", "depends_on": [], "default_enabled": True},
    {"key": "payroll", "label": "Payroll", "depends_on": ["staff_management"], "default_enabled": True},
    {"key": "timetable", "label": "Timetable Management", "depends_on": ["class_department", "subject_management"], "default_enabled": True},
    {"key": "homework_assignments", "label": "Homework & Assignments", "depends_on": ["subject_management", "student_management"], "default_enabled": True},
    {"key": "library", "label": "Library Management", "depends_on": ["student_management"], "default_enabled": True},
    {"key": "transport", "label": "Transport Management", "depends_on": ["student_management"], "default_enabled": True},
    {"key": "hostel", "label": "Hostel Management", "depends_on": ["student_management"], "default_enabled": True},
    {"key": "inventory", "label": "Inventory Management", "depends_on": [], "default_enabled": True},
    {"key": "communication_announcements", "label": "Communication & Announcements", "depends_on": [], "default_enabled": True},
    {"key": "sms_email_notifications", "label": "SMS & Email Notifications", "depends_on": ["communication_announcements"], "default_enabled": True},
    {"key": "document_management", "label": "Document Management", "depends_on": [], "default_enabled": True},
    {"key": "reports_analytics", "label": "Reports & Analytics", "depends_on": ["student_management"], "default_enabled": True},
    {"key": "school_settings", "label": "School Settings & Configuration", "depends_on": [], "default_enabled": True},
]

MODULE_MAP = {m["key"]: m for m in SYSTEM_MODULES}


def create_default_enabled_modules() -> Dict[str, bool]:
    return {m["key"]: bool(m["default_enabled"]) for m in SYSTEM_MODULES}


def check_module_dependencies(
    module_key: str, next_enabled: bool, current: Dict[str, bool]
) -> Tuple[bool, Optional[str]]:
    mod = MODULE_MAP.get(module_key)
    if not mod:
        return False, f"Unknown module: {module_key}"
    if next_enabled:
        missing = [MODULE_MAP[d]["label"] for d in mod["depends_on"] if not current.get(d, True)]
        if missing:
            return False, f"Cannot enable {mod['label']} because required modules are disabled: {', '.join(missing)}"
        return True, None
    dependents = [
        m["label"]
        for m in SYSTEM_MODULES
        if module_key in m["depends_on"] and current.get(m["key"], True)
    ]
    if dependents:
        return False, f"Cannot disable {mod['label']} while dependent modules remain enabled: {', '.join(dependents)}"
    return True, None


def full_matrix(allow: bool = False) -> Dict[str, Dict[str, bool]]:
    return {m["key"]: {a: allow for a in PERMISSION_ACTIONS} for m in SYSTEM_MODULES}


def _grant(matrix: Dict[str, Dict[str, bool]], module_key: str, actions: List[str]) -> None:
    if module_key in matrix:
        for a in actions:
            matrix[module_key][a] = True


def build_built_in_roles() -> List[dict]:
    roles = []

    admin_perms = full_matrix(True)
    roles.append({"slug": "school_admin", "name": "School Administrator", "portal_type": "admin", "permissions": admin_perms})

    head_perms = full_matrix(True)
    head_perms["school_settings"]["delete"] = False
    roles.append({"slug": "headteacher", "name": "Headteacher / Principal", "portal_type": "staff", "permissions": head_perms})

    teacher_perms = full_matrix(False)
    for m in ["student_management", "class_department", "academic_management", "subject_management", "timetable", "communication_announcements", "document_management"]:
        _grant(teacher_perms, m, ["view"])
    for m in ["attendance", "examination_assessment", "homework_assignments"]:
        _grant(teacher_perms, m, ["view", "create", "edit", "export"])
    _grant(teacher_perms, "results_reports", ["view", "edit", "export", "print"])
    _grant(teacher_perms, "library", ["view"])
    roles.append({"slug": "teacher", "name": "Teacher", "portal_type": "staff", "permissions": teacher_perms})

    acct_perms = full_matrix(False)
    for m in ["student_management", "parent_guardian"]:
        _grant(acct_perms, m, ["view"])
    for m in ["fees_financial", "payments_receipts", "expenses_accounting"]:
        _grant(acct_perms, m, ["view", "create", "edit", "approve", "export", "print"])
    _grant(acct_perms, "payroll", ["view", "create", "edit", "approve", "export", "print"])
    _grant(acct_perms, "reports_analytics", ["view", "export", "print"])
    _grant(acct_perms, "communication_announcements", ["view"])
    roles.append({"slug": "accountant", "name": "Accountant", "portal_type": "staff", "permissions": acct_perms})

    bursar_perms = deepcopy(acct_perms)
    bursar_perms["payroll"]["approve"] = False
    roles.append({"slug": "bursar", "name": "Bursar", "portal_type": "staff", "permissions": bursar_perms})

    sec_perms = full_matrix(False)
    for m in ["student_management", "admissions_enrolment", "parent_guardian"]:
        _grant(sec_perms, m, ["view", "create", "edit", "print"])
    for m in ["communication_announcements", "sms_email_notifications", "document_management"]:
        _grant(sec_perms, m, ["view", "create", "edit", "print"])
    for m in ["attendance", "timetable", "class_department"]:
        _grant(sec_perms, m, ["view"])
    roles.append({"slug": "secretary", "name": "Secretary", "portal_type": "staff", "permissions": sec_perms})

    lib_perms = full_matrix(False)
    _grant(lib_perms, "library", ["view", "create", "edit", "delete", "export", "print"])
    _grant(lib_perms, "student_management", ["view"])
    _grant(lib_perms, "communication_announcements", ["view"])
    roles.append({"slug": "librarian", "name": "Librarian", "portal_type": "staff", "permissions": lib_perms})

    rec_perms = full_matrix(False)
    _grant(rec_perms, "admissions_enrolment", ["view", "create", "edit"])
    _grant(rec_perms, "student_management", ["view"])
    _grant(rec_perms, "parent_guardian", ["view"])
    _grant(rec_perms, "communication_announcements", ["view"])
    roles.append({"slug": "receptionist", "name": "Receptionist", "portal_type": "staff", "permissions": rec_perms})

    non_staff_perms = full_matrix(False)
    for m in ["transport", "hostel", "inventory"]:
        _grant(non_staff_perms, m, ["view", "create", "edit"])
    _grant(non_staff_perms, "student_management", ["view"])
    _grant(non_staff_perms, "communication_announcements", ["view"])
    roles.append({"slug": "non_teaching_staff", "name": "Non-Teaching Staff", "portal_type": "staff", "permissions": non_staff_perms})

    student_perms = full_matrix(False)
    for m in ["student_management", "attendance", "subject_management", "timetable", "library", "transport", "hostel", "communication_announcements", "document_management", "fees_financial"]:
        _grant(student_perms, m, ["view"])
    _grant(student_perms, "homework_assignments", ["view", "create"])
    _grant(student_perms, "results_reports", ["view", "export", "print"])
    roles.append({"slug": "student", "name": "Student", "portal_type": "student", "permissions": student_perms})

    parent_perms = deepcopy(student_perms)
    _grant(parent_perms, "parent_guardian", ["view"])
    _grant(parent_perms, "payments_receipts", ["view", "print"])
    roles.append({"slug": "parent", "name": "Parent / Guardian", "portal_type": "parent", "permissions": parent_perms})

    return roles


BUILT_IN_ROLES = build_built_in_roles()


def resolve_effective_permissions(
    base_permissions: dict, overrides: Optional[dict] = None
) -> Dict[str, Dict[str, bool]]:
    result = full_matrix(False)
    for mod in SYSTEM_MODULES:
        k = mod["key"]
        base_mod = (base_permissions or {}).get(k, {})
        ovr_mod = (overrides or {}).get(k, {})
        for act in PERMISSION_ACTIONS:
            if act in ovr_mod:
                result[k][act] = bool(ovr_mod[act])
            else:
                result[k][act] = bool(base_mod.get(act, False))
    return result


class PortalAuthenticatedUser:
    """Wrapper satisfying DRF request.user contract while exposing the PortalAccount."""

    def __init__(self, account):
        self.account = account
        self.is_authenticated = True
        self.is_active = account.status == "Active"
        self.pk = account.pk
        self.id = account.id


class PortalTokenAuthentication(BaseAuthentication):
    """Verifies signed Bearer tokens and rejects suspended/deactivated accounts immediately."""

    def authenticate(self, request):
        auth_header = request.META.get("HTTP_AUTHORIZATION", "")
        if not auth_header.startswith("Bearer "):
            return None
        token = auth_header[7:].strip()
        if not token:
            return None
        try:
            payload = signing.loads(token, salt="ghana-sms-portal-auth", max_age=60 * 60 * 12)
        except signing.BadSignature as exc:
            raise AuthenticationFailed("Invalid or expired session token") from exc

        from .models import PortalAccount

        account = (
            PortalAccount.objects.select_related("school", "custom_role")
            .prefetch_related("linked_students")
            .filter(id=payload.get("account_id"))
            .first()
        )
        if not account:
            raise AuthenticationFailed("Portal account no longer exists")
        if account.status != PortalAccount.Status.ACTIVE:
            raise PermissionDenied(f"Account is {account.status}. Contact your school administrator.")

        request.portal_account = account
        return (PortalAuthenticatedUser(account), token)


def issue_portal_token(account) -> str:
    return signing.dumps(
        {
            "account_id": account.id,
            "school_id": account.school_id,
            "role": account.portal_role,
        },
        salt="ghana-sms-portal-auth",
    )


def account_has_permission(account, module_key: str, action: str) -> bool:
    if not account or account.status != "Active":
        return False
    enabled_modules = account.school.enabled_modules or {}
    if enabled_modules.get(module_key, True) is False:
        return False
    base = account.custom_role.permissions if account.custom_role else {}
    effective = resolve_effective_permissions(base, account.permission_overrides)
    return bool(effective.get(module_key, {}).get(action, False))


class GhanaModulePermission(BasePermission):
    """DRF permission checking module activation + granular 7-action RBAC + per-user overrides."""

    METHOD_ACTION_MAP = {
        "GET": "view",
        "HEAD": "view",
        "OPTIONS": "view",
        "POST": "create",
        "PUT": "edit",
        "PATCH": "edit",
        "DELETE": "delete",
    }

    def has_permission(self, request, view) -> bool:
        account = getattr(request, "portal_account", None)
        if not account or account.status != "Active":
            return False
        module_key = getattr(view, "module_key", None)
        if not module_key:
            return True
        action_map = getattr(view, "action_permission_map", {})
        view_action = getattr(view, "action", None)
        if view_action and view_action in action_map:
            required_action = action_map[view_action]
        else:
            required_action = getattr(
                view,
                "required_action",
                self.METHOD_ACTION_MAP.get(request.method, "view"),
            )
        return account_has_permission(account, module_key, required_action)


def filter_student_scoped_queryset(qs, account, student_field: str = "student"):
    """Enforces tenant school_id isolation and parent/student multi-child scoping."""
    qs = qs.filter(school_id=account.school_id)
    if account.portal_role in ("student", "parent"):
        allowed_ids = account.get_linked_student_ids()
        if not allowed_ids:
            return qs.none()
        if student_field == "id":
            return qs.filter(id__in=allowed_ids)
        return qs.filter(**{f"{student_field}_id__in": allowed_ids})
    return qs
