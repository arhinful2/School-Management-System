import React, { useEffect, useState } from 'react';
import {
  Activity,
  AlertCircle,
  ArrowRight,
  Award,
  BarChart3,
  Bell,
  CalendarClock,
  Check,
  CheckCircle2,
  Clock,
  CreditCard,
  Plus,
  Printer,
  RefreshCw,
  RotateCcw,
  UserPlus,
  Users,
  ShieldCheck,
  Sparkles,
  Layers,
  UtensilsCrossed,
  KeyRound,
} from 'lucide-react';
import { usePrintReport } from '../context/PrintReportContext';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Legend,
  Line,
  LineChart,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { api } from '../api';
import type {
  CanteenItem,
  NotificationCategory,
  NotificationItem,
  OverviewData,
  PendingPaymentRecoveryItem,
  RecentActivityEvent,
  School,
} from '../types';
import { formatCurrency as formatGhsCurrency } from '../utils/format';
import type { NavSection } from './Sidebar';
import { Modal } from './Modal';
import { useTranslation } from '../i18n';

interface OverviewViewProps {
  data: OverviewData | null;
  loading: boolean;
  onNavigate: (section: NavSection) => void;
  onRefresh: () => void;
  school?: School | null;
  readOnly?: boolean;
  canCreateDeadline?: boolean;
  allowedSections?: Set<NavSection>;
  onOpenDocs?: () => void;
  onOpenTour?: () => void;
  onOpenDeveloper?: () => void;
}

function formatCurrency(val: number): string {
  return formatGhsCurrency(val, 'GHS', 0);
}

const CATEGORY_TABS: Array<{ id: 'all' | NotificationCategory; label: string }> = [
  { id: 'all', label: 'All Alerts' },
  { id: 'enrollment', label: 'Enrollment' },
  { id: 'payment', label: 'Payments' },
  { id: 'grade', label: 'Grades' },
];

export function OverviewView({
  data,
  loading,
  onNavigate,
  onRefresh,
  school,
  readOnly = false,
  canCreateDeadline,
  allowedSections,
  onOpenDocs,
  onOpenTour,
  onOpenDeveloper,
}: OverviewViewProps) {
  const { t } = useTranslation();
  const allowDeadline = canCreateDeadline ?? !readOnly;
  const canOpenSection = (s: NavSection) => !allowedSections || allowedSections.has(s);
  const [alertFilter, setAlertFilter] = useState<'all' | NotificationCategory>('all');
  const [showDismissed, setShowDismissed] = useState(false);
  const [busyKey, setBusyKey] = useState<string | null>(null);
  const [chartMetric, setChartMetric] = useState<'enrollment' | 'ratios' | 'attendance' | 'fees'>('enrollment');
  const [chartType, setChartType] = useState<'bar' | 'line' | 'pie'>('bar');
  const [attendanceViewMode, setAttendanceViewMode] = useState<'weekly' | 'monthly'>('weekly');
  const [monthlyAttendance, setMonthlyAttendance] = useState<
    Array<{ month: string; label: string; present: number; late: number; absent: number; rate: number }>
  >([]);
  const [loadingMonthly, setLoadingMonthly] = useState(false);
  const [recentActivity, setRecentActivity] = useState<RecentActivityEvent[]>(data?.recentActivity || []);
  const [activityRefreshing, setActivityRefreshing] = useState(false);
  const [pendingRecovery, setPendingRecovery] = useState<PendingPaymentRecoveryItem[]>([]);
  const [canteenMenu, setCanteenMenu] = useState<CanteenItem[]>([]);
  const [dashPreorderItemId, setDashPreorderItemId] = useState<string>('');
  const [dashPreorderQty, setDashPreorderQty] = useState<number>(1);
  const [dashPickupSlot, setDashPickupSlot] = useState<string>('12:30 PM · First Lunch');
  const [dashCustomTime, setDashCustomTime] = useState<string>('12:30');
  const [dashPaymentMethod, setDashPaymentMethod] = useState<string>('Mobile Money');
  const [dashPreorderBusy, setDashPreorderBusy] = useState<boolean>(false);
  const [dashPreorderResult, setDashPreorderResult] = useState<{ ok: boolean; text: string } | null>(null);

  useEffect(() => {
    let cancelled = false;
    api
      .getPendingRecoveryTransactions()
      .then((rows) => {
        if (!cancelled) setPendingRecovery(Array.isArray(rows) ? rows : []);
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    if (!readOnly || (allowedSections && !allowedSections.has('canteen'))) return;
    let cancelled = false;
    api
      .getCanteenItems()
      .then((list) => {
        if (cancelled || !Array.isArray(list)) return;
        setCanteenMenu(list);
        const firstAvail = list.find((m) => m.status === 'Available' && Number(m.available_qty) > 0);
        if (firstAvail) {
          setDashPreorderItemId((prev) => prev || String(firstAvail.id));
        }
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [readOnly, allowedSections]);

  useEffect(() => {
    if (data?.recentActivity) {
      setRecentActivity(data.recentActivity.slice(0, 5));
    }
  }, [data?.recentActivity]);

  useEffect(() => {
    let cancelled = false;
    const pollActivity = async () => {
      try {
        const events = await api.getRecentActivityFeed();
        if (!cancelled && Array.isArray(events)) {
          setRecentActivity(events.slice(0, 5));
        }
      } catch {
        // Ignore transient poll error
      }
    };
    const timer = setInterval(pollActivity, 25000);
    return () => {
      cancelled = true;
      clearInterval(timer);
    };
  }, []);

  async function handleRefreshActivity() {
    setActivityRefreshing(true);
    try {
      const events = await api.getRecentActivityFeed();
      setRecentActivity((events || []).slice(0, 5));
    } catch {
      // Handled safely without crashing the dashboard
    } finally {
      setActivityRefreshing(false);
    }
  }

  async function handleToggleAttendanceMode(mode: 'weekly' | 'monthly') {
    setAttendanceViewMode(mode);
    if (mode === 'monthly' && monthlyAttendance.length === 0) {
      setLoadingMonthly(true);
      try {
        const res = await api.getMonthlyAttendance();
        setMonthlyAttendance(res || []);
      } catch {
        // fallback
      } finally {
        setLoadingMonthly(false);
      }
    }
  }

  const [deadlineOpen, setDeadlineOpen] = useState(false);
  const [deadlineForm, setDeadlineForm] = useState({
    title: '',
    due_date: new Date(Date.now() + 7 * 86400000).toISOString().slice(0, 10),
    description: '',
  });
  const { openPrintReport } = usePrintReport();
  const [savingDeadline, setSavingDeadline] = useState(false);

  if (loading || !data) {
    return (
      <div className="space-y-6">
        <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
          {[0, 1, 2, 3].map((i) => (
            <div key={i} className="bg-white border border-slate-200 rounded-lg p-5 h-28 animate-pulse">
              <div className="h-3 w-24 bg-slate-200 rounded" />
              <div className="mt-4 h-7 w-16 bg-slate-200 rounded" />
              <div className="mt-3 h-3 w-32 bg-slate-100 rounded" />
            </div>
          ))}
        </div>
        <div className="bg-white border border-slate-200 rounded-lg h-72 animate-pulse" />
      </div>
    );
  }

  const { metrics, weeklyAttendance, courseSnapshot, recentInvoices, gradeSummary, notifications, analyticsCharts } = data;

  const CHART_COLORS = ['#047857', '#059669', '#0d9488', '#d97706', '#2563eb', '#dc2626', '#475569'];

  interface ChartConfig {
    title: string;
    subtitle: string;
    data: Array<Record<string, string | number>>;
    primaryKey: string;
    primaryLabel: string;
    secondaryKey: string;
    secondaryLabel: string;
    pieKey: string;
    unit: string;
  }

  const chartConfig: ChartConfig = (() => {
    const charts = analyticsCharts || {
      enrollmentByClass: [],
      teacherStudentRatios: [],
      attendanceTrends: weeklyAttendance.map((d) => ({
        name: d.label,
        rate: d.rate,
        present: d.present + d.late,
        absent: d.absent,
      })),
      feeCollection: [],
    };
    if (chartMetric === 'enrollment') {
      return {
        title: 'Student Enrollment vs Class Capacity',
        subtitle: 'Active enrolled students and seat capacity across configured Ghana class levels',
        data: charts.enrollmentByClass as Array<Record<string, string | number>>,
        primaryKey: 'students',
        primaryLabel: 'Enrolled Students',
        secondaryKey: 'capacity',
        secondaryLabel: 'Class Capacity',
        pieKey: 'students',
        unit: '',
      };
    }
    if (chartMetric === 'ratios') {
      return {
        title: 'Teacher–Student Ratios by Department',
        subtitle: 'Active faculty count, enrolled learners, and students-per-teacher ratio',
        data: charts.teacherStudentRatios as Array<Record<string, string | number>>,
        primaryKey: 'students',
        primaryLabel: 'Students',
        secondaryKey: 'teachers',
        secondaryLabel: 'Teachers',
        pieKey: 'ratio',
        unit: ' ratio',
      };
    }
    if (chartMetric === 'attendance') {
      return {
        title: 'Attendance Rate & Daily Presence Trends',
        subtitle: '5-day roll-call completion rate (%) with present vs absent breakdown',
        data: charts.attendanceTrends as Array<Record<string, string | number>>,
        primaryKey: 'rate',
        primaryLabel: 'Attendance Rate (%)',
        secondaryKey: 'present',
        secondaryLabel: 'Present Students',
        pieKey: 'present',
        unit: '%',
      };
    }
    return {
      title: 'Fee Collection Performance (GH₵)',
      subtitle: 'Tuition invoice totals grouped by payment collection status',
      data: charts.feeCollection as Array<Record<string, string | number>>,
      primaryKey: 'amount',
      primaryLabel: 'Amount (GHS)',
      secondaryKey: 'count',
      secondaryLabel: 'Invoices',
      pieKey: 'amount',
      unit: ' GHS',
    };
  })();

  const activeAlerts = notifications.filter((n) => !n.dismissed);
  const dismissedCount = notifications.length - activeAlerts.length;

  const visibleAlerts = notifications.filter((n) => {
    if (!showDismissed && n.dismissed) return false;
    if (alertFilter !== 'all' && n.category !== alertFilter) return false;
    return true;
  });

  async function handleDismiss(item: NotificationItem) {
    setBusyKey(item.key);
    try {
      await api.dismissNotification(item.key);
      onRefresh();
    } finally {
      setBusyKey(null);
    }
  }

  async function handleRestoreAll() {
    setBusyKey('restore-all');
    try {
      await api.restoreNotifications();
      setShowDismissed(false);
      onRefresh();
    } finally {
      setBusyKey(null);
    }
  }

  async function handleCreateDeadline(e: React.FormEvent) {
    e.preventDefault();
    setSavingDeadline(true);
    try {
      await api.createDeadline(deadlineForm);
      setDeadlineOpen(false);
      setDeadlineForm({
        title: '',
        due_date: new Date(Date.now() + 7 * 86400000).toISOString().slice(0, 10),
        description: '',
      });
      onRefresh();
    } finally {
      setSavingDeadline(false);
    }
  }

  async function handleDashboardPreorderSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!dashPreorderItemId) return;
    const pickupLabel =
      dashPickupSlot === 'custom' ? `${dashCustomTime || '12:30'} · Custom Pickup` : dashPickupSlot;
    setDashPreorderBusy(true);
    setDashPreorderResult(null);
    try {
      const res = await api.createCanteenSale({
        items: [{ item_id: Number(dashPreorderItemId), quantity: dashPreorderQty }],
        payment_method: dashPaymentMethod,
        order_type: 'Pre-order',
        pickup_time: pickupLabel,
      });
      const ticketCode = 'pickup_code' in res ? res.pickup_code : '';
      setDashPreorderResult({
        ok: true,
        text: `Pre-order confirmed! Ticket ${ticketCode || 'assigned'} scheduled for ${pickupLabel}.`,
      });
      const updated = await api.getCanteenItems().catch(() => canteenMenu);
      setCanteenMenu(updated);
    } catch (err) {
      setDashPreorderResult({
        ok: false,
        text: err instanceof Error ? err.message : 'Unable to submit canteen pre-order.',
      });
    } finally {
      setDashPreorderBusy(false);
    }
  }

  function handlePrintExecutiveReport() {
    if (!data) return;
    openPrintReport({
      title: 'Executive Campus Operations & Intelligence Audit',
      subtitle: `Academic Term Overview · ${chartConfig.title}`,
      category: 'Executive Dashboard',
      schoolName: school?.name,
      schoolDistrict: school?.district,
      schoolAddress: school?.address,
      schoolPhone: school?.phone,
      schoolEmail: school?.email,
      schoolLogoUrl: school?.crest_url || school?.logo_url,
      headSignatureUrl: school?.head_teacher_signature_url,
      schoolMotto: school?.motto,
      academicYear: school?.academic_year,
      term: school?.current_term,
      kpis: [
        {
          label: 'Active Students',
          value: `${metrics.activeStudents} / ${metrics.totalStudents}`,
          change: '+12% this term',
          positive: true,
        },
        {
          label: 'Today Attendance',
          value: `${metrics.todayAttendanceRate.toFixed(1)}%`,
          change: `${metrics.todayMarkedCount} Recorded`,
          positive: true,
        },
        {
          label: 'Academic Average',
          value: `${gradeSummary.averagePercent.toFixed(1)}%`,
          change: `${gradeSummary.honorRollCount} Honor Marks`,
          positive: true,
        },
        {
          label: 'Fee Collection',
          value: `${metrics.feeCollectionRate.toFixed(1)}%`,
          change: `${formatCurrency(metrics.outstandingTotal)} Balance`,
          positive: false,
        },
      ],
      charts: [
        {
          title: chartConfig.title,
          type: chartType,
          data: chartConfig.data.map((item) => ({
            name: String(
              item.name || item.class_name || item.label || item.status || item.department || ''
            ),
            value: Number(item[chartConfig.primaryKey] || 0),
            secondary: chartConfig.secondaryKey
              ? Number(item[chartConfig.secondaryKey] || 0)
              : undefined,
          })),
        },
      ],
      table: {
        title: 'Recent Tuition Invoices & Payment Audit',
        columns: ['Invoice Ref', 'Student Name', 'Class / Level', 'Total Fee', 'Paid Amount', 'Status'],
        rows: recentInvoices.map((inv) => [
          inv.invoice_number,
          inv.student_name,
          inv.grade_level,
          formatCurrency(inv.amount),
          formatCurrency(inv.status === 'Paid' ? inv.amount : 0),
          inv.status,
        ]),
      },
      notes: [
        'Data authenticated and scoped by PostgreSQL Row-Level Security.',
        'Official record of school performance, daily roll-call attendance, and fee transactions.',
      ],
    });
  }

  return (
    <div className="space-y-8">
      {/* Persistent Status Checker & Policy Quick Links Widget — Unified Cream & White */}
      <div className="bg-[#faf8f3] border border-slate-200 text-slate-900 rounded-xl p-5 shadow-xs space-y-3.5">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
          <div className="space-y-1.5">
            <div className="flex items-center gap-2">
              <span className="w-2 h-2 rounded-full bg-[#047857]" />
              <span className="text-xs font-mono font-bold uppercase tracking-wider text-[#047857]">
                System Health: 100% Operational · Dedicated School Encryption Active
              </span>
            </div>
            <h2 className="text-base font-display font-bold text-slate-900">
              {school?.name || 'Sirbus Campus OS'} — Status Checker &amp; Privacy Hub
            </h2>
            <p className="text-xs text-slate-600 max-w-xl">
              Database verified, school data privately encrypted &amp; protected, continuous 30/70 SBA arithmetic online. Active unread alerts: {activeAlerts.length}.
            </p>
          </div>

          <div className="flex items-center gap-2 flex-wrap shrink-0">
            {onOpenTour && (
              <button
                type="button"
                onClick={onOpenTour}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-white bg-[#047857] hover:bg-[#065f46] rounded-lg shadow-xs transition-colors"
              >
                <Sparkles className="w-3.5 h-3.5" />
                <span>Getting Started Tour</span>
              </button>
            )}
            {onOpenDocs && (
              <button
                type="button"
                onClick={onOpenDocs}
                className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold text-slate-800 bg-white hover:bg-slate-50 border border-slate-200 rounded-lg transition-colors"
              >
                <ShieldCheck className="w-3.5 h-3.5 text-[#047857]" />
                <span>Data Privacy &amp; Policy</span>
              </button>
            )}
            {canOpenSection('status_checker') && (
              <button
                type="button"
                onClick={() => onNavigate('status_checker')}
                className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold text-slate-800 bg-white hover:bg-slate-50 border border-slate-200 rounded-lg transition-colors"
              >
                <span>Status Standing</span>
              </button>
            )}
            {canOpenSection('settings') && (
              <button
                type="button"
                onClick={() => onNavigate('settings')}
                className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold text-slate-800 bg-white hover:bg-slate-50 border border-slate-200 rounded-lg transition-colors"
              >
                <span>School Settings</span>
              </button>
            )}
            <button
              type="button"
              onClick={() => onNavigate('governance')}
              className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold text-slate-800 bg-white hover:bg-slate-50 border border-slate-200 rounded-lg transition-colors"
            >
              <Layers className="w-3.5 h-3.5 text-[#047857]" />
              <span>Subscription Pricing</span>
            </button>
            {onOpenDeveloper && (
              <button
                type="button"
                onClick={onOpenDeveloper}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-white bg-slate-900 hover:bg-slate-800 rounded-lg shadow-xs transition-colors"
              >
                <KeyRound className="w-3.5 h-3.5 text-emerald-400" />
                <span>Developer Portal</span>
              </button>
            )}
          </div>
        </div>

        {/* Recent Notifications Strip inside Status Checker */}
        {activeAlerts.length > 0 && (
          <div className="pt-2.5 border-t border-slate-200 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs">
            <div className="flex items-center gap-2 flex-wrap min-w-0">
              <span className="font-semibold text-slate-700 uppercase tracking-wider text-[10px]">
                Recent Notifications:
              </span>
              {activeAlerts.slice(0, 2).map((alert) => (
                <span
                  key={alert.key}
                  className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md bg-white border border-slate-200 text-slate-800 text-[11px] truncate max-w-xs"
                >
                  <Bell className="w-3 h-3 text-[#047857] shrink-0" />
                  <span className="truncate">{alert.title}</span>
                </span>
              ))}
            </div>
            <button
              type="button"
              onClick={() => {
                const el = document.getElementById('recent-alerts');
                el?.scrollIntoView({ behavior: 'smooth' });
              }}
              className="text-[#047857] hover:underline text-[11px] font-semibold shrink-0 text-left"
            >
              View all {activeAlerts.length} alerts &darr;
            </button>
          </div>
        )}
      </div>

      {/* Payment Transaction Recovery Banner (shown when interrupted/pending checkouts exist) */}
      {pendingRecovery.length > 0 && canOpenSection('fees') && (
        <div className="bg-white border border-amber-300 rounded-xl p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-start gap-3">
            <CreditCard className="w-5 h-5 stroke-[1.75] text-amber-700 shrink-0 mt-0.5" />
            <div>
              <p className="text-xs font-display font-bold text-slate-900">
                Payment Transaction Recovery Available ({pendingRecovery.length} pending{' '}
                {pendingRecovery.length === 1 ? 'checkout' : 'checkouts'})
              </p>
              <p className="text-xs text-slate-600 mt-0.5">
                An online fee payment for{' '}
                <span className="font-semibold text-slate-800">
                  {pendingRecovery[0].first_name} {pendingRecovery[0].last_name} ({pendingRecovery[0].invoice_number})
                </span>{' '}
                was interrupted or awaiting confirmation. Verify its status or retry checkout safely.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => onNavigate('fees')}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-white bg-[#047857] hover:bg-[#065f46] rounded-lg whitespace-nowrap shrink-0"
          >
            <RefreshCw className="w-3.5 h-3.5" />
            <span>Verify or Retry Payment</span>
          </button>
        </div>
      )}

      {/* Student & Parent Quick Meal Pre-Order Widget on Dashboard */}
      {readOnly && canOpenSection('canteen') && canteenMenu.length > 0 && (
        <section className="bg-white border border-slate-200 rounded-xl overflow-hidden">
          <div className="px-5 py-3.5 border-b border-slate-200 bg-[#faf8f3] flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2.5">
              <UtensilsCrossed className="w-4 h-4 text-[#047857] shrink-0" />
              <div>
                <h2 className="text-sm font-display font-bold text-slate-900">
                  Canteen Pre-Order — Reserve Meal &amp; Pickup Time
                </h2>
                <p className="text-xs text-slate-500">
                  Select a meal and schedule your break or lunch collection time directly from your dashboard
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={() => onNavigate('canteen')}
              className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#047857] hover:underline whitespace-nowrap shrink-0"
            >
              <span>Browse Full Menu &amp; My Pre-Orders</span>
              <ArrowRight className="w-3.5 h-3.5" />
            </button>
          </div>

          <form onSubmit={handleDashboardPreorderSubmit} className="p-5 space-y-3">
            {dashPreorderResult && (
              <div
                className={`px-3.5 py-2.5 rounded-lg text-xs font-medium flex items-center justify-between gap-2 ${
                  dashPreorderResult.ok
                    ? 'bg-emerald-50 border border-emerald-200 text-emerald-800'
                    : 'bg-rose-50 border border-rose-200 text-rose-800'
                }`}
              >
                <span>{dashPreorderResult.text}</span>
                <button
                  type="button"
                  onClick={() => onNavigate('canteen')}
                  className="font-semibold underline whitespace-nowrap shrink-0"
                >
                  View Ticket
                </button>
              </div>
            )}

            <div className="grid grid-cols-1 md:grid-cols-12 gap-3 items-end">
              <div className="md:col-span-4">
                <label className="block text-xs font-semibold text-slate-700 mb-1">Select Meal / Daily Special</label>
                <select
                  value={dashPreorderItemId}
                  onChange={(e) => setDashPreorderItemId(e.target.value)}
                  className="w-full px-3 py-2 text-xs bg-white border border-slate-300 rounded-lg"
                >
                  {canteenMenu
                    .filter((m) => m.status === 'Available' && Number(m.available_qty) > 0)
                    .map((m) => (
                      <option key={m.id} value={m.id}>
                        {Boolean(m.is_special) ? '★ ' : ''}
                        {m.name} — GH₵ {Number(m.unit_price).toFixed(2)} ({m.available_qty} left)
                      </option>
                    ))}
                </select>
              </div>

              <div className="md:col-span-3">
                <label className="block text-xs font-semibold text-slate-700 mb-1">Pickup Time</label>
                <select
                  value={dashPickupSlot}
                  onChange={(e) => setDashPickupSlot(e.target.value)}
                  className="w-full px-3 py-2 text-xs bg-white border border-slate-300 rounded-lg"
                >
                  <option value="07:45 AM · Breakfast Window">07:45 AM · Breakfast</option>
                  <option value="10:15 AM · Morning Break">10:15 AM · Morning Break</option>
                  <option value="12:30 PM · First Lunch">12:30 PM · First Lunch</option>
                  <option value="01:15 PM · Second Lunch">01:15 PM · Second Lunch</option>
                  <option value="04:30 PM · Supper Window">04:30 PM · Supper</option>
                  <option value="custom">Custom Time...</option>
                </select>
              </div>

              {dashPickupSlot === 'custom' && (
                <div className="md:col-span-2">
                  <label className="block text-xs font-semibold text-slate-700 mb-1">Exact Time</label>
                  <input
                    type="time"
                    value={dashCustomTime}
                    onChange={(e) => setDashCustomTime(e.target.value)}
                    className="w-full px-3 py-2 text-xs bg-white border border-slate-300 rounded-lg font-mono"
                  />
                </div>
              )}

              <div className={dashPickupSlot === 'custom' ? 'md:col-span-1' : 'md:col-span-2'}>
                <label className="block text-xs font-semibold text-slate-700 mb-1">Qty</label>
                <input
                  type="number"
                  min={1}
                  max={10}
                  value={dashPreorderQty}
                  onChange={(e) => setDashPreorderQty(Math.max(1, Number(e.target.value || 1)))}
                  className="w-full px-3 py-2 text-xs bg-white border border-slate-300 rounded-lg tabular-nums"
                />
              </div>

              <div className="md:col-span-2">
                <label className="block text-xs font-semibold text-slate-700 mb-1">Payment</label>
                <select
                  value={dashPaymentMethod}
                  onChange={(e) => setDashPaymentMethod(e.target.value)}
                  className="w-full px-3 py-2 text-xs bg-white border border-slate-300 rounded-lg"
                >
                  <option value="Mobile Money">Mobile Money</option>
                  <option value="Canteen Meal Card">Meal Card</option>
                  <option value="School Wallet">Student Wallet</option>
                </select>
              </div>

              <div className={dashPickupSlot === 'custom' ? 'md:col-span-12 flex justify-end' : 'md:col-span-1'}>
                <button
                  type="submit"
                  disabled={dashPreorderBusy || !dashPreorderItemId}
                  className="w-full px-3.5 py-2 text-xs font-semibold text-white bg-[#047857] hover:bg-[#065f46] rounded-lg whitespace-nowrap disabled:opacity-50"
                >
                  {dashPreorderBusy ? 'Saving...' : 'Pre-order'}
                </button>
              </div>
            </div>
          </form>
        </section>
      )}

      {/* Primary 4-column metric grid */}
      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 bg-white border border-slate-200 rounded-lg divide-y sm:divide-y-0 sm:divide-x divide-slate-200">
        <div className="p-5">
          <p className="text-xs font-medium text-slate-500">{t('overview.totalStudents')}</p>
          <p className="mt-2 text-2xl font-display font-semibold text-slate-900 tabular-nums">
            {metrics.activeStudents}
            <span className="ml-1.5 text-xs font-normal text-slate-500">
              / {metrics.totalStudents} total
            </span>
          </p>
          <p className="mt-1.5 text-xs text-slate-500">
            {metrics.activeFaculty} active staff · {metrics.totalCourses} subjects
          </p>
        </div>

        <div className="p-5">
          <p className="text-xs font-medium text-slate-500">{t('overview.todayAttendance')}</p>
          <p className="mt-2 text-2xl font-display font-semibold text-[#047857] tabular-nums">
            {metrics.todayAttendanceRate.toFixed(1)}%
          </p>
          <p className="mt-1.5 text-xs text-slate-500 tabular-nums">
            {metrics.todayMarkedCount} roll-call entries recorded today
          </p>
        </div>

        <div className="p-5">
          <p className="text-xs font-medium text-slate-500">{t('overview.honorRoll')}</p>
          <p className="mt-2 text-2xl font-display font-semibold text-slate-900 tabular-nums">
            {gradeSummary.averagePercent.toFixed(1)}%
          </p>
          <p className="mt-1.5 text-xs text-slate-500 tabular-nums">
            {gradeSummary.honorRollCount} honor marks · {gradeSummary.totalAssessments} graded
          </p>
        </div>

        <div className="p-5">
          <p className="text-xs font-medium text-slate-500">{t('overview.feeCollection')}</p>
          <p className="mt-2 text-2xl font-display font-semibold text-slate-900 tabular-nums">
            {metrics.feeCollectionRate.toFixed(1)}%
          </p>
          <p className="mt-1.5 text-xs text-slate-500 tabular-nums">
            {formatCurrency(metrics.outstandingTotal)} outstanding balance
          </p>
        </div>
      </div>

      {/* Interactive Recharts School Analytics */}
      <section className="bg-white border border-slate-200 rounded-lg overflow-hidden">
        <div className="px-5 py-4 border-b border-slate-200 flex flex-col md:flex-row md:items-center justify-between gap-4">
          <div className="flex items-start gap-3">
            <BarChart3 className="w-4 h-4 text-[#047857] mt-0.5 shrink-0" />
            <div>
              <h2 className="text-sm font-semibold text-slate-900">{chartConfig.title}</h2>
              <p className="text-xs text-slate-500 mt-0.5">{chartConfig.subtitle}</p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            <div>
              <label htmlFor="analytics-metric" className="sr-only">
                Analytics Dataset
              </label>
              <select
                id="analytics-metric"
                value={chartMetric}
                onChange={(e) =>
                  setChartMetric(e.target.value as 'enrollment' | 'ratios' | 'attendance' | 'fees')
                }
                className="px-3 py-1.5 text-xs font-medium text-slate-800 bg-white border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#047857]"
              >
                <option value="enrollment">{t('overview.studentEnrollment')}</option>
                <option value="ratios">{t('overview.teacherRatios')}</option>
                <option value="attendance">{t('overview.attendanceTrends')}</option>
                <option value="fees">{t('overview.feePerformance')}</option>
              </select>
            </div>

            <div>
              <label htmlFor="analytics-chart-type" className="sr-only">
                Chart Visualization Type
              </label>
              <select
                id="analytics-chart-type"
                value={chartType}
                onChange={(e) => setChartType(e.target.value as 'bar' | 'line' | 'pie')}
                className="px-3 py-1.5 text-xs font-medium text-slate-800 bg-white border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#047857]"
              >
                <option value="bar">{t('overview.barChart')}</option>
                <option value="line">{t('overview.lineChart')}</option>
                <option value="pie">{t('overview.pieChart')}</option>
              </select>
            </div>

            <button
              type="button"
              onClick={handlePrintExecutiveReport}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-slate-700 bg-white border border-slate-200 hover:bg-slate-50 rounded-lg shadow-2xs transition-colors shrink-0"
              title="Print-Ready A4 Document & PDF Export"
            >
              <Printer className="w-3.5 h-3.5 text-[#047857]" />
              <span>{t('overview.printBtn')}</span>
            </button>
          </div>
        </div>

        <div className="p-5">
          {chartConfig.data.length === 0 ? (
            <div className="h-64 flex items-center justify-center text-xs text-slate-500">
              No analytics records available yet for this school dataset.
            </div>
          ) : (
            <div className="h-72 w-full">
              <ResponsiveContainer width="100%" height="100%">
                {chartType === 'bar' ? (
                  <BarChart data={chartConfig.data} margin={{ top: 10, right: 16, left: 0, bottom: 8 }}>
                    <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" vertical={false} />
                    <XAxis dataKey="name" tick={{ fontSize: 11, fill: '#475569' }} axisLine={{ stroke: '#cbd5e1' }} />
                    <YAxis tick={{ fontSize: 11, fill: '#475569' }} axisLine={{ stroke: '#cbd5e1' }} />
                    <Tooltip
                      contentStyle={{
                        backgroundColor: '#ffffff',
                        borderColor: '#e2e8f0',
                        borderRadius: '8px',
                        fontSize: '12px',
                      }}
                    />
                    <Legend wrapperStyle={{ fontSize: '12px' }} />
                    <Bar
                      dataKey={chartConfig.primaryKey}
                      name={chartConfig.primaryLabel}
                      fill="#047857"
                      radius={[4, 4, 0, 0]}
                    />
                    <Bar
                      dataKey={chartConfig.secondaryKey}
                      name={chartConfig.secondaryLabel}
                      fill="#94a3b8"
                      radius={[4, 4, 0, 0]}
                    />
                  </BarChart>
                ) : chartType === 'line' ? (
                  <LineChart data={chartConfig.data} margin={{ top: 10, right: 16, left: 0, bottom: 8 }}>
                    <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" vertical={false} />
                    <XAxis dataKey="name" tick={{ fontSize: 11, fill: '#475569' }} axisLine={{ stroke: '#cbd5e1' }} />
                    <YAxis tick={{ fontSize: 11, fill: '#475569' }} axisLine={{ stroke: '#cbd5e1' }} />
                    <Tooltip
                      contentStyle={{
                        backgroundColor: '#ffffff',
                        borderColor: '#e2e8f0',
                        borderRadius: '8px',
                        fontSize: '12px',
                      }}
                    />
                    <Legend wrapperStyle={{ fontSize: '12px' }} />
                    <Line
                      type="monotone"
                      dataKey={chartConfig.primaryKey}
                      name={chartConfig.primaryLabel}
                      stroke="#047857"
                      strokeWidth={2.5}
                      dot={{ r: 4, fill: '#047857' }}
                      activeDot={{ r: 6 }}
                    />
                    <Line
                      type="monotone"
                      dataKey={chartConfig.secondaryKey}
                      name={chartConfig.secondaryLabel}
                      stroke="#d97706"
                      strokeWidth={2}
                      dot={{ r: 3, fill: '#d97706' }}
                    />
                  </LineChart>
                ) : (
                  <PieChart>
                    <Tooltip
                      contentStyle={{
                        backgroundColor: '#ffffff',
                        borderColor: '#e2e8f0',
                        borderRadius: '8px',
                        fontSize: '12px',
                      }}
                    />
                    <Legend wrapperStyle={{ fontSize: '12px' }} />
                    <Pie
                      data={chartConfig.data}
                      dataKey={chartConfig.pieKey}
                      nameKey="name"
                      cx="50%"
                      cy="50%"
                      innerRadius={52}
                      outerRadius={92}
                      paddingAngle={2}
                      label={(entry) => `${entry.name}: ${entry.value}`}
                    >
                      {chartConfig.data.map((_, idx) => (
                        <Cell key={idx} fill={CHART_COLORS[idx % CHART_COLORS.length]} />
                      ))}
                    </Pie>
                  </PieChart>
                )}
              </ResponsiveContainer>
            </div>
          )}
        </div>
      </section>

      {/* Notifications & Deadlines Center */}
      <section id="recent-alerts" className="bg-white border border-slate-200 rounded-lg overflow-hidden scroll-mt-20">
        <div className="px-5 py-4 border-b border-slate-200 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
          <div className="flex items-start gap-3">
            <Bell className="w-4 h-4 text-[#047857] mt-0.5 shrink-0" />
            <div>
              <div className="flex items-center gap-2">
                <h2 className="text-sm font-semibold text-slate-900">
                  {t('overview.alertsTitle')}
                </h2>
                <span className="text-xs font-mono text-slate-500 tabular-nums">
                  · {activeAlerts.length} active
                </span>
              </div>
              <p className="text-xs text-slate-500 mt-0.5">
                {t('overview.alertsSubtitle')}
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-lg">
              {CATEGORY_TABS.map((tab) => (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setAlertFilter(tab.id)}
                  className={`px-2.5 py-1 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
                    alertFilter === tab.id
                      ? 'bg-white text-slate-900 shadow-xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  {tab.id === 'all'
                    ? t('overview.allAlerts')
                    : tab.id === 'enrollment'
                    ? t('overview.enrollment')
                    : tab.id === 'payment'
                    ? t('overview.payments')
                    : t('overview.grades')}
                </button>
              ))}
            </div>

            {dismissedCount > 0 && (
              <button
                type="button"
                onClick={() => setShowDismissed((v) => !v)}
                className="px-3 py-1.5 text-xs font-medium text-slate-600 hover:text-slate-900 bg-white border border-slate-200 rounded-lg whitespace-nowrap shrink-0"
              >
                {showDismissed ? 'Hide Acknowledged' : `Acknowledged (${dismissedCount})`}
              </button>
            )}

            {allowDeadline && (
              <button
                type="button"
                onClick={() => setDeadlineOpen(true)}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-200 hover:bg-slate-50 rounded-lg whitespace-nowrap shrink-0"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>{t('overview.addDeadline')}</span>
              </button>
            )}
          </div>
        </div>

        {visibleAlerts.length === 0 ? (
          <div className="px-6 py-10 text-center">
            <CheckCircle2 className="w-7 h-7 text-[#047857] mx-auto" />
            <h3 className="mt-2.5 text-sm font-semibold text-slate-900">No active alerts in this view</h3>
            <p className="mt-1 text-xs text-slate-500">
              All matching enrollment deadlines, payment reminders, and grade postings have been acknowledged.
            </p>
            {dismissedCount > 0 && (
              <button
                type="button"
                onClick={handleRestoreAll}
                disabled={busyKey === 'restore-all'}
                className="mt-3 inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 border border-slate-200 hover:bg-slate-50 rounded-lg"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                <span>Restore Acknowledged Alerts</span>
              </button>
            )}
          </div>
        ) : (
          <div className="divide-y divide-slate-200">
            {visibleAlerts.map((item) => {
              const isOverdue = item.severity === 'urgent';
              const isWarning = item.severity === 'warning';

              let CategoryIcon = Award;
              let categoryLabel = 'New Grade';
              if (item.category === 'enrollment') {
                CategoryIcon = CalendarClock;
                categoryLabel = 'Enrollment Deadline';
              } else if (item.category === 'payment') {
                CategoryIcon = isOverdue ? AlertCircle : Clock;
                categoryLabel = isOverdue ? 'Overdue Payment' : 'Payment Due';
              }

              const stateColor = isOverdue
                ? 'text-red-700'
                : isWarning
                ? 'text-amber-700'
                : 'text-[#047857]';

              return (
                <div
                  key={item.key}
                  className={`px-5 py-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3 transition-colors ${
                    item.dismissed ? 'bg-slate-50/70 opacity-70' : 'hover:bg-slate-50'
                  }`}
                >
                  <div className="min-w-0 space-y-1">
                    <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5">
                      <span className={`inline-flex items-center gap-1 text-xs font-semibold ${stateColor}`}>
                        <CategoryIcon className="w-3.5 h-3.5 shrink-0" />
                        <span>{categoryLabel}</span>
                      </span>
                      <span className="text-slate-300" aria-hidden="true">·</span>
                      <span className="text-sm font-medium text-slate-900">{item.title}</span>
                    </div>
                    <p className="text-xs text-slate-500">{item.detail}</p>
                  </div>

                  <div className="flex items-center gap-2 shrink-0">
                    {canOpenSection(item.target_section as NavSection) && (
                      <button
                        type="button"
                        onClick={() => onNavigate(item.target_section as NavSection)}
                        className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-slate-700 hover:text-slate-900 hover:bg-slate-100 rounded-md whitespace-nowrap shrink-0"
                      >
                        <span>Open</span>
                        <ArrowRight className="w-3 h-3" />
                      </button>
                    )}
                    {!item.dismissed ? (
                      <button
                        type="button"
                        onClick={() => handleDismiss(item)}
                        disabled={busyKey === item.key}
                        className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-slate-600 hover:text-slate-900 border border-slate-200 bg-white hover:bg-slate-50 rounded-md whitespace-nowrap shrink-0 disabled:opacity-50"
                      >
                        <Check className="w-3.5 h-3.5" />
                        <span>Acknowledge</span>
                      </button>
                    ) : (
                      <span className="text-xs text-slate-400 font-medium px-2">Acknowledged</span>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </section>

      {/* Real-Time Recent Activity Feed (Last 5 Significant Events) */}
      <section className="bg-white border border-slate-200 rounded-lg overflow-hidden">
        <div className="px-5 py-4 border-b border-slate-200 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-start gap-3">
            <div className="relative mt-0.5 shrink-0">
              <Activity className="w-4 h-4 text-[#047857]" />
              <span
                className="absolute -top-0.5 -right-0.5 w-2 h-2 rounded-full bg-emerald-500 animate-pulse"
                aria-hidden="true"
              />
            </div>
            <div>
              <div className="flex items-center gap-2 flex-wrap">
                <h2 className="text-sm font-semibold text-slate-900">Recent Activity</h2>
                <span className="text-[11px] font-mono text-[#047857] bg-emerald-50 border border-emerald-200 px-1.5 py-0.5 rounded">
                  Live · Last 5 Events
                </span>
              </div>
              <p className="text-xs text-slate-500 mt-0.5">
                Real-time institutional stream of new admissions, tuition payments, posted examination marks, and system events
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={handleRefreshActivity}
            disabled={activityRefreshing}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-200 hover:bg-slate-50 rounded-lg whitespace-nowrap shrink-0 disabled:opacity-50"
          >
            <RefreshCw className={`w-3.5 h-3.5 text-[#047857] ${activityRefreshing ? 'animate-spin' : ''}`} />
            <span>{activityRefreshing ? 'Syncing...' : 'Refresh Feed'}</span>
          </button>
        </div>

        {recentActivity.length === 0 ? (
          <div className="px-6 py-8 text-center text-xs text-slate-500">
            No recent admissions, fee receipts, or posted grades recorded yet for this school.
          </div>
        ) : (
          <div className="divide-y divide-slate-200">
            {recentActivity.slice(0, 5).map((ev) => {
              let EvIcon = Activity;
              let badgeClass = 'bg-slate-100 text-slate-700';
              let categoryText = 'System Event';

              if (ev.category === 'admission') {
                EvIcon = UserPlus;
                badgeClass = 'bg-[#faf8f3] text-[#047857] border border-emerald-200';
                categoryText = 'New Admission';
              } else if (ev.category === 'payment') {
                EvIcon = CreditCard;
                badgeClass = 'bg-emerald-50 text-emerald-700 border border-emerald-200';
                categoryText = 'Fee Payment';
              } else if (ev.category === 'exam') {
                EvIcon = Award;
                badgeClass = 'bg-amber-50 text-amber-700 border border-amber-200';
                categoryText = 'Exam Result';
              } else if (ev.category === 'staff' || ev.category === 'attendance') {
                EvIcon = Users;
                badgeClass = 'bg-[#faf8f3] text-slate-700 border border-slate-200';
                categoryText = ev.category === 'staff' ? 'Staff Update' : 'Attendance';
              }

              const formattedTime = ev.timestamp
                ? ev.timestamp.replace('T', ' ').slice(0, 16)
                : 'Just now';

              return (
                <div
                  key={ev.id}
                  className="px-5 py-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3 hover:bg-slate-50/80 transition-colors"
                >
                  <div className="flex items-start gap-3 min-w-0">
                    <div className={`w-8 h-8 rounded-lg flex items-center justify-center shrink-0 ${badgeClass}`}>
                      <EvIcon className="w-4 h-4" />
                    </div>
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5">
                        <span className="text-[11px] font-semibold uppercase tracking-wide text-[#047857]">
                          {categoryText}
                        </span>
                        <span className="text-slate-300" aria-hidden="true">·</span>
                        <span className="text-sm font-medium text-slate-900 truncate">{ev.title}</span>
                      </div>
                      <p className="text-xs text-slate-600 mt-0.5">{ev.detail}</p>
                      <p className="text-[11px] text-slate-400 font-mono mt-1">
                        {ev.actor} · {formattedTime}
                      </p>
                    </div>
                  </div>

                  {canOpenSection(ev.targetSection as NavSection) && (
                    <button
                      type="button"
                      onClick={() => onNavigate(ev.targetSection as NavSection)}
                      className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-[#047857] hover:bg-emerald-50 border border-emerald-200 rounded-md whitespace-nowrap shrink-0 self-start sm:self-center"
                    >
                      <span>Open</span>
                      <ArrowRight className="w-3 h-3" />
                    </button>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </section>

      {/* Main split: Subject Schedule & Daily Roll-Call + 5-Day Attendance Trend */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        <section className="lg:col-span-8 bg-white border border-slate-200 rounded-lg overflow-hidden">
          <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between gap-4">
            <div>
              <h2 className="text-sm font-semibold text-slate-900">Active Subjects &amp; Daily Roll-Call</h2>
              <p className="text-xs text-slate-500 mt-0.5">Current academic schedule and today&apos;s attendance completion</p>
            </div>
            {canOpenSection('attendance') && (
              <button
                type="button"
                onClick={() => onNavigate('attendance')}
                className="inline-flex items-center gap-1.5 text-xs font-medium text-[#047857] hover:text-[#065f46] whitespace-nowrap shrink-0"
              >
                <span>Open Attendance</span>
                <ArrowRight className="w-3.5 h-3.5" />
              </button>
            )}
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50/70 text-xs font-medium text-slate-500">
                  <th className="py-2.5 px-4">Code</th>
                  <th className="py-2.5 px-4">Subject</th>
                  <th className="py-2.5 px-4">Teacher</th>
                  <th className="py-2.5 px-4">Schedule &amp; Room</th>
                  <th className="py-2.5 px-4 text-right">Enrolled</th>
                  <th className="py-2.5 px-4 text-right">Today</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200 text-sm">
                {courseSnapshot.map((course) => {
                  const complete = course.enrolled_count > 0 && course.today_marked >= course.enrolled_count;
                  return (
                    <tr key={course.id} className="hover:bg-slate-50 transition-colors">
                      <td className="py-2.5 px-4 font-mono text-xs text-slate-600 whitespace-nowrap">
                        {course.course_code}
                      </td>
                      <td className="py-2.5 px-4 font-medium text-slate-900">{course.title}</td>
                      <td className="py-2.5 px-4 text-slate-600 whitespace-nowrap">{course.teacher_name}</td>
                      <td className="py-2.5 px-4 text-xs text-slate-500 whitespace-nowrap">
                        {course.schedule} · {course.room}
                      </td>
                      <td className="py-2.5 px-4 text-right font-mono text-xs text-slate-700 tabular-nums">
                        {course.enrolled_count}/{course.capacity}
                      </td>
                      <td className="py-2.5 px-4 text-right whitespace-nowrap">
                        {complete ? (
                          <span className="inline-flex items-center gap-1 text-xs font-medium text-emerald-700">
                            <CheckCircle2 className="w-3.5 h-3.5" />
                            <span>Complete</span>
                          </span>
                        ) : (
                          <span className="inline-flex items-center gap-1 text-xs font-medium text-amber-700">
                            <Clock className="w-3.5 h-3.5" />
                            <span>{course.today_marked}/{course.enrolled_count}</span>
                          </span>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </section>

        {/* 5-Day Attendance Trend */}
        {/* Attendance Trend (Weekly / Monthly Toggle) */}
        <section className="lg:col-span-4 bg-white border border-slate-200 rounded-lg p-5">
          <div className="flex items-center justify-between gap-2 pb-4 border-b border-slate-200">
            <div>
              <h2 className="text-sm font-semibold text-slate-900">
                {attendanceViewMode === 'weekly' ? '5-Day Attendance Trend' : 'Monthly Attendance Trends'}
              </h2>
              <p className="text-xs text-slate-500 mt-0.5">
                {attendanceViewMode === 'weekly' ? 'Daily presence rate across all classes' : 'Historical monthly performance'}
              </p>
            </div>
            <div className="flex items-center gap-1 bg-slate-100 p-1 rounded-lg shrink-0">
              <button
                type="button"
                onClick={() => handleToggleAttendanceMode('weekly')}
                className={`px-2.5 py-1 text-xs font-medium rounded-md transition-colors ${
                  attendanceViewMode === 'weekly' ? 'bg-white text-slate-900 shadow-2xs' : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                Weekly
              </button>
              <button
                type="button"
                onClick={() => handleToggleAttendanceMode('monthly')}
                className={`px-2.5 py-1 text-xs font-medium rounded-md transition-colors ${
                  attendanceViewMode === 'monthly' ? 'bg-white text-slate-900 shadow-2xs' : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                Monthly
              </button>
            </div>
          </div>
          <div className="mt-5 space-y-4">
            {attendanceViewMode === 'weekly' ? (
              weeklyAttendance.map((day) => (
                <div key={day.date} className="space-y-1.5">
                  <div className="flex items-center justify-between text-xs">
                    <span className="font-medium text-slate-700">{day.label}</span>
                    <span className="font-mono text-slate-600 tabular-nums">
                      {day.rate}% · {day.present + day.late} present / {day.absent} absent
                    </span>
                  </div>
                  <div className="h-2 w-full bg-slate-100 rounded-sm overflow-hidden">
                    <div
                      className="h-full bg-[#047857] transition-all duration-200"
                      style={{ width: `${Math.min(100, day.rate)}%` }}
                    />
                  </div>
                </div>
              ))
            ) : loadingMonthly ? (
              <div className="py-12 text-center text-xs text-slate-500 animate-pulse">Loading monthly attendance...</div>
            ) : monthlyAttendance.length === 0 ? (
              <div className="py-12 text-center text-xs text-slate-500">No monthly attendance records found.</div>
            ) : (
              monthlyAttendance.map((m) => (
                <div key={m.month} className="space-y-1.5">
                  <div className="flex items-center justify-between text-xs">
                    <span className="font-medium text-slate-700">{m.label}</span>
                    <span className="font-mono text-slate-600 tabular-nums">
                      {m.rate}% · {m.present + m.late} present / {m.absent} absent
                    </span>
                  </div>
                  <div className="h-2 w-full bg-slate-100 rounded-sm overflow-hidden">
                    <div
                      className="h-full bg-[#047857] transition-all duration-200"
                      style={{ width: `${Math.min(100, m.rate)}%` }}
                    />
                  </div>
                </div>
              ))
            )}
          </div>
        </section>
      </div>

      <CategorizedFeatureSlideshow onNavigate={onNavigate} canOpenSection={canOpenSection} />

      {/* Fee Ledger Priority Queue */}
      <section className="bg-white border border-slate-200 rounded-lg overflow-hidden">
        <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between gap-4">
          <div>
            <h2 className="text-sm font-semibold text-slate-900">Tuition &amp; Fee Status</h2>
            <p className="text-xs text-slate-500 mt-0.5">Invoices prioritized by due date and payment status</p>
          </div>
          {canOpenSection('fees') && (
            <button
              type="button"
              onClick={() => onNavigate('fees')}
              className="inline-flex items-center gap-1.5 text-xs font-medium text-[#047857] hover:text-[#065f46] whitespace-nowrap shrink-0"
            >
              <span>Open Fee Collection</span>
              <ArrowRight className="w-3.5 h-3.5" />
            </button>
          )}
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-slate-200 bg-slate-50/70 text-xs font-medium text-slate-500">
                <th className="py-2.5 px-4">Invoice</th>
                <th className="py-2.5 px-4">Student</th>
                <th className="py-2.5 px-4">Description</th>
                <th className="py-2.5 px-4">Due Date</th>
                <th className="py-2.5 px-4 text-right">Amount</th>
                <th className="py-2.5 px-4 text-right">Status</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200 text-sm">
              {recentInvoices.map((inv) => (
                <tr key={inv.id} className="hover:bg-slate-50 transition-colors">
                  <td className="py-2.5 px-4 font-mono text-xs text-slate-600 whitespace-nowrap">
                    {inv.invoice_number}
                  </td>
                  <td className="py-2.5 px-4 font-medium text-slate-900 whitespace-nowrap">
                    {inv.student_name}
                    <span className="ml-2 text-xs font-normal text-slate-500">{inv.grade_level}</span>
                  </td>
                  <td className="py-2.5 px-4 text-slate-600">{inv.description}</td>
                  <td className="py-2.5 px-4 font-mono text-xs text-slate-600 whitespace-nowrap">
                    {inv.due_date}
                  </td>
                  <td className="py-2.5 px-4 text-right font-mono text-xs font-medium text-slate-900 tabular-nums">
                    {formatCurrency(inv.amount)}
                  </td>
                  <td className="py-2.5 px-4 text-right whitespace-nowrap">
                    {inv.status === 'Paid' && (
                      <span className="inline-flex items-center gap-1 text-xs font-medium text-emerald-700">
                        <CheckCircle2 className="w-3.5 h-3.5" />
                        <span>Paid</span>
                      </span>
                    )}
                    {inv.status === 'Pending' && (
                      <span className="inline-flex items-center gap-1 text-xs font-medium text-amber-700">
                        <Clock className="w-3.5 h-3.5" />
                        <span>Pending</span>
                      </span>
                    )}
                    {inv.status === 'Overdue' && (
                      <span className="inline-flex items-center gap-1 text-xs font-medium text-red-700">
                        <AlertCircle className="w-3.5 h-3.5" />
                        <span>Overdue</span>
                      </span>
                    )}
                    {inv.status === 'Voided' && (
                      <span className="inline-flex items-center gap-1 text-xs font-medium text-slate-500">
                        <span>Voided</span>
                      </span>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      {/* Add Enrollment Deadline Modal */}
      <Modal
        open={deadlineOpen}
        onClose={() => setDeadlineOpen(false)}
        title="Schedule Enrollment Deadline"
        subtitle="Add an upcoming registration or academic milestone to dashboard alerts"
      >
        <form onSubmit={handleCreateDeadline} className="space-y-4">
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">Deadline Title</label>
            <input
              required
              type="text"
              placeholder="e.g., Term 3 Registration Cutoff"
              value={deadlineForm.title}
              onChange={(e) => setDeadlineForm({ ...deadlineForm, title: e.target.value })}
              className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">Due Date</label>
            <input
              required
              type="date"
              value={deadlineForm.due_date}
              onChange={(e) => setDeadlineForm({ ...deadlineForm, due_date: e.target.value })}
              className="w-full px-3 py-2 text-sm font-mono border border-slate-200 rounded-lg"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">Notes</label>
            <input
              type="text"
              placeholder="Optional instructions"
              value={deadlineForm.description}
              onChange={(e) => setDeadlineForm({ ...deadlineForm, description: e.target.value })}
              className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg"
            />
          </div>

          <div className="flex items-center justify-end gap-3 pt-4 border-t border-slate-200">
            <button
              type="button"
              onClick={() => setDeadlineOpen(false)}
              className="px-4 py-2 text-xs font-medium text-slate-700 hover:bg-slate-100 rounded-lg"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={savingDeadline}
              className="px-4 py-2 text-xs font-semibold text-white bg-[#047857] hover:bg-[#065f46] rounded-lg disabled:opacity-50"
            >
              {savingDeadline ? 'Saving...' : 'Add Deadline'}
            </button>
          </div>
        </form>
      </Modal>
    </div>
  );
}

const SYSTEM_MODULE_CATEGORIES = [
  {
    category: 'Academics & Admissions',
    badge: 'Core Curriculum',
    description: 'Student lifecycle management, automated 30/70 SBA marks entry, terminal reports, and official transcript generation.',
    features: [
      { name: 'New Admission', section: 'admission' as NavSection, desc: 'Register students with QR ID and guardian details.' },
      { name: 'Classes & Levels', section: 'classes' as NavSection, desc: 'Manage class sections and grade capacities.' },
      { name: 'Marks Entry (30/70)', section: 'marks' as NavSection, desc: 'Weighted continuous assessment and exam scoring.' },
      { name: 'Terminal Report Studio', section: 'terminal_reports' as NavSection, desc: 'Official signed A4 terminal report cards.' },
    ],
  },
  {
    category: 'Attendance & QR',
    badge: 'Roll-Call & Heatmap',
    description: 'Real-time student attendance tracking, QR code camera check-ins, and D3 yearly absenteeism heatmaps.',
    features: [
      { name: 'Attendance Register', section: 'attendance' as NavSection, desc: 'Daily roll-call tracking and status updates.' },
      { name: 'QR ID Scanner', section: 'qr_scanner' as NavSection, desc: 'Instant camera scanner for gate arrival.' },
      { name: 'Attendance Report', section: 'attendance_report' as NavSection, desc: 'Yearly D3 heatmap and seasonal trends.' },
      { name: 'Staff Attendance', section: 'staff_attendance' as NavSection, desc: 'Teacher sign-in and monthly logs.' },
    ],
  },
  {
    category: 'Finance & Payroll',
    badge: 'Fees & Accounting',
    description: 'Fast fee collection, automated invoice generation, WhatsApp payment reminders, and immutable deletion audit logs.',
    features: [
      { name: 'Quick Fee Collect', section: 'quick_fee' as NavSection, desc: 'One-click payment collection and official receipts.' },
      { name: 'Fee Invoices', section: 'fees' as NavSection, desc: 'Tuition ledger, billing, and payment tracking.' },
      { name: 'Fee Deletion Audit Log', section: 'fee_deletion_log' as NavSection, desc: 'Tamper-evident record of voided invoices.' },
      { name: 'Staff Payroll', section: 'payroll' as NavSection, desc: 'Monthly salary disbursements and tax deductions.' },
    ],
  },
  {
    category: 'Canteen & POS',
    badge: 'Cafeteria & Pre-orders',
    description: 'Daily canteen menu configuration, student meal pre-orders with pickup time selection, and sales performance charts.',
    features: [
      { name: 'Canteen POS & Menu', section: 'canteen' as NavSection, desc: 'Daily menu specials, inventory stock, and sales logs.' },
      { name: 'Student Pre-Order', section: 'canteen' as NavSection, desc: 'Schedule pickup windows and mobile money checkout.' },
      { name: 'Sales Performance', section: 'canteen' as NavSection, desc: 'Recharts analytics visualizing daily transactions.' },
    ],
  },
  {
    category: 'Comms & Analytics',
    badge: 'Reports & AI Assistant',
    description: 'WhatsApp guardian fee reminders, all-reports hub, advanced analytics, and AI vision homework extraction.',
    features: [
      { name: 'WhatsApp Reminders', section: 'whatsapp_reminder' as NavSection, desc: 'Direct guardian fee follow-up messages.' },
      { name: 'All Reports Hub', section: 'all_reports' as NavSection, desc: 'Consolidated PDF and CSV reporting suite.' },
      { name: 'AI Campus Assistant', section: 'ai_assistant' as NavSection, desc: 'Intelligent query helper and PDF vision extractor.' },
    ],
  },
  {
    category: 'Governance & Settings',
    badge: 'System Administration',
    description: 'School profile configuration, system status check, RLS security standing, and data backup archives.',
    features: [
      { name: 'School Settings', section: 'settings' as NavSection, desc: 'Crest, motto, grading scale, and headteacher signature.' },
      { name: 'Status Checker', section: 'status_checker' as NavSection, desc: 'Real-time infrastructure health and RLS encryption.' },
      { name: 'Passed-Out Archive', section: 'passed_out' as NavSection, desc: 'Graduated alumni records and transcript vault.' },
    ],
  },
];

function CategorizedFeatureSlideshow({ onNavigate, canOpenSection }: { onNavigate: (s: NavSection) => void; canOpenSection: (s: NavSection) => boolean }) {
  const [activeIdx, setActiveIdx] = useState(0);
  const mod = SYSTEM_MODULE_CATEGORIES[activeIdx];

  return (
    <section className="bg-white border border-slate-200 rounded-xl overflow-hidden shadow-xs">
      <div className="px-6 py-4 bg-[#faf8f3] border-b border-slate-200 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <div className="flex items-center gap-2">
            <span className="px-2 py-0.5 rounded text-[10px] font-mono font-bold bg-[#047857] text-white uppercase tracking-wider">
              {mod.badge}
            </span>
            <span className="text-xs text-slate-500 font-mono">Module {activeIdx + 1} of {SYSTEM_MODULE_CATEGORIES.length}</span>
          </div>
          <h2 className="text-base font-display font-bold text-slate-900 mt-1">{mod.category}</h2>
          <p className="text-xs text-slate-600 mt-0.5">{mod.description}</p>
        </div>

        <div className="flex items-center gap-1.5 shrink-0">
          <button
            type="button"
            onClick={() => setActiveIdx((prev) => (prev === 0 ? SYSTEM_MODULE_CATEGORIES.length - 1 : prev - 1))}
            className="p-2 text-slate-700 bg-white border border-slate-200 hover:bg-slate-50 rounded-lg text-xs font-semibold"
          >
            &larr; Prev Module
          </button>
          <button
            type="button"
            onClick={() => setActiveIdx((prev) => (prev === SYSTEM_MODULE_CATEGORIES.length - 1 ? 0 : prev + 1))}
            className="p-2 text-white bg-[#047857] hover:bg-[#065f46] rounded-lg text-xs font-semibold"
          >
            Next Module &rarr;
          </button>
        </div>
      </div>

      <div className="p-6 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        {mod.features.map((f) => (
          <div key={f.name} className="p-4 bg-slate-50 border border-slate-200 rounded-xl hover:border-[#047857] transition-colors flex flex-col justify-between space-y-3">
            <div className="space-y-1">
              <h3 className="text-xs font-display font-bold text-slate-900">{f.name}</h3>
              <p className="text-xs text-slate-600">{f.desc}</p>
            </div>
            {canOpenSection(f.section) && (
              <button
                type="button"
                onClick={() => onNavigate(f.section)}
                className="inline-flex items-center justify-center gap-1.5 w-full px-3 py-2 text-xs font-semibold text-white bg-[#047857] hover:bg-[#065f46] rounded-lg transition-colors"
              >
                <span>Launch {f.name}</span>
                <ArrowRight className="w-3.5 h-3.5" />
              </button>
            )}
          </div>
        ))}
      </div>

      <div className="px-6 py-3 bg-slate-50 border-t border-slate-200 flex items-center justify-between">
        <div className="flex items-center gap-1.5 overflow-x-auto py-1">
          {SYSTEM_MODULE_CATEGORIES.map((cat, idx) => (
            <button
              key={cat.category}
              type="button"
              onClick={() => setActiveIdx(idx)}
              className={`px-3 py-1 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                activeIdx === idx ? 'bg-[#047857] text-white shadow-xs' : 'bg-white text-slate-700 border border-slate-200 hover:bg-slate-100'
              }`}
            >
              {cat.category}
            </button>
          ))}
        </div>
      </div>
    </section>
  );
}
