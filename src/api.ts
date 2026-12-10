import type {
  AdmissionEnquiry,
  AnalyticsSummary,
  AnnouncementItem,
  AssessmentSheetResponse,
  AssessmentType,
  AttendanceRecord,
  AttendanceReportRow,
  AttendanceStatus,
  AuditLogEntry,
  AuthUser,
  ClassResultsResponse,
  ClassSubjectMappingItem,
  Course,
  EducationLevelKey,
  ExamScheduleItem,
  ExamSeatingPlanItem,
  ExpenseRecord,
  FeeDeletionLog,
  FeeInvoice,
  FeeStructure,
  FinanceSummary,
  GlobalAnalyticsExportResponse,
  GlobalSearchResults,
  GradeRecord,
  GradingScaleBand,
  HealthRecordItem,
  HostelAllocation,
  HostelRoom,
  HomeworkItem,
  HomeworkSubmission,
  IdCardDesign,
  IntegrationsStatus,
  InventoryItem,
  LibraryBook,
  LibraryLoan,
  MatriculationOathRecord,
  ModuleKey,
  NotificationLogItem,
  OfficialTranscriptRecord,
  OverviewData,
  PayrollAttendancePreviewRow,
  PayrollRecord,
  PdfSignatoryCategory,
  PdfSignatoryConfig,
  PermissionMatrix,
  PortalUserRecord,
  QrScanResult,
  QuestionBankItem,
  QuestionScoreDetail,
  ReportScheduleItem,
  ResolvedPdfSignatoryPair,
  School,
  SchoolAlertSettings,
  SchoolClass,
  SchoolDocument,
  SchoolRole,
  SecurityStatus,
  SessionReportResponse,
  StaffAttendanceReportRow,
  StaffAttendanceResponse,
  StaffAttendanceRow,
  StaffAttendanceStatus,
  StaffEvaluationItem,
  StaffSignatoryCandidate,
  StatusCheckerSummary,
  StructuredQuestion,
  Student,
  StudentCensusResponse,
  StudentDossier,
  StudentVoiceReport,
  Teacher,
  TeacherProfile,
  TerminalReportData,
  TimetableEntry,
  TranscriptRequestItem,
  TransportAssignment,
  TransportRoute,
  DataImportCategory,
  DataImportResult,
  LicenseInquiryPayload,
  LicenseInquiryResponse,
  RecentActivityEvent,
  SchoolBackupItem,
  SchoolBackupSettings,
  SchoolBackupsResponse,
  UserAccountStatus,
  UserPreferences,
  UserRole,
  VisionScanResult,
  CommunityBoardCategory,
  CommunityBoardPost,
  CommunityBoardStatus,
  CreateInstallmentPlanPayload,
  CreateScholarshipPayload,
  FeeInstallmentPlan,
  LostFoundStatus,
  PayPartialPayload,
  ReportCardAiPromptPayload,
  ReportCardAiResult,
  ScholarshipRecord,
  CalendarEventCategory,
  CalendarFeedResponse,
  SchoolCalendarEvent,
  PendingPaymentRecoveryItem,
  CanteenItem,
  CanteenSale,
  VisitorPass,
  SchoolClub,
  ClubMembership,
  GraduationCandidateItem,
  GraduationCertificateItem,
  GraduationTemplateKey,
  ParentDirectoryEntry,
  SchoolDepartment,
  SubscriptionPlanInfo,
  LicensingStatusResponse,
  PlanKey,
  SyncStatusResponse,
  SyncConflictItem,
  GradeLockRecord,
  FamilySummaryResponse,
} from './types';
import {
  clearCachedEncryptionKey,
  encryptSensitivePayload,
  isWebCryptoAvailable,
} from './utils/crypto';
import { actionProgressBus } from './context/ActionProgressContext';

// In-memory session token fallback + HttpOnly Partitioned session cookie persistence
let authToken: string | null = null;
let sessionExpiredHandler: (() => void) | null = null;

export function setAuthToken(token: string | null) {
  authToken = token;
  if (typeof window !== 'undefined' && token) {
    const desktopBridge = (window as unknown as { sirbusDesktop?: { setCloudSession?: (t: { local_token: string; cloud_token: string }) => Promise<unknown> } }).sirbusDesktop;
    if (desktopBridge?.setCloudSession) {
      desktopBridge.setCloudSession({ local_token: token, cloud_token: token }).catch(() => {});
    }
  }
}

export function getAuthToken(): string | null {
  return authToken;
}

export function setSessionExpiredHandler(handler: (() => void) | null) {
  sessionExpiredHandler = handler;
}

function resolveMutationLabel(url: string, method: string): string | null {
  const m = method.toUpperCase();
  if (m === 'GET' || m === 'HEAD') return null;
  if (
    url.includes('/api/ai/') ||
    url.includes('/api/i18n/') ||
    url.includes('/api/auth/logout') ||
    url.includes('/api/notifications/dismiss')
  ) {
    return null;
  }
  if (url.includes('/api/data/import')) return 'Validating & importing records...';
  if (url.includes('/api/admin/backup') || url.includes('/api/admin/restore')) return 'Processing school archive...';
  if (url.includes('/students')) return m === 'DELETE' ? 'Removing student record...' : 'Saving student record...';
  if (url.includes('/invoices') || url.includes('/fee') || url.includes('/pay')) return 'Recording financial transaction...';
  if (url.includes('/grades')) return 'Posting academic assessment marks...';
  if (url.includes('/attendance')) return 'Submitting attendance register...';
  if (url.includes('/payroll')) return 'Processing payroll action...';
  if (url.includes('/school/')) return 'Updating institutional settings...';
  if (url.includes('/public/license-inquiry')) return 'Submitting license request...';
  return m === 'DELETE' ? 'Removing record...' : 'Saving changes...';
}

async function request<T>(url: string, options?: RequestInit): Promise<T> {
  const method = String(options?.method || 'GET').toUpperCase();
  const progressLabel = resolveMutationLabel(url, method);
  const progressId = progressLabel ? actionProgressBus.start(progressLabel) : null;

  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
    'X-Requested-With': 'XMLHttpRequest',
  };
  if (authToken) {
    headers['Authorization'] = `Bearer ${authToken}`;
  }
  try {
    const res = await fetch(url, {
      credentials: 'include',
      ...options,
      headers: {
        ...headers,
        ...(options?.headers as Record<string, string> | undefined),
      },
    });
    const data = await res.json();
    if (!res.ok) {
      if (
        res.status === 401 &&
        !url.startsWith('/api/auth/login') &&
        !url.startsWith('/api/auth/register-school') &&
        !url.startsWith('/api/auth/demo-session') &&
        !url.startsWith('/api/auth/send-signup-otp') &&
        !url.startsWith('/api/auth/verify-signup-otp') &&
        !url.startsWith('/api/auth/request-reset') &&
        !url.startsWith('/api/auth/reset-password') &&
        !url.startsWith('/api/auth/me')
      ) {
        authToken = null;
        clearCachedEncryptionKey();
        sessionExpiredHandler?.();
      }
      throw new Error(data.error || `Request failed (${res.status})`);
    }
    if (progressId !== null) {
      actionProgressBus.succeed(
        progressId,
        method === 'DELETE' ? 'Removed successfully' : 'Saved cleanly'
      );
    }
    return data as T;
  } catch (err: unknown) {
    if (progressId !== null) {
      actionProgressBus.fail(
        progressId,
        'Operation failed',
        err instanceof Error ? err.message : 'Unable to save changes'
      );
    }
    throw err;
  }
}

async function encryptedRequest<T>(
  url: string,
  method: 'POST' | 'PUT' | 'PATCH',
  payload: unknown
): Promise<T> {
  if (!isWebCryptoAvailable()) {
    return request<T>(url, {
      method,
      body: JSON.stringify(payload ?? {}),
    });
  }
  const sendEncrypted = async () => {
    const envelope = await encryptSensitivePayload(payload ?? {}, method, url);
    return request<T>(url, {
      method,
      headers: {
        'X-Payload-Encrypted': '1',
      },
      body: JSON.stringify(envelope),
    });
  };
  try {
    return await sendEncrypted();
  } catch (err) {
    // Retry once with refreshed server ECDH public key if server restarted/rotated keys
    if (err instanceof Error && err.message.toLowerCase().includes('decrypt')) {
      clearCachedEncryptionKey();
      return await sendEncrypted();
    }
    throw err;
  }
}

export const api = {
  // Auth, School Registration & Password Recovery
  sendSignupOtp: (payload: { email: string; school_name?: string }) =>
    request<{
      sent: boolean;
      email: string;
      expiresInMinutes: number;
      provider: string;
      delivered: boolean;
      message: string;
      demo_otp_code?: string;
    }>('/api/auth/send-signup-otp', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  verifySignupOtp: (payload: { email: string; otp_code: string }) =>
    request<{ verified: boolean; email: string; verification_token: string }>('/api/auth/verify-signup-otp', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  registerSchool: (payload: {
    school_name: string;
    district: string;
    phone: string;
    email: string;
    password: string;
    full_name: string;
    plan: string;
    educational_levels: EducationLevelKey[];
    enabled_modules?: Partial<Record<ModuleKey, boolean>>;
    otp_verification_token?: string;
  }) =>
    request<{ token: string; user: AuthUser; school: School }>('/api/auth/register-school', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  login: (payload: { role: UserRole; identifier: string; password: string; school_slug?: string }) =>
    request<{ token: string; user: AuthUser; school: School }>('/api/auth/login', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  demoLogin: (role: UserRole, staff_type?: string, role_slug?: string) =>
    request<{ token: string; user: AuthUser; school: School }>('/api/auth/demo-session', {
      method: 'POST',
      body: JSON.stringify({ role, staff_type, role_slug }),
    }),

  requestPasswordReset: (payload: { email: string; school_slug?: string }) =>
    request<{ requested: boolean; message: string; demo_reset_code?: string }>('/api/auth/request-reset', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  resetPassword: (payload: { email: string; reset_code: string; new_password: string }) =>
    request<{ reset: boolean }>('/api/auth/reset-password', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  getSessionStatus: () =>
    request<{ authenticated: boolean; user: AuthUser | null; school: School | null }>('/api/auth/session'),
  getMe: () => request<{ user: AuthUser; school: School }>('/api/auth/me'),
  logout: () => request<{ loggedOut: boolean }>('/api/auth/logout', { method: 'POST' }),
  updateProfile: (payload: { full_name?: string; avatar_url?: string; signature_url?: string }) =>
    request<{ user: AuthUser; school: School }>('/api/auth/profile', {
      method: 'PUT',
      body: JSON.stringify(payload),
    }),
  getSecurityStatus: () => request<SecurityStatus>('/api/security/status'),
  changePassword: (payload: { current_password: string; new_password: string }) =>
    encryptedRequest<{ changed: boolean }>('/api/auth/change-password', 'POST', payload),

  // Overview & Notifications
  getOverview: () => request<OverviewData>('/api/overview'),
  dismissNotification: (key: string) =>
    request<{ dismissed: boolean; key: string }>('/api/notifications/dismiss', {
      method: 'POST',
      body: JSON.stringify({ key }),
    }),
  restoreNotifications: () =>
    request<{ restored: boolean }>('/api/notifications/restore', { method: 'POST' }),
  createDeadline: (payload: { title: string; due_date: string; description: string }) =>
    request<{ id: number; title: string; due_date: string; description: string }>('/api/deadlines', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
  globalSearch: (q: string) =>
    request<GlobalSearchResults>(`/api/search?q=${encodeURIComponent(q)}`),

  // Ghana Educational Levels & Active Classes
  getClasses: (includeInactive = false) =>
    request<SchoolClass[]>(`/api/classes${includeInactive ? '?all=1' : ''}`),
  createClass: (payload: {
    level_key: EducationLevelKey;
    name: string;
    section?: string;
    capacity?: number;
    class_teacher_id?: number | null;
  }) => request<SchoolClass>('/api/classes', { method: 'POST', body: JSON.stringify(payload) }),
  updateClass: (
    id: number,
    payload: {
      name: string;
      section?: string;
      capacity?: number;
      class_teacher_id?: number | null;
      is_active?: number;
    }
  ) => request<SchoolClass>(`/api/classes/${id}`, { method: 'PUT', body: JSON.stringify(payload) }),

  // Students, Admissions & Promotion (with controlled Archive & Restore)
  getStudents: (params?: { q?: string; grade?: string; status?: string; archived?: boolean }) => {
    const sp = new URLSearchParams();
    if (params?.q) sp.set('q', params.q);
    if (params?.grade) sp.set('grade', params.grade);
    if (params?.status) sp.set('status', params.status);
    if (params?.archived) sp.set('archived', '1');
    const qs = sp.toString();
    return request<Student[]>(`/api/students${qs ? `?${qs}` : ''}`);
  },
  getStudentsPaginated: (params?: {
    q?: string;
    grade?: string;
    status?: string;
    archived?: boolean;
    page?: number;
    limit?: number;
  }) => {
    const sp = new URLSearchParams();
    if (params?.q) sp.set('q', params.q);
    if (params?.grade) sp.set('grade', params.grade);
    if (params?.status) sp.set('status', params.status);
    if (params?.archived) sp.set('archived', '1');
    sp.set('page', String(params?.page || 1));
    sp.set('limit', String(params?.limit || 25));
    return request<import('./types').PaginatedResponse<Student>>(`/api/students?${sp.toString()}`);
  },
  getStudentDossier: (id: number) => request<StudentDossier>(`/api/students/${id}/dossier`),
  createStudent: (payload: Partial<Student> & { portal_password?: string; sibling_of_student_id?: number }) =>
    encryptedRequest<Student>('/api/students', 'POST', payload),
  updateStudent: (id: number, payload: Partial<Student>) =>
    encryptedRequest<Student>(`/api/students/${id}`, 'PUT', payload),
  deleteStudent: (id: number) =>
    request<{ deleted: boolean; archived?: boolean }>(`/api/students/${id}`, { method: 'DELETE' }),
  restoreStudent: (id: number) =>
    request<{ restored: boolean }>(`/api/students/${id}/restore`, { method: 'POST' }),
  promoteStudents: (payload: { student_ids: number[]; target_grade: string; target_section?: string }) =>
    encryptedRequest<{ promoted: number }>('/api/students/promote', 'POST', payload),

  // Enquiries
  getEnquiries: () => request<AdmissionEnquiry[]>('/api/enquiries'),
  lookupEnquiry: (enquiryNo: string) =>
    request<AdmissionEnquiry>(`/api/enquiries/lookup?enquiry_no=${encodeURIComponent(enquiryNo)}`),
  createEnquiry: (payload: Partial<AdmissionEnquiry>) =>
    request<AdmissionEnquiry>('/api/enquiries', { method: 'POST', body: JSON.stringify(payload) }),
  updateEnquiryStatus: (id: number, status: string) =>
    request<AdmissionEnquiry>(`/api/enquiries/${id}`, {
      method: 'PATCH',
      body: JSON.stringify({ status }),
    }),

  // Teachers / Staff & Payroll
  getTeachers: (params?: { q?: string; department?: string; staff_type?: string; status?: string }) => {
    const sp = new URLSearchParams();
    if (params?.q) sp.set('q', params.q);
    if (params?.department) sp.set('department', params.department);
    if (params?.staff_type) sp.set('staff_type', params.staff_type);
    if (params?.status) sp.set('status', params.status);
    const qs = sp.toString();
    return request<Teacher[]>(`/api/teachers${qs ? `?${qs}` : ''}`);
  },
  getTeachersPaginated: (params?: {
    q?: string;
    department?: string;
    staff_type?: string;
    status?: string;
    page?: number;
    limit?: number;
  }) => {
    const sp = new URLSearchParams();
    if (params?.q) sp.set('q', params.q);
    if (params?.department) sp.set('department', params.department);
    if (params?.staff_type) sp.set('staff_type', params.staff_type);
    if (params?.status) sp.set('status', params.status);
    sp.set('page', String(params?.page || 1));
    sp.set('limit', String(params?.limit || 25));
    return request<import('./types').PaginatedResponse<Teacher>>(`/api/teachers?${sp.toString()}`);
  },
  getTeacherProfile: (id: number) => request<TeacherProfile>(`/api/teachers/${id}/profile`),
  createTeacher: (payload: Partial<Teacher>) =>
    encryptedRequest<Teacher>('/api/teachers', 'POST', payload),
  updateTeacher: (id: number, payload: Partial<Teacher>) =>
    encryptedRequest<Teacher>(`/api/teachers/${id}`, 'PUT', payload),
  deleteTeacher: (id: number) =>
    request<{ deleted: boolean }>(`/api/teachers/${id}`, { method: 'DELETE' }),

  getPayroll: (month: string) => request<PayrollRecord[]>(`/api/payroll?month=${encodeURIComponent(month)}`),
  getPayrollAttendancePreview: (month: string) =>
    request<PayrollAttendancePreviewRow[]>(`/api/payroll/attendance-preview?month=${encodeURIComponent(month)}`),
  generatePayroll: (
    pay_month: string,
    policy?: {
      standard_allowance?: number;
      statutory_deduction?: number;
      late_penalty_per_day?: number;
      overtime_hourly_rate?: number;
      deduct_absent?: boolean;
    }
  ) =>
    encryptedRequest<{ generated: number; month: string; attendanceSynced?: boolean }>(
      '/api/payroll/generate',
      'POST',
      { pay_month, ...(policy || {}) }
    ),
  paySalary: (id: number) =>
    encryptedRequest<PayrollRecord>(`/api/payroll/${id}/pay`, 'PATCH', {}),

  // Courses
  getCourses: () => request<Course[]>('/api/courses'),
  createCourse: (payload: Partial<Course>) =>
    request<Course>('/api/courses', { method: 'POST', body: JSON.stringify(payload) }),
  updateCourse: (id: number, payload: Partial<Course>) =>
    request<Course>(`/api/courses/${id}`, { method: 'PUT', body: JSON.stringify(payload) }),
  deleteCourse: (id: number) =>
    request<{ deleted: boolean }>(`/api/courses/${id}`, { method: 'DELETE' }),

  getCourseEnrollments: (courseId: number) =>
    request<Student[]>(`/api/courses/${courseId}/enrollments`),
  enrollStudentInCourse: (courseId: number, studentId: number) =>
    request<{ enrolled: boolean }>(`/api/courses/${courseId}/enrollments`, {
      method: 'POST',
      body: JSON.stringify({ student_id: studentId }),
    }),
  unenrollStudentFromCourse: (courseId: number, studentId: number) =>
    request<{ removed: boolean }>(`/api/courses/${courseId}/enrollments/${studentId}`, {
      method: 'DELETE',
    }),

  // Attendance & QR Scan
  getAttendance: (courseId: number, date: string) =>
    request<AttendanceRecord[]>(`/api/attendance?course_id=${courseId}&date=${encodeURIComponent(date)}`),
  getAttendancePaginated: (params: {
    courseId: number;
    date: string;
    q?: string;
    status?: string;
    page?: number;
    limit?: number;
  }) => {
    const sp = new URLSearchParams({
      course_id: String(params.courseId),
      date: params.date,
      page: String(params.page || 1),
      limit: String(params.limit || 25),
    });
    if (params.q) sp.set('q', params.q);
    if (params.status && params.status !== 'All') sp.set('status', params.status);
    return request<import('./types').PaginatedResponse<AttendanceRecord>>(`/api/attendance?${sp.toString()}`);
  },
  saveAttendanceBulk: (
    courseId: number,
    date: string,
    records: Array<{ student_id: number; status: AttendanceStatus; remarks?: string }>,
    notify_parents = true
  ) =>
    request<{
      saved: number;
      absent_alerts_sent?: number;
      absent_wa_links?: Array<{ student_name: string; wa_url: string; channel: string }>;
    }>('/api/attendance/bulk', {
      method: 'POST',
      body: JSON.stringify({ course_id: courseId, date, records, notify_parents }),
    }),
  scanAttendanceQr: (courseId: number, date: string, qrPayload: string, enrollIfMissing = false) =>
    request<QrScanResult>('/api/attendance/scan', {
      method: 'POST',
      body: JSON.stringify({
        course_id: courseId,
        date,
        qr_payload: qrPayload,
        enroll_if_missing: enrollIfMissing,
      }),
    }),

  // Staff & Non-Teaching Workers Attendance
  getStaffAttendance: (date: string, staffType = 'All') => {
    const sp = new URLSearchParams({ date });
    if (staffType && staffType !== 'All') sp.set('staff_type', staffType);
    return request<StaffAttendanceResponse>(`/api/staff-attendance?${sp.toString()}`);
  },
  getStaffAttendancePaginated: (params: {
    date: string;
    staffType?: string;
    department?: string;
    status?: string;
    q?: string;
    page?: number;
    limit?: number;
  }) => {
    const sp = new URLSearchParams({
      date: params.date,
      page: String(params.page || 1),
      limit: String(params.limit || 25),
    });
    if (params.staffType && params.staffType !== 'All') sp.set('staff_type', params.staffType);
    if (params.department && params.department !== 'All') sp.set('department', params.department);
    if (params.status && params.status !== 'All') sp.set('status', params.status);
    if (params.q) sp.set('q', params.q);
    return request<StaffAttendanceResponse>(`/api/staff-attendance?${sp.toString()}`);
  },
  selfSignStaffAttendance: (payload: {
    action: 'sign_in' | 'sign_out';
    date?: string;
    remarks?: string;
    teacher_id?: number;
  }) =>
    request<StaffAttendanceRow>('/api/staff-attendance/self-sign', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
  saveStaffAttendanceBulk: (
    date: string,
    records: Array<{
      teacher_id: number;
      status: StaffAttendanceStatus;
      check_in_time?: string;
      check_out_time?: string;
      remarks?: string;
    }>
  ) =>
    request<{ saved: number }>('/api/staff-attendance/bulk', {
      method: 'POST',
      body: JSON.stringify({ date, records }),
    }),
  scanStaffAttendanceQr: (date: string, qrPayload: string) =>
    request<{
      teacher_id: number;
      employee_code: string;
      staff_name: string;
      staff_type: string;
      department: string;
      designation: string;
      date: string;
      status: StaffAttendanceStatus;
      check_in_time: string;
    }>('/api/staff-attendance/scan', {
      method: 'POST',
      body: JSON.stringify({ date, qr_payload: qrPayload }),
    }),
  getStaffAttendanceReport: (params?: { from?: string; to?: string; staff_type?: string; q?: string }) => {
    const sp = new URLSearchParams();
    if (params?.from) sp.set('from', params.from);
    if (params?.to) sp.set('to', params.to);
    if (params?.staff_type && params.staff_type !== 'All') sp.set('staff_type', params.staff_type);
    if (params?.q) sp.set('q', params.q);
    const qs = sp.toString();
    return request<StaffAttendanceReportRow[]>(`/api/staff-attendance/report${qs ? `?${qs}` : ''}`);
  },
  getStaffAttendanceReportPaginated: (params?: {
    from?: string;
    to?: string;
    staff_type?: string;
    q?: string;
    page?: number;
    limit?: number;
  }) => {
    const sp = new URLSearchParams();
    if (params?.from) sp.set('from', params.from);
    if (params?.to) sp.set('to', params.to);
    if (params?.staff_type && params.staff_type !== 'All') sp.set('staff_type', params.staff_type);
    if (params?.q) sp.set('q', params.q);
    sp.set('page', String(params?.page || 1));
    sp.set('limit', String(params?.limit || 25));
    return request<import('./types').PaginatedResponse<StaffAttendanceReportRow>>(
      `/api/staff-attendance/report?${sp.toString()}`
    );
  },
  sendSupervisorStaffAttendanceSummary: (date?: string) =>
    request<{
      sent: boolean;
      date: string;
      summary_text: string;
      wa_url: string;
      counts: { Present: number; Late: number; Absent: number; 'On Leave': number; Excused: number; Unmarked: number };
      recipients_count: number;
    }>('/api/staff-attendance/send-supervisor-summary', {
      method: 'POST',
      body: JSON.stringify(date ? { date } : {}),
    }),

  // Marks, 30/70 Compiled Assessment Sheets & Terminal Report Sheet
  getAssessmentSheet: (courseId: number, term: string) =>
    request<AssessmentSheetResponse>(
      `/api/assessment-sheet?course_id=${courseId}&term=${encodeURIComponent(term)}`
    ),
  confirmAssessmentSheet: (payload: {
    course_id: number;
    term: string;
    assessment_name?: string;
    entries: Array<{ student_id: number; class_score: number; exam_score: number }>;
    notify_parents?: boolean;
  }) =>
    request<{
      confirmed: boolean;
      savedCount: number;
      course_title: string;
      term: string;
      notifications_sent?: number;
      wa_links?: Array<{ student_name: string; wa_url: string }>;
    }>('/api/assessment-sheet/confirm', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
  getGrades: (params?: { course_id?: number; term?: string }) => {
    const sp = new URLSearchParams();
    if (params?.course_id) sp.set('course_id', String(params.course_id));
    if (params?.term) sp.set('term', params.term);
    const qs = sp.toString();
    return request<GradeRecord[]>(`/api/grades${qs ? `?${qs}` : ''}`);
  },
  createGrade: (payload: {
    student_id: number;
    course_id: number;
    assessment_name: string;
    term: string;
    class_score?: number;
    exam_score?: number;
    score?: number;
    max_score?: number;
  }) => request<GradeRecord>('/api/grades', { method: 'POST', body: JSON.stringify(payload) }),
  updateGrade: (
    id: number,
    payload: {
      assessment_name: string;
      term: string;
      class_score?: number;
      exam_score?: number;
      score?: number;
      max_score?: number;
    }
  ) => request<GradeRecord>(`/api/grades/${id}`, { method: 'PUT', body: JSON.stringify(payload) }),
  deleteGrade: (id: number) =>
    request<{ deleted: boolean; archived?: boolean }>(`/api/grades/${id}`, { method: 'DELETE' }),

  getTerminalReport: (studentId: number, term: string) =>
    request<TerminalReportData>(
      `/api/terminal-report?student_id=${studentId}&term=${encodeURIComponent(term)}`
    ),
  getBulkTerminalReports: (gradeLevel: string, term: string) =>
    request<{
      school: School;
      grade_level: string;
      term: string;
      gradingScale: GradingScaleBand[];
      reports: TerminalReportData[];
    }>(
      `/api/terminal-report/bulk?grade_level=${encodeURIComponent(gradeLevel)}&term=${encodeURIComponent(term)}`
    ),
  updateTerminalReportMeta: (payload: {
    student_id: number;
    term: string;
    conduct: string;
    attitude: string;
    interest: string;
    teacher_remarks: string;
    promoted_to: string;
  }) =>
    request<{ saved: boolean }>('/api/terminal-report/meta', {
      method: 'PUT',
      body: JSON.stringify(payload),
    }),

  // Attendance Report, Class Results, Exam Schedules, Class-Subject Mapping & Session Report
  getAttendanceReport: (params?: { from?: string; to?: string; grade_level?: string; q?: string }) => {
    const sp = new URLSearchParams();
    if (params?.from) sp.set('from', params.from);
    if (params?.to) sp.set('to', params.to);
    if (params?.grade_level && params.grade_level !== 'All') sp.set('grade_level', params.grade_level);
    if (params?.q) sp.set('q', params.q);
    const qs = sp.toString();
    return request<AttendanceReportRow[]>(`/api/attendance/report${qs ? `?${qs}` : ''}`);
  },
  getAttendanceReportPaginated: (params?: {
    from?: string;
    to?: string;
    grade_level?: string;
    q?: string;
    page?: number;
    limit?: number;
  }) => {
    const sp = new URLSearchParams();
    if (params?.from) sp.set('from', params.from);
    if (params?.to) sp.set('to', params.to);
    if (params?.grade_level && params.grade_level !== 'All') sp.set('grade_level', params.grade_level);
    if (params?.q) sp.set('q', params.q);
    sp.set('page', String(params?.page || 1));
    sp.set('limit', String(params?.limit || 25));
    return request<import('./types').PaginatedResponse<AttendanceReportRow>>(
      `/api/attendance/report?${sp.toString()}`
    );
  },
  getClassResults: (gradeLevel: string, term: string) =>
    request<ClassResultsResponse>(
      `/api/class-results?grade_level=${encodeURIComponent(gradeLevel)}&term=${encodeURIComponent(term)}`
    ),
  getExamSchedules: (params?: { term?: string; class_name?: string }) => {
    const sp = new URLSearchParams();
    if (params?.term) sp.set('term', params.term);
    if (params?.class_name && params.class_name !== 'All') sp.set('class_name', params.class_name);
    const qs = sp.toString();
    return request<ExamScheduleItem[]>(`/api/exam-schedules${qs ? `?${qs}` : ''}`);
  },
  createExamSchedule: (payload: Partial<ExamScheduleItem>) =>
    request<ExamScheduleItem>('/api/exam-schedules', { method: 'POST', body: JSON.stringify(payload) }),
  updateExamSchedule: (id: number, payload: Partial<ExamScheduleItem>) =>
    request<ExamScheduleItem>(`/api/exam-schedules/${id}`, { method: 'PUT', body: JSON.stringify(payload) }),
  deleteExamSchedule: (id: number) =>
    request<{ deleted: boolean }>(`/api/exam-schedules/${id}`, { method: 'DELETE' }),

  // Automated Exam Hall Seating Plan Engine
  getExamSeatingPlans: () => request<ExamSeatingPlanItem[]>('/api/exam-seating-plans'),
  getExamSeatingPlan: (id: number) => request<ExamSeatingPlanItem>(`/api/exam-seating-plans/${id}`),
  generateExamSeatingPlan: (payload: {
    title: string;
    room_name: string;
    exam_date: string;
    session_time?: string;
    rows_count?: number;
    cols_count?: number;
    class_names: string[];
    seating_strategy?: import('./types').SeatingStrategyType;
    invigilator?: string;
    notes?: string;
    save_plan?: boolean;
  }) =>
    request<{
      plan: ExamSeatingPlanItem;
      conflicts: Array<{ student_code: string; student_name: string; conflict: string }>;
      overflowCount: number;
      assignedCount: number;
    }>('/api/exam-seating-plans/generate', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
  deleteExamSeatingPlan: (id: number) =>
    request<{ deleted: boolean }>(`/api/exam-seating-plans/${id}`, { method: 'DELETE' }),
  broadcastExamSeatingAlerts: (id: number, target: 'parents' | 'students' | 'both') =>
    request<{ sentCount: number; message: string }>(`/api/exam-seating-plans/${id}/broadcast-alerts`, {
      method: 'POST',
      body: JSON.stringify({ target }),
    }),
  updateExamSeatLiveStatus: (
    id: number,
    deskNumber: string,
    payload: {
      attendance_status?: 'present' | 'absent' | 'late';
      extra_booklets?: number;
      incident_notes?: string;
      incident_severity?: 'none' | 'minor' | 'disciplinary';
    }
  ) =>
    request<{ success: boolean; assignment: import('./types').ExamSeatAssignment }>(
      `/api/exam-seating-plans/${id}/seats/${encodeURIComponent(deskNumber)}`,
      {
        method: 'PATCH',
        body: JSON.stringify(payload),
      }
    ),

  // Student Voice & Campus Concerns (with Digital Lost & Found)
  getStudentVoiceReports: (filters?: { category?: string; status?: string; urgency?: string }) => {
    const params = new URLSearchParams();
    if (filters?.category && filters.category !== 'all') params.append('category', filters.category);
    if (filters?.status && filters.status !== 'all') params.append('status', filters.status);
    if (filters?.urgency && filters.urgency !== 'all') params.append('urgency', filters.urgency);
    const qs = params.toString() ? `?${params.toString()}` : '';
    return request<StudentVoiceReport[]>(`/api/student-voice${qs}`);
  },
  createStudentVoiceReport: (payload: Partial<StudentVoiceReport>) =>
    request<{ report: StudentVoiceReport; ticketCode: string }>('/api/student-voice', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
  updateStudentVoiceReport: (id: number, payload: Partial<StudentVoiceReport>) =>
    request<StudentVoiceReport>(`/api/student-voice/${id}`, {
      method: 'PATCH',
      body: JSON.stringify(payload),
    }),
  getStudentVoiceTicket: (ticketCode: string) =>
    request<StudentVoiceReport>(`/api/student-voice/ticket/${encodeURIComponent(ticketCode)}`),
  getClassSubjectMaps: (className?: string) => {
    const qs = className && className !== 'All' ? `?class_name=${encodeURIComponent(className)}` : '';
    return request<ClassSubjectMappingItem[]>(`/api/class-subject-maps${qs}`);
  },
  saveClassSubjectMap: (payload: {
    class_name: string;
    course_id: number;
    teacher_id?: number | null;
    is_mandatory?: boolean;
  }) => request<ClassSubjectMappingItem>('/api/class-subject-maps', { method: 'POST', body: JSON.stringify(payload) }),
  deleteClassSubjectMap: (id: number) =>
    request<{ deleted: boolean }>(`/api/class-subject-maps/${id}`, { method: 'DELETE' }),
  getSessionReport: (term?: string) => {
    const qs = term ? `?term=${encodeURIComponent(term)}` : '';
    return request<SessionReportResponse>(`/api/reports/session${qs}`);
  },

  // Fees, Fee Structures, Deletion Audit Logs, WhatsApp Reminders & Expenses
  getFeeStructures: () => request<FeeStructure[]>('/api/fee-structures'),
  createFeeStructure: (payload: Partial<FeeStructure>) =>
    request<FeeStructure>('/api/fee-structures', { method: 'POST', body: JSON.stringify(payload) }),
  updateFeeStructure: (id: number, payload: Partial<FeeStructure>) =>
    request<FeeStructure>(`/api/fee-structures/${id}`, { method: 'PUT', body: JSON.stringify(payload) }),
  deleteFeeStructure: (id: number) =>
    request<{ deleted: boolean }>(`/api/fee-structures/${id}`, { method: 'DELETE' }),

  getInvoices: (status?: string) => {
    const qs = status && status !== 'All' ? `?status=${encodeURIComponent(status)}` : '';
    return request<FeeInvoice[]>(`/api/invoices${qs}`);
  },
  getInvoicesPaginated: (params?: { status?: string; q?: string; grade?: string; page?: number; limit?: number }) => {
    const sp = new URLSearchParams();
    if (params?.status && params.status !== 'All') sp.set('status', params.status);
    if (params?.q) sp.set('q', params.q);
    if (params?.grade && params.grade !== 'All') sp.set('grade', params.grade);
    sp.set('page', String(params?.page || 1));
    sp.set('limit', String(params?.limit || 25));
    return request<import('./types').PaginatedResponse<FeeInvoice>>(`/api/invoices?${sp.toString()}`);
  },
  createInvoice: (payload: {
    student_id: number;
    description: string;
    amount: number;
    due_date: string;
    status: string;
  }) => request<FeeInvoice>('/api/invoices', { method: 'POST', body: JSON.stringify(payload) }),
  payInvoice: (id: number) =>
    request<FeeInvoice>(`/api/invoices/${id}/pay`, { method: 'PATCH' }),
  payInvoiceViaGateway: (
    id: number,
    payload: {
      gateway: 'paystack' | 'flutterwave' | 'mtn_momo' | 'vodafone_cash';
      phone_or_email?: string;
      force_retry?: boolean;
    }
  ) =>
    request<{
      success: boolean;
      reference: string;
      authorization_url: string;
      amount: number;
      currency: string;
      invoice_number: string;
    }>(`/api/invoices/${id}/pay-gateway`, {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
  getPendingRecoveryTransactions: () =>
    request<PendingPaymentRecoveryItem[]>('/api/payments/pending-recovery'),
  verifyPaystackPayment: (reference: string) =>
    request<{ success: boolean; status: string; invoice?: FeeInvoice; message: string }>(
      '/api/payments/paystack/verify',
      { method: 'POST', body: JSON.stringify({ reference }) }
    ),
  deleteInvoice: (id: number, reason = 'Administrative void') =>
    request<{ deleted: boolean; voided?: boolean }>(`/api/invoices/${id}`, {
      method: 'DELETE',
      body: JSON.stringify({ reason }),
    }),
  getFeeDeletionLogs: () => request<FeeDeletionLog[]>('/api/fee-deletion-logs'),
  sendWhatsAppFeeReminder: (payload: { invoice_id: number; custom_message?: string }) =>
    request<{ logged: boolean; whatsapp_url: string; message_preview: string; log: NotificationLogItem }>(
      '/api/invoices/whatsapp-reminder',
      { method: 'POST', body: JSON.stringify(payload) }
    ),

  getExpenses: () => request<ExpenseRecord[]>('/api/expenses'),
  getExpensesPaginated: (params?: {
    q?: string;
    category?: string;
    from?: string;
    to?: string;
    page?: number;
    limit?: number;
  }) => {
    const sp = new URLSearchParams();
    if (params?.q) sp.set('q', params.q);
    if (params?.category && params.category !== 'All') sp.set('category', params.category);
    if (params?.from) sp.set('from', params.from);
    if (params?.to) sp.set('to', params.to);
    sp.set('page', String(params?.page || 1));
    sp.set('limit', String(params?.limit || 25));
    return request<import('./types').PaginatedResponse<ExpenseRecord>>(`/api/expenses?${sp.toString()}`);
  },
  createExpense: (payload: Partial<ExpenseRecord>) =>
    request<ExpenseRecord>('/api/expenses', { method: 'POST', body: JSON.stringify(payload) }),
  updateExpense: (id: number, payload: Partial<ExpenseRecord>) =>
    request<ExpenseRecord>(`/api/expenses/${id}`, { method: 'PUT', body: JSON.stringify(payload) }),
  deleteExpense: (id: number) =>
    request<{ deleted: boolean; archived?: boolean }>(`/api/expenses/${id}`, { method: 'DELETE' }),
  getFinanceSummary: () => request<FinanceSummary>('/api/finance/summary'),

  // Timetable & Homework
  getTimetables: (className?: string) => {
    const qs = className && className !== 'All' ? `?class_name=${encodeURIComponent(className)}` : '';
    return request<TimetableEntry[]>(`/api/timetables${qs}`);
  },
  createTimetable: (payload: {
    day_of_week: string;
    period_label: string;
    start_time: string;
    end_time: string;
    class_name: string;
    course_id?: number | null;
    teacher_id?: number | null;
    room?: string;
  }) => request<TimetableEntry>('/api/timetables', { method: 'POST', body: JSON.stringify(payload) }),
  updateTimetable: (
    id: number,
    payload: Partial<{
      day_of_week: string;
      period_label: string;
      start_time: string;
      end_time: string;
      class_name: string;
      course_id: number | null;
      teacher_id: number | null;
      room: string;
    }>
  ) =>
    request<{
      entry: TimetableEntry;
      conflicts: Array<{
        id: number;
        class_name: string;
        period_label: string;
        start_time: string;
        end_time: string;
        teacher_id: number | null;
      }>;
    }>(`/api/timetables/${id}`, { method: 'PATCH', body: JSON.stringify(payload) }),
  deleteTimetable: (id: number) =>
    request<{ deleted: boolean }>(`/api/timetables/${id}`, { method: 'DELETE' }),

  getQuestionBanks: () => request<QuestionBankItem[]>('/api/question-banks'),
  createQuestionBank: (payload: {
    title: string;
    topic?: string;
    class_name?: string;
    course_id?: number | null;
    teacher_id?: number | null;
    questions: StructuredQuestion[];
  }) => request<QuestionBankItem>('/api/question-banks', { method: 'POST', body: JSON.stringify(payload) }),
  updateQuestionBank: (
    id: number,
    payload: Partial<{
      title: string;
      topic: string;
      class_name: string;
      course_id: number | null;
      questions: StructuredQuestion[];
    }>
  ) => request<{ updated: boolean; id: number; questions: StructuredQuestion[] }>(`/api/question-banks/${id}`, { method: 'PUT', body: JSON.stringify(payload) }),
  deleteQuestionBank: (id: number) =>
    request<{ deleted: boolean }>(`/api/question-banks/${id}`, { method: 'DELETE' }),

  extractHomeworkQuestionsFromDocument: (payload: {
    fileData?: string;
    textContent?: string;
    mimeType: string;
    fileName: string;
    startQuestion?: number;
    endQuestion?: number;
    assessmentType?: AssessmentType;
  }) =>
    request<{
      title: string;
      instructions: string;
      totalDetectedInDocument: number;
      rangeStart: number;
      rangeEnd: number;
      summary: string;
      questions: Array<StructuredQuestion & { number?: string }>;
    }>('/api/homework/vision-extract', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  getHomework: () => request<HomeworkItem[]>('/api/homework'),
  createHomework: (payload: {
    title: string;
    description?: string;
    class_name: string;
    course_id?: number | null;
    teacher_id?: number | null;
    due_date: string;
    max_points?: number;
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
    draw_count?: number;
    timetable_id?: number | null;
    scheduled_start_at?: string;
    scheduled_end_at?: string;
    enforce_time_window?: boolean;
  }) => request<HomeworkItem>('/api/homework', { method: 'POST', body: JSON.stringify(payload) }),
  updateHomework: (
    id: number,
    payload: Partial<{
      title: string;
      description: string;
      class_name: string;
      course_id: number | null;
      due_date: string;
      max_points: number;
      assessment_type: AssessmentType;
      term: string;
      questions: StructuredQuestion[];
      time_limit_minutes: number;
      seb_required: boolean;
      auto_grade: boolean;
      shuffle_questions: boolean;
      shuffle_options: boolean;
      show_score_immediately: boolean;
      question_bank_id: number | null;
      draw_count: number;
      timetable_id: number | null;
      scheduled_start_at: string;
      scheduled_end_at: string;
      enforce_time_window: boolean;
    }>
  ) => request<{ updated: boolean; id: number }>(`/api/homework/${id}`, { method: 'PUT', body: JSON.stringify(payload) }),
  downloadHomeworkSebConfig: async (id: number, title = 'assessment') => {
    const headers: Record<string, string> = {
      'X-Requested-With': 'XMLHttpRequest',
    };
    if (authToken) headers['Authorization'] = `Bearer ${authToken}`;
    const res = await fetch(`/api/homework/${id}/seb-config`, { headers, credentials: 'include' });
    if (!res.ok) throw new Error(`Unable to download SEB config (${res.status})`);
    const blob = await res.blob();
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${title.replace(/[^a-z0-9]+/gi, '_').toLowerCase() || 'exam'}_${id}.seb`;
    a.click();
    URL.revokeObjectURL(url);
  },
  startHomeworkSession: (homeworkId: number, studentId?: number) =>
    request<{
      started: boolean;
      sebVerified: boolean;
      startedAt: string;
      timeLimitMinutes: number;
      questions?: StructuredQuestion[];
      windowStatus?: string;
    }>(`/api/homework/${homeworkId}/start`, {
      method: 'POST',
      body: JSON.stringify(studentId ? { student_id: studentId } : {}),
    }),
  deleteHomework: (id: number) =>
    request<{ deleted: boolean }>(`/api/homework/${id}`, { method: 'DELETE' }),
  getHomeworkSubmissions: (homeworkId: number) =>
    request<HomeworkSubmission[]>(`/api/homework/${homeworkId}/submissions`),
  submitHomework: (
    homeworkId: number,
    payload: {
      student_id?: number;
      submission_text?: string;
      answers?: Record<string, string>;
      lockdown_confirmed?: boolean;
      ended_reason?: 'Submitted' | 'Time Expired' | 'Lockdown Exit Auto-Submit';
      tab_switches?: number;
      fullscreen_exits?: number;
    }
  ) =>
    request<{
      submitted: boolean;
      status: 'Submitted' | 'Graded';
      auto_score: number | null;
      max_points: number;
      has_theory: boolean;
      question_scores: Record<string, QuestionScoreDetail>;
      alert_dispatched?: { id: number; channel: string; wa_url: string } | null;
    }>(`/api/homework/${homeworkId}/submissions`, {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
  gradeHomeworkSubmission: (
    submissionId: number,
    payload: {
      score?: number;
      feedback: string;
      question_scores?: Record<string, QuestionScoreDetail>;
    }
  ) =>
    request<{ graded: boolean; score?: number; auto_score?: number; manual_score?: number }>(
      `/api/homework/submissions/${submissionId}/grade`,
      {
        method: 'PATCH',
        body: JSON.stringify(payload),
      }
    ),

  // Campus Operations: Library, Transport, Hostel, Inventory
  getLibraryBooks: () => request<LibraryBook[]>('/api/library/books'),
  createLibraryBook: (payload: Partial<LibraryBook>) =>
    request<LibraryBook>('/api/library/books', { method: 'POST', body: JSON.stringify(payload) }),
  updateLibraryBook: (id: number, payload: Partial<LibraryBook>) =>
    request<LibraryBook>(`/api/library/books/${id}`, { method: 'PUT', body: JSON.stringify(payload) }),
  deleteLibraryBook: (id: number) =>
    request<{ deleted: boolean }>(`/api/library/books/${id}`, { method: 'DELETE' }),
  getLibraryLoans: () => request<LibraryLoan[]>('/api/library/loans'),
  issueLibraryLoan: (payload: { book_id: number; student_id: number; due_date: string }) =>
    request<LibraryLoan>('/api/library/loans', { method: 'POST', body: JSON.stringify(payload) }),
  returnLibraryLoan: (id: number) =>
    request<{ returned: boolean }>(`/api/library/loans/${id}/return`, { method: 'PATCH' }),

  getTransportRoutes: () => request<TransportRoute[]>('/api/transport/routes'),
  createTransportRoute: (payload: Partial<TransportRoute>) =>
    request<TransportRoute>('/api/transport/routes', { method: 'POST', body: JSON.stringify(payload) }),
  updateTransportRoute: (id: number, payload: Partial<TransportRoute>) =>
    request<TransportRoute>(`/api/transport/routes/${id}`, { method: 'PUT', body: JSON.stringify(payload) }),
  deleteTransportRoute: (id: number) =>
    request<{ deleted: boolean }>(`/api/transport/routes/${id}`, { method: 'DELETE' }),
  getTransportAssignments: () => request<TransportAssignment[]>('/api/transport/assignments'),
  assignTransport: (payload: { route_id: number; student_id: number; pickup_stop: string }) =>
    request<{ assigned: boolean }>('/api/transport/assignments', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
  deleteTransportAssignment: (id: number) =>
    request<{ deleted: boolean }>(`/api/transport/assignments/${id}`, { method: 'DELETE' }),

  getHostelRooms: () => request<HostelRoom[]>('/api/hostel/rooms'),
  createHostelRoom: (payload: Partial<HostelRoom>) =>
    request<HostelRoom>('/api/hostel/rooms', { method: 'POST', body: JSON.stringify(payload) }),
  updateHostelRoom: (id: number, payload: Partial<HostelRoom>) =>
    request<HostelRoom>(`/api/hostel/rooms/${id}`, { method: 'PUT', body: JSON.stringify(payload) }),
  getHostelAllocations: () => request<HostelAllocation[]>('/api/hostel/allocations'),
  allocateHostel: (payload: { room_id: number; student_id: number; bed_no: string }) =>
    request<{ allocated: boolean }>('/api/hostel/allocations', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
  deleteHostelAllocation: (id: number) =>
    request<{ deleted: boolean }>(`/api/hostel/allocations/${id}`, { method: 'DELETE' }),

  getInventoryItems: () => request<InventoryItem[]>('/api/inventory'),
  createInventoryItem: (payload: Partial<InventoryItem>) =>
    request<InventoryItem>('/api/inventory', { method: 'POST', body: JSON.stringify(payload) }),
  updateInventoryItem: (id: number, payload: Partial<InventoryItem>) =>
    request<InventoryItem>(`/api/inventory/${id}`, { method: 'PUT', body: JSON.stringify(payload) }),
  updateInventoryQuantity: (id: number, quantity: number) =>
    request<InventoryItem>(`/api/inventory/${id}`, {
      method: 'PATCH',
      body: JSON.stringify({ quantity }),
    }),
  deleteInventoryItem: (id: number) =>
    request<{ deleted: boolean }>(`/api/inventory/${id}`, { method: 'DELETE' }),

  // Communications, Notification Logs, Documents & Analytics
  getAnnouncements: () => request<AnnouncementItem[]>('/api/announcements'),
  createAnnouncement: (payload: { title: string; audience: string; channel: string; body: string }) =>
    request<AnnouncementItem>('/api/announcements', { method: 'POST', body: JSON.stringify(payload) }),
  updateAnnouncement: (id: number, payload: { title: string; audience: string; channel: string; body: string }) =>
    request<AnnouncementItem>(`/api/announcements/${id}`, { method: 'PUT', body: JSON.stringify(payload) }),
  deleteAnnouncement: (id: number) =>
    request<{ deleted: boolean }>(`/api/announcements/${id}`, { method: 'DELETE' }),

  getAlertSettings: () => request<SchoolAlertSettings>('/api/alert-settings'),
  updateAlertSettings: (payload: Partial<SchoolAlertSettings>) =>
    request<SchoolAlertSettings>('/api/alert-settings', { method: 'PUT', body: JSON.stringify(payload) }),
  getNotificationLogs: (eventType?: string) => {
    const qs = eventType && eventType !== 'All' ? `?event_type=${encodeURIComponent(eventType)}` : '';
    return request<NotificationLogItem[]>(`/api/notification-logs${qs}`);
  },
  sendNotificationLog: (payload: {
    recipient?: string;
    channel: 'SMS' | 'Email' | 'WhatsApp';
    subject: string;
    message: string;
    target_group?: 'individual' | 'teaching_staff' | 'non_teaching_staff' | 'all_staff' | 'students' | 'parents';
  }) =>
    request<NotificationLogItem>('/api/notification-logs', { method: 'POST', body: JSON.stringify(payload) }),

  getDocuments: () => request<SchoolDocument[]>('/api/documents'),
  uploadDocument: (payload: {
    title: string;
    category: string;
    target_role: string;
    file_name: string;
    mime_type: string;
    content_base64: string;
  }) => request<SchoolDocument>('/api/documents', { method: 'POST', body: JSON.stringify(payload) }),
  downloadDocument: async (id: number, fileName: string) => {
    const headers: Record<string, string> = {
      'X-Requested-With': 'XMLHttpRequest',
    };
    if (authToken) headers['Authorization'] = `Bearer ${authToken}`;
    const res = await fetch(`/api/documents/${id}/download`, { headers, credentials: 'include' });
    if (!res.ok) {
      let msg = `Download failed (${res.status})`;
      try {
        const err = await res.json();
        if (err?.error) msg = err.error;
      } catch {
        // fallback message
      }
      throw new Error(msg);
    }
    const blob = await res.blob();
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = fileName;
    a.click();
    URL.revokeObjectURL(url);
  },
  deleteDocument: (id: number) =>
    request<{ deleted: boolean }>(`/api/documents/${id}`, { method: 'DELETE' }),

  getAnalyticsSummary: () => request<AnalyticsSummary>('/api/analytics/summary'),
  getMonthlyAttendance: () =>
    request<
      Array<{ month: string; label: string; present: number; late: number; absent: number; rate: number }>
    >('/api/analytics/monthly-attendance'),
  getStudentCensus: () => request<StudentCensusResponse>('/api/analytics/student-census'),
  getGlobalAnalyticsExport: () => request<GlobalAnalyticsExportResponse>('/api/analytics/global-export'),

  // User Preferences & Campus Portal Services
  getUserPreferences: () => request<UserPreferences>('/api/user/preferences'),
  saveUserPreferences: (payload: Partial<UserPreferences>) =>
    request<UserPreferences>('/api/user/preferences', {
      method: 'PUT',
      body: JSON.stringify(payload),
    }),

  getHealthRecords: () => request<HealthRecordItem[]>('/api/campus-services/health'),
  createHealthRecord: (payload: {
    student_name: string;
    grade_level?: string;
    visit_type: HealthRecordItem['visit_type'];
    symptoms: string;
    treatment?: string;
    nurse_name?: string;
    visit_date?: string;
  }) => request<HealthRecordItem>('/api/campus-services/health', { method: 'POST', body: JSON.stringify(payload) }),
  updateHealthRecordStatus: (id: number, payload: { status: HealthRecordItem['status']; treatment?: string }) =>
    request<HealthRecordItem>(`/api/campus-services/health/${id}`, { method: 'PATCH', body: JSON.stringify(payload) }),

  getTranscriptRequests: () => request<TranscriptRequestItem[]>('/api/campus-services/transcripts'),
  createTranscriptRequest: (payload: {
    requester_name?: string;
    student_code?: string;
    document_type: TranscriptRequestItem['document_type'];
    destination: string;
    delivery_method: TranscriptRequestItem['delivery_method'];
    notes?: string;
  }) =>
    request<TranscriptRequestItem>('/api/campus-services/transcripts', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
  updateTranscriptRequestStatus: (id: number, status: TranscriptRequestItem['status']) =>
    request<TranscriptRequestItem>(`/api/campus-services/transcripts/${id}`, {
      method: 'PATCH',
      body: JSON.stringify({ status }),
    }),
  getTranscriptRecord: (requestId: number) =>
    request<OfficialTranscriptRecord>(`/api/campus-services/transcripts/${requestId}/record`),
  getStudentTranscript: (studentCodeOrId: string | number) =>
    request<OfficialTranscriptRecord>(`/api/students/${encodeURIComponent(String(studentCodeOrId))}/transcript`),

  getStaffEvaluations: () => request<StaffEvaluationItem[]>('/api/campus-services/evaluations'),
  createStaffEvaluation: (payload: {
    teacher_id?: number | null;
    teacher_name?: string;
    subject_or_department?: string;
    clarity_rating: number;
    punctuality_rating: number;
    mastery_rating: number;
    comments?: string;
  }) =>
    request<StaffEvaluationItem>('/api/campus-services/evaluations', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  getReportSchedules: () => request<ReportScheduleItem[]>('/api/campus-services/report-schedules'),
  createReportSchedule: (payload: {
    title: string;
    module_key: string;
    frequency: ReportScheduleItem['frequency'];
    format: ReportScheduleItem['format'];
    recipient_email: string;
  }) =>
    request<ReportScheduleItem>('/api/campus-services/report-schedules', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
  updateReportSchedule: (id: number, payload: { is_active?: boolean; run_now?: boolean }) =>
    request<ReportScheduleItem>(`/api/campus-services/report-schedules/${id}`, {
      method: 'PATCH',
      body: JSON.stringify(payload),
    }),
  deleteReportSchedule: (id: number) =>
    request<{ deleted: boolean }>(`/api/campus-services/report-schedules/${id}`, { method: 'DELETE' }),

  getMatriculationOath: () =>
    request<{ myOath: MatriculationOathRecord | null; recentSigners: MatriculationOathRecord[] }>(
      '/api/campus-services/oath'
    ),
  signMatriculationOath: (payload: { signer_name?: string; oath_statement?: string }) =>
    request<MatriculationOathRecord>('/api/campus-services/oath', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  getStatusChecker: () => request<StatusCheckerSummary>('/api/campus-services/status'),

  // Governance: School Settings, ID Card Design, Cloud Integrations, Grading Scale, Levels, Modules, Roles, Users, Audit Logs & Backup
  getSchoolSettings: () => request<School>('/api/school/settings'),
  updateSchoolSettings: (payload: Partial<School>) =>
    request<School>('/api/school/settings', { method: 'PUT', body: JSON.stringify(payload) }),
  updatePaystackSettings: (payload: {
    paystack_public_key: string;
    paystack_secret_key?: string;
    paystack_enabled: boolean;
  }) =>
    request<{ success: boolean; school: School }>('/api/school/paystack', {
      method: 'PUT',
      body: JSON.stringify(payload),
    }),
  testPaystackSettings: () =>
    request<{
      success: boolean;
      operational: boolean;
      green_light: boolean;
      mode: string;
      message: string;
      details: { has_public_key: boolean; has_secret_key: boolean; enabled: boolean };
    }>('/api/school/paystack/test', { method: 'POST' }),
  updateIdCardDesign: (payload: IdCardDesign) =>
    request<School>('/api/school/id-card-design', { method: 'PUT', body: JSON.stringify(payload) }),
  getPdfSignatories: () =>
    request<{
      pdf_signatories: PdfSignatoryConfig;
      resolved_signatories: Record<PdfSignatoryCategory, ResolvedPdfSignatoryPair>;
      staff_candidates: StaffSignatoryCandidate[];
    }>('/api/school/pdf-signatories'),
  updatePdfSignatories: (payload: PdfSignatoryConfig) =>
    request<{
      school: School;
      pdf_signatories: PdfSignatoryConfig;
      resolved_signatories: Record<PdfSignatoryCategory, ResolvedPdfSignatoryPair>;
      staff_candidates: StaffSignatoryCandidate[];
    }>('/api/school/pdf-signatories', { method: 'PUT', body: JSON.stringify(payload) }),
  getIntegrationsStatus: () => request<IntegrationsStatus>('/api/integrations/status'),
  updateIntegrationsConfig: (payload: {
    r2_folder_prefix: string;
    email_sender_name: string;
    use_school_email_provider: boolean;
    email_smtp_host: string;
    email_smtp_port: number;
    email_smtp_user: string;
    email_smtp_password: string;
    use_school_sms_provider: boolean;
    sms_api_key: string;
    sms_sender_id: string;
  }) =>
    request<School>('/api/integrations/config', { method: 'PUT', body: JSON.stringify(payload) }),
  sendTestBrandedEmail: (to: string) =>
    request<{
      delivered: boolean;
      provider: string;
      previewHtml: string;
      error?: string;
    }>('/api/integrations/test-email', { method: 'POST', body: JSON.stringify({ to }) }),
  uploadStorageAsset: (payload: {
    data_url: string;
    category: 'students' | 'staff' | 'branding' | 'documents';
    file_name?: string;
  }) =>
    request<{ url: string; key: string | null; storageProvider: 'cloudflare-r2' | 'inline-preview' }>(
      '/api/storage/upload',
      { method: 'POST', body: JSON.stringify(payload) }
    ),
  getGradingScale: () => request<GradingScaleBand[]>('/api/school/grading-scale'),
  updateGradingScale: (bands: GradingScaleBand[]) =>
    request<GradingScaleBand[]>('/api/school/grading-scale', {
      method: 'PUT',
      body: JSON.stringify({ bands }),
    }),
  updateSchoolLevels: (
    educational_levels: EducationLevelKey[],
    options?: { sync_modules?: boolean; enabled_modules?: Record<ModuleKey, boolean> }
  ) =>
    request<School>('/api/school/levels', {
      method: 'PUT',
      body: JSON.stringify({
        educational_levels,
        ...(options?.sync_modules !== undefined ? { sync_modules: options.sync_modules } : {}),
        ...(options?.enabled_modules ? { enabled_modules: options.enabled_modules } : {}),
      }),
    }),
  updateSchoolModule: (module_key: ModuleKey, enabled: boolean) =>
    request<School>('/api/school/modules', {
      method: 'PUT',
      body: JSON.stringify({ module_key, enabled }),
    }),

  getRoles: () => request<SchoolRole[]>('/api/school/roles'),
  createRole: (payload: {
    name: string;
    base_type: UserRole;
    staff_type: string;
    description: string;
    permissions: PermissionMatrix;
  }) => request<SchoolRole>('/api/school/roles', { method: 'POST', body: JSON.stringify(payload) }),
  updateRole: (
    id: number,
    payload: { name: string; description: string; permissions: PermissionMatrix }
  ) => request<SchoolRole>(`/api/school/roles/${id}`, { method: 'PUT', body: JSON.stringify(payload) }),
  deleteRole: (id: number) =>
    request<{ deleted: boolean }>(`/api/school/roles/${id}`, { method: 'DELETE' }),

  getPortalUsers: () => request<PortalUserRecord[]>('/api/school/users'),
  createPortalUser: (payload: {
    email: string;
    password: string;
    role: UserRole;
    role_slug?: string;
    custom_role_id?: number | null;
    staff_type: string;
    full_name: string;
    identifier_code: string;
    linked_student_id?: number | null;
    linked_student_ids?: number[];
  }) => encryptedRequest<{ id: number; created: boolean }>('/api/school/users', 'POST', payload),
  updatePortalUser: (
    id: number,
    payload: {
      status?: UserAccountStatus;
      role_slug?: string;
      custom_role_id?: number | null;
      permission_overrides?: PortalUserRecord['permission_overrides'];
      linked_student_ids?: number[];
      unlock?: boolean;
    }
  ) => encryptedRequest<{ updated: boolean }>(`/api/school/users/${id}`, 'PATCH', payload),
  deletePortalUser: (id: number) =>
    request<{ deleted: boolean }>(`/api/school/users/${id}`, { method: 'DELETE' }),

  getAuditLogs: (params?: { module_key?: string; q?: string }) => {
    const sp = new URLSearchParams();
    if (params?.module_key && params.module_key !== 'All') sp.set('module_key', params.module_key);
    if (params?.q) sp.set('q', params.q);
    const qs = sp.toString();
    return request<AuditLogEntry[]>(`/api/audit-logs${qs ? `?${qs}` : ''}`);
  },
  getAuditLogsPaginated: (params?: {
    module_key?: string;
    action?: string;
    q?: string;
    page?: number;
    limit?: number;
  }) => {
    const sp = new URLSearchParams();
    if (params?.module_key && params.module_key !== 'All') sp.set('module_key', params.module_key);
    if (params?.action && params.action !== 'All') sp.set('action', params.action);
    if (params?.q) sp.set('q', params.q);
    sp.set('page', String(params?.page || 1));
    sp.set('limit', String(params?.limit || 25));
    return request<import('./types').PaginatedResponse<AuditLogEntry>>(`/api/audit-logs?${sp.toString()}`);
  },
  exportBackup: () => request<Record<string, unknown>>('/api/admin/backup'),
  restoreBackup: (payload: Record<string, unknown>) =>
    request<{ restored: boolean; school: School }>('/api/admin/restore', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  // Gemini Multi-Turn Campus AI Assistant
  getAiSessions: () => request<import('./types').AiChatSessionItem[]>('/api/ai/sessions'),
  getAiSessionMessages: (sessionId: number) =>
    request<{
      session: import('./types').AiChatSessionItem;
      messages: import('./types').AiChatMessageItem[];
    }>(`/api/ai/sessions/${sessionId}`),
  deleteAiSession: (sessionId: number) =>
    request<{ deleted: boolean }>(`/api/ai/sessions/${sessionId}`, { method: 'DELETE' }),
  sendAiChatMessage: (payload: {
    message: string;
    sessionId?: number | null;
    mode: import('./types').AiChatMode;
    persona: import('./types').AiPersonaKey;
  }) =>
    request<import('./types').AiChatResponse>('/api/ai/chat', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
  evaluateDecision: (payload: {
    preset?: 'student_voice_triage' | 'admission_readiness' | 'custom_rubric';
    voiceReportId?: number;
    inputText?: string;
    rubricLevels?: string[];
    categories?: Record<string, string>;
    yesNoInstruction?: string;
  }) =>
    request<import('./types').DecisionEvaluateResponse>('/api/ai/decisions/evaluate', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
  analyzeDocument: (payload: {
    documentId?: number;
    fileName?: string;
    mimeType?: string;
    fileData?: string;
    question?: string;
  }) =>
    request<import('./types').AnalyzedDocumentResult>('/api/ai/analyze-document', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
  semanticSearch: (payload: {
    query?: string;
    mediaBase64?: string;
    mediaMimeType?: string;
    scope?: 'all' | 'courses' | 'library' | 'documents' | 'announcements' | 'students' | 'staff';
    limit?: number;
  }) =>
    request<import('./types').SemanticSearchResponse>('/api/ai/semantic-search', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
  searchGrounding: (payload: { query: string }) =>
    request<import('./types').SearchGroundingResponse>('/api/ai/search-grounding', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
  mapsGrounding: (payload: { query: string; latLng?: { latitude: number; longitude: number } | null }) =>
    request<import('./types').MapsGroundingResponse>('/api/ai/maps-grounding', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  translateUiPack: (language: string, entries: Record<string, string>) =>
    request<{
      language: string;
      translations: Record<string, string>;
      cachedCount: number;
      translatedCount: number;
    }>('/api/i18n/translate-pack', {
      method: 'POST',
      body: JSON.stringify({ language, entries }),
    }),

  saveUiPack: (language: string, translations: Record<string, string>) =>
    request<{ saved: number }>('/api/i18n/save-pack', {
      method: 'POST',
      body: JSON.stringify({ language, translations }),
    }),

  // Real-time Activity Feed (Last 5 significant events)
  getRecentActivityFeed: () => request<RecentActivityEvent[]>('/api/activity-feed'),

  // Universal Clean Data Import Studio
  importCleanData: (payload: { category: DataImportCategory; rows: Array<Record<string, unknown>> }) =>
    request<DataImportResult>('/api/data/import', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
  scanImportDocument: (payload: { fileData: string; mimeType: string; fileName: string; categoryHint: DataImportCategory }) =>
    request<VisionScanResult>('/api/data/vision-scan', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  // School-Scoped Full Backup & Restore Suite
  getAdminBackups: () => request<SchoolBackupsResponse>('/api/admin/backups'),
  saveBackupSettings: (payload: Partial<SchoolBackupSettings>) =>
    request<SchoolBackupSettings>('/api/admin/backup-settings', {
      method: 'PUT',
      body: JSON.stringify(payload),
    }),
  createServerBackup: (payload?: { backup_type?: 'Manual' | 'Automatic'; cloud_sync?: boolean }) =>
    request<{ backup: SchoolBackupItem; message: string }>('/api/admin/backups/create', {
      method: 'POST',
      body: JSON.stringify(payload || { backup_type: 'Manual' }),
    }),
  downloadServerBackup: (backupId: number) =>
    request<Record<string, unknown>>(`/api/admin/backups/${backupId}/download`),
  verifyServerBackup: (backupId: number) =>
    request<{ verified: boolean; checksum: string; expectedChecksum: string; totalRecords: number; message: string }>(
      `/api/admin/backups/${backupId}/verify`,
      { method: 'POST', body: JSON.stringify({}) }
    ),
  downloadBackupRecoveryKey: () =>
    request<{ recoveryKey: string; schoolSlug: string; schoolName: string; generatedAt: string; instructions: string }>(
      '/api/admin/backup-recovery-key'
    ),
  emailBackupNow: (payload?: { backup_id?: number; test_only?: boolean; recipient_emails?: string }) =>
    request<{ sent: boolean; message: string }>('/api/admin/backups/email-now', {
      method: 'POST',
      body: JSON.stringify(payload || {}),
    }),

  // Public License & One-Time Enterprise Negotiation Inquiry
  submitLicenseInquiry: (payload: LicenseInquiryPayload) =>
    request<LicenseInquiryResponse>('/api/public/license-inquiry', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  // Extended Campus Modules: Canteen, Visitor Security, Clubs, Graduation, Parents & Departments
  getCanteenItems: () => request<CanteenItem[]>('/api/canteen/items'),
  createCanteenItem: (payload: Partial<CanteenItem>) =>
    request<CanteenItem>('/api/canteen/items', { method: 'POST', body: JSON.stringify(payload) }),
  updateCanteenItem: (id: number, payload: Partial<CanteenItem>) =>
    request<CanteenItem>(`/api/canteen/items/${id}`, { method: 'PUT', body: JSON.stringify(payload) }),
  deleteCanteenItem: (id: number) =>
    request<{ deleted: boolean }>(`/api/canteen/items/${id}`, { method: 'DELETE' }),
  getCanteenDailyPerformance: () => request<import('./types').CanteenDailyPerformance>('/api/canteen/daily-performance'),
  getCanteenSales: (params?: { q?: string; status?: string; order_type?: string }) => {
    const sp = new URLSearchParams();
    if (params?.q) sp.set('q', params.q);
    if (params?.status && params.status !== 'All') sp.set('status', params.status);
    if (params?.order_type && params.order_type !== 'All') sp.set('order_type', params.order_type);
    const qs = sp.toString();
    return request<CanteenSale[]>(`/api/canteen/sales${qs ? `?${qs}` : ''}`);
  },
  getCanteenSalesPaginated: (params?: {
    q?: string;
    status?: string;
    order_type?: string;
    page?: number;
    limit?: number;
  }) => {
    const sp = new URLSearchParams();
    if (params?.q) sp.set('q', params.q);
    if (params?.status && params.status !== 'All') sp.set('status', params.status);
    if (params?.order_type && params.order_type !== 'All') sp.set('order_type', params.order_type);
    sp.set('page', String(params?.page || 1));
    sp.set('limit', String(params?.limit || 15));
    return request<import('./types').PaginatedResponse<CanteenSale>>(`/api/canteen/sales?${sp.toString()}`);
  },
  createCanteenSale: (payload: {
    item_id?: number;
    quantity?: number;
    items?: Array<{ item_id: number; quantity: number }>;
    student_id?: number | null;
    buyer_label?: string;
    payment_method?: string;
    order_type?: 'Pre-order' | 'Counter POS';
    pickup_time?: string;
    pickup_notes?: string;
  }) =>
    request<CanteenSale | { orders: CanteenSale[]; pickup_code?: string; pickup_time?: string }>('/api/canteen/sales', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
  updateCanteenSaleStatus: (
    id: number,
    order_status: 'Pending' | 'Preparing' | 'Prepared' | 'Ready for Pickup' | 'Picked Up' | 'Completed'
  ) =>
    request<CanteenSale>(`/api/canteen/sales/${id}/status`, {
      method: 'PATCH',
      body: JSON.stringify({ order_status }),
    }),
  deleteCanteenSale: (id: number) =>
    request<{ deleted: boolean; stock_restored?: boolean }>(`/api/canteen/sales/${id}`, { method: 'DELETE' }),

  getVisitorPasses: () => request<VisitorPass[]>('/api/security/visitors'),
  getVisitorPassesPaginated: (params?: { q?: string; status?: string; page?: number; limit?: number }) => {
    const sp = new URLSearchParams();
    if (params?.q) sp.set('q', params.q);
    if (params?.status && params.status !== 'All') sp.set('status', params.status);
    sp.set('page', String(params?.page || 1));
    sp.set('limit', String(params?.limit || 25));
    return request<import('./types').PaginatedResponse<VisitorPass>>(`/api/security/visitors?${sp.toString()}`);
  },
  createVisitorPass: (payload: Partial<VisitorPass>) =>
    request<VisitorPass>('/api/security/visitors', { method: 'POST', body: JSON.stringify(payload) }),
  updateVisitorPass: (id: number, payload: Partial<VisitorPass>) =>
    request<VisitorPass>(`/api/security/visitors/${id}`, { method: 'PUT', body: JSON.stringify(payload) }),
  checkoutVisitorPass: (id: number) =>
    request<VisitorPass>(`/api/security/visitors/${id}/checkout`, { method: 'PATCH', body: JSON.stringify({}) }),
  deleteVisitorPass: (id: number) =>
    request<{ deleted: boolean }>(`/api/security/visitors/${id}`, { method: 'DELETE' }),

  getClubs: () => request<SchoolClub[]>('/api/clubs'),
  createClub: (payload: Partial<SchoolClub>) =>
    request<SchoolClub>('/api/clubs', { method: 'POST', body: JSON.stringify(payload) }),
  updateClub: (id: number, payload: Partial<SchoolClub>) =>
    request<SchoolClub>(`/api/clubs/${id}`, { method: 'PUT', body: JSON.stringify(payload) }),
  deleteClub: (id: number) =>
    request<{ deleted: boolean }>(`/api/clubs/${id}`, { method: 'DELETE' }),
  getClubMembers: (clubId: number) => request<ClubMembership[]>(`/api/clubs/${clubId}/members`),
  addClubMember: (clubId: number, payload: { student_id: number; role_in_club?: string }) =>
    request<ClubMembership>(`/api/clubs/${clubId}/members`, { method: 'POST', body: JSON.stringify(payload) }),
  removeClubMember: (clubId: number, memberId: number) =>
    request<{ deleted: boolean }>(`/api/clubs/${clubId}/members/${memberId}`, { method: 'DELETE' }),

  getGraduationCandidates: () => request<GraduationCandidateItem[]>('/api/graduation/candidates'),
  getGraduationCertificates: () => request<GraduationCertificateItem[]>('/api/graduation/certificates'),
  issueGraduationCertificate: (payload: {
    student_id: number;
    template_key: GraduationTemplateKey;
    award_title: string;
    honours_label?: string;
    graduation_year?: string;
    issued_date?: string;
    citation_text?: string;
  }) =>
    request<GraduationCertificateItem>('/api/graduation/certificates', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
  updateGraduationCertificate: (id: number, payload: Partial<GraduationCertificateItem>) =>
    request<GraduationCertificateItem>(`/api/graduation/certificates/${id}`, {
      method: 'PUT',
      body: JSON.stringify(payload),
    }),
  deleteGraduationCertificate: (id: number) =>
    request<{ deleted: boolean }>(`/api/graduation/certificates/${id}`, { method: 'DELETE' }),

  getParentsDirectory: () => request<ParentDirectoryEntry[]>('/api/parents'),
  getParentsDirectoryPaginated: (params?: { q?: string; page?: number; limit?: number }) => {
    const sp = new URLSearchParams();
    if (params?.q) sp.set('q', params.q);
    sp.set('page', String(params?.page || 1));
    sp.set('limit', String(params?.limit || 25));
    return request<import('./types').PaginatedResponse<ParentDirectoryEntry>>(`/api/parents?${sp.toString()}`);
  },
  updateGuardianInfo: (payload: {
    student_ids: number[];
    guardian_name: string;
    guardian_phone: string;
    email?: string;
  }) => request<{ updated: number }>('/api/parents/guardian', { method: 'PUT', body: JSON.stringify(payload) }),

  getDepartments: () => request<SchoolDepartment[]>('/api/departments'),
  createDepartment: (payload: Partial<SchoolDepartment>) =>
    request<SchoolDepartment>('/api/departments', { method: 'POST', body: JSON.stringify(payload) }),
  updateDepartment: (id: number, payload: Partial<SchoolDepartment>) =>
    request<SchoolDepartment>(`/api/departments/${id}`, { method: 'PUT', body: JSON.stringify(payload) }),
  deleteDepartment: (id: number) =>
    request<{ deleted: boolean }>(`/api/departments/${id}`, { method: 'DELETE' }),

  // AI Automated Report Card Comment Generator
  generateAiReportComments: (payload: ReportCardAiPromptPayload) =>
    request<ReportCardAiResult>('/api/terminal-report/ai-comments', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  // Campus Community Board & Lost and Found Hub
  getCommunityBoardPosts: (params?: { category?: string; status?: string; q?: string }) => {
    const sp = new URLSearchParams();
    if (params?.category) sp.set('category', params.category);
    if (params?.status) sp.set('status', params.status);
    if (params?.q) sp.set('q', params.q);
    const qs = sp.toString();
    return request<CommunityBoardPost[]>(`/api/community-board${qs ? `?${qs}` : ''}`);
  },
  createCommunityBoardPost: (payload: Partial<CommunityBoardPost>) =>
    request<CommunityBoardPost>('/api/community-board', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
  updateCommunityBoardPostStatus: (
    id: number,
    payload: { status?: CommunityBoardStatus; lost_found_status?: LostFoundStatus }
  ) =>
    request<CommunityBoardPost>(`/api/community-board/${id}/status`, {
      method: 'PATCH',
      body: JSON.stringify(payload),
    }),
  deleteCommunityBoardPost: (id: number) =>
    request<{ deleted: boolean }>(`/api/community-board/${id}`, { method: 'DELETE' }),

  // Automated Fee Installments & Scholarships
  getScholarships: () => request<ScholarshipRecord[]>('/api/scholarships'),
  createScholarship: (payload: CreateScholarshipPayload) =>
    request<ScholarshipRecord>('/api/scholarships', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
  deleteScholarship: (id: number) =>
    request<{ deleted: boolean }>(`/api/scholarships/${id}`, { method: 'DELETE' }),
  createInvoiceInstallmentPlan: (invoiceId: number, payload: CreateInstallmentPlanPayload) =>
    request<FeeInstallmentPlan[]>(`/api/invoices/${invoiceId}/installments`, {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
  getInvoiceInstallments: (invoiceId: number) =>
    request<FeeInstallmentPlan[]>(`/api/invoices/${invoiceId}/installments`),
  payInvoicePartial: (invoiceId: number, payload: PayPartialPayload) =>
    request<FeeInvoice>(`/api/invoices/${invoiceId}/pay-partial`, {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
  getAllFeeInstallments: (params?: { status?: string }) => {
    const sp = new URLSearchParams();
    if (params?.status) sp.set('status', params.status);
    const qs = sp.toString();
    return request<FeeInstallmentPlan[]>(`/api/fee-installments${qs ? `?${qs}` : ''}`);
  },

  // Academic & Country Holidays Calendar
  getCalendarFeed: (year?: number) => {
    const qs = year ? `?year=${year}` : '';
    return request<CalendarFeedResponse>(`/api/calendar${qs}`);
  },
  createCalendarEvent: (payload: {
    title: string;
    event_date: string;
    end_date?: string;
    category: CalendarEventCategory;
    is_public_holiday?: boolean;
    location?: string;
    description?: string;
  }) =>
    request<SchoolCalendarEvent>('/api/calendar/events', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
  deleteCalendarEvent: (id: number) =>
    request<{ deleted: boolean }>(`/api/calendar/events/${id}`, { method: 'DELETE' }),

  // Commercial SaaS Licensing, Ed25519 Offline Tokens, Delta Sync & Grade Locks
  getLicensingPlans: () => request<SubscriptionPlanInfo[]>('/api/licensing/plans'),
  getLicensingStatus: () => request<LicensingStatusResponse>('/api/licensing/status'),
  subscribePlan: (payload: {
    plan_key: PlanKey;
    billing_cycle: 'monthly' | 'yearly';
    provider: 'paystack' | 'stripe';
    simulate_immediate_paid?: boolean;
  }) =>
    request<{
      activated?: boolean;
      pending_confirmation?: boolean;
      reference?: string;
      checkout_url?: string;
    }>('/api/licensing/subscribe', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
  verifySubscription: (reference: string, confirmSandbox = false) =>
    request<{ verified: boolean; licensing: LicensingStatusResponse }>(
      `/api/licensing/verify/${encodeURIComponent(reference)}`,
      {
        method: 'POST',
        body: JSON.stringify({ confirm_sandbox: confirmSandbox }),
      }
    ),
  issueOfflineLicense: (payload: {
    device_fingerprint?: string;
    valid_days?: number;
    offline_grace_days?: number;
  }) =>
    request<{
      license_id: string;
      token_string: string;
      public_key_pem: string;
    }>('/api/licensing/issue-offline-token', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
  verifyOfflineLicense: (payload: {
    token_string: string;
    device_fingerprint?: string;
    last_seen_utc?: string;
  }) =>
    request<{
      valid: boolean;
      signatureValid: boolean;
      revoked: boolean;
      clockRollbackDetected: boolean;
      mode: string;
      graceDaysRemaining: number;
      reason: string;
    }>('/api/licensing/verify-offline-token', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
  getSyncStatus: () => request<SyncStatusResponse>('/api/sync/status'),
  getSyncConflicts: (status = 'open') =>
    request<SyncConflictItem[]>(`/api/sync/conflicts?status=${encodeURIComponent(status)}`),
  resolveSyncConflict: (id: number, decision: 'keep_server' | 'apply_client' | 'dismiss') =>
    request<SyncConflictItem>(`/api/sync/conflicts/${id}/resolve`, {
      method: 'POST',
      body: JSON.stringify({ decision }),
    }),
  getGradeLocks: () => request<GradeLockRecord[]>('/api/grades/locks'),
  getSuperAdminTenants: () => request<any[]>('/api/super-admin/tenants'),
  setTermGradeLock: (payload: {
    term: string;
    grade_level?: string;
    locked: boolean;
    lock_reason?: string;
  }) =>
    request<GradeLockRecord>('/api/grades/lock-term', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
  exportFullData: () => request<Record<string, unknown>>('/api/licensing/export-data'),
  linkSiblings: (payload: {
    student_ids: number[];
    guardian_name?: string;
    mother_name?: string;
    guardian_phone?: string;
    guardian_email?: string;
    address?: string;
    relationship?: string;
    create_or_sync_portal_account?: boolean;
    portal_password?: string;
  }) =>
    request<{
      linked_count: number;
      guardian_id: number;
      guardian_name: string;
      portal_user_id: number | null;
      portal_email: string;
      student_ids: number[];
    }>('/api/parents/link-siblings', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
  unlinkSibling: (studentId: number) =>
    request<{ unlinked: boolean; student_id: number }>('/api/parents/unlink-sibling', {
      method: 'POST',
      body: JSON.stringify({ student_id: studentId }),
    }),
  getMyFamily: (studentId?: number) =>
    request<FamilySummaryResponse>(
      studentId ? `/api/parents/my-family?student_id=${encodeURIComponent(studentId)}` : '/api/parents/my-family'
    ),
};


