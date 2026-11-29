from rest_framework import serializers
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
    NotificationLog,
    PayrollRecord,
    PortalAccount,
    School,
    SchoolClass,
    SchoolDocument,
    SchoolRole,
    Student,
    Teacher,
    TerminalReportMeta,
    TimetableEntry,
    TransportAssignment,
    TransportRoute,
)


class SchoolSerializer(serializers.ModelSerializer):
    class Meta:
        model = School
        fields = "__all__"


class SchoolClassSerializer(serializers.ModelSerializer):
    teacher_name = serializers.SerializerMethodField()

    class Meta:
        model = SchoolClass
        fields = "__all__"
        read_only_fields = ("school",)

    def get_teacher_name(self, obj: SchoolClass) -> str:
        if obj.class_teacher:
            return f"{obj.class_teacher.first_name} {obj.class_teacher.last_name}"
        return ""


class SchoolRoleSerializer(serializers.ModelSerializer):
    class Meta:
        model = SchoolRole
        fields = "__all__"
        read_only_fields = ("school",)


class PortalAccountSerializer(serializers.ModelSerializer):
    role_name = serializers.CharField(source="custom_role.name", read_only=True)
    linked_student_ids = serializers.SerializerMethodField()

    class Meta:
        model = PortalAccount
        fields = (
            "id",
            "school",
            "portal_role",
            "staff_type",
            "custom_role",
            "role_name",
            "full_name",
            "email",
            "identifier_code",
            "status",
            "failed_attempts",
            "locked_until",
            "permission_overrides",
            "linked_student_ids",
            "created_at",
        )
        read_only_fields = ("school", "failed_attempts", "locked_until", "created_at")

    def get_linked_student_ids(self, obj: PortalAccount):
        return obj.get_linked_student_ids()


class AuditLogSerializer(serializers.ModelSerializer):
    class Meta:
        model = AuditLog
        fields = "__all__"


class TeacherSerializer(serializers.ModelSerializer):
    courses_count = serializers.IntegerField(source="courses.count", read_only=True)

    class Meta:
        model = Teacher
        fields = "__all__"
        read_only_fields = ("school",)


class StudentSerializer(serializers.ModelSerializer):
    enrolled_courses_count = serializers.IntegerField(source="enrollments.count", read_only=True)

    class Meta:
        model = Student
        fields = "__all__"
        read_only_fields = ("school", "is_archived", "archived_at")


class CourseSerializer(serializers.ModelSerializer):
    teacher_name = serializers.SerializerMethodField()
    enrolled_count = serializers.IntegerField(source="enrollments.count", read_only=True)

    class Meta:
        model = Course
        fields = "__all__"
        read_only_fields = ("school",)

    def get_teacher_name(self, obj: Course) -> str:
        if obj.teacher:
            return f"{obj.teacher.first_name} {obj.teacher.last_name}"
        return "Unassigned"


class EnrollmentSerializer(serializers.ModelSerializer):
    class Meta:
        model = Enrollment
        fields = "__all__"
        read_only_fields = ("school",)


class AttendanceSerializer(serializers.ModelSerializer):
    student_code = serializers.CharField(source="student.student_code", read_only=True)
    first_name = serializers.CharField(source="student.first_name", read_only=True)
    last_name = serializers.CharField(source="student.last_name", read_only=True)

    class Meta:
        model = Attendance
        fields = "__all__"
        read_only_fields = ("school",)


class GradeSerializer(serializers.ModelSerializer):
    student_code = serializers.CharField(source="student.student_code", read_only=True)
    student_name = serializers.SerializerMethodField()
    course_code = serializers.CharField(source="course.course_code", read_only=True)
    course_title = serializers.CharField(source="course.title", read_only=True)

    class Meta:
        model = Grade
        fields = "__all__"
        read_only_fields = ("school", "letter_grade", "is_archived")

    def get_student_name(self, obj: Grade) -> str:
        return f"{obj.student.first_name} {obj.student.last_name}"


class TerminalReportMetaSerializer(serializers.ModelSerializer):
    class Meta:
        model = TerminalReportMeta
        fields = "__all__"
        read_only_fields = ("school",)


class FeeStructureSerializer(serializers.ModelSerializer):
    class Meta:
        model = FeeStructure
        fields = "__all__"
        read_only_fields = ("school",)


class FeeInvoiceSerializer(serializers.ModelSerializer):
    student_code = serializers.CharField(source="student.student_code", read_only=True)
    student_name = serializers.SerializerMethodField()
    grade_level = serializers.CharField(source="student.grade_level", read_only=True)

    class Meta:
        model = FeeInvoice
        fields = "__all__"
        read_only_fields = ("school", "is_archived")

    def get_student_name(self, obj: FeeInvoice) -> str:
        return f"{obj.student.first_name} {obj.student.last_name}"


class ExpenseSerializer(serializers.ModelSerializer):
    class Meta:
        model = Expense
        fields = "__all__"
        read_only_fields = ("school", "is_archived")


class PayrollRecordSerializer(serializers.ModelSerializer):
    staff_name = serializers.SerializerMethodField()
    employee_code = serializers.CharField(source="teacher.employee_code", read_only=True)
    staff_type = serializers.CharField(source="teacher.staff_type", read_only=True)
    designation = serializers.CharField(source="teacher.designation", read_only=True)

    class Meta:
        model = PayrollRecord
        fields = "__all__"
        read_only_fields = ("school", "is_archived")

    def get_staff_name(self, obj: PayrollRecord) -> str:
        return f"{obj.teacher.first_name} {obj.teacher.last_name}"


class AdmissionEnquirySerializer(serializers.ModelSerializer):
    class Meta:
        model = AdmissionEnquiry
        fields = "__all__"
        read_only_fields = ("school",)


class AcademicDeadlineSerializer(serializers.ModelSerializer):
    class Meta:
        model = AcademicDeadline
        fields = "__all__"
        read_only_fields = ("school",)


class TimetableEntrySerializer(serializers.ModelSerializer):
    course_title = serializers.CharField(source="course.title", read_only=True)
    teacher_name = serializers.SerializerMethodField()

    class Meta:
        model = TimetableEntry
        fields = "__all__"
        read_only_fields = ("school",)

    def get_teacher_name(self, obj: TimetableEntry) -> str:
        if obj.teacher:
            return f"{obj.teacher.first_name} {obj.teacher.last_name}"
        return ""


class HomeworkSerializer(serializers.ModelSerializer):
    course_title = serializers.CharField(source="course.title", read_only=True)

    class Meta:
        model = Homework
        fields = "__all__"
        read_only_fields = ("school",)


class HomeworkSubmissionSerializer(serializers.ModelSerializer):
    student_name = serializers.SerializerMethodField()
    student_code = serializers.CharField(source="student.student_code", read_only=True)

    class Meta:
        model = HomeworkSubmission
        fields = "__all__"
        read_only_fields = ("school",)

    def get_student_name(self, obj: HomeworkSubmission) -> str:
        return f"{obj.student.first_name} {obj.student.last_name}"


class LibraryBookSerializer(serializers.ModelSerializer):
    class Meta:
        model = LibraryBook
        fields = "__all__"
        read_only_fields = ("school",)


class LibraryLoanSerializer(serializers.ModelSerializer):
    book_title = serializers.CharField(source="book.title", read_only=True)
    student_name = serializers.SerializerMethodField()
    student_code = serializers.CharField(source="student.student_code", read_only=True)

    class Meta:
        model = LibraryLoan
        fields = "__all__"
        read_only_fields = ("school",)

    def get_student_name(self, obj: LibraryLoan) -> str:
        return f"{obj.student.first_name} {obj.student.last_name}"


class TransportRouteSerializer(serializers.ModelSerializer):
    class Meta:
        model = TransportRoute
        fields = "__all__"
        read_only_fields = ("school",)


class TransportAssignmentSerializer(serializers.ModelSerializer):
    route_name = serializers.CharField(source="route.route_name", read_only=True)
    student_name = serializers.SerializerMethodField()

    class Meta:
        model = TransportAssignment
        fields = "__all__"
        read_only_fields = ("school",)

    def get_student_name(self, obj: TransportAssignment) -> str:
        return f"{obj.student.first_name} {obj.student.last_name}"


class HostelRoomSerializer(serializers.ModelSerializer):
    class Meta:
        model = HostelRoom
        fields = "__all__"
        read_only_fields = ("school",)


class HostelAllocationSerializer(serializers.ModelSerializer):
    hostel_name = serializers.CharField(source="room.hostel_name", read_only=True)
    room_number = serializers.CharField(source="room.room_number", read_only=True)
    student_name = serializers.SerializerMethodField()

    class Meta:
        model = HostelAllocation
        fields = "__all__"
        read_only_fields = ("school",)

    def get_student_name(self, obj: HostelAllocation) -> str:
        return f"{obj.student.first_name} {obj.student.last_name}"


class InventoryItemSerializer(serializers.ModelSerializer):
    class Meta:
        model = InventoryItem
        fields = "__all__"
        read_only_fields = ("school",)


class AnnouncementSerializer(serializers.ModelSerializer):
    class Meta:
        model = Announcement
        fields = "__all__"
        read_only_fields = ("school",)


class NotificationLogSerializer(serializers.ModelSerializer):
    class Meta:
        model = NotificationLog
        fields = "__all__"
        read_only_fields = ("school",)


class SchoolDocumentSerializer(serializers.ModelSerializer):
    class Meta:
        model = SchoolDocument
        fields = (
            "id",
            "school",
            "title",
            "category",
            "file_name",
            "mime_type",
            "size_bytes",
            "uploaded_by",
            "uploaded_at",
        )
        read_only_fields = ("school", "uploaded_by", "uploaded_at")
