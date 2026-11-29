from django.contrib.auth.hashers import check_password, make_password
from django.db import models
from django.utils import timezone
from .permissions import create_default_enabled_modules


def compute_ghana_remarks(total_score: float) -> str:
    if total_score >= 80:
        return "Excellent"
    if total_score >= 70:
        return "Very Good"
    if total_score >= 60:
        return "Good"
    if total_score >= 50:
        return "Credit"
    if total_score >= 40:
        return "Pass"
    return "Weak"


def compute_letter_grade(score: float, max_score: float) -> str:
    pct = (score / max_score) * 100 if max_score > 0 else 0
    if pct >= 80:
        return "A"
    if pct >= 70:
        return "B+"
    if pct >= 60:
        return "B"
    if pct >= 50:
        return "C"
    if pct >= 40:
        return "D"
    return "F"


class School(models.Model):
    name = models.CharField(max_length=160)
    slug = models.SlugField(max_length=100, unique=True)
    district = models.CharField(max_length=120, default="Metro Education Directorate")
    phone = models.CharField(max_length=40, default="+233 30 000 0000")
    email = models.EmailField(unique=True)
    address = models.CharField(max_length=255, blank=True, default="")
    academic_year = models.CharField(max_length=24, default="2025/2026")
    current_term = models.CharField(max_length=24, default="Term 2")
    reopening_date = models.CharField(max_length=80, default="Tuesday, 21st April, 2026")
    plan = models.CharField(max_length=40, default="Growth Campus")
    educational_levels = models.JSONField(default=list)
    enabled_modules = models.JSONField(default=create_default_enabled_modules)
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        db_table = "schools"
        ordering = ["name"]

    def __str__(self) -> str:
        return self.name


class SchoolClass(models.Model):
    school = models.ForeignKey(School, on_delete=models.CASCADE, related_name="classes")
    level_key = models.CharField(max_length=32)
    name = models.CharField(max_length=60)
    section = models.CharField(max_length=10, default="A")
    capacity = models.PositiveIntegerField(default=40)
    class_teacher = models.ForeignKey(
        "Teacher", on_delete=models.SET_NULL, null=True, blank=True, related_name="homeroom_classes"
    )
    is_active = models.BooleanField(default=True)

    class Meta:
        db_table = "school_classes"
        unique_together = ("school", "name", "section")
        ordering = ["level_key", "name", "section"]


class SchoolRole(models.Model):
    school = models.ForeignKey(School, on_delete=models.CASCADE, related_name="roles")
    slug = models.CharField(max_length=64)
    name = models.CharField(max_length=100)
    portal_type = models.CharField(max_length=20, default="staff")
    is_system = models.BooleanField(default=False)
    permissions = models.JSONField(default=dict)

    class Meta:
        db_table = "school_roles"
        unique_together = ("school", "slug")
        ordering = ["-is_system", "name"]


class PortalAccount(models.Model):
    class Status(models.TextChoices):
        ACTIVE = "Active", "Active"
        SUSPENDED = "Suspended", "Suspended"
        DEACTIVATED = "Deactivated", "Deactivated"

    school = models.ForeignKey(School, on_delete=models.CASCADE, related_name="accounts")
    portal_role = models.CharField(max_length=24, default="staff")
    staff_type = models.CharField(max_length=40, default="Teaching")
    custom_role = models.ForeignKey(
        SchoolRole, on_delete=models.SET_NULL, null=True, blank=True, related_name="accounts"
    )
    full_name = models.CharField(max_length=140)
    email = models.EmailField()
    identifier_code = models.CharField(max_length=40, blank=True, default="")
    password_hash = models.CharField(max_length=255)
    status = models.CharField(max_length=20, choices=Status.choices, default=Status.ACTIVE)
    failed_attempts = models.PositiveIntegerField(default=0)
    locked_until = models.DateTimeField(null=True, blank=True)
    reset_code = models.CharField(max_length=16, blank=True, default="")
    reset_expires_at = models.DateTimeField(null=True, blank=True)
    permission_overrides = models.JSONField(default=dict)
    linked_students = models.ManyToManyField("Student", blank=True, related_name="linked_accounts")
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        db_table = "portal_accounts"
        unique_together = ("school", "email")

    def set_password(self, raw_password: str) -> None:
        self.password_hash = make_password(raw_password)

    def check_password(self, raw_password: str) -> bool:
        return check_password(raw_password, self.password_hash)

    def get_linked_student_ids(self) -> list:
        return list(self.linked_students.filter(is_archived=False).values_list("id", flat=True))


class AuditLog(models.Model):
    school = models.ForeignKey(School, on_delete=models.CASCADE, related_name="audit_logs")
    actor_account = models.ForeignKey(
        PortalAccount, on_delete=models.SET_NULL, null=True, blank=True, related_name="audit_events"
    )
    actor_name = models.CharField(max_length=140)
    action = models.CharField(max_length=60)
    entity_type = models.CharField(max_length=60)
    entity_id = models.CharField(max_length=60, blank=True, default="")
    details = models.TextField(blank=True, default="")
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        db_table = "audit_logs"
        ordering = ["-created_at", "-id"]


class Teacher(models.Model):
    class Status(models.TextChoices):
        ACTIVE = "Active", "Active"
        SABBATICAL = "Sabbatical", "Sabbatical"

    school = models.ForeignKey(School, on_delete=models.CASCADE, related_name="teachers")
    employee_code = models.CharField(max_length=24)
    first_name = models.CharField(max_length=80)
    last_name = models.CharField(max_length=80)
    email = models.EmailField()
    phone = models.CharField(max_length=30)
    staff_type = models.CharField(max_length=30, default="Teaching")
    department = models.CharField(max_length=80)
    designation = models.CharField(max_length=80, default="Teacher")
    qualification = models.CharField(max_length=120, blank=True, default="")
    base_salary = models.DecimalField(max_digits=10, decimal_places=2, default=3200)
    photo_url = models.TextField(blank=True, default="")
    hire_date = models.DateField(default=timezone.localdate)
    status = models.CharField(max_length=20, choices=Status.choices, default=Status.ACTIVE)

    class Meta:
        db_table = "teachers"
        unique_together = ("school", "employee_code")
        ordering = ["employee_code"]


class Student(models.Model):
    class Status(models.TextChoices):
        ACTIVE = "Active", "Active"
        ON_LEAVE = "On Leave", "On Leave"
        GRADUATED = "Graduated", "Graduated"

    school = models.ForeignKey(School, on_delete=models.CASCADE, related_name="students")
    student_code = models.CharField(max_length=24)
    admission_form_no = models.CharField(max_length=40, blank=True, default="")
    roll_no = models.PositiveIntegerField(default=1)
    first_name = models.CharField(max_length=80)
    last_name = models.CharField(max_length=80)
    email = models.EmailField(blank=True, default="")
    phone = models.CharField(max_length=30, blank=True, default="")
    date_of_birth = models.DateField()
    gender = models.CharField(max_length=20, blank=True, default="Other")
    blood_group = models.CharField(max_length=10, blank=True, default="")
    national_id = models.CharField(max_length=40, blank=True, default="")
    grade_level = models.CharField(max_length=40)
    section = models.CharField(max_length=10, default="A")
    guardian_name = models.CharField(max_length=120)
    mother_name = models.CharField(max_length=120, blank=True, default="")
    guardian_phone = models.CharField(max_length=30)
    alt_phone = models.CharField(max_length=30, blank=True, default="")
    address = models.CharField(max_length=255, blank=True, default="")
    city = models.CharField(max_length=80, blank=True, default="")
    state = models.CharField(max_length=80, blank=True, default="")
    transport_fee = models.DecimalField(max_digits=10, decimal_places=2, default=0)
    photo_url = models.TextField(blank=True, default="")
    remarks = models.TextField(blank=True, default="")
    enrollment_date = models.DateField(default=timezone.localdate)
    status = models.CharField(max_length=20, choices=Status.choices, default=Status.ACTIVE)
    is_archived = models.BooleanField(default=False)
    archived_at = models.DateTimeField(null=True, blank=True)

    class Meta:
        db_table = "students"
        unique_together = ("school", "student_code")
        ordering = ["student_code"]


class Course(models.Model):
    school = models.ForeignKey(School, on_delete=models.CASCADE, related_name="courses")
    course_code = models.CharField(max_length=24)
    title = models.CharField(max_length=140)
    department = models.CharField(max_length=80)
    grade_level = models.CharField(max_length=40)
    teacher = models.ForeignKey(
        Teacher, on_delete=models.SET_NULL, null=True, blank=True, related_name="courses"
    )
    room = models.CharField(max_length=60)
    schedule = models.CharField(max_length=80)
    capacity = models.PositiveIntegerField(default=40)

    class Meta:
        db_table = "courses"
        unique_together = ("school", "course_code")
        ordering = ["course_code"]


class Enrollment(models.Model):
    school = models.ForeignKey(School, on_delete=models.CASCADE, related_name="enrollments")
    student = models.ForeignKey(Student, on_delete=models.CASCADE, related_name="enrollments")
    course = models.ForeignKey(Course, on_delete=models.CASCADE, related_name="enrollments")
    enrolled_at = models.DateField(default=timezone.localdate)

    class Meta:
        db_table = "enrollments"
        unique_together = ("student", "course")


class Attendance(models.Model):
    class Status(models.TextChoices):
        PRESENT = "Present", "Present"
        ABSENT = "Absent", "Absent"
        LATE = "Late", "Late"
        EXCUSED = "Excused", "Excused"

    school = models.ForeignKey(School, on_delete=models.CASCADE, related_name="attendance_records")
    student = models.ForeignKey(Student, on_delete=models.CASCADE, related_name="attendance_records")
    course = models.ForeignKey(Course, on_delete=models.CASCADE, related_name="attendance_records")
    date = models.DateField()
    status = models.CharField(max_length=16, choices=Status.choices)
    remarks = models.CharField(max_length=255, blank=True, default="")

    class Meta:
        db_table = "attendance"
        unique_together = ("student", "course", "date")
        ordering = ["-date"]


class Grade(models.Model):
    school = models.ForeignKey(School, on_delete=models.CASCADE, related_name="grades")
    student = models.ForeignKey(Student, on_delete=models.CASCADE, related_name="grades")
    course = models.ForeignKey(Course, on_delete=models.CASCADE, related_name="grades")
    assessment_name = models.CharField(max_length=140, default="Terminal Assessment")
    term = models.CharField(max_length=40, default="Term 2")
    class_score = models.FloatField(default=0.0)
    exam_score = models.FloatField(default=0.0)
    score = models.FloatField(default=0.0)
    max_score = models.FloatField(default=100.0)
    letter_grade = models.CharField(max_length=4, blank=True)
    remarks = models.CharField(max_length=40, blank=True, default="")
    recorded_at = models.DateField(default=timezone.localdate)
    is_archived = models.BooleanField(default=False)

    class Meta:
        db_table = "grades"
        ordering = ["-recorded_at", "-id"]

    def save(self, *args, **kwargs):
        total = self.class_score + self.exam_score
        if total > 0:
            self.score = round(total, 1)
            self.max_score = 100.0
        self.letter_grade = compute_letter_grade(self.score, self.max_score)
        if not self.remarks:
            self.remarks = compute_ghana_remarks(self.score)
        super().save(*args, **kwargs)


class TerminalReportMeta(models.Model):
    school = models.ForeignKey(School, on_delete=models.CASCADE, related_name="report_metas")
    student = models.ForeignKey(Student, on_delete=models.CASCADE, related_name="report_metas")
    term = models.CharField(max_length=40)
    conduct = models.CharField(max_length=80, default="Respectful")
    attitude = models.CharField(max_length=80, default="Hardworking")
    interest = models.CharField(max_length=80, default="Reading")
    teacher_remarks = models.CharField(max_length=255, default="Shows steady progress.")
    promoted_to = models.CharField(max_length=60, blank=True, default="")

    class Meta:
        db_table = "terminal_report_meta"
        unique_together = ("student", "term")


class FeeStructure(models.Model):
    school = models.ForeignKey(School, on_delete=models.CASCADE, related_name="fee_structures")
    grade_level = models.CharField(max_length=40)
    fee_name = models.CharField(max_length=140)
    amount = models.DecimalField(max_digits=10, decimal_places=2)
    frequency = models.CharField(max_length=40, default="Per Term")

    class Meta:
        db_table = "fee_structures"


class FeeInvoice(models.Model):
    class Status(models.TextChoices):
        PAID = "Paid", "Paid"
        PENDING = "Pending", "Pending"
        OVERDUE = "Overdue", "Overdue"
        VOIDED = "Voided", "Voided"

    school = models.ForeignKey(School, on_delete=models.CASCADE, related_name="invoices")
    invoice_number = models.CharField(max_length=32)
    student = models.ForeignKey(Student, on_delete=models.CASCADE, related_name="invoices")
    description = models.CharField(max_length=200)
    amount = models.DecimalField(max_digits=10, decimal_places=2)
    due_date = models.DateField()
    status = models.CharField(max_length=16, choices=Status.choices, default=Status.PENDING)
    paid_at = models.DateField(null=True, blank=True)
    is_archived = models.BooleanField(default=False)

    class Meta:
        db_table = "fee_invoices"
        unique_together = ("school", "invoice_number")
        ordering = ["-due_date", "-id"]


class Expense(models.Model):
    school = models.ForeignKey(School, on_delete=models.CASCADE, related_name="expenses")
    voucher_no = models.CharField(max_length=32)
    category = models.CharField(max_length=80)
    description = models.CharField(max_length=255)
    amount = models.DecimalField(max_digits=10, decimal_places=2)
    expense_date = models.DateField(default=timezone.localdate)
    paid_to = models.CharField(max_length=140, blank=True, default="")
    is_archived = models.BooleanField(default=False)

    class Meta:
        db_table = "expenses"
        unique_together = ("school", "voucher_no")
        ordering = ["-expense_date", "-id"]


class PayrollRecord(models.Model):
    school = models.ForeignKey(School, on_delete=models.CASCADE, related_name="payroll_records")
    teacher = models.ForeignKey(Teacher, on_delete=models.CASCADE, related_name="payroll_records")
    month = models.CharField(max_length=10)
    basic_salary = models.DecimalField(max_digits=10, decimal_places=2)
    allowances = models.DecimalField(max_digits=10, decimal_places=2, default=0)
    deductions = models.DecimalField(max_digits=10, decimal_places=2, default=0)
    net_pay = models.DecimalField(max_digits=10, decimal_places=2)
    status = models.CharField(max_length=20, default="Pending")
    paid_at = models.DateField(null=True, blank=True)
    is_archived = models.BooleanField(default=False)

    class Meta:
        db_table = "payroll_records"
        unique_together = ("school", "teacher", "month")


class AdmissionEnquiry(models.Model):
    school = models.ForeignKey(School, on_delete=models.CASCADE, related_name="enquiries")
    form_no = models.CharField(max_length=32)
    student_name = models.CharField(max_length=140)
    guardian_name = models.CharField(max_length=140)
    phone = models.CharField(max_length=40)
    email = models.EmailField(blank=True, default="")
    target_grade = models.CharField(max_length=40)
    status = models.CharField(max_length=30, default="Pending")
    notes = models.TextField(blank=True, default="")
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        db_table = "admission_enquiries"


class AcademicDeadline(models.Model):
    school = models.ForeignKey(School, on_delete=models.CASCADE, related_name="deadlines")
    title = models.CharField(max_length=160)
    category = models.CharField(max_length=40, default="Enrollment")
    due_date = models.DateField()
    description = models.CharField(max_length=255, blank=True, default="")

    class Meta:
        db_table = "academic_deadlines"
        ordering = ["due_date"]


class NotificationDismissal(models.Model):
    school = models.ForeignKey(School, on_delete=models.CASCADE, related_name="dismissals")
    alert_key = models.CharField(max_length=64)
    dismissed_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        db_table = "notification_dismissals"
        unique_together = ("school", "alert_key")


class TimetableEntry(models.Model):
    school = models.ForeignKey(School, on_delete=models.CASCADE, related_name="timetables")
    day_of_week = models.CharField(max_length=20)
    period_label = models.CharField(max_length=40)
    start_time = models.CharField(max_length=16)
    end_time = models.CharField(max_length=16)
    class_name = models.CharField(max_length=40)
    course = models.ForeignKey(Course, on_delete=models.SET_NULL, null=True, blank=True)
    teacher = models.ForeignKey(Teacher, on_delete=models.SET_NULL, null=True, blank=True)
    room = models.CharField(max_length=60, default="Room 101")

    class Meta:
        db_table = "timetable_entries"


class Homework(models.Model):
    school = models.ForeignKey(School, on_delete=models.CASCADE, related_name="homeworks")
    course = models.ForeignKey(Course, on_delete=models.SET_NULL, null=True, blank=True)
    class_name = models.CharField(max_length=40)
    title = models.CharField(max_length=180)
    instructions = models.TextField(blank=True, default="")
    due_date = models.DateField()
    max_points = models.PositiveIntegerField(default=20)
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        db_table = "homework_assignments"


class HomeworkSubmission(models.Model):
    school = models.ForeignKey(School, on_delete=models.CASCADE, related_name="homework_submissions")
    homework = models.ForeignKey(Homework, on_delete=models.CASCADE, related_name="submissions")
    student = models.ForeignKey(Student, on_delete=models.CASCADE, related_name="homework_submissions")
    answer_text = models.TextField()
    score = models.FloatField(null=True, blank=True)
    feedback = models.TextField(blank=True, default="")
    submitted_at = models.DateTimeField(auto_now=True)

    class Meta:
        db_table = "homework_submissions"
        unique_together = ("homework", "student")


class LibraryBook(models.Model):
    school = models.ForeignKey(School, on_delete=models.CASCADE, related_name="library_books")
    isbn = models.CharField(max_length=40)
    title = models.CharField(max_length=180)
    author = models.CharField(max_length=140)
    category = models.CharField(max_length=60, default="Textbook")
    total_copies = models.PositiveIntegerField(default=1)
    available_copies = models.PositiveIntegerField(default=1)
    shelf_location = models.CharField(max_length=60, default="Shelf A-1")

    class Meta:
        db_table = "library_books"


class LibraryLoan(models.Model):
    school = models.ForeignKey(School, on_delete=models.CASCADE, related_name="library_loans")
    book = models.ForeignKey(LibraryBook, on_delete=models.CASCADE, related_name="loans")
    student = models.ForeignKey(Student, on_delete=models.CASCADE, related_name="library_loans")
    borrowed_at = models.DateField(default=timezone.localdate)
    due_date = models.DateField()
    returned_at = models.DateField(null=True, blank=True)
    status = models.CharField(max_length=20, default="Borrowed")

    class Meta:
        db_table = "library_loans"


class TransportRoute(models.Model):
    school = models.ForeignKey(School, on_delete=models.CASCADE, related_name="transport_routes")
    route_name = models.CharField(max_length=120)
    vehicle_number = models.CharField(max_length=40)
    driver_name = models.CharField(max_length=120)
    driver_phone = models.CharField(max_length=40)
    term_fee = models.DecimalField(max_digits=10, decimal_places=2, default=0)

    class Meta:
        db_table = "transport_routes"


class TransportAssignment(models.Model):
    school = models.ForeignKey(School, on_delete=models.CASCADE, related_name="transport_assignments")
    route = models.ForeignKey(TransportRoute, on_delete=models.CASCADE, related_name="assignments")
    student = models.ForeignKey(Student, on_delete=models.CASCADE, related_name="transport_assignments")
    pickup_stop = models.CharField(max_length=140)

    class Meta:
        db_table = "transport_assignments"
        unique_together = ("school", "student")


class HostelRoom(models.Model):
    school = models.ForeignKey(School, on_delete=models.CASCADE, related_name="hostel_rooms")
    hostel_name = models.CharField(max_length=100)
    room_number = models.CharField(max_length=40)
    gender = models.CharField(max_length=20, default="Mixed")
    capacity = models.PositiveIntegerField(default=6)

    class Meta:
        db_table = "hostel_rooms"


class HostelAllocation(models.Model):
    school = models.ForeignKey(School, on_delete=models.CASCADE, related_name="hostel_allocations")
    room = models.ForeignKey(HostelRoom, on_delete=models.CASCADE, related_name="allocations")
    student = models.ForeignKey(Student, on_delete=models.CASCADE, related_name="hostel_allocations")
    bed_label = models.CharField(max_length=40, default="Bed A")

    class Meta:
        db_table = "hostel_allocations"
        unique_together = ("school", "student")


class InventoryItem(models.Model):
    school = models.ForeignKey(School, on_delete=models.CASCADE, related_name="inventory_items")
    item_code = models.CharField(max_length=40)
    name = models.CharField(max_length=140)
    category = models.CharField(max_length=80)
    quantity = models.PositiveIntegerField(default=0)
    reorder_level = models.PositiveIntegerField(default=5)
    location = models.CharField(max_length=80, default="Main Store")

    class Meta:
        db_table = "inventory_items"


class Announcement(models.Model):
    school = models.ForeignKey(School, on_delete=models.CASCADE, related_name="announcements")
    title = models.CharField(max_length=180)
    audience = models.CharField(max_length=80, default="All Parents & Staff")
    channel = models.CharField(max_length=30, default="In-App")
    body = models.TextField()
    published_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        db_table = "announcements"
        ordering = ["-published_at"]


class NotificationLog(models.Model):
    school = models.ForeignKey(School, on_delete=models.CASCADE, related_name="notification_logs")
    channel = models.CharField(max_length=20)
    recipient = models.CharField(max_length=140)
    subject = models.CharField(max_length=180)
    body = models.TextField()
    status = models.CharField(max_length=20, default="Queued")
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        db_table = "notification_logs"
        ordering = ["-created_at"]


class SchoolDocument(models.Model):
    school = models.ForeignKey(School, on_delete=models.CASCADE, related_name="documents")
    title = models.CharField(max_length=180)
    category = models.CharField(max_length=60, default="Academic Circular")
    file_name = models.CharField(max_length=200)
    mime_type = models.CharField(max_length=120)
    size_bytes = models.PositiveIntegerField(default=0)
    content_base64 = models.TextField()
    uploaded_by = models.CharField(max_length=140, blank=True, default="")
    uploaded_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        db_table = "school_documents"
        ordering = ["-uploaded_at"]
