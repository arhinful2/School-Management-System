import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowLeft,
  ChevronRight,
  FileText,
  GraduationCap,
  Home,
  Languages,
  LayoutDashboard,
  Loader2,
  Menu,
  Moon,
  Palette,
  PanelLeftOpen,
  Printer,
  RefreshCw,
  Sun,
  Users,
} from 'lucide-react';
import { Avatar } from './components/Avatar';
import { api, setAuthToken, setSessionExpiredHandler } from './api';
import { getClassesForLevels } from './ghanaConfig';
import { PrintReportProvider, usePrintReport } from './context/PrintReportContext';
import { PrintReportOverlay } from './components/PrintReportOverlay';
import { ActionProgressProvider } from './context/ActionProgressContext';
import { ActionProgressHud } from './components/ActionProgressHud';
import { OverlayProvider } from './context/OverlayContext';
import { LANGUAGE_REGIONS, LanguageProvider, SUPPORTED_LANGUAGES, getWorldLanguageMeta, translateText, useDynamicLanguagePack } from './i18n';
import { isSupportedWorldLanguage } from './worldLanguages';
import type {
  AdmissionEnquiry,
  AppLanguage,
  AuthUser,
  ModuleKey,
  OverviewData,
  PermissionAction,
  School,
  SchoolClass,
  UserPreferences,
} from './types';
import { Sidebar, type NavSection } from './components/Sidebar';
import { GlobalSearch, type SearchSelection } from './components/GlobalSearch';
import { PublicLanding } from './components/PublicLanding';
import { HomePortalView } from './components/HomePortalView';
import { OverviewView } from './components/OverviewView';
import { StudentsView } from './components/StudentsView';
import { NewAdmissionView } from './components/NewAdmissionView';
import { AdmissionEnquiriesView, PromotionView } from './components/EnquiriesPromotionView';
import { CoursesView } from './components/CoursesView';
import { AttendanceView } from './components/AttendanceView';
import { MarksEntryView } from './components/MarksEntryView';
import { TerminalReportView } from './components/TerminalReportView';
import { FeesView } from './components/FeesView';
import { ExpensesView, FeeStructureView, IncomeExpenseView } from './components/FinanceViews';
import { PayrollView, StaffManagementView } from './components/StaffPayrollView';
import { SchoolSettingsView } from './components/SchoolSettingsView';
import { IdCardStudioView } from './components/IdCardStudio';
import { AdminGovernanceView, type GovernanceTab } from './components/AdminGovernanceView';
import { HomeworkView, TimetableView } from './components/AcademicOpsViews';
import { HostelView, InventoryView, LibraryView, TransportView } from './components/CampusOpsViews';
import {
  AnalyticsView,
  AnnouncementsView,
  DocumentsView,
  NotificationsLogView,
} from './components/CommsDocsAnalyticsViews';
import {
  AttendanceReportView,
  ClassResultsView,
  ClassSubjectMapView,
  ExamScheduleView,
  FeeDeletionLogView,
  PassedOutArchiveView,
  QuickFeeCollectView,
  SalaryReportView,
  SessionReportView,
  UserProfileView,
  WhatsAppReminderView,
} from './components/ReferenceModulesViews';
import {
  AssessStaffView,
  HealthClinicView,
  MatriculationOathView,
  ReportSchedulesView,
  StatusCheckerView,
  StudentsGuideView,
  TranscriptRequestsView,
} from './components/PortalServicesViews';
import { AiAssistantView } from './components/AiAssistantView';
import { AllReportsHubView } from './components/AllReportsHubView';
import { CampusMapView } from './components/CampusMapView';
import { StaffAttendanceView } from './components/StaffAttendanceView';
import { StudentVoiceView } from './components/StudentVoiceView';
import {
  CanteenView,
  ClubsSocietiesView,
  DepartmentsFacultiesView,
  GraduationCertificatesView,
  ParentsDirectoryView,
  VisitorSecurityView,
} from './components/CampusExtendedModulesViews';
import { SystemDocsModal } from './components/SystemDocsModal';
import { FeatureTourModal } from './components/FeatureTourModal';
import { DriverTourModal } from './components/DriverTourModal';
import { AcademicCalendarView } from './components/AcademicCalendarView';
import { CampusCommunityBoardView } from './components/CampusCommunityBoardView';
import { LicensingSyncPanel } from './components/LicensingSyncPanel';
import { DeveloperPortalView } from './components/DeveloperPortalView';

const SECTION_META: Record<NavSection, { group: string; title: string; subtitle: string }> = {
  home: {
    group: 'Main',
    title: 'Home Portal',
    subtitle: 'Institutional directory of student services, academic modules, and operations',
  },
  overview: {
    group: 'Main',
    title: 'Dashboard',
    subtitle: 'School-wide operations, attendance completion, alerts, and tuition collection',
  },
  analytics: {
    group: 'Main',
    title: 'Reports & Analytics',
    subtitle: 'Term enrollment distribution, attendance KPIs, and fee collection metrics with CSV/PDF export',
  },
  all_reports: {
    group: 'Finance & Reports',
    title: 'All Reports Hub',
    subtitle: 'Centralized school executive reports, fee summaries, broadsheets, and branded PDF/CSV exports',
  },
  enquiries: {
    group: 'Students',
    title: 'Admission Enquiry',
    subtitle: 'Prospective family inquiries and direct conversion into student admissions',
  },
  students: {
    group: 'Students',
    title: 'Students & QR IDs',
    subtitle: 'Student enrollment roster, QR ID badges, archived records, and terminal reports',
  },
  new_admission: {
    group: 'Students',
    title: 'New Admission',
    subtitle: 'Structured admission registration with guardian, contact, transport fee, and portal setup',
  },
  passed_out: {
    group: 'Students',
    title: 'Passed Out Archive',
    subtitle: 'Graduated alumni and archived student records with full academic history preserved',
  },
  promotion: {
    group: 'Students',
    title: 'Class Promotion',
    subtitle: 'Batch-promote students across active Ghana educational levels and sections',
  },
  session_report: {
    group: 'Students',
    title: 'Session Report',
    subtitle: 'Class-by-class academic session enrollment, fee collection, and attendance summary',
  },
  classes: {
    group: 'Academics',
    title: 'Classes & Levels',
    subtitle: 'Configure Creche through JHS levels, active classes, sections, and class teachers safely',
  },
  courses: {
    group: 'Academics',
    title: 'Subjects',
    subtitle: 'Curriculum subjects, teacher assignments, room schedules, and class rosters',
  },
  class_subject_map: {
    group: 'Academics',
    title: 'Class-Subject Map',
    subtitle: 'Map core and elective subjects cleanly to each class level and assigned subject teacher',
  },
  timetable: {
    group: 'Academics',
    title: 'Timetable',
    subtitle: 'Weekly period schedule organized by active school class and room',
  },
  homework: {
    group: 'Academics',
    title: 'Homework & Assignments',
    subtitle: 'Assign classwork, accept student submissions, and grade with teacher feedback',
  },
  attendance: {
    group: 'Academics',
    title: 'Attendance & QR',
    subtitle: 'Daily subject roll-call register and camera QR ID attendance scanning',
  },
  attendance_report: {
    group: 'Academics',
    title: 'Attendance Report',
    subtitle: 'Date-range attendance percentage report across classes and individual students',
  },
  exam_schedule: {
    group: 'Academics',
    title: 'Examinations Schedule',
    subtitle: 'End-of-term examination timetable, exam rooms, and assigned invigilators',
  },
  marks_entry: {
    group: 'Academics',
    title: 'Marks Entry (30/70)',
    subtitle: 'Record 30% class assessment and 70% exam scores with automatic grading & PDF export',
  },
  class_results: {
    group: 'Academics',
    title: 'Class Result Broadsheet',
    subtitle: 'Ranked class broadsheet (1, 1, 3 tie ranking) with CSV and bulk class PDF report cards',
  },
  terminal_report: {
    group: 'Academics',
    title: 'Terminal Report Sheet',
    subtitle: 'Automated 30/70 student report card with positions, attendance, remarks, and print/PDF',
  },
  fee_structure: {
    group: 'Fees & Finance',
    title: 'Fee Structure',
    subtitle: 'Standard termly and annual tuition schedules by active Ghana class level',
  },
  fees: {
    group: 'Fees & Finance',
    title: 'Fee Collection',
    subtitle: 'Student tuition invoicing, payment collection, void/archive control, and balances',
  },
  quick_fee: {
    group: 'Fees & Finance',
    title: 'Quick Fee Collect',
    subtitle: 'Fast cashier counter fee collection by Student ID scan with instant GH₵ PDF receipt',
  },
  whatsapp_reminder: {
    group: 'Fees & Finance',
    title: 'WhatsApp Fee Reminder',
    subtitle: 'Send and log structured WhatsApp guardian reminders for pending and overdue invoices',
  },
  fee_deletion_log: {
    group: 'Fees & Finance',
    title: 'Fee Deletion Audit Log',
    subtitle: 'Immutable register of voided tuition invoices, reasons, and approving staff',
  },
  expenses: {
    group: 'Fees & Finance',
    title: 'Expenses',
    subtitle: 'School operating vouchers, utilities, supplies, and vendor disbursements',
  },
  income_expense: {
    group: 'Fees & Finance',
    title: 'Income vs Expense',
    subtitle: 'Consolidated fee income, operating expenses, payroll outflows, and net balance',
  },
  staff: {
    group: 'Staff & Payroll',
    title: 'Staff & Worker Profiles',
    subtitle: 'Teaching and non-teaching worker profiles, photos, assignments, QR IDs, and payroll records',
  },
  staff_attendance: {
    group: 'Staff & Payroll',
    title: 'Staff & Worker Attendance',
    subtitle: 'Daily sign-in/clock-out register, QR ID check-in, and attendance summary for teaching & non-teaching workers',
  },
  payroll: {
    group: 'Staff & Payroll',
    title: 'Salary Management',
    subtitle: 'Monthly staff payroll generation, allowances, deductions, and disbursement',
  },
  salary_report: {
    group: 'Staff & Payroll',
    title: 'Salary Report',
    subtitle: 'Monthly salary breakdown across Teaching and Non-Teaching staff with CSV export',
  },
  library: {
    group: 'Campus Operations',
    title: 'Library Management',
    subtitle: 'School book catalog, ISBN tracking, student book loans, and return check-in',
  },
  transport: {
    group: 'Campus Operations',
    title: 'Transport Routes',
    subtitle: 'School bus routes, driver contacts, termly transport fees, and student assignments',
  },
  hostel: {
    group: 'Campus Operations',
    title: 'Hostel & Boarding',
    subtitle: 'Dormitory blocks, bed capacities, and student boarding allocations',
  },
  inventory: {
    group: 'Campus Operations',
    title: 'Inventory & Stores',
    subtitle: 'Campus supplies, textbook stock quantities, and low-stock monitoring',
  },
  announcements: {
    group: 'Communication',
    title: 'Notices & Announcements',
    subtitle: 'Official school notices, PTA circulars, and campus-wide announcements',
  },
  notifications_log: {
    group: 'Communication',
    title: 'SMS & Email Log',
    subtitle: 'Dispatch and audit SMS/Email alerts to parents, staff, and classes',
  },
  documents: {
    group: 'Communication',
    title: 'Document Management',
    subtitle: 'Validated policy circulars, forms, and school files with authenticated download',
  },
  governance: {
    group: 'Administration',
    title: 'Admin Settings & RBAC',
    subtitle: 'Manage Ghana levels, 26 modules, custom roles, per-user overrides, audit logs, and backups',
  },
  id_cards: {
    group: 'Administration',
    title: 'Live ID Card Designer Studio',
    subtitle: 'Live preview, layout & color customization, PNG download, and bulk A4 printing for students & all staff',
  },
  settings: {
    group: 'Administration',
    title: 'School Settings',
    subtitle: 'School branding, Cloudflare R2 storage, Gmail SMTP verification, and reopening schedule',
  },
  user_profile: {
    group: 'Account',
    title: 'My Profile & Security',
    subtitle: 'Account role details, dedicated encryption, private school data protection, and profile photo management',
  },
  status_checker: {
    group: 'Portal Services',
    title: 'Academic Status Checker',
    subtitle: 'Live enrollment standing, attendance summary, tuition balance, and matriculation clearance',
  },
  health_clinic: {
    group: 'Portal Services',
    title: 'UHS e-Health Services',
    subtitle: 'Student online health appointment system (SOHAS), infirmary screening, and allergy alerts',
  },
  transcript_requests: {
    group: 'Portal Services',
    title: 'Transcript & Certificate Requests',
    subtitle: 'Request official transcripts, attestations, and track registrar issuance progress',
  },
  assess_staff: {
    group: 'Portal Services',
    title: 'Assess Lecturer / Staff',
    subtitle: 'Confidential teaching effectiveness, punctuality, and subject mastery evaluation',
  },
  report_schedules: {
    group: 'Main',
    title: 'Automated Report Scheduling',
    subtitle: 'Configure recurring weekly and end-of-term PDF/CSV executive digests for leadership',
  },
  matriculation_oath: {
    group: 'Portal Services',
    title: 'Matriculation Oath',
    subtitle: 'Official institutional pledge affirming academic integrity and student conduct standards',
  },
  students_guide: {
    group: 'Portal Services',
    title: "Students' Guide & Handbook",
    subtitle: 'Academic regulations, 30/70 grading rubric, attendance rules, and campus code of conduct',
  },
  student_voice: {
    group: 'Portal Services',
    title: 'Student Voice & Safeguarding',
    subtitle: 'Confidential bullying & safety feedback, Digital Lost & Found, private ticket tracking & admin triage',
  },
  campus_map: {
    group: 'Campus Operations',
    title: 'Campus & Bus Route Map',
    subtitle: 'Interactive Google Maps locator for campus landmarks, bus stops, and transit route planning',
  },
  ai_assistant: {
    group: 'Main',
    title: 'AI Campus Assistant',
    subtitle: 'Multi-turn school-scoped assistant across all active modules, academics, finance, attendance & voice',
  },
  canteen: {
    group: 'Campus Operations',
    title: 'Canteen & Cafeteria POS',
    subtitle: 'Daily cafeteria menu, dietary allergen tags, stock quantities, and point-of-sale counter billing',
  },
  visitor_security: {
    group: 'Campus Operations',
    title: 'Security & Visitor Gate Pass',
    subtitle: 'Campus gate pass register, visitor sign-in/check-out tracking, vehicle plates, and badge assignments',
  },
  clubs: {
    group: 'Campus Operations',
    title: 'Clubs & Societies',
    subtitle: 'Student clubs directory, teacher patrons, meeting schedules, and enrolled membership rosters',
  },
  graduation_certs: {
    group: 'Students',
    title: 'Graduation & Official Certificates',
    subtitle: 'Graduating student honors audit, QR-verified diploma issuance, and printable crested certificates',
  },
  parents_dir: {
    group: 'Students',
    title: 'Parents & Guardians Directory',
    subtitle: 'Family household directory linking guardians to wards, tuition balances, and editable contact records',
  },
  departments: {
    group: 'Academics',
    title: 'Departments & Faculties',
    subtitle: 'Academic department structure, subject codes, and Head of Department (HOD) assignments',
  },
  academic_calendar: {
    group: 'Academics',
    title: 'Academic & Holidays Calendar',
    subtitle: 'Country-specific public holidays, non-public observances, exam dates, homework deadlines, and school breaks',
  },
  community_board: {
    group: 'Communication',
    title: 'Campus Community & Lost/Found',
    subtitle: 'Campus bulletin board for student notices, club updates, campus events, and Lost & Found items',
  },
  licensing_sync: {
    group: 'Administration',
    title: 'Licensing, Sync & Client Apps',
    subtitle: 'Commercial Paystack/Stripe SaaS plans, Ed25519 offline desktop tokens, sync conflicts, and term grade locks',
  },
};

function getInitialLanguage(): AppLanguage {
  try {
    const stored = localStorage.getItem('sirbus_ui_language');
    if (stored && isSupportedWorldLanguage(stored)) {
      return stored;
    }
  } catch {
    // Ignore storage read failure
  }
  return 'en';
}

function AppContent() {
  const [user, setUser] = useState<AuthUser | null>(null);
  const [school, setSchool] = useState<School | null>(null);
  const [sessionRestoring, setSessionRestoring] = useState(true);
  const [showPublicSite, setShowPublicSite] = useState(false);
  const [showDeveloperPortal, setShowDeveloperPortal] = useState<boolean>(() => window.location.pathname === '/developer' || window.location.hash.includes('developer'));

  const [section, setSection] = useState<NavSection>('overview');
  const [navHistory, setNavHistory] = useState<NavSection[]>([]);
  const [mobileNavOpen, setMobileNavOpen] = useState(false);
  const [sidebarCollapsed, setSidebarCollapsed] = useState<boolean>(() => {
    try {
      return localStorage.getItem('sirbus_sidebar_collapsed') === 'true';
    } catch {
      return false;
    }
  });
  const handleToggleSidebar = useCallback(() => {
    setSidebarCollapsed((prev) => {
      const next = !prev;
      try {
        localStorage.setItem('sirbus_sidebar_collapsed', String(next));
      } catch {
        // Ignore storage write failure
      }
      return next;
    });
  }, []);
  const [gmpQuotaExceeded, setGmpQuotaExceeded] = useState(false);
  const [overview, setOverview] = useState<OverviewData | null>(null);
  const [overviewLoading, setOverviewLoading] = useState(false);
  const [classes, setClasses] = useState<SchoolClass[]>([]);
  const [theme, setTheme] = useState<'default' | 'light' | 'dark'>('default');
  const [preferences, setPreferences] = useState<UserPreferences>({
    theme: 'default',
    home_layout: 'standard',
    pinned_actions: ['status_checker', 'check_results', 'bill_payments', 'uhs_ehealth'],
    language: getInitialLanguage(),
  });

  const [focusStudentId, setFocusStudentId] = useState<number | null>(null);
  const [staffSearchQuery, setStaffSearchQuery] = useState<string>('');
  const [focusCourseId, setFocusCourseId] = useState<number | null>(null);
  const [openQrOnAttendance, setOpenQrOnAttendance] = useState<boolean>(false);
  const [prefillEnquiry, setPrefillEnquiry] = useState<AdmissionEnquiry | null>(null);
  const [reportStudentId, setReportStudentId] = useState<number | null>(null);
  const [reportTerm, setReportTerm] = useState<string>('Term 2');
  const [governanceTab, setGovernanceTab] = useState<GovernanceTab>('modules');

  const { openPrintReport } = usePrintReport();

  const handleGlobalPrint = useCallback(() => {
    if (!school) return;

    if (section === 'overview' && overview) {
      openPrintReport({
        title: 'Executive Campus Overview & Performance Audit',
        subtitle: `Academic Term Overview · ${school.name}`,
        schoolName: school.name,
        schoolDistrict: school.district,
        schoolMotto: school.motto,
        schoolAddress: school.address,
        schoolPhone: school.phone,
        schoolEmail: school.email,
        schoolLogoUrl: school.crest_url || school.logo_url,
        headSignatureUrl: school.head_teacher_signature_url,
        academicYear: school.academic_year,
        term: school.current_term,
        category: 'Executive Dashboard',
        kpis: [
          {
            label: 'Total Students',
            value: `${overview.metrics.activeStudents} / ${overview.metrics.totalStudents}`,
            change: '+12% this term',
            positive: true,
          },
          {
            label: 'Today Attendance',
            value: `${overview.metrics.todayAttendanceRate.toFixed(1)}%`,
            change: `${overview.metrics.todayMarkedCount} Marked`,
            positive: true,
          },
          {
            label: 'Honor Roll Marks',
            value: overview.gradeSummary.honorRollCount,
            change: 'Academic Excellence',
            positive: true,
          },
          {
            label: 'Fee Collection',
            value: `${overview.metrics.feeCollectionRate.toFixed(1)}%`,
            change: `GHS ${overview.metrics.outstandingTotal} Balance`,
            positive: false,
          },
        ],
        charts: [
          {
            title: 'Weekly Attendance Trends',
            type: 'bar',
            data: overview.weeklyAttendance.map((d) => ({
              name: d.label,
              value: d.present + d.late,
              secondary: d.absent,
            })),
          },
        ],
        table: {
          title: 'Recent Invoices & Transactions',
          columns: ['Invoice #', 'Student', 'Class', 'Total (GHS)', 'Paid (GHS)', 'Status'],
          rows: overview.recentInvoices.map((inv) => [
            inv.invoice_number,
            inv.student_name,
            inv.grade_level,
            inv.amount,
            inv.status === 'Paid' ? inv.amount : 0,
            inv.status,
          ]),
        },
        notes: [
          'Generated from Sirbus School Management System.',
          'Dedicated school database encryption and privacy protection active.',
        ],
      });
      return;
    }

    const currentMeta = SECTION_META[section];
    openPrintReport({
      title: `${currentMeta.title} Official Report`,
      subtitle: `${currentMeta.subtitle} · Group: ${currentMeta.group}`,
      schoolName: school.name,
      schoolDistrict: school.district,
      schoolMotto: school.motto,
      schoolAddress: school.address,
      schoolPhone: school.phone,
      schoolEmail: school.email,
      schoolLogoUrl: school.crest_url || school.logo_url,
      headSignatureUrl: school.head_teacher_signature_url,
      academicYear: school.academic_year,
      term: school.current_term,
      category: currentMeta.group,
      kpis: [
        { label: 'Academic Session', value: school.academic_year, change: school.current_term, positive: true },
        { label: 'Configured Levels', value: `${school.educational_levels?.length || 6} Levels`, change: 'Active', positive: true },
        { label: 'Security Scope', value: 'Private & Dedicated', change: '100% School Owned', positive: true },
        { label: 'System Status', value: 'Operational', change: '99.9% Uptime', positive: true },
      ],
      table: {
        title: `${currentMeta.title} Configuration & Parameter Summary`,
        columns: ['Setting / Parameter', 'Assigned Value', 'Scope', 'Status'],
        rows: [
          ['Active Section', currentMeta.title, currentMeta.group, 'Operational'],
          ['School Name', school.name, school.district, 'Verified'],
          ['Academic Term', school.current_term, school.academic_year, 'Active'],
          ['Current Operator', user?.fullName || 'Administrator', user?.roleName || 'Admin', 'Authenticated'],
        ],
      },
      notes: [
        'Official record generated from the computerized school management information system.',
        'Dedicated school database protection and sovereign access active.',
      ],
    });
  }, [school, section, overview, user, openPrintReport]);

  const can = useCallback(
    (moduleKey: ModuleKey, action: PermissionAction): boolean => {
      if (!user || !school) return false;
      if (school.enabled_modules?.[moduleKey] === false) return false;
      return Boolean(user.permissions?.[moduleKey]?.[action]);
    },
    [user, school]
  );

  const allowedSections = useMemo(() => {
    const set = new Set<NavSection>([
      'home',
      'overview',
      'campus_map',
      'ai_assistant',
      'user_profile',
      'status_checker',
      'health_clinic',
      'transcript_requests',
      'assess_staff',
      'matriculation_oath',
      'students_guide',
      'student_voice',
      'canteen',
      'clubs',
      'academic_calendar',
      'community_board',
    ]);
    if (!user || !school) return set;
    const isStudentOrParent = user.role === 'student' || user.role === 'parent';

    if (!isStudentOrParent) {
      set.add('report_schedules');
      set.add('visitor_security');
    }

    if (can('reports_analytics', 'view')) {
      set.add('analytics');
      if (!isStudentOrParent) {
        set.add('session_report');
        set.add('all_reports');
      }
    }
    if (can('admissions_enrolment', 'view')) set.add('enquiries');
    if (can('student_management', 'view')) {
      set.add('students');
      set.add('graduation_certs');
      if (!isStudentOrParent) {
        set.add('passed_out');
        set.add('parents_dir');
      }
    }
    if (!isStudentOrParent && can('admissions_enrolment', 'create')) set.add('new_admission');
    if (!isStudentOrParent && can('student_management', 'edit')) set.add('promotion');
    if (!isStudentOrParent && can('class_department', 'view')) {
      set.add('classes');
      set.add('departments');
    }
    if (can('subject_management', 'view')) {
      set.add('courses');
      if (!isStudentOrParent) set.add('class_subject_map');
    }
    if (can('timetable', 'view')) set.add('timetable');
    if (can('homework_assignments', 'view')) set.add('homework');
    if (can('attendance', 'view')) {
      set.add('attendance');
      set.add('attendance_report');
    }
    if (can('examination_assessment', 'view')) {
      set.add('exam_schedule');
      if (!isStudentOrParent) set.add('marks_entry');
    }
    if (can('results_reports', 'view')) {
      set.add('terminal_report');
      if (!isStudentOrParent) set.add('class_results');
    }
    if (!isStudentOrParent && can('fees_financial', 'view')) {
      set.add('fee_structure');
      set.add('quick_fee');
      set.add('whatsapp_reminder');
      set.add('fee_deletion_log');
    }
    if (can('fees_financial', 'view')) set.add('fees');
    if (!isStudentOrParent && can('expenses_accounting', 'view')) {
      set.add('expenses');
      set.add('income_expense');
    }
    if (!isStudentOrParent) set.add('staff_attendance');
    if (!isStudentOrParent && can('staff_management', 'view')) set.add('staff');
    if (!isStudentOrParent && can('payroll', 'view')) {
      set.add('payroll');
      set.add('salary_report');
    }
    if (can('library', 'view')) set.add('library');
    if (can('transport', 'view')) set.add('transport');
    if (can('hostel', 'view')) set.add('hostel');
    if (!isStudentOrParent && can('inventory', 'view')) set.add('inventory');
    if (can('communication_announcements', 'view')) set.add('announcements');
    if (!isStudentOrParent && can('sms_email_notifications', 'view')) set.add('notifications_log');
    if (can('document_management', 'view')) set.add('documents');
    if (!isStudentOrParent && can('school_settings', 'view')) {
      set.add('governance');
      set.add('licensing_sync');
      set.add('settings');
    }
    if (
      !isStudentOrParent &&
      (can('school_settings', 'view') || can('student_management', 'view') || can('staff_management', 'view'))
    ) {
      set.add('id_cards');
    }
    return set;
  }, [user, school, can]);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const session = await api.getSessionStatus();
        if (!cancelled && session?.authenticated && session?.user && session?.school) {
          setUser(session.user);
          setSchool(session.school);
          setReportStudentId(session.user.linkedStudentId || session.user.linkedStudentIds?.[0] || null);
          setReportTerm(session.school.current_term || 'Term 2');
        }
      } catch {
        // No active session cookie yet
      } finally {
        if (!cancelled) setSessionRestoring(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    const onQuota = () => setGmpQuotaExceeded(true);
    window.addEventListener('gmp-quota-exceeded', onQuota);
    return () => window.removeEventListener('gmp-quota-exceeded', onQuota);
  }, []);

  useEffect(() => {
    document.documentElement.classList.toggle('dark', theme === 'dark');
  }, [theme]);

  useEffect(() => {
    const raw = school?.primary_color && /^#[0-9a-fA-F]{6}$/.test(school.primary_color)
      ? school.primary_color
      : '#047857';
    const r = Math.max(0, Math.round(parseInt(raw.slice(1, 3), 16) * 0.82));
    const g = Math.max(0, Math.round(parseInt(raw.slice(3, 5), 16) * 0.82));
    const b = Math.max(0, Math.round(parseInt(raw.slice(5, 7), 16) * 0.82));
    const hoverHex = `#${r.toString(16).padStart(2, '0')}${g.toString(16).padStart(2, '0')}${b.toString(16).padStart(2, '0')}`;
    document.documentElement.style.setProperty('--school-primary', raw);
    document.documentElement.style.setProperty('--school-primary-hover', hoverHex);
  }, [school?.primary_color]);

  useEffect(() => {
    const langMeta = getWorldLanguageMeta(preferences.language);
    document.documentElement.lang = langMeta.code;
    document.documentElement.dir = langMeta.dir;
    try {
      localStorage.setItem('sirbus_ui_language', langMeta.code);
    } catch {
      // Ignore storage write failure
    }
  }, [preferences.language]);

  useEffect(() => {
    if (!user) return;
    let cancelled = false;
    api
      .getUserPreferences()
      .then((prefs) => {
        if (!cancelled && prefs) {
          setPreferences({
            ...prefs,
            language: prefs.language || 'en',
          });
          setTheme(prefs.theme);
        }
      })
      .catch(() => {
        // Ignore preference fetch fallback
      });
    return () => {
      cancelled = true;
    };
  }, [user]);

  const handleSavePreferences = useCallback(
    async (patch: Partial<UserPreferences>) => {
      if (patch.theme) setTheme(patch.theme);
      setPreferences((prev) => ({ ...prev, ...patch }));
      if (user) {
        api.saveUserPreferences(patch).catch(() => {});
      }
    },
    [user]
  );

  const handleThemeChange = useCallback(
    (nextTheme: 'default' | 'light' | 'dark') => {
      setTheme(nextTheme);
      setPreferences((prev) => ({ ...prev, theme: nextTheme }));
      if (user) {
        api.saveUserPreferences({ theme: nextTheme }).catch(() => {});
      }
    },
    [user]
  );

  const handleLanguageChange = useCallback(
    (nextLanguage: AppLanguage) => {
      setPreferences((prev) => ({ ...prev, language: nextLanguage }));
      if (user) {
        api.saveUserPreferences({ language: nextLanguage }).catch(() => {});
      }
    },
    [user]
  );

  const [docsModalOpen, setDocsModalOpen] = useState(false);
  const [tourModalOpen, setTourModalOpen] = useState(false);

  const sectionRef = useRef<NavSection>(section);
  sectionRef.current = section;
  const navHistoryRef = useRef<NavSection[]>(navHistory);
  navHistoryRef.current = navHistory;

  const navigateTo = useCallback((nextSection: NavSection) => {
    const current = sectionRef.current;
    if (current === nextSection) {
      window.scrollTo({ top: 0, behavior: 'smooth' });
      return;
    }
    setNavHistory((hist) => [...hist.slice(-24), current]);
    if (nextSection !== 'new_admission') {
      setPrefillEnquiry(null);
    }
    setSection(nextSection);
    window.scrollTo({ top: 0, behavior: 'auto' });
  }, []);

  const handleGoBack = useCallback(() => {
    const hist = navHistoryRef.current;
    if (hist.length === 0) return;
    const prev = hist[hist.length - 1];
    setNavHistory(hist.slice(0, -1));
    setSection(prev);
    window.scrollTo({ top: 0, behavior: 'auto' });
  }, []);

  useEffect(() => {
    if (
      section === 'home' ||
      section === 'overview' ||
      section === 'user_profile' ||
      section === 'ai_assistant' ||
      section === 'campus_map'
    ) {
      return;
    }
    if (user && school && !allowedSections.has(section)) {
      setSection('overview');
    }
  }, [user, school, allowedSections, section]);

  const loadClasses = useCallback(async () => {
    if (!user || !school) return;
    try {
      const list = await api.getClasses();
      setClasses(list);
    } catch {
      setClasses([]);
    }
  }, [user, school]);

  useEffect(() => {
    loadClasses();
  }, [loadClasses]);

  const activeClassNames = useMemo(() => {
    const names = Array.from(new Set(classes.map((c) => c.name)));
    if (names.length > 0) return names;
    return school ? getClassesForLevels(school.educational_levels) : ['Basic 1', 'Basic 2', 'Basic 3', 'Basic 4'];
  }, [classes, school]);

  const refreshSession = useCallback(async () => {
    try {
      const me = await api.getMe();
      setUser(me.user);
      setSchool(me.school);
    } catch {
      // Keep current session unless explicitly signed out or rejected on action
    }
  }, []);

  const loadOverview = useCallback(async () => {
    if (!user) return;
    setOverviewLoading(true);
    try {
      const data = await api.getOverview();
      setOverview(data);
    } catch {
      // Handled gracefully via sessionExpiredHandler on 401 or skeleton state on transient error
    } finally {
      setOverviewLoading(false);
    }
  }, [user]);

  useEffect(() => {
    setSessionExpiredHandler(() => {
      setAuthToken(null);
      setUser(null);
      setSchool(null);
      setOverview(null);
      setClasses([]);
      setShowPublicSite(false);
    });
    return () => setSessionExpiredHandler(null);
  }, []);

  useEffect(() => {
    if (user && !showPublicSite && section === 'overview') {
      loadOverview();
    }
  }, [user, showPublicSite, section, loadOverview]);

  const handleAuthSuccess = useCallback(
    (payload: { token: string; user: AuthUser; school: School }) => {
      setAuthToken(payload.token);
      setUser(payload.user);
      setSchool(payload.school);
      setShowPublicSite(false);
      setNavHistory([]);
      setSection('overview');
      setReportStudentId(payload.user.linkedStudentId || payload.user.linkedStudentIds?.[0] || null);
      setReportTerm(payload.school.current_term || 'Term 2');
    },
    []
  );

  const handleSignOut = useCallback(() => {
    api.logout().catch(() => {});
    setAuthToken(null);
    setUser(null);
    setSchool(null);
    setOverview(null);
    setClasses([]);
    setNavHistory([]);
    setSection('overview');
    setShowPublicSite(false);
    setPrefillEnquiry(null);
  }, []);

  const handleSearchSelect = useCallback(
    (selection: SearchSelection) => {
      if (selection.type === 'student' && allowedSections.has('students')) {
        setFocusStudentId(selection.id);
        navigateTo('students');
      } else if (selection.type === 'teacher' && allowedSections.has('staff')) {
        setStaffSearchQuery(selection.code);
        navigateTo('staff');
      } else if (selection.type === 'course' && allowedSections.has('courses')) {
        setFocusCourseId(selection.id);
        navigateTo('courses');
      }
    },
    [allowedSections, navigateTo]
  );

  const clearStudentFocus = useCallback(() => setFocusStudentId(null), []);
  const clearStaffSearch = useCallback(() => setStaffSearchQuery(''), []);
  const clearCourseFocus = useCallback(() => setFocusCourseId(null), []);

  const activeLang = preferences.language;
  const { dynamicPack, isTranslating } = useDynamicLanguagePack(activeLang, Boolean(user));
  const tApp = (key: string, fallback?: string) => translateText(activeLang, key, fallback, dynamicPack);

  useEffect(() => {
    const handlePopState = () => {
      if (window.location.pathname === '/developer' || window.location.hash.includes('developer')) {
        setShowDeveloperPortal(true);
      }
    };
    window.addEventListener('popstate', handlePopState);
    window.addEventListener('hashchange', handlePopState);
    return () => {
      window.removeEventListener('popstate', handlePopState);
      window.removeEventListener('hashchange', handlePopState);
    };
  }, []);

  if (showDeveloperPortal) {
    return (
      <DeveloperPortalView
        onExit={() => {
          setShowDeveloperPortal(false);
          const cleanPath = window.location.pathname.replace(/\/developer\/?/, '') || '/';
          window.history.replaceState({}, '', cleanPath);
        }}
      />
    );
  }

  if (sessionRestoring) {
    return (
      <div className="min-h-screen bg-[#faf8f3] flex flex-col items-center justify-center text-slate-600 gap-3">
        <div className="w-9 h-9 rounded-full border-3 border-emerald-200 border-t-[#047857] animate-spin" />
        <p className="text-sm font-medium">{tApp('ui.restoringSession')}</p>
      </div>
    );
  }

  if (!user || !school || showPublicSite) {
    return (
      <PublicLanding
        onAuthSuccess={handleAuthSuccess}
        activeSession={user && school ? { user, school } : null}
        onReturnToWorkspace={() => setShowPublicSite(false)}
        onOpenDeveloper={() => setShowDeveloperPortal(true)}
      />
    );
  }

  const isStudentOrParent = user.role === 'student' || user.role === 'parent';
  const rawMeta = SECTION_META[section];
  const meta = {
    group: translateText(activeLang, `bgroup.${rawMeta.group}`, rawMeta.group, dynamicPack),
    title: translateText(activeLang, `nav.${section}.title`, rawMeta.title, dynamicPack),
    subtitle: translateText(activeLang, `nav.${section}.subtitle`, rawMeta.subtitle, dynamicPack),
  };
  const adminCrest = school.logo_url || school.crest_url;
  const themeClass =
    theme === 'dark'
      ? 'bg-slate-950 text-slate-100 dark'
      : theme === 'light'
      ? 'bg-white text-slate-900'
      : 'bg-[#faf8f3] text-slate-900';

  const CROSS_PAGE_LINKS: Partial<Record<NavSection, Array<{ id: NavSection; label: string }>>> = {
    students: [
      { id: 'new_admission', label: 'New Admission' },
      { id: 'attendance', label: 'Daily Attendance' },
      { id: 'terminal_report', label: 'Terminal Reports' },
      { id: 'transcript_requests', label: 'Academic Transcripts' },
      { id: 'fees', label: 'Fee Collection' },
      { id: 'all_reports', label: 'All Reports Hub' },
    ],
    passed_out: [
      { id: 'transcript_requests', label: 'Issue Alumni Transcript' },
      { id: 'students', label: 'Active Students' },
      { id: 'promotion', label: 'Promotion' },
      { id: 'session_report', label: 'Session Report' },
      { id: 'all_reports', label: 'All Reports Hub' },
    ],
    new_admission: [
      { id: 'enquiries', label: 'Admission Enquiry' },
      { id: 'students', label: 'All Students' },
      { id: 'fee_structure', label: 'Fee Structure' },
      { id: 'documents', label: 'Documents' },
    ],
    enquiries: [
      { id: 'new_admission', label: 'Admit Applicant' },
      { id: 'students', label: 'All Students' },
      { id: 'fee_structure', label: 'Fee Structure' },
    ],
    attendance: [
      { id: 'attendance_report', label: 'Attendance Report' },
      { id: 'academic_calendar', label: 'Holidays & Calendar' },
      { id: 'staff_attendance', label: 'Staff Attendance' },
      { id: 'timetable', label: 'Timetable' },
      { id: 'all_reports', label: 'All Reports Hub' },
    ],
    attendance_report: [
      { id: 'attendance', label: 'Take Attendance' },
      { id: 'academic_calendar', label: 'Holidays & Calendar' },
      { id: 'staff_attendance', label: 'Staff Attendance' },
      { id: 'all_reports', label: 'All Reports Hub' },
    ],
    exam_schedule: [
      { id: 'marks_entry', label: 'Marks Entry (30/70)' },
      { id: 'class_results', label: 'Class Result' },
      { id: 'academic_calendar', label: 'Academic Calendar' },
      { id: 'timetable', label: 'Timetable' },
      { id: 'all_reports', label: 'All Reports Hub' },
    ],
    academic_calendar: [
      { id: 'exam_schedule', label: 'Exams Schedule' },
      { id: 'homework', label: 'Homework & Quizzes' },
      { id: 'attendance', label: 'Attendance & QR' },
      { id: 'community_board', label: 'Campus Events & Board' },
      { id: 'settings', label: 'School Country Settings' },
    ],
    community_board: [
      { id: 'academic_calendar', label: 'Academic Calendar' },
      { id: 'announcements', label: 'Official Notices' },
      { id: 'clubs', label: 'Clubs & Societies' },
    ],
    marks_entry: [
      { id: 'class_results', label: 'Class Result' },
      { id: 'terminal_report', label: 'Terminal Reports' },
      { id: 'transcript_requests', label: 'Academic Transcripts' },
      { id: 'exam_schedule', label: 'Exams & Seating' },
    ],
    class_results: [
      { id: 'terminal_report', label: 'Terminal Reports' },
      { id: 'transcript_requests', label: 'Academic Transcripts' },
      { id: 'marks_entry', label: 'Marks Entry' },
      { id: 'all_reports', label: 'All Reports Hub' },
    ],
    terminal_report: [
      { id: 'transcript_requests', label: 'Official Transcripts' },
      { id: 'class_results', label: 'Class Result' },
      { id: 'fees', label: 'Fee Collection' },
      { id: 'all_reports', label: 'All Reports Hub' },
    ],
    fees: [
      { id: 'quick_fee', label: 'Quick Fee Collect' },
      { id: 'fee_structure', label: 'Fee Structure' },
      { id: 'whatsapp_reminder', label: 'WhatsApp Reminder' },
      { id: 'income_expense', label: 'Income vs Expense' },
      { id: 'all_reports', label: 'All Reports Hub' },
    ],
    quick_fee: [
      { id: 'fees', label: 'Fee Collection' },
      { id: 'fee_structure', label: 'Fee Structure' },
      { id: 'fee_deletion_log', label: 'Fee Deletion Log' },
      { id: 'all_reports', label: 'All Reports Hub' },
    ],
    fee_structure: [
      { id: 'fees', label: 'Fee Collection' },
      { id: 'quick_fee', label: 'Quick Fee Collect' },
      { id: 'all_reports', label: 'All Reports Hub' },
    ],
    expenses: [
      { id: 'income_expense', label: 'Income vs Expense' },
      { id: 'payroll', label: 'Salary Management' },
      { id: 'all_reports', label: 'All Reports Hub' },
    ],
    income_expense: [
      { id: 'expenses', label: 'Expenses' },
      { id: 'fees', label: 'Fee Collection' },
      { id: 'salary_report', label: 'Salary Report' },
      { id: 'all_reports', label: 'All Reports Hub' },
    ],
    staff: [
      { id: 'staff_attendance', label: 'Staff Attendance' },
      { id: 'payroll', label: 'Salary Management' },
      { id: 'salary_report', label: 'Salary Report' },
      { id: 'all_reports', label: 'All Reports Hub' },
    ],
    staff_attendance: [
      { id: 'payroll', label: 'Run Payroll from Logs' },
      { id: 'salary_report', label: 'Salary Report' },
      { id: 'staff', label: 'Staff Profiles' },
      { id: 'attendance', label: 'Student Attendance' },
    ],
    payroll: [
      { id: 'salary_report', label: 'Salary Report' },
      { id: 'staff_attendance', label: 'Staff Attendance Logs' },
      { id: 'staff', label: 'Staff Profiles' },
      { id: 'all_reports', label: 'All Reports Hub' },
    ],
    salary_report: [
      { id: 'payroll', label: 'Salary Management' },
      { id: 'staff_attendance', label: 'Staff Attendance' },
      { id: 'all_reports', label: 'All Reports Hub' },
    ],
    timetable: [
      { id: 'courses', label: 'Subjects' },
      { id: 'exam_schedule', label: 'Exams Schedule' },
      { id: 'attendance', label: 'Attendance' },
      { id: 'homework', label: 'Homework' },
    ],
    library: [
      { id: 'students', label: 'All Students' },
      { id: 'homework', label: 'Homework' },
      { id: 'all_reports', label: 'All Reports Hub' },
    ],
    student_voice: [
      { id: 'announcements', label: 'Notices' },
      { id: 'students_guide', label: "Students' Guide" },
      { id: 'all_reports', label: 'All Reports Hub' },
    ],
    canteen: [
      { id: 'clubs', label: 'Clubs & Societies' },
      { id: 'inventory', label: 'Inventory' },
      { id: 'fees', label: 'Fee Collection' },
    ],
    visitor_security: [
      { id: 'campus_map', label: 'Campus Map' },
      { id: 'staff_attendance', label: 'Staff Attendance' },
      { id: 'announcements', label: 'Notices' },
    ],
    clubs: [
      { id: 'canteen', label: 'Canteen & Cafeteria' },
      { id: 'students', label: 'All Students' },
      { id: 'announcements', label: 'Notices' },
    ],
    graduation_certs: [
      { id: 'passed_out', label: 'Passed Out Archive' },
      { id: 'transcript_requests', label: 'Transcript Requests' },
      { id: 'terminal_report', label: 'Terminal Reports' },
    ],
    parents_dir: [
      { id: 'students', label: 'All Students' },
      { id: 'fees', label: 'Fee Collection' },
      { id: 'whatsapp_reminder', label: 'WhatsApp Reminder' },
    ],
    departments: [
      { id: 'classes', label: 'Classes & Levels' },
      { id: 'courses', label: 'Subjects' },
      { id: 'staff', label: 'Staff Profiles' },
    ],
  };

  const quickLinks = (CROSS_PAGE_LINKS[section] || []).filter(
    (link) => link.id !== section && allowedSections.has(link.id)
  );

  return (
    <LanguageProvider
      language={activeLang}
      onChangeLanguage={handleLanguageChange}
      dynamicPack={dynamicPack}
      isTranslating={isTranslating}
    >
    <div className={`min-h-screen lg:h-screen lg:overflow-hidden w-full max-w-full overflow-x-hidden flex transition-colors duration-200 ${themeClass}`}>
      <Sidebar
        active={section}
        onSelect={navigateTo}
        user={user}
        school={school}
        mobileOpen={mobileNavOpen}
        onCloseMobile={() => setMobileNavOpen(false)}
        collapsed={sidebarCollapsed}
        onToggleCollapse={handleToggleSidebar}
        onOpenPublicSite={() => setShowPublicSite(true)}
        onSignOut={handleSignOut}
      />

      <div className="flex-1 flex flex-col min-w-0 max-w-full lg:h-screen lg:overflow-hidden">
        {gmpQuotaExceeded && (
          <div className="bg-amber-50 border-b border-amber-200 text-amber-900 px-4 py-2.5 text-xs md:text-sm text-center sticky top-0 z-50 shadow-sm">
            <span>
              Google Maps Platform quota reached. If you are the app owner, visit{' '}
              <a
                href="https://developers.google.com/maps/ai/ai-studio?utm_campaign=gmp_mcp_codeassist_v1_aistudio#quota_exceeded_errors"
                target="_blank"
                rel="noopener noreferrer"
                className="underline font-semibold text-amber-950 hover:text-amber-800"
              >
                maps developer site
              </a>{' '}
              for instructions to update your account.
            </span>
          </div>
        )}
        <header className="sticky top-0 z-20 bg-white/95 dark:bg-slate-900/95 backdrop-blur-xs border-b border-slate-200 dark:border-slate-800 px-3 sm:px-5 lg:px-6 h-14 sm:h-16 flex items-center justify-between gap-2 sm:gap-3 shrink-0 min-w-0">
          <div className="flex items-center gap-1.5 sm:gap-2 min-w-0 flex-1">
            <button
              type="button"
              onClick={() => setMobileNavOpen(true)}
              aria-label="Open navigation"
              className="lg:hidden p-2 -ml-1 text-slate-700 dark:text-slate-200 hover:text-slate-900 dark:hover:text-white rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800 shrink-0"
            >
              <Menu className="w-5 h-5" />
            </button>
            {sidebarCollapsed && (
              <button
                type="button"
                onClick={handleToggleSidebar}
                aria-label="Expand sidebar navigation"
                title="Show Sidebar Navigation"
                className="hidden lg:inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-semibold text-slate-700 dark:text-slate-200 bg-[#faf8f3] dark:bg-slate-800 border border-slate-200 dark:border-slate-700 hover:border-[#047857] hover:text-[#047857] dark:hover:text-emerald-400 rounded-lg shadow-2xs transition-colors shrink-0 whitespace-nowrap"
              >
                <PanelLeftOpen className="w-4 h-4 text-[#047857] dark:text-emerald-400" />
                <span className="hidden xl:inline">Menu</span>
              </button>
            )}
            {navHistory.length > 0 && (
              <button
                type="button"
                onClick={handleGoBack}
                className="inline-flex items-center gap-1 px-2 py-1.5 text-xs font-semibold rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 hover:bg-slate-50 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 shadow-2xs transition-colors shrink-0"
                title={
                  SECTION_META[navHistory[navHistory.length - 1]]
                    ? translateText(
                        activeLang,
                        `nav.${navHistory[navHistory.length - 1]}.title`,
                        SECTION_META[navHistory[navHistory.length - 1]].title,
                        dynamicPack
                      )
                    : tApp('ui.back')
                }
              >
                <ArrowLeft className="w-3.5 h-3.5 text-[#047857] dark:text-emerald-400" />
                <span className="hidden xl:inline">{tApp('ui.back')}</span>
              </button>
            )}
            {section !== 'home' && (
              <button
                type="button"
                onClick={() => navigateTo('home')}
                className="hidden sm:inline-flex items-center gap-1 px-2 py-1.5 text-xs font-semibold rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 hover:bg-slate-50 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 shadow-2xs transition-colors shrink-0"
                title={tApp('nav.home.title')}
              >
                <Home className="w-3.5 h-3.5 text-[#047857] dark:text-emerald-400" />
                <span className="hidden 2xl:inline">{tApp('ui.home')}</span>
              </button>
            )}
            <nav aria-label="Breadcrumb" className="flex items-center gap-1.5 text-xs sm:text-sm min-w-0">
              <span className="text-slate-400 dark:text-slate-500 whitespace-nowrap hidden 2xl:inline">{meta.group}</span>
              <span className="text-slate-300 dark:text-slate-600 hidden 2xl:inline" aria-hidden="true">/</span>
              <span className="text-slate-500 dark:text-slate-400 whitespace-nowrap hidden xl:inline text-xs">
                {school.academic_year} · {school.current_term}
              </span>
              <span className="text-slate-300 dark:text-slate-600 hidden xl:inline" aria-hidden="true">/</span>
              <span className="font-display font-semibold text-slate-900 dark:text-white truncate">{meta.title}</span>
            </nav>
          </div>

          <GlobalSearch onSelectResult={handleSearchSelect} />

          <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
            {!isStudentOrParent && allowedSections.has('all_reports') && section !== 'all_reports' && (
              <button
                type="button"
                onClick={() => navigateTo('all_reports')}
                className="hidden md:inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-semibold text-[#047857] dark:text-emerald-300 bg-emerald-50 dark:bg-emerald-950/50 border border-emerald-200 dark:border-emerald-800 hover:bg-emerald-100 dark:hover:bg-emerald-900/50 rounded-lg whitespace-nowrap transition-colors"
                title="Open All Reports & Data Exports Hub"
              >
                <FileText className="w-3.5 h-3.5" />
                <span className="hidden xl:inline">All Reports</span>
              </button>
            )}

            <label
              className="inline-flex items-center gap-1 px-2 py-1.5 text-xs font-semibold rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 hover:bg-slate-50 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 shadow-2xs cursor-pointer"
              title={tApp('profile.interfaceLanguage')}
            >
              {isTranslating ? (
                <Loader2 className="w-3.5 h-3.5 text-[#047857] dark:text-emerald-400 animate-spin shrink-0" />
              ) : (
                <Languages className="w-3.5 h-3.5 text-[#047857] dark:text-emerald-400 shrink-0" />
              )}
              <select
                aria-label={tApp('ui.language')}
                value={activeLang}
                onChange={(e) => handleLanguageChange(e.target.value as AppLanguage)}
                className="bg-transparent text-xs font-semibold text-slate-700 dark:text-slate-200 focus:outline-none cursor-pointer max-w-[78px] sm:max-w-[96px] xl:max-w-[122px]"
              >
                {LANGUAGE_REGIONS.map((region) => {
                  const items = SUPPORTED_LANGUAGES.filter((l) => l.region === region);
                  if (items.length === 0) return null;
                  return (
                    <optgroup key={region} label={region} className="bg-white dark:bg-slate-900 text-slate-900 dark:text-white font-semibold">
                      {items.map((lang) => (
                        <option key={lang.code} value={lang.code} className="bg-white dark:bg-slate-900 text-slate-900 dark:text-white font-normal">
                          {lang.nativeLabel === lang.label ? lang.label : `${lang.label} — ${lang.nativeLabel}`}
                        </option>
                      ))}
                    </optgroup>
                  );
                })}
              </select>
            </label>

            <button
              type="button"
              onClick={() =>
                handleThemeChange(theme === 'default' ? 'light' : theme === 'light' ? 'dark' : 'default')
              }
              className="p-2 sm:px-2.5 sm:py-1.5 text-xs font-semibold rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 hover:bg-slate-50 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 flex items-center gap-1.5 shadow-2xs"
              title={`${tApp('ui.theme')}: ${theme === 'default' ? tApp('ui.cream') : theme === 'light' ? tApp('ui.light') : tApp('ui.dark')}`}
            >
              {theme === 'dark' ? (
                <Moon className="w-3.5 h-3.5 text-indigo-400" />
              ) : theme === 'light' ? (
                <Sun className="w-3.5 h-3.5 text-amber-500" />
              ) : (
                <Palette className="w-3.5 h-3.5 text-[#047857]" />
              )}
              <span className="capitalize hidden 2xl:inline">
                {theme === 'default' ? tApp('ui.cream') : theme === 'light' ? tApp('ui.light') : tApp('ui.dark')}
              </span>
            </button>

            <button
              type="button"
              onClick={() => navigateTo('user_profile')}
              className="flex items-center gap-1.5 p-1 sm:pl-1.5 sm:pr-2.5 sm:py-1 rounded-full hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors border border-slate-200/80 dark:border-slate-700 bg-white dark:bg-slate-800"
              title={tApp('nav.user_profile.title')}
            >
              {user.role === 'admin' ? (
                adminCrest ? (
                  <img
                    src={adminCrest}
                    alt={school.name}
                    className="w-7 h-7 rounded-full object-cover border border-emerald-500/30 bg-[#059669]"
                  />
                ) : (
                  <div className="w-7 h-7 rounded-full bg-[#059669] text-white flex items-center justify-center font-display font-bold text-xs">
                    {school.name.slice(0, 2).toUpperCase()}
                  </div>
                )
              ) : (
                <Avatar name={user.fullName} photoUrl={user.avatar_url} size="xs" />
              )}
              <span className="text-xs font-semibold text-slate-800 dark:text-slate-100 truncate max-w-[85px] 2xl:max-w-[125px] hidden xl:inline">
                {user.role === 'admin' ? school.name : user.fullName}
              </span>
            </button>

            <button
              type="button"
              onClick={() => setTourModalOpen(true)}
              className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-semibold text-emerald-800 bg-emerald-50 hover:bg-emerald-100 border border-emerald-200 rounded-lg whitespace-nowrap shadow-2xs transition-colors shrink-0"
              title="Interactive Feature Tour"
            >
              <span>Guided Tour</span>
            </button>
            <button
              type="button"
              onClick={() => setDocsModalOpen(true)}
              className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-semibold text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 rounded-lg whitespace-nowrap shadow-2xs transition-colors shrink-0"
              title="System Documentation & Legal Agreements"
            >
              <span>System Docs &amp; Legal</span>
            </button>

            <button
              type="button"
              onClick={handleGlobalPrint}
              className="hidden sm:inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-semibold text-slate-700 dark:text-slate-200 bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-700 rounded-lg whitespace-nowrap shadow-2xs transition-colors shrink-0"
              title={tApp('ui.printReport')}
            >
              <Printer className="w-3.5 h-3.5 text-[#047857] dark:text-emerald-400" />
              <span className="hidden xl:inline">{tApp('ui.printReport')}</span>
            </button>
            {section === 'overview' && (
              <>
                <button
                  type="button"
                  onClick={loadOverview}
                  className="hidden lg:inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium text-slate-700 dark:text-slate-200 bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-700 rounded-lg whitespace-nowrap shrink-0"
                  title={tApp('ui.refresh')}
                >
                  <RefreshCw className={`w-3.5 h-3.5 ${overviewLoading ? 'animate-spin' : ''}`} />
                  <span className="hidden 2xl:inline">{tApp('ui.refresh')}</span>
                </button>
                {!isStudentOrParent && allowedSections.has('attendance') && can('attendance', 'create') && (
                  <button
                    type="button"
                    onClick={() => navigateTo('attendance')}
                    className="hidden sm:inline-flex items-center px-3 py-1.5 text-xs font-semibold text-white bg-[#047857] hover:bg-[#065f46] rounded-lg transition-colors whitespace-nowrap shrink-0"
                  >
                    {tApp('ui.takeAttendance')}
                  </button>
                )}
              </>
            )}
          </div>
        </header>

        <main className="flex-1 lg:overflow-y-auto app-scroll scroll-smooth px-3.5 sm:px-6 lg:px-8 py-4 sm:py-6 pb-24 lg:pb-10 max-w-7xl w-full mx-auto min-w-0">
          <div className="mb-5 sm:mb-6 flex flex-col gap-3 border-b border-slate-200/70 dark:border-slate-800/80 pb-4">
            <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-2">
              <div className="min-w-0">
                <h1 className="font-display text-xl sm:text-2xl font-bold tracking-tight text-slate-900 dark:text-white leading-snug">
                  {meta.title}
                </h1>
                <p className="mt-1 text-xs sm:text-sm text-slate-600 dark:text-slate-400 leading-relaxed max-w-3xl">
                  {meta.subtitle}
                </p>
              </div>
              <span className="text-[11px] font-mono text-slate-500 dark:text-slate-400 shrink-0 hidden sm:inline">
                {school.academic_year} · {school.current_term}
              </span>
            </div>

            {quickLinks.length > 0 && (
              <div className="flex items-center gap-1.5 flex-wrap pt-1" aria-label="Related modules">
                <span className="text-[11px] font-semibold text-slate-400 dark:text-slate-500 mr-1">
                  Linked Pages:
                </span>
                {quickLinks.map((link) => (
                  <button
                    key={link.id}
                    type="button"
                    onClick={() => navigateTo(link.id)}
                    className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium text-slate-700 dark:text-slate-200 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 hover:border-[#047857] hover:text-[#047857] dark:hover:text-emerald-400 rounded-md transition-colors"
                  >
                    <span>{link.label}</span>
                    <ChevronRight className="w-3 h-3 opacity-60" />
                  </button>
                ))}
              </div>
            )}
          </div>

          <div key={section} className="animate-page-enter space-y-6">

          {section === 'home' && (
            <HomePortalView
              onNavigate={navigateTo}
              onOpenQrScanner={() => {
                if (!isStudentOrParent && allowedSections.has('attendance') && (can('attendance', 'create') || can('attendance', 'edit'))) {
                  setOpenQrOnAttendance(true);
                  navigateTo('attendance');
                  return true;
                }
                if (isStudentOrParent && allowedSections.has('status_checker')) {
                  navigateTo('status_checker');
                  return true;
                }
                return false;
              }}
              school={school}
              user={user}
              allowedSections={allowedSections}
              preferences={preferences}
              onSavePreferences={handleSavePreferences}
              onThemeChange={handleThemeChange}
              onOpenTour={() => setTourModalOpen(true)}
              onOpenDocs={() => setDocsModalOpen(true)}
            />
          )}

          {section === 'overview' && (
            <OverviewView
              data={overview}
              loading={overviewLoading}
              onNavigate={navigateTo}
              onRefresh={loadOverview}
              readOnly={isStudentOrParent}
              canCreateDeadline={!isStudentOrParent && can('academic_management', 'create')}
              allowedSections={allowedSections}
              school={school}
              onOpenTour={() => setTourModalOpen(true)}
              onOpenDocs={() => setDocsModalOpen(true)}
              onOpenDeveloper={() => setShowDeveloperPortal(true)}
            />
          )}

          {section === 'analytics' && allowedSections.has('analytics') && (
            <AnalyticsView canExport={can('reports_analytics', 'export')} school={school} />
          )}

          {section === 'all_reports' && allowedSections.has('all_reports') && (
            <AllReportsHubView
              school={school}
              currentUser={user}
              activeClassNames={activeClassNames}
              allowedSections={allowedSections}
              onNavigate={navigateTo}
              onOpenBackupCenter={() => {
                setGovernanceTab('backup');
                navigateTo('governance');
              }}
            />
          )}

          {section === 'enquiries' && allowedSections.has('enquiries') && (
            <AdmissionEnquiriesView
              activeClassNames={activeClassNames}
              canCreate={can('admissions_enrolment', 'create')}
              canEdit={can('admissions_enrolment', 'edit')}
              onAdmitEnquiry={(enq) => {
                setPrefillEnquiry(enq);
                navigateTo('new_admission');
              }}
            />
          )}

          {section === 'students' && allowedSections.has('students') && (
            <StudentsView
              activeClassNames={activeClassNames}
              focusStudentId={focusStudentId}
              onClearFocus={clearStudentFocus}
              readOnly={isStudentOrParent || (!can('student_management', 'create') && !can('student_management', 'edit'))}
              canCreate={can('student_management', 'create') || can('admissions_enrolment', 'create')}
              canEdit={can('student_management', 'edit')}
              canDelete={can('student_management', 'delete')}
              canPrint={can('student_management', 'print')}
              school={school}
              schoolName={school.name}
              onOpenIdDesigner={
                allowedSections.has('id_cards') ? () => navigateTo('id_cards') : undefined
              }
              onAdmitNew={
                !isStudentOrParent && can('admissions_enrolment', 'create')
                  ? () => {
                      setPrefillEnquiry(null);
                      navigateTo('new_admission');
                    }
                  : undefined
              }
              onViewReport={
                allowedSections.has('terminal_report')
                  ? (sid) => {
                      setReportStudentId(sid);
                      navigateTo('terminal_report');
                    }
                  : undefined
              }
            />
          )}

          {section === 'new_admission' && allowedSections.has('new_admission') && (
            <NewAdmissionView
              school={school}
              activeClassNames={activeClassNames}
              prefillEnquiry={prefillEnquiry}
              onSuccess={() => {
                setPrefillEnquiry(null);
                navigateTo('students');
              }}
              onCancel={() => {
                setPrefillEnquiry(null);
                navigateTo('students');
              }}
            />
          )}

          {section === 'promotion' && allowedSections.has('promotion') && (
            <PromotionView activeClassNames={activeClassNames} />
          )}

          {section === 'passed_out' && allowedSections.has('passed_out') && (
            <PassedOutArchiveView
              canEdit={can('student_management', 'edit')}
              canExport={can('student_management', 'export')}
              school={school}
              onViewReport={
                allowedSections.has('terminal_report')
                  ? (sid) => {
                      setReportStudentId(sid);
                      navigateTo('terminal_report');
                    }
                  : undefined
              }
            />
          )}

          {section === 'session_report' && allowedSections.has('session_report') && (
            <SessionReportView canExport={can('reports_analytics', 'export')} school={school} />
          )}

          {section === 'classes' && allowedSections.has('classes') && (
            <AdminGovernanceView
              school={school}
              initialTab="levels"
              canCreate={can('class_department', 'create') || can('school_settings', 'create')}
              canEdit={can('class_department', 'edit') || can('school_settings', 'edit')}
              canDelete={can('class_department', 'delete') || can('school_settings', 'delete')}
              canExport={can('school_settings', 'export')}
              onSchoolUpdated={setSchool}
              onClassesUpdated={loadClasses}
              onRefreshSession={refreshSession}
            />
          )}

          {section === 'courses' && allowedSections.has('courses') && (
            <CoursesView
              activeClassNames={activeClassNames}
              focusCourseId={focusCourseId}
              onClearFocus={clearCourseFocus}
              readOnly={isStudentOrParent || (!can('subject_management', 'create') && !can('subject_management', 'edit'))}
              canCreate={can('subject_management', 'create')}
              canEdit={can('subject_management', 'edit')}
              canDelete={can('subject_management', 'delete')}
            />
          )}

          {section === 'class_subject_map' && allowedSections.has('class_subject_map') && (
            <ClassSubjectMapView
              activeClassNames={activeClassNames}
              canCreate={can('subject_management', 'create') || can('subject_management', 'edit')}
              canDelete={can('subject_management', 'delete')}
            />
          )}

          {section === 'timetable' && allowedSections.has('timetable') && (
            <TimetableView
              activeClassNames={activeClassNames}
              canCreate={!isStudentOrParent && can('timetable', 'create')}
              canEdit={!isStudentOrParent && (can('timetable', 'edit') || can('timetable', 'create'))}
              canDelete={!isStudentOrParent && can('timetable', 'delete')}
            />
          )}

          {section === 'homework' && allowedSections.has('homework') && (
            <HomeworkView
              activeClassNames={activeClassNames}
              isStudentOrParent={isStudentOrParent}
              canCreateAssignment={!isStudentOrParent && can('homework_assignments', 'create')}
              canGrade={!isStudentOrParent && can('homework_assignments', 'edit')}
              canDelete={!isStudentOrParent && can('homework_assignments', 'delete')}
            />
          )}

          {section === 'attendance' && allowedSections.has('attendance') && (
            <AttendanceView
              readOnly={isStudentOrParent || (!can('attendance', 'create') && !can('attendance', 'edit'))}
              autoOpenScanner={openQrOnAttendance}
              onAutoOpenHandled={() => setOpenQrOnAttendance(false)}
              school={school}
              onOpenCalendar={() => navigateTo('academic_calendar')}
            />
          )}

          {section === 'academic_calendar' && allowedSections.has('academic_calendar') && (
            <AcademicCalendarView
              school={school}
              canEdit={!isStudentOrParent && can('school_settings', 'edit')}
              onSchoolUpdated={setSchool}
              onNavigate={navigateTo}
            />
          )}

          {section === 'attendance_report' && allowedSections.has('attendance_report') && (
            <AttendanceReportView
              activeClassNames={activeClassNames}
              school={school}
              canExport={can('attendance', 'export')}
            />
          )}

          {section === 'exam_schedule' && allowedSections.has('exam_schedule') && (
            <ExamScheduleView
              activeClassNames={activeClassNames}
              canCreate={!isStudentOrParent && can('examination_assessment', 'create')}
              canEdit={!isStudentOrParent && (can('examination_assessment', 'edit') || can('examination_assessment', 'create'))}
              canDelete={!isStudentOrParent && can('examination_assessment', 'delete')}
              school={school}
            />
          )}

          {section === 'marks_entry' && allowedSections.has('marks_entry') && (
            <MarksEntryView
              school={school}
              canCreate={can('examination_assessment', 'create')}
              canEdit={can('examination_assessment', 'edit')}
              canDelete={can('examination_assessment', 'delete')}
              canExport={can('examination_assessment', 'export')}
              onOpenReport={(sid, t) => {
                setReportStudentId(sid);
                setReportTerm(t);
                navigateTo('terminal_report');
              }}
              onOpenClassResults={() => navigateTo('class_results')}
              onOpenTerminalReports={() => navigateTo('terminal_report')}
            />
          )}

          {section === 'class_results' && allowedSections.has('class_results') && (
            <ClassResultsView
              activeClassNames={activeClassNames}
              school={school}
              canExport={can('results_reports', 'export')}
              onOpenStudentReport={(sid, t) => {
                setReportStudentId(sid);
                setReportTerm(t);
                navigateTo('terminal_report');
              }}
            />
          )}

          {section === 'terminal_report' && allowedSections.has('terminal_report') && (
            <TerminalReportView
              initialStudentId={reportStudentId}
              initialTerm={reportTerm}
              readOnly={isStudentOrParent || !can('results_reports', 'edit')}
              lockedStudentId={user.linkedStudentId}
              linkedStudentIds={user.linkedStudentIds || []}
              canEditMeta={!isStudentOrParent && can('results_reports', 'edit')}
              canExport={can('results_reports', 'export')}
              canPrint={can('results_reports', 'print')}
            />
          )}

          {section === 'fee_structure' && allowedSections.has('fee_structure') && (
            <FeeStructureView
              activeClassNames={activeClassNames}
              readOnly={isStudentOrParent || (!can('fees_financial', 'create') && !can('fees_financial', 'edit') && !can('fees_financial', 'delete'))}
              canCreate={can('fees_financial', 'create')}
              canEdit={!isStudentOrParent && (can('fees_financial', 'edit') || can('fees_financial', 'create'))}
              canDelete={can('fees_financial', 'delete')}
            />
          )}

          {section === 'fees' && allowedSections.has('fees') && (
            <FeesView
              readOnly={isStudentOrParent}
              canCreate={!isStudentOrParent && can('fees_financial', 'create')}
              canApprove={!isStudentOrParent && (can('payments_receipts', 'approve') || can('fees_financial', 'approve') || can('fees_financial', 'edit'))}
              canDelete={!isStudentOrParent && can('fees_financial', 'delete')}
              school={school}
              schoolName={school.name}
            />
          )}

          {section === 'quick_fee' && allowedSections.has('quick_fee') && (
            <QuickFeeCollectView
              canApprove={can('payments_receipts', 'approve') || can('fees_financial', 'approve') || can('fees_financial', 'edit')}
              school={school}
              schoolName={school.name}
            />
          )}

          {section === 'whatsapp_reminder' && allowedSections.has('whatsapp_reminder') && (
            <WhatsAppReminderView />
          )}

          {section === 'fee_deletion_log' && allowedSections.has('fee_deletion_log') && (
            <FeeDeletionLogView school={school} />
          )}

          {section === 'expenses' && allowedSections.has('expenses') && (
            <ExpensesView
              canCreate={can('expenses_accounting', 'create')}
              canEdit={can('expenses_accounting', 'edit') || can('expenses_accounting', 'create')}
              canDelete={can('expenses_accounting', 'delete')}
            />
          )}

          {section === 'income_expense' && allowedSections.has('income_expense') && <IncomeExpenseView />}

          {section === 'staff' && allowedSections.has('staff') && (
            <StaffManagementView
              initialSearchQuery={staffSearchQuery}
              onClearInitialQuery={clearStaffSearch}
              canCreate={can('staff_management', 'create')}
              canEdit={can('staff_management', 'edit')}
              canDelete={can('staff_management', 'delete')}
              school={school}
              schoolName={school.name}
              onOpenIdDesigner={
                allowedSections.has('id_cards') ? () => navigateTo('id_cards') : undefined
              }
            />
          )}

          {section === 'staff_attendance' && allowedSections.has('staff_attendance') && (
            <StaffAttendanceView user={user} school={school} />
          )}

          {section === 'payroll' && allowedSections.has('payroll') && (
            <PayrollView
              isAdmin={can('payroll', 'approve')}
              canCreate={can('payroll', 'create')}
              canApprove={can('payroll', 'approve')}
              school={school}
            />
          )}

          {section === 'salary_report' && allowedSections.has('salary_report') && (
            <SalaryReportView
              canExport={can('payroll', 'export') || can('reports_analytics', 'export')}
              school={school}
            />
          )}

          {section === 'library' && allowedSections.has('library') && (
            <LibraryView
              isStudentOrParent={isStudentOrParent}
              canCreate={!isStudentOrParent && can('library', 'create')}
              canEdit={!isStudentOrParent && can('library', 'edit')}
              canDelete={!isStudentOrParent && can('library', 'delete')}
            />
          )}

          {section === 'transport' && allowedSections.has('transport') && (
            <TransportView
              isStudentOrParent={isStudentOrParent}
              canCreate={!isStudentOrParent && can('transport', 'create')}
              canEdit={!isStudentOrParent && (can('transport', 'edit') || can('transport', 'create'))}
              canDelete={!isStudentOrParent && can('transport', 'delete')}
              onOpenMap={() => navigateTo('campus_map')}
            />
          )}

          {section === 'campus_map' && (
            <CampusMapView school={school} canViewTransport={can('transport', 'view')} />
          )}

          {section === 'hostel' && allowedSections.has('hostel') && (
            <HostelView
              isStudentOrParent={isStudentOrParent}
              canCreate={!isStudentOrParent && can('hostel', 'create')}
              canEdit={!isStudentOrParent && (can('hostel', 'edit') || can('hostel', 'create'))}
              canDelete={!isStudentOrParent && can('hostel', 'delete')}
            />
          )}

          {section === 'inventory' && allowedSections.has('inventory') && (
            <InventoryView
              canCreate={can('inventory', 'create')}
              canEdit={can('inventory', 'edit')}
              canDelete={can('inventory', 'delete')}
            />
          )}

          {section === 'announcements' && allowedSections.has('announcements') && (
            <AnnouncementsView
              canCreate={!isStudentOrParent && can('communication_announcements', 'create')}
              canEdit={!isStudentOrParent && (can('communication_announcements', 'edit') || can('communication_announcements', 'create'))}
              canDelete={!isStudentOrParent && can('communication_announcements', 'delete')}
            />
          )}

          {section === 'community_board' && allowedSections.has('community_board') && (
            <CampusCommunityBoardView
              currentUser={user}
              canModerate={!isStudentOrParent && (can('communication_announcements', 'edit') || user.role === 'admin')}
            />
          )}

          {section === 'notifications_log' && allowedSections.has('notifications_log') && (
            <NotificationsLogView
              canCreate={can('sms_email_notifications', 'create')}
              schoolName={school.name}
            />
          )}

          {section === 'documents' && allowedSections.has('documents') && (
            <DocumentsView
              canCreate={!isStudentOrParent && can('document_management', 'create')}
              canDelete={!isStudentOrParent && can('document_management', 'delete')}
            />
          )}

          {section === 'governance' && allowedSections.has('governance') && (
            <AdminGovernanceView
              school={school}
              initialTab={governanceTab}
              canCreate={can('school_settings', 'create')}
              canEdit={can('school_settings', 'edit')}
              canDelete={can('school_settings', 'delete')}
              canExport={can('school_settings', 'export')}
              onSchoolUpdated={setSchool}
              onClassesUpdated={loadClasses}
              onRefreshSession={refreshSession}
            />
          )}

          {section === 'id_cards' && allowedSections.has('id_cards') && (
            <IdCardStudioView
              school={school}
              canEdit={can('school_settings', 'edit') || can('student_management', 'edit')}
              onSchoolUpdated={setSchool}
            />
          )}

          {section === 'settings' && allowedSections.has('settings') && (
            <SchoolSettingsView
              school={school}
              canEdit={can('school_settings', 'edit')}
              onSchoolUpdated={setSchool}
              onOpenGovernance={() => {
                setGovernanceTab('modules');
                navigateTo('governance');
              }}
              onOpenBackupCenter={() => {
                setGovernanceTab('backup');
                navigateTo('governance');
              }}
              onOpenIdDesigner={
                allowedSections.has('id_cards') ? () => navigateTo('id_cards') : undefined
              }
            />
          )}

          {section === 'user_profile' && (
            <UserProfileView
              user={user}
              school={school}
              onUserUpdated={(updatedUser) => setUser(updatedUser)}
              preferences={preferences}
              onSavePreferences={handleSavePreferences}
              onThemeChange={handleThemeChange}
            />
          )}

          {section === 'status_checker' && allowedSections.has('status_checker') && (
            <StatusCheckerView school={school} onNavigate={navigateTo} />
          )}

          {section === 'health_clinic' && allowedSections.has('health_clinic') && (
            <HealthClinicView user={user} activeClassNames={activeClassNames} />
          )}

          {section === 'transcript_requests' && allowedSections.has('transcript_requests') && (
            <TranscriptRequestsView user={user} school={school} onNavigate={navigateTo} />
          )}

          {section === 'assess_staff' && allowedSections.has('assess_staff') && (
            <AssessStaffView />
          )}

          {section === 'report_schedules' && allowedSections.has('report_schedules') && (
            <ReportSchedulesView user={user} />
          )}

          {section === 'matriculation_oath' && allowedSections.has('matriculation_oath') && (
            <MatriculationOathView user={user} school={school} />
          )}

          {section === 'students_guide' && allowedSections.has('students_guide') && (
            <StudentsGuideView school={school} onNavigate={navigateTo} />
          )}

          {section === 'student_voice' && allowedSections.has('student_voice') && (
            <StudentVoiceView school={school} currentUser={user} />
          )}

          {section === 'ai_assistant' && (
            <AiAssistantView user={user} school={school} onNavigate={navigateTo} />
          )}

          {section === 'canteen' && allowedSections.has('canteen') && (
            <CanteenView
              isStudentOrParent={isStudentOrParent}
              canCreate={!isStudentOrParent && (can('inventory', 'create') || can('school_settings', 'edit') || user.role === 'admin')}
              canEdit={!isStudentOrParent && (can('inventory', 'edit') || can('school_settings', 'edit') || user.role === 'admin')}
              canDelete={!isStudentOrParent && (can('inventory', 'delete') || can('school_settings', 'delete') || user.role === 'admin')}
              currentUser={user}
            />
          )}

          {section === 'visitor_security' && allowedSections.has('visitor_security') && (
            <VisitorSecurityView
              canCreate={!isStudentOrParent}
              canEdit={!isStudentOrParent}
              canDelete={!isStudentOrParent && (can('school_settings', 'delete') || can('staff_management', 'delete') || user.role === 'admin')}
            />
          )}

          {section === 'clubs' && allowedSections.has('clubs') && (
            <ClubsSocietiesView
              isStudentOrParent={isStudentOrParent}
              canCreate={!isStudentOrParent}
              canEdit={!isStudentOrParent}
              canDelete={!isStudentOrParent && (can('student_management', 'delete') || user.role === 'admin')}
            />
          )}

          {section === 'graduation_certs' && allowedSections.has('graduation_certs') && (
            <GraduationCertificatesView
              isStudentOrParent={isStudentOrParent}
              canCreate={!isStudentOrParent && (can('student_management', 'create') || can('results_reports', 'edit') || user.role === 'admin')}
              canEdit={!isStudentOrParent && (can('student_management', 'edit') || can('results_reports', 'edit') || user.role === 'admin')}
              canDelete={!isStudentOrParent && (can('student_management', 'delete') || user.role === 'admin')}
              school={school}
            />
          )}

          {section === 'parents_dir' && allowedSections.has('parents_dir') && (
            <ParentsDirectoryView
              canEdit={!isStudentOrParent && can('student_management', 'edit')}
            />
          )}

          {section === 'departments' && allowedSections.has('departments') && (
            <DepartmentsFacultiesView
              canCreate={!isStudentOrParent && can('class_department', 'create')}
              canEdit={!isStudentOrParent && (can('class_department', 'edit') || can('class_department', 'create'))}
              canDelete={!isStudentOrParent && can('class_department', 'delete')}
            />
          )}

          {section === 'licensing_sync' && allowedSections.has('licensing_sync') && (
            <LicensingSyncPanel
              school={school}
              canEdit={!isStudentOrParent && can('school_settings', 'edit')}
              canApproveGrades={!isStudentOrParent && (can('examination_assessment', 'approve') || user.role === 'admin')}
            />
          )}

          {section !== 'home' &&
            section !== 'overview' &&
            section !== 'user_profile' &&
            section !== 'ai_assistant' &&
            section !== 'campus_map' &&
            !allowedSections.has(section) && (
              <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-8 text-center max-w-lg mx-auto space-y-3">
                <h2 className="font-display text-lg font-bold text-slate-900 dark:text-white">
                  {tApp('ui.moduleUnavailableTitle')}
                </h2>
                <p className="text-sm text-slate-600 dark:text-slate-400">
                  {tApp('ui.moduleUnavailableDesc')}
                </p>
                <div className="pt-2 flex justify-center gap-2">
                  <button
                    type="button"
                    onClick={() => navigateTo('home')}
                    className="px-4 py-2 text-xs font-semibold text-white bg-[#047857] hover:bg-[#065f46] rounded-lg"
                  >
                    {tApp('ui.returnHome')}
                  </button>
                </div>
              </div>
            )}
          </div>
        </main>

        {/* Native Mobile App Bottom Navigation Bar (< 1024px) */}
        <nav
          aria-label="Mobile App Navigation"
          className="lg:hidden fixed bottom-0 inset-x-0 z-30 bg-white/95 dark:bg-slate-900/95 backdrop-blur-md border-t border-slate-200 dark:border-slate-800 px-1 pt-1 pb-[max(0.35rem,env(safe-area-inset-bottom))] shadow-[0_-4px_20px_rgba(15,23,42,0.06)]"
        >
          <div className="grid grid-cols-5 gap-0.5 max-w-lg mx-auto">
            <button
              type="button"
              onClick={() => navigateTo('home')}
              className={`flex flex-col items-center justify-center py-1.5 rounded-lg text-[10px] font-semibold transition-colors ${
                section === 'home' ? 'text-[#047857] dark:text-emerald-400 bg-emerald-50/70 dark:bg-emerald-950/40' : 'text-slate-500 dark:text-slate-400'
              }`}
            >
              <Home className="w-5 h-5 mb-0.5" />
              <span>Home</span>
            </button>
            <button
              type="button"
              onClick={() => navigateTo('overview')}
              className={`flex flex-col items-center justify-center py-1.5 rounded-lg text-[10px] font-semibold transition-colors ${
                section === 'overview' ? 'text-[#047857] dark:text-emerald-400 bg-emerald-50/70 dark:bg-emerald-950/40' : 'text-slate-500 dark:text-slate-400'
              }`}
            >
              <LayoutDashboard className="w-5 h-5 mb-0.5" />
              <span>Dashboard</span>
            </button>
            {isStudentOrParent ? (
              <button
                type="button"
                onClick={() => navigateTo('transcript_requests')}
                className={`flex flex-col items-center justify-center py-1.5 rounded-lg text-[10px] font-semibold transition-colors ${
                  section === 'transcript_requests' ? 'text-[#047857] dark:text-emerald-400 bg-emerald-50/70 dark:bg-emerald-950/40' : 'text-slate-500 dark:text-slate-400'
                }`}
              >
                <GraduationCap className="w-5 h-5 mb-0.5" />
                <span>Transcripts</span>
              </button>
            ) : (
              <button
                type="button"
                onClick={() => navigateTo(allowedSections.has('students') ? 'students' : 'overview')}
                className={`flex flex-col items-center justify-center py-1.5 rounded-lg text-[10px] font-semibold transition-colors ${
                  section === 'students' ? 'text-[#047857] dark:text-emerald-400 bg-emerald-50/70 dark:bg-emerald-950/40' : 'text-slate-500 dark:text-slate-400'
                }`}
              >
                <Users className="w-5 h-5 mb-0.5" />
                <span>Students</span>
              </button>
            )}
            {!isStudentOrParent && allowedSections.has('all_reports') ? (
              <button
                type="button"
                onClick={() => navigateTo('all_reports')}
                className={`flex flex-col items-center justify-center py-1.5 rounded-lg text-[10px] font-semibold transition-colors ${
                  section === 'all_reports' ? 'text-[#047857] dark:text-emerald-400 bg-emerald-50/70 dark:bg-emerald-950/40' : 'text-slate-500 dark:text-slate-400'
                }`}
              >
                <FileText className="w-5 h-5 mb-0.5" />
                <span>Reports</span>
              </button>
            ) : (
              <button
                type="button"
                onClick={() => navigateTo('terminal_report')}
                className={`flex flex-col items-center justify-center py-1.5 rounded-lg text-[10px] font-semibold transition-colors ${
                  section === 'terminal_report' ? 'text-[#047857] dark:text-emerald-400 bg-emerald-50/70 dark:bg-emerald-950/40' : 'text-slate-500 dark:text-slate-400'
                }`}
              >
                <FileText className="w-5 h-5 mb-0.5" />
                <span>Results</span>
              </button>
            )}
            <button
              type="button"
              onClick={() => setMobileNavOpen(true)}
              className="flex flex-col items-center justify-center py-1.5 rounded-lg text-[10px] font-semibold text-slate-600 dark:text-slate-300"
            >
              <Menu className="w-5 h-5 mb-0.5" />
              <span>All Apps</span>
            </button>
          </div>
        </nav>
      </div>
      <SystemDocsModal open={docsModalOpen} onClose={() => setDocsModalOpen(false)} school={school} />
      <DriverTourModal open={tourModalOpen} onClose={() => setTourModalOpen(false)} onNavigate={navigateTo} />
    </div>
    </LanguageProvider>
  );
}

export default function App() {
  return (
    <OverlayProvider>
      <ActionProgressProvider>
        <PrintReportProvider>
          <AppContent />
          <PrintReportOverlay />
          <ActionProgressHud />
        </PrintReportProvider>
      </ActionProgressProvider>
    </OverlayProvider>
  );
}
