import type {
  EducationLevelKey,
  ModuleKey,
  ModulePermissions,
  PermissionAction,
  PermissionMatrix,
} from './ghanaConfig';

export type {
  EducationLevelKey,
  ModuleKey,
  ModulePermissions,
  PermissionAction,
  PermissionMatrix,
};

export type UserRole = 'admin' | 'staff' | 'student' | 'parent';
export type UserAccountStatus = 'Active' | 'Suspended' | 'Deactivated';
export type StudentStatus = 'Active' | 'On Leave' | 'Graduated';
export type TeacherStatus = 'Active' | 'Sabbatical';
export type StaffType = 'Teaching' | 'Non-Teaching';
export type AttendanceStatus = 'Present' | 'Absent' | 'Late' | 'Excused';
export type InvoiceStatus = 'Paid' | 'Pending' | 'Overdue' | 'Voided';

export interface IdCardDesign {
  layout: 'executive' | 'sidebar' | 'vertical';
  header_color: string;
  accent_color: string;
  background_color: string;
  text_color: string;
  student_badge_title: string;
  staff_badge_title: string;
  footer_note: string;
  validity_label: string;
  show_photo: boolean;
  show_logo: boolean;
  show_motto: boolean;
  show_qr: boolean;
  show_contact: boolean;
  show_signature: boolean;
}

export type PdfSignatoryCategory =
  | 'academic_reports'
  | 'fee_receipt'
  | 'payroll_payslip'
  | 'campus_ops'
  | 'exam_proctor'
  | 'general_executive';

export interface PdfSignatoryRule {
  category: PdfSignatoryCategory;
  label: string;
  description: string;
  headmaster_required: true;
  headmaster_label: string;
  headmaster_name: string;
  headmaster_staff_id: number | null;
  secondary_enabled: boolean;
  secondary_role_label: string;
  secondary_staff_id: number | null;
  secondary_name: string;
  secondary_signature_url?: string;
}

export type PdfSignatoryConfig = Record<PdfSignatoryCategory, PdfSignatoryRule>;

export interface ResolvedPdfSigner {
  roleLabel: string;
  name: string;
  designation: string;
  signatureUrl: string;
  source: string;
}

export interface ResolvedPdfSignatoryPair {
  category: PdfSignatoryCategory;
  headmaster: ResolvedPdfSigner;
  secondary: ResolvedPdfSigner | null;
}

export interface StaffSignatoryCandidate {
  id: number;
  employee_code: string;
  full_name: string;
  staff_type: string;
  department: string;
  designation: string;
  email: string;
  has_signature: boolean;
  signature_url: string;
}

export interface School {
  id: number;
  name: string;
  slug: string;
  district: string;
  phone: string;
  email: string;
  address: string;
  academic_year: string;
  current_term: string;
  reopening_date: string;
  plan: string;
  is_demo: number;
  motto?: string;
  logo_url?: string;
  crest_url?: string;
  primary_color?: string;
  currency?: string;
  country?: string;
  class_teacher_signature_url?: string;
  head_teacher_signature_url?: string;
  pdf_signatories?: PdfSignatoryConfig;
  resolved_signatories?: Record<PdfSignatoryCategory, ResolvedPdfSignatoryPair>;
  id_card_design?: IdCardDesign;
  r2_folder_prefix?: string;
  email_sender_name?: string;
  email_verified?: number;
  class_weight_pct?: number;
  exam_weight_pct?: number;
  paystack_public_key?: string;
  paystack_secret_key?: string;
  paystack_webhook_secret?: string;
  paystack_secret_configured?: boolean;
  paystack_webhook_secret_configured?: boolean;
  paystack_enabled?: boolean;
  educational_levels: EducationLevelKey[];
  enabled_modules: Record<ModuleKey, boolean>;
}

export interface AuthUser {
  userId: number;
  schoolId: number;
  role: UserRole;
  roleSlug: string;
  roleName: string;
  staffType: string;
  fullName: string;
  email: string;
  avatar_url?: string;
  signature_url?: string;
  linkedStudentId: number | null;
  linkedStudentIds: number[];
  permissions: PermissionMatrix;
}

export interface SchoolRole {
  id: number;
  school_id: number;
  slug: string;
  base_type: UserRole;
  staff_type: string;
  name: string;
  description: string;
  is_system: number;
  permissions: PermissionMatrix;
}

export interface PortalUserRecord {
  id: number;
  school_id: number;
  email: string;
  role: UserRole;
  role_slug: string;
  role_name: string;
  custom_role_id: number | null;
  staff_type: string;
  full_name: string;
  identifier_code: string;
  linked_student_id: number | null;
  linked_student_ids: number[];
  status: UserAccountStatus;
  failed_attempts: number;
  locked_until: string | null;
  permission_overrides: Partial<Record<ModuleKey, Partial<ModulePermissions>>>;
  created_at?: string;
}

export interface SchoolClass {
  id: number;
  school_id: number;
  level_key: EducationLevelKey;
  name: string;
  section: string;
  capacity: number;
  class_teacher_id: number | null;
  class_teacher_name?: string;
  student_count?: number;
  is_active: number;
}

export interface AuditLogEntry {
  id: number;
  school_id: number;
  actor_user_id: number | null;
  actor_name: string;
  actor_role: string;
  module_key: string;
  action: string;
  entity_type: string;
  entity_id: string;
  summary: string;
  details_json: string;
  ip_address: string;
  created_at: string;
}

export interface Student {
  id: number;
  student_code: string;
  admission_form_no?: string;
  pen_no?: string;
  roll_no?: number;
  first_name: string;
  last_name: string;
  email: string;
  phone: string;
  alt_phone?: string;
  date_of_birth: string;
  gender?: string;
  blood_group?: string;
  national_id?: string;
  grade_level: string;
  section: string;
  category?: string;
  religion?: string;
  nationality?: string;
  guardian_name: string;
  mother_name?: string;
  guardian_phone: string;
  address?: string;
  district?: string;
  state_region?: string;
  pin_code?: string;
  transport_fee?: number;
  photo_url?: string;
  remarks?: string;
  enrollment_date: string;
  status: StudentStatus;
  is_archived?: number;
  archived_at?: string | null;
  attendance_rate?: number;
  enrolled_courses_count?: number;
  outstanding_balance?: number;
}

export interface AdmissionEnquiry {
  id: number;
  enquiry_no: string;
  student_name: string;
  guardian_name: string;
  phone: string;
  email: string;
  target_grade: string;
  notes: string;
  status: 'New' | 'Follow-Up' | 'Admitted' | 'Closed';
  created_at: string;
}

export interface Teacher {
  id: number;
  employee_code: string;
  first_name: string;
  last_name: string;
  email: string;
  phone: string;
  staff_type: StaffType;
  department: string;
  designation: string;
  qualification: string;
  base_salary: number;
  hire_date: string;
  status: TeacherStatus;
  photo_url?: string;
  signature_url?: string;
  courses_count?: number;
}

export interface PayrollAttendanceSummary {
  month?: string;
  attendance_logs_count?: number;
  days_worked?: number;
  overtime_hours?: number;
  overtime_hourly_rate?: number;
  overtime_pay?: number;
  standard_allowance?: number;
  statutory_deduction?: number;
  late_days?: number;
  late_penalty_per_day?: number;
  late_deduction?: number;
  absent_days?: number;
  absent_daily_rate?: number;
  absent_deduction?: number;
  approved_leave_days?: number;
}

export interface PayrollAttendancePreviewRow {
  teacher_id: number;
  employee_code: string;
  staff_name: string;
  staff_type: StaffType;
  department: string;
  designation: string;
  basic_salary: number;
  allowances: number;
  deductions: number;
  net_pay: number;
  overtime_hours: number;
  overtime_pay: number;
  late_days: number;
  late_deduction: number;
  absent_days: number;
  absent_deduction: number;
  approved_leave_days: number;
  attendance_days_worked: number;
  attendance_summary: PayrollAttendanceSummary;
}

export interface PayrollRecord {
  id: number;
  teacher_id: number;
  employee_code: string;
  staff_name: string;
  staff_type: StaffType;
  department: string;
  designation: string;
  photo_url?: string;
  pay_month: string;
  basic_salary: number;
  allowances: number;
  deductions: number;
  net_pay: number;
  overtime_hours?: number;
  overtime_pay?: number;
  late_days?: number;
  late_deduction?: number;
  absent_days?: number;
  absent_deduction?: number;
  approved_leave_days?: number;
  attendance_days_worked?: number;
  attendance_summary?: PayrollAttendanceSummary;
  status: 'Paid' | 'Pending';
  paid_at: string | null;
  is_archived?: number;
}

export interface Course {
  id: number;
  course_code: string;
  title: string;
  department: string;
  grade_level: string;
  teacher_id: number | null;
  teacher_name?: string;
  room: string;
  schedule: string;
  capacity: number;
  enrolled_count?: number;
}

export interface AttendanceRecord {
  id?: number;
  student_id: number;
  student_code: string;
  first_name: string;
  last_name: string;
  grade_level: string;
  section: string;
  photo_url?: string;
  course_id: number;
  date: string;
  status: AttendanceStatus | null;
  remarks: string;
}

export type StaffAttendanceStatus = 'Present' | 'Late' | 'Absent' | 'On Leave' | 'Excused';

export interface StaffAttendanceRow {
  id?: number | null;
  teacher_id: number;
  employee_code: string;
  first_name: string;
  last_name: string;
  staff_type: StaffType;
  department: string;
  designation: string;
  photo_url?: string;
  staff_status?: TeacherStatus;
  date: string;
  status: StaffAttendanceStatus | null;
  check_in_time: string;
  check_out_time: string;
  sign_method: string;
  remarks: string;
}

export interface StaffAttendanceResponse {
  date: string;
  canManage: boolean;
  myStaffRecord: Teacher | null;
  myAttendance: StaffAttendanceRow | null;
  records: StaffAttendanceRow[];
  departments?: string[];
  total?: number;
  page?: number;
  limit?: number;
  totalPages?: number;
  summary?: {
    present: number;
    late: number;
    absent: number;
    onLeave: number;
    excused: number;
    unmarked: number;
    totalStaff: number;
  };
}

export interface StaffAttendanceReportRow {
  teacher_id: number;
  employee_code: string;
  staff_name: string;
  staff_type: StaffType;
  department: string;
  designation: string;
  present: number;
  late: number;
  absent: number;
  on_leave: number;
  excused: number;
  total: number;
  attendance_rate: number;
}

export interface GradeRecord {
  id: number;
  student_id: number;
  student_code: string;
  student_name: string;
  grade_level?: string;
  course_id: number;
  course_code: string;
  course_title: string;
  assessment_name: string;
  term: string;
  class_score: number;
  exam_score: number;
  score: number;
  max_score: number;
  letter_grade: string;
  recorded_at: string;
  is_archived?: number;
}

export interface AssessmentSheetCaBreakdown {
  homework_id: number;
  title: string;
  assessment_type: string;
  score: number;
  max_points: number;
}

export interface AssessmentSheetRow {
  student_id: number;
  student_code: string;
  student_name: string;
  grade_level: string;
  section: string;
  ca_breakdown: AssessmentSheetCaBreakdown[];
  ca_raw_earned: number;
  ca_raw_max: number;
  suggested_class_score: number;
  suggested_exam_score: number;
  grade_id: number | null;
  class_score: number;
  exam_score: number;
  total_score: number;
  letter_grade: string;
  remark: string;
  synced: boolean;
}

export interface AssessmentSheetResponse {
  course: {
    id: number;
    course_code: string;
    title: string;
    grade_level: string;
    teacher_id: number | null;
  };
  term: string;
  class_weight_pct?: number;
  exam_weight_pct?: number;
  assessmentsCount: number;
  rows: AssessmentSheetRow[];
}

export interface GradingScaleBand {
  id?: number;
  grade: string;
  min_score: number;
  max_score: number;
  remark: string;
  description?: string;
  sort_order?: number;
}

export interface TerminalReportSubject {
  course_id: number;
  course_code: string;
  subject: string;
  class_score: number;
  exam_score: number;
  total_score: number;
  letter_grade?: string;
  position: string;
  remarks: string;
}

export interface TerminalReportData {
  school: School;
  student: Student;
  term: string;
  position: string;
  classSize: number;
  totalMarks: number;
  subjects: TerminalReportSubject[];
  gradingScale: GradingScaleBand[];
  attendance: {
    attended: number;
    outOf: number;
  };
  meta: {
    conduct: string;
    attitude: string;
    interest: string;
    teacher_remarks: string;
    promoted_to: string;
  };
}

export interface FeeStructure {
  id: number;
  grade_level: string;
  fee_name: string;
  amount: number;
  frequency: string;
}

export interface FeeInvoice {
  id: number;
  invoice_number: string;
  student_id: number;
  student_code: string;
  student_name: string;
  grade_level: string;
  photo_url?: string;
  description: string;
  amount: number;
  due_date: string;
  status: InvoiceStatus;
  paid_at: string | null;
  paid_amount?: number;
  scholarship_deduction?: number;
  installment_count?: number;
  is_archived?: number;
}

export interface ExpenseRecord {
  id: number;
  voucher_no: string;
  category: string;
  description: string;
  amount: number;
  expense_date: string;
  paid_to: string;
  is_archived?: number;
}

export interface FinanceSummary {
  totalIncome: number;
  totalOperatingExpenses: number;
  totalPayrollPaid: number;
  netBalance: number;
  expenseByCategory: Array<{ category: string; total: number }>;
}

export type NotificationCategory = 'enrollment' | 'payment' | 'grade';
export type NotificationSeverity = 'urgent' | 'warning' | 'info';

export interface NotificationItem {
  key: string;
  category: NotificationCategory;
  severity: NotificationSeverity;
  title: string;
  detail: string;
  date: string;
  target_section: string;
  dismissed: boolean;
}

export interface OverviewData {
  metrics: {
    totalStudents: number;
    activeStudents: number;
    activeFaculty: number;
    totalCourses: number;
    todayAttendanceRate: number;
    todayMarkedCount: number;
    feeCollectionRate: number;
    outstandingTotal: number;
  };
  weeklyAttendance: Array<{
    date: string;
    label: string;
    present: number;
    late: number;
    absent: number;
    rate: number;
  }>;
  courseSnapshot: Array<{
    id: number;
    course_code: string;
    title: string;
    schedule: string;
    room: string;
    teacher_name: string;
    enrolled_count: number;
    capacity: number;
    today_marked: number;
  }>;
  recentInvoices: FeeInvoice[];
  gradeSummary: {
    averagePercent: number;
    totalAssessments: number;
    honorRollCount: number;
  };
  notifications: NotificationItem[];
  recentActivity?: RecentActivityEvent[];
  analyticsCharts?: {
    enrollmentByClass: Array<{ name: string; students: number; capacity: number }>;
    teacherStudentRatios: Array<{ name: string; teachers: number; students: number; ratio: number }>;
    attendanceTrends: Array<{ name: string; rate: number; present: number; absent: number }>;
    feeCollection: Array<{ name: string; count: number; amount: number }>;
  };
}

export interface StudentDossier {
  student: Student;
  courses: Course[];
  grades: GradeRecord[];
  invoices: FeeInvoice[];
  attendanceSummary: {
    present: number;
    late: number;
    absent: number;
    excused: number;
    total: number;
    rate: number;
  };
  siblings?: Array<{
    id: number;
    student_code: string;
    first_name: string;
    last_name: string;
    grade_level: string;
    section: string;
    photo_url?: string;
    status: string;
  }>;
}

export interface TeacherProfile {
  teacher: Teacher;
  assignedCourses: Course[];
  homeroomClasses: SchoolClass[];
  payrollHistory: PayrollRecord[];
}

export interface SecurityStatus {
  encryption: {
    algorithm: string;
    kid: string;
    active: boolean;
  };
  rls: {
    postgresConfigured: boolean;
    postgresConnected: boolean;
    policiesApplied: number;
    rlsTables: string[];
    tenantIsolationSchoolId: number;
    error?: string;
  };
}

export interface IntegrationsStatus {
  postgres: {
    configured: boolean;
    connected: boolean;
    policiesApplied: number;
    rlsTables: string[];
    error?: string;
  };
  r2: {
    configured: boolean;
    accountIdMasked: string | null;
    bucketName: string | null;
    publicUrl: string | null;
    endpointHost: string | null;
  };
  email: {
    configured: boolean;
    provider: 'gmail-smtp' | 'preview-log';
    smtpUserMasked: string | null;
    fromName: string;
  };
  schoolPrefs: {
    r2_folder_prefix: string;
    email_sender_name: string;
    email_verified: boolean;
    email_smtp_configured: boolean;
    sms_arkesel_configured: boolean;
  };
}

export interface GlobalSearchResults {
  students: Array<{
    id: number;
    student_code: string;
    first_name: string;
    last_name: string;
    grade_level: string;
    section: string;
    status: StudentStatus;
    photo_url?: string;
  }>;
  teachers: Array<{
    id: number;
    employee_code: string;
    first_name: string;
    last_name: string;
    staff_type?: StaffType;
    department: string;
    designation?: string;
    status: TeacherStatus;
    photo_url?: string;
  }>;
  courses: Array<{
    id: number;
    course_code: string;
    title: string;
    department: string;
    grade_level: string;
    room: string;
    teacher_name: string;
  }>;
}

export interface QrScanResult {
  student_id: number;
  student_code: string;
  student_name: string;
  grade_level: string;
  section: string;
  course_id: number;
  date: string;
  status: AttendanceStatus;
  scanned_at: string;
}

export interface TimetableEntry {
  id: number;
  school_id: number;
  day_of_week: string;
  period_label: string;
  start_time: string;
  end_time: string;
  class_name: string;
  course_id: number | null;
  course_title?: string;
  course_code?: string;
  teacher_id: number | null;
  teacher_name?: string;
  room: string;
}

export type AssessmentQuestionType = 'mcq' | 'true_false' | 'short_answer' | 'theory';

export interface StructuredQuestion {
  id: string;
  type: AssessmentQuestionType;
  prompt: string;
  options: string[];
  correct_answer?: string;
  model_answer?: string;
  points: number;
  required?: boolean;
}

export type AssessmentType = 'Assignment' | 'Class Test' | 'Quiz' | 'Midterm' | 'Final Exam';

export interface QuestionScoreDetail {
  score: number;
  max_points: number;
  correct?: boolean;
  feedback?: string;
}

export interface QuestionBankItem {
  id: number;
  school_id: number;
  title: string;
  topic: string;
  class_name: string;
  course_id: number | null;
  course_title?: string;
  course_code?: string;
  teacher_id: number | null;
  teacher_name?: string;
  questions: StructuredQuestion[];
  created_at?: string;
  updated_at?: string;
}

export interface HomeworkItem {
  id: number;
  school_id: number;
  title: string;
  description: string;
  class_name: string;
  course_id: number | null;
  course_title?: string;
  course_code?: string;
  teacher_id: number | null;
  teacher_name?: string;
  due_date: string;
  max_points: number;
  status: 'Active' | 'Closed';
  assessment_type?: AssessmentType;
  term?: string;
  form_mode?: 'Structured' | 'Text';
  questions?: StructuredQuestion[];
  time_limit_minutes?: number;
  seb_required?: boolean;
  auto_grade?: boolean;
  shuffle_questions?: boolean;
  shuffle_options?: boolean;
  show_score_immediately?: boolean;
  question_bank_id?: number | null;
  question_bank_title?: string;
  draw_count?: number;
  timetable_id?: number | null;
  scheduled_start_at?: string;
  scheduled_end_at?: string;
  enforce_time_window?: boolean;
  window_status?: 'open' | 'upcoming' | 'closed';
  window_label?: string;
  timetable_label?: string;
  my_submission?: {
    homework_id: number;
    student_id: number;
    status: 'Submitted' | 'Graded';
    score: number | null;
    auto_score?: number | null;
    manual_score?: number | null;
    feedback?: string;
    ended_reason?: string;
    lockdown_confirmed?: number;
    submitted_at?: string;
    answers?: Record<string, string>;
    question_scores?: Record<string, QuestionScoreDetail>;
  } | null;
  submission_count?: number;
  created_at: string;
}

export interface HomeworkSubmission {
  id: number;
  homework_id: number;
  student_id: number;
  student_code: string;
  student_name: string;
  submission_text: string;
  submitted_at: string;
  score: number | null;
  auto_score?: number | null;
  manual_score?: number | null;
  answers?: Record<string, string>;
  assigned_questions?: StructuredQuestion[];
  question_scores?: Record<string, QuestionScoreDetail>;
  lockdown_confirmed?: number;
  started_at?: string | null;
  ended_reason?: string;
  tab_switches?: number;
  fullscreen_exits?: number;
  seb_verified?: number;
  feedback: string;
  status: 'Submitted' | 'Graded';
}

export interface LibraryBook {
  id: number;
  isbn: string;
  title: string;
  author: string;
  category: string;
  total_copies: number;
  available_copies: number;
  shelf_location: string;
}

export interface LibraryLoan {
  id: number;
  book_id: number;
  book_title: string;
  isbn: string;
  student_id: number;
  student_code: string;
  student_name: string;
  issued_date: string;
  due_date: string;
  returned_date: string | null;
  status: 'Issued' | 'Returned' | 'Overdue';
}

export interface TransportRoute {
  id: number;
  route_name: string;
  vehicle_no: string;
  driver_name: string;
  driver_phone: string;
  stops: string;
  term_fee: number;
  capacity: number;
  assigned_count?: number;
}

export interface TransportAssignment {
  id: number;
  route_id: number;
  route_name: string;
  vehicle_no: string;
  student_id: number;
  student_code: string;
  student_name: string;
  grade_level: string;
  pickup_stop: string;
}

export interface HostelRoom {
  id: number;
  hostel_name: string;
  room_no: string;
  gender_group: string;
  capacity: number;
  term_fee: number;
  warden_name: string;
  occupied_count?: number;
}

export interface HostelAllocation {
  id: number;
  room_id: number;
  hostel_name: string;
  room_no: string;
  student_id: number;
  student_code: string;
  student_name: string;
  grade_level: string;
  bed_no: string;
}

export interface InventoryItem {
  id: number;
  item_code: string;
  name: string;
  category: string;
  quantity: number;
  unit: string;
  reorder_level: number;
  location: string;
  unit_cost: number;
}

export interface AnnouncementItem {
  id: number;
  title: string;
  audience: string;
  channel: 'In-App' | 'SMS' | 'Email' | 'All Channels';
  body: string;
  author_name: string;
  published_at: string;
}

export interface SchoolAlertSettings {
  notify_on_assessment_complete: boolean;
  notify_on_report_card: boolean;
  notify_on_student_absent: boolean;
  notify_supervisor_daily_summary: boolean;
  default_alert_channel: 'WhatsApp' | 'SMS' | 'Both';
  supervisor_phone: string;
  supervisor_email: string;
}

export interface NotificationLogItem {
  id: number;
  recipient: string;
  channel: 'SMS' | 'Email' | 'WhatsApp';
  subject: string;
  message: string;
  status: string;
  preview_html?: string;
  metadata?: {
    event_type?: string;
    phone?: string;
    email?: string;
    wa_url?: string;
    sms_url?: string;
  };
  sent_at: string;
}

export interface FeeDeletionLog {
  id: number;
  school_id: number;
  invoice_id: number;
  invoice_number: string;
  student_id: number;
  student_name: string;
  student_code: string;
  amount: number;
  reason: string;
  deleted_by: string;
  deleted_at: string;
}

export interface ExamScheduleItem {
  id: number;
  school_id: number;
  exam_name: string;
  term: string;
  class_name: string;
  course_id: number | null;
  course_code?: string;
  course_title?: string;
  exam_date: string;
  start_time: string;
  end_time: string;
  room: string;
  invigilator: string;
}

export type SeatingStrategyType = 'interleaved_grades' | 'checkerboard' | 'alphabetical' | 'random';

export interface ExamSeatAssignment {
  desk_number: string;
  row: number;
  col: number;
  student_id: number;
  student_code: string;
  student_name: string;
  grade_level: string;
  section?: string;
  course_title?: string;
  course_code?: string;
  exam_name?: string;
  has_conflict?: boolean;
  conflict_reason?: string;
  attendance_status?: 'present' | 'absent' | 'late';
  extra_booklets?: number;
  incident_notes?: string;
  incident_severity?: 'none' | 'minor' | 'disciplinary';
  qr_code_payload?: string;
}

export interface ExamSeatingPlanItem {
  id: number;
  school_id: number;
  title: string;
  room_name: string;
  exam_date: string;
  session_time: string;
  rows_count: number;
  cols_count: number;
  seating_strategy: SeatingStrategyType;
  assignments: ExamSeatAssignment[];
  invigilator: string;
  notes: string;
  created_at: string;
  updated_at?: string;
  assigned_count?: number;
  conflicts_count?: number;
}

export interface ClassSubjectMappingItem {
  id: number;
  school_id: number;
  class_name: string;
  course_id: number;
  course_code: string;
  course_title: string;
  department: string;
  teacher_id: number | null;
  teacher_name: string;
  is_mandatory: number;
}

export interface ClassResultStudent {
  student_id: number;
  student_code: string;
  student_name: string;
  roll_no: number;
  grade_level: string;
  section: string;
  subject_scores: Record<string, number>;
  total_marks: number;
  average_score: number;
  rank: number;
  position: string;
  overall_remark: string;
}

export interface ClassResultsResponse {
  grade_level: string;
  term: string;
  class_weight_pct?: number;
  exam_weight_pct?: number;
  ranking_policy: string;
  subjects: Array<{ id: number; course_code: string; title: string }>;
  rows: ClassResultStudent[];
}

export interface AttendanceReportRow {
  student_id: number;
  student_code: string;
  student_name: string;
  grade_level: string;
  section: string;
  photo_url?: string;
  present: number;
  late: number;
  absent: number;
  excused: number;
  total: number;
  attendance_rate: number;
}

export interface SessionClassSummary {
  class_name: string;
  active_students: number;
  graduated_students: number;
  archived_students: number;
  total_billed: number;
  total_collected: number;
  outstanding_balance: number;
  attendance_rate: number;
}

export interface SessionReportResponse {
  academic_year: string;
  term: string;
  totals: {
    active_students: number;
    passed_out_students: number;
    archived_students: number;
    total_billed: number;
    total_collected: number;
    outstanding_balance: number;
  };
  classes: SessionClassSummary[];
}

export interface SchoolDocument {
  id: number;
  title: string;
  category: string;
  target_role: string;
  file_name: string;
  mime_type: string;
  size_bytes: number;
  uploaded_by: string;
  created_at: string;
}

export interface AnalyticsSummary {
  studentsByLevel: Array<{ grade_level: string; count: number }>;
  attendanceSummary: { present: number; late: number; absent: number; excused: number };
  invoiceStats: { paid: number; pending: number; overdue: number; voided: number };
  moduleUsage: {
    books: number;
    activeLoans: number;
    transportRiders: number;
    hostelBoarders: number;
    inventoryAlerts: number;
    homeworkCount: number;
    announcementsCount: number;
  };
}

export interface ClassCensusRow {
  className: string;
  levelKey: string;
  capacity: number;
  classTeacher: string;
  totalStudents: number;
  boys: number;
  girls: number;
  occupancyPercent: number;
}

export interface StudentCensusResponse {
  totals: {
    totalStudents: number;
    totalBoys: number;
    totalGirls: number;
    boysPercent: number;
    girlsPercent: number;
    genderRatio: string;
    totalClasses: number;
  };
  classes: ClassCensusRow[];
  liveCounts: {
    enquiriesTotal: number;
    enquiriesPending: number;
    enquiriesAdmitted: number;
    attendancePresent: number;
    attendanceLate: number;
    attendanceAbsent: number;
    invoicesBilled: number;
    invoicesCollected: number;
    payrollTotal: number;
    staffCount: number;
    booksCount: number;
    activeLoans: number;
    transportRiders: number;
    hostelBoarders: number;
    inventoryItems: number;
    announcementsCount: number;
    documentsCount: number;
  };
}

export interface GlobalAnalyticsExportResponse {
  generatedAt: string;
  school: {
    name: string;
    academicYear: string;
    currentTerm: string;
    district: string;
    classWeightPct?: number;
    examWeightPct?: number;
  };
  executiveMetrics: {
    totalStudents: number;
    totalBoys: number;
    totalGirls: number;
    genderRatio: string;
    totalClasses: number;
    activeStaff: number;
    activeSubjects: number;
    attendanceRatePct: number;
    academicAveragePct: number;
    honorRollMarks: number;
    totalFeesBilled: number;
    totalFeesCollected: number;
    totalFeesOutstanding: number;
    feeCollectionRatePct: number;
    totalOperatingExpenses: number;
    totalPayrollNet: number;
  };
  classPerformance: Array<{
    className: string;
    levelKey: string;
    classTeacher: string;
    totalStudents: number;
    boys: number;
    girls: number;
    capacity: number;
    occupancyPct: number;
    attendanceMarked: number;
    attendancePresent: number;
    attendanceRatePct: number;
    averageGradePct: number;
    feesBilled: number;
    feesCollected: number;
  }>;
  subjectPerformance: Array<{
    courseCode: string;
    title: string;
    department: string;
    gradeLevel: string;
    teacherName: string;
    gradedCount: number;
    avgClassScore30: number;
    avgExamScore70: number;
    avgTotalPct: number;
    passRatePct: number;
    honorCount: number;
  }>;
  studentMetrics: Array<{
    studentCode: string;
    fullName: string;
    gradeLevel: string;
    section: string;
    gender: string;
    status: string;
    attendancePresent: number;
    attendanceTotal: number;
    attendanceRatePct: number;
    gradedSubjects: number;
    averageScorePct: number;
    feesBilled: number;
    feesPaid: number;
    feesBalance: number;
  }>;
}

export type AppLanguage = string;

export interface UserPreferences {
  theme: 'default' | 'light' | 'dark';
  home_layout: 'standard' | 'spacious' | 'compact';
  pinned_actions: string[];
  language: AppLanguage;
}

export interface HealthRecordItem {
  id: number;
  student_name: string;
  grade_level: string;
  visit_type: 'Appointment' | 'Clinic Visit' | 'Allergy Flag' | 'Health Screening';
  symptoms: string;
  treatment: string;
  nurse_name: string;
  status: 'Scheduled' | 'Treated' | 'Referred' | 'Active Flag';
  visit_date: string;
  created_at: string;
}

export interface TranscriptRequestItem {
  id: number;
  requester_name: string;
  student_code: string;
  document_type: 'Official Transcript' | 'Enrollment Attestation' | 'Transfer Certificate' | 'Fee Clearance Letter';
  destination: string;
  delivery_method: 'PDF Download' | 'Sealed Hardcopy' | 'Email Dispatch';
  status: 'Pending' | 'Processing' | 'Ready' | 'Issued';
  notes: string;
  requested_at: string;
}

export interface OfficialTranscriptCourse {
  courseCode: string;
  courseTitle: string;
  classScore: number;
  examScore: number;
  totalScore: number;
  letterGrade: string;
  gradePoint: number;
  status: 'Pass' | 'Fail';
}

export interface OfficialTranscriptTerm {
  term: string;
  academicYear: string;
  courses: OfficialTranscriptCourse[];
  termAverage: number;
  termGpa: number;
  creditsCount: number;
}

export interface OfficialTranscriptRecord {
  student: {
    id: number;
    student_code: string;
    admission_form_no: string;
    first_name: string;
    last_name: string;
    date_of_birth: string;
    gender: string;
    grade_level: string;
    section: string;
    enrollment_date: string;
    status: string;
    is_alumni: boolean;
  };
  request?: TranscriptRequestItem | null;
  school: {
    id: number;
    name: string;
    slug: string;
    district: string;
    address: string;
    phone: string;
    email: string;
    motto: string;
    academic_year: string;
    current_term: string;
    crest_url?: string;
    logo_url?: string;
    head_teacher_signature_url?: string;
    class_weight_pct?: number;
    exam_weight_pct?: number;
  };
  terms: OfficialTranscriptTerm[];
  cumulative: {
    totalCourses: number;
    cumulativeAverage: number;
    cumulativeGpa: number;
    standing: string;
    conductSummary: string;
    issuedDate: string;
    verificationCode: string;
  };
}

export interface StaffEvaluationItem {
  id: number;
  teacher_id: number | null;
  teacher_name: string;
  subject_or_department: string;
  clarity_rating: number;
  punctuality_rating: number;
  mastery_rating: number;
  overall_rating: number;
  comments: string;
  submitted_by_role: string;
  created_at: string;
}

export interface ReportScheduleItem {
  id: number;
  title: string;
  module_key: string;
  frequency: 'Daily' | 'Weekly' | 'Monthly' | 'End of Term';
  format: 'PDF' | 'CSV';
  recipient_email: string;
  is_active: number;
  last_run_at: string | null;
  next_run_at: string;
  created_at: string;
}

export interface MatriculationOathRecord {
  id: number;
  user_id: number;
  signer_name: string;
  role_label: string;
  oath_statement: string;
  signed_at: string;
}

export interface StatusCheckerSummary {
  accountName: string;
  roleName: string;
  academicYear: string;
  currentTerm: string;
  enrollmentStanding: string;
  feeClearanceStatus: string;
  attendanceStanding: string;
  oathSigned: boolean;
  oathSignedAt: string | null;
  linkedStudents: Array<{
    id: number;
    student_code: string;
    name: string;
    grade_level: string;
    section: string;
    status: string;
    outstanding_balance: number;
  }>;
}

export type AiChatMode = 'fast' | 'general' | 'reasoning';

export type AiPersonaKey =
  | 'campus_copilot'
  | 'academic_advisor'
  | 'study_tutor'
  | 'finance_analyst'
  | 'policy_writer';

export interface AiNavigationLink {
  label: string;
  section: string;
  description?: string;
}

export interface AiExportDataset {
  title: string;
  filename: string;
  columns: string[];
  rows: Array<Array<string | number>>;
  rightAlignedCols?: number[];
}

export interface AiChartSeries {
  key: string;
  label: string;
  color: string;
}

export interface AiChartData {
  title: string;
  subtitle?: string;
  xKey: string;
  series: AiChartSeries[];
  data: Array<Record<string, string | number>>;
}

export interface AiRichMetadata {
  navigationLinks?: AiNavigationLink[];
  exportDataset?: AiExportDataset | null;
  chartData?: AiChartData | null;
}

export interface AiChatSessionItem {
  id: number;
  title: string;
  persona: AiPersonaKey;
  model: string;
  updated_at: string;
  created_at: string;
}

export interface AiChatMessageItem {
  id: number;
  session_id: number;
  role: 'user' | 'model';
  model_used: string;
  mode: AiChatMode;
  content: string;
  metadata?: AiRichMetadata | null;
  created_at: string;
}

export interface AiChatResponse {
  sessionId: number;
  modelUsed: string;
  persona: AiPersonaKey;
  reply: string;
  metadata?: AiRichMetadata | null;
  messages: AiChatMessageItem[];
}

export type StudentVoiceCategory =
  | 'bullying'
  | 'safety'
  | 'academic'
  | 'wellbeing'
  | 'lost_found'
  | 'suggestion'
  | 'other';

export type StudentVoiceUrgency = 'low' | 'medium' | 'high' | 'critical';

export type StudentVoiceStatus =
  | 'open'
  | 'investigating'
  | 'action_taken'
  | 'resolved'
  | 'dismissed';

export interface StudentVoiceReport {
  id: number;
  school_id: number;
  ticket_code: string;
  category: StudentVoiceCategory;
  urgency: StudentVoiceUrgency;
  title: string;
  description: string;
  location?: string;
  incident_date?: string;
  is_anonymous: boolean;
  reporter_name?: string;
  reporter_role?: string;
  reporter_grade?: string;
  reporter_student_id?: number | null;
  status: StudentVoiceStatus;
  admin_notes?: string;
  action_taken?: string;
  resolved_by_name?: string;
  resolved_at?: string;
  lost_found_item_type?: 'lost' | 'found';
  lost_found_item_name?: string;
  lost_found_status?: 'reported' | 'claimed' | 'handed_over';
  created_at: string;
  updated_at?: string;
}

export type RecentActivityCategory = 'admission' | 'payment' | 'exam' | 'attendance' | 'staff' | 'system';

export interface RecentActivityEvent {
  id: string;
  category: RecentActivityCategory;
  title: string;
  detail: string;
  actor: string;
  timestamp: string;
  targetSection: string;
}

export type DataImportCategory =
  | 'students'
  | 'payments'
  | 'staff'
  | 'courses'
  | 'grades'
  | 'expenses'
  | 'library'
  | 'enquiries';

export interface DataImportResult {
  category: DataImportCategory;
  totalRows: number;
  insertedCount: number;
  updatedCount: number;
  skippedCount: number;
  warnings: string[];
  summary: string;
}

export interface VisionScanResult {
  detectedCategory: DataImportCategory;
  confidenceScore: number;
  summary: string;
  headers: string[];
  rows: Array<Record<string, unknown>>;
  rawExtractedCount?: number;
}

export interface SchoolBackupSettings {
  school_id: number;
  auto_backup_enabled: boolean;
  backup_frequency: 'Every Day' | 'Every 12 Hours' | 'Weekly';
  cloud_sync_enabled: boolean;
  email_backup_enabled: boolean;
  sender_email: string;
  recipient_emails: string;
  mail_server: string;
  mail_port: number;
  backup_folder_label: string;
  last_backup_at: string | null;
}

export interface SchoolBackupItem {
  id: number;
  file_name: string;
  backup_type: 'Automatic' | 'Manual' | 'Pre-Restore';
  record_summary: string;
  total_records: number;
  size_bytes: number;
  checksum: string;
  created_by_name: string;
  cloud_synced: boolean;
  emailed_at: string | null;
  created_at: string;
}

export interface SchoolBackupsResponse {
  settings: SchoolBackupSettings;
  history: SchoolBackupItem[];
  recoveryKeyHint: string;
}

export interface LicenseInquiryPayload {
  school_name: string;
  contact_name: string;
  email: string;
  phone: string;
  country?: string;
  student_count?: string;
  edition: '30-Day Trial' | 'Starter' | 'Growth' | 'Cloud Termly' | 'Enterprise' | 'One-Time Lifetime';
  preferred_channel?: 'WhatsApp' | 'Phone Call' | 'Email';
  notes?: string;
}

export interface LicenseInquiryResponse {
  ticket_code: string;
  edition: string;
  status: string;
  message: string;
}

export type GraduationTemplateKey = 'diploma' | 'completion' | 'honours' | 'leadership';

export interface GraduationCandidateItem {
  student_id: number;
  student_code: string;
  first_name: string;
  last_name: string;
  grade_level: string;
  section: string;
  status: string;
  photo_url?: string;
  enrollment_date: string;
  graded_subjects: number;
  cumulative_average: number;
  cumulative_gpa: number;
  suggested_honours: string;
  issued_certificates_count: number;
}

export interface GraduationCertificateItem {
  id: number;
  school_id: number;
  student_id: number;
  student_code: string;
  student_name: string;
  grade_level: string;
  section: string;
  student_status: string;
  photo_url?: string;
  certificate_no: string;
  template_key: GraduationTemplateKey;
  award_title: string;
  honours_label: string;
  graduation_year: string;
  issued_date: string;
  citation_text: string;
  cumulative_average: number;
  cumulative_gpa: number;
  issued_by_name: string;
  verification_hash: string;
  created_at: string;
}

export interface VisionScanImportResponse {
  category: string;
  summary: string;
  headers: string[];
  rows: Array<Record<string, string>>;
  warnings?: string[];
}

export interface PendingPaymentRecoveryItem {
  id: number;
  invoice_id: number;
  reference: string;
  amount: number;
  currency: string;
  channel: string;
  authorization_url: string;
  status: string;
  recovery_note?: string;
  created_at: string;
  invoice_number: string;
  invoice_description: string;
  due_date: string;
  invoice_status: string;
  student_id: number;
  student_code: string;
  first_name: string;
  last_name: string;
  grade_level: string;
  section: string;
}

export interface CanteenItem {
  id: number;
  school_id: number;
  item_code: string;
  name: string;
  category: string;
  unit_price: number;
  available_qty: number;
  meal_slot: string;
  dietary_tag: string;
  status: 'Available' | 'Sold Out' | 'Paused';
  is_special?: number | boolean;
  special_note?: string;
  created_at: string;
  updated_at?: string;
}

export interface CanteenSale {
  id: number;
  school_id: number;
  item_id: number | null;
  item_name: string;
  student_id?: number | null;
  student_name: string;
  student_code?: string;
  buyer_label: string;
  quantity: number;
  unit_price: number;
  total_amount: number;
  payment_method: string;
  stock_before?: number;
  stock_after?: number;
  inventory_note?: string;
  served_by?: string;
  order_status?: 'Pending' | 'Preparing' | 'Prepared' | 'Ready for Pickup' | 'Picked Up' | 'Completed';
  order_type?: 'Pre-order' | 'Counter POS';
  pickup_time?: string;
  pickup_code?: string;
  pickup_notes?: string;
  sold_at: string;
}

export interface CanteenDailyPerformancePoint {
  hour: number;
  label: string;
  transactions: number;
  portions: number;
  revenue: number;
  preorders: number;
  counterSales: number;
}

export interface CanteenDailyPerformance {
  date: string;
  todayRevenue: number;
  todayTransactions: number;
  todayPortions: number;
  todayPreorders: number;
  peakHour: string;
  series: CanteenDailyPerformancePoint[];
}

export interface VisitorPass {
  id: number;
  school_id: number;
  pass_code: string;
  visitor_name: string;
  phone: string;
  id_number: string;
  purpose: string;
  host_name: string;
  vehicle_plate: string;
  badge_number: string;
  check_in_at: string;
  check_out_at?: string | null;
  status: 'Checked In' | 'Checked Out' | 'Escorted';
  security_officer: string;
  notes: string;
  created_at: string;
}

export interface SchoolClub {
  id: number;
  school_id: number;
  name: string;
  category: string;
  patron_teacher_id?: number | null;
  patron_name: string;
  meeting_day: string;
  meeting_time: string;
  venue: string;
  description: string;
  max_members: number;
  member_count?: number;
  created_at: string;
}

export interface ClubMembership {
  id: number;
  school_id: number;
  club_id: number;
  student_id: number;
  student_code?: string;
  first_name?: string;
  last_name?: string;
  grade_level?: string;
  section?: string;
  photo_url?: string;
  role_in_club: string;
  joined_date: string;
  created_at: string;
}

export interface ParentWardSummary {
  student_id: number;
  student_code: string;
  first_name: string;
  last_name: string;
  grade_level: string;
  section: string;
  status: string;
  photo_url?: string;
  unpaid_balance: number;
}

export interface ParentDirectoryEntry {
  key: string;
  guardian_name: string;
  mother_name?: string;
  guardian_phone: string;
  guardian_email: string;
  portal_email?: string;
  address?: string;
  has_portal_account: boolean;
  wards: ParentWardSummary[];
  total_unpaid_balance: number;
}

export interface SchoolDepartment {
  id: number;
  school_id: number;
  name: string;
  code: string;
  hod_teacher_id?: number | null;
  hod_name: string;
  faculty_group: string;
  description: string;
  staff_count?: number;
  course_count?: number;
  created_at: string;
}

export interface PaginatedResponse<T> {
  items: T[];
  total: number;
  page: number;
  limit: number;
  totalPages: number;
  summary?: Record<string, number>;
}

export interface ReportCardAiPromptPayload {
  student_name: string;
  grade_level: string;
  term: string;
  average_score?: number;
  class_rank?: string;
  attendance_rate?: number;
  conduct?: string;
  attitude?: string;
  interest?: string;
  tone?: 'encouraging' | 'excellence' | 'constructive' | 'holistic';
  subjects?: Array<{ title: string; score: number; grade: string }>;
}

export interface ReportCardAiResult {
  success: boolean;
  teacher_remarks: string;
  headteacher_remarks: string;
  conduct_recommendation: string;
  key_strengths: string[];
  note?: string;
}

export type CommunityBoardCategory = 'announcement' | 'event' | 'lost_found' | 'club_notice';
export type LostFoundStatus = 'lost' | 'found' | 'claimed';
export type CommunityBoardStatus = 'pending' | 'approved' | 'rejected';

export interface CommunityBoardPost {
  id: number;
  school_id: number;
  category: CommunityBoardCategory;
  title: string;
  description: string;
  author_name: string;
  author_role: string;
  author_contact?: string;
  event_date?: string;
  event_location?: string;
  lost_found_status?: LostFoundStatus;
  lost_found_item?: string;
  location_found?: string;
  photo_url?: string;
  status: CommunityBoardStatus;
  moderated_by?: string;
  created_at: string;
}

export interface FeeInstallmentPlan {
  id: number;
  school_id: number;
  invoice_id: number;
  invoice_number?: string;
  student_id?: number;
  student_name?: string;
  student_code?: string;
  installment_number: number;
  total_installments: number;
  due_date: string;
  amount: number;
  amount_paid: number;
  status: 'Pending' | 'Paid' | 'Overdue';
  paid_at?: string | null;
  created_at: string;
}

export interface ScholarshipRecord {
  id: number;
  school_id: number;
  student_id: number;
  student_code?: string;
  student_name?: string;
  grade_level?: string;
  scholarship_name: string;
  donor_or_type: 'Merit' | 'Need-Based' | 'Staff Dependent' | 'Athletic' | 'Government Bursary' | 'Alumni Endowment';
  discount_type: 'Percentage' | 'Fixed Amount';
  discount_value: number;
  academic_year: string;
  term: string;
  status: 'Active' | 'Revoked' | 'Graduated';
  notes?: string;
  created_at: string;
}

export interface CreateScholarshipPayload {
  student_id: number;
  scholarship_name: string;
  donor_or_type: ScholarshipRecord['donor_or_type'];
  discount_type: ScholarshipRecord['discount_type'];
  discount_value: number;
  academic_year: string;
  term: string;
  notes?: string;
  apply_to_invoices?: boolean;
}

export interface CreateInstallmentPlanPayload {
  installments_count: number;
  installments: Array<{
    due_date: string;
    amount: number;
  }>;
}

export interface PayPartialPayload {
  amount: number;
  payment_method?: string;
  note?: string;
}

export type CalendarEventCategory =
  | 'public_holiday'
  | 'non_public_holiday'
  | 'school_event'
  | 'academic_break'
  | 'exam'
  | 'homework'
  | 'community_event';

export interface SchoolCalendarEvent {
  id: number | string;
  school_id?: number;
  title: string;
  event_date: string;
  end_date?: string;
  category: CalendarEventCategory;
  is_public_holiday?: boolean;
  country_code?: string;
  location?: string;
  description?: string;
  target_section?: string;
  source?: 'custom' | 'holiday_engine' | 'exam' | 'homework' | 'community_board';
  created_by_name?: string;
  created_at?: string;
}

export interface CalendarFeedResponse {
  country_code: string;
  year: number;
  custom_events: SchoolCalendarEvent[];
  exams: SchoolCalendarEvent[];
  homeworks: SchoolCalendarEvent[];
  community_events: SchoolCalendarEvent[];
}

export type PlanKey = 'free' | 'basic' | 'standard' | 'pro';
export type LicenseMode = 'full' | 'grace' | 'read_only';

export interface SubscriptionPlanInfo {
  plan_key: PlanKey;
  name: string;
  description: string;
  price_ghs_monthly: number;
  price_ghs_yearly: number;
  price_usd_monthly: number;
  max_students: number;
  max_staff: number;
  max_campuses: number;
  offline_desktop_enabled: number;
  mobile_sync_enabled: number;
  ai_features_enabled: number;
  multi_branch_enabled: number;
  offline_grace_days: number;
  features: string[];
}

export interface LicensingStatusResponse {
  plan_key: PlanKey;
  plan_name: string;
  status: string;
  mode: LicenseMode;
  grace_days_remaining: number;
  max_students: number;
  current_students: number;
  offline_desktop_enabled: boolean;
  ai_features_enabled: boolean;
  multi_branch_enabled: boolean;
  current_period_end: string;
  grace_until: string;
  public_key_pem: string;
  active_license: Record<string, unknown> | null;
  transactions: Array<Record<string, unknown>>;
}

export interface SyncDeviceInfo {
  id: number;
  device_id: string;
  device_name: string;
  platform: string;
  app_version: string;
  last_cursor: number;
  last_seen_utc: string;
  status: 'Active' | 'Revoked';
}

export interface SyncStatusResponse {
  server_utc: string;
  latest_seq: number;
  open_conflicts: number;
  pending_outbox: number;
  devices: SyncDeviceInfo[];
}

export interface SyncConflictItem {
  id: number;
  conflict_uuid: string;
  device_id: string;
  table_name: string;
  record_uuid: string;
  record_id: number | null;
  resolution_policy: string;
  client_version: number;
  server_version: number;
  client_payload_json: string;
  server_payload_json: string;
  status: string;
  created_at: string;
}

export interface GradeLockRecord {
  id: number;
  term: string;
  grade_level: string;
  is_locked: number;
  locked_by_name: string;
  lock_reason: string;
  locked_at: string;
}

export interface FamilySiblingChild {
  id: number;
  student_code: string;
  first_name: string;
  last_name: string;
  full_name: string;
  grade_level: string;
  section: string;
  photo_url?: string;
  status: string;
  guardian_name: string;
  guardian_phone: string;
  unpaid_balance: number;
  average_score: number;
  attendance_rate: number;
}

export interface FamilySummaryResponse {
  children: FamilySiblingChild[];
  family_total_unpaid: number;
}

export interface EvaluatedDecisionAnswer {
  key: string;
  type: 'noul' | 'choice' | 'score';
  confidence: number;
  noul?: number;
  choice?: string;
  score?: number;
  normalizedScore?: number;
  probabilities?: Record<string, number>;
  legend?: Record<string, string>;
}

export interface DecisionEvaluateResponse {
  model: string;
  totalOutputTokens: number;
  answers: Record<string, EvaluatedDecisionAnswer>;
}

export interface AnalyzedDocumentResult {
  model: string;
  fileName: string;
  mimeType: string;
  documentType: string;
  summary: string;
  keyPoints: string[];
  extractedFields: Array<{ label: string; value: string }>;
  answer: string;
}

export interface SemanticSearchMatch {
  entityType: string;
  entityId: number;
  title: string;
  subtitle: string;
  targetSection: string;
  similarity: number;
}

export interface SemanticSearchResponse {
  model: string;
  totalEvaluated: number;
  matches: SemanticSearchMatch[];
}

export interface SearchGroundingLink {
  title: string;
  uri: string;
}

export interface SearchGroundingResponse {
  model: string;
  answer: string;
  sources: SearchGroundingLink[];
}

export interface MapsGroundingPlace {
  title: string;
  uri: string;
  reviewSnippets: string[];
}

export interface MapsGroundingResponse {
  model: string;
  answer: string;
  places: MapsGroundingPlace[];
}



