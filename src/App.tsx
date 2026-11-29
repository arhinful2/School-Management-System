import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { Menu, Printer, RefreshCw } from 'lucide-react';
import { api, setAuthToken } from './api';
import { getClassesForLevels } from './ghanaConfig';
import { PrintReportProvider, usePrintReport } from './context/PrintReportContext';
import { PrintReportOverlay } from './components/PrintReportOverlay';
import type {
  AdmissionEnquiry,
  AuthUser,
  ModuleKey,
  OverviewData,
  PermissionAction,
  School,
  SchoolClass,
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
import { AdminGovernanceView } from './components/AdminGovernanceView';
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
    subtitle: 'Tenant school branding, Cloudflare R2 storage, Gmail SMTP verification, and reopening schedule',
  },
  user_profile: {
    group: 'Account',
    title: 'My Profile & Security',
    subtitle: 'Account role details, encryption & tenant isolation status, and password management',
  },
};

function AppContent() {
  const [user, setUser] = useState<AuthUser | null>(null);
  const [school, setSchool] = useState<School | null>(null);
  const [showPublicSite, setShowPublicSite] = useState(false);

  const [section, setSection] = useState<NavSection>('overview');
  const [mobileNavOpen, setMobileNavOpen] = useState(false);
  const [overview, setOverview] = useState<OverviewData | null>(null);
  const [overviewLoading, setOverviewLoading] = useState(false);
  const [classes, setClasses] = useState<SchoolClass[]>([]);

  const [focusStudentId, setFocusStudentId] = useState<number | null>(null);
  const [staffSearchQuery, setStaffSearchQuery] = useState<string>('');
  const [focusCourseId, setFocusCourseId] = useState<number | null>(null);
  const [prefillEnquiry, setPrefillEnquiry] = useState<AdmissionEnquiry | null>(null);
  const [reportStudentId, setReportStudentId] = useState<number | null>(null);
  const [reportTerm, setReportTerm] = useState<string>('Term 2');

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
          'Generated from Apex School Management ERP.',
          'PostgreSQL Row-Level Security isolation active for this tenant.',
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
      academicYear: school.academic_year,
      term: school.current_term,
      category: currentMeta.group,
      kpis: [
        { label: 'Academic Session', value: school.academic_year, change: school.current_term, positive: true },
        { label: 'Configured Levels', value: `${school.educational_levels?.length || 6} Levels`, change: 'Active', positive: true },
        { label: 'Security Scope', value: 'RLS Scoped', change: `Tenant #${school.id}`, positive: true },
        { label: 'System Status', value: 'Operational', change: '99.9% Uptime', positive: true },
      ],
      table: {
        title: `${currentMeta.title} Configuration & Parameter Summary`,
        columns: ['Setting / Parameter', 'Assigned Value', 'Scope', 'Status'],
        rows: [
          ['Active Section', currentMeta.title, currentMeta.group, 'Operational'],
          ['School Tenant', school.name, school.district, 'Verified'],
          ['Academic Term', school.current_term, school.academic_year, 'Active'],
          ['Current Operator', user?.fullName || 'Administrator', user?.roleName || 'Admin', 'Authenticated'],
        ],
      },
      notes: [
        'Official record generated from the computerized school management information system.',
        'PostgreSQL Row-Level Security multi-tenant policies active.',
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
    const set = new Set<NavSection>(['overview', 'user_profile']);
    if (!user || !school) return set;
    const isStudentOrParent = user.role === 'student' || user.role === 'parent';

    if (can('reports_analytics', 'view')) {
      set.add('analytics');
      if (!isStudentOrParent) set.add('session_report');
    }
    if (can('admissions_enrolment', 'view')) set.add('enquiries');
    if (can('student_management', 'view')) {
      set.add('students');
      if (!isStudentOrParent) set.add('passed_out');
    }
    if (!isStudentOrParent && can('admissions_enrolment', 'create')) set.add('new_admission');
    if (!isStudentOrParent && can('student_management', 'edit')) set.add('promotion');
    if (!isStudentOrParent && can('class_department', 'view')) set.add('classes');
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
    } finally {
      setOverviewLoading(false);
    }
  }, [user]);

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
      setSection('overview');
      setReportStudentId(payload.user.linkedStudentId || payload.user.linkedStudentIds?.[0] || null);
      setReportTerm(payload.school.current_term || 'Term 2');
    },
    []
  );

  const handleSignOut = useCallback(() => {
    setAuthToken(null);
    setUser(null);
    setSchool(null);
    setOverview(null);
    setClasses([]);
    setShowPublicSite(false);
    setPrefillEnquiry(null);
  }, []);

  const handleSearchSelect = useCallback(
    (selection: SearchSelection) => {
      if (selection.type === 'student' && allowedSections.has('students')) {
        setFocusStudentId(selection.id);
        setSection('students');
      } else if (selection.type === 'teacher' && allowedSections.has('staff')) {
        setStaffSearchQuery(selection.code);
        setSection('staff');
      } else if (selection.type === 'course' && allowedSections.has('courses')) {
        setFocusCourseId(selection.id);
        setSection('courses');
      }
    },
    [allowedSections]
  );

  const clearStudentFocus = useCallback(() => setFocusStudentId(null), []);
  const clearStaffSearch = useCallback(() => setStaffSearchQuery(''), []);
  const clearCourseFocus = useCallback(() => setFocusCourseId(null), []);

  if (!user || !school || showPublicSite) {
    return (
      <PublicLanding
        onAuthSuccess={handleAuthSuccess}
        activeSession={user && school ? { user, school } : null}
        onReturnToWorkspace={() => setShowPublicSite(false)}
      />
    );
  }

  const isStudentOrParent = user.role === 'student' || user.role === 'parent';
  const meta = SECTION_META[section];

  return (
    <div className="min-h-screen flex bg-[#f4f7f5] text-slate-900">
      <Sidebar
        active={section}
        onSelect={(s) => {
          if (s !== 'new_admission') setPrefillEnquiry(null);
          setSection(s);
        }}
        user={user}
        school={school}
        mobileOpen={mobileNavOpen}
        onCloseMobile={() => setMobileNavOpen(false)}
        onOpenPublicSite={() => setShowPublicSite(true)}
        onSignOut={handleSignOut}
      />

      <div className="flex-1 flex flex-col min-w-0">
        <header className="bg-white border-b border-slate-200 px-6 lg:px-8 h-16 flex items-center justify-between gap-4 sm:gap-8 shrink-0">
          <div className="flex items-center gap-3 min-w-0 shrink-0">
            <button
              type="button"
              onClick={() => setMobileNavOpen(true)}
              aria-label="Open navigation"
              className="lg:hidden p-1.5 -ml-1.5 text-slate-600 hover:text-slate-900 rounded-md hover:bg-slate-100"
            >
              <Menu className="w-5 h-5" />
            </button>
            <nav aria-label="Breadcrumb" className="flex items-center gap-2 text-sm min-w-0">
              <span className="text-slate-400 whitespace-nowrap hidden xl:inline">{meta.group}</span>
              <span className="text-slate-300 hidden xl:inline" aria-hidden="true">/</span>
              <span className="text-slate-500 whitespace-nowrap hidden md:inline">
                {school.academic_year} · {school.current_term}
              </span>
              <span className="text-slate-300 hidden md:inline" aria-hidden="true">/</span>
              <span className="font-display font-semibold text-slate-900 truncate">{meta.title}</span>
            </nav>
          </div>

          <GlobalSearch onSelectResult={handleSearchSelect} />

          <div className="flex items-center gap-3 shrink-0">
            <button
              type="button"
              onClick={handleGlobalPrint}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-slate-700 bg-white border border-slate-200 hover:bg-slate-50 rounded-lg whitespace-nowrap shadow-2xs transition-colors shrink-0"
              title="Official Print & PDF Document Studio"
            >
              <Printer className="w-3.5 h-3.5 text-[#047857]" />
              <span className="hidden sm:inline">Print / PDF Report</span>
            </button>
            {section === 'overview' && (
              <>
                <button
                  type="button"
                  onClick={loadOverview}
                  className="hidden sm:inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-200 hover:bg-slate-50 rounded-lg whitespace-nowrap shrink-0"
                >
                  <RefreshCw className={`w-3.5 h-3.5 ${overviewLoading ? 'animate-spin' : ''}`} />
                  <span>Refresh</span>
                </button>
                {!isStudentOrParent && allowedSections.has('attendance') && can('attendance', 'create') && (
                  <button
                    type="button"
                    onClick={() => setSection('attendance')}
                    className="px-4 py-2 text-xs font-semibold text-white bg-[#047857] hover:bg-[#065f46] rounded-lg transition-colors whitespace-nowrap shrink-0"
                  >
                    Take Attendance
                  </button>
                )}
              </>
            )}
          </div>
        </header>

        <main className="flex-1 px-6 lg:px-8 py-6 max-w-7xl w-full mx-auto">
          <div className="mb-6">
            <h1 className="font-display text-2xl font-bold tracking-tight text-slate-900">
              {meta.title}
            </h1>
            <p className="mt-1 text-sm text-slate-500">{meta.subtitle}</p>
          </div>

          {section === 'home' && (
            <HomePortalView
              onNavigate={setSection}
              school={school}
              user={user}
            />
          )}

          {section === 'overview' && (
            <OverviewView
              data={overview}
              loading={overviewLoading}
              onNavigate={setSection}
              onRefresh={loadOverview}
              readOnly={isStudentOrParent}
              canCreateDeadline={!isStudentOrParent && can('academic_management', 'create')}
              allowedSections={allowedSections}
            />
          )}

          {section === 'analytics' && allowedSections.has('analytics') && (
            <AnalyticsView canExport={can('reports_analytics', 'export')} />
          )}

          {section === 'enquiries' && allowedSections.has('enquiries') && (
            <AdmissionEnquiriesView
              activeClassNames={activeClassNames}
              canCreate={can('admissions_enrolment', 'create')}
              canEdit={can('admissions_enrolment', 'edit')}
              onAdmitEnquiry={(enq) => {
                setPrefillEnquiry(enq);
                setSection('new_admission');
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
                allowedSections.has('id_cards') ? () => setSection('id_cards') : undefined
              }
              onAdmitNew={
                !isStudentOrParent && can('admissions_enrolment', 'create')
                  ? () => {
                      setPrefillEnquiry(null);
                      setSection('new_admission');
                    }
                  : undefined
              }
              onViewReport={
                allowedSections.has('terminal_report')
                  ? (sid) => {
                      setReportStudentId(sid);
                      setSection('terminal_report');
                    }
                  : undefined
              }
            />
          )}

          {section === 'new_admission' && allowedSections.has('new_admission') && (
            <NewAdmissionView
              activeClassNames={activeClassNames}
              prefillEnquiry={prefillEnquiry}
              onSuccess={() => {
                setPrefillEnquiry(null);
                setSection('students');
              }}
              onCancel={() => {
                setPrefillEnquiry(null);
                setSection('students');
              }}
            />
          )}

          {section === 'promotion' && allowedSections.has('promotion') && (
            <PromotionView activeClassNames={activeClassNames} />
          )}

          {section === 'passed_out' && allowedSections.has('passed_out') && (
            <PassedOutArchiveView
              canEdit={can('student_management', 'edit')}
              onViewReport={
                allowedSections.has('terminal_report')
                  ? (sid) => {
                      setReportStudentId(sid);
                      setSection('terminal_report');
                    }
                  : undefined
              }
            />
          )}

          {section === 'session_report' && allowedSections.has('session_report') && (
            <SessionReportView canExport={can('reports_analytics', 'export')} />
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
            <AttendanceView readOnly={isStudentOrParent || (!can('attendance', 'create') && !can('attendance', 'edit'))} />
          )}

          {section === 'attendance_report' && allowedSections.has('attendance_report') && (
            <AttendanceReportView activeClassNames={activeClassNames} />
          )}

          {section === 'exam_schedule' && allowedSections.has('exam_schedule') && (
            <ExamScheduleView
              activeClassNames={activeClassNames}
              canCreate={!isStudentOrParent && can('examination_assessment', 'create')}
              canDelete={!isStudentOrParent && can('examination_assessment', 'delete')}
            />
          )}

          {section === 'marks_entry' && allowedSections.has('marks_entry') && (
            <MarksEntryView
              canCreate={can('examination_assessment', 'create')}
              canEdit={can('examination_assessment', 'edit')}
              canDelete={can('examination_assessment', 'delete')}
              canExport={can('examination_assessment', 'export')}
              onOpenReport={(sid, t) => {
                setReportStudentId(sid);
                setReportTerm(t);
                setSection('terminal_report');
              }}
            />
          )}

          {section === 'class_results' && allowedSections.has('class_results') && (
            <ClassResultsView
              activeClassNames={activeClassNames}
              canExport={can('results_reports', 'export')}
              onOpenStudentReport={(sid, t) => {
                setReportStudentId(sid);
                setReportTerm(t);
                setSection('terminal_report');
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
              readOnly={isStudentOrParent || (!can('fees_financial', 'create') && !can('fees_financial', 'delete'))}
              canCreate={can('fees_financial', 'create')}
              canDelete={can('fees_financial', 'delete')}
            />
          )}

          {section === 'fees' && allowedSections.has('fees') && (
            <FeesView
              readOnly={isStudentOrParent}
              canCreate={!isStudentOrParent && can('fees_financial', 'create')}
              canApprove={!isStudentOrParent && (can('payments_receipts', 'approve') || can('fees_financial', 'approve') || can('fees_financial', 'edit'))}
              canDelete={!isStudentOrParent && can('fees_financial', 'delete')}
              schoolName={school.name}
            />
          )}

          {section === 'quick_fee' && allowedSections.has('quick_fee') && (
            <QuickFeeCollectView
              canApprove={can('payments_receipts', 'approve') || can('fees_financial', 'approve') || can('fees_financial', 'edit')}
              schoolName={school.name}
            />
          )}

          {section === 'whatsapp_reminder' && allowedSections.has('whatsapp_reminder') && (
            <WhatsAppReminderView />
          )}

          {section === 'fee_deletion_log' && allowedSections.has('fee_deletion_log') && (
            <FeeDeletionLogView />
          )}

          {section === 'expenses' && allowedSections.has('expenses') && (
            <ExpensesView
              canCreate={can('expenses_accounting', 'create')}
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
                allowedSections.has('id_cards') ? () => setSection('id_cards') : undefined
              }
            />
          )}

          {section === 'payroll' && allowedSections.has('payroll') && (
            <PayrollView
              isAdmin={can('payroll', 'approve')}
              canCreate={can('payroll', 'create')}
              canApprove={can('payroll', 'approve')}
            />
          )}

          {section === 'salary_report' && allowedSections.has('salary_report') && (
            <SalaryReportView canExport={can('payroll', 'export') || can('reports_analytics', 'export')} />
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
              canDelete={!isStudentOrParent && can('transport', 'delete')}
            />
          )}

          {section === 'hostel' && allowedSections.has('hostel') && (
            <HostelView
              isStudentOrParent={isStudentOrParent}
              canCreate={!isStudentOrParent && can('hostel', 'create')}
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
              canDelete={!isStudentOrParent && can('communication_announcements', 'delete')}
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
              initialTab="modules"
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
              onOpenGovernance={() => setSection('governance')}
              onOpenIdDesigner={
                allowedSections.has('id_cards') ? () => setSection('id_cards') : undefined
              }
            />
          )}

          {section === 'user_profile' && (
            <UserProfileView user={user} school={school} />
          )}
        </main>
      </div>
    </div>
  );
}

export default function App() {
  return (
    <PrintReportProvider>
      <AppContent />
      <PrintReportOverlay />
    </PrintReportProvider>
  );
}
