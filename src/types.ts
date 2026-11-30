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
  class_teacher_signature_url?: string;
  head_teacher_signature_url?: string;
  id_card_design?: IdCardDesign;
  r2_folder_prefix?: string;
  email_sender_name?: string;
  email_verified?: number;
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
  courses_count?: number;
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

export interface HomeworkItem {
  id: number;
  school_id: number;
  title: string;
  description: string;
  class_name: string;
  course_id: number | null;
  course_title?: string;
  teacher_id: number | null;
  teacher_name?: string;
  due_date: string;
  max_points: number;
  status: 'Active' | 'Closed';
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

export interface NotificationLogItem {
  id: number;
  recipient: string;
  channel: 'SMS' | 'Email' | 'WhatsApp';
  subject: string;
  message: string;
  status: string;
  preview_html?: string;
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

export type AppLanguage = 'en' | 'tw' | 'gaa' | 'ee';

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
  created_at: string;
}

export interface AiChatResponse {
  sessionId: number;
  modelUsed: string;
  persona: AiPersonaKey;
  reply: string;
  messages: AiChatMessageItem[];
}


