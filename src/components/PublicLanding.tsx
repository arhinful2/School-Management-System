import React, { useEffect, useMemo, useState } from 'react';
import {
  ArrowRight,
  Award,
  BarChart3,
  BookOpen,
  Building2,
  CalendarCheck,
  Check,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Cookie,
  CreditCard,
  DatabaseBackup,
  FileSpreadsheet,
  FileText,
  GraduationCap,
  KeyRound,
  Lock,
  MailCheck,
  Pause,
  Play,
  QrCode,
  Receipt,
  ShieldCheck,
  SlidersHorizontal,
  Sparkles,
  Upload,
  UserCheck,
  Users,
  Wallet,
  X,
} from 'lucide-react';
import { api, setAuthToken } from '../api';
import {
  GHANA_EDUCATION_LEVELS,
  SCHOOL_TYPE_PROFILES,
  type SchoolTypeProfile,
  getClassesForLevels,
  getRecommendedModulesForLevels,
} from '../ghanaConfig';
import type {
  AuthUser,
  EducationLevelKey,
  LicenseInquiryPayload,
  LicenseInquiryResponse,
  ModuleKey,
  School,
  UserRole,
} from '../types';

interface PublicLandingProps {
  onAuthSuccess: (payload: { token: string; user: AuthUser; school: School }) => void;
  activeSession?: { user: AuthUser; school: School } | null;
  onReturnToWorkspace?: () => void;
}

const PORTAL_ROLES: Array<{
  id: UserRole;
  label: string;
  placeholder: string;
  hint: string;
}> = [
  {
    id: 'admin',
    label: 'Administrator',
    placeholder: 'admin@yourschool.org or ADM-001',
    hint: 'Full school governance, levels, modules, staff permissions, activity history & daily backups.',
  },
  {
    id: 'staff',
    label: 'Staff / Non-Staff',
    placeholder: 'e.rostova@northbridge.edu or FAC-101 / STF-201',
    hint: 'Headteachers, Teachers, Accountants, Bursars, Secretaries, Librarians, Security & Storekeepers.',
  },
  {
    id: 'student',
    label: 'Student',
    placeholder: 'student@yourschool.org or ADM-26-1001',
    hint: 'View your timetable, homework, attendance, terminal report card, invoices & QR ID badge.',
  },
  {
    id: 'parent',
    label: 'Parent',
    placeholder: 'parent@yourschool.org or PAR-1001',
    hint: 'Monitor all registered children’s attendance, terminal reports, homework & tuition fees.',
  },
];

const PRICING_PLANS: Array<{
  name: string;
  badge: string;
  price: string;
  period: string;
  capacity: string;
  description: string;
  ctaLabel: string;
  inquiryEdition?: 'Enterprise' | 'One-Time Lifetime';
  featured?: boolean;
  highlightAmber?: boolean;
  features: string[];
}> = [
  {
    name: '30-Day Trial',
    badge: 'Evaluate Free',
    price: 'Free',
    period: 'for 30 days',
    capacity: 'Full School Sandbox',
    description:
      'Set up your campus, import students & fees cleanly, test QR attendance and 30/70 report sheets risk-free.',
    ctaLabel: 'Start 30-Day Free Trial',
    features: [
      'Instant Creche through JHS 3 campus workspace setup',
      'All 26 school modules unlocked for evaluation',
      'Spreadsheet Import Studio & All Reports Hub included',
      'Keep every record seamlessly when you upgrade later',
    ],
  },
  {
    name: 'Starter',
    badge: 'Small Schools',
    price: '$0',
    period: '/month',
    capacity: 'Up to 150 students',
    description:
      'Essential enrollment, daily roll-call, and terminal report card generation for growing nurseries & primary schools.',
    ctaLabel: 'Start with Starter',
    features: [
      'Creche, Nursery, KG & Primary class management',
      '30% Class / 70% Exam automated broadsheets',
      'Student & parent portal login cards',
      'Branded A4 PDF report cards & fee receipts',
    ],
  },
  {
    name: 'Growth',
    badge: 'Most Popular',
    price: '$49',
    period: '/term',
    capacity: 'Up to 1,200 students',
    featured: true,
    description:
      'Complete cloud campus edition with daily automatic backups, parent SMS/WhatsApp reminders, payroll & continuous updates.',
    ctaLabel: 'Select Growth Plan',
    features: [
      'Daily automatic Cloud & Email Backup protection',
      '30/70 report sheets & official alumni transcripts',
      'Custom staff & worker access rights across all portals',
      'Mobile app experience + Priority Ghanaian School Support',
    ],
  },
  {
    name: 'Enterprise',
    badge: 'Multi-Campus',
    price: 'Custom',
    period: '/group pricing',
    capacity: '1,200+ students · Multiple campuses',
    description:
      'Built for large Basic & JHS academies or school groups needing unified oversight, custom domain branding & onboarding help.',
    ctaLabel: 'Request Enterprise Quote',
    inquiryEdition: 'Enterprise',
    features: [
      'Central oversight across multiple sister campuses',
      'Custom school seal, digital signatures & dedicated onboarding',
      'Dedicated live data migration from Excel or legacy software',
      'Priority phone & WhatsApp engineering assistance',
    ],
  },
  {
    name: 'One-Time Lifetime',
    badge: 'Perpetual Ownership',
    price: 'Negotiate',
    period: 'One-Time License',
    capacity: 'Unlimited Students & Alumni',
    highlightAmber: true,
    description:
      'Own a lifetime school license with zero recurring monthly bills. Contact our team to agree on a one-time fee suited to your school.',
    ctaLabel: 'Contact & Negotiate License',
    inquiryEdition: 'One-Time Lifetime',
    features: [
      'One-time lifetime fee tailored to your school enrollment',
      'Full Backup Recovery Key & encrypted school data ownership',
      'Cloud or local campus server setup with guided data import',
      'Direct onboarding specialist, school seal & staff training',
    ],
  },
];

interface ShowcaseSlide {
  id: string;
  shortTab: string;
  screenName: string;
  title: string;
  headline: string;
  summary: string;
  highlights: string[];
  badgeText: string;
  metricLabel: string;
  metricValue: string;
  cards: Array<{ label: string; value: string; note: string; accent: 'emerald' | 'amber' | 'sky' }>;
  previewRows: Array<{ col1: string; col2: string; col3: string; status: string }>;
}

const SHOWCASE_SLIDES: ShowcaseSlide[] = [
  {
    id: 'command',
    shortTab: '01 · Overview',
    screenName: 'School Dashboard',
    title: 'Daily School Pulse',
    headline: 'Track Admissions, Attendance & Fee Collections at a Glance',
    summary:
      'See active students, today’s roll-call rate, top performers, and a live 5-event campus activity feed—ready to print for morning briefings.',
    highlights: ['Live 5-Event Activity Feed', 'Weekly & Monthly Attendance Charts', '1-Click Executive Summary PDF'],
    badgeText: 'Every School Keeps Private Data',
    metricLabel: 'Today Roll-Call',
    metricValue: '98.4% Present',
    cards: [
      { label: 'Active Learners', value: '482', note: 'Creche – JHS 3', accent: 'emerald' },
      { label: 'Fees Collected', value: 'GH₵ 48,920', note: 'Term 2 Total', accent: 'amber' },
      { label: 'Staff On Duty', value: '34 / 35', note: '97% Checked In', accent: 'sky' },
    ],
    previewRows: [
      { col1: 'New Admission · ADM-26-1142', col2: 'Basic 4A Enrolled', col3: 'Just now', status: 'Done' },
      { col1: 'Fee Receipt · INV-2026-084', col2: 'GH₵ 1,250.00 Paid', col3: '2m ago', status: 'Paid' },
      { col1: '30/70 Marks · Science', col2: 'Basic 6 · 34 Graded', col3: '11m ago', status: 'Saved' },
    ],
  },
  {
    id: 'academics',
    shortTab: '02 · 30/70 Reports',
    screenName: 'Terminal Report Studio',
    title: 'Automated Terminal Reports & Official Transcripts',
    headline: 'Zero Manual Grading Math. Competition Ranking Built In.',
    summary:
      'Enter 30% class work and 70% exam scores once. Sirbus ranks every subject automatically, builds A4 Terminal Report Cards, and prints stamped alumni transcripts.',
    highlights: ['30/70 Weighted Grading', 'Official Alumni Transcripts', 'Signed A4 Letterhead PDFs'],
    badgeText: 'Official School Seal & Signatures',
    metricLabel: 'Report Verification',
    metricValue: 'Headteacher Signed',
    cards: [
      { label: 'Class Score', value: '30%', note: 'Tests & Homework', accent: 'sky' },
      { label: 'Exam Score', value: '70%', note: 'End of Term', accent: 'emerald' },
      { label: 'Auto Rank', value: '1st, 2nd, 3rd', note: 'Tie-Aware Formula', accent: 'amber' },
    ],
    previewRows: [
      { col1: 'Mathematics (Basic 4B)', col2: '29.0 + 68.0 = 97.0%', col3: '1st', status: 'Excellent' },
      { col1: 'Integrated Science (Basic 4B)', col2: '27.5 + 63.2 = 90.7%', col3: '2nd', status: 'Excellent' },
      { col1: 'English Language (Basic 4B)', col2: '26.0 + 59.5 = 85.5%', col3: '4th', status: 'Very Good' },
    ],
  },
  {
    id: 'qr_seating',
    shortTab: '03 · QR & Exam Halls',
    screenName: 'Exam Seating & QR Check-In',
    title: 'QR Student Badges & Conflict-Free Exam Seating',
    headline: 'Scan QR ID Cards at Roll-Call & Seat Exam Halls Fairly',
    summary:
      'Print photo ID cards and adhesive QR desk stickers, check students in from any phone or tablet, arrange balanced exam halls, and record extra booklets live.',
    highlights: ['Camera QR Roll-Call', 'Printable QR Desk Stickers', 'Proctor Tablet Incident Log'],
    badgeText: 'Instant SMS & WhatsApp Seat Alerts',
    metricLabel: 'Hall Seating Mode',
    metricValue: 'Mixed-Class Seating',
    cards: [
      { label: 'Assembly Hall', value: '48 Desks', note: '6 Rows × 8 Cols', accent: 'emerald' },
      { label: 'Checked In', value: '46 / 48', note: 'QR Verified', accent: 'sky' },
      { label: 'Extra Booklets', value: '3 Issued', note: 'Logged Live', accent: 'amber' },
    ],
    previewRows: [
      { col1: 'Desk R1-C1 · ADM-26-1001', col2: 'Basic 5 · Checked In', col3: '08:14 AM', status: 'QR Scan' },
      { col1: 'Desk R1-C2 · ADM-26-1044', col2: 'JHS 2 · Seated Beside Basic 5', col3: '08:15 AM', status: 'Ready' },
      { col1: 'Desk R3-C4 · Answer Sheet', col2: 'Extra Booklet (+1) Issued', col3: '09:40 AM', status: 'Noted' },
    ],
  },
  {
    id: 'finance',
    shortTab: '04 · Fees & Payroll',
    screenName: 'Bursar Counter & Payroll',
    title: 'Tuition Receipts Linked Directly to Staff Payroll',
    headline: 'Fast Cashier Receipts, Parent Alerts & Attendance-Based Pay',
    summary:
      'Collect fees via Cash, Bank, or Mobile Money with instant Accountant-signed PDF receipts, send WhatsApp fee reminders, and calculate staff salaries with overtime & lateness.',
    highlights: ['Quick Fee Collect Counter', 'Protected Deletion Audit Book', 'Attendance-Linked Payslips'],
    badgeText: 'Bursar & Headmaster Signatures',
    metricLabel: 'Accepted Channels',
    metricValue: 'MTN MoMo · Cash · Bank',
    cards: [
      { label: 'Today Counter', value: 'GH₵ 6,450', note: '14 Receipts Printed', accent: 'emerald' },
      { label: 'Overtime Added', value: '+GH₵ 240', note: 'Synced from Clock-In', accent: 'sky' },
      { label: 'Expense Vouchers', value: 'GH₵ 410', note: 'Approved Today', accent: 'amber' },
    ],
    previewRows: [
      { col1: 'Quick Receipt #RC-908', col2: 'Basic 3 Tuition Settled', col3: 'GH₵ 950.00', status: 'Receipt' },
      { col1: 'Monthly Payslip · FAC-101', col2: 'Net Salary + 6.5h Overtime', col3: 'GH₵ 3,420.00', status: 'Approved' },
      { col1: 'Voucher #VCH-112', col2: 'Science Lab Supplies', col3: 'GH₵ 410.00', status: 'Paid' },
    ],
  },
  {
    id: 'reports_import',
    shortTab: '05 · Reports & Import',
    screenName: 'All Reports & Import Studio',
    title: 'Color-Coded Reports Hub & Clean Spreadsheet Import',
    headline: 'Every School Report & Easy Excel/CSV Import on One Screen',
    summary:
      'Browse organized report tiles across Students, Fees, Exams, Exports & Campus Tools. Bring in existing student, staff, payment & library lists cleanly with step-by-step previews.',
    highlights: ['8 Clean Import Categories', '1-Click Sample Templates', 'Branded PDF & Excel Downloads'],
    badgeText: 'Crest + Official Signatories Included',
    metricLabel: 'Import Checker',
    metricValue: 'Preview Before Saving',
    cards: [
      { label: 'Student Reports', value: '4 Tools', note: 'Enquiry, Archive, Census', accent: 'emerald' },
      { label: 'Fee & Accounts', value: '5 Tools', note: 'Receipts, Defaulters', accent: 'amber' },
      { label: 'Data Import', value: '8 Templates', note: 'CSV / Excel Ready', accent: 'sky' },
    ],
    previewRows: [
      { col1: 'Import Students Sheet', col2: '130 Rows Checked & Clean', col3: '0 Errors', status: 'Ready' },
      { col1: 'Class-wise Fee Summary', col2: 'All Active Classes Exported', col3: 'PDF / CSV', status: 'Done' },
      { col1: 'Executive Report Pack', col2: 'School Crest + Signatures', col3: 'A4 PDF', status: 'Print' },
    ],
  },
  {
    id: 'backup_rbac',
    shortTab: '06 · Backups & Roles',
    screenName: 'Safety Backups & Access Control',
    title: 'Daily Automatic Backups & Clear Staff Access Controls',
    headline: 'Automatic Cloud & Email Safety Copies + Custom Role Permissions',
    summary:
      'Keep daily backups saved automatically on your computer, Cloud Drive, or Principal email inbox. Decide exactly what each teacher, bursar, librarian, or security officer can see and approve.',
    highlights: ['Daily Auto + Manual Backups', 'One-Click Safety Recovery Key', 'Clear Per-Staff Role Rules'],
    badgeText: 'Never Lose School Records',
    metricLabel: 'Backup Protection',
    metricValue: 'Daily Auto Safety Copy',
    cards: [
      { label: 'Auto Backup', value: 'Daily ON', note: 'Verified Copy Saved', accent: 'emerald' },
      { label: 'Cloud & Email', value: 'Synced', note: 'Principal + Bursar Cc', accent: 'sky' },
      { label: 'Staff Access Rules', value: '11 Roles', note: 'View · Edit · Approve', accent: 'amber' },
    ],
    previewRows: [
      { col1: 'Daily Backup · school_auto.json', col2: 'Complete School Snapshot', col3: '42.4 KB', status: 'Verified' },
      { col1: 'Recovery Key File (.key)', col2: 'For Moving to a New PC', col3: 'Protected', status: 'Issued' },
      { col1: 'Bursar & Officer Rights', col2: 'Scoped Access Enabled', col3: 'Active', status: 'Saved' },
    ],
  },
];

const CONSENT_STORAGE_KEY = 'sirbus_consent_v1';

const OPTIONAL_CAMPUS_MODULES: Array<{ key: ModuleKey; label: string }> = [
  { key: 'library', label: 'Library Management' },
  { key: 'transport', label: 'Transport & Bus Routes' },
  { key: 'hostel', label: 'Hostel & Boarding' },
  { key: 'inventory', label: 'Inventory & Stores' },
];

export function PublicLanding({
  onAuthSuccess,
  activeSession,
  onReturnToWorkspace,
}: PublicLandingProps) {
  const [authMode, setAuthMode] = useState<'login' | 'register' | 'reset'>('login');
  const [loginRole, setLoginRole] = useState<UserRole>('admin');
  const [loginIdentifier, setLoginIdentifier] = useState('');
  const [loginPassword, setLoginPassword] = useState('');
  const [loginSchoolSlug, setLoginSchoolSlug] = useState('');
  const [authLoading, setAuthLoading] = useState(false);
  const [authError, setAuthError] = useState<string | null>(null);
  const [authNotice, setAuthNotice] = useState<string | null>(null);

  const [resetEmail, setResetEmail] = useState('');
  const [resetSlug, setResetSlug] = useState('');
  const [resetCode, setResetCode] = useState('');
  const [resetNewPassword, setResetNewPassword] = useState('');
  const [resetStep, setResetStep] = useState<'request' | 'confirm'>('request');

  const [selectedSchoolTypeId, setSelectedSchoolTypeId] = useState<string>('basic_full');
  const [selectedLevels, setSelectedLevels] = useState<EducationLevelKey[]>(['primary', 'jhs']);
  const [optionalModules, setOptionalModules] = useState<Record<string, boolean>>({
    library: true,
    transport: true,
    hostel: false,
    inventory: true,
  });

  const [regForm, setRegForm] = useState({
    school_name: '',
    district: '',
    phone: '',
    email: '',
    full_name: '',
    password: '',
    plan: '30-Day Trial',
  });
  const [otpCodeInput, setOtpCodeInput] = useState('');
  const [otpSending, setOtpSending] = useState(false);
  const [otpVerifying, setOtpVerifying] = useState(false);
  const [otpSentEmail, setOtpSentEmail] = useState('');
  const [otpVerificationToken, setOtpVerificationToken] = useState('');
  const [otpDemoCode, setOtpDemoCode] = useState<string | null>(null);

  // FL Studio-style Showcase Slideshow state
  const [slideIdx, setSlideIdx] = useState(0);
  const [slideshowPlaying, setSlideshowPlaying] = useState(true);

  useEffect(() => {
    if (!slideshowPlaying) return;
    const timer = setInterval(() => {
      setSlideIdx((prev) => (prev + 1) % SHOWCASE_SLIDES.length);
    }, 5200);
    return () => clearInterval(timer);
  }, [slideshowPlaying]);

  // Cookie, Cache & License Agreement Pop-up state
  const [consentOpen, setConsentOpen] = useState(false);
  const [showAgreementDetails, setShowAgreementDetails] = useState(false);
  const [consentChoice, setConsentChoice] = useState<string | null>(null);

  useEffect(() => {
    try {
      const saved = localStorage.getItem(CONSENT_STORAGE_KEY);
      if (!saved) {
        setConsentOpen(true);
      } else {
        setConsentChoice(saved);
      }
    } catch {
      setConsentOpen(true);
    }
  }, []);

  function saveConsent(choice: 'accepted_all' | 'essential_only') {
    try {
      localStorage.setItem(
        CONSENT_STORAGE_KEY,
        JSON.stringify({ choice, timestamp: new Date().toISOString() })
      );
    } catch {
      // Ignore storage write error
    }
    setConsentChoice(choice);
    setConsentOpen(false);
  }

  // One-Time Lifetime License Contact & Negotiate Modal state
  const [negotiateOpen, setNegotiateOpen] = useState(false);
  const [negotiateSubmitting, setNegotiateSubmitting] = useState(false);
  const [negotiateError, setNegotiateError] = useState<string | null>(null);
  const [negotiateSuccess, setNegotiateSuccess] = useState<LicenseInquiryResponse | null>(null);
  const [negotiateForm, setNegotiateForm] = useState<LicenseInquiryPayload>({
    school_name: '',
    contact_name: '',
    email: '',
    phone: '',
    country: 'Ghana',
    student_count: '250 - 800 students',
    edition: 'One-Time Lifetime',
    preferred_channel: 'WhatsApp',
    notes: '',
  });

  async function handleSubmitNegotiation(e: React.FormEvent) {
    e.preventDefault();
    setNegotiateSubmitting(true);
    setNegotiateError(null);
    try {
      const res = await api.submitLicenseInquiry(negotiateForm);
      setNegotiateSuccess(res);
    } catch (err: unknown) {
      setNegotiateError(err instanceof Error ? err.message : 'Unable to submit license inquiry');
    } finally {
      setNegotiateSubmitting(false);
    }
  }

  const activeSlide = SHOWCASE_SLIDES[slideIdx];
  const selectedRoleMeta = PORTAL_ROLES.find((r) => r.id === loginRole)!;
  const previewClasses = useMemo(() => getClassesForLevels(selectedLevels), [selectedLevels]);
  const recommendedModules = useMemo(
    () =>
      getRecommendedModulesForLevels(selectedLevels, {
        includeHostel: Boolean(optionalModules.hostel),
        overrides: optionalModules as Partial<Record<ModuleKey, boolean>>,
      }),
    [selectedLevels, optionalModules]
  );
  const openedModuleCount = useMemo(
    () => Object.values(recommendedModules).filter(Boolean).length,
    [recommendedModules]
  );

  function toggleLevel(key: EducationLevelKey) {
    setSelectedSchoolTypeId('custom');
    setSelectedLevels((prev) =>
      prev.includes(key) ? prev.filter((item) => item !== key) : [...prev, key]
    );
  }

  function applySchoolTypeProfile(profile: SchoolTypeProfile) {
    setSelectedSchoolTypeId(profile.id);
    setSelectedLevels(profile.levels);
    const rec = getRecommendedModulesForLevels(profile.levels, {
      includeHostel: Boolean(profile.includeBoardingHostel),
    });
    setOptionalModules({
      library: rec.library,
      transport: rec.transport,
      hostel: rec.hostel,
      inventory: rec.inventory,
    });
  }

  function scrollToPortal(mode: 'login' | 'register', planName?: string) {
    setAuthMode(mode);
    setAuthError(null);
    setAuthNotice(null);
    if (planName) {
      setRegForm((prev) => ({ ...prev, plan: planName }));
    }
    const el = document.getElementById('portal-access');
    el?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  }

  async function handleLoginSubmit(e: React.FormEvent) {
    e.preventDefault();
    setAuthLoading(true);
    setAuthError(null);
    setAuthNotice(null);
    try {
      const res = await api.login({
        role: loginRole,
        identifier: loginIdentifier,
        password: loginPassword,
        school_slug: loginSchoolSlug || undefined,
      });
      setAuthToken(res.token);
      onAuthSuccess(res);
    } catch (err: unknown) {
      setAuthError(err instanceof Error ? err.message : 'Unable to sign in');
    } finally {
      setAuthLoading(false);
    }
  }

  async function handleSendSignupOtp() {
    const email = regForm.email.trim();
    if (!email || !email.includes('@')) {
      setAuthError('Enter a valid School Admin Email first to send a verification OTP.');
      return;
    }
    setOtpSending(true);
    setAuthError(null);
    setAuthNotice(null);
    try {
      const res = await api.sendSignupOtp({
        email,
        school_name: regForm.school_name.trim() || undefined,
      });
      setOtpSentEmail(res.email);
      setOtpVerificationToken('');
      setOtpDemoCode(res.demo_otp_code || null);
      setAuthNotice(
        res.demo_otp_code
          ? `${res.message} (Preview OTP: ${res.demo_otp_code})`
          : res.message
      );
    } catch (err: unknown) {
      setAuthError(err instanceof Error ? err.message : 'Unable to send OTP verification code');
    } finally {
      setOtpSending(false);
    }
  }

  async function handleVerifySignupOtp() {
    const email = regForm.email.trim();
    if (!email || !otpCodeInput.trim()) {
      setAuthError('Enter the 6-digit OTP code sent to your email.');
      return;
    }
    setOtpVerifying(true);
    setAuthError(null);
    try {
      const res = await api.verifySignupOtp({
        email,
        otp_code: otpCodeInput.trim(),
      });
      setOtpVerificationToken(res.verification_token);
      setOtpDemoCode(null);
      setAuthNotice(`Email verified (${res.email}). You can now complete school creation.`);
    } catch (err: unknown) {
      setAuthError(err instanceof Error ? err.message : 'Invalid or expired OTP code');
    } finally {
      setOtpVerifying(false);
    }
  }

  async function handleRegisterSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (selectedLevels.length === 0) {
      setAuthError('Select at least one Ghana educational level offered by your school.');
      return;
    }
    setAuthLoading(true);
    setAuthError(null);
    setAuthNotice(null);
    try {
      const res = await api.registerSchool({
        ...regForm,
        educational_levels: selectedLevels,
        enabled_modules: recommendedModules,
        otp_verification_token: otpVerificationToken || undefined,
      });
      setAuthToken(res.token);
      onAuthSuccess(res);
    } catch (err: unknown) {
      setAuthError(err instanceof Error ? err.message : 'Unable to create school account');
    } finally {
      setAuthLoading(false);
    }
  }

  async function handleRequestReset(e: React.FormEvent) {
    e.preventDefault();
    setAuthLoading(true);
    setAuthError(null);
    setAuthNotice(null);
    try {
      const res = await api.requestPasswordReset({
        email: resetEmail,
        school_slug: resetSlug || undefined,
      });
      setAuthNotice(
        res.demo_reset_code
          ? `${res.message} Recovery Code: ${res.demo_reset_code}`
          : res.message
      );
      setResetStep('confirm');
    } catch (err: unknown) {
      setAuthError(err instanceof Error ? err.message : 'Unable to request password recovery');
    } finally {
      setAuthLoading(false);
    }
  }

  async function handleConfirmReset(e: React.FormEvent) {
    e.preventDefault();
    setAuthLoading(true);
    setAuthError(null);
    setAuthNotice(null);
    try {
      await api.resetPassword({
        email: resetEmail,
        reset_code: resetCode,
        new_password: resetNewPassword,
      });
      setAuthNotice('Password reset successful. You can now sign in with your new password.');
      setAuthMode('login');
      setResetStep('request');
      setResetCode('');
      setResetNewPassword('');
    } catch (err: unknown) {
      setAuthError(err instanceof Error ? err.message : 'Unable to reset password');
    } finally {
      setAuthLoading(false);
    }
  }

  async function handleDemoAccess(role: UserRole, staffType?: string, roleSlug?: string) {
    setAuthLoading(true);
    setAuthError(null);
    try {
      const res = await api.demoLogin(role, staffType, roleSlug);
      setAuthToken(res.token);
      onAuthSuccess(res);
    } catch (err: unknown) {
      setAuthError(err instanceof Error ? err.message : 'Unable to launch demo workspace');
    } finally {
      setAuthLoading(false);
    }
  }

  return (
    <div className="min-h-screen bg-[#f8faf9] text-slate-900">
      {/* Top Navigation */}
      <header className="sticky top-0 z-30 bg-white/95 backdrop-blur border-b border-slate-200">
        <div className="max-w-7xl mx-auto px-6 lg:px-8 h-16 flex items-center justify-between gap-6">
          <div className="flex items-center gap-3">
            <div className="w-8 h-8 rounded-lg bg-[#062e23] text-white flex items-center justify-center font-display font-bold text-sm">
              S
            </div>
            <div>
              <span className="font-display font-bold text-base tracking-tight text-slate-900">
                Sirbus Campus OS
              </span>
              <span className="hidden sm:inline ml-2 text-xs text-slate-500">
                Ghana Multi-School Management Platform
              </span>
            </div>
          </div>

          <nav className="hidden md:flex items-center gap-7 text-sm font-medium text-slate-600">
            <a href="#overview" className="hover:text-[#047857] transition-colors">
              Overview
            </a>
            <a href="#about" className="hover:text-[#047857] transition-colors">
              Modules &amp; Levels
            </a>
            <a href="#report-preview" className="hover:text-[#047857] transition-colors">
              Terminal Reports
            </a>
            <a href="#pricing" className="hover:text-[#047857] transition-colors">
              Pricing
            </a>
          </nav>

          <div className="flex items-center gap-2.5 shrink-0">
            {activeSession && onReturnToWorkspace ? (
              <button
                type="button"
                onClick={onReturnToWorkspace}
                className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-[#047857] hover:bg-[#065f46] rounded-lg whitespace-nowrap shrink-0"
              >
                <span>Return to {activeSession.school.name}</span>
                <ArrowRight className="w-3.5 h-3.5" />
              </button>
            ) : (
              <>
                <button
                  type="button"
                  onClick={() => scrollToPortal('login')}
                  className="px-3.5 py-2 text-xs font-medium text-slate-700 hover:text-slate-900 hover:bg-slate-100 rounded-lg whitespace-nowrap shrink-0"
                >
                  Portal Sign In
                </button>
                <button
                  type="button"
                  onClick={() => scrollToPortal('register')}
                  className="px-4 py-2 text-xs font-semibold text-white bg-[#062e23] hover:bg-[#047857] rounded-lg transition-colors whitespace-nowrap shrink-0"
                >
                  Register School
                </button>
              </>
            )}
          </div>
        </div>
      </header>

      {/* Hero + Interactive Demo & Multi-Tenant Setup Card */}
      <section id="overview" className="border-b border-slate-200 bg-white">
        <div className="max-w-7xl mx-auto px-6 lg:px-8 py-12 lg:py-16 grid grid-cols-1 lg:grid-cols-12 gap-10 items-start">
          <div className="lg:col-span-5 space-y-6">
            <p className="text-xs font-semibold uppercase tracking-[0.14em] text-[#047857]">
              Complete Ghanaian School Management
            </p>
            <h1 className="font-display text-4xl font-bold tracking-tight text-slate-900 leading-[1.12]">
              Tailored from Creche to JHS 3 with smart modules and clear staff roles.
            </h1>
            <p className="text-base text-slate-600 leading-relaxed">
              Choose the exact Ghana educational levels your school operates—Creche, Daycare, Nursery,
              Kindergarten, Primary (Basic 1–6), or Junior High School (JHS 1–3)—with 26 ready-to-use
              campus tools, tailored staff permissions, QR attendance, and automatic 30/70 report sheets.
            </p>

            <div className="flex flex-wrap items-center gap-3 pt-1">
              <button
                type="button"
                onClick={() => scrollToPortal('register')}
                className="inline-flex items-center gap-2 px-5 py-3 text-sm font-semibold text-white bg-[#047857] hover:bg-[#065f46] rounded-lg transition-colors whitespace-nowrap shrink-0"
              >
                <span>Register Your School</span>
                <ArrowRight className="w-4 h-4" />
              </button>
              <button
                type="button"
                onClick={() => handleDemoAccess('admin', 'Administration', 'admin')}
                disabled={authLoading}
                className="inline-flex items-center gap-2 px-5 py-3 text-sm font-medium text-slate-800 bg-slate-100 hover:bg-slate-200 rounded-lg transition-colors whitespace-nowrap shrink-0 disabled:opacity-50"
              >
                <span>Launch Live Demo Sandbox</span>
              </button>
            </div>

            {/* Instant Ghana Role Sandbox Switcher */}
            <div className="pt-5 border-t border-slate-200">
              <p className="text-xs font-semibold uppercase tracking-wider text-slate-500 mb-3">
                Instant Role-Based Sandbox Preview (Sirbus Northbridge Academy)
              </p>
              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  onClick={() => handleDemoAccess('admin', 'Administration', 'admin')}
                  disabled={authLoading}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-200 hover:border-[#047857] hover:text-[#047857] rounded-md transition-colors whitespace-nowrap"
                >
                  <ShieldCheck className="w-3.5 h-3.5" />
                  <span>School Admin</span>
                </button>
                <button
                  type="button"
                  onClick={() => handleDemoAccess('staff', 'Administration', 'headteacher')}
                  disabled={authLoading}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-200 hover:border-[#047857] hover:text-[#047857] rounded-md transition-colors whitespace-nowrap"
                >
                  <Award className="w-3.5 h-3.5" />
                  <span>Headteacher</span>
                </button>
                <button
                  type="button"
                  onClick={() => handleDemoAccess('staff', 'Teaching', 'teacher')}
                  disabled={authLoading}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-200 hover:border-[#047857] hover:text-[#047857] rounded-md transition-colors whitespace-nowrap"
                >
                  <GraduationCap className="w-3.5 h-3.5" />
                  <span>Teacher</span>
                </button>
                <button
                  type="button"
                  onClick={() => handleDemoAccess('staff', 'Non-Teaching', 'accountant')}
                  disabled={authLoading}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-200 hover:border-[#047857] hover:text-[#047857] rounded-md transition-colors whitespace-nowrap"
                >
                  <CreditCard className="w-3.5 h-3.5" />
                  <span>Accountant</span>
                </button>
                <button
                  type="button"
                  onClick={() => handleDemoAccess('staff', 'Non-Teaching', 'librarian')}
                  disabled={authLoading}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-200 hover:border-[#047857] hover:text-[#047857] rounded-md transition-colors whitespace-nowrap"
                >
                  <BookOpen className="w-3.5 h-3.5" />
                  <span>Librarian</span>
                </button>
                <button
                  type="button"
                  onClick={() => handleDemoAccess('student', 'Student', 'student')}
                  disabled={authLoading}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-200 hover:border-[#047857] hover:text-[#047857] rounded-md transition-colors whitespace-nowrap"
                >
                  <UserCheck className="w-3.5 h-3.5" />
                  <span>Student</span>
                </button>
                <button
                  type="button"
                  onClick={() => handleDemoAccess('parent', 'Parent', 'parent')}
                  disabled={authLoading}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-200 hover:border-[#047857] hover:text-[#047857] rounded-md transition-colors whitespace-nowrap"
                >
                  <Users className="w-3.5 h-3.5" />
                  <span>Parent (Multi-Child)</span>
                </button>
              </div>
            </div>
          </div>

          {/* Portal Auth / School Registration & Ghana Level Configuration Box */}
          <div id="portal-access" className="lg:col-span-7">
            <div className="bg-white border border-slate-200 rounded-xl shadow-sm overflow-hidden">
              <div className="bg-[#062e23] px-6 py-4 flex items-center justify-between gap-4">
                <div>
                  <h2 className="font-display text-base font-semibold text-white">
                    {authMode === 'login'
                      ? 'School Portal Sign In'
                      : authMode === 'register'
                      ? 'Register School & Select Educational Levels'
                      : 'Password Recovery'}
                  </h2>
                  <p className="text-xs text-emerald-200/80 mt-0.5">
                    {authMode === 'login'
                      ? 'Sign in with email or school portal ID'
                      : authMode === 'register'
                      ? 'Configure Ghana school levels, classes, and curriculum subjects automatically'
                      : 'Request a recovery verification token to reset your account password'}
                  </p>
                </div>
                <div className="flex items-center gap-1 p-1 bg-[#0b3e30] rounded-lg shrink-0">
                  <button
                    type="button"
                    onClick={() => {
                      setAuthMode('login');
                      setAuthError(null);
                      setAuthNotice(null);
                    }}
                    className={`px-3 py-1 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                      authMode === 'login' ? 'bg-[#059669] text-white' : 'text-emerald-100 hover:text-white'
                    }`}
                  >
                    Sign In
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setAuthMode('register');
                      setAuthError(null);
                      setAuthNotice(null);
                    }}
                    className={`px-3 py-1 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                      authMode === 'register' ? 'bg-[#059669] text-white' : 'text-emerald-100 hover:text-white'
                    }`}
                  >
                    New School
                  </button>
                </div>
              </div>

              <div className="p-6">
                {authError && (
                  <div className="mb-4 bg-red-50 border border-red-200 text-red-800 text-xs px-3.5 py-2.5 rounded-lg">
                    {authError}
                  </div>
                )}
                {authNotice && (
                  <div className="mb-4 bg-emerald-50 border border-emerald-200 text-emerald-900 text-xs px-3.5 py-2.5 rounded-lg">
                    {authNotice}
                  </div>
                )}

                {authMode === 'login' && (
                  <form onSubmit={handleLoginSubmit} className="space-y-4">
                    <div>
                      <label className="block text-xs font-semibold uppercase tracking-wider text-slate-500 mb-2">
                        Portal Role
                      </label>
                      <div className="grid grid-cols-2 sm:grid-cols-4 gap-1.5 p-1 bg-slate-100 rounded-lg">
                        {PORTAL_ROLES.map((r) => (
                          <button
                            key={r.id}
                            type="button"
                            onClick={() => setLoginRole(r.id)}
                            className={`px-2.5 py-2 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                              loginRole === r.id
                                ? 'bg-white text-[#062e23] shadow-xs font-semibold'
                                : 'text-slate-600 hover:text-slate-900'
                            }`}
                          >
                            {r.label}
                          </button>
                        ))}
                      </div>
                      <p className="mt-2 text-xs text-slate-500">{selectedRoleMeta.hint}</p>
                    </div>

                    <div>
                      <label className="block text-xs font-medium text-slate-700 mb-1">
                        Email or Portal ID
                      </label>
                      <input
                        required
                        type="text"
                        value={loginIdentifier}
                        onChange={(e) => setLoginIdentifier(e.target.value)}
                        placeholder={selectedRoleMeta.placeholder}
                        className="w-full px-3.5 py-2.5 text-sm border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#047857]"
                      />
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                      <div>
                        <div className="flex items-center justify-between mb-1">
                          <label className="block text-xs font-medium text-slate-700">Password</label>
                          <button
                            type="button"
                            onClick={() => {
                              setAuthMode('reset');
                              setAuthError(null);
                              setAuthNotice(null);
                            }}
                            className="text-[11px] font-medium text-[#047857] hover:underline"
                          >
                            Forgot password?
                          </button>
                        </div>
                        <input
                          required
                          type="password"
                          value={loginPassword}
                          onChange={(e) => setLoginPassword(e.target.value)}
                          placeholder="Enter password"
                          className="w-full px-3.5 py-2.5 text-sm border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#047857]"
                        />
                      </div>
                      <div>
                        <label className="block text-xs font-medium text-slate-700 mb-1">
                          School Code / Slug (Optional)
                        </label>
                        <input
                          type="text"
                          value={loginSchoolSlug}
                          onChange={(e) => setLoginSchoolSlug(e.target.value)}
                          placeholder="e.g. sirbus-northbridge"
                          className="w-full px-3.5 py-2.5 text-sm font-mono border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#047857]"
                        />
                      </div>
                    </div>

                    <button
                      type="submit"
                      disabled={authLoading}
                      className="w-full py-2.5 px-4 text-sm font-semibold text-white bg-[#047857] hover:bg-[#065f46] rounded-lg transition-colors flex items-center justify-center gap-2 disabled:opacity-50"
                    >
                      <Lock className="w-4 h-4" />
                      <span>{authLoading ? 'Signing In...' : `Sign In as ${selectedRoleMeta.label}`}</span>
                    </button>
                  </form>
                )}

                {authMode === 'reset' && (
                  <div className="space-y-4">
                    {resetStep === 'request' ? (
                      <form onSubmit={handleRequestReset} className="space-y-4">
                        <div>
                          <label className="block text-xs font-medium text-slate-700 mb-1">
                            Registered Account Email *
                          </label>
                          <input
                            required
                            type="email"
                            value={resetEmail}
                            onChange={(e) => setResetEmail(e.target.value)}
                            placeholder="user@yourschool.edu"
                            className="w-full px-3.5 py-2.5 text-sm border border-slate-200 rounded-lg"
                          />
                        </div>
                        <div>
                          <label className="block text-xs font-medium text-slate-700 mb-1">
                            School Slug (Optional)
                          </label>
                          <input
                            type="text"
                            value={resetSlug}
                            onChange={(e) => setResetSlug(e.target.value)}
                            placeholder="e.g. sirbus-northbridge"
                            className="w-full px-3.5 py-2.5 text-sm font-mono border border-slate-200 rounded-lg"
                          />
                        </div>
                        <div className="flex items-center justify-between gap-3">
                          <button
                            type="button"
                            onClick={() => setAuthMode('login')}
                            className="text-xs font-medium text-slate-600 hover:text-slate-900"
                          >
                            Back to Sign In
                          </button>
                          <button
                            type="submit"
                            disabled={authLoading}
                            className="inline-flex items-center gap-1.5 px-4 py-2.5 text-xs font-semibold text-white bg-[#047857] hover:bg-[#065f46] rounded-lg"
                          >
                            <KeyRound className="w-3.5 h-3.5" />
                            <span>{authLoading ? 'Sending...' : 'Request Reset Code'}</span>
                          </button>
                        </div>
                      </form>
                    ) : (
                      <form onSubmit={handleConfirmReset} className="space-y-4">
                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                          <div>
                            <label className="block text-xs font-medium text-slate-700 mb-1">
                              Recovery Code *
                            </label>
                            <input
                              required
                              type="text"
                              value={resetCode}
                              onChange={(e) => setResetCode(e.target.value)}
                              placeholder="8-char verification code"
                              className="w-full px-3.5 py-2 text-sm font-mono uppercase border border-slate-200 rounded-lg"
                            />
                          </div>
                          <div>
                            <label className="block text-xs font-medium text-slate-700 mb-1">
                              New Password (min 6 chars) *
                            </label>
                            <input
                              required
                              minLength={6}
                              type="password"
                              value={resetNewPassword}
                              onChange={(e) => setResetNewPassword(e.target.value)}
                              placeholder="New password"
                              className="w-full px-3.5 py-2 text-sm border border-slate-200 rounded-lg"
                            />
                          </div>
                        </div>
                        <div className="flex items-center justify-between gap-3">
                          <button
                            type="button"
                            onClick={() => setResetStep('request')}
                            className="text-xs font-medium text-slate-600 hover:text-slate-900"
                          >
                            Request Another Code
                          </button>
                          <button
                            type="submit"
                            disabled={authLoading}
                            className="px-4 py-2.5 text-xs font-semibold text-white bg-[#047857] hover:bg-[#065f46] rounded-lg"
                          >
                            {authLoading ? 'Updating...' : 'Set New Password'}
                          </button>
                        </div>
                      </form>
                    )}
                  </div>
                )}

                {authMode === 'register' && (
                  <form onSubmit={handleRegisterSubmit} className="space-y-5">
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                      <div className="sm:col-span-2">
                        <label className="block text-xs font-medium text-slate-700 mb-1">
                          School Name *
                        </label>
                        <input
                          required
                          type="text"
                          value={regForm.school_name}
                          onChange={(e) => setRegForm({ ...regForm, school_name: e.target.value })}
                          placeholder="e.g. Golden Star Montessori & JHS"
                          className="w-full px-3.5 py-2 text-sm border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#047857]"
                        />
                      </div>
                      <div>
                        <label className="block text-xs font-medium text-slate-700 mb-1">
                          Education District / Metro
                        </label>
                        <input
                          type="text"
                          value={regForm.district}
                          onChange={(e) => setRegForm({ ...regForm, district: e.target.value })}
                          placeholder="e.g. Kumasi Metro Directorate"
                          className="w-full px-3.5 py-2 text-sm border border-slate-200 rounded-lg"
                        />
                      </div>
                      <div>
                        <label className="block text-xs font-medium text-slate-700 mb-1">
                          School Phone
                        </label>
                        <input
                          type="text"
                          value={regForm.phone}
                          onChange={(e) => setRegForm({ ...regForm, phone: e.target.value })}
                          placeholder="024 555 0199"
                          className="w-full px-3.5 py-2 text-sm font-mono border border-slate-200 rounded-lg"
                        />
                      </div>
                      <div>
                        <label className="block text-xs font-medium text-slate-700 mb-1">
                          Administrator Full Name *
                        </label>
                        <input
                          required
                          type="text"
                          value={regForm.full_name}
                          onChange={(e) => setRegForm({ ...regForm, full_name: e.target.value })}
                          placeholder="Mr. Samuel Mensah"
                          className="w-full px-3.5 py-2 text-sm border border-slate-200 rounded-lg"
                        />
                      </div>
                      <div>
                        <label className="block text-xs font-medium text-slate-700 mb-1">
                          Subscription / License Edition
                        </label>
                        <select
                          value={regForm.plan}
                          onChange={(e) => setRegForm({ ...regForm, plan: e.target.value })}
                          className="w-full px-3.5 py-2 text-sm bg-white border border-slate-200 rounded-lg"
                        >
                          <option value="30-Day Trial">30-Day Free Trial (Full Access)</option>
                          <option value="Starter">Starter ($0 / up to 150 students)</option>
                          <option value="Growth">Growth ($49/term · Most Popular)</option>
                          <option value="Enterprise">Enterprise (Multi-Campus Quote)</option>
                          <option value="One-Time Lifetime">One-Time Lifetime License</option>
                        </select>
                      </div>
                      <div>
                        <label className="block text-xs font-medium text-slate-700 mb-1">
                          School Admin Email *
                        </label>
                        <div className="flex gap-1.5">
                          <input
                            required
                            type="email"
                            value={regForm.email}
                            onChange={(e) => {
                              setRegForm({ ...regForm, email: e.target.value });
                              setOtpVerificationToken('');
                              setOtpSentEmail('');
                              setOtpDemoCode(null);
                            }}
                            placeholder="admin@yourschool.edu.gh"
                            className="flex-1 min-w-0 px-3.5 py-2 text-sm border border-slate-200 rounded-lg"
                          />
                          <button
                            type="button"
                            onClick={handleSendSignupOtp}
                            disabled={otpSending || !regForm.email.trim()}
                            className="px-3 py-2 text-xs font-semibold text-[#047857] bg-emerald-50 border border-emerald-200 hover:bg-emerald-100 rounded-lg whitespace-nowrap shrink-0 disabled:opacity-50"
                          >
                            {otpSending ? 'Sending...' : otpSentEmail ? 'Resend OTP' : 'Send OTP'}
                          </button>
                        </div>
                      </div>
                      <div>
                        <label className="block text-xs font-medium text-slate-700 mb-1">
                          Admin Password (min 6 chars) *
                        </label>
                        <input
                          required
                          minLength={6}
                          type="password"
                          value={regForm.password}
                          onChange={(e) => setRegForm({ ...regForm, password: e.target.value })}
                          placeholder="Create secure password"
                          className="w-full px-3.5 py-2 text-sm border border-slate-200 rounded-lg"
                        />
                      </div>

                      {(otpSentEmail || otpVerificationToken) && (
                        <div className="sm:col-span-2 p-3 bg-slate-50 border border-slate-200 rounded-lg space-y-2">
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-800">
                              <MailCheck className="w-4 h-4 text-[#047857]" />
                              <span>
                                {otpVerificationToken
                                  ? `Email verified (${regForm.email})`
                                  : `Enter 6-digit OTP sent to ${otpSentEmail}`}
                              </span>
                            </span>
                            {otpDemoCode && !otpVerificationToken && (
                              <span className="font-mono text-[11px] px-2 py-0.5 bg-amber-50 border border-amber-200 text-amber-800 rounded">
                                Demo OTP: {otpDemoCode}
                              </span>
                            )}
                          </div>
                          {!otpVerificationToken && (
                            <div className="flex flex-wrap items-center gap-2">
                              <input
                                type="text"
                                inputMode="numeric"
                                maxLength={6}
                                value={otpCodeInput}
                                onChange={(e) => setOtpCodeInput(e.target.value.replace(/\D/g, '').slice(0, 6))}
                                placeholder="6-digit OTP code"
                                className="w-40 px-3 py-1.5 text-sm font-mono tracking-widest border border-slate-200 bg-white rounded-lg"
                              />
                              <button
                                type="button"
                                onClick={handleVerifySignupOtp}
                                disabled={otpVerifying || otpCodeInput.length < 6}
                                className="px-3.5 py-1.5 text-xs font-semibold text-white bg-[#047857] hover:bg-[#065f46] rounded-lg disabled:opacity-50"
                              >
                                {otpVerifying ? 'Verifying...' : 'Verify OTP'}
                              </button>
                            </div>
                          )}
                        </div>
                      )}
                    </div>

                    {/* School Type Profile Selector -> Auto-Opens Matching Modules */}
                    <div className="border-t border-slate-200 pt-4 space-y-3">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <label className="text-xs font-semibold uppercase tracking-wider text-slate-700">
                          School Type (Auto-Opens Matching Modules) *
                        </label>
                        <span className="text-[11px] font-mono text-[#047857] font-semibold">
                          {openedModuleCount}/26 modules auto-opened
                        </span>
                      </div>

                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                        {SCHOOL_TYPE_PROFILES.map((profile) => {
                          const active = selectedSchoolTypeId === profile.id;
                          return (
                            <button
                              key={profile.id}
                              type="button"
                              onClick={() => applySchoolTypeProfile(profile)}
                              className={`text-left p-2.5 rounded-lg border transition-colors ${
                                active
                                  ? 'border-[#047857] bg-[#eef7f4] shadow-2xs'
                                  : 'border-slate-200 hover:border-emerald-400 hover:bg-slate-50'
                              }`}
                            >
                              <div className="flex items-center justify-between gap-1.5">
                                <span className="text-xs font-semibold text-slate-900">{profile.shortLabel}</span>
                                <span className="text-[10px] font-mono text-[#047857]">
                                  {profile.levels.length} level{profile.levels.length > 1 ? 's' : ''}
                                </span>
                              </div>
                              <p className="text-[10.5px] text-slate-600 mt-0.5 line-clamp-2 leading-snug">
                                {profile.description}
                              </p>
                            </button>
                          );
                        })}
                      </div>

                      <div className="pt-1 space-y-2">
                        <label className="text-xs font-semibold uppercase tracking-wider text-slate-700 block">
                          Ghana Educational Levels Offered *
                        </label>

                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                          {GHANA_EDUCATION_LEVELS.map((lvl) => {
                            const checked = selectedLevels.includes(lvl.key);
                            return (
                              <label
                                key={lvl.key}
                                className={`flex items-start gap-2.5 p-2.5 border rounded-lg cursor-pointer transition-colors ${
                                  checked
                                    ? 'border-[#047857] bg-[#eef7f4]/60'
                                    : 'border-slate-200 hover:bg-slate-50'
                                }`}
                              >
                                <input
                                  type="checkbox"
                                  checked={checked}
                                  onChange={() => toggleLevel(lvl.key)}
                                  className="mt-0.5 accent-[#047857]"
                                />
                                <div className="min-w-0">
                                  <p className="text-xs font-semibold text-slate-900">{lvl.label}</p>
                                  <p className="text-[11px] text-slate-500 font-mono truncate">
                                    {lvl.classes.join(' · ')}
                                  </p>
                                </div>
                              </label>
                            );
                          })}
                        </div>
                      </div>

                      <div className="text-[11px] text-slate-600 space-y-0.5 bg-slate-50 border border-slate-200 rounded-lg p-2.5">
                        <p>
                          Auto-configured classes ({previewClasses.length}):{' '}
                          <span className="font-mono text-[#047857]">
                            {previewClasses.length > 0 ? previewClasses.join(', ') : 'Select at least one level'}
                          </span>
                        </p>
                        <p>
                          Academic Exams &amp; Terminal Reports:{' '}
                          <span className="font-semibold text-slate-800">
                            {recommendedModules.examination_assessment
                              ? 'Opened (30/70 Grading, Exam Seating & Report Cards)'
                              : 'Hidden automatically for Early Childhood / Pre-School'}
                          </span>
                        </p>
                      </div>
                    </div>

                    {/* Optional Campus Modules */}
                    <div className="border-t border-slate-200 pt-3.5">
                      <p className="text-xs font-semibold text-slate-700 mb-2">
                        Optional Campus Modules (Editable anytime in Settings)
                      </p>
                      <div className="grid grid-cols-2 gap-2">
                        {OPTIONAL_CAMPUS_MODULES.map((mod) => (
                          <label
                            key={mod.key}
                            className="flex items-center gap-2 text-xs text-slate-700 cursor-pointer"
                          >
                            <input
                              type="checkbox"
                              checked={Boolean(optionalModules[mod.key])}
                              onChange={(e) =>
                                setOptionalModules((prev) => ({ ...prev, [mod.key]: e.target.checked }))
                              }
                              className="accent-[#047857]"
                            />
                            <span>{mod.label}</span>
                          </label>
                        ))}
                      </div>
                    </div>

                    <button
                      type="submit"
                      disabled={authLoading}
                      className="w-full py-2.5 px-4 text-sm font-semibold text-white bg-[#047857] hover:bg-[#065f46] rounded-lg transition-colors flex items-center justify-center gap-2 disabled:opacity-50"
                    >
                      <Building2 className="w-4 h-4" />
                      <span>
                        {authLoading
                          ? 'Provisioning Levels & Modules...'
                          : 'Create School Workspace'}
                      </span>
                    </button>
                  </form>
                )}
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* FL Studio–Inspired Visual Campus Tour Slideshow */}
      <section className="border-b border-slate-800 bg-[#0b1714] text-white py-14 lg:py-16">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 space-y-8">
          <div className="flex flex-col md:flex-row md:items-end justify-between gap-4">
            <div className="max-w-2xl">
              <p className="text-xs font-semibold uppercase tracking-[0.16em] text-emerald-400">
                Complete Campus Experience · Visual Tour
              </p>
              <h2 className="mt-2 font-display text-2xl sm:text-3xl font-bold tracking-tight text-white">
                Built as one friendly school hub — try 30 days free or choose a plan that fits your campus.
              </h2>
            </div>

            <div className="flex items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={() => setSlideshowPlaying((p) => !p)}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-emerald-100 bg-white/10 hover:bg-white/15 border border-white/15 rounded-lg"
              >
                {slideshowPlaying ? <Pause className="w-3.5 h-3.5" /> : <Play className="w-3.5 h-3.5" />}
                <span>{slideshowPlaying ? 'Pause Tour' : 'Play Tour'}</span>
              </button>
              <button
                type="button"
                aria-label="Previous feature slide"
                onClick={() => setSlideIdx((prev) => (prev - 1 + SHOWCASE_SLIDES.length) % SHOWCASE_SLIDES.length)}
                className="p-2 text-white bg-white/10 hover:bg-white/20 border border-white/15 rounded-lg"
              >
                <ChevronLeft className="w-4 h-4" />
              </button>
              <button
                type="button"
                aria-label="Next feature slide"
                onClick={() => setSlideIdx((prev) => (prev + 1) % SHOWCASE_SLIDES.length)}
                className="p-2 text-white bg-white/10 hover:bg-white/20 border border-white/15 rounded-lg"
              >
                <ChevronRight className="w-4 h-4" />
              </button>
            </div>
          </div>

          {/* Slide selector bar without scrollbar */}
          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-2">
            {SHOWCASE_SLIDES.map((s, idx) => {
              const active = idx === slideIdx;
              return (
                <button
                  key={s.id}
                  type="button"
                  onClick={() => setSlideIdx(idx)}
                  className={`px-3 py-2.5 rounded-lg text-xs font-semibold whitespace-nowrap truncate border transition-all text-left ${
                    active
                      ? 'bg-[#059669] border-emerald-400 text-white shadow-sm'
                      : 'bg-white/5 border-white/10 text-emerald-100/80 hover:bg-white/10 hover:text-white'
                  }`}
                >
                  {s.shortTab}
                </button>
              );
            })}
          </div>

          {/* Active Slide Studio Card */}
          <div
            onMouseEnter={() => setSlideshowPlaying(false)}
            onMouseLeave={() => setSlideshowPlaying(true)}
            className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-center bg-gradient-to-br from-[#0f241f] to-[#08120f] border border-emerald-900/70 rounded-2xl p-6 lg:p-8 shadow-xl"
          >
            <div key={`text-${activeSlide.id}`} className="lg:col-span-5 space-y-5 animate-slide-fade">
              <span className="inline-flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-amber-300">
                <Sparkles className="w-3.5 h-3.5" />
                <span>{activeSlide.title}</span>
              </span>
              <h3 className="font-display text-2xl sm:text-3xl font-bold text-white leading-tight">
                {activeSlide.headline}
              </h3>
              <p className="text-sm text-emerald-100/85 leading-relaxed">{activeSlide.summary}</p>
              <div className="flex flex-wrap gap-2">
                {activeSlide.highlights.map((h) => (
                  <span
                    key={h}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium bg-emerald-950/80 border border-emerald-700/60 text-emerald-100 rounded-lg"
                  >
                    <CheckCircle2 className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
                    <span>{h}</span>
                  </span>
                ))}
              </div>
              <div className="pt-2 flex flex-wrap items-center gap-3">
                <button
                  type="button"
                  onClick={() => scrollToPortal('register', '30-Day Trial')}
                  className="inline-flex items-center gap-2 px-4 py-2.5 text-xs font-semibold text-white bg-[#059669] hover:bg-[#047857] rounded-lg"
                >
                  <span>Start 30-Day Free Trial</span>
                  <ArrowRight className="w-3.5 h-3.5" />
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setNegotiateForm((prev) => ({ ...prev, edition: 'One-Time Lifetime' }));
                    setNegotiateSuccess(null);
                    setNegotiateError(null);
                    setNegotiateOpen(true);
                  }}
                  className="inline-flex items-center gap-2 px-4 py-2.5 text-xs font-semibold text-amber-200 bg-amber-500/15 hover:bg-amber-500/25 border border-amber-400/40 rounded-lg"
                >
                  <span>Negotiate One-Time License</span>
                </button>
              </div>
            </div>

            {/* Interactive Visual App Screen Preview */}
            <div key={`visual-${activeSlide.id}`} className="lg:col-span-7 animate-slide-fade">
              <div className="bg-white text-slate-900 border border-emerald-200/30 rounded-2xl overflow-hidden shadow-2xl">
                {/* Clean Warm School App Top Bar */}
                <div className="px-4 py-3 bg-[#062e23] text-white flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2.5">
                    <div className="w-7 h-7 rounded-lg bg-[#059669] flex items-center justify-center font-display font-bold text-xs text-white">
                      S
                    </div>
                    <div>
                      <p className="text-xs font-semibold leading-none">{activeSlide.screenName}</p>
                      <p className="text-[10px] text-emerald-200/80 mt-0.5">Sirbus Northbridge Academy</p>
                    </div>
                  </div>
                  <div className="text-[11px] font-semibold bg-white/10 px-2.5 py-1 rounded-md text-amber-200">
                    {activeSlide.metricLabel}: <span className="text-white">{activeSlide.metricValue}</span>
                  </div>
                </div>

                {/* Miniature Visual Dashboard Workspace */}
                <div className="p-4 sm:p-5 bg-[#f8faf9] space-y-4">
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                    {activeSlide.cards.map((card) => (
                      <div
                        key={card.label}
                        className={`rounded-xl p-3 border bg-white ${
                          card.accent === 'emerald'
                            ? 'border-emerald-200'
                            : card.accent === 'amber'
                            ? 'border-amber-200'
                            : 'border-sky-200'
                        }`}
                      >
                        <p className="text-[11px] font-medium text-slate-500">{card.label}</p>
                        <p
                          className={`mt-1 font-display text-base font-bold tabular-nums ${
                            card.accent === 'emerald'
                              ? 'text-[#047857]'
                              : card.accent === 'amber'
                              ? 'text-amber-700'
                              : 'text-sky-700'
                          }`}
                        >
                          {card.value}
                        </p>
                        <p className="text-[10.5px] text-slate-500 mt-0.5">{card.note}</p>
                      </div>
                    ))}
                  </div>

                  {/* Clean App Rows / Report Visual */}
                  <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
                    <div className="px-3.5 py-2 bg-slate-50 border-b border-slate-200 flex items-center justify-between text-[11px] font-semibold text-slate-600">
                      <span className="inline-flex items-center gap-1.5">
                        {activeSlide.id === 'command' && <BarChart3 className="w-3.5 h-3.5 text-[#047857]" />}
                        {activeSlide.id === 'academics' && <FileText className="w-3.5 h-3.5 text-[#047857]" />}
                        {activeSlide.id === 'qr_seating' && <QrCode className="w-3.5 h-3.5 text-[#047857]" />}
                        {activeSlide.id === 'finance' && <Receipt className="w-3.5 h-3.5 text-[#047857]" />}
                        {activeSlide.id === 'reports_import' && <FileSpreadsheet className="w-3.5 h-3.5 text-[#047857]" />}
                        {activeSlide.id === 'backup_rbac' && <DatabaseBackup className="w-3.5 h-3.5 text-[#047857]" />}
                        <span>Live Campus Preview</span>
                      </span>
                      <span className="text-[#047857]">{activeSlide.badgeText}</span>
                    </div>
                    <div className="divide-y divide-slate-100">
                      {activeSlide.previewRows.map((row, idx) => (
                        <div
                          key={idx}
                          className="px-3.5 py-2.5 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs"
                        >
                          <span className="font-semibold text-slate-900">{row.col1}</span>
                          <span className="text-slate-600">{row.col2}</span>
                          <div className="flex items-center gap-2 shrink-0">
                            <span className="font-medium text-slate-700 tabular-nums">{row.col3}</span>
                            <span className="px-2 py-0.5 rounded bg-emerald-50 text-[#047857] font-semibold text-[10.5px]">
                              {row.status}
                            </span>
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>

                  {/* Bottom slide bar */}
                  <div className="flex items-center justify-between text-[11px] text-slate-500 pt-0.5">
                    <span className="inline-flex items-center gap-1.5">
                      <Wallet className="w-3.5 h-3.5 text-[#047857]" />
                      <span>Click any tab above or wait for the automatic tour</span>
                    </span>
                    <div className="flex items-center gap-1.5">
                      {SHOWCASE_SLIDES.map((s, idx) => (
                        <button
                          key={s.id}
                          type="button"
                          aria-label={`Slide ${idx + 1}`}
                          onClick={() => setSlideIdx(idx)}
                          className={`h-1.5 rounded-full transition-all ${
                            idx === slideIdx ? 'w-5 bg-[#047857]' : 'w-1.5 bg-slate-300'
                          }`}
                        />
                      ))}
                    </div>
                  </div>
                </div>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* About & Capabilities (Numbered 01-04 Editorial Grid) */}
      <section id="about" className="max-w-7xl mx-auto px-6 lg:px-8 py-16">
        <div className="max-w-2xl mb-12">
          <p className="text-xs font-semibold uppercase tracking-[0.14em] text-[#047857]">
            Built for Ghanaian Schools
          </p>
          <h2 className="mt-2 font-display text-3xl font-bold tracking-tight text-slate-900">
            Tailored educational levels, helpful school tools, and clear staff permissions.
          </h2>
          <p className="mt-3 text-sm text-slate-600 leading-relaxed">
            Whether you operate a Creche &amp; Daycare, Nursery &amp; KG, Primary School, or full
            Basic 1–JHS 3 institution, Sirbus adapts automatically so teachers only see what their school uses.
          </p>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 border border-slate-200 bg-white rounded-xl divide-y md:divide-y-0 md:divide-x divide-slate-200">
          <div className="p-6 space-y-3 interactive-card">
            <div className="flex items-center justify-between">
              <span className="font-mono text-xs font-semibold text-[#047857]">01.</span>
              <SlidersHorizontal className="w-4 h-4 text-slate-400" />
            </div>
            <h3 className="font-display text-base font-semibold text-slate-900">
              Ghana Levels &amp; 26 Modules
            </h3>
            <p className="text-xs text-slate-600 leading-relaxed">
              Ready for Creche, Daycare, Nursery, KG 1–2, Basic 1–6, and JHS 1–3 classes and NaCCA
              subjects. Turn features on or off safely anytime.
            </p>
          </div>

          <div className="p-6 space-y-3 interactive-card">
            <div className="flex items-center justify-between">
              <span className="font-mono text-xs font-semibold text-[#047857]">02.</span>
              <ShieldCheck className="w-4 h-4 text-slate-400" />
            </div>
            <h3 className="font-display text-base font-semibold text-slate-900">
              Staff Roles &amp; Activity Book
            </h3>
            <p className="text-xs text-slate-600 leading-relaxed">
              Give Headteachers, Teachers, Accountants, Librarians, Security, and Storekeepers clear
              view, edit, approve, and print rights with an automatic activity record.
            </p>
          </div>

          <div className="p-6 space-y-3 interactive-card">
            <div className="flex items-center justify-between">
              <span className="font-mono text-xs font-semibold text-[#047857]">03.</span>
              <QrCode className="w-4 h-4 text-slate-400" />
            </div>
            <h3 className="font-display text-base font-semibold text-slate-900">
              QR IDs, Timetable &amp; 30/70 Reports
            </h3>
            <p className="text-xs text-slate-600 leading-relaxed">
              Scan student QR badges at morning roll-call, seat exam halls fairly, manage homework,
              and print ranked 30/70 Terminal Report Sheets automatically.
            </p>
          </div>

          <div className="p-6 space-y-3 interactive-card">
            <div className="flex items-center justify-between">
              <span className="font-mono text-xs font-semibold text-[#047857]">04.</span>
              <CreditCard className="w-4 h-4 text-slate-400" />
            </div>
            <h3 className="font-display text-base font-semibold text-slate-900">
              Fees, Payroll &amp; Campus Ops
            </h3>
            <p className="text-xs text-slate-600 leading-relaxed">
              Run fee structures, signed receipts, expenses, monthly staff payroll, library loans, bus
              transport, hostel beds, inventory stores, circulars, and daily backups.
            </p>
          </div>
        </div>
      </section>

      {/* Terminal Report Preview Spotlight */}
      <section id="report-preview" className="border-y border-slate-200 bg-white py-16">
        <div className="max-w-7xl mx-auto px-6 lg:px-8 grid grid-cols-1 lg:grid-cols-12 gap-10 items-center">
          <div className="lg:col-span-5 space-y-4">
            <p className="text-xs font-semibold uppercase tracking-[0.14em] text-[#047857]">
              Automated Terminal Report Sheet
            </p>
            <h2 className="font-display text-3xl font-bold tracking-tight text-slate-900">
              No manual grading calculations. Ready to print or download.
            </h2>
            <p className="text-sm text-slate-600 leading-relaxed">
              Teachers enter Class Score (30%) and Exams (70%). Sirbus computes subject positions,
              overall class position, attendance totals, remarks, and signatures—branded with your
              school name, district, and student photo.
            </p>
            <ul className="space-y-2.5 pt-2 text-sm text-slate-700">
              <li className="flex items-center gap-2">
                <CalendarCheck className="w-4 h-4 text-[#047857] shrink-0" />
                <span>Automatic attendance count (Attended out of Total sessions)</span>
              </li>
              <li className="flex items-center gap-2">
                <Award className="w-4 h-4 text-[#047857] shrink-0" />
                <span>Standardized grading scale (80–100 Excellent down to Weak)</span>
              </li>
              <li className="flex items-center gap-2">
                <Users className="w-4 h-4 text-[#047857] shrink-0" />
                <span>Multi-child Parent portal access for every registered ward</span>
              </li>
            </ul>
          </div>

          <div className="lg:col-span-7">
            <div className="border border-slate-200 rounded-lg overflow-hidden shadow-xs bg-white text-xs">
              <div className="bg-[#eef7f4] px-5 py-4 flex items-center justify-between gap-4 border-b border-emerald-100">
                <div className="w-11 h-11 rounded-full border-2 border-[#047857] bg-white flex items-center justify-center font-display font-bold text-[#047857]">
                  SNA
                </div>
                <div className="text-center">
                  <p className="font-display font-bold text-sm text-[#047857] uppercase tracking-wide">
                    SIRBUS NORTHBRIDGE ACADEMY
                  </p>
                  <p className="text-[11px] font-semibold text-slate-700">ACCRA METRO EDUCATION DIRECTORATE</p>
                  <p className="text-[10px] text-slate-500 font-mono">0546541122</p>
                </div>
                <div className="w-11 h-11 rounded border border-emerald-200 bg-white flex items-center justify-center font-semibold text-[#047857]">
                  CON
                </div>
              </div>
              <div className="bg-[#047857] text-white text-center py-1.5 font-semibold tracking-[0.16em] text-[11px]">
                TERMINAL REPORT SHEET
              </div>
              <div className="p-4 space-y-3">
                <div className="grid grid-cols-4 gap-2 text-[11px] border-b border-slate-200 pb-2.5">
                  <div>
                    <span className="text-slate-400 block">NAME</span>
                    <span className="font-semibold text-[#047857]">Owusu Nyarko Cassandra</span>
                  </div>
                  <div>
                    <span className="text-slate-400 block">BASIC / CLASS</span>
                    <span className="font-semibold text-slate-800">Basic 4B</span>
                  </div>
                  <div>
                    <span className="text-slate-400 block">POSITION</span>
                    <span className="font-semibold font-mono text-slate-800">1st</span>
                  </div>
                  <div>
                    <span className="text-slate-400 block">TOTAL MARKS</span>
                    <span className="font-semibold font-mono text-slate-800">742.2</span>
                  </div>
                </div>
                <table className="w-full text-left border-collapse text-[11px]">
                  <thead>
                    <tr className="bg-[#047857] text-white">
                      <th className="py-1.5 px-2.5">SUBJECT</th>
                      <th className="py-1.5 px-2 text-right">CLASS 30%</th>
                      <th className="py-1.5 px-2 text-right">EXAMS 70%</th>
                      <th className="py-1.5 px-2 text-right">TOTAL 100%</th>
                      <th className="py-1.5 px-2 text-center">POS</th>
                      <th className="py-1.5 px-2.5">REMARKS</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-200">
                    <tr>
                      <td className="py-1.5 px-2.5 font-medium text-[#047857]">Mathematics</td>
                      <td className="py-1.5 px-2 text-right font-mono">29.0</td>
                      <td className="py-1.5 px-2 text-right font-mono">70.0</td>
                      <td className="py-1.5 px-2 text-right font-mono font-semibold text-[#047857]">99.0</td>
                      <td className="py-1.5 px-2 text-center font-mono">1st</td>
                      <td className="py-1.5 px-2.5 text-slate-600">Excellent</td>
                    </tr>
                    <tr>
                      <td className="py-1.5 px-2.5 font-medium text-[#047857]">Integrated Science</td>
                      <td className="py-1.5 px-2 text-right font-mono">27.0</td>
                      <td className="py-1.5 px-2 text-right font-mono">63.7</td>
                      <td className="py-1.5 px-2 text-right font-mono font-semibold text-[#047857]">90.7</td>
                      <td className="py-1.5 px-2 text-center font-mono">2nd</td>
                      <td className="py-1.5 px-2.5 text-slate-600">Excellent</td>
                    </tr>
                    <tr>
                      <td className="py-1.5 px-2.5 font-medium text-[#047857]">English Language</td>
                      <td className="py-1.5 px-2 text-right font-mono">25.0</td>
                      <td className="py-1.5 px-2 text-right font-mono">60.2</td>
                      <td className="py-1.5 px-2 text-right font-mono font-semibold text-[#047857]">85.2</td>
                      <td className="py-1.5 px-2 text-center font-mono">4th</td>
                      <td className="py-1.5 px-2.5 text-slate-600">Excellent</td>
                    </tr>
                  </tbody>
                </table>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* Licensing & Pricing Section (30-Day Trial, Starter, Growth, Enterprise & One-Time Lifetime) */}
      <section id="pricing" className="max-w-7xl mx-auto px-6 lg:px-8 py-16">
        <div className="max-w-3xl mb-12">
          <p className="text-xs font-semibold uppercase tracking-[0.14em] text-[#047857]">
            School Plans &amp; Lifetime Licensing
          </p>
          <h2 className="mt-2 font-display text-3xl font-bold tracking-tight text-slate-900">
            Start with a 30-day free trial, grow with Starter, Growth, or Enterprise, or own it for life.
          </h2>
          <p className="mt-2 text-sm text-slate-600">
            Every plan keeps your school’s student, fee, and academic records private with automatic daily backups and Ghana curriculum support.
          </p>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 xl:grid-cols-5 gap-5 items-stretch">
          {PRICING_PLANS.map((plan) => (
            <div
              key={plan.name}
              className={`bg-white rounded-xl p-5 flex flex-col justify-between border interactive-card ${
                plan.featured
                  ? 'border-[#047857] ring-1 ring-[#047857] shadow-sm'
                  : plan.highlightAmber
                  ? 'border-amber-300 ring-1 ring-amber-200 bg-gradient-to-b from-amber-50/40 to-white'
                  : 'border-slate-200'
              }`}
            >
              <div>
                <div className="flex items-start justify-between gap-2">
                  <h3 className="font-display text-base font-bold text-slate-900">{plan.name}</h3>
                  <span
                    className={`text-[10.5px] font-semibold px-2 py-0.5 rounded shrink-0 ${
                      plan.highlightAmber
                        ? 'bg-amber-100 text-amber-900'
                        : 'bg-emerald-50 text-[#047857]'
                    }`}
                  >
                    {plan.badge}
                  </span>
                </div>
                <div className="mt-4 flex items-baseline gap-1.5">
                  <span className="font-display text-2xl sm:text-3xl font-bold text-slate-900 tabular-nums">
                    {plan.price}
                  </span>
                  <span className="text-xs text-slate-500">{plan.period}</span>
                </div>
                <p className="mt-1 text-[11px] font-medium text-slate-500">{plan.capacity}</p>
                <p className="mt-3 text-xs text-slate-600 leading-relaxed">{plan.description}</p>

                <ul className="mt-4 space-y-2 border-t border-slate-200 pt-4">
                  {plan.features.map((feat) => (
                    <li key={feat} className="flex items-start gap-2 text-xs text-slate-700">
                      <Check className="w-3.5 h-3.5 text-[#047857] shrink-0 mt-0.5" />
                      <span>{feat}</span>
                    </li>
                  ))}
                </ul>
              </div>

              {plan.inquiryEdition ? (
                <button
                  type="button"
                  onClick={() => {
                    setNegotiateForm((prev) => ({
                      ...prev,
                      edition: plan.inquiryEdition || 'One-Time Lifetime',
                    }));
                    setNegotiateSuccess(null);
                    setNegotiateError(null);
                    setNegotiateOpen(true);
                  }}
                  className={`mt-6 w-full py-2.5 px-3 text-xs font-semibold rounded-lg transition-colors text-white ${
                    plan.highlightAmber ? 'bg-amber-600 hover:bg-amber-700' : 'bg-slate-900 hover:bg-slate-800'
                  }`}
                >
                  {plan.ctaLabel}
                </button>
              ) : (
                <button
                  type="button"
                  onClick={() => scrollToPortal('register', plan.name)}
                  className={`mt-6 w-full py-2.5 px-3 text-xs font-semibold rounded-lg transition-colors ${
                    plan.featured
                      ? 'bg-[#047857] hover:bg-[#065f46] text-white'
                      : 'bg-slate-900 hover:bg-slate-800 text-white'
                  }`}
                >
                  {plan.ctaLabel}
                </button>
              )}
            </div>
          ))}
        </div>
      </section>

      <footer className="border-t border-slate-200 bg-white py-8">
        <div className="max-w-7xl mx-auto px-6 lg:px-8 flex flex-col sm:flex-row items-center justify-between gap-4 text-xs text-slate-500">
          <span>Sirbus Campus OS · Ghana Multi-School Management System</span>
          <div className="flex flex-wrap items-center gap-4">
            <span>Creche · Daycare · Nursery · KG 1–2 · Basic 1–6 · JHS 1–3</span>
            <button
              type="button"
              onClick={() => {
                setShowAgreementDetails(true);
                setConsentOpen(true);
              }}
              className="text-[#047857] font-semibold hover:underline"
            >
              Cookies, Cache &amp; Software Agreement
              {consentChoice ? ' (Saved)' : ''}
            </button>
          </div>
        </div>
      </footer>

      {/* ENTERPRISE / ONE-TIME LIFETIME LICENSE INQUIRY MODAL */}
      {negotiateOpen && (
        <div
          role="dialog"
          aria-modal="true"
          className="fixed inset-0 z-50 bg-slate-900/60 backdrop-blur-xs flex items-center justify-center p-4"
        >
          <div className="bg-white rounded-2xl border border-slate-200 shadow-2xl w-full max-w-xl max-h-[90vh] overflow-y-auto app-scroll animate-modal-enter">
            <div className="px-6 py-4 bg-[#062e23] text-white flex items-center justify-between gap-3">
              <div>
                <h3 className="font-display text-base font-bold">
                  {negotiateForm.edition === 'Enterprise'
                    ? 'Request Multi-Campus Enterprise Quote'
                    : 'Contact & Negotiate One-Time Lifetime License'}
                </h3>
                <p className="text-xs text-emerald-200 mt-0.5">
                  {negotiateForm.edition === 'Enterprise'
                    ? 'Custom multi-campus licensing, dedicated migration & onboarding support.'
                    : 'Own a lifetime school license tailored to your student capacity and campus setup.'}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setNegotiateOpen(false)}
                className="p-1.5 rounded-lg text-emerald-200 hover:text-white hover:bg-white/10"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-6">
              {negotiateSuccess ? (
                <div className="space-y-4 text-center py-4">
                  <CheckCircle2 className="w-10 h-10 text-[#047857] mx-auto" />
                  <h4 className="font-display text-lg font-bold text-slate-900">
                    Licensing Request Logged ({negotiateSuccess.ticket_code})
                  </h4>
                  <p className="text-sm text-slate-600">{negotiateSuccess.message}</p>
                  <button
                    type="button"
                    onClick={() => setNegotiateOpen(false)}
                    className="px-5 py-2.5 text-xs font-semibold text-white bg-[#047857] hover:bg-[#065f46] rounded-lg"
                  >
                    Return to Overview
                  </button>
                </div>
              ) : (
                <form onSubmit={handleSubmitNegotiation} className="space-y-4">
                  {negotiateError && (
                    <div className="p-3 rounded-lg bg-red-50 border border-red-200 text-xs text-red-800">
                      {negotiateError}
                    </div>
                  )}
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                    <div className="sm:col-span-2">
                      <label className="block text-xs font-medium text-slate-700 mb-1">School / Institution Name *</label>
                      <input
                        required
                        type="text"
                        value={negotiateForm.school_name}
                        onChange={(e) => setNegotiateForm({ ...negotiateForm, school_name: e.target.value })}
                        placeholder="e.g. St. Theresa Academy"
                        className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-medium text-slate-700 mb-1">Contact Person *</label>
                      <input
                        required
                        type="text"
                        value={negotiateForm.contact_name}
                        onChange={(e) => setNegotiateForm({ ...negotiateForm, contact_name: e.target.value })}
                        placeholder="Proprietor / Principal"
                        className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-medium text-slate-700 mb-1">Phone / WhatsApp *</label>
                      <input
                        required
                        type="text"
                        value={negotiateForm.phone}
                        onChange={(e) => setNegotiateForm({ ...negotiateForm, phone: e.target.value })}
                        placeholder="+233 24 000 0000"
                        className="w-full px-3 py-2 text-sm font-mono border border-slate-200 rounded-lg"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-medium text-slate-700 mb-1">Official Email *</label>
                      <input
                        required
                        type="email"
                        value={negotiateForm.email}
                        onChange={(e) => setNegotiateForm({ ...negotiateForm, email: e.target.value })}
                        placeholder="director@school.edu"
                        className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-medium text-slate-700 mb-1">Student Capacity</label>
                      <select
                        value={negotiateForm.student_count}
                        onChange={(e) => setNegotiateForm({ ...negotiateForm, student_count: e.target.value })}
                        className="w-full px-3 py-2 text-sm bg-white border border-slate-200 rounded-lg"
                      >
                        <option value="Under 250 students">Under 250 students</option>
                        <option value="250 - 800 students">250 - 800 students</option>
                        <option value="800 - 2,000 students">800 - 2,000 students</option>
                        <option value="2,000+ / Multi-Campus">2,000+ / Multi-Campus</option>
                      </select>
                    </div>
                    <div className="sm:col-span-2">
                      <label className="block text-xs font-medium text-slate-700 mb-1">Preferred Contact Channel</label>
                      <div className="flex flex-wrap gap-2">
                        {(['WhatsApp', 'Phone Call', 'Email'] as const).map((ch) => (
                          <button
                            key={ch}
                            type="button"
                            onClick={() => setNegotiateForm({ ...negotiateForm, preferred_channel: ch })}
                            className={`px-3 py-1.5 text-xs font-semibold rounded-lg border ${
                              negotiateForm.preferred_channel === ch
                                ? 'bg-emerald-50 border-[#047857] text-[#047857]'
                                : 'bg-white border-slate-200 text-slate-600'
                            }`}
                          >
                            {ch}
                          </button>
                        ))}
                      </div>
                    </div>
                    <div className="sm:col-span-2">
                      <label className="block text-xs font-medium text-slate-700 mb-1">
                        Deployment &amp; License Negotiation Notes
                      </label>
                      <textarea
                        rows={3}
                        value={negotiateForm.notes}
                        onChange={(e) => setNegotiateForm({ ...negotiateForm, notes: e.target.value })}
                        placeholder="Share desired one-time license budget, local server vs cloud preference, or migration needs..."
                        className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg"
                      />
                    </div>
                  </div>
                  <div className="flex items-center justify-end gap-2 pt-3 border-t border-slate-200">
                    <button
                      type="button"
                      onClick={() => setNegotiateOpen(false)}
                      className="px-4 py-2 text-xs font-medium text-slate-600 hover:bg-slate-100 rounded-lg"
                    >
                      Cancel
                    </button>
                    <button
                      type="submit"
                      disabled={negotiateSubmitting}
                      className="px-5 py-2 text-xs font-semibold text-white bg-amber-600 hover:bg-amber-700 rounded-lg disabled:opacity-50"
                    >
                      {negotiateSubmitting ? 'Submitting Request...' : 'Submit License Inquiry'}
                    </button>
                  </div>
                </form>
              )}
            </div>
          </div>
        </div>
      )}

      {/* COOKIE, LOCAL CACHE & SOFTWARE LICENSE AGREEMENT POP-UP */}
      {consentOpen && (
        <div
          role="dialog"
          aria-label="Cookies, Local Cache & Software License Notice"
          className="fixed bottom-4 inset-x-4 sm:left-auto sm:right-6 sm:max-w-lg z-50 bg-white border border-slate-200 rounded-2xl shadow-2xl p-5 space-y-3"
        >
          <div className="flex items-start justify-between gap-3">
            <div className="flex items-center gap-2.5">
              <div className="w-9 h-9 rounded-xl bg-emerald-50 border border-emerald-200 text-[#047857] flex items-center justify-center shrink-0">
                <Cookie className="w-4 h-4" />
              </div>
              <div>
                <h4 className="font-display text-sm font-bold text-slate-900">
                  Cache, Cookies &amp; Software Agreement
                </h4>
                <p className="text-[11px] text-slate-500">Sirbus Campus OS Institutional Privacy &amp; Terms</p>
              </div>
            </div>
            <button
              type="button"
              onClick={() => setConsentOpen(false)}
              aria-label="Dismiss notice"
              className="p-1 text-slate-400 hover:text-slate-700 rounded"
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          <p className="text-xs text-slate-600 leading-relaxed">
            We use essential session cookies and offline browser storage to keep your school workspace fast, remember your display preferences, and keep your school’s portal signed in safely.
          </p>

          {showAgreementDetails && (
            <div className="p-3 rounded-lg bg-slate-50 border border-slate-200 text-[11px] text-slate-600 space-y-1 max-h-36 overflow-y-auto app-scroll">
              <p>
                <strong>1. Your School Owns Its Records:</strong> Each school retains 100% ownership of all student, staff, marks, and financial records, downloadable anytime via Backup &amp; Restore.
              </p>
              <p>
                <strong>2. Essential Cache &amp; Sign-In Protection:</strong> Used strictly to keep your portal session safe, fast on mobile phones, and responsive offline.
              </p>
              <p>
                <strong>3. Flexible Licensing Options:</strong> 30-Day Free Trial, Starter, Growth, Enterprise, or One-Time Lifetime school licenses agreed directly with your institution.
              </p>
            </div>
          )}

          <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
            <button
              type="button"
              onClick={() => setShowAgreementDetails((v) => !v)}
              className="text-xs font-semibold text-[#047857] hover:underline"
            >
              {showAgreementDetails ? 'Hide Agreement' : 'Read Software Agreement'}
            </button>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => saveConsent('essential_only')}
                className="px-3 py-1.5 text-xs font-semibold text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-lg"
              >
                Essential Only
              </button>
              <button
                type="button"
                onClick={() => saveConsent('accepted_all')}
                className="px-4 py-1.5 text-xs font-semibold text-white bg-[#047857] hover:bg-[#065f46] rounded-lg"
              >
                Accept All &amp; Continue
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
