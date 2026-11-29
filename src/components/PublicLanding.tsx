import React, { useMemo, useState } from 'react';
import {
  ArrowRight,
  Award,
  BookOpen,
  Building2,
  CalendarCheck,
  Check,
  CreditCard,
  GraduationCap,
  KeyRound,
  Lock,
  MailCheck,
  QrCode,
  ShieldCheck,
  SlidersHorizontal,
  UserCheck,
  Users,
} from 'lucide-react';
import { api, setAuthToken } from '../api';
import { GHANA_EDUCATION_LEVELS, getClassesForLevels } from '../ghanaConfig';
import type { AuthUser, EducationLevelKey, ModuleKey, School, UserRole } from '../types';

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
    hint: 'Full multi-tenant school governance, levels, modules, custom RBAC, audit logs & backups.',
  },
  {
    id: 'staff',
    label: 'Staff / Non-Staff',
    placeholder: 'e.rostova@northbridge.edu or FAC-101 / STF-201',
    hint: 'Headteachers, Teachers, Accountants, Bursars, Secretaries, Librarians & Receptionists.',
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

const PRICING_PLANS = [
  {
    name: 'Starter',
    price: '$29',
    period: '/month',
    capacity: 'Up to 250 students',
    description: 'Creche through Primary & JHS setup with QR attendance and automated 30/70 report cards.',
    features: [
      'Isolated school workspace & Ghana class provisioning',
      'QR ID card badges & camera roll-call attendance',
      '30% Class / 70% Exam terminal report PDFs',
      'Admin, Staff, Student & multi-child Parent portals',
    ],
  },
  {
    name: 'Growth',
    price: '$79',
    period: '/month',
    capacity: 'Up to 1,200 students',
    featured: true,
    description: 'Full 26-module campus OS with custom RBAC, admissions, fees, payroll, library & transport.',
    features: [
      'Everything in Starter plus all 26 modular features',
      'Custom roles with 7-action permissions & user overrides',
      'Fee structures, tuition invoicing, expenses & payroll',
      'Immutable audit logs & scoped JSON database backups',
    ],
  },
  {
    name: 'District',
    price: '$199',
    period: '/month',
    capacity: 'Unlimited campuses',
    description: 'Multi-school network control for education directorates, religious trusts, and academy groups.',
    features: [
      'Strict per-school tenant data & RBAC isolation',
      'Independent level & module setups per campus',
      'Timetables, homework, hostel, transport & inventory',
      'Priority onboarding & data migration support',
    ],
  },
];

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
    plan: 'Growth',
  });
  const [otpCodeInput, setOtpCodeInput] = useState('');
  const [otpSending, setOtpSending] = useState(false);
  const [otpVerifying, setOtpVerifying] = useState(false);
  const [otpSentEmail, setOtpSentEmail] = useState('');
  const [otpVerificationToken, setOtpVerificationToken] = useState('');
  const [otpDemoCode, setOtpDemoCode] = useState<string | null>(null);

  const selectedRoleMeta = PORTAL_ROLES.find((r) => r.id === loginRole)!;
  const previewClasses = useMemo(() => getClassesForLevels(selectedLevels), [selectedLevels]);

  function toggleLevel(key: EducationLevelKey) {
    setSelectedLevels((prev) =>
      prev.includes(key) ? prev.filter((item) => item !== key) : [...prev, key]
    );
  }

  function applyLevelPreset(preset: EducationLevelKey[]) {
    setSelectedLevels(preset);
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
        enabled_modules: optionalModules,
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
              Ghana Multi-School &amp; Modular Campus OS
            </p>
            <h1 className="font-display text-4xl font-bold tracking-tight text-slate-900 leading-[1.12]">
              Tailored from Creche to JHS 3 with modular features and custom RBAC.
            </h1>
            <p className="text-base text-slate-600 leading-relaxed">
              Every school selects the exact Ghana educational levels it operates—Creche, Daycare, Nursery,
              Kindergarten, Primary (Basic 1–6), or Junior High School (JHS 1–3)—alongside 26 configurable
              modules, fine-grained role permissions, QR attendance, and automated 30/70 report sheets.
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
                          Subscription Plan
                        </label>
                        <select
                          value={regForm.plan}
                          onChange={(e) => setRegForm({ ...regForm, plan: e.target.value })}
                          className="w-full px-3.5 py-2 text-sm bg-white border border-slate-200 rounded-lg"
                        >
                          <option value="Starter">Starter ($29/mo)</option>
                          <option value="Growth">Growth ($79/mo)</option>
                          <option value="District">District ($199/mo)</option>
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

                    {/* Required Ghana Educational Levels Multi-Select */}
                    <div className="border-t border-slate-200 pt-4 space-y-2.5">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <label className="text-xs font-semibold uppercase tracking-wider text-slate-700">
                          Ghana Educational Levels Offered *
                        </label>
                        <div className="flex flex-wrap gap-1.5 text-[11px]">
                          <button
                            type="button"
                            onClick={() => applyLevelPreset(['creche', 'daycare'])}
                            className="px-2 py-0.5 border border-slate-200 rounded hover:border-[#047857] text-slate-600"
                          >
                            Creche &amp; Daycare
                          </button>
                          <button
                            type="button"
                            onClick={() => applyLevelPreset(['nursery', 'kindergarten'])}
                            className="px-2 py-0.5 border border-slate-200 rounded hover:border-[#047857] text-slate-600"
                          >
                            Nursery &amp; KG
                          </button>
                          <button
                            type="button"
                            onClick={() => applyLevelPreset(['primary', 'jhs'])}
                            className="px-2 py-0.5 border border-slate-200 rounded hover:border-[#047857] text-slate-600"
                          >
                            Primary &amp; JHS
                          </button>
                          <button
                            type="button"
                            onClick={() =>
                              applyLevelPreset(['creche', 'daycare', 'nursery', 'kindergarten', 'primary', 'jhs'])
                            }
                            className="px-2 py-0.5 border border-slate-200 rounded hover:border-[#047857] text-slate-600"
                          >
                            All Levels
                          </button>
                        </div>
                      </div>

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

                      <p className="text-[11px] text-slate-600">
                        Auto-configured classes ({previewClasses.length}):{' '}
                        <span className="font-mono text-[#047857]">
                          {previewClasses.length > 0 ? previewClasses.join(', ') : 'Select at least one level'}
                        </span>
                      </p>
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

      {/* About & Capabilities (Numbered 01-04 Editorial Grid) */}
      <section id="about" className="max-w-7xl mx-auto px-6 lg:px-8 py-16">
        <div className="max-w-2xl mb-12">
          <p className="text-xs font-semibold uppercase tracking-[0.14em] text-[#047857]">
            Built for Ghanaian Schools
          </p>
          <h2 className="mt-2 font-display text-3xl font-bold tracking-tight text-slate-900">
            Configurable educational levels, modular tools, and enterprise RBAC.
          </h2>
          <p className="mt-3 text-sm text-slate-600 leading-relaxed">
            Whether you operate a Creche &amp; Daycare, Nursery &amp; KG, Primary School, or full
            Basic 1–JHS 3 institution, Sirbus adapts automatically without exposing irrelevant classes or features.
          </p>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 border border-slate-200 bg-white rounded-xl divide-y md:divide-y-0 md:divide-x divide-slate-200">
          <div className="p-6 space-y-3">
            <div className="flex items-center justify-between">
              <span className="font-mono text-xs font-semibold text-[#047857]">01.</span>
              <SlidersHorizontal className="w-4 h-4 text-slate-400" />
            </div>
            <h3 className="font-display text-base font-semibold text-slate-900">
              Ghana Levels &amp; 26 Modules
            </h3>
            <p className="text-xs text-slate-600 leading-relaxed">
              Auto-provision Creche, Daycare, Nursery, KG 1–2, Basic 1–6, and JHS 1–3 classes and NaCCA
              subjects. Toggle modules safely without losing historical data.
            </p>
          </div>

          <div className="p-6 space-y-3">
            <div className="flex items-center justify-between">
              <span className="font-mono text-xs font-semibold text-[#047857]">02.</span>
              <ShieldCheck className="w-4 h-4 text-slate-400" />
            </div>
            <h3 className="font-display text-base font-semibold text-slate-900">
              Custom RBAC &amp; Audit Trail
            </h3>
            <p className="text-xs text-slate-600 leading-relaxed">
              Assign granular View, Create, Edit, Delete, Approve, Export, and Print permissions across
              11 roles or custom roles with per-user overrides and full audit logs.
            </p>
          </div>

          <div className="p-6 space-y-3">
            <div className="flex items-center justify-between">
              <span className="font-mono text-xs font-semibold text-[#047857]">03.</span>
              <QrCode className="w-4 h-4 text-slate-400" />
            </div>
            <h3 className="font-display text-base font-semibold text-slate-900">
              QR IDs, Timetable &amp; 30/70 Reports
            </h3>
            <p className="text-xs text-slate-600 leading-relaxed">
              Scan student QR badges on attendance roll-call, manage class timetables &amp; homework,
              and generate ranked 30/70 Terminal Report Sheets automatically.
            </p>
          </div>

          <div className="p-6 space-y-3">
            <div className="flex items-center justify-between">
              <span className="font-mono text-xs font-semibold text-[#047857]">04.</span>
              <CreditCard className="w-4 h-4 text-slate-400" />
            </div>
            <h3 className="font-display text-base font-semibold text-slate-900">
              Fees, Payroll &amp; Campus Ops
            </h3>
            <p className="text-xs text-slate-600 leading-relaxed">
              Run fee structures, receipts, expenses, monthly staff payroll, library loans, bus transport,
              hostel beds, inventory stores, circulars, and backups.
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

      {/* Pricing Section */}
      <section id="pricing" className="max-w-7xl mx-auto px-6 lg:px-8 py-16">
        <div className="max-w-2xl mb-12">
          <p className="text-xs font-semibold uppercase tracking-[0.14em] text-[#047857]">
            Transparent Multi-School Pricing
          </p>
          <h2 className="mt-2 font-display text-3xl font-bold tracking-tight text-slate-900">
            Plans built for early-years centres, primary schools, and JHS campuses.
          </h2>
          <p className="mt-2 text-sm text-slate-600">
            Every plan includes full tenant data isolation, configurable Ghana levels, and printable report cards.
          </p>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-6 items-stretch">
          {PRICING_PLANS.map((plan) => (
            <div
              key={plan.name}
              className={`bg-white rounded-xl p-6 flex flex-col justify-between border ${
                plan.featured ? 'border-[#047857] ring-1 ring-[#047857]' : 'border-slate-200'
              }`}
            >
              <div>
                <div className="flex items-center justify-between">
                  <h3 className="font-display text-lg font-bold text-slate-900">{plan.name}</h3>
                  <span className="text-xs font-mono text-[#047857] font-semibold">{plan.capacity}</span>
                </div>
                <div className="mt-4 flex items-baseline gap-1">
                  <span className="font-display text-3xl font-bold text-slate-900 tabular-nums">
                    {plan.price}
                  </span>
                  <span className="text-xs text-slate-500">{plan.period}</span>
                </div>
                <p className="mt-3 text-xs text-slate-600 leading-relaxed">{plan.description}</p>

                <ul className="mt-5 space-y-2.5 border-t border-slate-200 pt-5">
                  {plan.features.map((feat) => (
                    <li key={feat} className="flex items-start gap-2 text-xs text-slate-700">
                      <Check className="w-4 h-4 text-[#047857] shrink-0 mt-0.5" />
                      <span>{feat}</span>
                    </li>
                  ))}
                </ul>
              </div>

              <button
                type="button"
                onClick={() => scrollToPortal('register', plan.name)}
                className={`mt-6 w-full py-2.5 px-4 text-xs font-semibold rounded-lg transition-colors ${
                  plan.featured
                    ? 'bg-[#047857] hover:bg-[#065f46] text-white'
                    : 'bg-slate-900 hover:bg-slate-800 text-white'
                }`}
              >
                Create Account with {plan.name}
              </button>
            </div>
          ))}
        </div>
      </section>

      <footer className="border-t border-slate-200 bg-white py-8">
        <div className="max-w-7xl mx-auto px-6 lg:px-8 flex flex-col sm:flex-row items-center justify-between gap-4 text-xs text-slate-500">
          <span>Sirbus Campus OS · Ghana Multi-School Management System</span>
          <span>Creche · Daycare · Nursery · KG 1–2 · Basic 1–6 · JHS 1–3</span>
        </div>
      </footer>
    </div>
  );
}
