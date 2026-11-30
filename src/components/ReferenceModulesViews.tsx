import React, { useCallback, useEffect, useState } from 'react';
import {
  Archive,
  Award,
  CalendarClock,
  Check,
  CheckCircle2,
  Clock,
  Download,
  FileSpreadsheet,
  Files,
  KeyRound,
  Languages,
  Link2,
  Lock,
  MessageSquare,
  Plus,
  Receipt,
  RotateCcw,
  Search,
  Send,
  ShieldCheck,
  Trash2,
  UserCheck,
  Wallet,
  Zap,
} from 'lucide-react';
import jsPDF from 'jspdf';
import autoTable from 'jspdf-autotable';
import { api } from '../api';
import { useTranslation } from '../i18n';
import type {
  AppLanguage,
  AttendanceReportRow,
  AuthUser,
  ClassResultsResponse,
  ClassSubjectMappingItem,
  Course,
  ExamScheduleItem,
  FeeDeletionLog,
  FeeInvoice,
  NotificationLogItem,
  PayrollRecord,
  School,
  SecurityStatus,
  SessionReportResponse,
  Student,
  Teacher,
  UserPreferences,
} from '../types';
import { downloadCsv, formatCurrency, readImageFileAsDataUrl } from '../utils/format';
import { Avatar } from './Avatar';
import { ImageZoomModal, Modal } from './Modal';
import { downloadInvoiceReceiptPdf } from './FeesView';
import { appendTerminalReportToDoc } from './TerminalReportView';

// 1. PASSED OUT ARCHIVE VIEW
export function PassedOutArchiveView({
  canEdit = false,
  onViewReport,
}: {
  canEdit?: boolean;
  onViewReport?: (studentId: number) => void;
}) {
  const [tab, setTab] = useState<'graduated' | 'archived'>('graduated');
  const [graduated, setGraduated] = useState<Student[]>([]);
  const [archived, setArchived] = useState<Student[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const loadData = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [gradList, archList] = await Promise.all([
        api.getStudents({ status: 'Graduated' }),
        api.getStudents({ archived: true }),
      ]);
      setGraduated(gradList);
      setArchived(archList);
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Unable to load archive roster');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadData();
  }, [loadData]);

  async function handleRestore(id: number) {
    setError(null);
    try {
      await api.restoreStudent(id);
      await loadData();
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Unable to restore student record');
    }
  }

  const rows = tab === 'graduated' ? graduated : archived;

  return (
    <div className="space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-lg self-start">
          <button
            type="button"
            onClick={() => setTab('graduated')}
            className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
              tab === 'graduated' ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            Passed Out / Graduated ({graduated.length})
          </button>
          <button
            type="button"
            onClick={() => setTab('archived')}
            className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
              tab === 'archived' ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            Archived Records ({archived.length})
          </button>
        </div>

        <button
          type="button"
          onClick={() =>
            downloadCsv(
              `students_${tab}.csv`,
              ['Student ID', 'Full Name', 'Class', 'Section', 'Guardian', 'Phone', 'Status'],
              rows.map((s) => [
                s.student_code,
                `${s.first_name} ${s.last_name}`,
                s.grade_level,
                s.section,
                s.guardian_name,
                s.phone,
                s.status,
              ])
            )
          }
          className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-200 hover:bg-slate-50 rounded-lg whitespace-nowrap shrink-0"
        >
          <Download className="w-4 h-4" />
          <span>Export CSV</span>
        </button>
      </div>

      {error && <div className="bg-red-50 border border-red-200 text-red-800 text-sm px-4 py-3 rounded-lg">{error}</div>}

      <div className="bg-white border border-slate-200 rounded-lg overflow-hidden">
        {loading ? (
          <div className="p-6 text-sm text-slate-500">Loading passed-out and archived records...</div>
        ) : rows.length === 0 ? (
          <div className="py-12 text-center">
            <Archive className="w-8 h-8 text-slate-300 mx-auto" />
            <p className="mt-2.5 text-sm font-semibold text-slate-900">
              {tab === 'graduated' ? 'No graduated students yet' : 'No archived students'}
            </p>
            <p className="mt-1 text-xs text-slate-500">
              Students marked Graduated or archived via Student Management appear here with full history preserved.
            </p>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50/70 text-xs font-medium text-slate-500">
                  <th className="py-2.5 px-4">Admission ID</th>
                  <th className="py-2.5 px-4">Student Name</th>
                  <th className="py-2.5 px-4">Last Class</th>
                  <th className="py-2.5 px-4">Guardian &amp; Contact</th>
                  <th className="py-2.5 px-4">Status</th>
                  <th className="py-2.5 px-4 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200 text-sm">
                {rows.map((s) => (
                  <tr key={s.id} className="hover:bg-slate-50">
                    <td className="py-2.5 px-4 font-mono text-xs text-slate-700">{s.student_code}</td>
                    <td className="py-2.5 px-4 font-medium text-slate-900 whitespace-nowrap">
                      <div className="flex items-center gap-2.5">
                        <Avatar name={`${s.first_name} ${s.last_name}`} photoUrl={s.photo_url} size="xs" />
                        <span>
                          {s.last_name} {s.first_name}
                        </span>
                      </div>
                    </td>
                    <td className="py-2.5 px-4 text-xs text-slate-700">
                      {s.grade_level}
                      {s.section}
                    </td>
                    <td className="py-2.5 px-4 text-xs text-slate-600">
                      {s.guardian_name || '—'} · <span className="font-mono">{s.phone}</span>
                    </td>
                    <td className="py-2.5 px-4 text-xs font-medium text-slate-700">{s.status}</td>
                    <td className="py-2.5 px-4 text-right whitespace-nowrap">
                      <div className="inline-flex items-center gap-1.5">
                        {onViewReport && !s.is_archived && (
                          <button
                            type="button"
                            onClick={() => onViewReport(s.id)}
                            className="px-2.5 py-1 text-xs font-medium text-[#047857] bg-emerald-50 hover:bg-emerald-100 rounded"
                          >
                            Report Sheet
                          </button>
                        )}
                        {tab === 'archived' && canEdit && (
                          <button
                            type="button"
                            onClick={() => handleRestore(s.id)}
                            className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 rounded"
                          >
                            <RotateCcw className="w-3.5 h-3.5" />
                            <span>Restore</span>
                          </button>
                        )}
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}

// 2. SESSION REPORT VIEW
export function SessionReportView({ canExport = true }: { canExport?: boolean }) {
  const [term, setTerm] = useState('Term 2');
  const [report, setReport] = useState<SessionReportResponse | null>(null);
  const [loading, setLoading] = useState(true);

  const loadData = useCallback(async () => {
    setLoading(true);
    try {
      setReport(await api.getSessionReport(term));
    } finally {
      setLoading(false);
    }
  }, [term]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  function handleExportCsv() {
    if (!report) return;
    downloadCsv(
      `session_report_${term.replace(/\s+/g, '_')}.csv`,
      ['Class', 'Active', 'Graduated', 'Archived', 'Billed (GHS)', 'Collected (GHS)', 'Outstanding (GHS)', 'Attendance %'],
      report.classes.map((c) => [
        c.class_name,
        c.active_students,
        c.graduated_students,
        c.archived_students,
        c.total_billed.toFixed(2),
        c.total_collected.toFixed(2),
        c.outstanding_balance.toFixed(2),
        `${c.attendance_rate.toFixed(1)}%`,
      ])
    );
  }

  function handleExportPdf() {
    if (!report) return;
    const doc = new jsPDF({ orientation: 'landscape', unit: 'pt', format: 'a4' });
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(14);
    doc.setTextColor(4, 120, 87);
    doc.text(`Academic Session Report — ${report.academic_year} (${report.term})`, 40, 40);
    autoTable(doc, {
      startY: 60,
      head: [['Class', 'Active', 'Graduated', 'Archived', 'Total Billed', 'Collected', 'Outstanding', 'Attendance']],
      body: report.classes.map((c) => [
        c.class_name,
        c.active_students,
        c.graduated_students,
        c.archived_students,
        formatCurrency(c.total_billed, 'GHS', 2),
        formatCurrency(c.total_collected, 'GHS', 2),
        formatCurrency(c.outstanding_balance, 'GHS', 2),
        `${c.attendance_rate.toFixed(1)}%`,
      ]),
      headStyles: { fillColor: [4, 120, 87] },
    });
    doc.save(`session_report_${term.replace(/\s+/g, '_')}.pdf`);
  }

  return (
    <div className="space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="flex items-center gap-3">
          <select
            value={term}
            onChange={(e) => setTerm(e.target.value)}
            className="px-3 py-2 text-sm bg-white border border-slate-200 rounded-lg"
          >
            <option value="Term 1">Term 1</option>
            <option value="Term 2">Term 2</option>
            <option value="Term 3">Term 3</option>
          </select>
          {report && (
            <span className="text-xs font-mono text-slate-600">
              Academic Year: {report.academic_year}
            </span>
          )}
        </div>

        {canExport && report && (
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={handleExportPdf}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-200 hover:bg-slate-50 rounded-lg whitespace-nowrap"
            >
              <Files className="w-4 h-4" />
              <span>Export PDF</span>
            </button>
            <button
              type="button"
              onClick={handleExportCsv}
              className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-[#047857] hover:bg-[#065f46] rounded-lg whitespace-nowrap"
            >
              <Download className="w-4 h-4" />
              <span>Export CSV</span>
            </button>
          </div>
        )}
      </div>

      {loading || !report ? (
        <div className="p-6 text-sm text-slate-500 bg-white border border-slate-200 rounded-lg">
          Compiling session report...
        </div>
      ) : (
        <>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 bg-white border border-slate-200 rounded-lg divide-y sm:divide-y-0 sm:divide-x divide-slate-200">
            <div className="p-5">
              <p className="text-xs text-slate-500">Active Students</p>
              <p className="mt-1.5 text-2xl font-display font-semibold text-slate-900 tabular-nums">
                {report.totals.active_students}
              </p>
              <p className="text-xs text-slate-500 mt-1">
                {report.totals.passed_out_students} graduated · {report.totals.archived_students} archived
              </p>
            </div>
            <div className="p-5">
              <p className="text-xs text-slate-500">Total Billed</p>
              <p className="mt-1.5 text-2xl font-display font-semibold text-slate-900 tabular-nums">
                {formatCurrency(report.totals.total_billed, 'GHS', 2)}
              </p>
            </div>
            <div className="p-5">
              <p className="text-xs text-slate-500">Fees Collected</p>
              <p className="mt-1.5 text-2xl font-display font-semibold text-[#047857] tabular-nums">
                {formatCurrency(report.totals.total_collected, 'GHS', 2)}
              </p>
            </div>
            <div className="p-5">
              <p className="text-xs text-slate-500">Outstanding Balance</p>
              <p className="mt-1.5 text-2xl font-display font-semibold text-amber-700 tabular-nums">
                {formatCurrency(report.totals.outstanding_balance, 'GHS', 2)}
              </p>
            </div>
          </div>

          <div className="bg-white border border-slate-200 rounded-lg overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-slate-200 bg-slate-50/70 text-xs font-medium text-slate-500">
                    <th className="py-2.5 px-4">Class / Level</th>
                    <th className="py-2.5 px-4 text-right">Active</th>
                    <th className="py-2.5 px-4 text-right">Graduated</th>
                    <th className="py-2.5 px-4 text-right">Archived</th>
                    <th className="py-2.5 px-4 text-right">Billed</th>
                    <th className="py-2.5 px-4 text-right">Collected</th>
                    <th className="py-2.5 px-4 text-right">Outstanding</th>
                    <th className="py-2.5 px-4 text-right">Attendance Rate</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200 text-sm">
                  {report.classes.map((cls) => (
                    <tr key={cls.class_name} className="hover:bg-slate-50">
                      <td className="py-2.5 px-4 font-semibold text-slate-900">{cls.class_name}</td>
                      <td className="py-2.5 px-4 text-right font-mono text-xs tabular-nums">{cls.active_students}</td>
                      <td className="py-2.5 px-4 text-right font-mono text-xs tabular-nums">{cls.graduated_students}</td>
                      <td className="py-2.5 px-4 text-right font-mono text-xs tabular-nums">{cls.archived_students}</td>
                      <td className="py-2.5 px-4 text-right font-mono text-xs tabular-nums">
                        {formatCurrency(cls.total_billed, 'GHS', 2)}
                      </td>
                      <td className="py-2.5 px-4 text-right font-mono text-xs font-semibold text-[#047857] tabular-nums">
                        {formatCurrency(cls.total_collected, 'GHS', 2)}
                      </td>
                      <td className="py-2.5 px-4 text-right font-mono text-xs tabular-nums text-amber-700">
                        {formatCurrency(cls.outstanding_balance, 'GHS', 2)}
                      </td>
                      <td className="py-2.5 px-4 text-right font-mono text-xs font-semibold tabular-nums">
                        {cls.attendance_rate.toFixed(1)}%
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </>
      )}
    </div>
  );
}

// 3. QUICK FEE COLLECT VIEW
export function QuickFeeCollectView({
  canApprove = true,
  schoolName,
}: {
  canApprove?: boolean;
  schoolName?: string;
}) {
  const [query, setQuery] = useState('');
  const [invoices, setInvoices] = useState<FeeInvoice[]>([]);
  const [loading, setLoading] = useState(true);
  const [lastPaid, setLastPaid] = useState<FeeInvoice | null>(null);
  const [payingId, setPayingId] = useState<number | null>(null);
  const [error, setError] = useState<string | null>(null);

  const loadData = useCallback(async () => {
    setLoading(true);
    try {
      const all = await api.getInvoices('All');
      setInvoices(all.filter((i) => i.status === 'Pending' || i.status === 'Overdue'));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadData();
  }, [loadData]);

  async function handleQuickPay(inv: FeeInvoice) {
    setPayingId(inv.id);
    setError(null);
    try {
      const updated = await api.payInvoice(inv.id);
      setLastPaid({ ...inv, ...updated, status: 'Paid' });
      await loadData();
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Unable to record payment');
    } finally {
      setPayingId(null);
    }
  }

  const q = query.trim().toLowerCase();
  const filtered = invoices.filter(
    (i) =>
      !q ||
      i.student_name.toLowerCase().includes(q) ||
      i.student_code.toLowerCase().includes(q) ||
      i.invoice_number.toLowerCase().includes(q)
  );

  return (
    <div className="space-y-5">
      <div className="bg-white border border-slate-200 rounded-lg p-5 flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div className="relative flex-1 max-w-md">
          <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Scan or type Student ID (e.g. STU-2026-001), name, or invoice #..."
            className="w-full pl-9 pr-3 py-2 text-sm border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#047857]"
          />
        </div>
        <div className="text-xs text-slate-600 font-mono">
          {filtered.length} unpaid invoice{filtered.length === 1 ? '' : 's'} queued · Total:{' '}
          <strong className="text-slate-900">
            {formatCurrency(filtered.reduce((s, i) => s + i.amount, 0), 'GHS', 2)}
          </strong>
        </div>
      </div>

      {lastPaid && (
        <div className="bg-emerald-50 border border-emerald-200 rounded-lg px-4 py-3 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2 text-xs text-emerald-900">
            <CheckCircle2 className="w-4 h-4 text-[#047857]" />
            <span>
              Collected <strong>{formatCurrency(lastPaid.amount, 'GHS', 2)}</strong> from{' '}
              <strong>{lastPaid.student_name}</strong> ({lastPaid.invoice_number}).
            </span>
          </div>
          <button
            type="button"
            onClick={() => downloadInvoiceReceiptPdf(lastPaid, schoolName)}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-white bg-[#047857] hover:bg-[#065f46] rounded-md"
          >
            <Receipt className="w-3.5 h-3.5" />
            <span>Download GH₵ Receipt PDF</span>
          </button>
        </div>
      )}

      {error && <div className="bg-red-50 border border-red-200 text-red-800 text-sm px-4 py-3 rounded-lg">{error}</div>}

      <div className="bg-white border border-slate-200 rounded-lg overflow-hidden">
        {loading ? (
          <div className="p-6 text-sm text-slate-500">Loading unpaid student invoices...</div>
        ) : filtered.length === 0 ? (
          <div className="py-12 text-center">
            <Zap className="w-8 h-8 text-slate-300 mx-auto" />
            <p className="mt-2 text-sm font-semibold text-slate-900">No pending or overdue invoices match</p>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50/70 text-xs font-medium text-slate-500">
                  <th className="py-2.5 px-4">Invoice #</th>
                  <th className="py-2.5 px-4">Student</th>
                  <th className="py-2.5 px-4">Fee Item</th>
                  <th className="py-2.5 px-4">Due Date</th>
                  <th className="py-2.5 px-4 text-right">Amount Due</th>
                  <th className="py-2.5 px-4 text-right">Collect</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200 text-sm">
                {filtered.map((inv) => (
                  <tr key={inv.id} className="hover:bg-slate-50">
                    <td className="py-2.5 px-4 font-mono text-xs text-slate-600">{inv.invoice_number}</td>
                    <td className="py-2.5 px-4 whitespace-nowrap">
                      <div className="flex items-center gap-2.5">
                        <Avatar name={inv.student_name} photoUrl={inv.photo_url} size="xs" />
                        <div>
                          <span className="font-medium text-slate-900">{inv.student_name}</span>
                          <span className="ml-2 font-mono text-xs text-slate-500">{inv.student_code}</span>
                        </div>
                      </div>
                    </td>
                    <td className="py-2.5 px-4 text-slate-700">{inv.description}</td>
                    <td className="py-2.5 px-4 font-mono text-xs text-slate-600">{inv.due_date}</td>
                    <td className="py-2.5 px-4 text-right font-mono text-xs font-semibold tabular-nums text-slate-900">
                      {formatCurrency(inv.amount, 'GHS', 2)}
                    </td>
                    <td className="py-2.5 px-4 text-right">
                      {canApprove && (
                        <button
                          type="button"
                          onClick={() => handleQuickPay(inv)}
                          disabled={payingId === inv.id}
                          className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-white bg-[#047857] hover:bg-[#065f46] rounded-md whitespace-nowrap disabled:opacity-50"
                        >
                          <Zap className="w-3.5 h-3.5" />
                          <span>{payingId === inv.id ? 'Collecting...' : 'Collect & Receipt'}</span>
                        </button>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}

// 4. WHATSAPP FEE REMINDER VIEW
export function WhatsAppReminderView() {
  const [invoices, setInvoices] = useState<FeeInvoice[]>([]);
  const [waLogs, setWaLogs] = useState<NotificationLogItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [sendingId, setSendingId] = useState<number | null>(null);
  const [modalInvoice, setModalInvoice] = useState<FeeInvoice | null>(null);
  const [customMsg, setCustomMsg] = useState('');
  const [dispatchResult, setDispatchResult] = useState<{ url: string; preview: string } | null>(null);
  const [error, setError] = useState<string | null>(null);

  const loadData = useCallback(async () => {
    setLoading(true);
    try {
      const [allInv, logs] = await Promise.all([
        api.getInvoices('All'),
        api.getNotificationLogs().catch(() => [] as NotificationLogItem[]),
      ]);
      setInvoices(allInv.filter((i) => i.status === 'Pending' || i.status === 'Overdue'));
      setWaLogs(logs.filter((l) => l.channel === 'WhatsApp'));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadData();
  }, [loadData]);

  async function handleSendReminder(invoiceId: number, msg?: string) {
    setSendingId(invoiceId);
    setError(null);
    try {
      const res = await api.sendWhatsAppFeeReminder({
        invoice_id: invoiceId,
        custom_message: msg,
      });
      setDispatchResult({
        url: res.whatsapp_url || (res as unknown as { wa_url?: string }).wa_url || '',
        preview: res.message_preview || res.log?.message || 'WhatsApp fee reminder logged.',
      });
      setModalInvoice(null);
      await loadData();
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Unable to send WhatsApp fee reminder');
    } finally {
      setSendingId(null);
    }
  }

  return (
    <div className="space-y-6">
      {dispatchResult && (
        <div className="bg-emerald-50 border border-emerald-200 rounded-lg p-4 space-y-2">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2 text-xs font-semibold text-[#047857]">
              <CheckCircle2 className="w-4 h-4" />
              <span>WhatsApp Reminder Logged &amp; Ready to Open</span>
            </div>
            {dispatchResult.url && (
              <a
                href={dispatchResult.url}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-white bg-[#047857] hover:bg-[#065f46] rounded-md"
              >
                <Send className="w-3.5 h-3.5" />
                <span>Open in WhatsApp</span>
              </a>
            )}
          </div>
          <p className="text-xs text-slate-700 bg-white border border-emerald-100 rounded p-2.5">
            {dispatchResult.preview}
          </p>
        </div>
      )}

      {error && <div className="bg-red-50 border border-red-200 text-red-800 text-sm px-4 py-3 rounded-lg">{error}</div>}

      <section className="bg-white border border-slate-200 rounded-lg overflow-hidden">
        <div className="px-5 py-3.5 border-b border-slate-200 flex items-center justify-between">
          <h2 className="font-display text-sm font-semibold text-slate-900">
            Unpaid Invoices Ready for WhatsApp Guardian Follow-up
          </h2>
          <span className="text-xs font-mono text-slate-500">{invoices.length} invoices</span>
        </div>
        {loading ? (
          <div className="p-6 text-sm text-slate-500">Loading overdue and pending accounts...</div>
        ) : invoices.length === 0 ? (
          <div className="py-10 text-center text-xs text-slate-500">
            All student fee invoices are currently settled.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50/70 text-xs font-medium text-slate-500">
                  <th className="py-2.5 px-4">Invoice</th>
                  <th className="py-2.5 px-4">Student</th>
                  <th className="py-2.5 px-4">Due Date</th>
                  <th className="py-2.5 px-4 text-right">Amount</th>
                  <th className="py-2.5 px-4">Status</th>
                  <th className="py-2.5 px-4 text-right">Reminder</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200 text-sm">
                {invoices.map((inv) => (
                  <tr key={inv.id} className="hover:bg-slate-50">
                    <td className="py-2.5 px-4 font-mono text-xs text-slate-600">{inv.invoice_number}</td>
                    <td className="py-2.5 px-4 font-medium text-slate-900">
                      {inv.student_name}{' '}
                      <span className="font-mono text-xs text-slate-500">({inv.grade_level})</span>
                    </td>
                    <td className="py-2.5 px-4 font-mono text-xs text-slate-600">{inv.due_date}</td>
                    <td className="py-2.5 px-4 text-right font-mono text-xs font-semibold tabular-nums">
                      {formatCurrency(inv.amount, 'GHS', 2)}
                    </td>
                    <td className="py-2.5 px-4 text-xs font-medium text-amber-700">{inv.status}</td>
                    <td className="py-2.5 px-4 text-right whitespace-nowrap">
                      <div className="inline-flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => {
                            setModalInvoice(inv);
                            setCustomMsg(
                              `Dear Parent/Guardian, kindly settle ${inv.invoice_number} (${inv.description}) of GHS ${inv.amount.toFixed(2)} for ${inv.student_name} due ${inv.due_date}. Thank you.`
                            );
                          }}
                          className="px-2.5 py-1 text-xs font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 rounded"
                        >
                          Preview
                        </button>
                        <button
                          type="button"
                          onClick={() => handleSendReminder(inv.id)}
                          disabled={sendingId === inv.id}
                          className="inline-flex items-center gap-1 px-3 py-1 text-xs font-semibold text-white bg-[#047857] hover:bg-[#065f46] rounded disabled:opacity-50"
                        >
                          <MessageSquare className="w-3.5 h-3.5" />
                          <span>{sendingId === inv.id ? 'Sending...' : 'Send WhatsApp'}</span>
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      {waLogs.length > 0 && (
        <section className="bg-white border border-slate-200 rounded-lg overflow-hidden">
          <div className="px-5 py-3 border-b border-slate-200">
            <h3 className="font-display text-sm font-semibold text-slate-900">Recent WhatsApp Dispatches</h3>
          </div>
          <div className="divide-y divide-slate-200">
            {waLogs.slice(0, 8).map((l) => (
              <div key={l.id} className="px-5 py-3 text-xs space-y-1">
                <div className="flex items-center justify-between">
                  <span className="font-semibold text-slate-900">{l.recipient}</span>
                  <span className="font-mono text-slate-500">{l.sent_at.slice(0, 16).replace('T', ' ')}</span>
                </div>
                <p className="text-slate-600">{l.message}</p>
              </div>
            ))}
          </div>
        </section>
      )}

      <Modal
        open={Boolean(modalInvoice)}
        onClose={() => setModalInvoice(null)}
        title="Customize WhatsApp Fee Reminder"
        subtitle={modalInvoice ? `${modalInvoice.invoice_number} · ${modalInvoice.student_name}` : ''}
      >
        <div className="space-y-4">
          <textarea
            rows={4}
            value={customMsg}
            onChange={(e) => setCustomMsg(e.target.value)}
            className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg"
          />
          <div className="flex justify-end gap-2">
            <button type="button" onClick={() => setModalInvoice(null)} className="px-4 py-2 text-xs text-slate-700">
              Cancel
            </button>
            <button
              type="button"
              onClick={() => modalInvoice && handleSendReminder(modalInvoice.id, customMsg)}
              className="px-4 py-2 text-xs font-semibold text-white bg-[#047857] rounded-lg"
            >
              Generate &amp; Log Reminder
            </button>
          </div>
        </div>
      </Modal>
    </div>
  );
}

// 5. IMMUTABLE FEE DELETION LOG VIEW
export function FeeDeletionLogView() {
  const [logs, setLogs] = useState<FeeDeletionLog[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    api
      .getFeeDeletionLogs()
      .then(setLogs)
      .finally(() => setLoading(false));
  }, []);

  return (
    <div className="space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <p className="text-sm text-slate-600">
          Tamper-evident audit register of all voided or deleted fee invoices, reasons, and responsible staff.
        </p>
        <button
          type="button"
          onClick={() =>
            downloadCsv(
              'fee_deletion_audit_log.csv',
              ['Invoice #', 'Student Code', 'Student Name', 'Amount (GHS)', 'Reason', 'Deleted By', 'Timestamp'],
              logs.map((l) => [
                l.invoice_number,
                l.student_code,
                l.student_name,
                l.amount.toFixed(2),
                l.reason,
                l.deleted_by,
                l.deleted_at,
              ])
            )
          }
          className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-200 hover:bg-slate-50 rounded-lg whitespace-nowrap shrink-0"
        >
          <Download className="w-4 h-4" />
          <span>Export Audit CSV</span>
        </button>
      </div>

      <div className="bg-white border border-slate-200 rounded-lg overflow-hidden">
        {loading ? (
          <div className="p-6 text-sm text-slate-500">Loading fee deletion audit log...</div>
        ) : logs.length === 0 ? (
          <div className="py-12 text-center">
            <ShieldCheck className="w-8 h-8 text-slate-300 mx-auto" />
            <p className="mt-2.5 text-sm font-semibold text-slate-900">No voided fee invoices recorded</p>
            <p className="mt-1 text-xs text-slate-500">
              Any invoice voided in Fee Collection automatically creates a permanent audit entry here.
            </p>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50/70 text-xs font-medium text-slate-500">
                  <th className="py-2.5 px-4">Voided At</th>
                  <th className="py-2.5 px-4">Invoice #</th>
                  <th className="py-2.5 px-4">Student</th>
                  <th className="py-2.5 px-4 text-right">Amount</th>
                  <th className="py-2.5 px-4">Void Reason</th>
                  <th className="py-2.5 px-4">Authorized By</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200 text-sm">
                {logs.map((l) => (
                  <tr key={l.id} className="hover:bg-slate-50">
                    <td className="py-2.5 px-4 font-mono text-xs text-slate-500 whitespace-nowrap">
                      {l.deleted_at.slice(0, 16).replace('T', ' ')}
                    </td>
                    <td className="py-2.5 px-4 font-mono text-xs font-semibold text-slate-800">{l.invoice_number}</td>
                    <td className="py-2.5 px-4">
                      <span className="font-medium text-slate-900">{l.student_name}</span>
                      <span className="ml-2 font-mono text-xs text-slate-500">{l.student_code}</span>
                    </td>
                    <td className="py-2.5 px-4 text-right font-mono text-xs font-semibold text-red-700 tabular-nums">
                      {formatCurrency(l.amount, 'GHS', 2)}
                    </td>
                    <td className="py-2.5 px-4 text-xs text-slate-700">{l.reason}</td>
                    <td className="py-2.5 px-4 text-xs font-medium text-slate-800">{l.deleted_by}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}

// 6. ATTENDANCE REPORT VIEW
export function AttendanceReportView({ activeClassNames }: { activeClassNames: string[] }) {
  const [gradeFilter, setGradeFilter] = useState('All');
  const [fromDate, setFromDate] = useState(new Date(Date.now() - 30 * 86400000).toISOString().slice(0, 10));
  const [toDate, setToDate] = useState(new Date().toISOString().slice(0, 10));
  const [rows, setRows] = useState<AttendanceReportRow[]>([]);
  const [loading, setLoading] = useState(true);

  const loadData = useCallback(async () => {
    setLoading(true);
    try {
      setRows(await api.getAttendanceReport({ grade_level: gradeFilter, from: fromDate, to: toDate }));
    } finally {
      setLoading(false);
    }
  }, [gradeFilter, fromDate, toDate]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  return (
    <div className="space-y-5">
      <div className="bg-white border border-slate-200 rounded-lg p-4 flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-3">
          <select
            value={gradeFilter}
            onChange={(e) => setGradeFilter(e.target.value)}
            className="px-3 py-2 text-sm bg-white border border-slate-200 rounded-lg"
          >
            <option value="All">All Classes</option>
            {activeClassNames.map((c) => (
              <option key={c} value={c}>
                {c}
              </option>
            ))}
          </select>
          <input
            type="date"
            value={fromDate}
            onChange={(e) => setFromDate(e.target.value)}
            className="px-3 py-2 text-sm font-mono border border-slate-200 rounded-lg"
          />
          <span className="text-xs text-slate-400">to</span>
          <input
            type="date"
            value={toDate}
            onChange={(e) => setToDate(e.target.value)}
            className="px-3 py-2 text-sm font-mono border border-slate-200 rounded-lg"
          />
        </div>
        <button
          type="button"
          onClick={() =>
            downloadCsv(
              `attendance_report_${fromDate}_to_${toDate}.csv`,
              ['Student ID', 'Student Name', 'Class', 'Present', 'Late', 'Absent', 'Excused', 'Total Days', 'Rate %'],
              rows.map((r) => [
                r.student_code,
                r.student_name,
                `${r.grade_level}${r.section}`,
                r.present,
                r.late,
                r.absent,
                r.excused,
                r.total,
                `${r.attendance_rate.toFixed(1)}%`,
              ])
            )
          }
          className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-[#047857] hover:bg-[#065f46] rounded-lg whitespace-nowrap"
        >
          <Download className="w-4 h-4" />
          <span>Export CSV</span>
        </button>
      </div>

      <div className="bg-white border border-slate-200 rounded-lg overflow-hidden">
        {loading ? (
          <div className="p-6 text-sm text-slate-500">Compiling attendance statistics...</div>
        ) : rows.length === 0 ? (
          <div className="py-12 text-center text-xs text-slate-500">No student attendance records in this range.</div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50/70 text-xs font-medium text-slate-500">
                  <th className="py-2.5 px-4">Student ID</th>
                  <th className="py-2.5 px-4">Student Name</th>
                  <th className="py-2.5 px-4">Class</th>
                  <th className="py-2.5 px-4 text-right">Present</th>
                  <th className="py-2.5 px-4 text-right">Late</th>
                  <th className="py-2.5 px-4 text-right">Absent</th>
                  <th className="py-2.5 px-4 text-right">Excused</th>
                  <th className="py-2.5 px-4 text-right">Rate</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200 text-sm">
                {rows.map((r) => (
                  <tr key={r.student_id} className="hover:bg-slate-50">
                    <td className="py-2.5 px-4 font-mono text-xs text-slate-600">{r.student_code}</td>
                    <td className="py-2.5 px-4 font-medium text-slate-900 whitespace-nowrap">
                      <div className="flex items-center gap-2.5">
                        <Avatar name={r.student_name} photoUrl={r.photo_url} size="xs" />
                        <span>{r.student_name}</span>
                      </div>
                    </td>
                    <td className="py-2.5 px-4 text-xs text-slate-600">
                      {r.grade_level}
                      {r.section}
                    </td>
                    <td className="py-2.5 px-4 text-right font-mono text-xs text-[#047857] tabular-nums">{r.present}</td>
                    <td className="py-2.5 px-4 text-right font-mono text-xs text-amber-700 tabular-nums">{r.late}</td>
                    <td className="py-2.5 px-4 text-right font-mono text-xs text-red-700 tabular-nums">{r.absent}</td>
                    <td className="py-2.5 px-4 text-right font-mono text-xs text-slate-600 tabular-nums">{r.excused}</td>
                    <td className="py-2.5 px-4 text-right font-mono text-xs font-bold tabular-nums">
                      {r.attendance_rate.toFixed(1)}%
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}

// 7. EXAMINATIONS & SCHEDULE VIEW
export function ExamScheduleView({
  activeClassNames,
  canCreate = false,
  canDelete = false,
}: {
  activeClassNames: string[];
  canCreate?: boolean;
  canDelete?: boolean;
}) {
  const [term, setTerm] = useState('Term 2');
  const [schedules, setSchedules] = useState<ExamScheduleItem[]>([]);
  const [courses, setCourses] = useState<Course[]>([]);
  const [modalOpen, setModalOpen] = useState(false);
  const [form, setForm] = useState({
    exam_name: 'End of Term 2 Examination',
    term: 'Term 2',
    class_name: activeClassNames[0] || 'Basic 4',
    course_id: '',
    exam_date: new Date(Date.now() + 7 * 86400000).toISOString().slice(0, 10),
    start_time: '09:00',
    end_time: '11:00',
    room: 'Main Hall',
    invigilator: '',
  });

  const loadData = useCallback(async () => {
    const [list, courseList] = await Promise.all([
      api.getExamSchedules({ term }),
      api.getCourses(),
    ]);
    setSchedules(list);
    setCourses(courseList);
  }, [term]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  async function handleCreate(e: React.FormEvent) {
    e.preventDefault();
    await api.createExamSchedule({
      ...form,
      course_id: form.course_id ? Number(form.course_id) : null,
    });
    setModalOpen(false);
    await loadData();
  }

  return (
    <div className="space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <select
          value={term}
          onChange={(e) => setTerm(e.target.value)}
          className="px-3 py-2 text-sm bg-white border border-slate-200 rounded-lg self-start"
        >
          <option value="Term 1">Term 1</option>
          <option value="Term 2">Term 2</option>
          <option value="Term 3">Term 3</option>
        </select>
        {canCreate && (
          <button
            type="button"
            onClick={() =>
              setModalOpen(true)
            }
            className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-[#047857] hover:bg-[#065f46] rounded-lg whitespace-nowrap shrink-0"
          >
            <Plus className="w-4 h-4" />
            <span>Schedule Exam Paper</span>
          </button>
        )}
      </div>

      <div className="bg-white border border-slate-200 rounded-lg overflow-hidden">
        {schedules.length === 0 ? (
          <div className="py-12 text-center">
            <CalendarClock className="w-8 h-8 text-slate-300 mx-auto" />
            <p className="mt-2.5 text-sm font-semibold text-slate-900">No exam papers scheduled for {term}</p>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50/70 text-xs font-medium text-slate-500">
                  <th className="py-2.5 px-4">Date &amp; Time</th>
                  <th className="py-2.5 px-4">Exam &amp; Subject</th>
                  <th className="py-2.5 px-4">Class</th>
                  <th className="py-2.5 px-4">Room</th>
                  <th className="py-2.5 px-4">Invigilator</th>
                  {canDelete && <th className="py-2.5 px-4 text-right">Action</th>}
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200 text-sm">
                {schedules.map((es) => (
                  <tr key={es.id} className="hover:bg-slate-50">
                    <td className="py-2.5 px-4 font-mono text-xs text-slate-700 whitespace-nowrap">
                      {es.exam_date} · {es.start_time}–{es.end_time}
                    </td>
                    <td className="py-2.5 px-4">
                      <span className="font-medium text-slate-900">{es.course_title || es.exam_name}</span>
                      <span className="block text-xs text-slate-500">{es.exam_name}</span>
                    </td>
                    <td className="py-2.5 px-4 font-semibold text-xs text-slate-800">{es.class_name}</td>
                    <td className="py-2.5 px-4 text-xs text-slate-600">{es.room}</td>
                    <td className="py-2.5 px-4 text-xs text-slate-600">{es.invigilator || '—'}</td>
                    {canDelete && (
                      <td className="py-2.5 px-4 text-right">
                        <button
                          type="button"
                          onClick={() => api.deleteExamSchedule(es.id).then(loadData)}
                          className="p-1.5 text-slate-400 hover:text-red-700 rounded"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      </td>
                    )}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      <Modal open={modalOpen} onClose={() => setModalOpen(false)} title="Schedule Examination Paper">
        <form onSubmit={handleCreate} className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div className="sm:col-span-2">
              <label className="block text-xs font-medium text-slate-700 mb-1">Exam Title *</label>
              <input
                required
                type="text"
                value={form.exam_name}
                onChange={(e) => setForm({ ...form, exam_name: e.target.value })}
                className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Class</label>
              <select
                value={form.class_name}
                onChange={(e) => setForm({ ...form, class_name: e.target.value })}
                className="w-full px-3 py-2 text-sm bg-white border border-slate-200 rounded-lg"
              >
                {activeClassNames.map((c) => (
                  <option key={c} value={c}>
                    {c}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Subject</label>
              <select
                value={form.course_id}
                onChange={(e) => setForm({ ...form, course_id: e.target.value })}
                className="w-full px-3 py-2 text-sm bg-white border border-slate-200 rounded-lg"
              >
                <option value="">General Paper</option>
                {courses.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.course_code} — {c.title}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Exam Date *</label>
              <input
                required
                type="date"
                value={form.exam_date}
                onChange={(e) => setForm({ ...form, exam_date: e.target.value })}
                className="w-full px-3 py-2 text-sm font-mono border border-slate-200 rounded-lg"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Room / Hall</label>
              <input
                type="text"
                value={form.room}
                onChange={(e) => setForm({ ...form, room: e.target.value })}
                className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Start Time</label>
              <input
                type="time"
                value={form.start_time}
                onChange={(e) => setForm({ ...form, start_time: e.target.value })}
                className="w-full px-3 py-2 text-sm font-mono border border-slate-200 rounded-lg"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">End Time</label>
              <input
                type="time"
                value={form.end_time}
                onChange={(e) => setForm({ ...form, end_time: e.target.value })}
                className="w-full px-3 py-2 text-sm font-mono border border-slate-200 rounded-lg"
              />
            </div>
            <div className="sm:col-span-2">
              <label className="block text-xs font-medium text-slate-700 mb-1">Invigilator</label>
              <input
                type="text"
                value={form.invigilator}
                onChange={(e) => setForm({ ...form, invigilator: e.target.value })}
                className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg"
              />
            </div>
          </div>
          <div className="flex justify-end gap-2 pt-3 border-t border-slate-200">
            <button type="button" onClick={() => setModalOpen(false)} className="px-4 py-2 text-xs text-slate-700">
              Cancel
            </button>
            <button type="submit" className="px-4 py-2 text-xs font-semibold text-white bg-[#047857] rounded-lg">
              Save Exam Schedule
            </button>
          </div>
        </form>
      </Modal>
    </div>
  );
}

// 8. CLASS RESULTS BROADSHEET VIEW (WITH COMPETITION RANKING & BULK PDF)
export function ClassResultsView({
  activeClassNames,
  canExport = true,
  onOpenStudentReport,
}: {
  activeClassNames: string[];
  canExport?: boolean;
  onOpenStudentReport?: (studentId: number, term: string) => void;
}) {
  const [gradeLevel, setGradeLevel] = useState(activeClassNames[0] || 'Basic 4');
  const [term, setTerm] = useState('Term 2');
  const [data, setData] = useState<ClassResultsResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [bulkBusy, setBulkBusy] = useState(false);

  useEffect(() => {
    if (activeClassNames.length > 0 && !activeClassNames.includes(gradeLevel)) {
      setGradeLevel(activeClassNames[0]);
    }
  }, [activeClassNames, gradeLevel]);

  const loadData = useCallback(async () => {
    setLoading(true);
    try {
      setData(await api.getClassResults(gradeLevel, term));
    } finally {
      setLoading(false);
    }
  }, [gradeLevel, term]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  async function handleBulkPdf() {
    setBulkBusy(true);
    try {
      const bulk = await api.getBulkTerminalReports(gradeLevel, term);
      if (!bulk.reports || bulk.reports.length === 0) return;
      const doc = new jsPDF({ orientation: 'portrait', unit: 'pt', format: 'a4' });
      bulk.reports.forEach((rep, idx) => {
        if (idx > 0) doc.addPage();
        appendTerminalReportToDoc(doc, rep);
      });
      doc.save(`${gradeLevel.replace(/\s+/g, '_')}_${term.replace(/\s+/g, '_')}_bulk_report_cards.pdf`);
    } finally {
      setBulkBusy(false);
    }
  }

  return (
    <div className="space-y-5">
      <div className="bg-white border border-slate-200 rounded-lg p-4 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div className="flex flex-wrap items-center gap-3">
          <select
            value={gradeLevel}
            onChange={(e) => setGradeLevel(e.target.value)}
            className="px-3 py-2 text-sm bg-white border border-slate-200 rounded-lg"
          >
            {activeClassNames.map((c) => (
              <option key={c} value={c}>
                {c}
              </option>
            ))}
          </select>
          <select
            value={term}
            onChange={(e) => setTerm(e.target.value)}
            className="px-3 py-2 text-sm bg-white border border-slate-200 rounded-lg"
          >
            <option value="Term 1">Term 1</option>
            <option value="Term 2">Term 2</option>
            <option value="Term 3">Term 3</option>
          </select>
          {data && (
            <span className="text-xs font-mono text-slate-500">
              Ranking Policy: {data.ranking_policy}
            </span>
          )}
        </div>

        {canExport && data && (
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() =>
                downloadCsv(
                  `class_broadsheet_${gradeLevel.replace(/\s+/g, '_')}_${term.replace(/\s+/g, '_')}.csv`,
                  [
                    'Position',
                    'Student ID',
                    'Student Name',
                    ...data.subjects.map((s) => s.title),
                    'Total Marks',
                    'Average %',
                    'Remark',
                  ],
                  data.rows.map((r) => [
                    r.position,
                    r.student_code,
                    r.student_name,
                    ...data.subjects.map((s) => r.subject_scores[String(s.id)] ?? '—'),
                    r.total_marks.toFixed(1),
                    r.average_score.toFixed(1),
                    r.overall_remark,
                  ])
                )
              }
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-200 hover:bg-slate-50 rounded-lg whitespace-nowrap"
            >
              <Download className="w-4 h-4" />
              <span>Broadsheet CSV</span>
            </button>
            <button
              type="button"
              onClick={handleBulkPdf}
              disabled={bulkBusy || data.rows.length === 0}
              className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-[#047857] hover:bg-[#065f46] rounded-lg whitespace-nowrap disabled:opacity-50"
            >
              <Files className="w-4 h-4" />
              <span>{bulkBusy ? 'Generating Class PDF...' : 'Download All Class Report Cards PDF'}</span>
            </button>
          </div>
        )}
      </div>

      <div className="bg-white border border-slate-200 rounded-lg overflow-hidden">
        {loading || !data ? (
          <div className="p-6 text-sm text-slate-500">Computing class broadsheet...</div>
        ) : data.rows.length === 0 ? (
          <div className="py-12 text-center">
            <FileSpreadsheet className="w-8 h-8 text-slate-300 mx-auto" />
            <p className="mt-2.5 text-sm font-semibold text-slate-900">No students enrolled in {gradeLevel}</p>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50/70 text-xs font-medium text-slate-500">
                  <th className="py-2.5 px-3">Pos</th>
                  <th className="py-2.5 px-3">Student</th>
                  {data.subjects.map((sub) => (
                    <th key={sub.id} className="py-2.5 px-3 text-right whitespace-nowrap">
                      {sub.course_code}
                    </th>
                  ))}
                  <th className="py-2.5 px-3 text-right">Total</th>
                  <th className="py-2.5 px-3 text-right">Avg %</th>
                  <th className="py-2.5 px-3">Remark</th>
                  {onOpenStudentReport && <th className="py-2.5 px-3 text-right">Report</th>}
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200 text-xs">
                {data.rows.map((r) => (
                  <tr key={r.student_id} className="hover:bg-slate-50">
                    <td className="py-2.5 px-3 font-mono font-bold text-[#047857]">{r.position}</td>
                    <td className="py-2.5 px-3 whitespace-nowrap">
                      <span className="font-semibold text-slate-900">{r.student_name}</span>
                      <span className="ml-1.5 font-mono text-slate-500">{r.student_code}</span>
                    </td>
                    {data.subjects.map((sub) => (
                      <td key={sub.id} className="py-2.5 px-3 text-right font-mono tabular-nums text-slate-700">
                        {r.subject_scores[String(sub.id)] !== undefined
                          ? r.subject_scores[String(sub.id)].toFixed(1)
                          : '—'}
                      </td>
                    ))}
                    <td className="py-2.5 px-3 text-right font-mono font-bold tabular-nums text-slate-900">
                      {r.total_marks.toFixed(1)}
                    </td>
                    <td className="py-2.5 px-3 text-right font-mono font-semibold tabular-nums text-[#047857]">
                      {r.average_score.toFixed(1)}%
                    </td>
                    <td className="py-2.5 px-3 font-medium text-slate-700">{r.overall_remark}</td>
                    {onOpenStudentReport && (
                      <td className="py-2.5 px-3 text-right">
                        <button
                          type="button"
                          onClick={() => onOpenStudentReport(r.student_id, term)}
                          className="px-2 py-1 text-xs font-medium text-[#047857] bg-emerald-50 hover:bg-emerald-100 rounded"
                        >
                          Card
                        </button>
                      </td>
                    )}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}

// 9. CLASS-SUBJECT MAPPING VIEW
export function ClassSubjectMapView({
  activeClassNames,
  canCreate = false,
  canDelete = false,
}: {
  activeClassNames: string[];
  canCreate?: boolean;
  canDelete?: boolean;
}) {
  const [classFilter, setClassFilter] = useState('All');
  const [maps, setMaps] = useState<ClassSubjectMappingItem[]>([]);
  const [courses, setCourses] = useState<Course[]>([]);
  const [teachers, setTeachers] = useState<Teacher[]>([]);
  const [formOpen, setFormOpen] = useState(false);
  const [form, setForm] = useState({
    class_name: activeClassNames[0] || 'Basic 4',
    course_id: '',
    teacher_id: '',
    is_mandatory: true,
  });

  const loadData = useCallback(async () => {
    const [mData, cData, tData] = await Promise.all([
      api.getClassSubjectMaps(classFilter),
      api.getCourses(),
      api.getTeachers({ staff_type: 'Teaching' }).catch(() => [] as Teacher[]),
    ]);
    setMaps(mData);
    setCourses(cData);
    setTeachers(tData);
  }, [classFilter]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  async function handleSave(e: React.FormEvent) {
    e.preventDefault();
    if (!form.course_id) return;
    await api.saveClassSubjectMap({
      class_name: form.class_name,
      course_id: Number(form.course_id),
      teacher_id: form.teacher_id ? Number(form.teacher_id) : null,
      is_mandatory: form.is_mandatory,
    });
    setFormOpen(false);
    await loadData();
  }

  return (
    <div className="space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <select
          value={classFilter}
          onChange={(e) => setClassFilter(e.target.value)}
          className="px-3 py-2 text-sm bg-white border border-slate-200 rounded-lg self-start"
        >
          <option value="All">All Classes</option>
          {activeClassNames.map((c) => (
            <option key={c} value={c}>
              {c}
            </option>
          ))}
        </select>

        {canCreate && (
          <button
            type="button"
            onClick={() => {
              setForm({
                class_name: activeClassNames[0] || 'Basic 4',
                course_id: courses[0] ? String(courses[0].id) : '',
                teacher_id: teachers[0] ? String(teachers[0].id) : '',
                is_mandatory: true,
              });
              setFormOpen(true);
            }}
            className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-[#047857] hover:bg-[#065f46] rounded-lg whitespace-nowrap shrink-0"
          >
            <Link2 className="w-4 h-4" />
            <span>Map Subject to Class</span>
          </button>
        )}
      </div>

      <div className="bg-white border border-slate-200 rounded-lg overflow-hidden">
        {maps.length === 0 ? (
          <div className="py-12 text-center text-xs text-slate-500">
            No class-subject mappings configured yet.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50/70 text-xs font-medium text-slate-500">
                  <th className="py-2.5 px-4">Class</th>
                  <th className="py-2.5 px-4">Subject Code</th>
                  <th className="py-2.5 px-4">Subject Title</th>
                  <th className="py-2.5 px-4">Assigned Teacher</th>
                  <th className="py-2.5 px-4">Requirement</th>
                  {canDelete && <th className="py-2.5 px-4 text-right">Action</th>}
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200 text-sm">
                {maps.map((m) => (
                  <tr key={m.id} className="hover:bg-slate-50">
                    <td className="py-2.5 px-4 font-semibold text-slate-900">{m.class_name}</td>
                    <td className="py-2.5 px-4 font-mono text-xs text-slate-600">{m.course_code}</td>
                    <td className="py-2.5 px-4 text-slate-800">{m.course_title}</td>
                    <td className="py-2.5 px-4 text-xs text-slate-700">{m.teacher_name}</td>
                    <td className="py-2.5 px-4 text-xs font-medium text-[#047857]">
                      {m.is_mandatory ? 'Core / Mandatory' : 'Elective'}
                    </td>
                    {canDelete && (
                      <td className="py-2.5 px-4 text-right">
                        <button
                          type="button"
                          onClick={() => api.deleteClassSubjectMap(m.id).then(loadData)}
                          className="p-1.5 text-slate-400 hover:text-red-700 rounded"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      </td>
                    )}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      <Modal open={formOpen} onClose={() => setFormOpen(false)} title="Assign Subject to Class">
        <form onSubmit={handleSave} className="space-y-4">
          <div className="space-y-3">
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Class Level</label>
              <select
                value={form.class_name}
                onChange={(e) => setForm({ ...form, class_name: e.target.value })}
                className="w-full px-3 py-2 text-sm bg-white border border-slate-200 rounded-lg"
              >
                {activeClassNames.map((c) => (
                  <option key={c} value={c}>
                    {c}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Subject</label>
              <select
                required
                value={form.course_id}
                onChange={(e) => setForm({ ...form, course_id: e.target.value })}
                className="w-full px-3 py-2 text-sm bg-white border border-slate-200 rounded-lg"
              >
                {courses.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.course_code} — {c.title} ({c.grade_level})
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Subject Teacher</label>
              <select
                value={form.teacher_id}
                onChange={(e) => setForm({ ...form, teacher_id: e.target.value })}
                className="w-full px-3 py-2 text-sm bg-white border border-slate-200 rounded-lg"
              >
                <option value="">Unassigned</option>
                {teachers.map((t) => (
                  <option key={t.id} value={t.id}>
                    {t.first_name} {t.last_name} ({t.department})
                  </option>
                ))}
              </select>
            </div>
            <label className="flex items-center gap-2 text-xs font-medium text-slate-700">
              <input
                type="checkbox"
                checked={form.is_mandatory}
                onChange={(e) => setForm({ ...form, is_mandatory: e.target.checked })}
                className="rounded border-slate-300 text-[#047857]"
              />
              <span>Core / Mandatory subject for class</span>
            </label>
          </div>
          <div className="flex justify-end gap-2 pt-3 border-t border-slate-200">
            <button type="button" onClick={() => setFormOpen(false)} className="px-4 py-2 text-xs text-slate-700">
              Cancel
            </button>
            <button type="submit" className="px-4 py-2 text-xs font-semibold text-white bg-[#047857] rounded-lg">
              Save Mapping
            </button>
          </div>
        </form>
      </Modal>
    </div>
  );
}

// 10. SALARY REPORT VIEW
export function SalaryReportView({ canExport = true }: { canExport?: boolean }) {
  const [month, setMonth] = useState(new Date().toISOString().slice(0, 7));
  const [records, setRecords] = useState<PayrollRecord[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    setLoading(true);
    api
      .getPayroll(month)
      .then(setRecords)
      .finally(() => setLoading(false));
  }, [month]);

  const teachingTotal = records
    .filter((r) => r.staff_type === 'Teaching')
    .reduce((s, r) => s + r.net_pay, 0);
  const nonTeachingTotal = records
    .filter((r) => r.staff_type === 'Non-Teaching')
    .reduce((s, r) => s + r.net_pay, 0);
  const paidTotal = records.filter((r) => r.status === 'Paid').reduce((s, r) => s + r.net_pay, 0);
  const pendingTotal = records.filter((r) => r.status !== 'Paid').reduce((s, r) => s + r.net_pay, 0);

  return (
    <div className="space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <input
          type="month"
          value={month}
          onChange={(e) => setMonth(e.target.value)}
          className="px-3 py-2 text-sm font-mono bg-white border border-slate-200 rounded-lg self-start"
        />
        {canExport && records.length > 0 && (
          <button
            type="button"
            onClick={() =>
              downloadCsv(
                `salary_report_${month}.csv`,
                ['Code', 'Staff Name', 'Category', 'Designation', 'Basic', 'Allowances', 'Deductions', 'Net Pay', 'Status'],
                records.map((r) => [
                  r.employee_code,
                  r.staff_name,
                  r.staff_type,
                  r.designation,
                  r.basic_salary.toFixed(2),
                  r.allowances.toFixed(2),
                  r.deductions.toFixed(2),
                  r.net_pay.toFixed(2),
                  r.status,
                ])
              )
            }
            className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-[#047857] hover:bg-[#065f46] rounded-lg whitespace-nowrap"
          >
            <Download className="w-4 h-4" />
            <span>Export Salary CSV</span>
          </button>
        )}
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 bg-white border border-slate-200 rounded-lg divide-y sm:divide-y-0 sm:divide-x divide-slate-200">
        <div className="p-5">
          <p className="text-xs text-slate-500">Teaching Staff Payroll</p>
          <p className="mt-1.5 text-xl font-mono font-semibold text-slate-900 tabular-nums">
            {formatCurrency(teachingTotal, 'GHS', 2)}
          </p>
        </div>
        <div className="p-5">
          <p className="text-xs text-slate-500">Non-Teaching Staff Payroll</p>
          <p className="mt-1.5 text-xl font-mono font-semibold text-slate-900 tabular-nums">
            {formatCurrency(nonTeachingTotal, 'GHS', 2)}
          </p>
        </div>
        <div className="p-5">
          <p className="text-xs text-slate-500">Disbursed</p>
          <p className="mt-1.5 text-xl font-mono font-semibold text-[#047857] tabular-nums">
            {formatCurrency(paidTotal, 'GHS', 2)}
          </p>
        </div>
        <div className="p-5">
          <p className="text-xs text-slate-500">Pending Disbursement</p>
          <p className="mt-1.5 text-xl font-mono font-semibold text-amber-700 tabular-nums">
            {formatCurrency(pendingTotal, 'GHS', 2)}
          </p>
        </div>
      </div>

      <div className="bg-white border border-slate-200 rounded-lg overflow-hidden">
        {loading ? (
          <div className="p-6 text-sm text-slate-500">Loading salary report...</div>
        ) : records.length === 0 ? (
          <div className="py-12 text-center">
            <Wallet className="w-8 h-8 text-slate-300 mx-auto" />
            <p className="mt-2.5 text-sm font-semibold text-slate-900">No payroll records for {month}</p>
            <p className="mt-1 text-xs text-slate-500">Generate monthly payroll first in Salary &amp; Payroll.</p>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50/70 text-xs font-medium text-slate-500">
                  <th className="py-2.5 px-4">Code</th>
                  <th className="py-2.5 px-4">Staff Member</th>
                  <th className="py-2.5 px-4">Category</th>
                  <th className="py-2.5 px-4 text-right">Basic</th>
                  <th className="py-2.5 px-4 text-right">Allowances</th>
                  <th className="py-2.5 px-4 text-right">Deductions</th>
                  <th className="py-2.5 px-4 text-right">Net Pay</th>
                  <th className="py-2.5 px-4">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200 text-sm">
                {records.map((r) => (
                  <tr key={r.id} className="hover:bg-slate-50">
                    <td className="py-2.5 px-4 font-mono text-xs text-slate-600">{r.employee_code}</td>
                    <td className="py-2.5 px-4 font-medium text-slate-900 whitespace-nowrap">
                      <div className="flex items-center gap-2.5">
                        <Avatar name={r.staff_name} photoUrl={r.photo_url} size="xs" />
                        <div>
                          <span>{r.staff_name}</span>
                          <span className="block text-xs font-normal text-slate-500">{r.designation}</span>
                        </div>
                      </div>
                    </td>
                    <td className="py-2.5 px-4 text-xs text-slate-700">{r.staff_type}</td>
                    <td className="py-2.5 px-4 text-right font-mono text-xs tabular-nums">
                      {formatCurrency(r.basic_salary, 'GHS', 2)}
                    </td>
                    <td className="py-2.5 px-4 text-right font-mono text-xs tabular-nums text-emerald-700">
                      +{formatCurrency(r.allowances, 'GHS', 2)}
                    </td>
                    <td className="py-2.5 px-4 text-right font-mono text-xs tabular-nums text-slate-600">
                      -{formatCurrency(r.deductions, 'GHS', 2)}
                    </td>
                    <td className="py-2.5 px-4 text-right font-mono text-xs font-bold tabular-nums text-slate-900">
                      {formatCurrency(r.net_pay, 'GHS', 2)}
                    </td>
                    <td className="py-2.5 px-4 text-xs">
                      {r.status === 'Paid' ? (
                        <span className="inline-flex items-center gap-1 font-medium text-emerald-700">
                          <CheckCircle2 className="w-3.5 h-3.5" />
                          <span>Paid</span>
                        </span>
                      ) : (
                        <span className="inline-flex items-center gap-1 font-medium text-amber-700">
                          <Clock className="w-3.5 h-3.5" />
                          <span>Pending</span>
                        </span>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}

// 11. USER PROFILE & PASSWORD CHANGE VIEW
export function UserProfileView({
  user,
  school,
  onUserUpdated,
  preferences,
  onSavePreferences,
  onThemeChange,
}: {
  user: AuthUser;
  school: School;
  onUserUpdated?: (updatedUser: AuthUser, updatedSchool?: School) => void;
  preferences?: UserPreferences;
  onSavePreferences?: (next: Partial<UserPreferences>) => Promise<void> | void;
  onThemeChange?: (nextTheme: 'default' | 'light' | 'dark') => void;
}) {
  const { language, currentLanguageMeta, setLanguage, languages, regions, hasDedicatedPack, t } = useTranslation();
  const [linkedStudents, setLinkedStudents] = useState<Student[]>([]);
  const [securityStatus, setSecurityStatus] = useState<SecurityStatus | null>(null);
  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [saving, setSaving] = useState(false);
  const [uploadingPhoto, setUploadingPhoto] = useState(false);
  const [photoMessage, setPhotoMessage] = useState<string | null>(null);
  const [prefMessage, setPrefMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);
  const [zoomOpen, setZoomOpen] = useState(false);
  const [langSearch, setLangSearch] = useState('');
  const [langRegion, setLangRegion] = useState<string>('all');

  useEffect(() => {
    if (user.linkedStudentIds && user.linkedStudentIds.length > 0) {
      api
        .getStudents()
        .then((list) => setLinkedStudents(list))
        .catch(() => setLinkedStudents([]));
    }
    api
      .getSecurityStatus()
      .then(setSecurityStatus)
      .catch(() => setSecurityStatus(null));
  }, [user.linkedStudentIds]);

  async function handleAvatarUpload(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    setUploadingPhoto(true);
    setError(null);
    setPhotoMessage(null);
    try {
      const dataUrl = await readImageFileAsDataUrl(file, 2 * 1024 * 1024);
      const res = await api.updateProfile({
        full_name: user.fullName,
        avatar_url: dataUrl,
      });
      onUserUpdated?.(res.user, res.school);
      setPhotoMessage(t('profile.photoUpdatedMsg'));
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Unable to upload profile image.');
    } finally {
      setUploadingPhoto(false);
      e.target.value = '';
    }
  }

  async function handleChangePassword(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setSuccess(null);
    if (newPassword.length < 6) {
      setError('New password must be at least 6 characters.');
      return;
    }
    if (newPassword !== confirmPassword) {
      setError('New password and confirmation do not match.');
      return;
    }
    setSaving(true);
    try {
      await api.changePassword({
        current_password: currentPassword,
        new_password: newPassword,
      });
      setCurrentPassword('');
      setNewPassword('');
      setConfirmPassword('');
      setSuccess('Password updated successfully.');
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Unable to update password.');
    } finally {
      setSaving(false);
    }
  }

  function handleSelectLanguage(nextLang: AppLanguage) {
    setLanguage(nextLang);
    onSavePreferences?.({ language: nextLang });
    setPrefMessage(t('profile.languageSaved'));
  }

  const displayImage =
    user.role === 'admin' ? school.logo_url || school.crest_url || user.avatar_url : user.avatar_url;

  return (
    <div className="space-y-6">
      {/* Dedicated User Preferences & Language Toggle Section */}
      <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg p-6 space-y-5">
        <div className="flex flex-wrap items-start justify-between gap-3 border-b border-slate-200 dark:border-slate-800 pb-4">
          <div className="flex items-start gap-2.5">
            <div className="w-8 h-8 rounded-lg bg-emerald-50 dark:bg-emerald-950/60 border border-emerald-200 dark:border-emerald-900 flex items-center justify-center shrink-0">
              <Languages className="w-4 h-4 text-[#047857] dark:text-emerald-400" />
            </div>
            <div>
              <h2 className="font-display text-sm font-semibold text-slate-900 dark:text-white">
                {t('profile.preferencesTitle')}
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                {t('profile.preferencesSubtitle')}
              </p>
            </div>
          </div>
          {prefMessage && (
            <div className="bg-emerald-50 dark:bg-emerald-950/50 border border-emerald-200 dark:border-emerald-900 text-[#047857] dark:text-emerald-300 text-xs px-3 py-1.5 rounded-lg flex items-center gap-1.5">
              <Check className="w-3.5 h-3.5 shrink-0" />
              <span>{prefMessage}</span>
            </div>
          )}
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          {/* World Languages & Regional Dialects Selector */}
          <div className="lg:col-span-6 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <label className="block text-xs font-semibold text-slate-800 dark:text-slate-200">
                {t('profile.interfaceLanguage')} ({languages.length} World Languages)
              </label>
              <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-md text-[11px] font-semibold bg-emerald-50 dark:bg-emerald-950/60 text-[#047857] dark:text-emerald-300 border border-emerald-200 dark:border-emerald-800">
                <span>{currentLanguageMeta.nativeLabel}</span>
                <span className="font-mono text-[10px] opacity-80">
                  {currentLanguageMeta.badge} · {currentLanguageMeta.dir.toUpperCase()}
                </span>
              </span>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-12 gap-2">
              <div className="relative sm:col-span-7">
                <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  type="text"
                  value={langSearch}
                  onChange={(e) => setLangSearch(e.target.value)}
                  placeholder="Search any world language, script, or code..."
                  className="w-full pl-8 pr-3 py-2 text-xs bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-[#047857]"
                />
              </div>
              <select
                value={langRegion}
                onChange={(e) => setLangRegion(e.target.value)}
                aria-label="Filter languages by world region"
                className="sm:col-span-5 px-2.5 py-2 text-xs bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg text-slate-800 dark:text-slate-200 font-medium focus:outline-none focus:ring-2 focus:ring-[#047857]"
              >
                <option value="all">All Regions ({languages.length})</option>
                {regions.map((reg) => (
                  <option key={reg} value={reg}>
                    {reg} ({languages.filter((l) => l.region === reg).length})
                  </option>
                ))}
              </select>
            </div>

            {(() => {
              const q = langSearch.trim().toLowerCase();
              const filteredLangs = languages.filter((lang) => {
                if (langRegion !== 'all' && lang.region !== langRegion) return false;
                if (!q) return true;
                return (
                  lang.label.toLowerCase().includes(q) ||
                  lang.nativeLabel.toLowerCase().includes(q) ||
                  lang.code.toLowerCase().includes(q) ||
                  lang.region.toLowerCase().includes(q)
                );
              });
              return (
                <div
                  className="grid grid-cols-1 sm:grid-cols-2 gap-2 max-h-72 overflow-y-auto pr-1"
                  role="radiogroup"
                  aria-label={t('profile.interfaceLanguage')}
                >
                  {filteredLangs.length === 0 ? (
                    <div className="col-span-2 py-6 text-center text-xs text-slate-400 border border-dashed border-slate-200 dark:border-slate-700 rounded-lg">
                      No world languages match "{langSearch}".
                    </div>
                  ) : (
                    filteredLangs.map((lang) => {
                      const active = language === lang.code;
                      const translatedPack = hasDedicatedPack(lang.code);
                      return (
                        <button
                          key={lang.code}
                          type="button"
                          role="radio"
                          aria-checked={active}
                          onClick={() => handleSelectLanguage(lang.code)}
                          className={`text-left px-3 py-2.5 rounded-lg border transition-all flex items-center justify-between gap-2 cursor-pointer ${
                            active
                              ? 'border-[#047857] bg-emerald-50/70 dark:bg-emerald-950/50 text-[#047857] dark:text-emerald-300 ring-1 ring-[#047857]/30'
                              : 'border-slate-200 dark:border-slate-700 bg-slate-50/60 dark:bg-slate-800/60 text-slate-700 dark:text-slate-300 hover:border-slate-300 dark:hover:border-slate-600'
                          }`}
                        >
                          <div className="min-w-0">
                            <p className="text-xs font-semibold truncate">{lang.label}</p>
                            <p className="text-[11px] opacity-80 truncate">
                              {lang.nativeLabel}
                              {lang.dir === 'rtl' ? ' · RTL' : ''}
                            </p>
                          </div>
                          <div className="flex flex-col items-end gap-0.5 shrink-0">
                            <span
                              className={`px-1.5 py-0.5 text-[10px] font-mono font-bold rounded ${
                                active
                                  ? 'bg-[#047857] text-white'
                                  : 'bg-slate-200/80 dark:bg-slate-700 text-slate-600 dark:text-slate-300'
                              }`}
                            >
                              {lang.badge}
                            </span>
                            {translatedPack && (
                              <span className="text-[9px] font-medium text-emerald-700 dark:text-emerald-400">
                                Pack
                              </span>
                            )}
                          </div>
                        </button>
                      );
                    })
                  )}
                </div>
              );
            })()}
            <p className="text-[11px] text-slate-500 dark:text-slate-400">
              {t('profile.languageHelp')}
            </p>
          </div>

          {/* Theme & Layout Quick Toggles */}
          {preferences && (
            <div className="lg:col-span-6 grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div className="space-y-2">
                <label className="block text-xs font-semibold text-slate-800 dark:text-slate-200">
                  {t('profile.surfaceTheme')}
                </label>
                <div className="space-y-1.5">
                  {(
                    [
                      { id: 'default', label: t('profile.themeDefault') },
                      { id: 'light', label: t('profile.themeLight') },
                      { id: 'dark', label: t('profile.themeDark') },
                    ] as const
                  ).map((opt) => {
                    const active = preferences.theme === opt.id;
                    return (
                      <button
                        key={opt.id}
                        type="button"
                        onClick={() => {
                          onThemeChange?.(opt.id);
                          setPrefMessage(t('profile.languageSaved'));
                        }}
                        className={`w-full px-3 py-2 text-xs font-semibold rounded-lg border text-left flex items-center justify-between transition-colors ${
                          active
                            ? 'border-[#047857] bg-emerald-50/70 dark:bg-emerald-950/50 text-[#047857] dark:text-emerald-300'
                            : 'border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800'
                        }`}
                      >
                        <span>{opt.label}</span>
                        {active && <Check className="w-3.5 h-3.5 shrink-0" />}
                      </button>
                    );
                  })}
                </div>
              </div>

              <div className="space-y-2">
                <label className="block text-xs font-semibold text-slate-800 dark:text-slate-200">
                  {t('profile.homeDensity')}
                </label>
                <div className="space-y-1.5">
                  {(
                    [
                      { id: 'standard', label: t('profile.layoutStandard') },
                      { id: 'spacious', label: t('profile.layoutSpacious') },
                      { id: 'compact', label: t('profile.layoutCompact') },
                    ] as const
                  ).map((opt) => {
                    const active = preferences.home_layout === opt.id;
                    return (
                      <button
                        key={opt.id}
                        type="button"
                        onClick={() => {
                          onSavePreferences?.({ home_layout: opt.id });
                          setPrefMessage(t('profile.languageSaved'));
                        }}
                        className={`w-full px-3 py-2 text-xs font-semibold rounded-lg border text-left flex items-center justify-between transition-colors ${
                          active
                            ? 'border-[#047857] bg-emerald-50/70 dark:bg-emerald-950/50 text-[#047857] dark:text-emerald-300'
                            : 'border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800'
                        }`}
                      >
                        <span>{opt.label}</span>
                        {active && <Check className="w-3.5 h-3.5 shrink-0" />}
                      </button>
                    );
                  })}
                </div>
              </div>
            </div>
          )}
        </div>
      </section>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        <section className="lg:col-span-6 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg p-6 space-y-5">
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 dark:border-slate-800 pb-4">
            <div className="flex items-center gap-3">
              <button
                type="button"
                className="cursor-pointer hover:opacity-85 transition-opacity inline-flex rounded-full focus:outline-none focus:ring-2 focus:ring-[#047857]"
                onClick={() => setZoomOpen(true)}
                title="Click to inspect full-resolution photo"
              >
                <Avatar name={user.fullName} photoUrl={displayImage} size="md" />
              </button>
              <div>
                <h2 className="font-display text-sm font-semibold text-slate-900 dark:text-white">{user.fullName}</h2>
                <p className="text-xs text-slate-500 dark:text-slate-400">{user.roleName || user.role}</p>
              </div>
            </div>
            <div className="flex items-center gap-2">
              <label className="cursor-pointer inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-slate-700 dark:text-slate-200 bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 rounded-md transition-colors">
                <span>{uploadingPhoto ? t('profile.uploadingPhoto') : t('profile.changePhoto')}</span>
                <input
                  type="file"
                  accept="image/png,image/jpeg,image/webp"
                  onChange={handleAvatarUpload}
                  disabled={uploadingPhoto}
                  className="hidden"
                />
              </label>
              <span className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-semibold text-[#047857] dark:text-emerald-400 bg-emerald-50 dark:bg-emerald-950/60 border border-emerald-200 dark:border-emerald-900 rounded-md">
                <UserCheck className="w-3.5 h-3.5" />
                <span>{t('profile.verified')}</span>
              </span>
            </div>
          </div>

          {photoMessage && (
            <div className="bg-emerald-50 dark:bg-emerald-950/50 border border-emerald-200 dark:border-emerald-900 text-[#047857] dark:text-emerald-300 text-xs px-3 py-2 rounded-lg flex items-center gap-1.5">
              <Check className="w-4 h-4 shrink-0" />
              <span>{photoMessage}</span>
            </div>
          )}

          <dl className="grid grid-cols-1 sm:grid-cols-2 gap-4 text-sm">
            <div>
              <dt className="text-xs text-slate-500 dark:text-slate-400">{t('profile.fullName')}</dt>
              <dd className="font-semibold text-slate-900 dark:text-white mt-0.5">{user.fullName}</dd>
            </div>
            <div>
              <dt className="text-xs text-slate-500 dark:text-slate-400">{t('profile.emailAddress')}</dt>
              <dd className="font-mono text-xs text-slate-800 dark:text-slate-200 mt-1">{user.email}</dd>
            </div>
            <div>
              <dt className="text-xs text-slate-500 dark:text-slate-400">{t('profile.assignedRole')}</dt>
              <dd className="font-medium text-[#047857] dark:text-emerald-400 mt-0.5">{user.roleName || user.role}</dd>
            </div>
            <div>
              <dt className="text-xs text-slate-500 dark:text-slate-400">{t('profile.schoolTenant')}</dt>
              <dd className="font-medium text-slate-900 dark:text-white mt-0.5">{school.name}</dd>
            </div>
          </dl>

          {securityStatus && (
            <div className="pt-4 border-t border-slate-200 dark:border-slate-800 space-y-2">
              <p className="text-xs font-semibold text-slate-800 dark:text-slate-200 flex items-center gap-1.5">
                <Lock className="w-3.5 h-3.5 text-[#047857] dark:text-emerald-400" />
                <span>{t('profile.dataProtection')}</span>
              </p>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 text-xs">
                <div className="p-3 bg-slate-50 dark:bg-slate-800/70 border border-slate-200 dark:border-slate-700 rounded-md">
                  <p className="font-medium text-slate-800 dark:text-slate-200">{t('profile.payloadEncryption')}</p>
                  <p className="text-[11px] font-mono text-[#047857] dark:text-emerald-400 mt-0.5">
                    {securityStatus.encryption.active ? 'Active' : 'Inactive'} · ECDH P-256 + AES-GCM
                  </p>
                </div>
                <div className="p-3 bg-slate-50 dark:bg-slate-800/70 border border-slate-200 dark:border-slate-700 rounded-md">
                  <p className="font-medium text-slate-800 dark:text-slate-200">{t('profile.rowLevelScope')}</p>
                  <p className="text-[11px] font-mono text-slate-600 dark:text-slate-400 mt-0.5">
                    School Tenant #{securityStatus.rls.tenantIsolationSchoolId}
                    {securityStatus.rls.postgresConnected
                      ? ` · ${securityStatus.rls.policiesApplied} PG RLS policies`
                      : ' · Strict tenant guard'}
                  </p>
                </div>
              </div>
            </div>
          )}

          {linkedStudents.length > 0 && (
            <div className="pt-3 border-t border-slate-200 dark:border-slate-800 space-y-2">
              <p className="text-xs font-semibold text-slate-700 dark:text-slate-300">{t('profile.linkedWards')}</p>
              <div className="divide-y divide-slate-100 dark:divide-slate-800 border border-slate-200 dark:border-slate-700 rounded-md">
                {linkedStudents.map((st) => (
                  <div key={st.id} className="px-3 py-2 flex items-center justify-between text-xs">
                    <div className="flex items-center gap-2">
                      <Avatar name={`${st.first_name} ${st.last_name}`} photoUrl={st.photo_url} size="xs" />
                      <span className="font-medium text-slate-900 dark:text-white">
                        {st.first_name} {st.last_name}
                      </span>
                    </div>
                    <span className="font-mono text-slate-500 dark:text-slate-400">
                      {st.student_code} · {st.grade_level}
                      {st.section}
                    </span>
                  </div>
                ))}
              </div>
            </div>
          )}
        </section>

        <form onSubmit={handleChangePassword} className="lg:col-span-6 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg p-6 space-y-4">
          <div className="flex items-center gap-2 border-b border-slate-200 dark:border-slate-800 pb-3">
            <KeyRound className="w-4 h-4 text-[#047857] dark:text-emerald-400" />
            <h2 className="font-display text-sm font-semibold text-slate-900 dark:text-white">
              {t('profile.changePasswordTitle')}
            </h2>
          </div>

          {error && <div className="bg-red-50 dark:bg-red-950/40 border border-red-200 dark:border-red-900 text-red-800 dark:text-red-300 text-xs px-3 py-2.5 rounded-lg">{error}</div>}
          {success && (
            <div className="bg-emerald-50 dark:bg-emerald-950/50 border border-emerald-200 dark:border-emerald-900 text-[#047857] dark:text-emerald-300 text-xs px-3 py-2.5 rounded-lg flex items-center gap-1.5">
              <Check className="w-4 h-4" />
              <span>{success}</span>
            </div>
          )}

          <div className="space-y-3">
            <div>
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                {t('profile.currentPassword')}
              </label>
              <input
                required
                type="password"
                value={currentPassword}
                onChange={(e) => setCurrentPassword(e.target.value)}
                className="w-full px-3 py-2 text-sm bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg text-slate-900 dark:text-white"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                {t('profile.newPassword')}
              </label>
              <input
                required
                minLength={6}
                type="password"
                value={newPassword}
                onChange={(e) => setNewPassword(e.target.value)}
                className="w-full px-3 py-2 text-sm bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg text-slate-900 dark:text-white"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                {t('profile.confirmPassword')}
              </label>
              <input
                required
                minLength={6}
                type="password"
                value={confirmPassword}
                onChange={(e) => setConfirmPassword(e.target.value)}
                className="w-full px-3 py-2 text-sm bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg text-slate-900 dark:text-white"
              />
            </div>
          </div>

          <div className="flex justify-end pt-2 border-t border-slate-200 dark:border-slate-800">
            <button
              type="submit"
              disabled={saving}
              className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-[#047857] hover:bg-[#065f46] rounded-lg disabled:opacity-50"
            >
              <Award className="w-3.5 h-3.5" />
              <span>{saving ? t('profile.updating') : t('profile.updatePassword')}</span>
            </button>
          </div>
        </form>
      </div>

      <ImageZoomModal
        open={zoomOpen}
        onClose={() => setZoomOpen(false)}
        imageUrl={displayImage}
        title={user.role === 'admin' ? `${school.name} (Admin)` : user.fullName}
        subtitle={user.roleName || user.role}
      />
    </div>
  );
}
