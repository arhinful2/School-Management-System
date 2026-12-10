import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  Check,
  CheckCircle2,
  ClipboardCheck,
  Copy,
  Eye,
  EyeOff,
  FileText,
  Loader2,
  Lock,
  MessageSquarePlus,
  PackageSearch,
  Pencil,
  Search,
  Send,
  ShieldAlert,
  ShieldCheck,
  Sparkles,
  Tag,
} from 'lucide-react';
import { api } from '../api';
import type {
  AuthUser,
  DecisionEvaluateResponse,
  School,
  StudentVoiceCategory,
  StudentVoiceReport,
  StudentVoiceStatus,
  StudentVoiceUrgency,
} from '../types';
import { downloadStudentVoiceReportPdf } from '../utils/schoolPdf';
import { Modal } from './Modal';

const CATEGORY_OPTIONS: Array<{ value: StudentVoiceCategory; label: string; hint: string }> = [
  { value: 'bullying', label: 'Bullying / Harassment', hint: 'Peer intimidation, cyberbullying, or exclusion' },
  { value: 'safety', label: 'Campus Safety Hazard', hint: 'Broken fixtures, unsafe areas, or security risk' },
  { value: 'wellbeing', label: 'Student Wellbeing & Counselling', hint: 'Emotional distress, health, or support need' },
  { value: 'academic', label: 'Academic Concern', hint: 'Classroom fairness, exam issues, or learning barriers' },
  { value: 'lost_found', label: 'Digital Lost & Found', hint: 'Report a missing or found ID card, bag, or device' },
  { value: 'suggestion', label: 'Campus Suggestion', hint: 'Constructive ideas to improve school life' },
  { value: 'other', label: 'Other Concern', hint: 'General feedback or confidential issue' },
];

const URGENCY_STYLES: Record<StudentVoiceUrgency, string> = {
  low: 'bg-slate-100 text-slate-700 border-slate-200 dark:bg-slate-800 dark:text-slate-300 dark:border-slate-700',
  medium: 'bg-[#faf8f3] text-slate-700 border-slate-300 dark:bg-slate-800 dark:text-slate-200 dark:border-slate-700',
  high: 'bg-amber-50 text-amber-800 border-amber-200 dark:bg-amber-900/30 dark:text-amber-300 dark:border-amber-800',
  critical: 'bg-rose-50 text-rose-800 border-rose-200 dark:bg-rose-900/30 dark:text-rose-300 dark:border-rose-800',
};

const STATUS_STYLES: Record<StudentVoiceStatus, string> = {
  open: 'bg-amber-50 text-amber-800 border-amber-200 dark:bg-amber-900/30 dark:text-amber-300 dark:border-amber-800',
  investigating: 'bg-[#faf8f3] text-[#047857] border-emerald-300 dark:bg-emerald-950/40 dark:text-emerald-300 dark:border-emerald-800',
  action_taken: 'bg-emerald-50 text-emerald-800 border-emerald-200 dark:bg-emerald-900/30 dark:text-emerald-300 dark:border-emerald-800',
  resolved: 'bg-emerald-100 text-emerald-900 border-emerald-300 dark:bg-emerald-900/50 dark:text-emerald-200 dark:border-emerald-700',
  dismissed: 'bg-slate-100 text-slate-600 border-slate-200 dark:bg-slate-800 dark:text-slate-400 dark:border-slate-700',
};

export function StudentVoiceView({
  school,
  currentUser,
}: {
  school: School;
  currentUser: AuthUser;
}) {
  const isStaff = currentUser.role !== 'student' && currentUser.role !== 'parent';
  const [activeTab, setActiveTab] = useState<'submit' | 'triage' | 'track'>(isStaff ? 'triage' : 'submit');

  // Reports state
  const [reports, setReports] = useState<StudentVoiceReport[]>([]);
  const [loading, setLoading] = useState(false);
  const [notice, setNotice] = useState<{ type: 'success' | 'error'; text: string } | null>(null);

  // Filters (Triage)
  const [searchTerm, setSearchTerm] = useState('');
  const [filterCategory, setFilterCategory] = useState('all');
  const [filterStatus, setFilterStatus] = useState('all');
  const [filterUrgency, setFilterUrgency] = useState('all');
  const [exportingPdf, setExportingPdf] = useState(false);

  // Submit form state
  const [form, setForm] = useState({
    category: 'bullying' as StudentVoiceCategory,
    urgency: 'high' as StudentVoiceUrgency,
    title: '',
    description: '',
    location: '',
    incident_date: new Date().toISOString().slice(0, 10),
    is_anonymous: true,
    lost_found_item_type: 'lost' as 'lost' | 'found',
    lost_found_item_name: '',
  });
  const [submitting, setSubmitting] = useState(false);
  const [submittedTicket, setSubmittedTicket] = useState<string | null>(null);
  const [copiedCode, setCopiedCode] = useState(false);

  // Ticket tracker state
  const [lookupCode, setLookupCode] = useState('');
  const [lookupResult, setLookupResult] = useState<StudentVoiceReport | null>(null);
  const [lookupError, setLookupError] = useState('');
  const [lookupBusy, setLookupBusy] = useState(false);

  // Admin review modal
  const [selectedReport, setSelectedReport] = useState<StudentVoiceReport | null>(null);
  const [reviewForm, setReviewForm] = useState({
    status: 'investigating' as StudentVoiceStatus,
    admin_notes: '',
    action_taken: '',
    lost_found_status: 'reported' as 'reported' | 'claimed' | 'handed_over',
  });
  const [savingReview, setSavingReview] = useState(false);
  const [aiTriageBusy, setAiTriageBusy] = useState(false);
  const [aiTriageResult, setAiTriageResult] = useState<DecisionEvaluateResponse | null>(null);
  const [aiTriageError, setAiTriageError] = useState<string | null>(null);

  // Edit ticket details modal (staff anytime, or student/parent while ticket is open)
  const [editingReport, setEditingReport] = useState<StudentVoiceReport | null>(null);
  const [editDetailsForm, setEditDetailsForm] = useState({
    title: '',
    category: 'bullying' as StudentVoiceCategory,
    urgency: 'high' as StudentVoiceUrgency,
    location: '',
    incident_date: '',
    description: '',
    lost_found_item_type: 'lost' as 'lost' | 'found',
    lost_found_item_name: '',
  });
  const [savingDetails, setSavingDetails] = useState(false);

  const loadReports = useCallback(async () => {
    setLoading(true);
    try {
      const list = await api.getStudentVoiceReports({
        category: filterCategory,
        status: filterStatus,
        urgency: filterUrgency,
      });
      setReports(list);
    } catch (err: unknown) {
      setNotice({
        type: 'error',
        text: err instanceof Error ? err.message : 'Unable to load Student Voice records.',
      });
    } finally {
      setLoading(false);
    }
  }, [filterCategory, filterStatus, filterUrgency]);

  useEffect(() => {
    loadReports();
  }, [loadReports]);

  async function handleSubmitReport(e: React.FormEvent) {
    e.preventDefault();
    if (!form.title.trim() || !form.description.trim()) {
      setNotice({ type: 'error', text: 'Please enter both a brief title and description.' });
      return;
    }
    setSubmitting(true);
    setNotice(null);
    try {
      const res = await api.createStudentVoiceReport({
        category: form.category,
        urgency: form.urgency,
        title: form.title.trim(),
        description: form.description.trim(),
        location: form.location.trim(),
        incident_date: form.incident_date,
        is_anonymous: form.is_anonymous,
        lost_found_item_type: form.category === 'lost_found' ? form.lost_found_item_type : undefined,
        lost_found_item_name: form.category === 'lost_found' ? form.lost_found_item_name.trim() : undefined,
      });
      setSubmittedTicket(res.ticketCode);
      setForm({
        ...form,
        title: '',
        description: '',
        location: '',
        lost_found_item_name: '',
      });
      await loadReports();
    } catch (err: unknown) {
      setNotice({
        type: 'error',
        text: err instanceof Error ? err.message : 'Could not submit report. Please try again.',
      });
    } finally {
      setSubmitting(false);
    }
  }

  async function handleTrackTicket(e: React.FormEvent) {
    e.preventDefault();
    const clean = lookupCode.trim().toUpperCase();
    if (!clean) return;
    setLookupBusy(true);
    setLookupError('');
    setLookupResult(null);
    try {
      const rec = await api.getStudentVoiceTicket(clean);
      setLookupResult(rec);
    } catch (err: unknown) {
      setLookupError(err instanceof Error ? err.message : 'No matching ticket code found.');
    } finally {
      setLookupBusy(false);
    }
  }

  function openReviewModal(rep: StudentVoiceReport) {
    setSelectedReport(rep);
    setAiTriageResult(null);
    setAiTriageError(null);
    setReviewForm({
      status: rep.status,
      admin_notes: rep.admin_notes || '',
      action_taken: rep.action_taken || '',
      lost_found_status: (rep.lost_found_status as 'reported' | 'claimed' | 'handed_over') || 'reported',
    });
  }

  async function handleRunAiTriage() {
    if (!selectedReport || aiTriageBusy) return;
    setAiTriageBusy(true);
    setAiTriageError(null);
    try {
      const res = await api.evaluateDecision({
        preset: 'student_voice_triage',
        voiceReportId: selectedReport.id,
      });
      setAiTriageResult(res);
    } catch (err: unknown) {
      setAiTriageError(err instanceof Error ? err.message : 'Unable to evaluate report with AI.');
    } finally {
      setAiTriageBusy(false);
    }
  }

  async function handleSaveReview(e: React.FormEvent) {
    e.preventDefault();
    if (!selectedReport) return;
    setSavingReview(true);
    try {
      const updated = await api.updateStudentVoiceReport(selectedReport.id, {
        status: reviewForm.status,
        admin_notes: reviewForm.admin_notes,
        action_taken: reviewForm.action_taken,
        lost_found_status:
          selectedReport.category === 'lost_found' ? reviewForm.lost_found_status : undefined,
      });
      setReports((prev) => prev.map((r) => (r.id === updated.id ? updated : r)));
      setSelectedReport(null);
      setNotice({
        type: 'success',
        text: `Updated case ${updated.ticket_code} status to "${updated.status.replace(/_/g, ' ')}".`,
      });
    } catch (err: unknown) {
      setNotice({
        type: 'error',
        text: err instanceof Error ? err.message : 'Failed to update triage resolution.',
      });
    } finally {
      setSavingReview(false);
    }
  }

  function openEditDetailsModal(rep: StudentVoiceReport) {
    setEditingReport(rep);
    setEditDetailsForm({
      title: rep.title || '',
      category: rep.category,
      urgency: rep.urgency,
      location: rep.location || '',
      incident_date: rep.incident_date || new Date().toISOString().slice(0, 10),
      description: rep.description || '',
      lost_found_item_type: (rep.lost_found_item_type as 'lost' | 'found') || 'lost',
      lost_found_item_name: rep.lost_found_item_name || '',
    });
  }

  async function handleSaveEditDetails(e: React.FormEvent) {
    e.preventDefault();
    if (!editingReport) return;
    setSavingDetails(true);
    try {
      const updated = await api.updateStudentVoiceReport(editingReport.id, {
        title: editDetailsForm.title.trim(),
        category: editDetailsForm.category,
        urgency: editDetailsForm.urgency,
        location: editDetailsForm.location.trim(),
        incident_date: editDetailsForm.incident_date,
        description: editDetailsForm.description.trim(),
        lost_found_item_type:
          editDetailsForm.category === 'lost_found' ? editDetailsForm.lost_found_item_type : undefined,
        lost_found_item_name:
          editDetailsForm.category === 'lost_found' ? editDetailsForm.lost_found_item_name.trim() : undefined,
      });
      setReports((prev) => prev.map((r) => (r.id === updated.id ? updated : r)));
      setEditingReport(null);
      setNotice({
        type: 'success',
        text: `Updated details for ticket ${updated.ticket_code}.`,
      });
    } catch (err: unknown) {
      setNotice({
        type: 'error',
        text: err instanceof Error ? err.message : 'Failed to update ticket details.',
      });
    } finally {
      setSavingDetails(false);
    }
  }

  const visibleReports = useMemo(() => {
    const q = searchTerm.trim().toLowerCase();
    return reports.filter((r) => {
      if (!q) return true;
      return (
        r.title.toLowerCase().includes(q) ||
        r.description.toLowerCase().includes(q) ||
        r.ticket_code.toLowerCase().includes(q) ||
        (r.location || '').toLowerCase().includes(q) ||
        (r.lost_found_item_name || '').toLowerCase().includes(q)
      );
    });
  }, [reports, searchTerm]);

  const kpis = useMemo(() => {
    const openCount = reports.filter((r) => r.status === 'open' || r.status === 'investigating').length;
    const criticalCount = reports.filter(
      (r) => (r.urgency === 'critical' || r.urgency === 'high') && r.status !== 'resolved' && r.status !== 'dismissed'
    ).length;
    const resolvedCount = reports.filter((r) => r.status === 'resolved' || r.status === 'action_taken').length;
    const lostFoundCount = reports.filter((r) => r.category === 'lost_found').length;
    return { openCount, criticalCount, resolvedCount, lostFoundCount };
  }, [reports]);

  async function handleExportPdf() {
    setExportingPdf(true);
    try {
      await downloadStudentVoiceReportPdf(school, visibleReports);
    } catch {
      setNotice({ type: 'error', text: 'Unable to export Student Voice PDF right now.' });
    } finally {
      setExportingPdf(false);
    }
  }

  return (
    <div className="space-y-5">
      {/* Header Banner */}
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div>
          <div className="flex items-center gap-2 text-xs font-semibold text-emerald-700 dark:text-emerald-400">
            <ShieldCheck className="w-4 h-4" />
            <span>Confidential Safeguarding, Student Feedback &amp; Digital Lost &amp; Found</span>
          </div>
          <h2 className="mt-1 text-lg font-bold text-slate-900 dark:text-white">
            {school.name} — Student Voice &amp; Campus Safety Desk
          </h2>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
            Submit anonymous concerns or report lost items with a private ticket code; administration reviews prioritized cases swiftly.
          </p>
        </div>

        <div className="flex items-center gap-2 flex-wrap">
          <button
            type="button"
            onClick={() => setActiveTab('submit')}
            className={`inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold rounded-lg whitespace-nowrap shrink-0 transition-colors border ${
              activeTab === 'submit'
                ? 'bg-[#047857] border-[#047857] text-white shadow-xs'
                : 'bg-[#faf8f3] dark:bg-slate-800 border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300 hover:bg-white dark:hover:bg-slate-700'
            }`}
          >
            <MessageSquarePlus className="w-4 h-4" />
            <span>Submit Feedback / Report</span>
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('triage')}
            className={`inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold rounded-lg whitespace-nowrap shrink-0 transition-colors border ${
              activeTab === 'triage'
                ? 'bg-[#047857] border-[#047857] text-white shadow-xs'
                : 'bg-[#faf8f3] dark:bg-slate-800 border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300 hover:bg-white dark:hover:bg-slate-700'
            }`}
          >
            <ClipboardCheck className="w-4 h-4" />
            <span>{isStaff ? 'Admin Triage Queue' : 'Lost & Found / My Reports'}</span>
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('track')}
            className={`inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold rounded-lg whitespace-nowrap shrink-0 transition-colors border ${
              activeTab === 'track'
                ? 'bg-[#047857] border-[#047857] text-white shadow-xs'
                : 'bg-[#faf8f3] dark:bg-slate-800 border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300 hover:bg-white dark:hover:bg-slate-700'
            }`}
          >
            <Tag className="w-4 h-4" />
            <span>Track Ticket Code</span>
          </button>
        </div>
      </div>

      {/* KPI Row */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4">
          <div className="text-[11px] font-medium text-slate-500 dark:text-slate-400">Open / Investigating</div>
          <div className="mt-1 text-2xl font-bold font-mono tabular-nums text-slate-900 dark:text-white">
            {kpis.openCount}
          </div>
          <div className="text-[10px] text-slate-500">Awaiting resolution update</div>
        </div>
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4">
          <div className="text-[11px] font-medium text-slate-500 dark:text-slate-400">High / Critical Unresolved</div>
          <div className="mt-1 text-2xl font-bold font-mono tabular-nums text-rose-700 dark:text-rose-400">
            {kpis.criticalCount}
          </div>
          <div className="text-[10px] text-slate-500">Priority safeguarding review</div>
        </div>
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4">
          <div className="text-[11px] font-medium text-slate-500 dark:text-slate-400">Action Taken &amp; Resolved</div>
          <div className="mt-1 text-2xl font-bold font-mono tabular-nums text-emerald-700 dark:text-emerald-400">
            {kpis.resolvedCount}
          </div>
          <div className="text-[10px] text-slate-500">Closed with documented action</div>
        </div>
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4">
          <div className="text-[11px] font-medium text-slate-500 dark:text-slate-400">Digital Lost &amp; Found</div>
          <div className="mt-1 text-2xl font-bold font-mono tabular-nums text-slate-900 dark:text-white">
            {kpis.lostFoundCount}
          </div>
          <div className="text-[10px] text-slate-500">Campus lost/found item notices</div>
        </div>
      </div>

      {notice && (
        <div
          className={`p-3.5 rounded-xl border text-xs font-medium flex items-center justify-between gap-2 ${
            notice.type === 'success'
              ? 'bg-emerald-50 border-emerald-200 text-emerald-900'
              : 'bg-red-50 border-red-200 text-red-900'
          }`}
        >
          <span>{notice.text}</span>
          <button type="button" onClick={() => setNotice(null)} className="font-semibold underline shrink-0">
            Dismiss
          </button>
        </div>
      )}

      {/* TAB 1: SECURE ANONYMOUS SUBMISSION FORM */}
      {activeTab === 'submit' && (
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-5">
          <div className="lg:col-span-2 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 shadow-sm">
            {submittedTicket && (
              <div className="mb-5 p-4 bg-emerald-50 border border-emerald-200 rounded-xl space-y-2">
                <div className="flex items-center gap-2 text-emerald-900 font-bold text-sm">
                  <CheckCircle2 className="w-5 h-5 text-emerald-700" />
                  <span>Report Submitted Securely</span>
                </div>
                <p className="text-xs text-emerald-800">
                  Save your confidential tracking code below to check progress anytime without revealing your identity:
                </p>
                <div className="flex items-center gap-2 pt-1">
                  <span className="px-3 py-1.5 bg-white border border-emerald-300 rounded-lg font-mono text-base font-bold text-slate-900">
                    {submittedTicket}
                  </span>
                  <button
                    type="button"
                    onClick={() => {
                      navigator.clipboard?.writeText(submittedTicket);
                      setCopiedCode(true);
                      setTimeout(() => setCopiedCode(false), 1800);
                    }}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold bg-emerald-700 text-white rounded-lg hover:bg-emerald-800"
                  >
                    {copiedCode ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                    <span>{copiedCode ? 'Copied' : 'Copy Code'}</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setLookupCode(submittedTicket);
                      setActiveTab('track');
                    }}
                    className="px-3 py-1.5 text-xs font-semibold text-emerald-900 underline"
                  >
                    Track Now
                  </button>
                </div>
              </div>
            )}

            <form onSubmit={handleSubmitReport} className="space-y-4">
              {/* Anonymous Toggle Card */}
              <div className="p-3.5 rounded-xl bg-[#faf8f3] dark:bg-slate-800/70 border border-slate-200 dark:border-slate-700 flex items-center justify-between gap-3">
                <div className="flex items-center gap-3">
                  <div className="w-9 h-9 rounded-lg bg-[#047857] text-white flex items-center justify-center shrink-0 shadow-2xs">
                    {form.is_anonymous ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                  </div>
                  <div>
                    <div className="text-xs font-bold text-slate-900 dark:text-white flex items-center gap-1.5">
                      <span>{form.is_anonymous ? 'Anonymous Submission Active' : `Submitting as ${currentUser.fullName}`}</span>
                      <Lock className="w-3 h-3 text-emerald-600" />
                    </div>
                    <p className="text-[11px] text-slate-500 dark:text-slate-400">
                      {form.is_anonymous
                        ? 'Your name and student ID are completely stripped from the database record.'
                        : 'Staff may contact you directly for follow-up support.'}
                    </p>
                  </div>
                </div>
                <label className="inline-flex items-center gap-2 cursor-pointer shrink-0">
                  <input
                    type="checkbox"
                    checked={form.is_anonymous}
                    onChange={(e) => setForm({ ...form, is_anonymous: e.target.checked })}
                    className="rounded text-emerald-600 focus:ring-emerald-500 w-4 h-4"
                  />
                  <span className="text-xs font-semibold text-slate-700 dark:text-slate-300">Keep Anonymous</span>
                </label>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                    Concern Category *
                  </label>
                  <select
                    value={form.category}
                    onChange={(e) => setForm({ ...form, category: e.target.value as StudentVoiceCategory })}
                    className="w-full px-3 py-2 text-sm bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg"
                  >
                    {CATEGORY_OPTIONS.map((opt) => (
                      <option key={opt.value} value={opt.value}>
                        {opt.label}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                    Priority / Urgency *
                  </label>
                  <select
                    value={form.urgency}
                    onChange={(e) => setForm({ ...form, urgency: e.target.value as StudentVoiceUrgency })}
                    className="w-full px-3 py-2 text-sm bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg"
                  >
                    <option value="low">Low (Suggestion / Minor)</option>
                    <option value="medium">Medium (Standard Follow-up)</option>
                    <option value="high">High (Urgent Welfare / Bullying)</option>
                    <option value="critical">Critical (Immediate Safety Action)</option>
                  </select>
                </div>

                {form.category === 'lost_found' && (
                  <>
                    <div>
                      <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                        Lost or Found Item *
                      </label>
                      <select
                        value={form.lost_found_item_type}
                        onChange={(e) =>
                          setForm({ ...form, lost_found_item_type: e.target.value as 'lost' | 'found' })
                        }
                        className="w-full px-3 py-2 text-sm bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg"
                      >
                        <option value="lost">Lost Item (Missing)</option>
                        <option value="found">Found Item (Turned In / Located)</option>
                      </select>
                    </div>
                    <div>
                      <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                        Item Name / Color
                      </label>
                      <input
                        type="text"
                        value={form.lost_found_item_name}
                        onChange={(e) => setForm({ ...form, lost_found_item_name: e.target.value })}
                        placeholder="e.g. Scientific Calculator, Green Backpack"
                        className="w-full px-3 py-2 text-sm border border-slate-200 dark:border-slate-700 dark:bg-slate-800 rounded-lg"
                      />
                    </div>
                  </>
                )}

                <div className="sm:col-span-2">
                  <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                    Brief Subject / Headline *
                  </label>
                  <input
                    required
                    type="text"
                    value={form.title}
                    onChange={(e) => setForm({ ...form, title: e.target.value })}
                    placeholder="e.g. Bullying near Assembly Hall after break / Broken locker door in JHS 2"
                    className="w-full px-3 py-2 text-sm border border-slate-200 dark:border-slate-700 dark:bg-slate-800 rounded-lg"
                  />
                </div>

                <div>
                  <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                    Campus Location (Optional)
                  </label>
                  <input
                    type="text"
                    value={form.location}
                    onChange={(e) => setForm({ ...form, location: e.target.value })}
                    placeholder="e.g. Science Block, Courtyard, Bus Stop"
                    className="w-full px-3 py-2 text-sm border border-slate-200 dark:border-slate-700 dark:bg-slate-800 rounded-lg"
                  />
                </div>

                <div>
                  <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                    Date Observed
                  </label>
                  <input
                    type="date"
                    value={form.incident_date}
                    onChange={(e) => setForm({ ...form, incident_date: e.target.value })}
                    className="w-full px-3 py-2 text-sm font-mono border border-slate-200 dark:border-slate-700 dark:bg-slate-800 rounded-lg"
                  />
                </div>

                <div className="sm:col-span-2">
                  <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                    Detailed Description *
                  </label>
                  <textarea
                    required
                    rows={4}
                    value={form.description}
                    onChange={(e) => setForm({ ...form, description: e.target.value })}
                    placeholder="Share what happened, when it occurred, or how school leadership can help safely..."
                    className="w-full px-3 py-2 text-sm border border-slate-200 dark:border-slate-700 dark:bg-slate-800 rounded-lg"
                  />
                </div>
              </div>

              <div className="flex justify-end pt-2">
                <button
                  type="submit"
                  disabled={submitting}
                  className="inline-flex items-center gap-2 px-5 py-2.5 text-xs font-semibold text-white bg-[#047857] hover:bg-[#065f46] rounded-lg shadow-sm disabled:opacity-50 whitespace-nowrap shrink-0"
                >
                  <Send className="w-4 h-4" />
                  <span>{submitting ? 'Encrypting & Submitting...' : 'Submit Safely'}</span>
                </button>
              </div>
            </form>
          </div>

          {/* Right Guidance Column */}
          <div className="space-y-4">
            <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4 space-y-3">
              <h3 className="text-sm font-bold text-slate-900 dark:text-white flex items-center gap-2">
                <ShieldAlert className="w-4 h-4 text-emerald-700" />
                <span>How Student Voice Protects You</span>
              </h3>
              <ul className="space-y-2 text-xs text-slate-600 dark:text-slate-400">
                <li>1. Anonymous mode never writes your name, user ID, or class into the report.</li>
                <li>2. Critical &amp; High urgency reports are pinned to the top of the Headmaster &amp; Guidance triage queue.</li>
                <li>3. Save your <span className="font-mono font-semibold">VOICE-XXXXXX</span> code to verify when staff take action.</li>
              </ul>
            </div>

            <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4 space-y-2">
              <h3 className="text-sm font-bold text-slate-900 dark:text-white flex items-center gap-2">
                <PackageSearch className="w-4 h-4 text-emerald-700" />
                <span>Recent Lost &amp; Found Board</span>
              </h3>
              <div className="space-y-2">
                {reports
                  .filter((r) => r.category === 'lost_found')
                  .slice(0, 4)
                  .map((item) => (
                    <div
                      key={item.id}
                      className="p-2.5 rounded-lg bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-xs"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-semibold text-slate-900 dark:text-white truncate">{item.title}</span>
                        <span className="px-1.5 py-0.5 rounded bg-emerald-100 text-emerald-800 text-[10px] font-semibold uppercase shrink-0">
                          {item.lost_found_status || 'reported'}
                        </span>
                      </div>
                      <div className="text-[11px] text-slate-500 mt-0.5">
                        {item.location || 'Main Campus'} · <span className="font-mono">{item.ticket_code}</span>
                      </div>
                    </div>
                  ))}
                {reports.filter((r) => r.category === 'lost_found').length === 0 && (
                  <p className="text-xs text-slate-400">No lost or found items posted right now.</p>
                )}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* TAB 2: ADMIN TRIAGE QUEUE / LOST & FOUND FEED */}
      {activeTab === 'triage' && (
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 space-y-4 shadow-sm">
          <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
            <div className="flex items-center gap-2 flex-wrap flex-1">
              <div className="relative flex-1 min-w-[200px] max-w-xs">
                <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={searchTerm}
                  onChange={(e) => setSearchTerm(e.target.value)}
                  placeholder="Search ticket, keyword, location..."
                  className="w-full pl-8 pr-3 py-2 text-xs bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg"
                />
              </div>

              <select
                value={filterCategory}
                onChange={(e) => setFilterCategory(e.target.value)}
                className="px-3 py-2 text-xs bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg"
              >
                <option value="all">All Categories</option>
                {CATEGORY_OPTIONS.map((c) => (
                  <option key={c.value} value={c.value}>
                    {c.label}
                  </option>
                ))}
              </select>

              <select
                value={filterUrgency}
                onChange={(e) => setFilterUrgency(e.target.value)}
                className="px-3 py-2 text-xs bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg"
              >
                <option value="all">All Priorities</option>
                <option value="critical">Critical</option>
                <option value="high">High</option>
                <option value="medium">Medium</option>
                <option value="low">Low</option>
              </select>

              <select
                value={filterStatus}
                onChange={(e) => setFilterStatus(e.target.value)}
                className="px-3 py-2 text-xs bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg"
              >
                <option value="all">All Statuses</option>
                <option value="open">Open</option>
                <option value="investigating">Investigating</option>
                <option value="action_taken">Action Taken</option>
                <option value="resolved">Resolved</option>
                <option value="dismissed">Dismissed</option>
              </select>
            </div>

            {isStaff && (
              <button
                type="button"
                onClick={handleExportPdf}
                disabled={exportingPdf}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-slate-800 bg-white border border-slate-300 hover:bg-slate-50 rounded-lg whitespace-nowrap shrink-0"
              >
                <FileText className="w-4 h-4 text-emerald-700" />
                <span>{exportingPdf ? 'Exporting PDF...' : 'Export Triage PDF'}</span>
              </button>
            )}
          </div>

          {loading ? (
            <div className="py-10 text-center text-xs text-slate-500">Loading Student Voice reports...</div>
          ) : visibleReports.length === 0 ? (
            <div className="py-12 text-center border border-dashed border-slate-200 dark:border-slate-700 rounded-xl">
              <ShieldCheck className="w-10 h-10 text-slate-300 mx-auto" />
              <p className="mt-2 text-sm font-semibold text-slate-700 dark:text-slate-200">No reports match these filters</p>
              <p className="text-xs text-slate-500 mt-1">Adjust category/status filters or submit a new concern.</p>
            </div>
          ) : (
            <div className="space-y-3">
              {visibleReports.map((rep) => (
                <div
                  key={rep.id}
                  className="p-4 rounded-xl border border-slate-200 dark:border-slate-800 hover:border-[#047857]/60 transition-colors bg-[#faf8f3]/80 dark:bg-slate-800/30 hover:bg-white dark:hover:bg-slate-800/50"
                >
                  <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-3">
                    <div className="space-y-1.5 flex-1">
                      <div className="flex items-center gap-2 flex-wrap">
                        <span className="font-mono text-xs font-bold text-slate-700 dark:text-slate-200 bg-white dark:bg-slate-800 px-2 py-0.5 rounded border border-slate-200 dark:border-slate-700">
                          {rep.ticket_code}
                        </span>
                        <span className={`px-2 py-0.5 rounded border text-[10px] font-bold uppercase ${URGENCY_STYLES[rep.urgency]}`}>
                          {rep.urgency}
                        </span>
                        <span className={`px-2 py-0.5 rounded border text-[10px] font-semibold uppercase ${STATUS_STYLES[rep.status]}`}>
                          {rep.status.replace(/_/g, ' ')}
                        </span>
                        <span className="text-[11px] font-medium text-slate-500 capitalize">
                          {rep.category.replace(/_/g, ' ')}
                        </span>
                      </div>

                      <h4 className="text-sm font-bold text-slate-900 dark:text-white">{rep.title}</h4>
                      <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed">{rep.description}</p>

                      <div className="flex items-center gap-4 flex-wrap text-[11px] text-slate-500 pt-1">
                        <span>
                          Reporter:{' '}
                          <strong className="text-slate-700 dark:text-slate-200">
                            {rep.is_anonymous ? 'Anonymous Identity Protected' : `${rep.reporter_name} (${rep.reporter_grade || rep.reporter_role})`}
                          </strong>
                        </span>
                        {rep.location && <span>Location: {rep.location}</span>}
                        {rep.incident_date && <span>Date: {rep.incident_date}</span>}
                        {rep.category === 'lost_found' && rep.lost_found_item_name && (
                          <span>
                            Item: <strong>{rep.lost_found_item_name}</strong> ({rep.lost_found_status || 'reported'})
                          </span>
                        )}
                      </div>

                      {rep.action_taken && (
                        <div className="mt-2 p-2.5 rounded-lg bg-emerald-50/80 dark:bg-emerald-900/20 border border-emerald-200 dark:border-emerald-800 text-xs text-emerald-900 dark:text-emerald-200">
                          <span className="font-bold">Official Action Taken: </span>
                          {rep.action_taken}
                          {rep.resolved_by_name && (
                            <span className="text-[11px] text-emerald-700 dark:text-emerald-400"> — {rep.resolved_by_name}</span>
                          )}
                        </div>
                      )}

                      {isStaff && rep.admin_notes && (
                        <div className="mt-1.5 p-2 rounded-lg bg-amber-50/70 dark:bg-amber-900/20 border border-amber-200 dark:border-amber-800 text-[11px] text-amber-900 dark:text-amber-200">
                          <span className="font-bold">Confidential Staff Notes: </span>
                          {rep.admin_notes}
                        </div>
                      )}
                    </div>

                    <div className="flex flex-wrap sm:flex-col items-end gap-1.5 shrink-0 self-start">
                      {(isStaff || rep.status === 'open') && (
                        <button
                          type="button"
                          onClick={() => openEditDetailsModal(rep)}
                          className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-slate-700 bg-white hover:bg-[#faf8f3] border border-slate-200 rounded-lg whitespace-nowrap"
                        >
                          <Pencil className="w-3.5 h-3.5 text-[#047857]" />
                          <span>Edit Details</span>
                        </button>
                      )}
                      {isStaff && (
                        <button
                          type="button"
                          onClick={() => openReviewModal(rep)}
                          className="px-3.5 py-2 text-xs font-semibold text-white bg-[#047857] hover:bg-[#065f46] rounded-lg whitespace-nowrap"
                        >
                          Review &amp; Resolve
                        </button>
                      )}
                    </div>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* TAB 3: ANONYMOUS TICKET TRACKER */}
      {activeTab === 'track' && (
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-6 max-w-xl mx-auto shadow-sm space-y-4">
          <div>
            <h3 className="text-base font-bold text-slate-900 dark:text-white">Track Anonymous Ticket Code</h3>
            <p className="text-xs text-slate-500 mt-0.5">
              Enter your VOICE tracking number (e.g. <span className="font-mono">VOICE-849201</span>) to see live investigation progress.
            </p>
          </div>

          <form onSubmit={handleTrackTicket} className="flex gap-2">
            <input
              type="text"
              value={lookupCode}
              onChange={(e) => setLookupCode(e.target.value)}
              placeholder="VOICE-XXXXXX"
              className="flex-1 px-3 py-2 text-sm font-mono uppercase border border-slate-200 dark:border-slate-700 dark:bg-slate-800 rounded-lg"
            />
            <button
              type="submit"
              disabled={lookupBusy}
              className="px-4 py-2 text-xs font-semibold text-white bg-[#047857] hover:bg-[#065f46] rounded-lg whitespace-nowrap shrink-0 disabled:opacity-50"
            >
              {lookupBusy ? 'Checking...' : 'Check Status'}
            </button>
          </form>

          {lookupError && (
            <div className="p-3 rounded-lg bg-red-50 border border-red-200 text-xs text-red-800 flex items-center gap-2">
              <AlertTriangle className="w-4 h-4 shrink-0" />
              <span>{lookupError}</span>
            </div>
          )}

          {lookupResult && (
            <div className="p-4 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800/50 space-y-2">
              <div className="flex items-center justify-between gap-2">
                <span className="font-mono text-xs font-bold text-slate-900 dark:text-white">
                  {lookupResult.ticket_code}
                </span>
                <span className={`px-2 py-0.5 rounded border text-[10px] font-bold uppercase ${STATUS_STYLES[lookupResult.status]}`}>
                  {lookupResult.status.replace(/_/g, ' ')}
                </span>
              </div>
              <div className="text-sm font-bold text-slate-900 dark:text-white">{lookupResult.title}</div>
              <div className="text-xs text-slate-500">
                Category: <span className="capitalize">{lookupResult.category.replace(/_/g, ' ')}</span> · Urgency:{' '}
                <span className="uppercase font-semibold">{lookupResult.urgency}</span>
              </div>
              {lookupResult.action_taken ? (
                <div className="p-2.5 rounded-lg bg-emerald-50 border border-emerald-200 text-xs text-emerald-900 mt-2">
                  <strong>Action Taken:</strong> {lookupResult.action_taken}
                </div>
              ) : (
                <div className="text-xs text-slate-500 italic pt-1">
                  This case is queued with the Campus Safeguarding &amp; Guidance team.
                </div>
              )}
            </div>
          )}
        </div>
      )}

      {/* ADMIN REVIEW MODAL */}
      <Modal
        open={selectedReport !== null}
        onClose={() => setSelectedReport(null)}
        title={selectedReport ? `Case Triage · ${selectedReport.ticket_code}` : 'Review Case'}
      >
        {selectedReport && (
          <form onSubmit={handleSaveReview} className="space-y-4">
            <div className="p-3 bg-slate-50 border border-slate-200 rounded-lg text-xs space-y-1">
              <div className="font-bold text-slate-900">{selectedReport.title}</div>
              <div className="text-slate-600">{selectedReport.description}</div>
            </div>

            <div className="p-3 rounded-lg border border-emerald-200 bg-[#faf8f3] space-y-2">
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-bold text-slate-800 flex items-center gap-1.5">
                  <Sparkles className="w-3.5 h-3.5 text-[#047857]" />
                  <span>Calibrated AI Decision Triage</span>
                </span>
                <button
                  type="button"
                  onClick={handleRunAiTriage}
                  disabled={aiTriageBusy}
                  className="inline-flex items-center gap-1.5 px-2.5 py-1 text-[11px] font-semibold bg-[#047857] hover:bg-[#065f46] text-white rounded-md disabled:opacity-50"
                >
                  {aiTriageBusy ? <Loader2 className="w-3 h-3 animate-spin" /> : <Sparkles className="w-3 h-3" />}
                  <span>{aiTriageBusy ? 'Scoring...' : 'Run Decision Check'}</span>
                </button>
              </div>
              {aiTriageError && <p className="text-[11px] text-red-700">{aiTriageError}</p>}
              {aiTriageResult && (
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-2 pt-1 text-[11px]">
                  {aiTriageResult.answers.requires_escalation && (
                    <div className="p-2 rounded bg-white border border-slate-200">
                      <div className="text-slate-500">Escalation Needed</div>
                      <div className="font-bold text-slate-900 mt-0.5">
                        {(aiTriageResult.answers.requires_escalation.noul ?? 0) >= 0.5 ? 'YES' : 'NO'} (
                        {Math.round((aiTriageResult.answers.requires_escalation.noul ?? 0) * 100)}%)
                      </div>
                    </div>
                  )}
                  {aiTriageResult.answers.recommended_category && (
                    <div className="p-2 rounded bg-white border border-slate-200">
                      <div className="text-slate-500">Category Match</div>
                      <div className="font-bold text-[#047857] capitalize mt-0.5">
                        {String(aiTriageResult.answers.recommended_category.choice || '').replace(/_/g, ' ')}
                      </div>
                    </div>
                  )}
                  {aiTriageResult.answers.severity_rubric && (
                    <div className="p-2 rounded bg-white border border-slate-200">
                      <div className="text-slate-500">Severity Rubric</div>
                      <div className="font-bold text-slate-900 mt-0.5">
                        Level {aiTriageResult.answers.severity_rubric.score} (
                        {aiTriageResult.answers.severity_rubric.normalizedScore ?? 0}%)
                      </div>
                    </div>
                  )}
                </div>
              )}
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Resolution Status</label>
                <select
                  value={reviewForm.status}
                  onChange={(e) => setReviewForm({ ...reviewForm, status: e.target.value as StudentVoiceStatus })}
                  className="w-full px-3 py-2 text-sm bg-white border border-slate-200 rounded-lg"
                >
                  <option value="open">Open</option>
                  <option value="investigating">Investigating</option>
                  <option value="action_taken">Action Taken</option>
                  <option value="resolved">Resolved</option>
                  <option value="dismissed">Dismissed</option>
                </select>
              </div>

              {selectedReport.category === 'lost_found' && (
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">Item Claim Status</label>
                  <select
                    value={reviewForm.lost_found_status}
                    onChange={(e) =>
                      setReviewForm({
                        ...reviewForm,
                        lost_found_status: e.target.value as 'reported' | 'claimed' | 'handed_over',
                      })
                    }
                    className="w-full px-3 py-2 text-sm bg-white border border-slate-200 rounded-lg"
                  >
                    <option value="reported">Reported / In Office</option>
                    <option value="claimed">Claimed by Owner</option>
                    <option value="handed_over">Handed Over &amp; Signed</option>
                  </select>
                </div>
              )}
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Public Action Taken (Visible via Ticket Tracker)
              </label>
              <textarea
                rows={2}
                value={reviewForm.action_taken}
                onChange={(e) => setReviewForm({ ...reviewForm, action_taken: e.target.value })}
                placeholder="e.g. Guidance counselor met affected learners; hall supervision increased during break."
                className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Confidential Staff Notes (Internal Only — Hidden from Students/Parents)
              </label>
              <textarea
                rows={2}
                value={reviewForm.admin_notes}
                onChange={(e) => setReviewForm({ ...reviewForm, admin_notes: e.target.value })}
                placeholder="Internal safeguarding log, parent meeting details, follow-up schedule..."
                className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg"
              />
            </div>

            <div className="flex justify-end gap-2 pt-3 border-t border-slate-200">
              <button
                type="button"
                onClick={() => setSelectedReport(null)}
                className="px-4 py-2 text-xs text-slate-700 hover:bg-slate-100 rounded-lg"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={savingReview}
                className="px-4 py-2 text-xs font-semibold text-white bg-[#047857] hover:bg-[#065f46] rounded-lg shadow-sm disabled:opacity-50"
              >
                {savingReview ? 'Saving...' : 'Save Triage Update'}
              </button>
            </div>
          </form>
        )}
      </Modal>
      {/* EDIT TICKET DETAILS MODAL */}
      <Modal
        open={editingReport !== null}
        onClose={() => setEditingReport(null)}
        title={editingReport ? `Edit Report Details · ${editingReport.ticket_code}` : 'Edit Report'}
      >
        {editingReport && (
          <form onSubmit={handleSaveEditDetails} className="space-y-4">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Category</label>
                <select
                  value={editDetailsForm.category}
                  onChange={(e) =>
                    setEditDetailsForm({ ...editDetailsForm, category: e.target.value as StudentVoiceCategory })
                  }
                  className="w-full px-3 py-2 text-sm bg-white border border-slate-200 rounded-lg"
                >
                  {CATEGORY_OPTIONS.map((opt) => (
                    <option key={opt.value} value={opt.value}>
                      {opt.label}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Urgency</label>
                <select
                  value={editDetailsForm.urgency}
                  onChange={(e) =>
                    setEditDetailsForm({ ...editDetailsForm, urgency: e.target.value as StudentVoiceUrgency })
                  }
                  className="w-full px-3 py-2 text-sm bg-white border border-slate-200 rounded-lg"
                >
                  <option value="low">Low</option>
                  <option value="medium">Medium</option>
                  <option value="high">High</option>
                  <option value="critical">Critical</option>
                </select>
              </div>
              {editDetailsForm.category === 'lost_found' && (
                <>
                  <div>
                    <label className="block text-xs font-medium text-slate-700 mb-1">Item Type</label>
                    <select
                      value={editDetailsForm.lost_found_item_type}
                      onChange={(e) =>
                        setEditDetailsForm({
                          ...editDetailsForm,
                          lost_found_item_type: e.target.value as 'lost' | 'found',
                        })
                      }
                      className="w-full px-3 py-2 text-sm bg-white border border-slate-200 rounded-lg"
                    >
                      <option value="lost">Lost Item</option>
                      <option value="found">Found Item</option>
                    </select>
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-slate-700 mb-1">Item Name / Color</label>
                    <input
                      type="text"
                      value={editDetailsForm.lost_found_item_name}
                      onChange={(e) =>
                        setEditDetailsForm({ ...editDetailsForm, lost_found_item_name: e.target.value })
                      }
                      className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg"
                    />
                  </div>
                </>
              )}
              <div className="sm:col-span-2">
                <label className="block text-xs font-medium text-slate-700 mb-1">Headline *</label>
                <input
                  required
                  type="text"
                  value={editDetailsForm.title}
                  onChange={(e) => setEditDetailsForm({ ...editDetailsForm, title: e.target.value })}
                  className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Campus Location</label>
                <input
                  type="text"
                  value={editDetailsForm.location}
                  onChange={(e) => setEditDetailsForm({ ...editDetailsForm, location: e.target.value })}
                  className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Date Observed</label>
                <input
                  type="date"
                  value={editDetailsForm.incident_date}
                  onChange={(e) => setEditDetailsForm({ ...editDetailsForm, incident_date: e.target.value })}
                  className="w-full px-3 py-2 text-sm font-mono border border-slate-200 rounded-lg"
                />
              </div>
              <div className="sm:col-span-2">
                <label className="block text-xs font-medium text-slate-700 mb-1">Description *</label>
                <textarea
                  required
                  rows={4}
                  value={editDetailsForm.description}
                  onChange={(e) => setEditDetailsForm({ ...editDetailsForm, description: e.target.value })}
                  className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg"
                />
              </div>
            </div>
            <div className="flex justify-end gap-2 pt-3 border-t border-slate-200">
              <button
                type="button"
                onClick={() => setEditingReport(null)}
                className="px-4 py-2 text-xs text-slate-700 hover:bg-slate-100 rounded-lg"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={savingDetails}
                className="px-4 py-2 text-xs font-semibold text-white bg-[#047857] hover:bg-[#065f46] rounded-lg disabled:opacity-50"
              >
                {savingDetails ? 'Saving...' : 'Save Changes'}
              </button>
            </div>
          </form>
        )}
      </Modal>
    </div>
  );
}
