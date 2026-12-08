import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertCircle,
  ArrowRight,
  Award,
  BarChart3,
  Bed,
  BookMarked,
  BookOpen,
  Building,
  Bus,
  CalendarClock,
  Check,
  CheckSquare,
  Contact2,
  CreditCard,
  FileSpreadsheet,
  FileText,
  Fingerprint,
  GraduationCap,
  HeartPulse,
  Layers,
  MapPin,
  Package,
  PencilRuler,
  Pin,
  Printer,
  QrCode,
  RefreshCw,
  Search,
  Shield,
  ShieldAlert,
  ShieldCheck,
  Sparkles,
  Trophy,
  UserPlus,
  Users,
  UtensilsCrossed,
  Video,
} from 'lucide-react';
import type { NavSection } from './Sidebar';
import type { AppLanguage, AuthUser, FamilySummaryResponse, ModuleKey, School, UserPreferences } from '../types';
import { api } from '../api';
import { Modal } from './Modal';
import { useTranslation } from '../i18n';

export interface FeatureCardItem {
  id: string;
  title: string;
  description: string;
  section?: NavSection | null;
  studentSection?: NavSection | null;
  moduleKey?: ModuleKey;
  staffOnly?: boolean;
  fallbackMessage?: string;
  icon: React.ComponentType<{ className?: string }>;
  category: 'academic' | 'student' | 'finance' | 'campus' | 'admin';
}

interface ModuleRouteDescriptor {
  section: NavSection | null;
  studentSection?: NavSection | null;
  moduleKey?: ModuleKey;
  staffOnly?: boolean;
  fallbackMessage?: string;
}

/**
 * Canonical module path registry so feature cards automatically resolve
 * their internal navigation targets across staff, admin, student, and parent views.
 */
const MODULE_ROUTE_REGISTRY: Record<string, ModuleRouteDescriptor> = {
  ai_campus_assistant: { section: 'ai_assistant' },
  campus_map: { section: 'campus_map' },
  status_checker: { section: 'status_checker' },
  course_registration: { section: 'courses', moduleKey: 'subject_management' },
  matriculation_oath: { section: 'matriculation_oath' },
  registration_slip: { section: 'id_cards', studentSection: 'status_checker', moduleKey: 'student_management' },
  hostel_accommodation: { section: 'hostel', moduleKey: 'hostel' },
  check_results: { section: 'class_results', studentSection: 'terminal_report', moduleKey: 'results_reports' },
  assess_lecturer: { section: 'assess_staff' },
  bill_payments: { section: 'fees', moduleKey: 'fees_financial' },
  option_change: { section: 'promotion', studentSection: 'courses', moduleKey: 'student_management' },
  virtual_classroom: { section: 'homework', moduleKey: 'homework_assignments' },
  graduation: { section: 'graduation_certs', moduleKey: 'student_management' },
  transcript_request: { section: 'transcript_requests' },
  alumni_details: { section: 'passed_out', staffOnly: true, moduleKey: 'student_management' },
  students_guide: { section: 'students_guide' },
  uhs_ehealth: { section: 'health_clinic' },
  lectures_timetable: { section: 'timetable', moduleKey: 'timetable' },
  transport_services: { section: 'transport', moduleKey: 'transport' },
  inventory_supplies: { section: 'inventory', staffOnly: true, moduleKey: 'inventory' },
  reports_analytics: { section: 'analytics', moduleKey: 'reports_analytics' },
  all_reports_hub: { section: 'all_reports', staffOnly: true, moduleKey: 'reports_analytics' },
  student_voice: { section: 'student_voice' },
  new_admission: { section: 'new_admission', staffOnly: true, moduleKey: 'admissions_enrolment' },
  report_scheduling: { section: 'report_schedules', staffOnly: true },
  classes_levels: { section: 'classes', staffOnly: true, moduleKey: 'class_department' },
  school_settings: { section: 'settings', staffOnly: true, moduleKey: 'school_settings' },
  quick_fee_collect: { section: 'quick_fee', staffOnly: true, moduleKey: 'fees_financial' },
  qr_scanner: { section: 'attendance', studentSection: 'status_checker', moduleKey: 'attendance' },
  staff_attendance: { section: 'staff_attendance', staffOnly: true },
  canteen_pos: { section: 'canteen' },
  visitor_security: { section: 'visitor_security', staffOnly: true },
  clubs_societies: { section: 'clubs' },
  parents_directory: { section: 'parents_dir', staffOnly: true, moduleKey: 'student_management' },
  departments_faculties: { section: 'departments', staffOnly: true, moduleKey: 'class_department' },
};

const DEFAULT_FALLBACK_MESSAGE =
  'This feature card is not currently linked to an active module or is unavailable for your current role permissions.';

const FEATURE_CARDS: FeatureCardItem[] = [
  {
    id: 'ai_campus_assistant',
    title: 'AI Campus Assistant',
    description: 'Multi-turn Gemini chatbot for lesson planning, study tutoring, circular drafting, and campus insights.',
    icon: Sparkles,
    category: 'academic',
  },
  {
    id: 'campus_map',
    title: 'Campus & Bus Route Map',
    description: 'Interactive Google Maps locator for campus landmarks, pickup stops, and school bus transit routes.',
    icon: MapPin,
    category: 'campus',
  },
  {
    id: 'status_checker',
    title: 'Status Checker',
    description: 'Discover your academic standing, enrollment validity, and fee clearance for the current academic year.',
    icon: Fingerprint,
    category: 'student',
  },
  {
    id: 'course_registration',
    title: 'Course Registration',
    description: 'Register for semester and elective courses with our curriculum subjects and class assignment module.',
    icon: BookOpen,
    category: 'academic',
  },
  {
    id: 'matriculation_oath',
    title: 'Matriculation Oath',
    description: 'The official oath taken by students upon enrollment, affirming their commitment to uphold institutional values and integrity.',
    icon: GraduationCap,
    category: 'student',
  },
  {
    id: 'registration_slip',
    title: 'Registration Slip',
    description: 'A summary of enrollment details and official QR ID cards for students and faculty to view and download.',
    icon: FileText,
    category: 'student',
  },
  {
    id: 'hostel_accommodation',
    title: 'Hostel Accommodation',
    description: 'Search, select, and book student boarding residence in just a few steps with room allocation oversight.',
    icon: Bed,
    category: 'campus',
  },
  {
    id: 'check_results',
    title: 'Check Results',
    description: 'Check Results module displays class broadsheets, 30/70 SBA trails, and term grade reports for students.',
    icon: CheckSquare,
    category: 'academic',
  },
  {
    id: 'assess_lecturer',
    title: 'Assess Lecturer',
    description: 'Provide feedback and ratings on lecturers and teachers to improve teaching quality and curriculum delivery.',
    icon: Award,
    category: 'academic',
  },
  {
    id: 'bill_payments',
    title: 'Bill and Payments',
    description: 'Manage tuition payments, view bills, inspect fee structures, and download official receipts conveniently.',
    icon: CreditCard,
    category: 'finance',
  },
  {
    id: 'option_change',
    title: 'Option Change',
    description: 'Module for promoting students across active Ghana educational levels and modifying academic class sections.',
    icon: RefreshCw,
    category: 'student',
  },
  {
    id: 'virtual_classroom',
    title: 'Virtual Classroom',
    description: 'Class timetable scheduling, period allocations, homework assignments, and teacher lecture rooms.',
    icon: Video,
    category: 'academic',
  },
  {
    id: 'graduation',
    title: 'Graduation & Certificates',
    description: 'Track graduating candidate honours, issue verified diplomas, and print crested PDF graduation certificates.',
    icon: GraduationCap,
    category: 'student',
  },
  {
    id: 'transcript_request',
    title: 'Transcript Request',
    description: 'Transcript request module allows students and staff to request official verified academic transcripts and letters.',
    icon: FileSpreadsheet,
    category: 'admin',
  },
  {
    id: 'alumni_details',
    title: 'Alumni Details',
    description: 'Provide information on alumni such as their bio, SHS placement history, and institutional achievements.',
    staffOnly: true,
    icon: Users,
    category: 'student',
  },
  {
    id: 'students_guide',
    title: "Students' Guide",
    description: 'Document outlining rules, academic standards, campus safety protocols, and expectations for student behaviour.',
    icon: BookMarked,
    category: 'admin',
  },
  {
    id: 'uhs_ehealth',
    title: 'UHS e-Health Services',
    description: 'A unified system for online health appointments, mandatory health screening, and infirmary clinical logs.',
    icon: HeartPulse,
    category: 'campus',
  },
  {
    id: 'lectures_timetable',
    title: 'Lectures Timetable',
    description: 'View and manage class schedules in a structured format to stay organized and prepared every day.',
    icon: CalendarClock,
    category: 'academic',
  },
  {
    id: 'transport_services',
    title: 'Transport & Fleet',
    description: 'Bus transit routes, pickup locations, driver contacts, and termly school transport assignments.',
    icon: Bus,
    category: 'campus',
  },
  {
    id: 'inventory_supplies',
    title: 'Inventory & Supplies',
    description: 'Textbook stocks, science lab reagents, stationery replenishment, and campus store inventory.',
    staffOnly: true,
    icon: Package,
    category: 'campus',
  },
  {
    id: 'reports_analytics',
    title: 'Reports & Analytics Hub',
    description: 'Enterprise intelligence workspace with 27-module exploration, period-over-period trends, and school census.',
    icon: BarChart3,
    category: 'admin',
  },
  {
    id: 'all_reports_hub',
    title: 'All Reports Hub (PDF & CSV)',
    description: 'One-click executive tiles & categorized PDF/CSV exports across fees, attendance, broadsheets, staff & operations.',
    staffOnly: true,
    icon: FileText,
    category: 'admin',
  },
  {
    id: 'student_voice',
    title: 'Student Voice & Safeguarding',
    description: 'Anonymous bullying & campus safety reporting, private ticket tracking, lost & found, and admin triage queue.',
    icon: ShieldAlert,
    category: 'student',
  },
  {
    id: 'new_admission',
    title: 'New Admission Register',
    description: 'Formal student admission registration with guardian details, emergency contacts, and class placement.',
    staffOnly: true,
    icon: UserPlus,
    category: 'student',
  },
  {
    id: 'report_scheduling',
    title: 'Automated Report Scheduling',
    description: 'Schedule recurring PDF and CSV analytics deliveries for attendance, student census, and fee collection.',
    staffOnly: true,
    icon: Printer,
    category: 'admin',
  },
  {
    id: 'classes_levels',
    title: 'Classes & Ghana Levels',
    description: 'Configure active Creche, Nursery, Kindergarten, Primary, and JHS classes with assigned class teachers.',
    staffOnly: true,
    icon: Layers,
    category: 'academic',
  },
  {
    id: 'school_settings',
    title: 'School Settings & Branding',
    description: 'Custom crest emblem, authorized signatures, academic terms, and institution identity configuration.',
    staffOnly: true,
    icon: Building,
    category: 'admin',
  },
  {
    id: 'quick_fee_collect',
    title: 'Quick Fee POS Counter',
    description: 'Instant counter fee collection with immediate GH₵ PDF receipt generation and live ledger balance updates.',
    staffOnly: true,
    icon: CreditCard,
    category: 'finance',
  },
  {
    id: 'qr_scanner',
    title: 'QR ID Attendance Scanner',
    description: 'Open the camera QR ID scanner to verify student badges and record real-time roll-call attendance.',
    icon: QrCode,
    category: 'campus',
  },
  {
    id: 'staff_attendance',
    title: 'Staff & Worker Attendance',
    description: 'Daily clock-in/out register, QR badge check-in, and roll-call tracking for teaching and non-teaching staff.',
    staffOnly: true,
    icon: Fingerprint,
    category: 'admin',
  },
  {
    id: 'canteen_pos',
    title: 'Canteen & Cafeteria POS',
    description: 'Daily meal menu, allergen tracking, stock management, and point-of-sale counter billing.',
    icon: UtensilsCrossed,
    category: 'campus',
  },
  {
    id: 'visitor_security',
    title: 'Security & Visitor Gate Pass',
    description: 'Sign campus visitors in and out, log vehicle plates, issue security badges, and monitor on-campus guests.',
    staffOnly: true,
    icon: Shield,
    category: 'campus',
  },
  {
    id: 'clubs_societies',
    title: 'Clubs & Societies',
    description: 'Co-curricular clubs directory, teacher patrons, meeting schedules, and student membership rosters.',
    icon: Trophy,
    category: 'campus',
  },
  {
    id: 'parents_directory',
    title: 'Parents & Guardians Directory',
    description: 'Unified household directory linking parents to wards, fee balances, and editable contact details.',
    staffOnly: true,
    icon: Contact2,
    category: 'student',
  },
  {
    id: 'departments_faculties',
    title: 'Academic Departments & Faculties',
    description: 'Organize academic faculties, department codes, and Head of Department (HOD) assignments.',
    staffOnly: true,
    icon: Building,
    category: 'academic',
  },
];

export interface ResolvedCardTarget {
  resolvedSection: NavSection | null;
  isLinked: boolean;
  fallbackMessage: string;
}

export function resolveCardNavigation(
  card: FeatureCardItem,
  options: {
    isStudentOrParent: boolean;
    school: School | null;
    allowedSections?: Set<NavSection>;
  }
): ResolvedCardTarget {
  const { isStudentOrParent, school, allowedSections } = options;
  const registryEntry = MODULE_ROUTE_REGISTRY[card.id];
  const primarySection = card.section !== undefined ? card.section : registryEntry?.section ?? null;
  const studentOverride =
    card.studentSection !== undefined ? card.studentSection : registryEntry?.studentSection;
  const targetSection =
    isStudentOrParent && studentOverride !== undefined ? studentOverride : primarySection;
  const moduleKey = card.moduleKey ?? registryEntry?.moduleKey;
  const fallbackMessage =
    card.fallbackMessage || registryEntry?.fallbackMessage || DEFAULT_FALLBACK_MESSAGE;

  if (!targetSection) {
    return {
      resolvedSection: null,
      isLinked: false,
      fallbackMessage,
    };
  }

  if (moduleKey && school?.enabled_modules?.[moduleKey] === false) {
    return {
      resolvedSection: targetSection,
      isLinked: false,
      fallbackMessage: `The "${card.title}" module is currently turned off in Admin Settings & RBAC.`,
    };
  }

  if (allowedSections && !allowedSections.has(targetSection)) {
    return {
      resolvedSection: targetSection,
      isLinked: false,
      fallbackMessage,
    };
  }

  return {
    resolvedSection: targetSection,
    isLinked: true,
    fallbackMessage,
  };
}

export function HomePortalView({
  onNavigate,
  onOpenQrScanner,
  school,
  user,
  allowedSections,
  preferences,
  onSavePreferences,
  onThemeChange,
  onOpenTour,
  onOpenDocs,
}: {
  onNavigate: (section: NavSection) => void;
  onOpenQrScanner?: () => boolean;
  school: School | null;
  user: AuthUser | null;
  allowedSections?: Set<NavSection>;
  preferences: UserPreferences;
  onSavePreferences: (next: Partial<UserPreferences>) => Promise<void> | void;
  onThemeChange: (nextTheme: 'default' | 'light' | 'dark') => void;
  onOpenTour?: () => void;
  onOpenDocs?: () => void;
}) {
  const { language, currentLanguageMeta, setLanguage, languages, t } = useTranslation();
  const [searchQuery, setSearchQuery] = useState('');
  const [languageSearch, setLanguageSearch] = useState('');
  const [selectedCategory, setSelectedCategory] = useState<'all' | 'student' | 'academic' | 'finance' | 'campus' | 'admin'>('all');
  const [activeCardId, setActiveCardId] = useState<string>('graduation');
  const [quickActionsModalOpen, setQuickActionsModalOpen] = useState(false);
  const [layoutModalOpen, setLayoutModalOpen] = useState(false);
  const [fallbackNotice, setFallbackNotice] = useState<{
    title: string;
    message: string;
  } | null>(null);

  const isStudentOrParent = user?.role === 'student' || user?.role === 'parent';
  const canQuickAttendance =
    !isStudentOrParent &&
    school?.enabled_modules?.attendance !== false &&
    (!allowedSections || allowedSections.has('attendance')) &&
    (user?.roleSlug === 'teacher' ||
      user?.staffType === 'Teaching' ||
      Boolean(user?.permissions?.attendance?.create || user?.permissions?.attendance?.edit));
  const [familySummary, setFamilySummary] = useState<FamilySummaryResponse | null>(null);

  useEffect(() => {
    if (user?.role === 'parent') {
      api.getMyFamily().then(setFamilySummary).catch(() => {});
    } else {
      setFamilySummary(null);
    }
  }, [user?.role, user?.userId]);

  const visibleCards = useMemo(() => {
    return FEATURE_CARDS.filter((card) => {
      const staffRestricted = Boolean(card.staffOnly ?? MODULE_ROUTE_REGISTRY[card.id]?.staffOnly);
      if (isStudentOrParent && staffRestricted) return false;
      return true;
    }).map((card) => {
      const localizedTitle = t(`home.card.${card.id}.title`, card.title);
      const localizedDescription = t(`home.card.${card.id}.desc`, card.description);
      const resolution = resolveCardNavigation(
        { ...card, title: localizedTitle, description: localizedDescription },
        {
          isStudentOrParent,
          school,
          allowedSections,
        }
      );
      return {
        ...card,
        title: localizedTitle,
        description: localizedDescription,
        ...resolution,
      };
    });
  }, [isStudentOrParent, school, allowedSections, t]);

  const filteredCards = visibleCards.filter((card) => {
    const matchesCategory = selectedCategory === 'all' || card.category === selectedCategory;
    const matchesSearch =
      card.title.toLowerCase().includes(searchQuery.toLowerCase()) ||
      card.description.toLowerCase().includes(searchQuery.toLowerCase());
    return matchesCategory && matchesSearch;
  });

  const pinnedCards = visibleCards.filter((c) => preferences.pinned_actions.includes(c.id));

  const gridClass =
    preferences.home_layout === 'spacious'
      ? 'grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-5'
      : preferences.home_layout === 'compact'
      ? 'grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-3'
      : 'grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4';

  const schoolName = school?.name || 'Sirbus Campus OS';
  const academicYear = school?.academic_year || '2025/2026';
  const currentTerm = school?.current_term || 'Term 2';

  function handleCardNavigate(card: {
    id: string;
    title: string;
    resolvedSection: NavSection | null;
    isLinked: boolean;
    fallbackMessage: string;
  }) {
    setActiveCardId(card.id);
    if (card.id === 'qr_scanner' && onOpenQrScanner) {
      if (onOpenQrScanner()) {
        setFallbackNotice(null);
        return;
      }
    }
    if (card.isLinked && card.resolvedSection) {
      setFallbackNotice(null);
      onNavigate(card.resolvedSection);
      return;
    }
    setFallbackNotice({
      title: card.title,
      message: card.fallbackMessage || DEFAULT_FALLBACK_MESSAGE,
    });
  }

  function handleTriggerQrSpotlight() {
    if (onOpenQrScanner && onOpenQrScanner()) {
      setFallbackNotice(null);
      return;
    }
    handleSpotlightNavigate(
      t('home.addQrScanner', 'Add QR scanner'),
      isStudentOrParent ? 'status_checker' : 'attendance'
    );
  }

  function handleQuickAttendance() {
    if (onOpenQrScanner && onOpenQrScanner()) {
      setFallbackNotice(null);
      return;
    }
    handleSpotlightNavigate(
      t('home.quickAttendance', 'Quick Attendance'),
      'attendance'
    );
  }

  function handleSpotlightNavigate(title: string, targetSection: NavSection) {
    if (!allowedSections || allowedSections.has(targetSection)) {
      setFallbackNotice(null);
      onNavigate(targetSection);
      return;
    }
    setFallbackNotice({
      title,
      message: `The "${title}" module is currently not linked or enabled for your account permissions.`,
    });
  }

  function togglePinnedAction(id: string) {
    const current = new Set(preferences.pinned_actions);
    if (current.has(id)) {
      current.delete(id);
    } else {
      current.add(id);
    }
    onSavePreferences({ pinned_actions: Array.from(current) });
  }

  return (
    <div className="space-y-6">
      {user?.role === 'parent' && familySummary && familySummary.children.length > 0 && (
        <div className="bg-white dark:bg-slate-900 border border-emerald-200 dark:border-emerald-800/70 rounded-xl p-5 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 dark:border-slate-800 pb-3">
            <div>
              <h3 className="font-display text-sm font-bold text-slate-900 dark:text-white flex items-center gap-2">
                <Users className="w-4 h-4 text-[#047857]" />
                My Linked Children &amp; Siblings ({familySummary.children.length})
              </h3>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                All siblings connected to your family portal account.
              </p>
            </div>
            <span className="text-xs font-bold font-mono px-2.5 py-1 rounded-lg bg-emerald-50 text-[#047857] border border-emerald-200">
              Combined Fee Balance: {school?.currency || 'GH₵'} {Number(familySummary.family_total_unpaid || 0).toFixed(2)}
            </span>
          </div>
          <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-3">
            {familySummary.children.map((child) => (
              <div key={child.id} className="rounded-xl border border-slate-200 dark:border-slate-700 p-3.5 flex flex-col justify-between gap-2 bg-[#faf8f3]/70 dark:bg-slate-800/50">
                <div>
                  <p className="font-display text-sm font-bold text-slate-900 dark:text-white">{child.full_name}</p>
                  <p className="text-xs font-mono text-slate-500">
                    {child.student_code} · {child.grade_level} {child.section}
                  </p>
                  <div className="mt-2 flex flex-wrap gap-2 text-[11px] text-slate-600 dark:text-slate-300">
                    <span>Avg: <strong>{child.average_score}%</strong></span>
                    <span>·</span>
                    <span>Attendance: <strong>{child.attendance_rate}%</strong></span>
                    <span>·</span>
                    <span>Due: <strong>{school?.currency || 'GH₵'} {Number(child.unpaid_balance || 0).toFixed(2)}</strong></span>
                  </div>
                </div>
                <div className="flex items-center gap-2 pt-1">
                  <button
                    type="button"
                    onClick={() => onNavigate('terminal_report')}
                    className="px-2.5 py-1 text-[11px] font-semibold text-[#047857] bg-white border border-emerald-200 hover:bg-emerald-50 rounded-lg"
                  >
                    Report Card
                  </button>
                  <button
                    type="button"
                    onClick={() => onNavigate('fees')}
                    className="px-2.5 py-1 text-[11px] font-semibold text-slate-700 bg-white border border-slate-200 hover:bg-slate-50 rounded-lg"
                  >
                    Fee Ledger
                  </button>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}
      {/* Spotlight Quick-Action Cards — Unified Cream & White */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-5 gap-4">
        {onOpenTour && (
          <button
            type="button"
            onClick={onOpenTour}
            className="text-left rounded-xl p-5 bg-[#faf8f3] dark:bg-slate-900 hover:bg-emerald-50/70 dark:hover:bg-emerald-950/30 border border-emerald-200 dark:border-emerald-800/70 text-slate-900 dark:text-white relative overflow-hidden transition-all shadow-2xs hover:shadow-sm group cursor-pointer"
          >
            <div className="relative z-10 flex flex-col justify-between h-full min-h-[112px]">
              <h3 className="font-display font-semibold text-base sm:text-lg text-slate-900 dark:text-white leading-snug">
                Getting Started Tour
              </h3>
              <span className="self-start inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg border border-emerald-200 dark:border-emerald-800 text-xs font-semibold text-[#047857] dark:text-emerald-400 bg-white dark:bg-slate-800 group-hover:border-[#047857] transition-colors">
                <Sparkles className="w-3.5 h-3.5 text-[#047857] dark:text-emerald-400" />
                <span>Interactive Guide</span>
              </span>
            </div>
          </button>
        )}
        {onOpenDocs && (
          <button
            type="button"
            onClick={onOpenDocs}
            className="text-left rounded-xl p-5 bg-white dark:bg-slate-900 hover:bg-[#faf8f3] dark:hover:bg-slate-800 border border-slate-200 dark:border-slate-800 hover:border-[#047857]/60 text-slate-900 dark:text-white relative overflow-hidden transition-all shadow-2xs hover:shadow-sm group cursor-pointer"
          >
            <div className="relative z-10 flex flex-col justify-between h-full min-h-[112px]">
              <h3 className="font-display font-semibold text-base sm:text-lg text-slate-900 dark:text-white leading-snug">
                System Docs &amp; Privacy
              </h3>
              <span className="self-start inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-semibold text-slate-700 dark:text-slate-200 bg-[#faf8f3] dark:bg-slate-800 group-hover:border-[#047857] group-hover:text-[#047857] dark:group-hover:text-emerald-400 transition-colors">
                <ShieldCheck className="w-3.5 h-3.5 text-[#047857] dark:text-emerald-400" />
                <span>Policy &amp; Terms</span>
              </span>
            </div>
          </button>
        )}

        <button
          type="button"
          onClick={() => setQuickActionsModalOpen(true)}
          className="text-left rounded-xl p-5 bg-white dark:bg-slate-900 hover:bg-[#faf8f3] dark:hover:bg-slate-800 border border-slate-200 dark:border-slate-800 hover:border-[#047857]/60 text-slate-900 dark:text-white relative overflow-hidden transition-all shadow-2xs hover:shadow-sm group cursor-pointer"
        >
          <div className="relative z-10 flex flex-col justify-between h-full min-h-[112px]">
            <h3 className="font-display font-semibold text-base sm:text-lg text-slate-900 dark:text-white leading-snug">
              {t('home.addQuickActions')}
            </h3>
            <span className="self-start inline-flex items-center px-2.5 py-1 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-semibold text-slate-700 dark:text-slate-200 bg-[#faf8f3] dark:bg-slate-800 group-hover:border-[#047857] group-hover:text-[#047857] dark:group-hover:text-emerald-400 transition-colors">
              {t('ui.newFeature')}
            </span>
          </div>
          <div className="absolute right-4 bottom-4 opacity-20 grid grid-cols-2 gap-1.5 pointer-events-none">
            <div className="w-5 h-5 rounded-md border-2 border-[#047857]/40 dark:border-slate-600" />
            <div className="w-5 h-5 rounded-md border-2 border-[#047857]/40 dark:border-slate-600" />
            <div className="w-5 h-5 rounded-md border-2 border-[#047857]/40 dark:border-slate-600" />
            <div className="w-5 h-5 rounded-md border-2 border-[#047857]/40 dark:border-slate-600" />
          </div>
        </button>

        <button
          type="button"
          onClick={() => setLayoutModalOpen(true)}
          className="text-left rounded-xl p-5 bg-white dark:bg-slate-900 hover:bg-[#faf8f3] dark:hover:bg-slate-800 border border-slate-200 dark:border-slate-800 hover:border-[#047857]/60 text-slate-900 dark:text-white relative overflow-hidden transition-all shadow-2xs hover:shadow-sm group cursor-pointer"
        >
          <div className="relative z-10 flex flex-col justify-between h-full min-h-[112px]">
            <h3 className="font-display font-semibold text-base sm:text-lg text-slate-900 dark:text-white leading-snug">
              {t('home.optimizeHomeLayout')}
            </h3>
            <span className="self-start inline-flex items-center px-2.5 py-1 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-semibold text-slate-700 dark:text-slate-200 bg-[#faf8f3] dark:bg-slate-800 group-hover:border-[#047857] group-hover:text-[#047857] dark:group-hover:text-emerald-400 transition-colors">
              {t('ui.design')}
            </span>
          </div>
          <div className="absolute right-4 bottom-3 opacity-15 pointer-events-none">
            <PencilRuler className="w-14 h-14 text-[#047857] dark:text-slate-500" />
          </div>
        </button>

        <button
          type="button"
          onClick={() =>
            handleSpotlightNavigate(
              t('home.automateReportScheduling'),
              isStudentOrParent ? 'analytics' : 'report_schedules'
            )
          }
          className="text-left rounded-xl p-5 bg-white dark:bg-slate-900 hover:bg-[#faf8f3] dark:hover:bg-slate-800 border border-slate-200 dark:border-slate-800 hover:border-[#047857]/60 text-slate-900 dark:text-white relative overflow-hidden transition-all shadow-2xs hover:shadow-sm group cursor-pointer"
        >
          <div className="relative z-10 flex flex-col justify-between h-full min-h-[112px]">
            <h3 className="font-display font-semibold text-base sm:text-lg text-slate-900 dark:text-white leading-snug">
              {t('home.automateReportScheduling')}
            </h3>
            <span className="self-start inline-flex items-center px-2.5 py-1 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-semibold text-slate-700 dark:text-slate-200 bg-[#faf8f3] dark:bg-slate-800 group-hover:border-[#047857] group-hover:text-[#047857] dark:group-hover:text-emerald-400 transition-colors">
              {t('ui.newFeature')}
            </span>
          </div>
          <div className="absolute right-4 bottom-4 opacity-20 grid grid-cols-2 gap-1.5 pointer-events-none">
            <div className="w-5 h-5 rounded-md border-2 border-[#047857]/40 dark:border-slate-600" />
            <div className="w-5 h-5 rounded-md border-2 border-[#047857]/40 dark:border-slate-600" />
            <div className="w-5 h-5 rounded-md border-2 border-[#047857]/40 dark:border-slate-600" />
            <div className="w-5 h-5 rounded-md border-2 border-[#047857]/40 dark:border-slate-600" />
          </div>
        </button>

        <button
          type="button"
          onClick={() => handleSpotlightNavigate(t('nav.ai_assistant.short'), 'ai_assistant')}
          className="text-left rounded-xl p-5 bg-[#faf8f3] dark:bg-slate-900 hover:bg-emerald-50/70 dark:hover:bg-slate-800 border border-slate-200 dark:border-slate-800 hover:border-[#047857]/60 text-slate-900 dark:text-white relative overflow-hidden transition-all shadow-2xs hover:shadow-sm group cursor-pointer"
        >
          <div className="relative z-10 flex flex-col justify-between h-full min-h-[112px]">
            <h3 className="font-display font-semibold text-base sm:text-lg text-slate-900 dark:text-white leading-snug">
              {t('home.addAiCapabilities')}
            </h3>
            <span className="self-start inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg border border-emerald-200 dark:border-emerald-800 text-xs font-semibold text-[#047857] dark:text-emerald-400 bg-white dark:bg-slate-800 group-hover:border-[#047857] transition-colors">
              <Sparkles className="w-3.5 h-3.5 text-[#047857] dark:text-emerald-400" />
              <span>{t('ui.aiFeatures')}</span>
            </span>
          </div>
          <div className="absolute -right-2 -bottom-2 opacity-10 pointer-events-none">
            <Sparkles className="w-20 h-20 text-[#047857] dark:text-slate-600" />
          </div>
        </button>

        <button
          type="button"
          onClick={handleTriggerQrSpotlight}
          className="text-left rounded-xl p-5 bg-white dark:bg-slate-900 hover:bg-[#faf8f3] dark:hover:bg-slate-800 border border-slate-200 dark:border-slate-800 hover:border-[#047857]/60 text-slate-900 dark:text-white relative overflow-hidden transition-all shadow-2xs hover:shadow-sm group cursor-pointer"
        >
          <div className="relative z-10 flex flex-col justify-between h-full min-h-[112px]">
            <h3 className="font-display font-semibold text-base sm:text-lg text-slate-900 dark:text-white leading-snug">
              {t('home.addQrScanner', 'Add QR scanner')}
            </h3>
            <span className="self-start inline-flex items-center px-2.5 py-1 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-semibold text-slate-700 dark:text-slate-200 bg-[#faf8f3] dark:bg-slate-800 group-hover:border-[#047857] group-hover:text-[#047857] dark:group-hover:text-emerald-400 transition-colors">
              {t('ui.newFeature')}
            </span>
          </div>
          <div className="absolute right-4 bottom-4 opacity-20 grid grid-cols-2 gap-1.5 pointer-events-none">
            <div className="w-5 h-5 rounded-md border-2 border-[#047857]/40 dark:border-slate-600" />
            <div className="w-5 h-5 rounded-md border-2 border-[#047857]/40 dark:border-slate-600" />
            <div className="w-5 h-5 rounded-md border-2 border-[#047857]/40 dark:border-slate-600" />
            <div className="w-5 h-5 rounded-md border-2 border-[#047857]/40 dark:border-slate-600" />
          </div>
        </button>
      </div>

      {fallbackNotice && (
        <div
          role="alert"
          className="bg-amber-50 dark:bg-amber-950/40 border border-amber-300 dark:border-amber-800 rounded-xl p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
        >
          <div className="flex items-start gap-3">
            <AlertCircle className="w-5 h-5 text-amber-600 dark:text-amber-400 shrink-0 mt-0.5" />
            <div>
              <p className="font-display text-sm font-semibold text-amber-900 dark:text-amber-200">
                {fallbackNotice.title} — {t('home.moduleNotLinked')}
              </p>
              <p className="text-xs text-amber-800 dark:text-amber-300 mt-0.5">{fallbackNotice.message}</p>
            </div>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            {allowedSections?.has('governance') && (
              <button
                type="button"
                onClick={() => {
                  setFallbackNotice(null);
                  onNavigate('governance');
                }}
                className="px-3 py-1.5 text-xs font-semibold text-white bg-[#047857] hover:bg-[#065f46] rounded-lg"
              >
                {t('home.manageModules')}
              </button>
            )}
            <button
              type="button"
              onClick={() => setFallbackNotice(null)}
              className="px-3 py-1.5 text-xs font-medium text-amber-900 dark:text-amber-200 bg-white/80 dark:bg-slate-800 border border-amber-300 dark:border-amber-700 rounded-lg"
            >
              {t('ui.dismiss')}
            </button>
          </div>
        </div>
      )}

      {/* Pinned Quick Actions Strip */}
      {pinnedCards.length > 0 && (
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4 flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-[11px] font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400 flex items-center gap-1.5 mr-1">
              <Pin className="w-3.5 h-3.5 text-[#047857] dark:text-emerald-400" />
              <span>{t('home.quickActionsLabel')}</span>
            </span>
            {pinnedCards.map((pc) => {
              const Icon = pc.icon;
              return (
                <button
                  key={pc.id}
                  type="button"
                  onClick={() => handleCardNavigate(pc)}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-800 dark:text-slate-100 bg-[#faf8f3] dark:bg-slate-800 border border-slate-200 dark:border-slate-700 hover:border-[#047857] dark:hover:border-emerald-500 rounded-lg transition-colors cursor-pointer"
                >
                  <Icon className="w-3.5 h-3.5 text-[#047857] dark:text-emerald-400" />
                  <span>{pc.title}</span>
                </button>
              );
            })}
          </div>
          <button
            type="button"
            onClick={() => setQuickActionsModalOpen(true)}
            className="text-xs font-semibold text-[#047857] dark:text-emerald-400 hover:underline"
          >
            {t('ui.customize')}
          </button>
        </div>
      )}

      {/* Search & Filter Toolbar */}
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 space-y-4 shadow-2xs">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <p className="text-[11px] font-mono uppercase tracking-wider text-[#047857] dark:text-emerald-400 font-semibold">
              {schoolName} · {academicYear} · {currentTerm}
            </p>
            <h2 className="font-display text-lg font-bold text-slate-900 dark:text-white mt-0.5">
              {t('home.directoryHeading')}
            </h2>
          </div>

          <div className="flex flex-col sm:flex-row sm:items-center gap-2.5 w-full sm:w-auto">
            {canQuickAttendance && (
              <button
                type="button"
                onClick={handleQuickAttendance}
                className="inline-flex items-center justify-center gap-2 px-4 py-2 text-xs font-semibold text-white bg-[#047857] hover:bg-[#065f46] rounded-lg shadow-xs transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                title={t('home.quickAttendanceHint', 'Open QR ID Attendance Scanner')}
              >
                <QrCode className="w-4 h-4 shrink-0" />
                <span>{t('home.quickAttendance', 'Quick Attendance')}</span>
              </button>
            )}

            <div className="relative w-full sm:w-72">
              <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="text"
                placeholder={t('home.searchServices')}
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                className="w-full pl-9 pr-3 py-2 text-xs bg-[#faf8f3] dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg text-slate-900 dark:text-white focus:outline-none focus:ring-1 focus:ring-[#047857]"
              />
            </div>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-1.5 p-1 bg-slate-100/80 dark:bg-slate-800 rounded-lg self-start">
          {[
            { id: 'all', label: t('home.cat.all') },
            { id: 'student', label: t('home.cat.student') },
            { id: 'academic', label: t('home.cat.academic') },
            { id: 'finance', label: t('home.cat.finance') },
            { id: 'campus', label: t('home.cat.campus') },
            { id: 'admin', label: t('home.cat.admin') },
          ].map((cat) => (
            <button
              key={cat.id}
              type="button"
              onClick={() => setSelectedCategory(cat.id as typeof selectedCategory)}
              className={`px-3 py-1.5 text-xs font-medium rounded-md transition-all ${
                selectedCategory === cat.id
                  ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-xs font-semibold'
                  : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white'
              }`}
            >
              {cat.label}
            </button>
          ))}
        </div>
      </div>

      {/* Feature Cards Grid — all cards clickable with automatic route resolution & fallback */}
      <div className={gridClass}>
        {filteredCards.map((card) => {
          const Icon = card.icon;
          const isActive = activeCardId === card.id;

          return (
            <button
              key={card.id}
              type="button"
              onClick={() => handleCardNavigate(card)}
              className={`text-left group bg-white dark:bg-slate-900 rounded-lg transition-all duration-150 flex flex-col justify-between cursor-pointer ${
                preferences.home_layout === 'compact' ? 'p-4 min-h-[132px]' : 'p-5 min-h-[156px]'
              } ${
                !card.isLinked
                  ? 'border border-dashed border-slate-300 dark:border-slate-700 opacity-85 hover:border-amber-400'
                  : isActive
                  ? 'border-2 border-emerald-600 dark:border-emerald-500 shadow-xs bg-emerald-50/30 dark:bg-emerald-950/20'
                  : 'border border-slate-200 dark:border-slate-800 hover:border-emerald-500 dark:hover:border-emerald-400 hover:shadow-md'
              }`}
            >
              <div className="space-y-3">
                <div className="flex items-center justify-between gap-2">
                  <div className="text-slate-800 dark:text-slate-200 group-hover:text-[#047857] dark:group-hover:text-emerald-400 transition-colors">
                    <Icon className="w-5 h-5 stroke-[1.75]" />
                  </div>
                  <ArrowRight className="w-3.5 h-3.5 text-slate-300 dark:text-slate-600 group-hover:text-[#047857] dark:group-hover:text-emerald-400 group-hover:translate-x-0.5 transition-all" />
                </div>

                <div className="space-y-1.5">
                  <h3 className="font-display font-semibold text-sm text-[#047857] dark:text-emerald-400 group-hover:text-[#065f46] dark:group-hover:text-emerald-300 tracking-tight">
                    {card.title}
                  </h3>
                  <p className="text-xs text-slate-600 dark:text-slate-400 leading-relaxed line-clamp-3">
                    {card.isLinked
                      ? card.description
                      : `${card.description} ${t('home.disabledNote')}`}
                  </p>
                </div>
              </div>
            </button>
          );
        })}
      </div>

      {/* Default Fallback Modal (guarantees visibility regardless of scroll offset) */}
      <Modal
        open={Boolean(fallbackNotice)}
        onClose={() => setFallbackNotice(null)}
        title={fallbackNotice ? `${fallbackNotice.title} — ${t('home.moduleNotLinked')}` : t('home.moduleNotLinked')}
        subtitle={t('home.fallbackSubtitle')}
      >
        {fallbackNotice && (
          <div className="space-y-4">
            <div className="flex items-start gap-3 p-3.5 rounded-lg bg-amber-50 dark:bg-amber-950/50 border border-amber-200 dark:border-amber-800">
              <AlertCircle className="w-5 h-5 text-amber-600 dark:text-amber-400 shrink-0 mt-0.5" />
              <p className="text-xs sm:text-sm text-amber-900 dark:text-amber-200 leading-relaxed">
                {fallbackNotice.message}
              </p>
            </div>
            <div className="flex flex-wrap justify-end gap-2 pt-2 border-t border-slate-200 dark:border-slate-800">
              {allowedSections?.has('governance') && (
                <button
                  type="button"
                  onClick={() => {
                    setFallbackNotice(null);
                    onNavigate('governance');
                  }}
                  className="px-4 py-2 text-xs font-semibold text-white bg-[#047857] hover:bg-[#065f46] rounded-lg"
                >
                  {t('home.openGovernance')}
                </button>
              )}
              <button
                type="button"
                onClick={() => setFallbackNotice(null)}
                className="px-4 py-2 text-xs font-semibold text-slate-700 dark:text-slate-200 bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 rounded-lg"
              >
                {t('ui.close')}
              </button>
            </div>
          </div>
        )}
      </Modal>

      {/* Add Quick Actions Modal */}
      <Modal
        open={quickActionsModalOpen}
        onClose={() => setQuickActionsModalOpen(false)}
        title={t('home.customizePinnedTitle')}
        subtitle={t('home.customizePinnedSubtitle')}
      >
        <div className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 max-h-80 overflow-y-auto pr-1">
            {visibleCards.map((c) => {
              const pinned = preferences.pinned_actions.includes(c.id);
              return (
                <button
                  key={c.id}
                  type="button"
                  onClick={() => togglePinnedAction(c.id)}
                  className={`flex items-center justify-between px-3 py-2 rounded-lg border text-xs font-medium text-left transition-colors ${
                    pinned
                      ? 'border-[#047857] bg-emerald-50 dark:bg-emerald-950/50 text-[#047857] dark:text-emerald-300'
                      : 'border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800'
                  }`}
                >
                  <span className="truncate">{c.title}</span>
                  {pinned && <Check className="w-4 h-4 shrink-0" />}
                </button>
              );
            })}
          </div>
          <div className="flex justify-end pt-3 border-t border-slate-200 dark:border-slate-800">
            <button
              type="button"
              onClick={() => setQuickActionsModalOpen(false)}
              className="px-4 py-2 text-xs font-semibold text-white bg-[#047857] hover:bg-[#065f46] rounded-lg"
            >
              {t('ui.done')}
            </button>
          </div>
        </div>
      </Modal>

      {/* Optimize Home Layout Modal */}
      <Modal
        open={layoutModalOpen}
        onClose={() => setLayoutModalOpen(false)}
        title={t('home.optimizeLayoutTitle')}
        subtitle={t('home.optimizeLayoutSubtitle')}
      >
        <div className="space-y-5">
          <div className="space-y-2">
            <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300">
              {t('home.cardGridDensity')}
            </label>
            <div className="grid grid-cols-3 gap-2">
              {(
                [
                  { id: 'standard', label: t('profile.layoutStandard') },
                  { id: 'spacious', label: t('profile.layoutSpacious') },
                  { id: 'compact', label: t('profile.layoutCompact') },
                ] as const
              ).map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => onSavePreferences({ home_layout: opt.id })}
                  className={`px-3 py-2.5 text-xs font-semibold rounded-lg border transition-colors ${
                    preferences.home_layout === opt.id
                      ? 'border-[#047857] bg-emerald-50 dark:bg-emerald-950/50 text-[#047857] dark:text-emerald-300'
                      : 'border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300'
                  }`}
                >
                  {opt.label}
                </button>
              ))}
            </div>
          </div>

          <div className="space-y-2">
            <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300">
              {t('home.workspaceTheme')}
            </label>
            <div className="grid grid-cols-3 gap-2">
              {(
                [
                  { id: 'default', label: t('profile.themeDefault') },
                  { id: 'light', label: t('profile.themeLight') },
                  { id: 'dark', label: t('profile.themeDark') },
                ] as const
              ).map((thm) => (
                <button
                  key={thm.id}
                  type="button"
                  onClick={() => onThemeChange(thm.id)}
                  className={`px-3 py-2.5 text-xs font-semibold rounded-lg border transition-colors ${
                    preferences.theme === thm.id
                      ? 'border-[#047857] bg-emerald-50 dark:bg-emerald-950/50 text-[#047857] dark:text-emerald-300'
                      : 'border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300'
                  }`}
                >
                  {thm.label}
                </button>
              ))}
            </div>
          </div>

          <div className="space-y-2.5">
            <div className="flex items-center justify-between gap-2">
              <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300">
                {t('profile.interfaceLanguage')} ({languages.length})
              </label>
              <span className="text-[11px] font-mono px-2 py-0.5 rounded bg-emerald-50 dark:bg-emerald-950/60 text-[#047857] dark:text-emerald-300">
                {currentLanguageMeta.label} · {currentLanguageMeta.badge}
              </span>
            </div>
            <div className="relative">
              <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="text"
                value={languageSearch}
                onChange={(e) => setLanguageSearch(e.target.value)}
                placeholder="Search any world language (e.g. French, Arabic, Twi, Japanese, Zulu)..."
                className="w-full pl-8 pr-3 py-2 text-xs bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg text-slate-900 dark:text-white focus:outline-none focus:ring-1 focus:ring-[#047857]"
              />
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5 max-h-48 overflow-y-auto pr-1">
              {languages
                .filter((lang) => {
                  const q = languageSearch.trim().toLowerCase();
                  if (!q) return true;
                  return (
                    lang.label.toLowerCase().includes(q) ||
                    lang.nativeLabel.toLowerCase().includes(q) ||
                    lang.code.toLowerCase().includes(q) ||
                    lang.region.toLowerCase().includes(q)
                  );
                })
                .map((lang) => (
                  <button
                    key={lang.code}
                    type="button"
                    onClick={() => setLanguage(lang.code as AppLanguage)}
                    className={`px-3 py-2 text-xs font-semibold rounded-lg border transition-colors flex items-center justify-between gap-2 text-left ${
                      language === lang.code
                        ? 'border-[#047857] bg-emerald-50 dark:bg-emerald-950/50 text-[#047857] dark:text-emerald-300'
                        : 'border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800'
                    }`}
                  >
                    <div className="min-w-0">
                      <p className="truncate">{lang.label}</p>
                      <p className="text-[10px] font-normal opacity-80 truncate">{lang.nativeLabel}</p>
                    </div>
                    <span className="text-[10px] font-mono opacity-80 shrink-0">{lang.badge}</span>
                  </button>
                ))}
            </div>
          </div>

          <div className="flex justify-end pt-3 border-t border-slate-200 dark:border-slate-800">
            <button
              type="button"
              onClick={() => setLayoutModalOpen(false)}
              className="px-4 py-2 text-xs font-semibold text-white bg-[#047857] hover:bg-[#065f46] rounded-lg"
            >
              {t('ui.saveAndClose')}
            </button>
          </div>
        </div>
      </Modal>
    </div>
  );
}
