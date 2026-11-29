from django.urls import include, path
from rest_framework.routers import DefaultRouter

from .views import (
    AdmissionEnquiryViewSet,
    AnnouncementViewSet,
    CourseViewSet,
    ExpenseViewSet,
    FeeInvoiceViewSet,
    FeeStructureViewSet,
    GradeViewSet,
    HomeworkViewSet,
    HostelAllocationViewSet,
    HostelRoomViewSet,
    InventoryItemViewSet,
    LibraryBookViewSet,
    LibraryLoanViewSet,
    NotificationLogViewSet,
    PayrollRecordViewSet,
    PortalAccountViewSet,
    SchoolClassViewSet,
    SchoolDocumentViewSet,
    SchoolRoleViewSet,
    StudentViewSet,
    TeacherViewSet,
    TimetableViewSet,
    TransportAssignmentViewSet,
    TransportRouteViewSet,
    admin_backup,
    admin_restore,
    attendance_qr_scan,
    audit_logs_list,
    auth_me,
    global_search,
    login_portal,
    overview_api,
    register_school,
    request_password_reset,
    reset_password,
    school_levels,
    school_modules,
    security_public_key,
    security_rls_status,
)

router = DefaultRouter()
router.register("classes", SchoolClassViewSet, basename="school-class")
router.register("school/roles", SchoolRoleViewSet, basename="school-role")
router.register("school/users", PortalAccountViewSet, basename="school-user")
router.register("students", StudentViewSet, basename="student")
router.register("teachers", TeacherViewSet, basename="teacher")
router.register("courses", CourseViewSet, basename="course")
router.register("grades", GradeViewSet, basename="grade")
router.register("fee-structures", FeeStructureViewSet, basename="fee-structure")
router.register("invoices", FeeInvoiceViewSet, basename="invoice")
router.register("expenses", ExpenseViewSet, basename="expense")
router.register("payroll", PayrollRecordViewSet, basename="payroll")
router.register("enquiries", AdmissionEnquiryViewSet, basename="enquiry")
router.register("timetables", TimetableViewSet, basename="timetable")
router.register("homework", HomeworkViewSet, basename="homework")
router.register("library/books", LibraryBookViewSet, basename="library-book")
router.register("library/loans", LibraryLoanViewSet, basename="library-loan")
router.register("transport/routes", TransportRouteViewSet, basename="transport-route")
router.register("transport/assignments", TransportAssignmentViewSet, basename="transport-assignment")
router.register("hostel/rooms", HostelRoomViewSet, basename="hostel-room")
router.register("hostel/allocations", HostelAllocationViewSet, basename="hostel-allocation")
router.register("inventory", InventoryItemViewSet, basename="inventory")
router.register("announcements", AnnouncementViewSet, basename="announcement")
router.register("notifications-log", NotificationLogViewSet, basename="notification-log")
router.register("documents", SchoolDocumentViewSet, basename="document")

urlpatterns = [
    path("auth/register-school/", register_school, name="auth-register-school"),
    path("auth/login/", login_portal, name="auth-login"),
    path("auth/me/", auth_me, name="auth-me"),
    path("auth/request-reset/", request_password_reset, name="auth-request-reset"),
    path("auth/reset-password/", reset_password, name="auth-reset-password"),
    path("school/levels/", school_levels, name="school-levels"),
    path("school/modules/", school_modules, name="school-modules"),
    path("audit-logs/", audit_logs_list, name="audit-logs"),
    path("admin/backup/", admin_backup, name="admin-backup"),
    path("admin/restore/", admin_restore, name="admin-restore"),
    path("overview/", overview_api, name="overview"),
    path("search/", global_search, name="global-search"),
    path("attendance/scan/", attendance_qr_scan, name="attendance-scan"),
    path("security/public-key/", security_public_key, name="security-public-key"),
    path("security/status/", security_rls_status, name="security-rls-status"),
    path("", include(router.urls)),
]
