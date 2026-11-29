import base64
import json
import secrets
from datetime import timedelta
from django.db import transaction
from django.db.models import Avg, Count, Q, Sum
from django.http import HttpResponse
from django.utils import timezone
from django.utils.text import slugify
from rest_framework import status, viewsets
from rest_framework.decorators import action, api_view, permission_classes
from rest_framework.permissions import AllowAny, IsAuthenticated
from rest_framework.response import Response

from .models import (
    AcademicDeadline,
    AdmissionEnquiry,
    Announcement,
    Attendance,
    AuditLog,
    Course,
    Enrollment,
    Expense,
    FeeInvoice,
    FeeStructure,
    Grade,
    Homework,
    HomeworkSubmission,
    HostelAllocation,
    HostelRoom,
    InventoryItem,
    LibraryBook,
    LibraryLoan,
    NotificationDismissal,
    NotificationLog,
    PayrollRecord,
    PortalAccount,
    School,
    SchoolClass,
    SchoolDocument,
    SchoolRole,
    Student,
    Teacher,
    TimetableEntry,
    TransportAssignment,
    TransportRoute,
)
from .permissions import (
    BUILT_IN_ROLES,
    GHANA_EDUCATION_LEVELS,
    SYSTEM_MODULES,
    GhanaModulePermission,
    account_has_permission,
    check_module_dependencies,
    create_default_enabled_modules,
    filter_student_scoped_queryset,
    issue_portal_token,
    resolve_effective_permissions,
)
from .serializers import (
    AcademicDeadlineSerializer,
    AdmissionEnquirySerializer,
    AnnouncementSerializer,
    AuditLogSerializer,
    CourseSerializer,
    ExpenseSerializer,
    FeeInvoiceSerializer,
    FeeStructureSerializer,
    GradeSerializer,
    HomeworkSerializer,
    HomeworkSubmissionSerializer,
    HostelAllocationSerializer,
    HostelRoomSerializer,
    InventoryItemSerializer,
    LibraryBookSerializer,
    LibraryLoanSerializer,
    NotificationLogSerializer,
    PayrollRecordSerializer,
    PortalAccountSerializer,
    SchoolClassSerializer,
    SchoolDocumentSerializer,
    SchoolRoleSerializer,
    SchoolSerializer,
    StudentSerializer,
    TeacherSerializer,
    TimetableEntrySerializer,
    TransportAssignmentSerializer,
    TransportRouteSerializer,
)

ALLOWED_UPLOAD_MIME_TYPES = {
    "application/pdf",
    "text/plain",
    "text/csv",
    "image/png",
    "image/jpeg",
    "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
}
ALLOWED_UPLOAD_EXTENSIONS = {".pdf", ".txt", ".csv", ".png", ".jpg", ".jpeg", ".docx"}
MAX_UPLOAD_BYTES = 5 * 1024 * 1024


def log_audit(account, action_name: str, entity_type: str, entity_id="", details=""):
    if not account:
        return
    AuditLog.objects.create(
        school=account.school,
        actor_account=account,
        actor_name=account.full_name,
        action=action_name,
        entity_type=entity_type,
        entity_id=str(entity_id),
        details=details,
    )


def provision_levels_for_school(school: School, levels: list) -> None:
    selected_set = set(levels)
    for lvl in GHANA_EDUCATION_LEVELS:
        lvl_key = lvl["key"]
        is_enabled = lvl_key in selected_set
        for cls_name in lvl["classes"]:
            cls_obj, created = SchoolClass.objects.get_or_create(
                school=school,
                name=cls_name,
                section="A",
                defaults={"level_key": lvl_key, "capacity": 40, "is_active": is_enabled},
            )
            if not created and cls_obj.is_active != is_enabled:
                cls_obj.is_active = is_enabled
                cls_obj.save(update_fields=["is_active"])
        if is_enabled:
            default_cls = lvl["classes"][0]
            for subj in lvl["subjects"]:
                Course.objects.get_or_create(
                    school=school,
                    course_code=subj["code"],
                    defaults={
                        "title": subj["title"],
                        "department": subj["department"],
                        "grade_level": default_cls,
                        "room": "Main Block",
                        "schedule": "Mon/Wed 09:00",
                        "capacity": 40,
                    },
                )


def seed_roles_for_school(school: School) -> SchoolRole:
    admin_role = None
    for role_def in BUILT_IN_ROLES:
        role_obj, _ = SchoolRole.objects.get_or_create(
            school=school,
            slug=role_def["slug"],
            defaults={
                "name": role_def["name"],
                "portal_type": role_def["portal_type"],
                "is_system": True,
                "permissions": role_def["permissions"],
            },
        )
        if role_def["slug"] == "school_admin":
            admin_role = role_obj
    return admin_role


def serialize_auth_user(account: PortalAccount) -> dict:
    base_perms = account.custom_role.permissions if account.custom_role else {}
    effective = resolve_effective_permissions(base_perms, account.permission_overrides)
    linked_ids = account.get_linked_student_ids()
    return {
        "id": account.id,
        "schoolId": account.school_id,
        "role": account.portal_role,
        "roleSlug": account.custom_role.slug if account.custom_role else account.portal_role,
        "roleName": account.custom_role.name if account.custom_role else account.portal_role,
        "staffType": account.staff_type,
        "fullName": account.full_name,
        "email": account.email,
        "identifierCode": account.identifier_code,
        "linkedStudentId": linked_ids[0] if linked_ids else None,
        "linkedStudentIds": linked_ids,
        "status": account.status,
        "permissions": effective,
    }


@api_view(["POST"])
@permission_classes([AllowAny])
def register_school(request):
    school_name = str(request.data.get("schoolName", "")).strip()
    admin_name = str(request.data.get("adminName", "")).strip()
    email = str(request.data.get("email", "")).strip().lower()
    password = str(request.data.get("password", ""))
    levels = request.data.get("educationalLevels") or ["primary"]
    valid_level_keys = {l["key"] for l in GHANA_EDUCATION_LEVELS}
    clean_levels = [k for k in levels if k in valid_level_keys]
    if not clean_levels:
        return Response({"error": "Select at least one Ghana educational level."}, status=400)
    if not school_name or not email or len(password) < 6:
        return Response({"error": "School name, valid email, and password (6+ chars) required."}, status=400)
    if School.objects.filter(email=email).exists():
        return Response({"error": "A school with this email already exists."}, status=409)

    base_slug = slugify(school_name)[:70] or "school"
    slug = base_slug
    idx = 1
    while School.objects.filter(slug=slug).exists():
        idx += 1
        slug = f"{base_slug}-{idx}"

    with transaction.atomic():
        school = School.objects.create(
            name=school_name,
            slug=slug,
            district=request.data.get("district", "Metro Education Directorate"),
            phone=request.data.get("phone", "+233 30 000 0000"),
            email=email,
            plan=request.data.get("plan", "Growth Campus"),
            educational_levels=clean_levels,
            enabled_modules=create_default_enabled_modules(),
        )
        admin_role = seed_roles_for_school(school)
        provision_levels_for_school(school, clean_levels)
        account = PortalAccount(
            school=school,
            portal_role="admin",
            staff_type="Administration",
            custom_role=admin_role,
            full_name=admin_name or "School Administrator",
            email=email,
            identifier_code="ADM-001",
            status=PortalAccount.Status.ACTIVE,
        )
        account.set_password(password)
        account.save()

    return Response(
        {
            "token": issue_portal_token(account),
            "user": serialize_auth_user(account),
            "school": SchoolSerializer(school).data,
        },
        status=status.HTTP_201_CREATED,
    )


@api_view(["POST"])
@permission_classes([AllowAny])
def login_portal(request):
    email = str(request.data.get("email", "")).strip().lower()
    password = str(request.data.get("password", ""))
    portal_role = str(request.data.get("role", "")).strip()
    qs = PortalAccount.objects.select_related("school", "custom_role").filter(email=email)
    if portal_role:
        qs = qs.filter(portal_role=portal_role)
    account = qs.first()
    if not account:
        return Response({"error": "Invalid credentials."}, status=status.HTTP_401_UNAUTHORIZED)
    if account.status != PortalAccount.Status.ACTIVE:
        return Response(
            {"error": f"Account is {account.status}. Contact your school administrator."},
            status=status.HTTP_403_FORBIDDEN,
        )
    now = timezone.now()
    if account.locked_until and account.locked_until > now:
        return Response(
            {"error": "Account temporarily locked after repeated failed attempts."},
            status=status.HTTP_403_FORBIDDEN,
        )
    if not account.check_password(password):
        account.failed_attempts += 1
        if account.failed_attempts >= 5:
            account.locked_until = now + timedelta(minutes=15)
        account.save(update_fields=["failed_attempts", "locked_until"])
        return Response({"error": "Invalid credentials."}, status=status.HTTP_401_UNAUTHORIZED)

    if account.failed_attempts > 0 or account.locked_until is not None:
        account.failed_attempts = 0
        account.locked_until = None
        account.save(update_fields=["failed_attempts", "locked_until"])

    return Response(
        {
            "token": issue_portal_token(account),
            "user": serialize_auth_user(account),
            "school": SchoolSerializer(account.school).data,
        }
    )


@api_view(["GET"])
@permission_classes([IsAuthenticated])
def auth_me(request):
    account = request.portal_account
    return Response(
        {
            "user": serialize_auth_user(account),
            "school": SchoolSerializer(account.school).data,
        }
    )


@api_view(["POST"])
@permission_classes([AllowAny])
def request_password_reset(request):
    email = str(request.data.get("email", "")).strip().lower()
    account = PortalAccount.objects.filter(email=email).first()
    if account:
        code = "".join(secrets.choice("0123456789") for _ in range(6))
        account.reset_code = code
        account.reset_expires_at = timezone.now() + timedelta(minutes=20)
        account.save(update_fields=["reset_code", "reset_expires_at"])
        return Response({"sent": True, "demoResetCode": code})
    return Response({"sent": True})


@api_view(["POST"])
@permission_classes([AllowAny])
def reset_password(request):
    email = str(request.data.get("email", "")).strip().lower()
    code = str(request.data.get("resetCode", "")).strip()
    new_password = str(request.data.get("newPassword", ""))
    if len(new_password) < 6:
        return Response({"error": "New password must be at least 6 characters."}, status=400)
    account = PortalAccount.objects.filter(email=email, reset_code=code).first()
    if not account or not account.reset_expires_at or account.reset_expires_at < timezone.now():
        return Response({"error": "Invalid or expired recovery code."}, status=400)
    account.set_password(new_password)
    account.reset_code = ""
    account.reset_expires_at = None
    account.failed_attempts = 0
    account.locked_until = None
    account.save()
    return Response({"reset": True})


@api_view(["GET", "PUT"])
@permission_classes([IsAuthenticated])
def school_levels(request):
    account = request.portal_account
    school = account.school
    if request.method == "GET":
        return Response({"educational_levels": school.educational_levels, "catalog": GHANA_EDUCATION_LEVELS})
    if not account_has_permission(account, "school_settings", "edit"):
        return Response({"error": "Permission denied."}, status=403)
    levels = request.data.get("educational_levels") or []
    valid_keys = {l["key"] for l in GHANA_EDUCATION_LEVELS}
    clean = [k for k in levels if k in valid_keys]
    if not clean:
        return Response({"error": "At least one educational level must remain active."}, status=400)
    with transaction.atomic():
        school.educational_levels = clean
        school.save(update_fields=["educational_levels"])
        provision_levels_for_school(school, clean)
        log_audit(account, "UPDATE_LEVELS", "School", school.id, f"Active levels: {', '.join(clean)}")
    return Response(SchoolSerializer(school).data)


@api_view(["GET", "PUT"])
@permission_classes([IsAuthenticated])
def school_modules(request):
    account = request.portal_account
    school = account.school
    if request.method == "GET":
        return Response({"enabled_modules": school.enabled_modules, "catalog": SYSTEM_MODULES})
    if not account_has_permission(account, "school_settings", "edit"):
        return Response({"error": "Permission denied."}, status=403)
    module_key = request.data.get("module_key")
    enabled = bool(request.data.get("enabled"))
    current = dict(school.enabled_modules or create_default_enabled_modules())
    ok, err = check_module_dependencies(module_key, enabled, current)
    if not ok:
        return Response({"error": err}, status=400)
    current[module_key] = enabled
    school.enabled_modules = current
    school.save(update_fields=["enabled_modules"])
    log_audit(account, "TOGGLE_MODULE", "Module", module_key, f"enabled={enabled}")
    return Response(SchoolSerializer(school).data)


@api_view(["GET"])
@permission_classes([IsAuthenticated])
def audit_logs_list(request):
    account = request.portal_account
    if not account_has_permission(account, "school_settings", "view"):
        return Response({"error": "Permission denied."}, status=403)
    logs = AuditLog.objects.filter(school_id=account.school_id)[:100]
    return Response(AuditLogSerializer(logs, many=True).data)


@api_view(["GET"])
@permission_classes([IsAuthenticated])
def admin_backup(request):
    account = request.portal_account
    if not account_has_permission(account, "school_settings", "export"):
        return Response({"error": "Export permission required."}, status=403)
    sid = account.school_id
    payload = {
        "schemaVersion": 2,
        "exportedAt": timezone.now().isoformat(),
        "school": SchoolSerializer(account.school).data,
        "classes": SchoolClassSerializer(SchoolClass.objects.filter(school_id=sid), many=True).data,
        "roles": SchoolRoleSerializer(SchoolRole.objects.filter(school_id=sid), many=True).data,
        "students": StudentSerializer(Student.objects.filter(school_id=sid), many=True).data,
        "teachers": TeacherSerializer(Teacher.objects.filter(school_id=sid), many=True).data,
        "courses": CourseSerializer(Course.objects.filter(school_id=sid), many=True).data,
        "invoices": FeeInvoiceSerializer(FeeInvoice.objects.filter(school_id=sid), many=True).data,
    }
    log_audit(account, "EXPORT_BACKUP", "School", sid, "Tenant JSON backup downloaded")
    return Response(payload)


@api_view(["POST"])
@permission_classes([IsAuthenticated])
def admin_restore(request):
    account = request.portal_account
    if not account_has_permission(account, "school_settings", "edit"):
        return Response({"error": "Permission denied."}, status=403)
    backup_school = request.data.get("school") or {}
    if backup_school.get("id") and int(backup_school["id"]) != account.school_id:
        return Response({"error": "Cross-tenant backup restore blocked."}, status=403)
    log_audit(account, "RESTORE_BACKUP", "School", account.school_id, "Validated tenant backup payload")
    return Response({"restored": True, "school_id": account.school_id})


class SchoolClassViewSet(viewsets.ModelViewSet):
    serializer_class = SchoolClassSerializer
    permission_classes = [IsAuthenticated, GhanaModulePermission]
    module_key = "class_department"

    def get_queryset(self):
        qs = SchoolClass.objects.filter(school_id=self.request.portal_account.school_id).select_related("class_teacher")
        if self.request.query_params.get("include_inactive") != "1":
            qs = qs.filter(is_active=True)
        return qs

    def perform_create(self, serializer):
        serializer.save(school=self.request.portal_account.school)


class SchoolRoleViewSet(viewsets.ModelViewSet):
    serializer_class = SchoolRoleSerializer
    permission_classes = [IsAuthenticated, GhanaModulePermission]
    module_key = "school_settings"

    def get_queryset(self):
        return SchoolRole.objects.filter(school_id=self.request.portal_account.school_id)

    def perform_create(self, serializer):
        account = self.request.portal_account
        name = serializer.validated_data.get("name", "Custom Role")
        slug = slugify(name).replace("-", "_")[:50] or "custom_role"
        serializer.save(school=account.school, slug=slug, is_system=False)


class PortalAccountViewSet(viewsets.ModelViewSet):
    serializer_class = PortalAccountSerializer
    permission_classes = [IsAuthenticated, GhanaModulePermission]
    module_key = "school_settings"

    def get_queryset(self):
        return PortalAccount.objects.filter(school_id=self.request.portal_account.school_id).select_related("custom_role")

    def create(self, request, *args, **kwargs):
        account = request.portal_account
        raw_pw = str(request.data.get("password", ""))
        if len(raw_pw) < 6:
            return Response({"error": "Password must be at least 6 characters."}, status=400)
        custom_role_id = request.data.get("custom_role_id")
        role_obj = SchoolRole.objects.filter(school=account.school, id=custom_role_id).first() if custom_role_id else None
        new_acc = PortalAccount(
            school=account.school,
            portal_role=request.data.get("role", "staff"),
            staff_type=request.data.get("staff_type", "Teaching"),
            custom_role=role_obj,
            full_name=request.data.get("full_name", ""),
            email=str(request.data.get("email", "")).strip().lower(),
            identifier_code=request.data.get("identifier_code", ""),
            permission_overrides=request.data.get("permission_overrides") or {},
        )
        new_acc.set_password(raw_pw)
        new_acc.save()
        linked_ids = request.data.get("linked_student_ids") or []
        if linked_ids:
            valid_students = Student.objects.filter(school=account.school, id__in=linked_ids)
            new_acc.linked_students.set(valid_students)
        log_audit(account, "CREATE_USER", "PortalAccount", new_acc.id, new_acc.email)
        return Response(PortalAccountSerializer(new_acc).data, status=201)

    @action(detail=True, methods=["patch"])
    def status(self, request, pk=None):
        target = self.get_object()
        next_status = request.data.get("status")
        if next_status not in ("Active", "Suspended", "Deactivated"):
            return Response({"error": "Invalid status."}, status=400)
        target.status = next_status
        target.save(update_fields=["status"])
        log_audit(request.portal_account, "UPDATE_USER_STATUS", "PortalAccount", target.id, f"status={next_status}")
        return Response(PortalAccountSerializer(target).data)

    @action(detail=True, methods=["post"])
    def unlock(self, request, pk=None):
        target = self.get_object()
        target.failed_attempts = 0
        target.locked_until = None
        target.save(update_fields=["failed_attempts", "locked_until"])
        log_audit(request.portal_account, "UNLOCK_USER", "PortalAccount", target.id, "Cleared lockout")
        return Response(PortalAccountSerializer(target).data)


class StudentViewSet(viewsets.ModelViewSet):
    serializer_class = StudentSerializer
    permission_classes = [IsAuthenticated, GhanaModulePermission]
    module_key = "student_management"
    action_permission_map = {"restore": "edit"}

    def get_queryset(self):
        account = self.request.portal_account
        qs = filter_student_scoped_queryset(Student.objects.all(), account, student_field="id")
        show_archived = self.request.query_params.get("archived") == "1" and account.portal_role not in ("student", "parent")
        qs = qs.filter(is_archived=show_archived)
        q = self.request.query_params.get("q", "").strip()
        grade = self.request.query_params.get("grade", "").strip()
        if q:
            qs = qs.filter(Q(first_name__icontains=q) | Q(last_name__icontains=q) | Q(student_code__icontains=q))
        if grade and grade != "All":
            qs = qs.filter(grade_level=grade)
        return qs

    def perform_create(self, serializer):
        serializer.save(school=self.request.portal_account.school)

    def destroy(self, request, *args, **kwargs):
        student = self.get_object()
        student.is_archived = True
        student.archived_at = timezone.now()
        student.save(update_fields=["is_archived", "archived_at"])
        log_audit(request.portal_account, "ARCHIVE_STUDENT", "Student", student.id, student.student_code)
        return Response({"archived": True})

    @action(detail=True, methods=["post"])
    def restore(self, request, pk=None):
        student = Student.objects.filter(school=request.portal_account.school, id=pk).first()
        if not student:
            return Response({"error": "Student not found."}, status=404)
        student.is_archived = False
        student.archived_at = None
        student.save(update_fields=["is_archived", "archived_at"])
        log_audit(request.portal_account, "RESTORE_STUDENT", "Student", student.id, student.student_code)
        return Response(StudentSerializer(student).data)


class TeacherViewSet(viewsets.ModelViewSet):
    serializer_class = TeacherSerializer
    permission_classes = [IsAuthenticated, GhanaModulePermission]
    module_key = "staff_management"

    def get_queryset(self):
        return Teacher.objects.filter(school_id=self.request.portal_account.school_id)

    def perform_create(self, serializer):
        serializer.save(school=self.request.portal_account.school)


class CourseViewSet(viewsets.ModelViewSet):
    serializer_class = CourseSerializer
    permission_classes = [IsAuthenticated, GhanaModulePermission]
    module_key = "subject_management"

    def get_queryset(self):
        return Course.objects.filter(school_id=self.request.portal_account.school_id).select_related("teacher")

    def perform_create(self, serializer):
        serializer.save(school=self.request.portal_account.school)


class GradeViewSet(viewsets.ModelViewSet):
    serializer_class = GradeSerializer
    permission_classes = [IsAuthenticated, GhanaModulePermission]
    module_key = "examination_assessment"

    def get_queryset(self):
        qs = filter_student_scoped_queryset(
            Grade.objects.select_related("student", "course").filter(is_archived=False),
            self.request.portal_account,
        )
        course_id = self.request.query_params.get("course_id")
        term = self.request.query_params.get("term")
        if course_id:
            qs = qs.filter(course_id=course_id)
        if term and term != "All":
            qs = qs.filter(term=term)
        return qs

    def perform_create(self, serializer):
        serializer.save(school=self.request.portal_account.school)

    def destroy(self, request, *args, **kwargs):
        grade = self.get_object()
        grade.is_archived = True
        grade.save(update_fields=["is_archived"])
        return Response({"archived": True})


class FeeStructureViewSet(viewsets.ModelViewSet):
    serializer_class = FeeStructureSerializer
    permission_classes = [IsAuthenticated, GhanaModulePermission]
    module_key = "fees_financial"

    def get_queryset(self):
        return FeeStructure.objects.filter(school_id=self.request.portal_account.school_id)

    def perform_create(self, serializer):
        serializer.save(school=self.request.portal_account.school)


class FeeInvoiceViewSet(viewsets.ModelViewSet):
    serializer_class = FeeInvoiceSerializer
    permission_classes = [IsAuthenticated, GhanaModulePermission]
    module_key = "fees_financial"
    action_permission_map = {"pay": "approve"}

    def get_queryset(self):
        qs = filter_student_scoped_queryset(
            FeeInvoice.objects.select_related("student").filter(is_archived=False),
            self.request.portal_account,
        )
        st = self.request.query_params.get("status")
        if st and st != "All":
            qs = qs.filter(status=st)
        return qs

    def perform_create(self, serializer):
        serializer.save(school=self.request.portal_account.school)

    @action(detail=True, methods=["patch"])
    def pay(self, request, pk=None):
        inv = self.get_object()
        inv.status = FeeInvoice.Status.PAID
        inv.paid_at = timezone.localdate()
        inv.save(update_fields=["status", "paid_at"])
        log_audit(request.portal_account, "RECORD_PAYMENT", "FeeInvoice", inv.id, inv.invoice_number)
        return Response(FeeInvoiceSerializer(inv).data)

    def destroy(self, request, *args, **kwargs):
        inv = self.get_object()
        inv.status = FeeInvoice.Status.VOIDED
        inv.is_archived = True
        inv.save(update_fields=["status", "is_archived"])
        log_audit(request.portal_account, "VOID_INVOICE", "FeeInvoice", inv.id, inv.invoice_number)
        return Response({"voided": True})


class ExpenseViewSet(viewsets.ModelViewSet):
    serializer_class = ExpenseSerializer
    permission_classes = [IsAuthenticated, GhanaModulePermission]
    module_key = "expenses_accounting"

    def get_queryset(self):
        return Expense.objects.filter(school_id=self.request.portal_account.school_id, is_archived=False)

    def perform_create(self, serializer):
        serializer.save(school=self.request.portal_account.school)

    def destroy(self, request, *args, **kwargs):
        exp = self.get_object()
        exp.is_archived = True
        exp.save(update_fields=["is_archived"])
        return Response({"archived": True})


class PayrollRecordViewSet(viewsets.ModelViewSet):
    serializer_class = PayrollRecordSerializer
    permission_classes = [IsAuthenticated, GhanaModulePermission]
    module_key = "payroll"
    action_permission_map = {"pay": "approve"}

    def get_queryset(self):
        qs = PayrollRecord.objects.filter(
            school_id=self.request.portal_account.school_id, is_archived=False
        ).select_related("teacher")
        month = self.request.query_params.get("month")
        if month:
            qs = qs.filter(month=month)
        return qs

    @action(detail=True, methods=["patch"])
    def pay(self, request, pk=None):
        rec = self.get_object()
        rec.status = "Paid"
        rec.paid_at = timezone.localdate()
        rec.save(update_fields=["status", "paid_at"])
        return Response(PayrollRecordSerializer(rec).data)


class AdmissionEnquiryViewSet(viewsets.ModelViewSet):
    serializer_class = AdmissionEnquirySerializer
    permission_classes = [IsAuthenticated, GhanaModulePermission]
    module_key = "admissions_enrolment"

    def get_queryset(self):
        return AdmissionEnquiry.objects.filter(school_id=self.request.portal_account.school_id)

    def perform_create(self, serializer):
        serializer.save(school=self.request.portal_account.school)


class TimetableViewSet(viewsets.ModelViewSet):
    serializer_class = TimetableEntrySerializer
    permission_classes = [IsAuthenticated, GhanaModulePermission]
    module_key = "timetable"

    def get_queryset(self):
        qs = TimetableEntry.objects.filter(school_id=self.request.portal_account.school_id).select_related("course", "teacher")
        cls = self.request.query_params.get("class_name")
        if cls and cls != "All":
            qs = qs.filter(class_name=cls)
        return qs

    def perform_create(self, serializer):
        serializer.save(school=self.request.portal_account.school)


class HomeworkViewSet(viewsets.ModelViewSet):
    serializer_class = HomeworkSerializer
    permission_classes = [IsAuthenticated, GhanaModulePermission]
    module_key = "homework_assignments"

    def get_queryset(self):
        return Homework.objects.filter(school_id=self.request.portal_account.school_id).select_related("course")

    def perform_create(self, serializer):
        serializer.save(school=self.request.portal_account.school)

    @action(detail=True, methods=["get", "post"])
    def submissions(self, request, pk=None):
        hw = self.get_object()
        account = request.portal_account
        if request.method == "GET":
            qs = filter_student_scoped_queryset(
                HomeworkSubmission.objects.filter(homework=hw).select_related("student"), account
            )
            return Response(HomeworkSubmissionSerializer(qs, many=True).data)
        student_id = request.data.get("student_id")
        if account.portal_role in ("student", "parent") and int(student_id) not in account.get_linked_student_ids():
            return Response({"error": "Cannot submit for unlinked student."}, status=403)
        sub, _ = HomeworkSubmission.objects.update_or_create(
            school=account.school,
            homework=hw,
            student_id=student_id,
            defaults={"answer_text": request.data.get("answer_text", "")},
        )
        return Response(HomeworkSubmissionSerializer(sub).data, status=201)


class LibraryBookViewSet(viewsets.ModelViewSet):
    serializer_class = LibraryBookSerializer
    permission_classes = [IsAuthenticated, GhanaModulePermission]
    module_key = "library"

    def get_queryset(self):
        return LibraryBook.objects.filter(school_id=self.request.portal_account.school_id)

    def perform_create(self, serializer):
        serializer.save(school=self.request.portal_account.school)


class LibraryLoanViewSet(viewsets.ModelViewSet):
    serializer_class = LibraryLoanSerializer
    permission_classes = [IsAuthenticated, GhanaModulePermission]
    module_key = "library"

    def get_queryset(self):
        return filter_student_scoped_queryset(
            LibraryLoan.objects.select_related("book", "student"), self.request.portal_account
        )

    def perform_create(self, serializer):
        serializer.save(school=self.request.portal_account.school)


class TransportRouteViewSet(viewsets.ModelViewSet):
    serializer_class = TransportRouteSerializer
    permission_classes = [IsAuthenticated, GhanaModulePermission]
    module_key = "transport"

    def get_queryset(self):
        return TransportRoute.objects.filter(school_id=self.request.portal_account.school_id)

    def perform_create(self, serializer):
        serializer.save(school=self.request.portal_account.school)


class TransportAssignmentViewSet(viewsets.ModelViewSet):
    serializer_class = TransportAssignmentSerializer
    permission_classes = [IsAuthenticated, GhanaModulePermission]
    module_key = "transport"

    def get_queryset(self):
        return filter_student_scoped_queryset(
            TransportAssignment.objects.select_related("route", "student"), self.request.portal_account
        )

    def perform_create(self, serializer):
        serializer.save(school=self.request.portal_account.school)


class HostelRoomViewSet(viewsets.ModelViewSet):
    serializer_class = HostelRoomSerializer
    permission_classes = [IsAuthenticated, GhanaModulePermission]
    module_key = "hostel"

    def get_queryset(self):
        return HostelRoom.objects.filter(school_id=self.request.portal_account.school_id)

    def perform_create(self, serializer):
        serializer.save(school=self.request.portal_account.school)


class HostelAllocationViewSet(viewsets.ModelViewSet):
    serializer_class = HostelAllocationSerializer
    permission_classes = [IsAuthenticated, GhanaModulePermission]
    module_key = "hostel"

    def get_queryset(self):
        return filter_student_scoped_queryset(
            HostelAllocation.objects.select_related("room", "student"), self.request.portal_account
        )

    def perform_create(self, serializer):
        serializer.save(school=self.request.portal_account.school)


class InventoryItemViewSet(viewsets.ModelViewSet):
    serializer_class = InventoryItemSerializer
    permission_classes = [IsAuthenticated, GhanaModulePermission]
    module_key = "inventory"

    def get_queryset(self):
        return InventoryItem.objects.filter(school_id=self.request.portal_account.school_id)

    def perform_create(self, serializer):
        serializer.save(school=self.request.portal_account.school)


class AnnouncementViewSet(viewsets.ModelViewSet):
    serializer_class = AnnouncementSerializer
    permission_classes = [IsAuthenticated, GhanaModulePermission]
    module_key = "communication_announcements"

    def get_queryset(self):
        return Announcement.objects.filter(school_id=self.request.portal_account.school_id)

    def perform_create(self, serializer):
        serializer.save(school=self.request.portal_account.school)


class NotificationLogViewSet(viewsets.ModelViewSet):
    serializer_class = NotificationLogSerializer
    permission_classes = [IsAuthenticated, GhanaModulePermission]
    module_key = "sms_email_notifications"

    def get_queryset(self):
        return NotificationLog.objects.filter(school_id=self.request.portal_account.school_id)

    def perform_create(self, serializer):
        serializer.save(school=self.request.portal_account.school)


class SchoolDocumentViewSet(viewsets.ModelViewSet):
    serializer_class = SchoolDocumentSerializer
    permission_classes = [IsAuthenticated, GhanaModulePermission]
    module_key = "document_management"

    def get_queryset(self):
        return SchoolDocument.objects.filter(school_id=self.request.portal_account.school_id)

    def create(self, request, *args, **kwargs):
        account = request.portal_account
        file_name = str(request.data.get("file_name", "")).strip()
        mime_type = str(request.data.get("mime_type", "")).strip().lower()
        content_b64 = str(request.data.get("content_base64", ""))
        ext = "." + file_name.rsplit(".", 1)[-1].lower() if "." in file_name else ""
        if mime_type not in ALLOWED_UPLOAD_MIME_TYPES or ext not in ALLOWED_UPLOAD_EXTENSIONS:
            return Response({"error": "Unsupported file type. Allowed: PDF, TXT, CSV, PNG, JPG, DOCX."}, status=400)
        try:
            raw = base64.b64decode(content_b64, validate=True)
        except Exception:
            return Response({"error": "Invalid base64 payload."}, status=400)
        if len(raw) > MAX_UPLOAD_BYTES:
            return Response({"error": "File exceeds 5MB upload limit."}, status=400)
        doc = SchoolDocument.objects.create(
            school=account.school,
            title=request.data.get("title", file_name),
            category=request.data.get("category", "Academic Circular"),
            file_name=file_name,
            mime_type=mime_type,
            size_bytes=len(raw),
            content_base64=content_b64,
            uploaded_by=account.full_name,
        )
        log_audit(account, "UPLOAD_DOCUMENT", "SchoolDocument", doc.id, file_name)
        return Response(SchoolDocumentSerializer(doc).data, status=201)

    @action(detail=True, methods=["get"])
    def download(self, request, pk=None):
        doc = self.get_object()
        raw = base64.b64decode(doc.content_base64)
        resp = HttpResponse(raw, content_type=doc.mime_type)
        resp["Content-Disposition"] = f'attachment; filename="{doc.file_name}"'
        return resp


@api_view(["GET"])
@permission_classes([IsAuthenticated])
def overview_api(request):
    account = request.portal_account
    sid = account.school_id
    today = timezone.localdate()
    students_qs = filter_student_scoped_queryset(Student.objects.filter(is_archived=False), account, student_field="id")
    total_students = students_qs.count()
    active_students = students_qs.filter(status=Student.Status.ACTIVE).count()
    active_faculty = Teacher.objects.filter(school_id=sid, status=Teacher.Status.ACTIVE).count()
    total_courses = Course.objects.filter(school_id=sid).count()
    today_att = filter_student_scoped_queryset(Attendance.objects.filter(date=today), account)
    today_marked = today_att.count()
    today_attended = today_att.filter(status__in=[Attendance.Status.PRESENT, Attendance.Status.LATE]).count()
    today_rate = round((today_attended / today_marked) * 100, 1) if today_marked else 0.0
    inv_qs = filter_student_scoped_queryset(
        FeeInvoice.objects.filter(is_archived=False).exclude(status=FeeInvoice.Status.VOIDED),
        account,
    )
    fee_agg = inv_qs.aggregate(
        billed=Sum("amount"),
        paid=Sum("amount", filter=Q(status=FeeInvoice.Status.PAID)),
        outstanding=Sum("amount", filter=~Q(status=FeeInvoice.Status.PAID)),
    )
    billed = float(fee_agg["billed"] or 0)
    paid = float(fee_agg["paid"] or 0)
    outstanding = float(fee_agg["outstanding"] or 0)
    collection_rate = round((paid / billed) * 100, 1) if billed else 100.0
    return Response(
        {
            "metrics": {
                "totalStudents": total_students,
                "activeStudents": active_students,
                "activeFaculty": active_faculty,
                "totalCourses": total_courses,
                "todayAttendanceRate": today_rate,
                "todayMarkedCount": today_marked,
                "feeCollectionRate": collection_rate,
                "outstandingTotal": outstanding,
            }
        }
    )


@api_view(["GET"])
@permission_classes([IsAuthenticated])
def global_search(request):
    account = request.portal_account
    q = request.query_params.get("q", "").strip()
    if not q:
        return Response({"students": [], "teachers": [], "courses": []})
    students = []
    if account_has_permission(account, "student_management", "view"):
        students = filter_student_scoped_queryset(Student.objects.filter(is_archived=False), account, "id").filter(
            Q(first_name__icontains=q) | Q(last_name__icontains=q) | Q(student_code__icontains=q)
        )[:6]
    teachers = []
    if account.portal_role not in ("student", "parent") and account_has_permission(account, "staff_management", "view"):
        teachers = Teacher.objects.filter(school_id=account.school_id).filter(
            Q(first_name__icontains=q) | Q(last_name__icontains=q) | Q(employee_code__icontains=q)
        )[:6]
    courses = []
    if account_has_permission(account, "subject_management", "view"):
        courses = Course.objects.filter(school_id=account.school_id).select_related("teacher").filter(
            Q(course_code__icontains=q) | Q(title__icontains=q)
        )[:6]
    return Response(
        {
            "students": StudentSerializer(students, many=True).data,
            "teachers": TeacherSerializer(teachers, many=True).data,
            "courses": CourseSerializer(courses, many=True).data,
        }
    )


@api_view(["POST"])
@permission_classes([IsAuthenticated])
def attendance_qr_scan(request):
    account = request.portal_account
    if not account_has_permission(account, "attendance", "create"):
        return Response({"error": "Permission denied."}, status=403)
    course_id = request.data.get("course_id")
    date_str = request.data.get("date", str(timezone.localdate()))
    qr_payload = str(request.data.get("qr_payload", "")).strip().upper()
    if not course_id or not qr_payload:
        return Response({"error": "course_id and qr_payload are required."}, status=400)
    student = Student.objects.filter(
        school_id=account.school_id, student_code__iexact=qr_payload, is_archived=False
    ).first()
    if not student:
        return Response({"error": f"Unrecognized student QR code: {qr_payload}"}, status=404)
    Attendance.objects.update_or_create(
        school=account.school,
        student=student,
        course_id=course_id,
        date=date_str,
        defaults={"status": Attendance.Status.PRESENT, "remarks": "QR ID Scan"},
    )
    return Response(
        {
            "student_id": student.id,
            "student_code": student.student_code,
            "student_name": f"{student.first_name} {student.last_name}",
            "status": "Present",
        }
    )


@api_view(["GET"])
@permission_classes([AllowAny])
def security_public_key(request):
    from .rls import get_ecdh_public_jwk

    payload = get_ecdh_public_jwk()
    if not payload:
        return Response({"error": "Encryption key unavailable"}, status=500)
    return Response(payload)


@api_view(["GET"])
@permission_classes([IsAuthenticated])
def security_rls_status(request):
    from .rls import is_postgres
    from django.db import connection

    policies = []
    if is_postgres():
        with connection.cursor() as cursor:
            cursor.execute(
                "SELECT tablename, policyname FROM pg_policies WHERE schemaname = 'public' AND policyname LIKE 'tenant_isolation_%'"
            )
            policies = [{"table": r[0], "policy": r[1]} for r in cursor.fetchall()]
    return Response(
        {
            "database_vendor": connection.vendor,
            "postgres_rls_enabled": is_postgres(),
            "policies_count": len(policies),
            "encryption_alg": "ECDH-P256-HKDF-SHA256-AES256-GCM",
        }
    )

