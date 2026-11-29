from django.contrib import admin
from .models import (
    AcademicDeadline,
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
    HostelRoom,
    InventoryItem,
    LibraryBook,
    PayrollRecord,
    PortalAccount,
    School,
    SchoolClass,
    SchoolDocument,
    SchoolRole,
    Student,
    Teacher,
    TimetableEntry,
    TransportRoute,
)


@admin.register(School)
class SchoolAdmin(admin.ModelAdmin):
    list_display = ("name", "slug", "district", "academic_year", "current_term", "plan")
    search_fields = ("name", "slug", "email")


@admin.register(SchoolClass)
class SchoolClassAdmin(admin.ModelAdmin):
    list_display = ("school", "level_key", "name", "section", "capacity", "is_active")
    list_filter = ("school", "level_key", "is_active")


@admin.register(SchoolRole)
class SchoolRoleAdmin(admin.ModelAdmin):
    list_display = ("school", "name", "slug", "portal_type", "is_system")
    list_filter = ("school", "portal_type", "is_system")


@admin.register(PortalAccount)
class PortalAccountAdmin(admin.ModelAdmin):
    list_display = ("school", "full_name", "email", "portal_role", "status", "failed_attempts")
    list_filter = ("school", "portal_role", "status")
    search_fields = ("full_name", "email", "identifier_code")


@admin.register(AuditLog)
class AuditLogAdmin(admin.ModelAdmin):
    list_display = ("created_at", "school", "actor_name", "action", "entity_type", "entity_id")
    list_filter = ("school", "action", "entity_type")


@admin.register(Student)
class StudentAdmin(admin.ModelAdmin):
    list_display = ("school", "student_code", "first_name", "last_name", "grade_level", "section", "status", "is_archived")
    list_filter = ("school", "grade_level", "status", "is_archived")
    search_fields = ("student_code", "first_name", "last_name", "guardian_name")


@admin.register(Teacher)
class TeacherAdmin(admin.ModelAdmin):
    list_display = ("school", "employee_code", "first_name", "last_name", "staff_type", "department", "status")
    list_filter = ("school", "staff_type", "department", "status")
    search_fields = ("employee_code", "first_name", "last_name", "email")


@admin.register(Course)
class CourseAdmin(admin.ModelAdmin):
    list_display = ("school", "course_code", "title", "department", "grade_level", "teacher", "capacity")
    list_filter = ("school", "department", "grade_level")


@admin.register(FeeInvoice)
class FeeInvoiceAdmin(admin.ModelAdmin):
    list_display = ("school", "invoice_number", "student", "amount", "due_date", "status", "is_archived")
    list_filter = ("school", "status", "is_archived")


admin.site.register(
    [
        AcademicDeadline,
        Announcement,
        Attendance,
        Enrollment,
        Expense,
        FeeStructure,
        Grade,
        Homework,
        HostelRoom,
        InventoryItem,
        LibraryBook,
        PayrollRecord,
        SchoolDocument,
        TimetableEntry,
        TransportRoute,
    ]
)
