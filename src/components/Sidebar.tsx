import React, { useMemo, useState } from 'react';
import { Avatar } from './Avatar';
import {
  Archive,
  ArrowUpRight,
  Award,
  BarChart3,
  BedDouble,
  Bell,
  BookMarked,
  BookOpen,
  Building,
  Building2,
  Bus,
  CalendarCheck,
  CalendarClock,
  CalendarDays,
  ClipboardCheck,
  ClipboardList,
  Contact2,
  CreditCard,
  FileSpreadsheet,
  FileText,
  Fingerprint,
  FolderLock,
  Globe,
  GraduationCap,
  HeartPulse,
  Home,
  Layers,
  LayoutDashboard,
  Link2,
  LogOut,
  MapPin,
  Megaphone,
  MessageSquare,
  MessageSquareText,
  Package,
  PanelLeftClose,
  Receipt,
  Search,
  Settings,
  Shield,
  ShieldAlert,
  ShieldCheck,
  Sparkles,
  TrendingUp,
  Trophy,
  UserCheck,
  UserPlus,
  Users,
  UtensilsCrossed,
  Wallet,
  X,
  Zap,
} from 'lucide-react';
import type { AuthUser, ModuleKey, School } from '../types';
import { useTranslation } from '../i18n';

export type NavSection =
  | 'home'
  | 'overview'
  | 'enquiries'
  | 'students'
  | 'new_admission'
  | 'passed_out'
  | 'promotion'
  | 'session_report'
  | 'classes'
  | 'fee_structure'
  | 'fees'
  | 'quick_fee'
  | 'whatsapp_reminder'
  | 'fee_deletion_log'
  | 'attendance'
  | 'attendance_report'
  | 'exam_schedule'
  | 'marks_entry'
  | 'class_results'
  | 'terminal_report'
  | 'courses'
  | 'class_subject_map'
  | 'timetable'
  | 'homework'
  | 'library'
  | 'transport'
  | 'hostel'
  | 'inventory'
  | 'expenses'
  | 'income_expense'
  | 'staff'
  | 'staff_attendance'
  | 'payroll'
  | 'salary_report'
  | 'announcements'
  | 'notifications_log'
  | 'documents'
  | 'analytics'
  | 'all_reports'
  | 'id_cards'
  | 'settings'
  | 'governance'
  | 'user_profile'
  | 'status_checker'
  | 'health_clinic'
  | 'transcript_requests'
  | 'assess_staff'
  | 'report_schedules'
  | 'matriculation_oath'
  | 'students_guide'
  | 'student_voice'
  | 'campus_map'
  | 'ai_assistant'
  | 'canteen'
  | 'visitor_security'
  | 'clubs'
  | 'graduation_certs'
  | 'parents_dir'
  | 'departments'
  | 'academic_calendar'
  | 'community_board'
  | 'licensing_sync';

interface SidebarProps {
  active: NavSection;
  onSelect: (section: NavSection) => void;
  user: AuthUser;
  school: School;
  mobileOpen: boolean;
  onCloseMobile: () => void;
  collapsed?: boolean;
  onToggleCollapse?: () => void;
  onOpenPublicSite: () => void;
  onSignOut: () => void;
}

interface NavItem {
  id: NavSection;
  label: string;
  moduleKey?: ModuleKey;
  altModules?: ModuleKey[];
  requireAction?: 'view' | 'create' | 'edit';
  staffOnly?: boolean;
  icon: React.ComponentType<{ className?: string }>;
}

interface NavGroup {
  group: string;
  items: NavItem[];
}

const ALL_NAV_GROUPS: NavGroup[] = [
  {
    group: 'MAIN',
    items: [
      { id: 'home', label: 'Home Portal', icon: Home },
      { id: 'overview', label: 'Dashboard', icon: LayoutDashboard },
      { id: 'all_reports', label: 'All Reports Hub', moduleKey: 'reports_analytics', staffOnly: true, icon: FileText },
      { id: 'analytics', label: 'Reports & Analytics', moduleKey: 'reports_analytics', icon: BarChart3 },
      { id: 'ai_assistant', label: 'AI Campus Assistant', icon: Sparkles },
    ],
  },
  {
    group: 'STUDENTS & ADMISSIONS',
    items: [
      { id: 'enquiries', label: 'Admission Enquiry', moduleKey: 'admissions_enrolment', icon: ClipboardList },
      { id: 'students', label: 'All Students & QR IDs', moduleKey: 'student_management', icon: Users },
      {
        id: 'new_admission',
        label: 'New Admission',
        moduleKey: 'admissions_enrolment',
        requireAction: 'create',
        staffOnly: true,
        icon: UserPlus,
      },
      {
        id: 'passed_out',
        label: 'Passed Out Archive',
        moduleKey: 'student_management',
        staffOnly: true,
        icon: Archive,
      },
      {
        id: 'promotion',
        label: 'Promotion',
        moduleKey: 'student_management',
        requireAction: 'edit',
        staffOnly: true,
        icon: ArrowUpRight,
      },
      {
        id: 'session_report',
        label: 'Session Report',
        moduleKey: 'reports_analytics',
        staffOnly: true,
        icon: FileText,
      },
      {
        id: 'parents_dir',
        label: 'Parents & Guardians',
        moduleKey: 'student_management',
        staffOnly: true,
        icon: Contact2,
      },
      {
        id: 'graduation_certs',
        label: 'Graduation & Certificates',
        moduleKey: 'student_management',
        icon: Award,
      },
    ],
  },
  {
    group: 'FEES',
    items: [
      { id: 'fee_structure', label: 'Fee Structure', moduleKey: 'fees_financial', staffOnly: true, icon: Layers },
      { id: 'fees', label: 'Fee Collection', moduleKey: 'fees_financial', icon: CreditCard },
      { id: 'quick_fee', label: 'Quick Fee Collect', moduleKey: 'fees_financial', staffOnly: true, icon: Zap },
      {
        id: 'whatsapp_reminder',
        label: 'WhatsApp Reminder',
        moduleKey: 'fees_financial',
        staffOnly: true,
        icon: MessageSquare,
      },
      {
        id: 'fee_deletion_log',
        label: 'Fee Deletion Log',
        moduleKey: 'fees_financial',
        staffOnly: true,
        icon: ShieldAlert,
      },
    ],
  },
  {
    group: 'ACADEMICS',
    items: [
      { id: 'classes', label: 'Classes & Levels', moduleKey: 'class_department', staffOnly: true, icon: Layers },
      { id: 'attendance', label: 'Attendance & QR', moduleKey: 'attendance', icon: CalendarCheck },
      { id: 'attendance_report', label: 'Attendance Report', moduleKey: 'attendance', icon: BarChart3 },
      { id: 'exam_schedule', label: 'Exams Schedule', moduleKey: 'examination_assessment', icon: CalendarClock },
      {
        id: 'marks_entry',
        label: 'Marks Entry (30/70)',
        moduleKey: 'examination_assessment',
        staffOnly: true,
        icon: FileSpreadsheet,
      },
      { id: 'class_results', label: 'Class Result', moduleKey: 'results_reports', staffOnly: true, icon: Award },
      { id: 'terminal_report', label: 'Terminal Reports', moduleKey: 'results_reports', icon: FileText },
      { id: 'courses', label: 'Subjects', moduleKey: 'subject_management', icon: BookOpen },
      {
        id: 'class_subject_map',
        label: 'Class-Subject Map',
        moduleKey: 'subject_management',
        staffOnly: true,
        icon: Link2,
      },
      { id: 'timetable', label: 'Timetable', moduleKey: 'timetable', icon: CalendarClock },
      { id: 'academic_calendar', label: 'Academic & Holidays Calendar', icon: CalendarDays },
      { id: 'homework', label: 'Homework', moduleKey: 'homework_assignments', icon: ClipboardCheck },
      { id: 'departments', label: 'Departments & Faculties', moduleKey: 'class_department', staffOnly: true, icon: Building },
    ],
  },
  {
    group: 'FINANCE',
    items: [
      { id: 'expenses', label: 'Expenses', moduleKey: 'expenses_accounting', staffOnly: true, icon: Receipt },
      { id: 'income_expense', label: 'Income vs Expense', moduleKey: 'expenses_accounting', staffOnly: true, icon: TrendingUp },
    ],
  },
  {
    group: 'STAFF / PAYROLL',
    items: [
      { id: 'staff', label: 'Staff & Worker Profiles', moduleKey: 'staff_management', staffOnly: true, icon: GraduationCap },
      { id: 'staff_attendance', label: 'Staff & Worker Attendance', staffOnly: true, icon: CalendarCheck },
      { id: 'payroll', label: 'Salary Management', moduleKey: 'payroll', staffOnly: true, icon: Wallet },
      { id: 'salary_report', label: 'Salary Report', moduleKey: 'payroll', staffOnly: true, icon: FileSpreadsheet },
    ],
  },
  {
    group: 'CAMPUS OPERATIONS',
    items: [
      { id: 'library', label: 'Library', moduleKey: 'library', icon: BookMarked },
      { id: 'transport', label: 'Transport', moduleKey: 'transport', icon: Bus },
      { id: 'campus_map', label: 'Campus & Bus Map', icon: MapPin },
      { id: 'hostel', label: 'Hostel / Boarding', moduleKey: 'hostel', icon: BedDouble },
      { id: 'inventory', label: 'Inventory', moduleKey: 'inventory', staffOnly: true, icon: Package },
      { id: 'canteen', label: 'Canteen & Cafeteria', icon: UtensilsCrossed },
      { id: 'clubs', label: 'Clubs & Societies', icon: Trophy },
      { id: 'visitor_security', label: 'Security & Gate Pass', staffOnly: true, icon: Shield },
      { id: 'health_clinic', label: 'UHS e-Health Clinic', icon: HeartPulse },
    ],
  },
  {
    group: 'STUDENT & PORTAL SERVICES',
    items: [
      { id: 'status_checker', label: 'Status Checker', icon: Fingerprint },
      { id: 'transcript_requests', label: 'Transcript Requests', icon: FileSpreadsheet },
      { id: 'assess_staff', label: 'Assess Lecturer', icon: Award },
      { id: 'matriculation_oath', label: 'Matriculation Oath', icon: GraduationCap },
      { id: 'students_guide', label: "Students' Guide", icon: BookOpen },
      { id: 'student_voice', label: 'Student Voice & Safety', icon: ShieldAlert },
      { id: 'report_schedules', label: 'Report Scheduling', staffOnly: true, icon: CalendarClock },
    ],
  },
  {
    group: 'COMMUNICATION & DOCS',
    items: [
      { id: 'announcements', label: 'Notices', moduleKey: 'communication_announcements', icon: Megaphone },
      { id: 'community_board', label: 'Community & Lost/Found', icon: MessageSquare },
      { id: 'notifications_log', label: 'SMS & Email Log', moduleKey: 'sms_email_notifications', staffOnly: true, icon: MessageSquareText },
      { id: 'documents', label: 'Documents', moduleKey: 'document_management', icon: FolderLock },
    ],
  },
  {
    group: 'ADMIN & ACCOUNT',
    items: [
      {
        id: 'id_cards',
        label: 'ID Card Studio',
        moduleKey: 'school_settings',
        altModules: ['student_management', 'staff_management'],
        staffOnly: true,
        icon: CreditCard,
      },
      { id: 'governance', label: 'Admin Settings & RBAC', moduleKey: 'school_settings', icon: ShieldCheck },
      { id: 'licensing_sync', label: 'Licensing, Sync & Apps', moduleKey: 'school_settings', staffOnly: true, icon: Layers },
      { id: 'settings', label: 'School Settings', moduleKey: 'school_settings', icon: Settings },
      { id: 'user_profile', label: 'My Profile & Password', icon: UserCheck },
    ],
  },
];

export function canAccessNavItem(item: NavItem, user: AuthUser, school: School): boolean {
  const isStudentOrParent = user.role === 'student' || user.role === 'parent';
  if (item.staffOnly && isStudentOrParent) return false;
  if (!item.moduleKey) return true;
  const candidateModules = [item.moduleKey, ...(item.altModules || [])];
  return candidateModules.some((modKey) => {
    if (school.enabled_modules[modKey] === false) return false;
    const modPerms = user.permissions?.[modKey];
    if (!modPerms || !modPerms.view) return false;
    if (item.requireAction && !modPerms[item.requireAction]) return false;
    return true;
  });
}

function SidebarComponent({
  active,
  onSelect,
  user,
  school,
  mobileOpen,
  onCloseMobile,
  collapsed = false,
  onToggleCollapse,
  onOpenPublicSite,
  onSignOut,
}: SidebarProps) {
  const { t, tGroup, tNavLabel } = useTranslation();
  const [navQuery, setNavQuery] = useState('');

  const accessibleGroups = useMemo(
    () =>
      ALL_NAV_GROUPS.map((group) => ({
        ...group,
        items: group.items.filter((item) => canAccessNavItem(item, user, school)),
      })).filter((g) => g.items.length > 0),
    [user, school]
  );

  const normalizedQuery = navQuery.trim().toLowerCase();

  const navGroups = useMemo(() => {
    if (!normalizedQuery) return accessibleGroups;
    return accessibleGroups
      .map((group) => {
        const translatedGroup = tGroup(group.group);
        const groupMatches =
          group.group.toLowerCase().includes(normalizedQuery) ||
          translatedGroup.toLowerCase().includes(normalizedQuery);
        const filteredItems = groupMatches
          ? group.items
          : group.items.filter((item) => {
              const translated = tNavLabel(item.id, item.label).toLowerCase();
              return (
                translated.includes(normalizedQuery) ||
                item.label.toLowerCase().includes(normalizedQuery) ||
                item.id.replace(/_/g, ' ').includes(normalizedQuery)
              );
            });
        return { ...group, items: filteredItems };
      })
      .filter((g) => g.items.length > 0);
  }, [accessibleGroups, normalizedQuery, tGroup, tNavLabel]);

  const roleLabel = user.roleName || user.role;

  const renderSidebarBody = (isMobileDrawer: boolean) => (
    <div className="flex flex-col h-full bg-[#062e23] text-emerald-50 w-64 border-r border-[#0b3e30] select-none">
      {/* Top School & Role Lockup + Collapse / Close Controls */}
      <div className="px-4 py-3.5 bg-[#062e23] border-b border-[#0b3e30] flex items-center justify-between gap-2 shrink-0">
        <div className="flex items-center gap-2.5 min-w-0">
          {user.role === 'admin' && (school.logo_url || school.crest_url) ? (
            <img
              src={school.logo_url || school.crest_url}
              alt={school.name}
              className="w-9 h-9 rounded-full object-cover border border-emerald-500/30 bg-[#059669] shrink-0"
            />
          ) : user.role === 'admin' ? (
            <div className="w-9 h-9 rounded-full bg-[#059669] text-white flex items-center justify-center font-display font-bold text-sm shrink-0 shadow-xs">
              {school.name.slice(0, 2).toUpperCase()}
            </div>
          ) : (
            <Avatar name={user.fullName} photoUrl={user.avatar_url} size="sm" />
          )}
          <div className="min-w-0">
            <p className="font-display text-sm font-bold text-white truncate">
              {user.role === 'admin' ? school.name : user.fullName}
            </p>
            <p className="text-[11px] text-emerald-300 truncate flex items-center gap-1">
              <Building2 className="w-3 h-3 shrink-0 text-amber-300" />
              <span className="truncate font-medium text-amber-200">{roleLabel}</span>
            </p>
          </div>
        </div>

        {isMobileDrawer ? (
          <button
            type="button"
            onClick={onCloseMobile}
            aria-label="Close navigation"
            className="p-1.5 text-emerald-200 hover:text-white hover:bg-[#0b3e30] rounded-lg transition-colors shrink-0"
          >
            <X className="w-4 h-4" />
          </button>
        ) : (
          onToggleCollapse && (
            <button
              type="button"
              onClick={onToggleCollapse}
              aria-label="Collapse sidebar navigation"
              title="Hide Sidebar"
              className="hidden lg:inline-flex p-1.5 text-emerald-200 hover:text-white hover:bg-[#0b3e30] rounded-lg border border-transparent hover:border-emerald-700/50 transition-colors shrink-0"
            >
              <PanelLeftClose className="w-4 h-4" />
            </button>
          )
        )}
      </div>

      {/* Live Sidebar Feature Search */}
      <div className="px-3 pt-3 pb-2 bg-[#062e23] border-b border-[#0b3e30] shrink-0">
        <div className="relative flex items-center bg-[#0b3e30] border border-emerald-700/50 rounded-lg focus-within:border-emerald-400 focus-within:ring-2 focus-within:ring-emerald-400/20 shadow-2xs transition-all">
          <Search className="w-3.5 h-3.5 text-emerald-300 ml-2.5 shrink-0 pointer-events-none" />
          <input
            type="search"
            value={navQuery}
            onChange={(e) => setNavQuery(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Escape' && navQuery) {
                e.preventDefault();
                setNavQuery('');
              } else if (e.key === 'Enter' && navGroups[0]?.items[0]) {
                e.preventDefault();
                onSelect(navGroups[0].items[0].id);
                onCloseMobile();
              }
            }}
            placeholder="Find feature or module..."
            aria-label="Search sidebar features"
            className="w-full bg-transparent px-2 py-1.5 text-xs text-white placeholder:text-emerald-300/60 focus:outline-none"
          />
          {navQuery && (
            <button
              type="button"
              onClick={() => setNavQuery('')}
              aria-label="Clear sidebar search"
              className="p-1 mr-1 text-emerald-300 hover:text-white rounded-md"
            >
              <X className="w-3 h-3" />
            </button>
          )}
        </div>
      </div>

      {/* Grouped Dynamic Navigation */}
      <nav className="flex-1 px-3 py-3 space-y-4 overflow-y-auto app-scroll" aria-label="Primary navigation">
        {navGroups.length === 0 ? (
          <div className="bg-[#0b3e30] border border-emerald-700/50 rounded-xl p-4 text-center space-y-2">
            <p className="text-xs font-semibold text-white">No matching feature found</p>
            <p className="text-[11px] text-emerald-300">Try searching for fees, attendance, reports, or students.</p>
            <button
              type="button"
              onClick={() => setNavQuery('')}
              className="px-3 py-1 text-[11px] font-semibold text-white bg-[#059669] hover:bg-[#047857] rounded-md transition-colors"
            >
              Reset Filter
            </button>
          </div>
        ) : (
          navGroups.map((group) => (
            <div key={group.group} className="space-y-1">
              <p className="px-2.5 text-[10px] font-bold uppercase tracking-[0.14em] text-emerald-400/90">
                {tGroup(group.group)}
              </p>
              {group.items.map((item) => {
                const Icon = item.icon;
                const isActive = active === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => {
                      onSelect(item.id);
                      onCloseMobile();
                    }}
                    className={`group w-full flex items-center gap-2.5 px-2.5 py-2 text-[13px] font-medium rounded-lg transition-all whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-400 ${
                      isActive
                        ? 'bg-[#059669] text-white font-semibold shadow-xs'
                        : 'text-emerald-100/90 hover:bg-[#0b3e30] hover:text-white'
                    }`}
                  >
                    <Icon
                      className={`w-4 h-4 shrink-0 transition-colors ${
                        isActive ? 'text-white' : 'text-emerald-300 group-hover:text-white'
                      }`}
                    />
                    <span className="truncate">{tNavLabel(item.id, item.label)}</span>
                  </button>
                );
              })}
            </div>
          ))
        )}
      </nav>

      {/* Footer */}
      <div className="px-3 py-3 bg-[#062e23] border-t border-[#0b3e30] space-y-2 shrink-0">
        <button
          type="button"
          onClick={() => {
            onSelect('user_profile');
            onCloseMobile();
          }}
          className="w-full flex items-center gap-2.5 text-left px-2 py-1.5 rounded-lg hover:bg-[#0b3e30] transition-colors"
        >
          <Avatar name={user.fullName} photoUrl={user.avatar_url} size="sm" />
          <div className="min-w-0 flex-1">
            <p className="text-xs font-semibold text-white truncate">{user.fullName}</p>
            <p className="text-[11px] text-emerald-300/80 truncate">{user.email}</p>
          </div>
        </button>

        <div className="grid grid-cols-2 gap-1.5">
          <button
            type="button"
            onClick={onOpenPublicSite}
            className="flex items-center justify-center gap-1.5 px-2.5 py-1.5 text-[11px] font-semibold text-emerald-100 bg-[#0b3e30] hover:bg-[#115240] rounded-lg transition-colors whitespace-nowrap"
          >
            <Globe className="w-3.5 h-3.5 text-emerald-300" />
            <span>{t('ui.overview')}</span>
          </button>
          <button
            type="button"
            onClick={onSignOut}
            className="flex items-center justify-center gap-1.5 px-2.5 py-1.5 text-[11px] font-semibold text-emerald-100 bg-[#0b3e30] hover:bg-red-900/70 rounded-lg transition-colors whitespace-nowrap"
          >
            <LogOut className="w-3.5 h-3.5 text-emerald-300" />
            <span>{t('ui.signOut')}</span>
          </button>
        </div>
      </div>
    </div>
  );

  return (
    <>
      <aside
        aria-hidden={collapsed}
        className={`hidden lg:block lg:sticky lg:top-0 lg:h-screen shrink-0 overflow-hidden transition-[width,opacity] duration-250 ease-[cubic-bezier(0.16,1,0.3,1)] ${
          collapsed ? 'lg:w-0 lg:opacity-0 pointer-events-none' : 'lg:w-64 lg:opacity-100'
        }`}
      >
        {renderSidebarBody(false)}
      </aside>
      {mobileOpen && (
        <div className="fixed inset-0 z-50 lg:hidden flex">
          <div className="fixed inset-0 bg-slate-900/60 backdrop-blur-xs" onClick={onCloseMobile} />
          <aside className="relative z-10 h-full max-w-[85vw] animate-slide-fade">{renderSidebarBody(true)}</aside>
        </div>
      )}
    </>
  );
}

export const Sidebar = React.memo(SidebarComponent);

export { Bell };
