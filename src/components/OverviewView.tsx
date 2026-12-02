import React, { useState } from 'react';
import {
  AlertCircle,
  ArrowRight,
  Award,
  BarChart3,
  Bell,
  CalendarClock,
  Check,
  CheckCircle2,
  Clock,
  Plus,
  Printer,
  RotateCcw,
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
import type { NotificationCategory, NotificationItem, OverviewData, School } from '../types';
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
      <section className="bg-white border border-slate-200 rounded-lg overflow-hidden">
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
