import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  AlertTriangle,
  Archive,
  Award,
  BellRing,
  BookOpen,
  CalendarClock,
  Camera,
  Check,
  CheckCircle2,
  Clock,
  Download,
  FileSpreadsheet,
  FileText,
  Files,
  Grid,
  KeyRound,
  Languages,
  LayoutGrid,
  Link2,
  Lock,
  MessageSquare,
  PenLine,
  Pencil,
  Plus,
  Printer,
  QrCode,
  Receipt,
  RotateCcw,
  Search,
  Send,
  ShieldAlert,
  ShieldCheck,
  Trash2,
  UserCheck,
  Users,
  Wallet,
  Zap,
} from 'lucide-react';
import jsQR from 'jsqr';
import jsPDF from 'jspdf';
import autoTable from 'jspdf-autotable';
import { api } from '../api';
import { useTranslation } from '../i18n';
import * as d3 from 'd3';
import type {
  AppLanguage,
  AttendanceReportRow,
  AuthUser,
  ClassResultsResponse,
  ClassSubjectMappingItem,
  Course,
  ExamScheduleItem,
  ExamSeatAssignment,
  ExamSeatingPlanItem,
  FeeDeletionLog,
  FeeInvoice,
  NotificationLogItem,
  PayrollRecord,
  School,
  SeatingStrategyType,
  SecurityStatus,
  SessionReportResponse,
  Student,
  Teacher,
  UserPreferences,
} from '../types';
import { downloadCsv, formatCurrency, readImageFileAsDataUrl } from '../utils/format';
import {
  downloadExamDeskStickersPdf,
  downloadExamSeatingPlanPdf,
  drawSchoolLetterhead,
  drawSchoolPdfFooter,
} from '../utils/schoolPdf';
import { Avatar } from './Avatar';
import { ImageZoomModal, Modal } from './Modal';
import { TablePagination } from './TablePagination';
import { downloadInvoiceReceiptPdf } from './FeesView';
import { appendTerminalReportToDocAsync } from './TerminalReportView';

// 1. PASSED OUT ARCHIVE VIEW
export function PassedOutArchiveView({
  canEdit = false,
  canExport = true,
  school,
  onViewReport,
}: {
  canEdit?: boolean;
  canExport?: boolean;
  school?: School | null;
  onViewReport?: (studentId: number) => void;
}) {
  const [tab, setTab] = useState<'graduated' | 'archived'>('graduated');
  const [graduated, setGraduated] = useState<Student[]>([]);
  const [archived, setArchived] = useState<Student[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [editingStudent, setEditingStudent] = useState<Student | null>(null);
  const [editForm, setEditForm] = useState({
    first_name: '',
    last_name: '',
    grade_level: '',
    section: '',
    guardian_name: '',
    guardian_phone: '',
    phone: '',
    email: '',
    status: 'Graduated' as Student['status'],
  });
  const [savingEdit, setSavingEdit] = useState(false);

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

  function openEditStudent(s: Student) {
    setEditingStudent(s);
    setEditForm({
      first_name: s.first_name || '',
      last_name: s.last_name || '',
      grade_level: s.grade_level || '',
      section: s.section || '',
      guardian_name: s.guardian_name || '',
      guardian_phone: s.guardian_phone || '',
      phone: s.phone || '',
      email: s.email || '',
      status: s.status || 'Graduated',
    });
  }

  async function handleSaveStudent(e: React.FormEvent) {
    e.preventDefault();
    if (!editingStudent) return;
    setSavingEdit(true);
    setError(null);
    try {
      await api.updateStudent(editingStudent.id, editForm);
      setEditingStudent(null);
      await loadData();
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Unable to update student archive record');
    } finally {
      setSavingEdit(false);
    }
  }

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

        {canExport && (
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={async () => {
                const doc = new jsPDF({ orientation: 'portrait', unit: 'pt', format: 'a4' });
                const ref = `ARC-${tab.toUpperCase()}`;
                const startY = await drawSchoolLetterhead(doc, school, {
                  title: tab === 'graduated' ? 'Graduated Alumni Roster' : 'Archived Student Records',
                  subtitle: `Total Records: ${rows.length}`,
                  referenceCode: ref,
                });
                autoTable(doc, {
                  startY,
                  margin: { left: 38, right: 38, bottom: 48 },
                  head: [['Student ID', 'Full Name', 'Class', 'Guardian', 'Phone', 'Status']],
                  body: rows.map((s) => [
                    s.student_code,
                    `${s.first_name} ${s.last_name}`,
                    `${s.grade_level}${s.section || ''}`,
                    s.guardian_name || '—',
                    s.phone || '—',
                    s.status,
                  ]),
                  styles: { fontSize: 8.5, cellPadding: 5 },
                  headStyles: { fillColor: [4, 120, 87], textColor: 255 },
                });
                drawSchoolPdfFooter(doc, school, ref);
                doc.save(`students_${tab}.pdf`);
              }}
              disabled={rows.length === 0}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-200 hover:bg-slate-50 rounded-lg whitespace-nowrap shrink-0 disabled:opacity-50"
            >
              <FileText className="w-4 h-4 text-[#047857]" />
              <span>Export PDF</span>
            </button>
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
        )}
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
                        {canEdit && (
                          <button
                            type="button"
                            onClick={() => openEditStudent(s)}
                            title="Edit alumni/archive details"
                            className="p-1.5 text-slate-500 hover:text-[#047857] hover:bg-emerald-50 rounded"
                          >
                            <Pencil className="w-4 h-4" />
                          </button>
                        )}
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

      <Modal
        open={editingStudent !== null}
        onClose={() => setEditingStudent(null)}
        title={editingStudent ? `Edit Alumni / Archive Record · ${editingStudent.student_code}` : 'Edit Record'}
      >
        <form onSubmit={handleSaveStudent} className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">First Name *</label>
              <input
                required
                type="text"
                value={editForm.first_name}
                onChange={(e) => setEditForm({ ...editForm, first_name: e.target.value })}
                className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Last Name *</label>
              <input
                required
                type="text"
                value={editForm.last_name}
                onChange={(e) => setEditForm({ ...editForm, last_name: e.target.value })}
                className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Last Class</label>
              <input
                type="text"
                value={editForm.grade_level}
                onChange={(e) => setEditForm({ ...editForm, grade_level: e.target.value })}
                className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Status</label>
              <select
                value={editForm.status}
                onChange={(e) => setEditForm({ ...editForm, status: e.target.value as Student['status'] })}
                className="w-full px-3 py-2 text-sm bg-white border border-slate-200 rounded-lg"
              >
                <option value="Graduated">Graduated</option>
                <option value="Active">Active</option>
                <option value="Transferred">Transferred</option>
                <option value="Inactive">Inactive</option>
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Guardian Name</label>
              <input
                type="text"
                value={editForm.guardian_name}
                onChange={(e) => setEditForm({ ...editForm, guardian_name: e.target.value })}
                className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Guardian / Alumni Phone</label>
              <input
                type="text"
                value={editForm.phone}
                onChange={(e) => setEditForm({ ...editForm, phone: e.target.value, guardian_phone: e.target.value })}
                className="w-full px-3 py-2 text-sm font-mono border border-slate-200 rounded-lg"
              />
            </div>
            <div className="sm:col-span-2">
              <label className="block text-xs font-medium text-slate-700 mb-1">Email</label>
              <input
                type="email"
                value={editForm.email}
                onChange={(e) => setEditForm({ ...editForm, email: e.target.value })}
                className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg"
              />
            </div>
          </div>
          <div className="flex justify-end gap-2 pt-3 border-t border-slate-200">
            <button type="button" onClick={() => setEditingStudent(null)} className="px-4 py-2 text-xs text-slate-700">
              Cancel
            </button>
            <button
              type="submit"
              disabled={savingEdit}
              className="px-4 py-2 text-xs font-semibold text-white bg-[#047857] rounded-lg"
            >
              {savingEdit ? 'Saving...' : 'Save Changes'}
            </button>
          </div>
        </form>
      </Modal>
    </div>
  );
}

// 2. SESSION REPORT VIEW
export function SessionReportView({ canExport = true, school }: { canExport?: boolean; school?: School | null }) {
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

  async function handleExportPdf() {
    if (!report) return;
    const doc = new jsPDF({ orientation: 'landscape', unit: 'pt', format: 'a4' });
    const ref = `SES-${term.replace(/\s+/g, '').toUpperCase()}`;
    const startY = await drawSchoolLetterhead(doc, school, {
      title: `Academic Session Report — ${report.academic_year} (${report.term})`,
      subtitle: `Active: ${report.totals.active_students} · Graduated: ${report.totals.passed_out_students} · Billed: ${formatCurrency(report.totals.total_billed, 'GHS', 2)} · Collected: ${formatCurrency(report.totals.total_collected, 'GHS', 2)}`,
      referenceCode: ref,
    });
    autoTable(doc, {
      startY,
      margin: { left: 38, right: 38, bottom: 48 },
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
      styles: { fontSize: 8.5, cellPadding: 5 },
      headStyles: { fillColor: [4, 120, 87], textColor: 255 },
    });
    drawSchoolPdfFooter(doc, school, ref);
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
  school,
  schoolName,
}: {
  canApprove?: boolean;
  school?: School | null;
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
            onClick={() => downloadInvoiceReceiptPdf(lastPaid, school || schoolName)}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-white bg-[#047857] hover:bg-[#065f46] rounded-md"
          >
            <Receipt className="w-3.5 h-3.5" />
            <span>Download Official Receipt PDF</span>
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
export function FeeDeletionLogView({ school }: { school?: School | null }) {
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
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={async () => {
              const doc = new jsPDF({ orientation: 'landscape', unit: 'pt', format: 'a4' });
              const ref = 'FEE-DEL-AUDIT';
              const startY = await drawSchoolLetterhead(doc, school, {
                title: 'Fee Deletion & Voided Invoices Audit Register',
                subtitle: `Total Voided Entries: ${logs.length}`,
                referenceCode: ref,
              });
              autoTable(doc, {
                startY,
                margin: { left: 38, right: 38, bottom: 48 },
                head: [['Voided At', 'Invoice #', 'Student ID', 'Student Name', 'Amount (GHS)', 'Void Reason', 'Authorized By']],
                body: logs.map((l) => [
                  l.deleted_at.slice(0, 16).replace('T', ' '),
                  l.invoice_number,
                  l.student_code,
                  l.student_name,
                  l.amount.toFixed(2),
                  l.reason,
                  l.deleted_by,
                ]),
                styles: { fontSize: 8.5, cellPadding: 5 },
                headStyles: { fillColor: [4, 120, 87], textColor: 255 },
              });
              drawSchoolPdfFooter(doc, school, ref);
              doc.save('fee_deletion_audit_log.pdf');
            }}
            disabled={logs.length === 0}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-200 hover:bg-slate-50 rounded-lg whitespace-nowrap shrink-0 disabled:opacity-50"
          >
            <FileText className="w-4 h-4 text-[#047857]" />
            <span>Export Audit PDF</span>
          </button>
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
export function AttendanceReportView({
  activeClassNames,
  school,
  canExport = true,
}: {
  activeClassNames: string[];
  school?: School | null;
  canExport?: boolean;
}) {
  const [gradeFilter, setGradeFilter] = useState('All');
  const [query, setQuery] = useState('');
  const [fromDate, setFromDate] = useState(new Date(Date.now() - 30 * 86400000).toISOString().slice(0, 10));
  const [toDate, setToDate] = useState(new Date().toISOString().slice(0, 10));
  const [page, setPage] = useState(1);
  const [limit, setLimit] = useState(25);
  const [total, setTotal] = useState(0);
  const [totalPages, setTotalPages] = useState(1);
  const [rows, setRows] = useState<AttendanceReportRow[]>([]);
  const [loading, setLoading] = useState(true);

  const loadData = useCallback(async () => {
    setLoading(true);
    try {
      const res = await api.getAttendanceReportPaginated({
        grade_level: gradeFilter,
        from: fromDate,
        to: toDate,
        q: query,
        page,
        limit,
      });
      setRows(res.items || []);
      setTotal(res.total || 0);
      setTotalPages(res.totalPages || 1);
    } finally {
      setLoading(false);
    }
  }, [gradeFilter, fromDate, toDate, query, page, limit]);

  useEffect(() => {
    const t = setTimeout(() => {
      loadData();
    }, 150);
    return () => clearTimeout(t);
  }, [loadData]);

  return (
    <div className="space-y-5">
      <div className="bg-white border border-slate-200 rounded-lg p-4 flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-3">
          <div className="relative w-full sm:w-56">
            <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              value={query}
              onChange={(e) => {
                setQuery(e.target.value);
                setPage(1);
              }}
              placeholder="Search student or ADM..."
              className="w-full pl-8 pr-3 py-2 text-xs bg-white border border-slate-200 rounded-lg"
            />
          </div>
          <select
            value={gradeFilter}
            onChange={(e) => {
              setGradeFilter(e.target.value);
              setPage(1);
            }}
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
            onChange={(e) => {
              setFromDate(e.target.value);
              setPage(1);
            }}
            className="px-3 py-2 text-sm font-mono border border-slate-200 rounded-lg"
          />
          <span className="text-xs text-slate-400">to</span>
          <input
            type="date"
            value={toDate}
            onChange={(e) => {
              setToDate(e.target.value);
              setPage(1);
            }}
            className="px-3 py-2 text-sm font-mono border border-slate-200 rounded-lg"
          />
        </div>
        {canExport && (
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={async () => {
                const exportRows = await api.getAttendanceReport({
                  grade_level: gradeFilter,
                  from: fromDate,
                  to: toDate,
                  q: query,
                });
                const doc = new jsPDF({ orientation: 'portrait', unit: 'pt', format: 'a4' });
                const ref = `ATT-${fromDate.replace(/-/g, '')}`;
                const startY = await drawSchoolLetterhead(doc, school, {
                  title: 'Student Attendance Register Report',
                  subtitle: `Class: ${gradeFilter} · Period: ${fromDate} to ${toDate} · Students: ${exportRows.length}`,
                  referenceCode: ref,
                });
                autoTable(doc, {
                  startY,
                  margin: { left: 38, right: 38, bottom: 48 },
                  head: [['Student ID', 'Student Name', 'Class', 'Present', 'Late', 'Absent', 'Excused', 'Rate']],
                  body: exportRows.map((r) => [
                    r.student_code,
                    r.student_name,
                    `${r.grade_level}${r.section}`,
                    String(r.present),
                    String(r.late),
                    String(r.absent),
                    String(r.excused),
                    `${r.attendance_rate.toFixed(1)}%`,
                  ]),
                  styles: { fontSize: 8.5, cellPadding: 5 },
                  headStyles: { fillColor: [4, 120, 87], textColor: 255 },
                });
                drawSchoolPdfFooter(doc, school, ref);
                doc.save(`attendance_report_${fromDate}_to_${toDate}.pdf`);
              }}
              disabled={total === 0}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-200 hover:bg-slate-50 rounded-lg whitespace-nowrap disabled:opacity-50"
            >
              <FileText className="w-4 h-4 text-[#047857]" />
              <span>Export PDF</span>
            </button>
            <button
              type="button"
              onClick={async () => {
                const exportRows = await api.getAttendanceReport({
                  grade_level: gradeFilter,
                  from: fromDate,
                  to: toDate,
                  q: query,
                });
                downloadCsv(
                  `attendance_report_${fromDate}_to_${toDate}.csv`,
                  ['Student ID', 'Student Name', 'Class', 'Present', 'Late', 'Absent', 'Excused', 'Total Days', 'Rate %'],
                  exportRows.map((r) => [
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
                );
              }}
              disabled={total === 0}
              className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-[#047857] hover:bg-[#065f46] rounded-lg whitespace-nowrap disabled:opacity-50"
            >
              <Download className="w-4 h-4" />
              <span>Export CSV</span>
            </button>
          </div>
        )}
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
        <TablePagination
          page={page}
          limit={limit}
          total={total}
          totalPages={totalPages}
          onPageChange={setPage}
          onLimitChange={(nextLimit) => {
            setLimit(nextLimit);
            setPage(1);
          }}
          noun="students"
        />
      </div>
    </div>
  );
}

// 7. EXAMINATIONS & SCHEDULE VIEW (WITH AUTOMATED EXAM HALL SEATING ENGINE)
export function ExamScheduleView({
  activeClassNames,
  canCreate = false,
  canEdit,
  canDelete = false,
  school = null,
}: {
  activeClassNames: string[];
  canCreate?: boolean;
  canEdit?: boolean;
  canDelete?: boolean;
  school?: School | null;
}) {
  const allowEdit = canEdit ?? canCreate;
  const [activeTab, setActiveTab] = useState<'timetable' | 'seating'>('timetable');

  // Timetable State
  const [term, setTerm] = useState('Term 2');
  const [schedules, setSchedules] = useState<ExamScheduleItem[]>([]);
  const [courses, setCourses] = useState<Course[]>([]);
  const [teachers, setTeachers] = useState<Teacher[]>([]);
  const [scheduleModalOpen, setScheduleModalOpen] = useState(false);
  const [editingSchedule, setEditingSchedule] = useState<ExamScheduleItem | null>(null);
  const [scheduleCustomInvigilator, setScheduleCustomInvigilator] = useState(false);
  const [seatingCustomInvigilator, setSeatingCustomInvigilator] = useState(false);
  const [scheduleForm, setScheduleForm] = useState({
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

  // Seating Engine State
  const [seatingPlans, setSeatingPlans] = useState<ExamSeatingPlanItem[]>([]);
  const [students, setStudents] = useState<Student[]>([]);
  const [selectedPlanId, setSelectedPlanId] = useState<number | null>(null);
  const [loadingPlans, setLoadingPlans] = useState(false);
  const [generatingPlan, setGeneratingPlan] = useState(false);
  const [seatingModalOpen, setSeatingModalOpen] = useState(false);
  const [seatingSearch, setSeatingSearch] = useState('');
  const [seatingGradeFilter, setSeatingGradeFilter] = useState('All');
  const [exportingPdf, setExportingPdf] = useState(false);
  const [exportingStickers, setExportingStickers] = useState(false);
  const [seatingNotice, setSeatingNotice] = useState<{ type: 'success' | 'error'; text: string } | null>(null);

  // Extension: SMS/WhatsApp Seat Alerts Modal
  const [smsModalOpen, setSmsModalOpen] = useState(false);
  const [smsTarget, setSmsTarget] = useState<'both' | 'parents' | 'students'>('both');
  const [sendingSms, setSendingSms] = useState(false);

  // Extension: Live QR Desk Check-In Modal
  const [qrCheckInOpen, setQrCheckInOpen] = useState(false);
  const [qrManualInput, setQrManualInput] = useState('');
  const [qrFeedback, setQrFeedback] = useState<{ type: 'success' | 'error'; text: string } | null>(null);
  const qrVideoRef = useRef<HTMLVideoElement | null>(null);
  const qrCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const qrStreamRef = useRef<MediaStream | null>(null);
  const qrProcessingRef = useRef(false);

  // Extension: Live Proctor Desk Logging Modal
  const [proctorSeat, setProctorSeat] = useState<ExamSeatAssignment | null>(null);
  const [proctorForm, setProctorForm] = useState<{
    attendance_status: 'present' | 'absent' | 'late';
    extra_booklets: number;
    incident_severity: 'none' | 'minor' | 'disciplinary';
    incident_notes: string;
  }>({
    attendance_status: 'present',
    extra_booklets: 0,
    incident_severity: 'none',
    incident_notes: '',
  });
  const [savingProctor, setSavingProctor] = useState(false);

  // New Seating Plan Generation Form
  const [seatingForm, setSeatingForm] = useState({
    title: 'Term 2 Final Exam Hall Seating',
    room_name: 'Main Assembly Hall',
    exam_date: new Date(Date.now() + 5 * 86400000).toISOString().slice(0, 10),
    session_time: 'Morning Session (09:00 - 11:30)',
    rows_count: 4,
    cols_count: 4,
    selectedClasses: [activeClassNames[0] || 'Basic 4', activeClassNames[1] || 'Basic 5'].filter(Boolean),
    seating_strategy: 'interleaved_grades' as SeatingStrategyType,
    invigilator: 'Mr. Emmanuel Osei (Chief Proctor)',
    notes: 'No electronic devices or bags allowed inside desk aisles. Calculators permitted for Basic 5 & 6.',
  });

  const teacherInvigilatorLabels = teachers
    .filter((t) => String(t.status) !== 'Inactive')
    .map((t) => `${t.first_name} ${t.last_name}${t.designation ? ` (${t.designation})` : ''}`);

  const loadTimetableData = useCallback(async () => {
    try {
      const [list, courseList, teacherList] = await Promise.all([
        api.getExamSchedules({ term }),
        api.getCourses(),
        api.getTeachers().catch(() => [] as Teacher[]),
      ]);
      setSchedules(list);
      setCourses(courseList);
      setTeachers(teacherList);
    } catch (err) {
      console.error('Failed to load exam schedules', err);
    }
  }, [term]);

  const loadSeatingPlans = useCallback(async () => {
    setLoadingPlans(true);
    try {
      const [list, studentList] = await Promise.all([
        api.getExamSeatingPlans(),
        api.getStudents().catch(() => [] as Student[]),
      ]);
      setSeatingPlans(list);
      setStudents(studentList);
      if (list.length > 0) {
        setSelectedPlanId((prev) => (prev && list.some((p) => p.id === prev) ? prev : list[0].id));
      } else {
        setSelectedPlanId(null);
      }
    } catch (err) {
      console.error('Failed to load exam seating plans', err);
    } finally {
      setLoadingPlans(false);
    }
  }, []);

  useEffect(() => {
    loadTimetableData();
  }, [loadTimetableData]);

  useEffect(() => {
    if (activeTab === 'seating') {
      loadSeatingPlans();
    }
  }, [activeTab, loadSeatingPlans]);

  function openCreateSchedule() {
    setEditingSchedule(null);
    const defaultTeacher = teacherInvigilatorLabels[0] || '';
    setScheduleCustomInvigilator(false);
    setScheduleForm({
      exam_name: `End of ${term} Examination`,
      term,
      class_name: activeClassNames[0] || 'Basic 4',
      course_id: '',
      exam_date: new Date(Date.now() + 7 * 86400000).toISOString().slice(0, 10),
      start_time: '09:00',
      end_time: '11:00',
      room: 'Main Hall',
      invigilator: defaultTeacher,
    });
    setScheduleModalOpen(true);
  }

  function openEditSchedule(es: ExamScheduleItem) {
    setEditingSchedule(es);
    const invVal = es.invigilator || '';
    setScheduleCustomInvigilator(invVal !== '' && !teacherInvigilatorLabels.includes(invVal));
    setScheduleForm({
      exam_name: es.exam_name || '',
      term: es.term || term,
      class_name: es.class_name || activeClassNames[0] || 'Basic 4',
      course_id: es.course_id ? String(es.course_id) : '',
      exam_date: es.exam_date || new Date().toISOString().slice(0, 10),
      start_time: es.start_time || '09:00',
      end_time: es.end_time || '11:00',
      room: es.room || 'Main Hall',
      invigilator: invVal,
    });
    setScheduleModalOpen(true);
  }

  async function handleSaveSchedule(e: React.FormEvent) {
    e.preventDefault();
    const payload = {
      ...scheduleForm,
      course_id: scheduleForm.course_id ? Number(scheduleForm.course_id) : null,
    };
    if (editingSchedule) {
      await api.updateExamSchedule(editingSchedule.id, payload);
    } else {
      await api.createExamSchedule(payload);
    }
    setScheduleModalOpen(false);
    setEditingSchedule(null);
    await loadTimetableData();
  }

  async function handleGenerateSeatingPlan(e: React.FormEvent) {
    e.preventDefault();
    if (seatingForm.selectedClasses.length === 0) {
      setSeatingNotice({ type: 'error', text: 'Please select at least one class grade to assign desks.' });
      return;
    }
    setGeneratingPlan(true);
    setSeatingNotice(null);
    try {
      const res = await api.generateExamSeatingPlan({
        title: seatingForm.title,
        room_name: seatingForm.room_name,
        exam_date: seatingForm.exam_date,
        session_time: seatingForm.session_time,
        rows_count: Number(seatingForm.rows_count),
        cols_count: Number(seatingForm.cols_count),
        class_names: seatingForm.selectedClasses,
        seating_strategy: seatingForm.seating_strategy,
        invigilator: seatingForm.invigilator,
        notes: seatingForm.notes,
        save_plan: true,
      });

      await loadSeatingPlans();
      if (res.plan?.id) {
        setSelectedPlanId(res.plan.id);
      }
      setSeatingModalOpen(false);
      setSeatingNotice({ type: 'success', text: `Generated seating plan "${seatingForm.title}".` });
    } catch (err: unknown) {
      setSeatingNotice({ type: 'error', text: err instanceof Error ? err.message : 'Failed to generate seating plan.' });
    } finally {
      setGeneratingPlan(false);
    }
  }

  async function handleDeletePlan(id: number) {
    try {
      await api.deleteExamSeatingPlan(id);
      setSeatingNotice({ type: 'success', text: 'Seating plan removed.' });
      await loadSeatingPlans();
    } catch (err: unknown) {
      setSeatingNotice({ type: 'error', text: err instanceof Error ? err.message : 'Failed to delete seating plan.' });
    }
  }

  const currentPlan = seatingPlans.find((p) => p.id === selectedPlanId) || null;

  async function handleExportPdf() {
    if (!currentPlan) return;
    setExportingPdf(true);
    try {
      await downloadExamSeatingPlanPdf(school, currentPlan);
    } catch (err) {
      console.error('Failed to export seating plan PDF', err);
      setSeatingNotice({ type: 'error', text: 'Unable to generate seating plan PDF. Please try again.' });
    } finally {
      setExportingPdf(false);
    }
  }

  async function handleExportQrStickersPdf() {
    if (!currentPlan) return;
    setExportingStickers(true);
    try {
      await downloadExamDeskStickersPdf(school, currentPlan, students);
      setSeatingNotice({ type: 'success', text: 'Printable QR desk stickers PDF downloaded.' });
    } catch (err) {
      console.error('Failed to export QR desk stickers PDF', err);
      setSeatingNotice({ type: 'error', text: 'Unable to generate QR desk stickers PDF.' });
    } finally {
      setExportingStickers(false);
    }
  }

  async function handleBroadcastSeatAlerts() {
    if (!currentPlan) return;
    setSendingSms(true);
    try {
      const res = await api.broadcastExamSeatingAlerts(currentPlan.id, smsTarget);
      setSmsModalOpen(false);
      setSeatingNotice({ type: 'success', text: res.message });
    } catch (err: unknown) {
      setSeatingNotice({
        type: 'error',
        text: err instanceof Error ? err.message : 'Failed to queue seat alerts.',
      });
    } finally {
      setSendingSms(false);
    }
  }

  function openProctorDeskModal(seat: ExamSeatAssignment) {
    setProctorSeat(seat);
    setProctorForm({
      attendance_status: seat.attendance_status || 'present',
      extra_booklets: Number(seat.extra_booklets || 0),
      incident_severity: seat.incident_severity || 'none',
      incident_notes: seat.incident_notes || '',
    });
  }

  async function handleSaveProctorSeat(e: React.FormEvent) {
    e.preventDefault();
    if (!currentPlan || !proctorSeat) return;
    setSavingProctor(true);
    try {
      const res = await api.updateExamSeatLiveStatus(currentPlan.id, proctorSeat.desk_number, proctorForm);
      setSeatingPlans((prev) =>
        prev.map((p) =>
          p.id !== currentPlan.id
            ? p
            : {
                ...p,
                assignments: p.assignments.map((a) =>
                  a.desk_number === proctorSeat.desk_number ? { ...a, ...res.assignment } : a
                ),
              }
        )
      );
      setProctorSeat(null);
      setSeatingNotice({
        type: 'success',
        text: `Logged Desk ${proctorSeat.desk_number} (${proctorSeat.student_name}): ${proctorForm.attendance_status}.`,
      });
    } catch (err: unknown) {
      setSeatingNotice({
        type: 'error',
        text: err instanceof Error ? err.message : 'Failed to update desk proctor log.',
      });
    } finally {
      setSavingProctor(false);
    }
  }

  const handleQrPayloadCheckIn = useCallback(
    async (rawCode: string) => {
      if (!currentPlan || qrProcessingRef.current) return;
      const clean = rawCode.trim();
      if (!clean) return;

      // Accepts "EXAMSEAT:planId:deskNumber:studentCode", desk number ("D-01"), or student code ("STU-101")
      let targetDesk = '';
      if (clean.toUpperCase().startsWith('EXAMSEAT:')) {
        const parts = clean.split(':');
        targetDesk = parts[2] || '';
      }

      const matched = currentPlan.assignments.find(
        (a) =>
          (targetDesk && a.desk_number.toUpperCase() === targetDesk.toUpperCase()) ||
          a.desk_number.toUpperCase() === clean.toUpperCase() ||
          a.student_code.toUpperCase() === clean.toUpperCase()
      );

      if (!matched) {
        setQrFeedback({ type: 'error', text: `No candidate or desk matching "${clean}" in ${currentPlan.room_name}.` });
        return;
      }

      qrProcessingRef.current = true;
      try {
        const res = await api.updateExamSeatLiveStatus(currentPlan.id, matched.desk_number, {
          attendance_status: 'present',
        });
        setSeatingPlans((prev) =>
          prev.map((p) =>
            p.id !== currentPlan.id
              ? p
              : {
                  ...p,
                  assignments: p.assignments.map((a) =>
                    a.desk_number === matched.desk_number ? { ...a, ...res.assignment } : a
                  ),
                }
          )
        );
        setQrFeedback({
          type: 'success',
          text: `Checked In: Desk ${matched.desk_number} · ${matched.student_name} (${matched.student_code})`,
        });
        setQrManualInput('');
      } catch (err: unknown) {
        setQrFeedback({
          type: 'error',
          text: err instanceof Error ? err.message : 'Check-in update failed.',
        });
      } finally {
        setTimeout(() => {
          qrProcessingRef.current = false;
        }, 900);
      }
    },
    [currentPlan]
  );

  useEffect(() => {
    if (!qrCheckInOpen) {
      if (qrStreamRef.current) {
        qrStreamRef.current.getTracks().forEach((t) => t.stop());
        qrStreamRef.current = null;
      }
      return;
    }

    let cancelled = false;
    let rafId = 0;
    let lastDecode = 0;

    async function initCamera() {
      try {
        const stream = await navigator.mediaDevices.getUserMedia({
          video: { facingMode: 'environment' },
        });
        if (cancelled) {
          stream.getTracks().forEach((t) => t.stop());
          return;
        }
        qrStreamRef.current = stream;
        if (qrVideoRef.current) {
          qrVideoRef.current.srcObject = stream;
          await qrVideoRef.current.play();
        }
        const scanLoop = () => {
          if (cancelled) return;
          const now = Date.now();
          if (now - lastDecode > 250 && qrVideoRef.current && qrCanvasRef.current && qrVideoRef.current.readyState >= 2) {
            lastDecode = now;
            const w = qrVideoRef.current.videoWidth || 320;
            const h = qrVideoRef.current.videoHeight || 240;
            qrCanvasRef.current.width = w;
            qrCanvasRef.current.height = h;
            const ctx = qrCanvasRef.current.getContext('2d');
            if (ctx) {
              ctx.drawImage(qrVideoRef.current, 0, 0, w, h);
              const imgData = ctx.getImageData(0, 0, w, h);
              const decoded = jsQR(imgData.data, w, h, { inversionAttempts: 'dontInvert' });
              if (decoded?.data) {
                handleQrPayloadCheckIn(decoded.data);
              }
            }
          }
          rafId = requestAnimationFrame(scanLoop);
        };
        rafId = requestAnimationFrame(scanLoop);
      } catch {
        // Camera unavailable in desktop/headless preview; manual quick-scan remains ready
      }
    }

    initCamera();
    return () => {
      cancelled = true;
      cancelAnimationFrame(rafId);
      if (qrStreamRef.current) {
        qrStreamRef.current.getTracks().forEach((t) => t.stop());
        qrStreamRef.current = null;
      }
    };
  }, [qrCheckInOpen, handleQrPayloadCheckIn]);

  // Filtered candidate list for the roster table
  const filteredAssignments = (currentPlan?.assignments || []).filter((seat) => {
    const matchSearch =
      seatingSearch.trim() === '' ||
      seat.student_name.toLowerCase().includes(seatingSearch.toLowerCase()) ||
      seat.student_code.toLowerCase().includes(seatingSearch.toLowerCase()) ||
      seat.desk_number.toLowerCase().includes(seatingSearch.toLowerCase());
    const matchGrade = seatingGradeFilter === 'All' || seat.grade_level === seatingGradeFilter;
    return matchSearch && matchGrade;
  });

  // Unique grade levels in current plan
  const planGrades = Array.from(
    new Set((currentPlan?.assignments || []).map((a) => a.grade_level).filter(Boolean))
  );

  // Grade color badges helper
  const getGradeBadgeClass = (grade: string) => {
    switch (grade) {
      case 'Basic 4':
        return 'bg-emerald-50 text-emerald-800 border-emerald-200';
      case 'Basic 5':
        return 'bg-blue-50 text-blue-800 border-blue-200';
      case 'Basic 6':
        return 'bg-amber-50 text-amber-800 border-amber-200';
      case 'JHS 1':
        return 'bg-[#faf8f3] text-slate-800 border-slate-300';
      case 'JHS 2':
        return 'bg-rose-50 text-rose-800 border-rose-200';
      case 'JHS 3':
        return 'bg-emerald-50 text-[#047857] border-emerald-200';
      default:
        return 'bg-slate-100 text-slate-800 border-slate-200';
    }
  };

  return (
    <div className="space-y-5">
      {/* Primary Navigation Tabs */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-slate-200 pb-3">
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => setActiveTab('timetable')}
            className={`inline-flex items-center gap-2 px-3.5 py-2 text-xs font-semibold rounded-lg transition-colors border ${
              activeTab === 'timetable'
                ? 'bg-[#047857] border-[#047857] text-white shadow-xs'
                : 'bg-[#faf8f3] border-slate-200 text-slate-700 hover:text-slate-900 hover:bg-white'
            }`}
          >
            <CalendarClock className="w-4 h-4" />
            <span>Exam Papers &amp; Timetable</span>
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('seating')}
            className={`inline-flex items-center gap-2 px-3.5 py-2 text-xs font-semibold rounded-lg transition-colors ${
              activeTab === 'seating'
                ? 'bg-[#047857] text-white shadow-sm'
                : 'text-slate-600 hover:text-slate-900 hover:bg-slate-100'
            }`}
          >
            <LayoutGrid className="w-4 h-4" />
            <span>Automated Hall Seating Engine</span>
            <span className="ml-1 px-1.5 py-0.5 text-[10px] font-bold bg-white/20 rounded">Anti-Cheating</span>
          </button>
        </div>

        {activeTab === 'timetable' && canCreate && (
          <button
            type="button"
            onClick={openCreateSchedule}
            className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-[#047857] hover:bg-[#065f46] rounded-lg whitespace-nowrap shrink-0 shadow-sm"
          >
            <Plus className="w-4 h-4" />
            <span>Schedule Exam Paper</span>
          </button>
        )}

        {activeTab === 'seating' && (
          <div className="flex items-center gap-2 flex-wrap">
            {canCreate && (
              <button
                type="button"
                onClick={() => {
                  const defaultProctor = teacherInvigilatorLabels[0] || seatingForm.invigilator;
                  setSeatingCustomInvigilator(
                    defaultProctor !== '' && !teacherInvigilatorLabels.includes(defaultProctor)
                  );
                  setSeatingForm((prev) => ({
                    ...prev,
                    invigilator: teacherInvigilatorLabels[0] || prev.invigilator,
                  }));
                  setSeatingModalOpen(true);
                }}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-white bg-[#047857] hover:bg-[#065f46] rounded-lg whitespace-nowrap shrink-0 shadow-sm"
              >
                <Plus className="w-4 h-4" />
                <span>Generate Seating Plan</span>
              </button>
            )}
            {currentPlan && (
              <>
                <button
                  type="button"
                  onClick={handleExportPdf}
                  disabled={exportingPdf}
                  className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold text-slate-800 bg-white border border-slate-300 hover:bg-slate-50 rounded-lg whitespace-nowrap shrink-0 shadow-sm disabled:opacity-50"
                >
                  <Printer className="w-4 h-4 text-slate-600" />
                  <span>{exportingPdf ? 'Exporting...' : 'Proctor Roster PDF'}</span>
                </button>
                <button
                  type="button"
                  onClick={handleExportQrStickersPdf}
                  disabled={exportingStickers}
                  className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold text-emerald-900 bg-emerald-50 border border-emerald-200 hover:bg-emerald-100 rounded-lg whitespace-nowrap shrink-0 shadow-sm disabled:opacity-50"
                >
                  <QrCode className="w-4 h-4 text-emerald-700" />
                  <span>{exportingStickers ? 'Generating...' : 'QR Desk Stickers PDF'}</span>
                </button>
                {canCreate && (
                  <>
                    <button
                      type="button"
                      onClick={() => setQrCheckInOpen(true)}
                      className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold text-slate-800 bg-white border border-slate-300 hover:bg-slate-50 rounded-lg whitespace-nowrap shrink-0 shadow-sm"
                    >
                      <Camera className="w-4 h-4 text-slate-600" />
                      <span>Live QR Check-In</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => setSmsModalOpen(true)}
                      className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold text-slate-800 bg-white border border-slate-300 hover:bg-slate-50 rounded-lg whitespace-nowrap shrink-0 shadow-sm"
                    >
                      <BellRing className="w-4 h-4 text-amber-600" />
                      <span>Send Seat Alerts</span>
                    </button>
                  </>
                )}
              </>
            )}
          </div>
        )}
      </div>

      {/* TAB 1: TIMETABLE & PAPERS */}
      {activeTab === 'timetable' && (
        <div className="space-y-4">
          <div className="flex items-center justify-between">
            <select
              value={term}
              onChange={(e) => setTerm(e.target.value)}
              className="px-3 py-2 text-sm bg-white border border-slate-200 rounded-lg"
            >
              <option value="Term 1">Term 1</option>
              <option value="Term 2">Term 2</option>
              <option value="Term 3">Term 3</option>
            </select>
            <div className="text-xs text-slate-500 font-medium">
              {schedules.length} scheduled {schedules.length === 1 ? 'paper' : 'papers'}
            </div>
          </div>

          <div className="bg-white border border-slate-200 rounded-lg overflow-hidden shadow-sm">
            {schedules.length === 0 ? (
              <div className="py-12 text-center">
                <CalendarClock className="w-8 h-8 text-slate-300 mx-auto" />
                <p className="mt-2.5 text-sm font-semibold text-slate-900">No exam papers scheduled for {term}</p>
                <p className="text-xs text-slate-500 mt-1">Click "Schedule Exam Paper" to assign subjects and rooms.</p>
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
                      {(allowEdit || canDelete) && <th className="py-2.5 px-4 text-right">Action</th>}
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-200 text-sm">
                    {schedules.map((es) => (
                      <tr key={es.id} className="hover:bg-[#faf8f3]/70">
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
                        {(allowEdit || canDelete) && (
                          <td className="py-2.5 px-4 text-right whitespace-nowrap">
                            <div className="inline-flex items-center gap-1">
                              {allowEdit && (
                                <button
                                  type="button"
                                  onClick={() => openEditSchedule(es)}
                                  className="p-1.5 text-slate-500 hover:text-[#047857] hover:bg-emerald-50 rounded transition-colors"
                                  title="Edit exam schedule"
                                >
                                  <Pencil className="w-4 h-4" />
                                </button>
                              )}
                              {canDelete && (
                                <button
                                  type="button"
                                  onClick={() => api.deleteExamSchedule(es.id).then(loadTimetableData)}
                                  className="p-1.5 text-slate-400 hover:text-red-700 rounded transition-colors"
                                  title="Delete schedule"
                                >
                                  <Trash2 className="w-4 h-4" />
                                </button>
                              )}
                            </div>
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
      )}

      {/* TAB 2: AUTOMATED HALL SEATING ENGINE */}
      {activeTab === 'seating' && (
        <div className="space-y-5">
          {/* Plan Selector & Quick Header */}
          <div className="bg-white p-4 border border-slate-200 rounded-xl shadow-sm flex flex-col md:flex-row md:items-center justify-between gap-4">
            <div className="flex items-center gap-3 flex-1 min-w-0">
              <div className="w-10 h-10 rounded-lg bg-emerald-100 flex items-center justify-center shrink-0">
                <Grid className="w-5 h-5 text-emerald-800" />
              </div>
              <div className="min-w-0">
                <label className="block text-[11px] font-semibold uppercase tracking-wider text-slate-500">
                  Select Seating Hall Plan
                </label>
                {seatingPlans.length > 0 ? (
                  <select
                    value={selectedPlanId || ''}
                    onChange={(e) => setSelectedPlanId(Number(e.target.value))}
                    className="mt-0.5 text-sm font-semibold text-slate-900 bg-transparent border-0 border-b-2 border-emerald-600 focus:ring-0 px-0 py-0.5 cursor-pointer max-w-full"
                  >
                    {seatingPlans.map((p) => (
                      <option key={p.id} value={p.id}>
                        {p.title} ({p.room_name} · {p.exam_date})
                      </option>
                    ))}
                  </select>
                ) : (
                  <div className="text-sm font-medium text-slate-500">No seating plans created yet</div>
                )}
              </div>
            </div>

            {currentPlan && (
              <div className="flex items-center gap-2 flex-wrap">
                <div className="text-right pr-2 hidden sm:block">
                  <div className="text-xs font-semibold text-slate-800">
                    {currentPlan.room_name} · {currentPlan.session_time}
                  </div>
                  <div className="text-[11px] text-slate-500">
                    Date: <span className="font-mono">{currentPlan.exam_date}</span>
                  </div>
                </div>
                {canDelete && (
                  <button
                    type="button"
                    onClick={() => handleDeletePlan(currentPlan.id)}
                    className="p-2 text-slate-400 hover:text-red-700 hover:bg-red-50 rounded-lg transition-colors"
                    title="Delete this seating plan"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                )}
              </div>
            )}
          </div>

          {loadingPlans ? (
            <div className="py-12 text-center text-slate-500 text-sm">Loading hall seating plans...</div>
          ) : !currentPlan ? (
            <div className="bg-white border border-slate-200 rounded-xl p-12 text-center">
              <LayoutGrid className="w-12 h-12 text-slate-300 mx-auto" />
              <h3 className="mt-3 text-base font-semibold text-slate-900">No Exam Hall Seating Plans Yet</h3>
              <p className="mt-1 text-xs text-slate-500 max-w-md mx-auto">
                Generate an automated hall seating plan with anti-cheating candidate interleaving, conflict detection, and printable proctor layouts.
              </p>
              {canCreate && (
                <button
                  type="button"
                  onClick={() => setSeatingModalOpen(true)}
                  className="mt-4 inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold text-white bg-[#047857] hover:bg-[#065f46] rounded-lg shadow-sm"
                >
                  <Plus className="w-4 h-4" />
                  <span>Generate Your First Hall Plan</span>
                </button>
              )}
            </div>
          ) : (
            <div className="space-y-5">
              {seatingNotice && (
                <div
                  className={`p-3 rounded-xl border text-xs font-medium flex items-center justify-between gap-2 ${
                    seatingNotice.type === 'success'
                      ? 'bg-emerald-50 border-emerald-200 text-emerald-900'
                      : 'bg-red-50 border-red-200 text-red-900'
                  }`}
                >
                  <span>{seatingNotice.text}</span>
                  <button
                    type="button"
                    onClick={() => setSeatingNotice(null)}
                    className="text-[11px] font-semibold underline shrink-0"
                  >
                    Dismiss
                  </button>
                </div>
              )}

              {/* Plan Metadata & Live Proctor Telemetry Cards */}
              <div className="grid grid-cols-2 lg:grid-cols-5 gap-3">
                <div className="bg-white p-3.5 border border-slate-200 rounded-xl">
                  <div className="text-[11px] font-medium text-slate-500">Hall Desks &amp; Seated</div>
                  <div className="mt-1 text-xl font-bold font-mono tabular-nums text-slate-900">
                    {currentPlan.assignments.length} / {currentPlan.rows_count * currentPlan.cols_count}
                  </div>
                  <div className="text-[10px] text-slate-500">
                    {currentPlan.rows_count} rows × {currentPlan.cols_count} cols
                  </div>
                </div>

                <div className="bg-white p-3.5 border border-slate-200 rounded-xl">
                  <div className="text-[11px] font-medium text-slate-500">Checked-In / Present</div>
                  <div className="mt-1 text-xl font-bold font-mono tabular-nums text-emerald-700">
                    {currentPlan.assignments.filter((a) => a.attendance_status === 'present' || a.attendance_status === 'late').length}
                  </div>
                  <div className="text-[10px] text-slate-500">
                    {currentPlan.assignments.filter((a) => a.attendance_status === 'absent').length} absent ·{' '}
                    {currentPlan.assignments.filter((a) => !a.attendance_status).length} pending
                  </div>
                </div>

                <div className="bg-white p-3.5 border border-slate-200 rounded-xl">
                  <div className="text-[11px] font-medium text-slate-500">Extra Booklets Issued</div>
                  <div className="mt-1 text-xl font-bold font-mono tabular-nums text-slate-900">
                    {currentPlan.assignments.reduce((sum, a) => sum + Number(a.extra_booklets || 0), 0)}
                  </div>
                  <div className="text-[10px] text-slate-500">Logged across hall desks</div>
                </div>

                <div className="bg-white p-3.5 border border-slate-200 rounded-xl">
                  <div className="text-[11px] font-medium text-slate-500">Proctor Incidents</div>
                  <div className="mt-1 text-xl font-bold font-mono tabular-nums text-rose-700">
                    {currentPlan.assignments.filter((a) => a.incident_severity && a.incident_severity !== 'none').length}
                  </div>
                  <div className="text-[10px] text-slate-500">Click any desk below to log</div>
                </div>

                <div className="bg-white p-3.5 border border-slate-200 rounded-xl col-span-2 lg:col-span-1">
                  <div className="text-[11px] font-medium text-slate-500">Proctor &amp; Strategy</div>
                  <div className="mt-1 text-xs font-bold text-slate-800 truncate" title={currentPlan.invigilator}>
                    {currentPlan.invigilator || 'Staff Invigilator'}
                  </div>
                  <div className="text-[10px] text-emerald-700 font-medium capitalize">
                    {currentPlan.seating_strategy.replace(/_/g, ' ')}
                  </div>
                </div>
              </div>

              {/* Conflict / Warning Notice if adjacent same-grade desks exist */}
              {(currentPlan.conflicts_count ?? 0) > 0 ? (
                <div className="p-4 bg-amber-50 border border-amber-200 rounded-xl flex items-start gap-3">
                  <AlertTriangle className="w-5 h-5 text-amber-600 shrink-0 mt-0.5" />
                  <div className="text-xs text-amber-900">
                    <span className="font-semibold">Anti-Cheating Notice: </span>
                    {currentPlan.conflicts_count} desk location(s) have adjacent candidates of the same grade due to limited alternate cohort capacity. Desks flagged in amber require enhanced proctor supervision.
                  </div>
                </div>
              ) : (
                <div className="p-3 bg-emerald-50 border border-emerald-200 rounded-xl flex items-center gap-2.5">
                  <CheckCircle2 className="w-4 h-4 text-emerald-700 shrink-0" />
                  <div className="text-xs font-medium text-emerald-900">
                    Zero Anti-Cheating Conflicts: All adjacent desks successfully interleaved with distinct class cohorts.
                  </div>
                </div>
              )}

              {/* Visual Exam Hall Floor Plan Grid */}
              <div className="bg-white border border-slate-200 rounded-xl p-5 shadow-sm space-y-4">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 border-b border-slate-100 pb-3">
                  <div>
                    <h4 className="text-sm font-bold text-slate-900 flex items-center gap-2">
                      <LayoutGrid className="w-4 h-4 text-emerald-700" />
                      <span>Interactive Hall Desk Floor Plan &amp; Proctor Console</span>
                    </h4>
                    <p className="text-xs text-slate-500">
                      Tap any candidate desk on tablet/mobile to mark Present/Absent, issue extra booklets, or log an exam incident.
                    </p>
                  </div>

                  {/* Legend */}
                  <div className="flex items-center gap-2 flex-wrap text-[11px]">
                    <span className="font-semibold text-slate-600">Cohorts:</span>
                    {planGrades.map((grade) => (
                      <span
                        key={grade}
                        className={`px-2 py-0.5 rounded border text-[10px] font-semibold ${getGradeBadgeClass(grade)}`}
                      >
                        {grade}
                      </span>
                    ))}
                  </div>
                </div>

                {/* Whiteboard / Proctor Stage Indicator */}
                <div className="w-full bg-[#faf8f3] border border-slate-200 text-slate-800 text-center py-2 px-4 rounded-lg text-xs font-mono tracking-wider font-bold uppercase flex items-center justify-center gap-2 shadow-2xs">
                  <span className="text-[#047857]">▲</span>
                  <span>FRONT OF HALL · TEACHER / CHIEF PROCTOR PLATFORM &amp; WHITEBOARD</span>
                  <span className="text-[#047857]">▲</span>
                </div>

                {/* Grid Container */}
                <div className="overflow-x-auto py-2">
                  <div
                    className="grid gap-3 min-w-[620px]"
                    style={{
                      gridTemplateColumns: `repeat(${currentPlan.cols_count}, minmax(135px, 1fr))`,
                    }}
                  >
                    {Array.from({ length: currentPlan.rows_count }).flatMap((_, rIndex) => {
                      const rowNum = rIndex + 1;
                      return Array.from({ length: currentPlan.cols_count }).map((_, cIndex) => {
                        const colNum = cIndex + 1;
                        const deskNum = `D-${(rIndex * currentPlan.cols_count + colNum).toString().padStart(2, '0')}`;
                        const assignment = currentPlan.assignments.find(
                          (a) => a.row === rowNum && a.col === colNum
                        );

                        const hasDisciplinary = assignment?.incident_severity === 'disciplinary';
                        const isAbsent = assignment?.attendance_status === 'absent';
                        const isPresent = assignment?.attendance_status === 'present' || assignment?.attendance_status === 'late';

                        return (
                          <div
                            key={`desk-${rowNum}-${colNum}`}
                            onClick={() => {
                              if (assignment && canCreate) {
                                openProctorDeskModal(assignment);
                              }
                            }}
                            role={assignment && canCreate ? 'button' : undefined}
                            tabIndex={assignment && canCreate ? 0 : undefined}
                            onKeyDown={(e) => {
                              if ((e.key === 'Enter' || e.key === ' ') && assignment && canCreate) {
                                e.preventDefault();
                                openProctorDeskModal(assignment);
                              }
                            }}
                            className={`p-2.5 rounded-xl border transition-all text-left relative flex flex-col justify-between min-h-[118px] ${
                              assignment
                                ? `${canCreate ? 'cursor-pointer hover:border-emerald-600 hover:shadow-md' : ''} ${
                                    hasDisciplinary
                                      ? 'bg-rose-50 border-rose-300 shadow-sm'
                                      : isAbsent
                                      ? 'bg-slate-100 border-slate-300 opacity-80'
                                      : assignment.has_conflict
                                      ? 'bg-amber-50/70 border-amber-300 shadow-sm'
                                      : isPresent
                                      ? 'bg-emerald-50/60 border-emerald-300'
                                      : 'bg-slate-50/80 border-slate-200'
                                  }`
                                : 'bg-slate-50/30 border-dashed border-slate-200 text-slate-400'
                            }`}
                          >
                            {/* Desk Header */}
                            <div className="flex items-center justify-between text-[10px] font-mono mb-1.5">
                              <span className="font-bold text-slate-700 bg-white px-1.5 py-0.5 rounded border border-slate-200">
                                {assignment?.desk_number || deskNum}
                              </span>
                              {assignment?.attendance_status ? (
                                <span
                                  className={`px-1.5 py-0.5 rounded font-sans font-semibold text-[9px] uppercase ${
                                    assignment.attendance_status === 'present'
                                      ? 'bg-emerald-100 text-emerald-800'
                                      : assignment.attendance_status === 'late'
                                      ? 'bg-amber-100 text-amber-800'
                                      : 'bg-rose-100 text-rose-800'
                                  }`}
                                >
                                  {assignment.attendance_status}
                                </span>
                              ) : (
                                <span className="text-slate-400">
                                  R{rowNum} C{colNum}
                                </span>
                              )}
                            </div>

                            {/* Candidate Content */}
                            {assignment ? (
                              <div className="space-y-1">
                                <div className="text-xs font-bold text-slate-900 line-clamp-2 leading-tight" title={assignment.student_name}>
                                  {assignment.student_name}
                                </div>
                                <div className="font-mono text-[10px] text-slate-500 font-medium">
                                  {assignment.student_code}
                                </div>
                                <div className="pt-1 flex items-center justify-between gap-1 flex-wrap">
                                  <span
                                    className={`inline-block px-1.5 py-0.5 rounded text-[10px] font-semibold border ${getGradeBadgeClass(
                                      assignment.grade_level
                                    )}`}
                                  >
                                    {assignment.grade_level}
                                  </span>
                                  {(assignment.extra_booklets || 0) > 0 && (
                                    <span className="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded bg-[#047857] text-white text-[9px] font-mono">
                                      <BookOpen className="w-2.5 h-2.5" />+{assignment.extra_booklets}
                                    </span>
                                  )}
                                </div>
                                {assignment.incident_severity && assignment.incident_severity !== 'none' && (
                                  <div className="text-[9px] text-rose-700 font-semibold flex items-center gap-1 mt-1">
                                    <ShieldAlert className="w-2.5 h-2.5 shrink-0" />
                                    <span className="truncate">{assignment.incident_notes || assignment.incident_severity}</span>
                                  </div>
                                )}
                                {assignment.has_conflict && (!assignment.incident_severity || assignment.incident_severity === 'none') && (
                                  <div className="text-[9px] text-amber-700 font-semibold flex items-center gap-1 mt-1">
                                    <AlertTriangle className="w-2.5 h-2.5" />
                                    <span>Adjacent same grade</span>
                                  </div>
                                )}
                              </div>
                            ) : (
                              <div className="my-auto text-center py-2 text-[11px] font-medium text-slate-400 italic">
                                Vacant Desk
                              </div>
                            )}
                          </div>
                        );
                      });
                    })}
                  </div>
                </div>

                {/* Back of Hall Indicator */}
                <div className="w-full bg-slate-100 text-slate-500 text-center py-1.5 rounded-lg text-[10px] font-mono uppercase tracking-wider">
                  ▼ REAR ENTRANCE / EXIT AISLE ▼
                </div>
              </div>

              {/* Candidate Verification Roster Table */}
              <div className="bg-white border border-slate-200 rounded-xl overflow-hidden shadow-sm space-y-3 p-4">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                  <div>
                    <h4 className="text-sm font-bold text-slate-900 flex items-center gap-2">
                      <Users className="w-4 h-4 text-emerald-700" />
                      <span>Exam Hall Candidate Roll-Call &amp; Verification Roster</span>
                    </h4>
                    <p className="text-xs text-slate-500">
                      Proctor attendance check, desk assignment verification, and candidate signature sheet
                    </p>
                  </div>

                  <div className="flex items-center gap-2">
                    <div className="relative">
                      <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
                      <input
                        type="text"
                        placeholder="Search student or desk..."
                        value={seatingSearch}
                        onChange={(e) => setSeatingSearch(e.target.value)}
                        className="pl-8 pr-3 py-1.5 text-xs bg-slate-50 border border-slate-200 rounded-lg w-44 focus:w-56 transition-all"
                      />
                    </div>
                    <select
                      value={seatingGradeFilter}
                      onChange={(e) => setSeatingGradeFilter(e.target.value)}
                      className="px-2.5 py-1.5 text-xs bg-slate-50 border border-slate-200 rounded-lg"
                    >
                      <option value="All">All Grades</option>
                      {planGrades.map((g) => (
                        <option key={g} value={g}>
                          {g}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>

                <div className="overflow-x-auto border border-slate-100 rounded-lg">
                  <table className="w-full text-left border-collapse text-xs">
                    <thead>
                      <tr className="bg-slate-50 border-b border-slate-200 text-slate-600 font-semibold">
                        <th className="py-2.5 px-3">Desk #</th>
                        <th className="py-2.5 px-3">Candidate Full Name</th>
                        <th className="py-2.5 px-3">Student ID</th>
                        <th className="py-2.5 px-3">Class / Grade</th>
                        <th className="py-2.5 px-3">Location</th>
                        <th className="py-2.5 px-3">Anti-Cheating Status</th>
                        <th className="py-2.5 px-3 text-center">Proctor Check</th>
                        <th className="py-2.5 px-3 text-right">Candidate Signature</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {filteredAssignments.length === 0 ? (
                        <tr>
                          <td colSpan={8} className="py-8 text-center text-slate-400 italic">
                            No candidates match your search filter.
                          </td>
                        </tr>
                      ) : (
                        filteredAssignments.map((a) => (
                          <tr key={`${a.student_id}-${a.desk_number}`} className="hover:bg-slate-50/70">
                            <td className="py-2.5 px-3 font-mono font-bold text-slate-800">{a.desk_number}</td>
                            <td className="py-2.5 px-3 font-semibold text-slate-900">{a.student_name}</td>
                            <td className="py-2.5 px-3 font-mono text-slate-500">{a.student_code}</td>
                            <td className="py-2.5 px-3">
                              <span
                                className={`px-2 py-0.5 rounded text-[10px] font-semibold border ${getGradeBadgeClass(
                                  a.grade_level
                                )}`}
                              >
                                {a.grade_level}
                              </span>
                            </td>
                            <td className="py-2.5 px-3 text-slate-500 font-mono text-[11px]">
                              Row {a.row}, Col {a.col}
                            </td>
                            <td className="py-2.5 px-3">
                              {a.has_conflict ? (
                                <span className="inline-flex items-center gap-1 text-[10px] font-semibold text-amber-700 bg-amber-50 px-2 py-0.5 rounded border border-amber-200">
                                  <AlertTriangle className="w-3 h-3" />
                                  <span>Adjacent Same Grade</span>
                                </span>
                              ) : (
                                <span className="inline-flex items-center gap-1 text-[10px] font-semibold text-emerald-700 bg-emerald-50 px-2 py-0.5 rounded border border-emerald-200">
                                  <Check className="w-3 h-3" />
                                  <span>Interleaved OK</span>
                                </span>
                              )}
                            </td>
                            <td className="py-2.5 px-3 text-center">
                              <input
                                type="checkbox"
                                defaultChecked
                                className="rounded text-emerald-600 focus:ring-emerald-500 cursor-pointer"
                              />
                            </td>
                            <td className="py-2.5 px-3 text-right">
                              <div className="w-24 h-5 border-b border-dashed border-slate-300 ml-auto" />
                            </td>
                          </tr>
                        ))
                      )}
                    </tbody>
                  </table>
                </div>

                <div className="flex items-center justify-between text-xs text-slate-500 pt-1">
                  <span>Showing {filteredAssignments.length} of {currentPlan.assignments.length} assigned candidate desks</span>
                  <button
                    type="button"
                    onClick={handleExportPdf}
                    className="text-xs font-semibold text-[#047857] hover:underline inline-flex items-center gap-1"
                  >
                    <Download className="w-3.5 h-3.5" />
                    <span>Download Official PDF Roll-Call Roster</span>
                  </button>
                </div>
              </div>
            </div>
          )}
        </div>
      )}

      {/* MODAL 1: SCHEDULE EXAM PAPER */}
      <Modal open={scheduleModalOpen} onClose={() => setScheduleModalOpen(false)} title={editingSchedule ? 'Edit Examination Paper' : 'Schedule Examination Paper'}>
        <form onSubmit={handleSaveSchedule} className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div className="sm:col-span-2">
              <label className="block text-xs font-medium text-slate-700 mb-1">Exam Title *</label>
              <input
                required
                type="text"
                value={scheduleForm.exam_name}
                onChange={(e) => setScheduleForm({ ...scheduleForm, exam_name: e.target.value })}
                className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Class</label>
              <select
                value={scheduleForm.class_name}
                onChange={(e) => setScheduleForm({ ...scheduleForm, class_name: e.target.value })}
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
                value={scheduleForm.course_id}
                onChange={(e) => setScheduleForm({ ...scheduleForm, course_id: e.target.value })}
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
                value={scheduleForm.exam_date}
                onChange={(e) => setScheduleForm({ ...scheduleForm, exam_date: e.target.value })}
                className="w-full px-3 py-2 text-sm font-mono border border-slate-200 rounded-lg"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Room / Hall</label>
              <input
                type="text"
                value={scheduleForm.room}
                onChange={(e) => setScheduleForm({ ...scheduleForm, room: e.target.value })}
                className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Start Time</label>
              <input
                type="time"
                value={scheduleForm.start_time}
                onChange={(e) => setScheduleForm({ ...scheduleForm, start_time: e.target.value })}
                className="w-full px-3 py-2 text-sm font-mono border border-slate-200 rounded-lg"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">End Time</label>
              <input
                type="time"
                value={scheduleForm.end_time}
                onChange={(e) => setScheduleForm({ ...scheduleForm, end_time: e.target.value })}
                className="w-full px-3 py-2 text-sm font-mono border border-slate-200 rounded-lg"
              />
            </div>
            <div className="sm:col-span-2 space-y-2">
              <label className="block text-xs font-medium text-slate-700">Invigilator (Assigned Teacher)</label>
              <select
                value={
                  scheduleCustomInvigilator
                    ? '__custom__'
                    : teacherInvigilatorLabels.includes(scheduleForm.invigilator)
                    ? scheduleForm.invigilator
                    : scheduleForm.invigilator
                    ? '__custom__'
                    : ''
                }
                onChange={(e) => {
                  if (e.target.value === '__custom__') {
                    setScheduleCustomInvigilator(true);
                  } else {
                    setScheduleCustomInvigilator(false);
                    setScheduleForm({ ...scheduleForm, invigilator: e.target.value });
                  }
                }}
                className="w-full px-3 py-2 text-sm bg-white border border-slate-200 rounded-lg"
              >
                <option value="">-- Select Teacher / Staff Invigilator --</option>
                {teacherInvigilatorLabels.map((label) => (
                  <option key={label} value={label}>
                    {label}
                  </option>
                ))}
                <option value="__custom__">Other / External Invigilator...</option>
              </select>
              {(scheduleCustomInvigilator ||
                (scheduleForm.invigilator !== '' && !teacherInvigilatorLabels.includes(scheduleForm.invigilator))) && (
                <input
                  type="text"
                  value={scheduleForm.invigilator}
                  onChange={(e) => setScheduleForm({ ...scheduleForm, invigilator: e.target.value })}
                  placeholder="Enter custom invigilator name"
                  className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg"
                />
              )}
            </div>
          </div>
          <div className="flex justify-end gap-2 pt-3 border-t border-slate-200">
            <button
              type="button"
              onClick={() => {
                setScheduleModalOpen(false);
                setEditingSchedule(null);
              }}
              className="px-4 py-2 text-xs text-slate-700 hover:bg-slate-100 rounded-lg"
            >
              Cancel
            </button>
            <button
              type="submit"
              className="px-4 py-2 text-xs font-semibold text-white bg-[#047857] hover:bg-[#065f46] rounded-lg shadow-sm"
            >
              {editingSchedule ? 'Update Exam Schedule' : 'Save Exam Schedule'}
            </button>
          </div>
        </form>
      </Modal>

      {/* MODAL 2: GENERATE EXAM SEATING PLAN */}
      <Modal
        open={seatingModalOpen}
        onClose={() => setSeatingModalOpen(false)}
        title="Generate Automated Exam Hall Seating Plan"
      >
        <form onSubmit={handleGenerateSeatingPlan} className="space-y-4">
          <div className="bg-emerald-50 border border-emerald-200 rounded-lg p-3 text-xs text-emerald-900 leading-relaxed">
            <span className="font-bold">Anti-Cheating Algorithm: </span>
            Select two or more classes to automatically interleave candidates in adjacent desks. Candidates of the same grade level will never sit directly next to each other.
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div className="sm:col-span-2">
              <label className="block text-xs font-medium text-slate-700 mb-1">Plan Title *</label>
              <input
                required
                type="text"
                value={seatingForm.title}
                onChange={(e) => setSeatingForm({ ...seatingForm, title: e.target.value })}
                className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg"
                placeholder="e.g. End of Term 2 Examination Hall"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Hall / Room Name *</label>
              <input
                required
                type="text"
                value={seatingForm.room_name}
                onChange={(e) => setSeatingForm({ ...seatingForm, room_name: e.target.value })}
                className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg"
                placeholder="e.g. Main Assembly Hall"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Exam Date *</label>
              <input
                required
                type="date"
                value={seatingForm.exam_date}
                onChange={(e) => setSeatingForm({ ...seatingForm, exam_date: e.target.value })}
                className="w-full px-3 py-2 text-sm font-mono border border-slate-200 rounded-lg"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Session / Time Window</label>
              <input
                type="text"
                value={seatingForm.session_time}
                onChange={(e) => setSeatingForm({ ...seatingForm, session_time: e.target.value })}
                className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg"
                placeholder="e.g. Morning Session (09:00 - 11:30)"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Anti-Cheating Strategy</label>
              <select
                value={seatingForm.seating_strategy}
                onChange={(e) =>
                  setSeatingForm({
                    ...seatingForm,
                    seating_strategy: e.target.value as SeatingStrategyType,
                  })
                }
                className="w-full px-3 py-2 text-sm bg-white border border-slate-200 rounded-lg"
              >
                <option value="interleaved_grades">Interleaved Grade Levels (Recommended)</option>
                <option value="checkerboard">2D Checkerboard Distribution</option>
                <option value="alphabetical">Alphabetical by Candidate Name</option>
                <option value="random">Randomized Shuffled Order</option>
              </select>
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Hall Rows Count *</label>
              <input
                required
                type="number"
                min={1}
                max={15}
                value={seatingForm.rows_count}
                onChange={(e) => setSeatingForm({ ...seatingForm, rows_count: Number(e.target.value) })}
                className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Hall Columns Count *</label>
              <input
                required
                type="number"
                min={1}
                max={12}
                value={seatingForm.cols_count}
                onChange={(e) => setSeatingForm({ ...seatingForm, cols_count: Number(e.target.value) })}
                className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg"
              />
              <span className="text-[10px] text-slate-500">
                Total Capacity: {seatingForm.rows_count * seatingForm.cols_count} desks
              </span>
            </div>

            <div className="sm:col-span-2">
              <label className="block text-xs font-medium text-slate-700 mb-1.5">
                Cohorts / Classes to Seat in Hall (Multi-select) *
              </label>
              <div className="grid grid-cols-2 sm:grid-cols-3 gap-2 p-3 bg-slate-50 border border-slate-200 rounded-lg max-h-36 overflow-y-auto">
                {activeClassNames.map((className) => {
                  const checked = seatingForm.selectedClasses.includes(className);
                  return (
                    <label
                      key={className}
                      className="flex items-center gap-2 text-xs font-medium text-slate-700 cursor-pointer select-none"
                    >
                      <input
                        type="checkbox"
                        checked={checked}
                        onChange={(e) => {
                          if (e.target.checked) {
                            setSeatingForm({
                              ...seatingForm,
                              selectedClasses: [...seatingForm.selectedClasses, className],
                            });
                          } else {
                            setSeatingForm({
                              ...seatingForm,
                              selectedClasses: seatingForm.selectedClasses.filter((c) => c !== className),
                            });
                          }
                        }}
                        className="rounded text-emerald-600 focus:ring-emerald-500 cursor-pointer"
                      />
                      <span>{className}</span>
                    </label>
                  );
                })}
              </div>
            </div>

            <div className="sm:col-span-2 space-y-2">
              <label className="block text-xs font-medium text-slate-700">Chief Proctor / Invigilator (Teacher Roster)</label>
              <select
                value={
                  seatingCustomInvigilator
                    ? '__custom__'
                    : teacherInvigilatorLabels.includes(seatingForm.invigilator)
                    ? seatingForm.invigilator
                    : seatingForm.invigilator
                    ? '__custom__'
                    : ''
                }
                onChange={(e) => {
                  if (e.target.value === '__custom__') {
                    setSeatingCustomInvigilator(true);
                  } else {
                    setSeatingCustomInvigilator(false);
                    setSeatingForm({ ...seatingForm, invigilator: e.target.value });
                  }
                }}
                className="w-full px-3 py-2 text-sm bg-white border border-slate-200 rounded-lg"
              >
                <option value="">-- Select Teacher / Chief Proctor --</option>
                {teacherInvigilatorLabels.map((label) => (
                  <option key={label} value={label}>
                    {label}
                  </option>
                ))}
                <option value="__custom__">Other / External Proctor...</option>
              </select>
              {(seatingCustomInvigilator ||
                (seatingForm.invigilator !== '' && !teacherInvigilatorLabels.includes(seatingForm.invigilator))) && (
                <input
                  type="text"
                  value={seatingForm.invigilator}
                  onChange={(e) => setSeatingForm({ ...seatingForm, invigilator: e.target.value })}
                  className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg"
                  placeholder="e.g. Mr. Emmanuel Osei (Chief Proctor)"
                />
              )}
            </div>

            <div className="sm:col-span-2">
              <label className="block text-xs font-medium text-slate-700 mb-1">Proctor Notes / Instructions</label>
              <textarea
                rows={2}
                value={seatingForm.notes}
                onChange={(e) => setSeatingForm({ ...seatingForm, notes: e.target.value })}
                className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg"
                placeholder="Instructions on prohibited items, permitted calculators, time allowances..."
              />
            </div>
          </div>

          <div className="flex justify-end gap-2 pt-3 border-t border-slate-200">
            <button
              type="button"
              onClick={() => setSeatingModalOpen(false)}
              className="px-4 py-2 text-xs text-slate-700 hover:bg-slate-100 rounded-lg"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={generatingPlan}
              className="px-4 py-2 text-xs font-semibold text-white bg-[#047857] hover:bg-[#065f46] rounded-lg shadow-sm disabled:opacity-50 flex items-center gap-1.5"
            >
              {generatingPlan ? (
                <>
                  <RotateCcw className="w-3.5 h-3.5 animate-spin" />
                  <span>Computing Seating Plan...</span>
                </>
              ) : (
                <>
                  <LayoutGrid className="w-3.5 h-3.5" />
                  <span>Generate &amp; Interleave Desks</span>
                </>
              )}
            </button>
          </div>
        </form>
      </Modal>

      {/* MODAL 3: BROADCAST SEAT ASSIGNMENT ALERTS */}
      <Modal
        open={smsModalOpen}
        onClose={() => setSmsModalOpen(false)}
        title="Dispatch Exam Seat Assignment Alerts (SMS / WhatsApp)"
      >
        <div className="space-y-4">
          <p className="text-xs text-slate-600 leading-relaxed">
            Queue personalized desk assignment notices for <span className="font-semibold text-slate-900">{currentPlan?.title}</span> ({currentPlan?.room_name} on {currentPlan?.exam_date}) including exact Desk Number, Room Venue, and arrival instructions.
          </p>
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1.5">Alert Recipients</label>
            <div className="grid grid-cols-3 gap-2">
              {(
                [
                  { id: 'both', label: 'Parents & Students' },
                  { id: 'parents', label: 'Parents Only' },
                  { id: 'students', label: 'Students Only' },
                ] as const
              ).map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => setSmsTarget(opt.id)}
                  className={`px-3 py-2 text-xs font-semibold rounded-lg border transition-colors ${
                    smsTarget === opt.id
                      ? 'bg-[#047857] text-white border-[#047857]'
                      : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-50'
                  }`}
                >
                  {opt.label}
                </button>
              ))}
            </div>
          </div>
          <div className="flex justify-end gap-2 pt-3 border-t border-slate-200">
            <button
              type="button"
              onClick={() => setSmsModalOpen(false)}
              className="px-4 py-2 text-xs text-slate-700 hover:bg-slate-100 rounded-lg"
            >
              Cancel
            </button>
            <button
              type="button"
              onClick={handleBroadcastSeatAlerts}
              disabled={sendingSms}
              className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-[#047857] hover:bg-[#065f46] rounded-lg shadow-sm disabled:opacity-50"
            >
              <Send className="w-3.5 h-3.5" />
              <span>{sendingSms ? 'Queueing Alerts...' : 'Send Seat Alerts Now'}</span>
            </button>
          </div>
        </div>
      </Modal>

      {/* MODAL 4: LIVE PROCTOR QR DESK CHECK-IN */}
      <Modal
        open={qrCheckInOpen}
        onClose={() => setQrCheckInOpen(false)}
        title={`Live Hall QR Check-In · ${currentPlan?.room_name || ''}`}
      >
        <div className="space-y-4">
          <div className="rounded-xl overflow-hidden bg-slate-900 aspect-video relative flex items-center justify-center">
            <video ref={qrVideoRef} className="w-full h-full object-cover" muted playsInline />
            <canvas ref={qrCanvasRef} className="hidden" />
            <div className="absolute bottom-2 left-2 right-2 bg-slate-950/75 text-white text-[11px] px-3 py-1.5 rounded-lg text-center">
              Hold a Desk Tag QR code in front of the camera or enter Desk # / Student ID below
            </div>
          </div>

          <form
            onSubmit={(e) => {
              e.preventDefault();
              handleQrPayloadCheckIn(qrManualInput);
            }}
            className="flex gap-2"
          >
            <input
              type="text"
              value={qrManualInput}
              onChange={(e) => setQrManualInput(e.target.value)}
              placeholder="Scan or type Desk # (e.g. D-01) or Student Code..."
              className="flex-1 px-3 py-2 text-sm border border-slate-200 rounded-lg font-mono"
            />
            <button
              type="submit"
              className="px-4 py-2 text-xs font-semibold text-white bg-[#047857] hover:bg-[#065f46] rounded-lg whitespace-nowrap shrink-0"
            >
              Check In
            </button>
          </form>

          {qrFeedback && (
            <div
              className={`p-3 rounded-lg text-xs font-semibold border ${
                qrFeedback.type === 'success'
                  ? 'bg-emerald-50 border-emerald-200 text-emerald-900'
                  : 'bg-red-50 border-red-200 text-red-900'
              }`}
            >
              {qrFeedback.text}
            </div>
          )}
        </div>
      </Modal>

      {/* MODAL 5: PROCTOR DESK INCIDENT & ATTENDANCE LOGGER */}
      <Modal
        open={proctorSeat !== null}
        onClose={() => setProctorSeat(null)}
        title={proctorSeat ? `Proctor Desk Log · ${proctorSeat.desk_number} (${proctorSeat.student_name})` : 'Proctor Log'}
      >
        {proctorSeat && (
          <form onSubmit={handleSaveProctorSeat} className="space-y-4">
            <div className="p-3 bg-slate-50 border border-slate-200 rounded-lg text-xs flex items-center justify-between">
              <div>
                <div className="font-bold text-slate-900">{proctorSeat.student_name}</div>
                <div className="font-mono text-slate-500">
                  {proctorSeat.student_code} · {proctorSeat.grade_level}
                </div>
              </div>
              <span className="px-2.5 py-1 rounded bg-[#047857] text-white font-mono font-bold">
                {proctorSeat.desk_number}
              </span>
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1.5">Candidate Hall Attendance</label>
              <div className="grid grid-cols-3 gap-2">
                {(['present', 'late', 'absent'] as const).map((st) => (
                  <button
                    key={st}
                    type="button"
                    onClick={() => setProctorForm({ ...proctorForm, attendance_status: st })}
                    className={`py-2.5 px-3 text-xs font-semibold rounded-lg border capitalize transition-colors ${
                      proctorForm.attendance_status === st
                        ? st === 'present'
                          ? 'bg-[#047857] text-white border-[#047857]'
                          : st === 'late'
                          ? 'bg-amber-600 text-white border-amber-600'
                          : 'bg-rose-700 text-white border-rose-700'
                        : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-50'
                    }`}
                  >
                    {st}
                  </button>
                ))}
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1.5">Extra Answer Booklets Issued</label>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() =>
                      setProctorForm({ ...proctorForm, extra_booklets: Math.max(0, proctorForm.extra_booklets - 1) })
                    }
                    className="w-9 h-9 rounded-lg border border-slate-200 bg-white font-bold text-slate-700 hover:bg-slate-50"
                  >
                    -
                  </button>
                  <span className="w-12 text-center font-mono text-base font-bold text-slate-900">
                    {proctorForm.extra_booklets}
                  </span>
                  <button
                    type="button"
                    onClick={() =>
                      setProctorForm({ ...proctorForm, extra_booklets: Math.min(20, proctorForm.extra_booklets + 1) })
                    }
                    className="w-9 h-9 rounded-lg border border-slate-200 bg-white font-bold text-slate-700 hover:bg-slate-50"
                  >
                    +
                  </button>
                </div>
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1.5">Incident / Irregularity Level</label>
                <select
                  value={proctorForm.incident_severity}
                  onChange={(e) =>
                    setProctorForm({
                      ...proctorForm,
                      incident_severity: e.target.value as 'none' | 'minor' | 'disciplinary',
                    })
                  }
                  className="w-full px-3 py-2 text-sm bg-white border border-slate-200 rounded-lg"
                >
                  <option value="none">No Incident (Clear)</option>
                  <option value="minor">Minor Notice (Toilet / Stationery)</option>
                  <option value="disciplinary">Disciplinary Incident Log</option>
                </select>
              </div>
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Proctor Remarks &amp; Notes</label>
              <textarea
                rows={2}
                value={proctorForm.incident_notes}
                onChange={(e) => setProctorForm({ ...proctorForm, incident_notes: e.target.value })}
                placeholder="Optional note on booklet serial numbers, toilet exit times, or malpractice warning..."
                className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg"
              />
            </div>

            <div className="flex justify-end gap-2 pt-3 border-t border-slate-200">
              <button
                type="button"
                onClick={() => setProctorSeat(null)}
                className="px-4 py-2 text-xs text-slate-700 hover:bg-slate-100 rounded-lg"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={savingProctor}
                className="px-4 py-2 text-xs font-semibold text-white bg-[#047857] hover:bg-[#065f46] rounded-lg shadow-sm disabled:opacity-50"
              >
                {savingProctor ? 'Saving...' : 'Save Proctor Log'}
              </button>
            </div>
          </form>
        )}
      </Modal>
    </div>
  );
}

// 8. CLASS RESULTS BROADSHEET VIEW (WITH COMPETITION RANKING & BULK PDF)
export function ClassResultsView({
  activeClassNames,
  school,
  canExport = true,
  onOpenStudentReport,
}: {
  activeClassNames: string[];
  school?: School | null;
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
      for (let idx = 0; idx < bulk.reports.length; idx++) {
        if (idx > 0) doc.addPage();
        await appendTerminalReportToDocAsync(doc, bulk.reports[idx]);
      }
      drawSchoolPdfFooter(doc, school || bulk.reports[0]?.school, `${gradeLevel}-${term.replace(/\s+/g, '')}`);
      doc.save(`${gradeLevel.replace(/\s+/g, '_')}_${term.replace(/\s+/g, '_')}_bulk_report_cards.pdf`);
    } finally {
      setBulkBusy(false);
    }
  }

  async function handleBroadsheetPdf() {
    if (!data || data.rows.length === 0) return;
    const doc = new jsPDF({ orientation: 'landscape', unit: 'pt', format: 'a4' });
    const ref = `BRD-${gradeLevel.replace(/\s+/g, '')}-${term.replace(/\s+/g, '')}`.toUpperCase();
    const startY = await drawSchoolLetterhead(doc, school, {
      title: `Class Result Broadsheet — ${gradeLevel} (${term})`,
      subtitle: `Ranking Policy: ${data.ranking_policy} · Candidates Ranked: ${data.rows.length}`,
      referenceCode: ref,
    });
    autoTable(doc, {
      startY,
      margin: { left: 38, right: 38, bottom: 48 },
      head: [
        [
          'Pos',
          'Student ID',
          'Student Name',
          ...data.subjects.map((s) => s.course_code),
          'Total',
          'Avg %',
          'Remark',
        ],
      ],
      body: data.rows.map((r) => [
        String(r.position),
        r.student_code,
        r.student_name,
        ...data.subjects.map((s) =>
          r.subject_scores[String(s.id)] !== undefined ? r.subject_scores[String(s.id)].toFixed(1) : '—'
        ),
        r.total_marks.toFixed(1),
        `${r.average_score.toFixed(1)}%`,
        r.overall_remark,
      ]),
      styles: { fontSize: 8, cellPadding: 4.5 },
      headStyles: { fillColor: [4, 120, 87], textColor: 255 },
    });
    drawSchoolPdfFooter(doc, school, ref);
    doc.save(`class_broadsheet_${gradeLevel.replace(/\s+/g, '_')}_${term.replace(/\s+/g, '_')}.pdf`);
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
              onClick={handleBroadsheetPdf}
              disabled={data.rows.length === 0}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-200 hover:bg-slate-50 rounded-lg whitespace-nowrap disabled:opacity-50"
            >
              <FileText className="w-4 h-4 text-[#047857]" />
              <span>Broadsheet PDF</span>
            </button>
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
export function SalaryReportView({ canExport = true, school }: { canExport?: boolean; school?: School | null }) {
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
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={async () => {
                const doc = new jsPDF({ orientation: 'landscape', unit: 'pt', format: 'a4' });
                const ref = `SAL-${month.replace(/-/g, '')}`;
                const startY = await drawSchoolLetterhead(doc, school, {
                  title: `Staff Salary & Payroll Report — ${month}`,
                  subtitle: `Teaching: ${formatCurrency(teachingTotal, 'GHS', 2)} · Non-Teaching: ${formatCurrency(nonTeachingTotal, 'GHS', 2)} · Disbursed: ${formatCurrency(paidTotal, 'GHS', 2)}`,
                  referenceCode: ref,
                });
                autoTable(doc, {
                  startY,
                  margin: { left: 38, right: 38, bottom: 48 },
                  head: [['Code', 'Staff Name', 'Category', 'Designation', 'Basic', 'Allowances', 'Deductions', 'Net Pay', 'Status']],
                  body: records.map((r) => [
                    r.employee_code,
                    r.staff_name,
                    r.staff_type,
                    r.designation,
                    formatCurrency(r.basic_salary, 'GHS', 2),
                    formatCurrency(r.allowances, 'GHS', 2),
                    formatCurrency(r.deductions, 'GHS', 2),
                    formatCurrency(r.net_pay, 'GHS', 2),
                    r.status,
                  ]),
                  styles: { fontSize: 8, cellPadding: 4.5 },
                  headStyles: { fillColor: [4, 120, 87], textColor: 255 },
                });
                drawSchoolPdfFooter(doc, school, ref);
                doc.save(`salary_report_${month}.pdf`);
              }}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-200 hover:bg-slate-50 rounded-lg whitespace-nowrap"
            >
              <FileText className="w-4 h-4 text-[#047857]" />
              <span>Export Salary PDF</span>
            </button>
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
          </div>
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
  const { language, currentLanguageMeta, isTranslating, setLanguage, languages, regions, t } = useTranslation();
  const [linkedStudents, setLinkedStudents] = useState<Student[]>([]);
  const [securityStatus, setSecurityStatus] = useState<SecurityStatus | null>(null);
  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [saving, setSaving] = useState(false);
  const [uploadingPhoto, setUploadingPhoto] = useState(false);
  const [uploadingSig, setUploadingSig] = useState(false);
  const [photoMessage, setPhotoMessage] = useState<string | null>(null);
  const [sigMessage, setSigMessage] = useState<string | null>(null);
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

  async function handleSignatureUpload(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    setUploadingSig(true);
    setError(null);
    setSigMessage(null);
    try {
      const dataUrl = await readImageFileAsDataUrl(file, 1.5 * 1024 * 1024);
      const uploaded = await api
        .uploadStorageAsset({
          category: 'staff',
          data_url: dataUrl,
          file_name: file.name,
        })
        .catch(() => ({ url: dataUrl }));
      const res = await api.updateProfile({
        full_name: user.fullName,
        signature_url: uploaded.url,
      });
      onUserUpdated?.(res.user, res.school);
      setSigMessage('Official document signature saved and synced across assigned school PDFs.');
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Unable to upload signature image.');
    } finally {
      setUploadingSig(false);
      e.target.value = '';
    }
  }

  async function handleClearSignature() {
    setUploadingSig(true);
    setError(null);
    setSigMessage(null);
    try {
      const res = await api.updateProfile({
        full_name: user.fullName,
        signature_url: '',
      });
      onUserUpdated?.(res.user, res.school);
      setSigMessage('Personal signature cleared.');
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Unable to clear signature.');
    } finally {
      setUploadingSig(false);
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
          {isTranslating ? (
            <div className="bg-amber-50 dark:bg-amber-950/50 border border-amber-200 dark:border-amber-900 text-amber-800 dark:text-amber-200 text-xs px-3 py-1.5 rounded-lg flex items-center gap-1.5">
              <Clock className="w-3.5 h-3.5 shrink-0 animate-spin" />
              <span>Loading {currentLanguageMeta.label} translations...</span>
            </div>
          ) : prefMessage ? (
            <div className="bg-emerald-50 dark:bg-emerald-950/50 border border-emerald-200 dark:border-emerald-900 text-[#047857] dark:text-emerald-300 text-xs px-3 py-1.5 rounded-lg flex items-center gap-1.5">
              <Check className="w-3.5 h-3.5 shrink-0" />
              <span>{prefMessage}</span>
            </div>
          ) : null}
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
                          <span
                            className={`px-1.5 py-0.5 text-[10px] font-mono font-bold rounded shrink-0 ${
                              active
                                ? 'bg-[#047857] text-white'
                                : 'bg-slate-200/80 dark:bg-slate-700 text-slate-600 dark:text-slate-300'
                            }`}
                          >
                            {lang.badge}
                          </span>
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
                    School Database ID #{securityStatus.rls.tenantIsolationSchoolId}
                    {securityStatus.rls.postgresConnected
                      ? ` · ${securityStatus.rls.policiesApplied} security policies`
                      : ' · Dedicated school guard'}
                  </p>
                </div>
              </div>
            </div>
          )}

          {(user.role === 'admin' || user.role === 'staff') && (
            <div className="pt-4 border-t border-slate-200 dark:border-slate-800 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <PenLine className="w-4 h-4 text-[#047857] dark:text-emerald-400" />
                  <div>
                    <p className="text-xs font-semibold text-slate-900 dark:text-white">
                      Official Document Signature
                    </p>
                    <p className="text-[11px] text-slate-500 dark:text-slate-400">
                      Used automatically beside the Headmaster/Principal on receipts, report cards, payslips &amp; operational PDFs matched to your role ({user.roleName || user.role}).
                    </p>
                  </div>
                </div>
                <div className="flex items-center gap-2">
                  <label className="cursor-pointer inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-white bg-[#047857] hover:bg-[#065f46] rounded-md transition-colors">
                    <span>{uploadingSig ? 'Saving...' : user.signature_url ? 'Replace Signature' : 'Upload Signature'}</span>
                    <input
                      type="file"
                      accept="image/png,image/jpeg,image/webp"
                      onChange={handleSignatureUpload}
                      disabled={uploadingSig}
                      className="hidden"
                    />
                  </label>
                  {user.signature_url && (
                    <button
                      type="button"
                      onClick={handleClearSignature}
                      disabled={uploadingSig}
                      className="px-2.5 py-1.5 text-xs font-medium text-red-700 bg-red-50 hover:bg-red-100 rounded-md"
                    >
                      Clear
                    </button>
                  )}
                </div>
              </div>

              {sigMessage && (
                <div className="bg-emerald-50 dark:bg-emerald-950/50 border border-emerald-200 dark:border-emerald-900 text-[#047857] dark:text-emerald-300 text-xs px-3 py-2 rounded-lg flex items-center gap-1.5">
                  <Check className="w-4 h-4 shrink-0" />
                  <span>{sigMessage}</span>
                </div>
              )}

              <div className="h-20 rounded-lg border border-dashed border-slate-300 dark:border-slate-700 bg-slate-50/70 dark:bg-slate-800/50 flex items-center justify-center p-2">
                {user.signature_url ? (
                  <img
                    src={user.signature_url}
                    alt={`${user.fullName} digital signature`}
                    className="max-h-16 max-w-full object-contain"
                  />
                ) : (
                  <p className="text-xs text-slate-400">
                    No personal digital signature uploaded yet · Upload a transparent PNG or scan (max 1.5 MB)
                  </p>
                )}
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
