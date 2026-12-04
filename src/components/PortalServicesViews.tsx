import React, { useCallback, useEffect, useState } from 'react';
import {
  AlertCircle,
  ArrowRight,
  Award,
  BookMarked,
  CalendarClock,
  CheckCircle2,
  ClipboardCheck,
  Clock,
  Download,
  Eye,
  FileCheck2,
  FileSpreadsheet,
  Fingerprint,
  GraduationCap,
  HeartPulse,
  Pause,
  Play,
  Plus,
  Printer,
  ShieldCheck,
  Sparkles,
  Star,
  Trash2,
  X,
} from 'lucide-react';
import { api } from '../api';
import { usePrintReport } from '../context/PrintReportContext';
import { downloadOfficialTranscriptPdf } from '../utils/schoolPdf';
import type {
  AnnouncementItem,
  AuthUser,
  HealthRecordItem,
  MatriculationOathRecord,
  OfficialTranscriptRecord,
  ReportScheduleItem,
  School,
  StaffEvaluationItem,
  StatusCheckerSummary,
  Teacher,
  TranscriptRequestItem,
} from '../types';
import type { NavSection } from './Sidebar';

// 1. STATUS CHECKER VIEW
export function StatusCheckerView({
  school,
  onNavigate,
}: {
  school: School;
  onNavigate: (s: NavSection) => void;
}) {
  const [summary, setSummary] = useState<StatusCheckerSummary | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const { openPrintReport } = usePrintReport();

  useEffect(() => {
    setLoading(true);
    api
      .getStatusChecker()
      .then(setSummary)
      .catch((err) => setError(err instanceof Error ? err.message : 'Unable to check academic status'))
      .finally(() => setLoading(false));
  }, []);

  if (loading) {
    return (
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-6 text-sm text-slate-500 dark:text-slate-400">
        Verifying enrollment and financial clearance status...
      </div>
    );
  }

  if (error || !summary) {
    return (
      <div className="bg-red-50 dark:bg-red-950/40 border border-red-200 dark:border-red-900 text-red-800 dark:text-red-200 rounded-xl p-5 text-sm">
        {error || 'Unable to load status record.'}
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="flex items-start gap-3.5">
          <div className="p-3 rounded-xl bg-emerald-50 dark:bg-emerald-950/60 text-[#047857] dark:text-emerald-400">
            <Fingerprint className="w-6 h-6" />
          </div>
          <div>
            <h2 className="font-display text-lg font-bold text-slate-900 dark:text-white">
              {summary.accountName}
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
              {summary.roleName} · {school.name} · {summary.academicYear} ({summary.currentTerm})
            </p>
          </div>
        </div>
        <button
          type="button"
          onClick={() =>
            openPrintReport({
              title: 'Official Academic & Fee Standing Verification',
              subtitle: `${summary.accountName} · ${summary.academicYear} (${summary.currentTerm})`,
              schoolName: school.name,
              schoolDistrict: school.district,
              schoolAddress: school.address,
              schoolPhone: school.phone,
              schoolEmail: school.email,
              schoolLogoUrl: school.crest_url || school.logo_url,
              headSignatureUrl: school.head_teacher_signature_url,
              schoolMotto: school.motto,
              academicYear: summary.academicYear,
              term: summary.currentTerm,
              category: 'Status Verification',
              kpis: [
                { label: 'Enrollment', value: summary.enrollmentStanding, change: 'Verified', positive: true },
                { label: 'Fee Clearance', value: summary.feeClearanceStatus, change: 'Ledger Checked', positive: summary.feeClearanceStatus === 'Cleared' },
                { label: 'Attendance', value: summary.attendanceStanding, change: 'Current Term', positive: true },
                { label: 'Matriculation Oath', value: summary.oathSigned ? 'Signed' : 'Pending', change: summary.oathSigned ? 'Recorded' : 'Action Needed', positive: summary.oathSigned },
              ],
              table: {
                title: 'Student Standing Records',
                columns: ['Student ID', 'Name', 'Class', 'Status', 'Outstanding Balance (GHS)'],
                rows: summary.linkedStudents.map((s) => [
                  s.student_code,
                  s.name,
                  `${s.grade_level}${s.section}`,
                  s.status,
                  s.outstanding_balance.toFixed(2),
                ]),
              },
            })
          }
          className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-[#047857] hover:bg-[#065f46] rounded-lg whitespace-nowrap"
        >
          <Printer className="w-4 h-4" />
          <span>Print Standing Slip</span>
        </button>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5">
          <p className="text-xs text-slate-500 dark:text-slate-400">Enrollment Standing</p>
          <p className="mt-1.5 text-lg font-display font-bold text-[#047857] dark:text-emerald-400">
            {summary.enrollmentStanding}
          </p>
        </div>
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5">
          <p className="text-xs text-slate-500 dark:text-slate-400">Fee Clearance</p>
          <p
            className={`mt-1.5 text-lg font-display font-bold ${
              summary.feeClearanceStatus === 'Cleared'
                ? 'text-[#047857] dark:text-emerald-400'
                : 'text-amber-700 dark:text-amber-400'
            }`}
          >
            {summary.feeClearanceStatus}
          </p>
        </div>
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5">
          <p className="text-xs text-slate-500 dark:text-slate-400">Attendance Standing</p>
          <p className="mt-1.5 text-lg font-display font-bold text-slate-900 dark:text-white">
            {summary.attendanceStanding}
          </p>
        </div>
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 flex items-center justify-between gap-2">
          <div>
            <p className="text-xs text-slate-500 dark:text-slate-400">Matriculation Oath</p>
            <p className="mt-1.5 text-lg font-display font-bold text-slate-900 dark:text-white">
              {summary.oathSigned ? 'Signed' : 'Not Signed'}
            </p>
          </div>
          {!summary.oathSigned && (
            <button
              type="button"
              onClick={() => onNavigate('matriculation_oath')}
              className="px-3 py-1.5 text-xs font-semibold text-white bg-[#047857] hover:bg-[#065f46] rounded-lg"
            >
              Sign Now
            </button>
          )}
        </div>
      </div>

      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
        <div className="px-5 py-4 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between">
          <h3 className="font-display text-sm font-semibold text-slate-900 dark:text-white">
            Student Academic &amp; Financial Verification
          </h3>
          <button
            type="button"
            onClick={() => onNavigate('fees')}
            className="text-xs font-semibold text-[#047857] dark:text-emerald-400 hover:underline"
          >
            Open Bill &amp; Payments
          </button>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-800/60 text-xs font-medium text-slate-500 dark:text-slate-400">
                <th className="py-3 px-4">Student Code</th>
                <th className="py-3 px-4">Student Name</th>
                <th className="py-3 px-4">Class / Section</th>
                <th className="py-3 px-4">Enrollment</th>
                <th className="py-3 px-4 text-right">Outstanding Fees</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200 dark:divide-slate-800 text-sm">
              {summary.linkedStudents.length === 0 ? (
                <tr>
                  <td colSpan={5} className="py-8 text-center text-xs text-slate-500 dark:text-slate-400">
                    No student ward records attached to this account yet.
                  </td>
                </tr>
              ) : (
                summary.linkedStudents.map((st) => (
                  <tr key={st.id} className="hover:bg-slate-50 dark:hover:bg-slate-800/50">
                    <td className="py-3 px-4 font-mono text-xs text-slate-600 dark:text-slate-300">{st.student_code}</td>
                    <td className="py-3 px-4 font-semibold text-slate-900 dark:text-white">{st.name}</td>
                    <td className="py-3 px-4 text-xs text-slate-600 dark:text-slate-300">
                      {st.grade_level} {st.section}
                    </td>
                    <td className="py-3 px-4 text-xs font-medium text-[#047857] dark:text-emerald-400">{st.status}</td>
                    <td className="py-3 px-4 text-right font-mono text-xs font-semibold tabular-nums">
                      {st.outstanding_balance > 0 ? (
                        <span className="text-amber-700 dark:text-amber-400">
                          GHS {st.outstanding_balance.toFixed(2)}
                        </span>
                      ) : (
                        <span className="text-[#047857] dark:text-emerald-400">Cleared (GHS 0.00)</span>
                      )}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}

// 2. UHS E-HEALTH SERVICES VIEW
export function HealthClinicView({
  user,
  activeClassNames,
}: {
  user: AuthUser;
  activeClassNames: string[];
}) {
  const [records, setRecords] = useState<HealthRecordItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [form, setForm] = useState({
    student_name: user.role === 'student' ? user.fullName : '',
    grade_level: activeClassNames[0] || 'Basic 4',
    visit_type: 'Appointment' as HealthRecordItem['visit_type'],
    symptoms: '',
    treatment: '',
    visit_date: new Date().toISOString().slice(0, 10),
  });

  const isStaffOrAdmin = user.role === 'admin' || user.role === 'staff';

  const loadRecords = useCallback(async () => {
    setLoading(true);
    try {
      setRecords(await api.getHealthRecords());
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load clinic records');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadRecords();
  }, [loadRecords]);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setSaving(true);
    setError(null);
    try {
      await api.createHealthRecord(form);
      setForm((prev) => ({ ...prev, symptoms: '', treatment: '' }));
      await loadRecords();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to save health record');
    } finally {
      setSaving(false);
    }
  }

  async function handleStatusChange(id: number, status: HealthRecordItem['status']) {
    try {
      await api.updateHealthRecordStatus(id, { status });
      await loadRecords();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to update health status');
    }
  }

  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
      <form
        onSubmit={handleSubmit}
        className="lg:col-span-4 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 space-y-4"
      >
        <div className="flex items-center gap-2 border-b border-slate-200 dark:border-slate-800 pb-3">
          <HeartPulse className="w-5 h-5 text-[#047857] dark:text-emerald-400" />
          <div>
            <h2 className="font-display text-sm font-semibold text-slate-900 dark:text-white">
              Book Clinic Appointment or Log Alert
            </h2>
            <p className="text-[11px] text-slate-500 dark:text-slate-400">
              Online health appointment &amp; infirmary screening
            </p>
          </div>
        </div>

        {error && (
          <div className="text-xs text-red-700 dark:text-red-300 bg-red-50 dark:bg-red-950/40 border border-red-200 dark:border-red-900 rounded-lg px-3 py-2">
            {error}
          </div>
        )}

        <div className="space-y-3">
          <div>
            <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">Student Name *</label>
            <input
              required
              type="text"
              value={form.student_name}
              onChange={(e) => setForm({ ...form, student_name: e.target.value })}
              placeholder="e.g. Abena Serwaa"
              className="w-full px-3 py-2 text-sm bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg text-slate-900 dark:text-white"
            />
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">Class</label>
              <select
                value={form.grade_level}
                onChange={(e) => setForm({ ...form, grade_level: e.target.value })}
                className="w-full px-3 py-2 text-sm bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg text-slate-900 dark:text-white"
              >
                {activeClassNames.map((c) => (
                  <option key={c} value={c}>
                    {c}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">Service Type</label>
              <select
                value={form.visit_type}
                onChange={(e) => setForm({ ...form, visit_type: e.target.value as HealthRecordItem['visit_type'] })}
                className="w-full px-3 py-2 text-sm bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg text-slate-900 dark:text-white"
              >
                <option value="Appointment">Appointment</option>
                <option value="Clinic Visit">Clinic Visit</option>
                <option value="Allergy Flag">Allergy Flag</option>
                <option value="Health Screening">Health Screening</option>
              </select>
            </div>
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
              Date *
            </label>
            <input
              required
              type="date"
              value={form.visit_date}
              onChange={(e) => setForm({ ...form, visit_date: e.target.value })}
              className="w-full px-3 py-2 text-sm font-mono bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg text-slate-900 dark:text-white"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
              Symptoms / Reason / Allergy Details *
            </label>
            <textarea
              required
              rows={3}
              value={form.symptoms}
              onChange={(e) => setForm({ ...form, symptoms: e.target.value })}
              placeholder="Describe symptoms, screening request, or dietary allergy..."
              className="w-full px-3 py-2 text-sm bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg text-slate-900 dark:text-white"
            />
          </div>
          {isStaffOrAdmin && (
            <div>
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                First Aid / Treatment Notes
              </label>
              <input
                type="text"
                value={form.treatment}
                onChange={(e) => setForm({ ...form, treatment: e.target.value })}
                placeholder="Medication or nurse action taken"
                className="w-full px-3 py-2 text-sm bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg text-slate-900 dark:text-white"
              />
            </div>
          )}
        </div>

        <button
          type="submit"
          disabled={saving}
          className="w-full inline-flex items-center justify-center gap-1.5 px-4 py-2.5 text-xs font-semibold text-white bg-[#047857] hover:bg-[#065f46] rounded-lg disabled:opacity-50"
        >
          <Plus className="w-4 h-4" />
          <span>{saving ? 'Submitting...' : 'Submit Health Record'}</span>
        </button>
      </form>

      <div className="lg:col-span-8 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
        <div className="px-5 py-4 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between">
          <h3 className="font-display text-sm font-semibold text-slate-900 dark:text-white">
            UHS Infirmary Appointments &amp; Medical Register
          </h3>
          <span className="text-xs font-mono text-slate-500 dark:text-slate-400">{records.length} records</span>
        </div>

        {loading ? (
          <div className="p-6 text-sm text-slate-500 dark:text-slate-400">Loading campus clinic log...</div>
        ) : records.length === 0 ? (
          <div className="py-12 text-center text-xs text-slate-500 dark:text-slate-400">
            No clinic visits or allergy flags recorded yet.
          </div>
        ) : (
          <div className="divide-y divide-slate-200 dark:divide-slate-800">
            {records.map((rec) => (
              <div key={rec.id} className="p-4 hover:bg-slate-50 dark:hover:bg-slate-800/40 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div className="space-y-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-semibold text-sm text-slate-900 dark:text-white">{rec.student_name}</span>
                    {rec.grade_level && (
                      <span className="text-xs font-mono text-slate-500 dark:text-slate-400">({rec.grade_level})</span>
                    )}
                    <span className="text-[11px] font-semibold text-[#047857] dark:text-emerald-400">
                      · {rec.visit_type}
                    </span>
                    <span className="text-[11px] font-mono text-slate-400">· {rec.visit_date}</span>
                  </div>
                  <p className="text-xs text-slate-700 dark:text-slate-300">{rec.symptoms}</p>
                  {rec.treatment && (
                    <p className="text-xs text-slate-500 dark:text-slate-400">
                      Treatment: {rec.treatment} · {rec.nurse_name}
                    </p>
                  )}
                </div>

                <div className="flex items-center gap-2 shrink-0">
                  <span
                    className={`text-xs font-semibold ${
                      rec.status === 'Active Flag'
                        ? 'text-red-700 dark:text-red-400'
                        : rec.status === 'Treated'
                        ? 'text-[#047857] dark:text-emerald-400'
                        : 'text-amber-700 dark:text-amber-400'
                    }`}
                  >
                    {rec.status}
                  </span>
                  {isStaffOrAdmin && rec.status === 'Scheduled' && (
                    <button
                      type="button"
                      onClick={() => handleStatusChange(rec.id, 'Treated')}
                      className="px-2.5 py-1 text-xs font-semibold text-white bg-[#047857] hover:bg-[#065f46] rounded"
                    >
                      Mark Treated
                    </button>
                  )}
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}

// 3. TRANSCRIPT REQUESTS & OFFICIAL MULTI-TERM TRANSCRIPT VIEW
export function TranscriptRequestsView({
  user,
  school,
  onNavigate,
}: {
  user: AuthUser;
  school: School;
  onNavigate?: (s: NavSection) => void;
}) {
  const [requests, setRequests] = useState<TranscriptRequestItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [generatingPdfId, setGeneratingPdfId] = useState<number | null>(null);
  const [directLookupCode, setDirectLookupCode] = useState('');
  const [previewTranscript, setPreviewTranscript] = useState<OfficialTranscriptRecord | null>(null);
  const [loadingPreview, setLoadingPreview] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const { openPrintReport } = usePrintReport();
  const [form, setForm] = useState({
    requester_name: user.fullName,
    student_code: '',
    document_type: 'Official Transcript' as TranscriptRequestItem['document_type'],
    destination: '',
    delivery_method: 'PDF Download' as TranscriptRequestItem['delivery_method'],
    notes: '',
  });

  const isStaffOrAdmin = user.role === 'admin' || user.role === 'staff';

  const loadRequests = useCallback(async () => {
    setLoading(true);
    try {
      setRequests(await api.getTranscriptRequests());
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load transcript requests');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadRequests();
  }, [loadRequests]);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setSubmitting(true);
    setError(null);
    try {
      await api.createTranscriptRequest(form);
      setForm((prev) => ({ ...prev, destination: '', notes: '' }));
      await loadRequests();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to submit request');
    } finally {
      setSubmitting(false);
    }
  }

  async function handleAdvanceStatus(id: number, status: TranscriptRequestItem['status']) {
    try {
      await api.updateTranscriptRequestStatus(id, status);
      await loadRequests();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to update request status');
    }
  }

  async function handleDownloadTranscriptPdf(reqItem: TranscriptRequestItem) {
    setGeneratingPdfId(reqItem.id);
    setError(null);
    try {
      const record = await api.getTranscriptRecord(reqItem.id);
      await downloadOfficialTranscriptPdf(record, school);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to generate Official Transcript PDF');
    } finally {
      setGeneratingPdfId(null);
    }
  }

  async function handleOpenTranscriptPreview(reqItem: TranscriptRequestItem) {
    setLoadingPreview(true);
    setError(null);
    try {
      const record = await api.getTranscriptRecord(reqItem.id);
      setPreviewTranscript(record);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load official transcript record');
    } finally {
      setLoadingPreview(false);
    }
  }

  async function handleDirectLookup(e: React.FormEvent) {
    e.preventDefault();
    const code = directLookupCode.trim();
    if (!code) return;
    setLoadingPreview(true);
    setError(null);
    try {
      const record = await api.getStudentTranscript(code);
      setPreviewTranscript(record);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'No student or alumni found with that ID');
    } finally {
      setLoadingPreview(false);
    }
  }

  return (
    <div className="space-y-6">
      {/* Distinction Banner & Direct Cross-Navigation Links */}
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4 sm:p-5 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div className="space-y-1">
          <div className="flex items-center gap-2">
            <GraduationCap className="w-5 h-5 text-[#047857] dark:text-emerald-400 shrink-0" />
            <h2 className="font-display text-base font-bold text-slate-900 dark:text-white">
              Official Cumulative Academic Transcripts &amp; Alumni Registrar
            </h2>
          </div>
          <p className="text-xs sm:text-sm text-slate-600 dark:text-slate-400 leading-relaxed max-w-3xl">
            Unlike single-term Terminal Reports, an Official Academic Transcript compiles chronological multi-term coursework, 30/70 assessments, Term GPAs, Cumulative GPA (4.00 scale), and graduation standing for students and alumni.
          </p>
        </div>
        {onNavigate && (
          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => onNavigate('terminal_report')}
              className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-700 transition-colors"
            >
              <span>Terminal Reports</span>
              <ArrowRight className="w-3.5 h-3.5" />
            </button>
            {isStaffOrAdmin && (
              <>
                <button
                  type="button"
                  onClick={() => onNavigate('passed_out')}
                  className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-700 transition-colors"
                >
                  <span>Alumni / Passed Out Archive</span>
                  <ArrowRight className="w-3.5 h-3.5" />
                </button>
                <button
                  type="button"
                  onClick={() => onNavigate('all_reports')}
                  className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold rounded-lg bg-[#047857] text-white hover:bg-[#065f46] transition-colors"
                >
                  <span>All Reports Hub</span>
                  <ArrowRight className="w-3.5 h-3.5" />
                </button>
              </>
            )}
          </div>
        )}
      </div>

      {/* Staff Direct Student/Alumni Transcript Generator */}
      {isStaffOrAdmin && (
        <form
          onSubmit={handleDirectLookup}
          className="bg-emerald-50/60 dark:bg-emerald-950/20 border border-emerald-200 dark:border-emerald-900/60 rounded-xl p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
        >
          <div className="min-w-0">
            <p className="text-xs font-bold text-emerald-950 dark:text-emerald-200">
              Instant Registrar Transcript Lookup (Active Students &amp; Graduated Alumni)
            </p>
            <p className="text-xs text-emerald-800/80 dark:text-emerald-300/80">
              Enter any Student or Alumni ID (e.g. <span className="font-mono font-semibold">ADM-26-1001</span> or <span className="font-mono font-semibold">ALU-25-001</span>) to preview and export their cumulative transcript PDF immediately.
            </p>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <input
              type="text"
              value={directLookupCode}
              onChange={(e) => setDirectLookupCode(e.target.value)}
              placeholder="ADM-26-1001 or ALU-25-001"
              className="px-3 py-2 text-xs font-mono bg-white dark:bg-slate-900 border border-emerald-300 dark:border-emerald-800 rounded-lg text-slate-900 dark:text-white w-48 sm:w-52"
            />
            <button
              type="submit"
              disabled={loadingPreview || !directLookupCode.trim()}
              className="px-3.5 py-2 text-xs font-semibold text-white bg-[#047857] hover:bg-[#065f46] rounded-lg disabled:opacity-50 whitespace-nowrap"
            >
              {loadingPreview ? 'Compiling...' : 'Generate Transcript'}
            </button>
          </div>
        </form>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        <form
          onSubmit={handleSubmit}
          className="lg:col-span-4 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 space-y-4"
        >
          <div className="flex items-center gap-2 border-b border-slate-200 dark:border-slate-800 pb-3">
            <FileSpreadsheet className="w-5 h-5 text-[#047857] dark:text-emerald-400" />
            <div>
              <h2 className="font-display text-sm font-semibold text-slate-900 dark:text-white">
                Request Official Transcript / Letter
              </h2>
              <p className="text-[11px] text-slate-500 dark:text-slate-400">
                Students, Guardians &amp; Alumni records queue
              </p>
            </div>
          </div>

          {error && (
            <div className="text-xs text-red-700 dark:text-red-300 bg-red-50 dark:bg-red-950/40 border border-red-200 dark:border-red-900 rounded-lg px-3 py-2">
              {error}
            </div>
          )}

          <div className="space-y-3">
            <div>
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">Requester Name *</label>
              <input
                required
                type="text"
                value={form.requester_name}
                onChange={(e) => setForm({ ...form, requester_name: e.target.value })}
                className="w-full px-3 py-2 text-sm bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg text-slate-900 dark:text-white"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                Student / Alumni ID Code
              </label>
              <input
                type="text"
                value={form.student_code}
                onChange={(e) => setForm({ ...form, student_code: e.target.value })}
                placeholder="e.g. ADM-26-1001 or ALU-25-001"
                className="w-full px-3 py-2 text-sm font-mono bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg text-slate-900 dark:text-white"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">Document Type *</label>
              <select
                value={form.document_type}
                onChange={(e) => setForm({ ...form, document_type: e.target.value as TranscriptRequestItem['document_type'] })}
                className="w-full px-3 py-2 text-sm bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg text-slate-900 dark:text-white"
              >
                <option value="Official Transcript">Official Transcript (Multi-Term)</option>
                <option value="Enrollment Attestation">Enrollment Attestation</option>
                <option value="Transfer Certificate">Transfer Certificate</option>
                <option value="Fee Clearance Letter">Fee Clearance Letter</option>
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">Destination Institution / Purpose *</label>
              <input
                required
                type="text"
                value={form.destination}
                onChange={(e) => setForm({ ...form, destination: e.target.value })}
                placeholder="e.g. Achimota School / GES Transfer"
                className="w-full px-3 py-2 text-sm bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg text-slate-900 dark:text-white"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">Delivery Method</label>
              <select
                value={form.delivery_method}
                onChange={(e) => setForm({ ...form, delivery_method: e.target.value as TranscriptRequestItem['delivery_method'] })}
                className="w-full px-3 py-2 text-sm bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg text-slate-900 dark:text-white"
              >
                <option value="PDF Download">PDF Download</option>
                <option value="Sealed Hardcopy">Sealed Hardcopy</option>
                <option value="Email Dispatch">Email Dispatch</option>
              </select>
            </div>
          </div>

          <button
            type="submit"
            disabled={submitting}
            className="w-full inline-flex items-center justify-center gap-1.5 px-4 py-2.5 text-xs font-semibold text-white bg-[#047857] hover:bg-[#065f46] rounded-lg disabled:opacity-50"
          >
            <Plus className="w-4 h-4" />
            <span>{submitting ? 'Submitting...' : 'Submit Transcript Request'}</span>
          </button>
        </form>

        <div className="lg:col-span-8 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
          <div className="px-5 py-4 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between">
            <h3 className="font-display text-sm font-semibold text-slate-900 dark:text-white">
              Transcript &amp; Attestation Queue
            </h3>
            <span className="text-xs font-mono text-slate-500 dark:text-slate-400 tabular-nums">{requests.length} requests</span>
          </div>

          {loading ? (
            <div className="p-6 text-sm text-slate-500 dark:text-slate-400">Loading transcript queue...</div>
          ) : requests.length === 0 ? (
            <div className="py-12 text-center text-xs text-slate-500 dark:text-slate-400">
              No transcript requests submitted yet.
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-800/60 text-xs font-semibold text-slate-600 dark:text-slate-300">
                    <th className="py-3 px-4">Document Type</th>
                    <th className="py-3 px-4">Requester &amp; ID</th>
                    <th className="py-3 px-4">Destination</th>
                    <th className="py-3 px-4">Status</th>
                    <th className="py-3 px-4 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200 dark:divide-slate-800 text-xs">
                  {requests.map((reqItem) => {
                    const isDownloadable = isStaffOrAdmin || reqItem.status === 'Ready' || reqItem.status === 'Issued';
                    return (
                      <tr key={reqItem.id} className="hover:bg-slate-50 dark:hover:bg-slate-800/40">
                        <td className="py-3 px-4">
                          <p className="font-semibold text-slate-900 dark:text-white">{reqItem.document_type}</p>
                          <p className="text-[11px] text-slate-500 dark:text-slate-400">{reqItem.delivery_method}</p>
                        </td>
                        <td className="py-3 px-4">
                          <p className="font-medium text-slate-800 dark:text-slate-200">{reqItem.requester_name}</p>
                          {reqItem.student_code && <p className="font-mono text-slate-500 dark:text-slate-400">{reqItem.student_code}</p>}
                        </td>
                        <td className="py-3 px-4 text-slate-600 dark:text-slate-300 max-w-[200px]">{reqItem.destination}</td>
                        <td className="py-3 px-4 font-semibold">
                          <span
                            className={
                              reqItem.status === 'Issued' || reqItem.status === 'Ready'
                                ? 'text-[#047857] dark:text-emerald-400'
                                : 'text-amber-700 dark:text-amber-400'
                            }
                          >
                            {reqItem.status}
                          </span>
                        </td>
                        <td className="py-3 px-4 text-right whitespace-nowrap">
                          <div className="inline-flex items-center justify-end gap-1.5 flex-wrap">
                            {isStaffOrAdmin && reqItem.status !== 'Issued' && (
                              <button
                                type="button"
                                onClick={() =>
                                  handleAdvanceStatus(
                                    reqItem.id,
                                    reqItem.status === 'Pending' ? 'Ready' : 'Issued'
                                  )
                                }
                                className="px-2.5 py-1.5 font-semibold text-white bg-[#047857] hover:bg-[#065f46] rounded-md"
                              >
                                {reqItem.status === 'Pending' ? 'Approve Ready' : 'Mark Issued'}
                              </button>
                            )}
                            {isDownloadable && (
                              <>
                                <button
                                  type="button"
                                  onClick={() => handleOpenTranscriptPreview(reqItem)}
                                  className="inline-flex items-center gap-1 px-2.5 py-1.5 font-semibold text-slate-700 dark:text-slate-200 bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 rounded-md"
                                  title="Preview Official Multi-Term Transcript"
                                >
                                  <Eye className="w-3.5 h-3.5" />
                                  <span>Preview</span>
                                </button>
                                <button
                                  type="button"
                                  disabled={generatingPdfId === reqItem.id}
                                  onClick={() => handleDownloadTranscriptPdf(reqItem)}
                                  className="inline-flex items-center gap-1 px-2.5 py-1.5 font-semibold text-white bg-slate-900 dark:bg-emerald-700 hover:bg-slate-800 dark:hover:bg-emerald-600 rounded-md disabled:opacity-50"
                                  title="Download Official Registrar Transcript PDF"
                                >
                                  <Download className="w-3.5 h-3.5" />
                                  <span>{generatingPdfId === reqItem.id ? 'PDF...' : 'Transcript PDF'}</span>
                                </button>
                              </>
                            )}
                            {(reqItem.status === 'Ready' || reqItem.status === 'Issued') && (
                              <button
                                type="button"
                                onClick={() =>
                                  openPrintReport({
                                    title: reqItem.document_type,
                                    subtitle: `Official Institutional Verification · ${reqItem.requester_name}`,
                                    schoolName: school.name,
                                    schoolDistrict: school.district,
                                    schoolAddress: school.address,
                                    schoolPhone: school.phone,
                                    schoolEmail: school.email,
                                    schoolLogoUrl: school.crest_url || school.logo_url,
                                    headSignatureUrl: school.head_teacher_signature_url,
                                    schoolMotto: school.motto,
                                    academicYear: school.academic_year,
                                    term: school.current_term,
                                    category: 'Registrar Records',
                                    table: {
                                      title: 'Verified Request Details',
                                      columns: ['Field', 'Value'],
                                      rows: [
                                        ['Requester', reqItem.requester_name],
                                        ['Student Code', reqItem.student_code || 'N/A'],
                                        ['Document', reqItem.document_type],
                                        ['Destination', reqItem.destination],
                                        ['Status', reqItem.status],
                                        ['Requested On', reqItem.requested_at.slice(0, 10)],
                                      ],
                                    },
                                  })
                                }
                                className="inline-flex items-center gap-1 px-2.5 py-1.5 font-medium text-slate-700 dark:text-slate-200 bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-700 rounded-md"
                              >
                                <Printer className="w-3.5 h-3.5" />
                                <span>Slip</span>
                              </button>
                            )}
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </div>
      </div>

      {/* Official Academic Transcript Preview Modal */}
      {previewTranscript && (
        <div className="fixed inset-0 z-50 bg-slate-950/60 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl max-w-4xl w-full max-h-[90vh] flex flex-col overflow-hidden shadow-2xl">
            <div className="px-6 py-4 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between gap-4 bg-slate-50/70 dark:bg-slate-800/40">
              <div>
                <h3 className="font-display text-base font-bold text-slate-900 dark:text-white">
                  Official Academic Transcript — {previewTranscript.student.first_name} {previewTranscript.student.last_name}
                </h3>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  Control No: <span className="font-mono font-semibold">{previewTranscript.cumulative.verificationCode}</span> · {previewTranscript.student.is_alumni ? 'Alumni Graduate Record' : 'Active Student Record'}
                </p>
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => downloadOfficialTranscriptPdf(previewTranscript, school)}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-white bg-[#047857] hover:bg-[#065f46] rounded-lg"
                >
                  <Download className="w-4 h-4" />
                  <span>Download Official PDF</span>
                </button>
                <button
                  type="button"
                  onClick={() => setPreviewTranscript(null)}
                  className="p-2 text-slate-500 hover:text-slate-900 dark:hover:text-white rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
            </div>

            <div className="p-6 overflow-y-auto space-y-5 text-sm">
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 bg-slate-50 dark:bg-slate-800/50 border border-slate-200 dark:border-slate-700 rounded-xl p-4 text-xs">
                <div>
                  <span className="text-slate-500 dark:text-slate-400 block">Student / Alumni ID</span>
                  <span className="font-mono font-bold text-slate-900 dark:text-white">{previewTranscript.student.student_code}</span>
                </div>
                <div>
                  <span className="text-slate-500 dark:text-slate-400 block">Class / Standing</span>
                  <span className="font-semibold text-slate-900 dark:text-white">
                    {previewTranscript.student.grade_level} ({previewTranscript.student.is_alumni ? 'Graduated' : previewTranscript.student.status})
                  </span>
                </div>
                <div>
                  <span className="text-slate-500 dark:text-slate-400 block">Cumulative Average</span>
                  <span className="font-mono font-bold text-[#047857] dark:text-emerald-400">
                    {previewTranscript.cumulative.cumulativeAverage.toFixed(1)}%
                  </span>
                </div>
                <div>
                  <span className="text-slate-500 dark:text-slate-400 block">Cumulative GPA (4.00)</span>
                  <span className="font-mono font-bold text-slate-900 dark:text-white">
                    {previewTranscript.cumulative.cumulativeGpa.toFixed(2)} · {previewTranscript.cumulative.standing}
                  </span>
                </div>
              </div>

              {previewTranscript.terms.length === 0 ? (
                <p className="text-xs text-slate-500 italic">No recorded grades on file yet for this learner.</p>
              ) : (
                previewTranscript.terms.map((term) => (
                  <div key={term.term} className="border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
                    <div className="bg-slate-900 text-white px-4 py-2.5 flex flex-wrap items-center justify-between gap-2 text-xs font-semibold">
                      <span>{term.academicYear} · {term.term}</span>
                      <span className="font-mono">
                        Mean: {term.termAverage.toFixed(1)}% · Term GPA: {term.termGpa.toFixed(2)} / 4.00
                      </span>
                    </div>
                    <div className="overflow-x-auto">
                      <table className="w-full text-left border-collapse text-xs">
                        <thead>
                          <tr className="bg-slate-50 dark:bg-slate-800/60 border-b border-slate-200 dark:border-slate-800 text-slate-600 dark:text-slate-300">
                            <th className="py-2.5 px-3">Code</th>
                            <th className="py-2.5 px-3">Subject / Course</th>
                            <th className="py-2.5 px-3 text-right">Class (30%)</th>
                            <th className="py-2.5 px-3 text-right">Exam (70%)</th>
                            <th className="py-2.5 px-3 text-right">Total</th>
                            <th className="py-2.5 px-3 text-center">Grade</th>
                            <th className="py-2.5 px-3 text-right">GP</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
                          {term.courses.map((c, idx) => (
                            <tr key={`${c.courseCode}-${idx}`}>
                              <td className="py-2 px-3 font-mono font-semibold text-slate-700 dark:text-slate-300">{c.courseCode}</td>
                              <td className="py-2 px-3 font-medium text-slate-900 dark:text-white">{c.courseTitle}</td>
                              <td className="py-2 px-3 text-right font-mono tabular-nums">{c.classScore.toFixed(1)}</td>
                              <td className="py-2 px-3 text-right font-mono tabular-nums">{c.examScore.toFixed(1)}</td>
                              <td className="py-2 px-3 text-right font-mono font-bold tabular-nums">{c.totalScore.toFixed(1)}%</td>
                              <td className="py-2 px-3 text-center">{c.letterGrade}</td>
                              <td className="py-2 px-3 text-right font-mono font-semibold tabular-nums">{c.gradePoint.toFixed(1)}</td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  </div>
                ))
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

// 4. ASSESS LECTURER / STAFF EVALUATION VIEW
export function AssessStaffView() {
  const [teachers, setTeachers] = useState<Teacher[]>([]);
  const [evaluations, setEvaluations] = useState<StaffEvaluationItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [selectedTeacherId, setSelectedTeacherId] = useState<string>('');
  const [clarity, setClarity] = useState(5);
  const [punctuality, setPunctuality] = useState(5);
  const [mastery, setMastery] = useState(5);
  const [comments, setComments] = useState('');

  const loadData = useCallback(async () => {
    setLoading(true);
    try {
      const [teacherList, evalList] = await Promise.all([
        api.getTeachers().catch(() => [] as Teacher[]),
        api.getStaffEvaluations(),
      ]);
      setTeachers(teacherList);
      setEvaluations(evalList);
      if (teacherList.length > 0 && !selectedTeacherId) {
        setSelectedTeacherId(String(teacherList[0].id));
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load faculty evaluation data');
    } finally {
      setLoading(false);
    }
  }, [selectedTeacherId]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setSaving(true);
    setError(null);
    try {
      await api.createStaffEvaluation({
        teacher_id: selectedTeacherId ? Number(selectedTeacherId) : null,
        clarity_rating: clarity,
        punctuality_rating: punctuality,
        mastery_rating: mastery,
        comments,
      });
      setComments('');
      await loadData();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to submit evaluation');
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
      <form
        onSubmit={handleSubmit}
        className="lg:col-span-5 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 space-y-4"
      >
        <div className="flex items-center gap-2 border-b border-slate-200 dark:border-slate-800 pb-3">
          <Award className="w-5 h-5 text-[#047857] dark:text-emerald-400" />
          <div>
            <h2 className="font-display text-sm font-semibold text-slate-900 dark:text-white">
              Assess Teaching Staff / Lecturer
            </h2>
            <p className="text-[11px] text-slate-500 dark:text-slate-400">
              Constructive feedback to elevate classroom quality
            </p>
          </div>
        </div>

        {error && (
          <div className="text-xs text-red-700 dark:text-red-300 bg-red-50 dark:bg-red-950/40 border border-red-200 dark:border-red-900 rounded-lg px-3 py-2">
            {error}
          </div>
        )}

        <div>
          <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
            Select Teacher / Lecturer *
          </label>
          <select
            required
            value={selectedTeacherId}
            onChange={(e) => setSelectedTeacherId(e.target.value)}
            className="w-full px-3 py-2 text-sm bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg text-slate-900 dark:text-white"
          >
            {teachers.map((t) => (
              <option key={t.id} value={t.id}>
                {t.first_name} {t.last_name} — {t.department || t.designation}
              </option>
            ))}
          </select>
        </div>

        {[
          { label: 'Lesson Clarity & Explanation', val: clarity, setVal: setClarity },
          { label: 'Punctuality & Class Consistency', val: punctuality, setVal: setPunctuality },
          { label: 'Subject Mastery & Support', val: mastery, setVal: setMastery },
        ].map((metric) => (
          <div key={metric.label} className="flex items-center justify-between gap-2">
            <span className="text-xs font-medium text-slate-700 dark:text-slate-300">{metric.label}</span>
            <div className="flex items-center gap-1">
              {[1, 2, 3, 4, 5].map((score) => (
                <button
                  key={score}
                  type="button"
                  onClick={() => metric.setVal(score)}
                  className={`p-1 rounded transition-colors ${
                    score <= metric.val ? 'text-amber-500' : 'text-slate-300 dark:text-slate-600'
                  }`}
                  aria-label={`Rate ${score} out of 5`}
                >
                  <Star className={`w-4 h-4 ${score <= metric.val ? 'fill-amber-400' : ''}`} />
                </button>
              ))}
            </div>
          </div>
        ))}

        <div>
          <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
            Feedback Comments
          </label>
          <textarea
            rows={3}
            value={comments}
            onChange={(e) => setComments(e.target.value)}
            placeholder="Share strengths or areas for improvement..."
            className="w-full px-3 py-2 text-sm bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg text-slate-900 dark:text-white"
          />
        </div>

        <button
          type="submit"
          disabled={saving || teachers.length === 0}
          className="w-full inline-flex items-center justify-center gap-1.5 px-4 py-2.5 text-xs font-semibold text-white bg-[#047857] hover:bg-[#065f46] rounded-lg disabled:opacity-50"
        >
          <CheckCircle2 className="w-4 h-4" />
          <span>{saving ? 'Submitting...' : 'Submit Assessment'}</span>
        </button>
      </form>

      <div className="lg:col-span-7 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
        <div className="px-5 py-4 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between">
          <h3 className="font-display text-sm font-semibold text-slate-900 dark:text-white">
            Submitted Faculty Assessments
          </h3>
          <span className="text-xs font-mono text-slate-500 dark:text-slate-400">{evaluations.length} reviews</span>
        </div>

        {loading ? (
          <div className="p-6 text-sm text-slate-500 dark:text-slate-400">Loading faculty evaluations...</div>
        ) : evaluations.length === 0 ? (
          <div className="py-12 text-center text-xs text-slate-500 dark:text-slate-400">
            No lecturer assessments submitted yet.
          </div>
        ) : (
          <div className="divide-y divide-slate-200 dark:divide-slate-800">
            {evaluations.map((ev) => (
              <div key={ev.id} className="p-4 space-y-1.5">
                <div className="flex items-center justify-between gap-2">
                  <div>
                    <p className="font-semibold text-sm text-slate-900 dark:text-white">{ev.teacher_name}</p>
                    <p className="text-xs text-slate-500 dark:text-slate-400">{ev.subject_or_department}</p>
                  </div>
                  <div className="flex items-center gap-1 font-mono text-sm font-bold text-[#047857] dark:text-emerald-400">
                    <Star className="w-4 h-4 fill-amber-400 text-amber-500" />
                    <span>{ev.overall_rating.toFixed(1)} / 5.0</span>
                  </div>
                </div>
                {ev.comments && <p className="text-xs text-slate-700 dark:text-slate-300">{ev.comments}</p>}
                <p className="text-[11px] font-mono text-slate-400">
                  Submitted by {ev.submitted_by_role} · Clarity {ev.clarity_rating}/5 · Punctuality {ev.punctuality_rating}/5 · Mastery {ev.mastery_rating}/5
                </p>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}

// 5. AUTOMATED REPORT SCHEDULING VIEW
export function ReportSchedulesView({ user }: { user: AuthUser }) {
  const [schedules, setSchedules] = useState<ReportScheduleItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [form, setForm] = useState({
    title: '',
    module_key: 'student_management',
    frequency: 'Weekly' as ReportScheduleItem['frequency'],
    format: 'PDF' as ReportScheduleItem['format'],
    recipient_email: user.email || '',
  });

  const loadData = useCallback(async () => {
    setLoading(true);
    try {
      setSchedules(await api.getReportSchedules());
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load scheduled reports');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadData();
  }, [loadData]);

  async function handleCreate(e: React.FormEvent) {
    e.preventDefault();
    setSaving(true);
    setError(null);
    try {
      await api.createReportSchedule(form);
      setForm((prev) => ({ ...prev, title: '' }));
      await loadData();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to create report schedule');
    } finally {
      setSaving(false);
    }
  }

  async function handleToggle(item: ReportScheduleItem) {
    await api.updateReportSchedule(item.id, { is_active: item.is_active !== 1 });
    await loadData();
  }

  async function handleRunNow(id: number) {
    await api.updateReportSchedule(id, { run_now: true });
    await loadData();
  }

  async function handleDelete(id: number) {
    await api.deleteReportSchedule(id);
    await loadData();
  }

  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
      <form
        onSubmit={handleCreate}
        className="lg:col-span-4 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 space-y-4"
      >
        <div className="flex items-center gap-2 border-b border-slate-200 dark:border-slate-800 pb-3">
          <CalendarClock className="w-5 h-5 text-[#047857] dark:text-emerald-400" />
          <div>
            <h2 className="font-display text-sm font-semibold text-slate-900 dark:text-white">
              New Automated Report Schedule
            </h2>
            <p className="text-[11px] text-slate-500 dark:text-slate-400">
              Deliver recurring analytics digests cleanly
            </p>
          </div>
        </div>

        {error && (
          <div className="text-xs text-red-700 dark:text-red-300 bg-red-50 dark:bg-red-950/40 border border-red-200 dark:border-red-900 rounded-lg px-3 py-2">
            {error}
          </div>
        )}

        <div className="space-y-3">
          <div>
            <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">Schedule Title *</label>
            <input
              required
              type="text"
              value={form.title}
              onChange={(e) => setForm({ ...form, title: e.target.value })}
              placeholder="e.g. Weekly Attendance & Fee Digest"
              className="w-full px-3 py-2 text-sm bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg text-slate-900 dark:text-white"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">Analytics Module</label>
            <select
              value={form.module_key}
              onChange={(e) => setForm({ ...form, module_key: e.target.value })}
              className="w-full px-3 py-2 text-sm bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg text-slate-900 dark:text-white"
            >
              <option value="student_management">Student Census &amp; Gender Parity</option>
              <option value="fees_financial">Fees &amp; Financial Collection</option>
              <option value="attendance">Attendance Register Summary</option>
              <option value="payroll">Payroll &amp; Staff Salaries</option>
              <option value="academic_management">Academic Grading &amp; 30/70 SBA</option>
            </select>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">Frequency</label>
              <select
                value={form.frequency}
                onChange={(e) => setForm({ ...form, frequency: e.target.value as ReportScheduleItem['frequency'] })}
                className="w-full px-3 py-2 text-sm bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg text-slate-900 dark:text-white"
              >
                <option value="Daily">Daily</option>
                <option value="Weekly">Weekly</option>
                <option value="Monthly">Monthly</option>
                <option value="End of Term">End of Term</option>
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">Format</label>
              <select
                value={form.format}
                onChange={(e) => setForm({ ...form, format: e.target.value as ReportScheduleItem['format'] })}
                className="w-full px-3 py-2 text-sm bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg text-slate-900 dark:text-white"
              >
                <option value="PDF">PDF Document</option>
                <option value="CSV">CSV Spreadsheet</option>
              </select>
            </div>
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">Recipient Email *</label>
            <input
              required
              type="email"
              value={form.recipient_email}
              onChange={(e) => setForm({ ...form, recipient_email: e.target.value })}
              className="w-full px-3 py-2 text-sm bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg text-slate-900 dark:text-white"
            />
          </div>
        </div>

        <button
          type="submit"
          disabled={saving}
          className="w-full inline-flex items-center justify-center gap-1.5 px-4 py-2.5 text-xs font-semibold text-white bg-[#047857] hover:bg-[#065f46] rounded-lg disabled:opacity-50"
        >
          <Sparkles className="w-4 h-4" />
          <span>{saving ? 'Saving...' : 'Activate Report Schedule'}</span>
        </button>
      </form>

      <div className="lg:col-span-8 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
        <div className="px-5 py-4 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between">
          <h3 className="font-display text-sm font-semibold text-slate-900 dark:text-white">
            Active Automated Schedules
          </h3>
          <span className="text-xs font-mono text-slate-500 dark:text-slate-400">{schedules.length} schedules</span>
        </div>

        {loading ? (
          <div className="p-6 text-sm text-slate-500 dark:text-slate-400">Loading automated report schedules...</div>
        ) : schedules.length === 0 ? (
          <div className="py-12 text-center text-xs text-slate-500 dark:text-slate-400">
            No automated report schedules configured yet.
          </div>
        ) : (
          <div className="divide-y divide-slate-200 dark:divide-slate-800">
            {schedules.map((item) => (
              <div key={item.id} className="p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div className="space-y-1">
                  <div className="flex items-center gap-2">
                    <span className="font-semibold text-sm text-slate-900 dark:text-white">{item.title}</span>
                    <span className="text-[11px] font-mono text-[#047857] dark:text-emerald-400">
                      · {item.frequency} ({item.format})
                    </span>
                  </div>
                  <p className="text-xs text-slate-500 dark:text-slate-400">
                    To: {item.recipient_email} · Next run: <span className="font-mono">{item.next_run_at}</span>
                    {item.last_run_at ? ` · Last run: ${item.last_run_at.slice(0, 16).replace('T', ' ')}` : ''}
                  </p>
                </div>

                <div className="flex items-center gap-2 shrink-0">
                  <button
                    type="button"
                    onClick={() => handleRunNow(item.id)}
                    className="px-2.5 py-1.5 text-xs font-medium text-slate-700 dark:text-slate-200 bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 rounded-md"
                  >
                    Run Now
                  </button>
                  <button
                    type="button"
                    onClick={() => handleToggle(item)}
                    className={`inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-semibold rounded-md ${
                      item.is_active === 1
                        ? 'text-[#047857] dark:text-emerald-400 bg-emerald-50 dark:bg-emerald-950/60'
                        : 'text-slate-500 dark:text-slate-400 bg-slate-100 dark:bg-slate-800'
                    }`}
                  >
                    {item.is_active === 1 ? <Pause className="w-3.5 h-3.5" /> : <Play className="w-3.5 h-3.5" />}
                    <span>{item.is_active === 1 ? 'Active' : 'Paused'}</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => handleDelete(item.id)}
                    className="p-1.5 text-slate-400 hover:text-red-600 rounded-md"
                    aria-label="Delete schedule"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}

// 6. MATRICULATION OATH VIEW
export function MatriculationOathView({
  user,
  school,
}: {
  user: AuthUser;
  school: School;
}) {
  const [myOath, setMyOath] = useState<MatriculationOathRecord | null>(null);
  const [recentSigners, setRecentSigners] = useState<MatriculationOathRecord[]>([]);
  const [signerName, setSignerName] = useState(user.fullName);
  const [accepted, setAccepted] = useState(false);
  const [loading, setLoading] = useState(true);
  const [signing, setSigning] = useState(false);
  const { openPrintReport } = usePrintReport();

  const oathStatement = `I, ${signerName || user.fullName}, solemnly pledge to uphold academic integrity, respect fellow learners and faculty of ${school.name}, obey institutional rules, and pursue excellence with honor throughout the ${school.academic_year} academic session.`;

  const loadData = useCallback(async () => {
    setLoading(true);
    try {
      const res = await api.getMatriculationOath();
      setMyOath(res.myOath);
      setRecentSigners(res.recentSigners);
      if (res.myOath) setAccepted(true);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadData();
  }, [loadData]);

  async function handleSign(e: React.FormEvent) {
    e.preventDefault();
    if (!accepted) return;
    setSigning(true);
    try {
      const saved = await api.signMatriculationOath({
        signer_name: signerName,
        oath_statement: oathStatement,
      });
      setMyOath(saved);
      await loadData();
    } finally {
      setSigning(false);
    }
  }

  return (
    <div className="space-y-6 max-w-4xl">
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-6 space-y-5">
        <div className="flex items-start justify-between gap-4 border-b border-slate-200 dark:border-slate-800 pb-4">
          <div className="flex items-start gap-3">
            <div className="p-2.5 rounded-lg bg-emerald-50 dark:bg-emerald-950/60 text-[#047857] dark:text-emerald-400">
              <GraduationCap className="w-6 h-6" />
            </div>
            <div>
              <h2 className="font-display text-lg font-bold text-slate-900 dark:text-white">
                Institutional Matriculation &amp; Integrity Oath
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Official enrollment pledge affirming commitment to institutional values and conduct
              </p>
            </div>
          </div>
          {myOath && (
            <button
              type="button"
              onClick={() =>
                openPrintReport({
                  title: 'Signed Matriculation Oath Certificate',
                  subtitle: `${school.name} · Official Academic Record`,
                  schoolName: school.name,
                  schoolDistrict: school.district,
                  schoolAddress: school.address,
                  schoolPhone: school.phone,
                  schoolEmail: school.email,
                  schoolLogoUrl: school.crest_url || school.logo_url,
                  headSignatureUrl: school.head_teacher_signature_url,
                  schoolMotto: school.motto,
                  academicYear: school.academic_year,
                  term: school.current_term,
                  category: 'Enrollment Oath',
                  table: {
                    title: 'Signed Pledge Record',
                    columns: ['Signatory', 'Role', 'Signed At'],
                    rows: [[myOath.signer_name, myOath.role_label, myOath.signed_at]],
                  },
                  notes: [myOath.oath_statement],
                })
              }
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-white bg-[#047857] hover:bg-[#065f46] rounded-lg"
            >
              <Printer className="w-4 h-4" />
              <span>Print Oath Certificate</span>
            </button>
          )}
        </div>

        <blockquote className="p-5 rounded-xl bg-[#faf8f3] dark:bg-slate-800/70 border border-slate-200 dark:border-slate-700 text-sm text-slate-800 dark:text-slate-100 leading-relaxed italic">
          "{oathStatement}"
        </blockquote>

        {loading ? (
          <p className="text-xs text-slate-500 dark:text-slate-400">Checking oath signature record...</p>
        ) : myOath ? (
          <div className="flex items-center gap-2 text-xs font-semibold text-[#047857] dark:text-emerald-400 bg-emerald-50 dark:bg-emerald-950/50 border border-emerald-200 dark:border-emerald-900 rounded-lg px-4 py-3">
            <FileCheck2 className="w-4 h-4" />
            <span>
              Signed by {myOath.signer_name} on {myOath.signed_at.slice(0, 16).replace('T', ' ')}
            </span>
          </div>
        ) : (
          <form onSubmit={handleSign} className="space-y-4">
            <div>
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                Full Legal Name for Digital Signature *
              </label>
              <input
                required
                type="text"
                value={signerName}
                onChange={(e) => setSignerName(e.target.value)}
                className="w-full max-w-md px-3 py-2 text-sm bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg text-slate-900 dark:text-white"
              />
            </div>
            <label className="flex items-center gap-2.5 text-xs text-slate-700 dark:text-slate-300 cursor-pointer">
              <input
                type="checkbox"
                checked={accepted}
                onChange={(e) => setAccepted(e.target.checked)}
                className="rounded border-slate-300 text-[#047857]"
              />
              <span>I affirm and digitally sign this Matriculation Oath.</span>
            </label>
            <button
              type="submit"
              disabled={!accepted || signing}
              className="inline-flex items-center gap-1.5 px-5 py-2.5 text-xs font-semibold text-white bg-[#047857] hover:bg-[#065f46] rounded-lg disabled:opacity-50"
            >
              <ShieldCheck className="w-4 h-4" />
              <span>{signing ? 'Recording Signature...' : 'Sign Matriculation Oath'}</span>
            </button>
          </form>
        )}
      </div>

      {recentSigners.length > 0 && (
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
          <div className="px-5 py-3.5 border-b border-slate-200 dark:border-slate-800">
            <h3 className="font-display text-sm font-semibold text-slate-900 dark:text-white">
              Recorded Oath Signatories ({recentSigners.length})
            </h3>
          </div>
          <div className="divide-y divide-slate-200 dark:divide-slate-800">
            {recentSigners.map((sig) => (
              <div key={sig.id} className="px-5 py-3 flex items-center justify-between text-xs">
                <div>
                  <span className="font-semibold text-slate-900 dark:text-white">{sig.signer_name}</span>
                  <span className="ml-2 text-slate-500 dark:text-slate-400">({sig.role_label})</span>
                </div>
                <span className="font-mono text-slate-500 dark:text-slate-400">
                  {sig.signed_at.slice(0, 16).replace('T', ' ')}
                </span>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}

// 7. STUDENTS' GUIDE & HANDBOOK VIEW
export function StudentsGuideView({
  school,
  onNavigate,
}: {
  school: School;
  onNavigate: (s: NavSection) => void;
}) {
  const [announcements, setAnnouncements] = useState<AnnouncementItem[]>([]);
  const { openPrintReport } = usePrintReport();

  useEffect(() => {
    api
      .getAnnouncements()
      .then(setAnnouncements)
      .catch(() => setAnnouncements([]));
  }, []);

  const handbookSections = [
    {
      title: '1. Attendance & Punctuality Standards',
      body: 'Learners are expected to arrive before 7:45 AM for morning assembly. QR ID badges must be presented at check-in; excused absences require guardian notice to the form teacher.',
    },
    {
      title: '2. Academic Integrity & 30/70 SBA Policy',
      body: 'Continuous Class Assessment accounts for 30% and End-of-Term Examinations account for 70% of terminal grades. Plagiarism or unauthorized examination assistance is strictly prohibited.',
    },
    {
      title: '3. Campus Conduct, Uniform & Dress Code',
      body: 'Full school uniform with visible student QR identification badge must be worn cleanly throughout academic hours and official excursions.',
    },
    {
      title: '4. Health, Safety & UHS Infirmary Protocol',
      body: 'All allergies or chronic medical conditions must be flagged in UHS e-Health Services. Unwell learners report immediately to the Campus Nurse Infirmary.',
    },
  ];

  return (
    <div className="space-y-6">
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="flex items-start gap-3">
          <div className="p-2.5 rounded-lg bg-emerald-50 dark:bg-emerald-950/60 text-[#047857] dark:text-emerald-400">
            <BookMarked className="w-6 h-6" />
          </div>
          <div>
            <h2 className="font-display text-lg font-bold text-slate-900 dark:text-white">
              {school.name} — Official Students&apos; Guide
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Institutional rules, academic expectations, code of conduct, and latest notices
            </p>
          </div>
        </div>
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => onNavigate('announcements')}
            className="px-3.5 py-2 text-xs font-medium text-slate-700 dark:text-slate-200 bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 rounded-lg"
          >
            Noticeboard
          </button>
          <button
            type="button"
            onClick={() =>
              openPrintReport({
                title: `${school.name} Official Students' Handbook`,
                subtitle: `${school.academic_year} Academic Code of Conduct & Regulations`,
                schoolName: school.name,
                schoolDistrict: school.district,
                schoolAddress: school.address,
                schoolPhone: school.phone,
                schoolEmail: school.email,
                schoolLogoUrl: school.crest_url || school.logo_url,
                headSignatureUrl: school.head_teacher_signature_url,
                schoolMotto: school.motto,
                academicYear: school.academic_year,
                term: school.current_term,
                category: 'Student Handbook',
                table: {
                  title: 'Core Policy Sections',
                  columns: ['Section', 'Policy Regulation'],
                  rows: handbookSections.map((h) => [h.title, h.body]),
                },
              })
            }
            className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-[#047857] hover:bg-[#065f46] rounded-lg"
          >
            <Printer className="w-4 h-4" />
            <span>Download Handbook PDF</span>
          </button>
        </div>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        {handbookSections.map((sec) => (
          <div
            key={sec.title}
            className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 space-y-2"
          >
            <h3 className="font-display text-sm font-semibold text-[#047857] dark:text-emerald-400">
              {sec.title}
            </h3>
            <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed">{sec.body}</p>
          </div>
        ))}
      </div>

      {announcements.length > 0 && (
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
          <div className="px-5 py-3.5 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between">
            <h3 className="font-display text-sm font-semibold text-slate-900 dark:text-white">
              Recent Campus Circulars &amp; Updates
            </h3>
            <button
              type="button"
              onClick={() => onNavigate('documents')}
              className="text-xs font-semibold text-[#047857] dark:text-emerald-400 hover:underline"
            >
              Policy Files
            </button>
          </div>
          <div className="divide-y divide-slate-200 dark:divide-slate-800">
            {announcements.slice(0, 4).map((a) => (
              <div key={a.id} className="p-4 space-y-1">
                <div className="flex items-center justify-between gap-2">
                  <p className="font-semibold text-xs text-slate-900 dark:text-white">{a.title}</p>
                  <span className="text-[11px] font-mono text-slate-400">{a.published_at.slice(0, 10)}</span>
                </div>
                <p className="text-xs text-slate-600 dark:text-slate-300">{a.body}</p>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
