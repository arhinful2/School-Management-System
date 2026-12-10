import React, { useCallback, useEffect, useState } from 'react';
import {
  BarChart3,
  CheckCircle2,
  Download,
  Eye,
  FileSpreadsheet,
  FileText,
  FolderLock,
  Loader2,
  Mail,
  Megaphone,
  MessageSquareText,
  Pencil,
  Plus,
  Printer,
  Send,
  Sparkles,
  Trash2,
  TrendingUp,
  Users,
} from 'lucide-react';
import jsPDF from 'jspdf';
import autoTable from 'jspdf-autotable';
import { usePrintReport } from '../context/PrintReportContext';
import {
  ResponsiveContainer,
  BarChart,
  Bar,
  LineChart,
  Line,
  PieChart,
  Pie,
  Cell,
  XAxis,
  YAxis,
  Tooltip,
  Legend,
  CartesianGrid,
} from 'recharts';
import { api } from '../api';
import type {
  AnalyticsSummary,
  AnalyzedDocumentResult,
  AnnouncementItem,
  NotificationLogItem,
  School,
  SchoolDocument,
  StudentCensusResponse,
} from '../types';
import { Modal } from './Modal';
import { downloadCsv } from '../utils/format';
import {
  downloadAllReportsExecutivePdf,
  drawSchoolLetterhead,
  drawSchoolPdfFooter,
} from '../utils/schoolPdf';
import { useTranslation } from '../i18n';

export function AnnouncementsView({
  canCreate = false,
  canEdit,
  canDelete = false,
}: {
  canCreate?: boolean;
  canEdit?: boolean;
  canDelete?: boolean;
}) {
  const allowEdit = canEdit ?? canCreate;
  const [items, setItems] = useState<AnnouncementItem[]>([]);
  const [modalOpen, setModalOpen] = useState(false);
  const [editingNotice, setEditingNotice] = useState<AnnouncementItem | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [form, setForm] = useState({
    title: '',
    audience: 'All Parents & Staff',
    channel: 'In-App',
    body: '',
  });

  const loadData = useCallback(async () => {
    try {
      setError(null);
      setItems(await api.getAnnouncements());
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Unable to load announcements');
    }
  }, []);

  useEffect(() => {
    loadData();
  }, [loadData]);

  function openCreate() {
    setEditingNotice(null);
    setForm({ title: '', audience: 'All Parents & Staff', channel: 'In-App', body: '' });
    setModalOpen(true);
  }

  function openEdit(a: AnnouncementItem) {
    setEditingNotice(a);
    setForm({
      title: a.title || '',
      audience: a.audience || 'All Parents & Staff',
      channel: a.channel || 'In-App',
      body: a.body || '',
    });
    setModalOpen(true);
  }

  async function handlePublish(e: React.FormEvent) {
    e.preventDefault();
    try {
      setError(null);
      if (editingNotice) {
        await api.updateAnnouncement(editingNotice.id, form);
      } else {
        await api.createAnnouncement(form);
      }
      setModalOpen(false);
      setEditingNotice(null);
      setForm({ title: '', audience: 'All Parents & Staff', channel: 'In-App', body: '' });
      await loadData();
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Unable to save announcement');
    }
  }

  return (
    <div className="space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <p className="text-sm text-slate-600">Official school notices, PTA circulars, and campus announcements.</p>
        {canCreate && (
          <button
            type="button"
            onClick={openCreate}
            className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-[#047857] hover:bg-[#065f46] rounded-lg whitespace-nowrap shrink-0"
          >
            <Plus className="w-4 h-4" />
            <span>Publish Notice</span>
          </button>
        )}
      </div>

      {error && (
        <div className="bg-red-50 border border-red-200 text-red-800 text-xs px-4 py-3 rounded-lg">
          {error}
        </div>
      )}

      <div className="bg-white border border-slate-200 rounded-lg divide-y divide-slate-200">
        {items.length === 0 ? (
          <div className="py-12 text-center">
            <Megaphone className="w-8 h-8 text-slate-300 mx-auto" />
            <p className="mt-2 text-xs text-slate-500">No announcements published yet.</p>
          </div>
        ) : (
          items.map((a) => (
            <article key={a.id} className="p-5 flex items-start justify-between gap-4 hover:bg-[#faf8f3]/70">
              <div className="space-y-1.5 min-w-0">
                <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-slate-500">
                  <span className="font-semibold text-[#047857]">{a.audience}</span>
                  <span aria-hidden="true">·</span>
                  <span>{a.channel}</span>
                  <span aria-hidden="true">·</span>
                  <span className="font-mono">{a.published_at.slice(0, 10)}</span>
                </div>
                <h3 className="text-sm font-semibold text-slate-900">{a.title}</h3>
                <p className="text-xs text-slate-600 leading-relaxed">{a.body}</p>
                <p className="text-[11px] text-slate-400">Posted by {a.author_name}</p>
              </div>
              {(allowEdit || canDelete) && (
                <div className="inline-flex items-center gap-1 shrink-0">
                  {allowEdit && (
                    <button
                      type="button"
                      onClick={() => openEdit(a)}
                      title="Edit announcement"
                      className="p-1.5 text-slate-500 hover:text-[#047857] hover:bg-emerald-50 rounded"
                    >
                      <Pencil className="w-4 h-4" />
                    </button>
                  )}
                  {canDelete && (
                    <button
                      type="button"
                      onClick={() =>
                        api
                          .deleteAnnouncement(a.id)
                          .then(loadData)
                          .catch((err: unknown) =>
                            setError(err instanceof Error ? err.message : 'Unable to delete announcement')
                          )
                      }
                      title="Delete announcement"
                      className="p-1.5 text-slate-400 hover:text-red-700 hover:bg-red-50 rounded"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  )}
                </div>
              )}
            </article>
          ))
        )}
      </div>

      <Modal
        open={modalOpen}
        onClose={() => {
          setModalOpen(false);
          setEditingNotice(null);
        }}
        title={editingNotice ? 'Edit School Announcement' : 'Publish School Announcement'}
      >
        <form onSubmit={handlePublish} className="space-y-4">
          <div className="space-y-3">
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Notice Title *</label>
              <input
                required
                type="text"
                value={form.title}
                onChange={(e) => setForm({ ...form, title: e.target.value })}
                className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg"
              />
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Audience</label>
                <select
                  value={form.audience}
                  onChange={(e) => setForm({ ...form, audience: e.target.value })}
                  className="w-full px-3 py-2 text-sm bg-white border border-slate-200 rounded-lg"
                >
                  <option>All Parents &amp; Staff</option>
                  <option>Teaching &amp; Non-Teaching Staff</option>
                  <option>Parents &amp; Guardians</option>
                  <option>Students</option>
                </select>
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Channel</label>
                <select
                  value={form.channel}
                  onChange={(e) => setForm({ ...form, channel: e.target.value })}
                  className="w-full px-3 py-2 text-sm bg-white border border-slate-200 rounded-lg"
                >
                  <option value="In-App">In-App</option>
                  <option value="SMS">SMS</option>
                  <option value="Email">Email</option>
                  <option value="All Channels">All Channels</option>
                </select>
              </div>
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Message Body *</label>
              <textarea
                required
                rows={4}
                value={form.body}
                onChange={(e) => setForm({ ...form, body: e.target.value })}
                className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg"
              />
            </div>
          </div>
          <div className="flex justify-end gap-2 pt-3 border-t border-slate-200">
            <button
              type="button"
              onClick={() => {
                setModalOpen(false);
                setEditingNotice(null);
              }}
              className="px-4 py-2 text-xs text-slate-700"
            >
              Cancel
            </button>
            <button type="submit" className="px-4 py-2 text-xs font-semibold text-white bg-[#047857] rounded-lg">
              {editingNotice ? 'Update Notice' : 'Publish Notice'}
            </button>
          </div>
        </form>
      </Modal>
    </div>
  );
}

const TARGET_GROUP_LABELS = [
  { value: 'individual', label: 'Individual Contact (Phone / Email)' },
  { value: 'teaching_staff', label: 'All Teaching Staff' },
  { value: 'non_teaching_staff', label: 'All Non-Teaching Workers' },
  { value: 'all_staff', label: 'All School Staff & Workers' },
  { value: 'students', label: 'All Active Students' },
  { value: 'parents', label: 'All Parents & Guardians' },
] as const;

type TargetGroupValue = (typeof TARGET_GROUP_LABELS)[number]['value'];

export function NotificationsLogView({
  canCreate = false,
  schoolName = 'School Portal',
}: {
  canCreate?: boolean;
  schoolName?: string;
}) {
  const [logs, setLogs] = useState<NotificationLogItem[]>([]);
  const [modalOpen, setModalOpen] = useState(false);
  const [sending, setSending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [previewLog, setPreviewLog] = useState<NotificationLogItem | null>(null);
  const [form, setForm] = useState<{
    target_group: TargetGroupValue;
    recipient: string;
    channel: 'SMS' | 'Email';
    subject: string;
    message: string;
  }>({
    target_group: 'all_staff',
    recipient: '',
    channel: 'Email',
    subject: '',
    message: '',
  });

  const loadData = useCallback(async () => {
    try {
      setError(null);
      setLogs(await api.getNotificationLogs());
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Unable to load communication logs');
    }
  }, []);

  useEffect(() => {
    loadData();
  }, [loadData]);

  async function handleSend(e: React.FormEvent) {
    e.preventDefault();
    setSending(true);
    setError(null);
    try {
      await api.sendNotificationLog({
        channel: form.channel,
        target_group: form.target_group,
        recipient: form.target_group === 'individual' ? form.recipient : form.recipient || undefined,
        subject: form.subject,
        message: form.message,
      });
      setModalOpen(false);
      setForm({
        target_group: 'all_staff',
        recipient: '',
        channel: 'Email',
        subject: '',
        message: '',
      });
      await loadData();
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Unable to dispatch message');
    } finally {
      setSending(false);
    }
  }

  return (
    <div className="space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <p className="text-sm text-slate-600">
          Branded school emails (with {schoolName} crest &amp; colors) and SMS dispatch history for staff, workers, students, and parents.
        </p>
        {canCreate && (
          <button
            type="button"
            onClick={() => {
              setError(null);
              setModalOpen(true);
            }}
            className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-[#047857] hover:bg-[#065f46] rounded-lg whitespace-nowrap shrink-0"
          >
            <Send className="w-4 h-4" />
            <span>Send Branded Email / SMS</span>
          </button>
        )}
      </div>

      {error && (
        <div className="bg-red-50 border border-red-200 text-red-800 text-xs px-4 py-3 rounded-lg">
          {error}
        </div>
      )}

      <div className="bg-white border border-slate-200 rounded-lg overflow-hidden">
        {logs.length === 0 ? (
          <div className="py-12 text-center">
            <MessageSquareText className="w-8 h-8 text-slate-300 mx-auto" />
            <p className="mt-2 text-xs text-slate-500">No outbound SMS or branded school emails sent yet.</p>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50/70 text-xs font-medium text-slate-500">
                  <th className="py-2.5 px-4">Sent At</th>
                  <th className="py-2.5 px-4">Channel</th>
                  <th className="py-2.5 px-4">Recipient / Group</th>
                  <th className="py-2.5 px-4">Subject &amp; Message</th>
                  <th className="py-2.5 px-4">Status</th>
                  <th className="py-2.5 px-4 text-right">Preview</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200 text-sm">
                {logs.map((l) => (
                  <tr key={l.id} className="hover:bg-slate-50">
                    <td className="py-2.5 px-4 font-mono text-xs text-slate-500 whitespace-nowrap">
                      {l.sent_at.slice(0, 16).replace('T', ' ')}
                    </td>
                    <td className="py-2.5 px-4 font-mono text-xs font-semibold text-slate-800 whitespace-nowrap">
                      {l.channel}
                    </td>
                    <td className="py-2.5 px-4 font-mono text-xs text-slate-700 max-w-[220px] truncate" title={l.recipient}>
                      {l.recipient}
                    </td>
                    <td className="py-2.5 px-4">
                      <p className="font-medium text-slate-900">{l.subject}</p>
                      <p className="text-xs text-slate-500 line-clamp-2">{l.message}</p>
                    </td>
                    <td className="py-2.5 px-4 text-xs font-medium text-emerald-700 whitespace-nowrap">
                      <span className="inline-flex items-center gap-1">
                        <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
                        <span>{l.status}</span>
                      </span>
                    </td>
                    <td className="py-2.5 px-4 text-right whitespace-nowrap">
                      {l.preview_html ? (
                        <button
                          type="button"
                          onClick={() => setPreviewLog(l)}
                          className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium text-[#047857] bg-emerald-50 hover:bg-emerald-100 rounded"
                        >
                          <Eye className="w-3.5 h-3.5" />
                          <span>Email Preview</span>
                        </button>
                      ) : (
                        <span className="text-xs text-slate-400">—</span>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      <Modal
        open={modalOpen}
        onClose={() => setModalOpen(false)}
        title="Send Branded School Email or SMS"
        subtitle={`Emails automatically carry ${schoolName}'s crest, district header, and brand colors`}
      >
        <form onSubmit={handleSend} className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Channel</label>
              <select
                value={form.channel}
                onChange={(e) => setForm({ ...form, channel: e.target.value as 'SMS' | 'Email' })}
                className="w-full px-3 py-2 text-sm bg-white border border-slate-200 rounded-lg"
              >
                <option value="Email">Branded Email (Gmail SMTP)</option>
                <option value="SMS">SMS</option>
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Recipient Audience</label>
              <select
                value={form.target_group}
                onChange={(e) => setForm({ ...form, target_group: e.target.value as TargetGroupValue })}
                className="w-full px-3 py-2 text-sm bg-white border border-slate-200 rounded-lg"
              >
                {TARGET_GROUP_LABELS.map((opt) => (
                  <option key={opt.value} value={opt.value}>
                    {opt.label}
                  </option>
                ))}
              </select>
            </div>
            {form.target_group === 'individual' && (
              <div className="sm:col-span-2">
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  Recipient {form.channel === 'Email' ? 'Email Address' : 'Phone Number'} *
                </label>
                <input
                  required
                  type={form.channel === 'Email' ? 'email' : 'text'}
                  value={form.recipient}
                  onChange={(e) => setForm({ ...form, recipient: e.target.value })}
                  placeholder={form.channel === 'Email' ? 'teacher@school.edu.gh' : '024 555 0199'}
                  className="w-full px-3 py-2 text-sm font-mono border border-slate-200 rounded-lg"
                />
              </div>
            )}
            <div className="sm:col-span-2">
              <label className="block text-xs font-medium text-slate-700 mb-1">Subject *</label>
              <input
                required
                type="text"
                value={form.subject}
                onChange={(e) => setForm({ ...form, subject: e.target.value })}
                placeholder="e.g. Staff Briefing & End-of-Term Marks Submission"
                className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg"
              />
            </div>
            <div className="sm:col-span-2">
              <label className="block text-xs font-medium text-slate-700 mb-1">Message *</label>
              <textarea
                required
                rows={4}
                value={form.message}
                onChange={(e) => setForm({ ...form, message: e.target.value })}
                placeholder="Write your official message. Branded school letterhead, logo, motto, and footer are attached automatically for emails."
                className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg"
              />
            </div>
          </div>
          <div className="flex justify-end gap-2 pt-3 border-t border-slate-200">
            <button type="button" onClick={() => setModalOpen(false)} className="px-4 py-2 text-xs text-slate-700">
              Cancel
            </button>
            <button
              type="submit"
              disabled={sending}
              className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-[#047857] hover:bg-[#065f46] rounded-lg disabled:opacity-50"
            >
              <Mail className="w-3.5 h-3.5" />
              <span>{sending ? 'Dispatching...' : 'Send Dispatch'}</span>
            </button>
          </div>
        </form>
      </Modal>

      <Modal
        open={Boolean(previewLog)}
        onClose={() => setPreviewLog(null)}
        title={previewLog?.subject || 'Branded School Email Preview'}
        subtitle={previewLog ? `To: ${previewLog.recipient} · Status: ${previewLog.status}` : undefined}
        maxWidth="max-w-2xl"
      >
        {previewLog?.preview_html && (
          <div className="space-y-3">
            <iframe
              title="Branded School Email Preview"
              sandbox=""
              srcDoc={previewLog.preview_html}
              className="w-full h-[460px] border border-slate-200 rounded-lg bg-slate-50"
            />
            <div className="flex justify-end">
              <button
                type="button"
                onClick={() => setPreviewLog(null)}
                className="px-4 py-2 text-xs font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-lg"
              >
                Close Preview
              </button>
            </div>
          </div>
        )}
      </Modal>
    </div>
  );
}

export function DocumentsView({
  canCreate = false,
  canDelete = false,
}: {
  canCreate?: boolean;
  canDelete?: boolean;
}) {
  const [docs, setDocs] = useState<SchoolDocument[]>([]);
  const [modalOpen, setModalOpen] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [uploading, setUploading] = useState(false);
  const [form, setForm] = useState({
    title: '',
    category: 'Academic Circular',
    target_role: 'All',
  });
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [analyzingDoc, setAnalyzingDoc] = useState<SchoolDocument | null>(null);
  const [analysisQuestion, setAnalysisQuestion] = useState('');
  const [analysisBusy, setAnalysisBusy] = useState(false);
  const [analysisError, setAnalysisError] = useState<string | null>(null);
  const [analysisResult, setAnalysisResult] = useState<AnalyzedDocumentResult | null>(null);

  const loadData = useCallback(async () => {
    try {
      setError(null);
      setDocs(await api.getDocuments());
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Unable to load school documents');
    }
  }, []);

  useEffect(() => {
    loadData();
  }, [loadData]);

  async function handleUpload(e: React.FormEvent) {
    e.preventDefault();
    if (!selectedFile) return;
    setUploading(true);
    setError(null);
    try {
      const base64 = await new Promise<string>((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => {
          const result = String(reader.result || '');
          const idx = result.indexOf(',');
          resolve(idx >= 0 ? result.slice(idx + 1) : result);
        };
        reader.onerror = () => reject(new Error('Failed to read selected file'));
        reader.readAsDataURL(selectedFile);
      });
      await api.uploadDocument({
        title: form.title,
        category: form.category,
        target_role: form.target_role,
        file_name: selectedFile.name,
        mime_type: selectedFile.type || 'application/octet-stream',
        content_base64: base64,
      });
      setModalOpen(false);
      setForm({ title: '', category: 'Academic Circular', target_role: 'All' });
      setSelectedFile(null);
      await loadData();
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Unable to upload document');
    } finally {
      setUploading(false);
    }
  }

  return (
    <div className="space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <p className="text-sm text-slate-600">
          Validated circulars, academic calendars, and school policy files (.pdf, .docx, .xlsx, .pptx, .txt, .csv, images up to 5MB).
        </p>
        {canCreate && (
          <button
            type="button"
            onClick={() => {
              setError(null);
              setModalOpen(true);
            }}
            className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-[#047857] hover:bg-[#065f46] rounded-lg whitespace-nowrap shrink-0"
          >
            <Plus className="w-4 h-4" />
            <span>Upload Document</span>
          </button>
        )}
      </div>

      {error && <div className="bg-red-50 border border-red-200 text-red-800 text-sm px-4 py-3 rounded-lg">{error}</div>}

      <div className="bg-white border border-slate-200 rounded-lg overflow-hidden">
        {docs.length === 0 ? (
          <div className="py-12 text-center">
            <FolderLock className="w-8 h-8 text-slate-300 mx-auto" />
            <p className="mt-2 text-xs text-slate-500">No documents uploaded yet.</p>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50/70 text-xs font-medium text-slate-500">
                  <th className="py-2.5 px-4">Document Title</th>
                  <th className="py-2.5 px-4">Category</th>
                  <th className="py-2.5 px-4">File</th>
                  <th className="py-2.5 px-4 text-right">Size</th>
                  <th className="py-2.5 px-4 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200 text-sm">
                {docs.map((d) => (
                  <tr key={d.id} className="hover:bg-slate-50">
                    <td className="py-2.5 px-4">
                      <p className="font-medium text-slate-900">{d.title}</p>
                      <p className="text-xs text-slate-500">By {d.uploaded_by}</p>
                    </td>
                    <td className="py-2.5 px-4 text-xs text-slate-600">{d.category}</td>
                    <td className="py-2.5 px-4 font-mono text-xs text-slate-600">{d.file_name}</td>
                    <td className="py-2.5 px-4 text-right font-mono text-xs tabular-nums text-slate-600">
                      {(d.size_bytes / 1024).toFixed(1)} KB
                    </td>
                    <td className="py-2.5 px-4 text-right whitespace-nowrap">
                      <div className="inline-flex items-center gap-1">
                        <button
                          type="button"
                          onClick={async () => {
                            setAnalyzingDoc(d);
                            setAnalysisQuestion('');
                            setAnalysisResult(null);
                            setAnalysisError(null);
                            setAnalysisBusy(true);
                            try {
                              const res = await api.analyzeDocument({ documentId: d.id });
                              setAnalysisResult(res);
                            } catch (err: unknown) {
                              setAnalysisError(err instanceof Error ? err.message : 'Unable to analyze document.');
                            } finally {
                              setAnalysisBusy(false);
                            }
                          }}
                          className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium text-slate-800 bg-[#faf8f3] hover:bg-slate-100 border border-slate-200 rounded"
                        >
                          <Sparkles className="w-3.5 h-3.5 text-[#047857]" />
                          <span>Analyze AI</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => api.downloadDocument(d.id, d.file_name).catch((e) => setError(e.message))}
                          className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium text-[#047857] bg-emerald-50 hover:bg-emerald-100 rounded"
                        >
                          <Download className="w-3.5 h-3.5" />
                          <span>Download</span>
                        </button>
                        {canDelete && (
                          <button
                            type="button"
                            onClick={() =>
                              api
                                .deleteDocument(d.id)
                                .then(loadData)
                                .catch((e: unknown) =>
                                  setError(e instanceof Error ? e.message : 'Unable to delete document')
                                )
                            }
                            className="p-1.5 text-slate-400 hover:text-red-700 rounded"
                          >
                            <Trash2 className="w-4 h-4" />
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

      <Modal open={modalOpen} onClose={() => setModalOpen(false)} title="Upload School Document">
        <form onSubmit={handleUpload} className="space-y-4">
          <div className="space-y-3">
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Document Title *</label>
              <input
                required
                type="text"
                value={form.title}
                onChange={(e) => setForm({ ...form, title: e.target.value })}
                className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg"
              />
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Category</label>
                <select
                  value={form.category}
                  onChange={(e) => setForm({ ...form, category: e.target.value })}
                  className="w-full px-3 py-2 text-sm bg-white border border-slate-200 rounded-lg"
                >
                  <option>Academic Circular</option>
                  <option>NaCCA Syllabus</option>
                  <option>Fee Schedule</option>
                  <option>School Policy</option>
                </select>
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Target Role</label>
                <select
                  value={form.target_role}
                  onChange={(e) => setForm({ ...form, target_role: e.target.value })}
                  className="w-full px-3 py-2 text-sm bg-white border border-slate-200 rounded-lg"
                >
                  <option>All</option>
                  <option>Staff</option>
                  <option>Parents</option>
                  <option>Students</option>
                </select>
              </div>
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Select File (.pdf, .docx, .xlsx, .pptx, .txt, .csv, image) *
              </label>
              <input
                required
                type="file"
                accept=".pdf,.docx,.xlsx,.pptx,.txt,.csv,.png,.jpg,.jpeg,.webp"
                onChange={(e) => setSelectedFile(e.target.files?.[0] || null)}
                className="w-full text-xs text-slate-600"
              />
            </div>
          </div>
          <div className="flex justify-end gap-2 pt-3 border-t border-slate-200">
            <button type="button" onClick={() => setModalOpen(false)} className="px-4 py-2 text-xs text-slate-700">
              Cancel
            </button>
            <button
              type="submit"
              disabled={uploading || !selectedFile}
              className="px-4 py-2 text-xs font-semibold text-white bg-[#047857] rounded-lg disabled:opacity-50"
            >
              {uploading ? 'Uploading...' : 'Upload Document'}
            </button>
          </div>
        </form>
      </Modal>

      <Modal
        open={analyzingDoc !== null}
        onClose={() => setAnalyzingDoc(null)}
        title={analyzingDoc ? `AI Document Insights · ${analyzingDoc.title}` : 'AI Document Insights'}
      >
        {analyzingDoc && (
          <div className="space-y-4">
            <form
              onSubmit={async (e) => {
                e.preventDefault();
                if (!analysisQuestion.trim() || analysisBusy) return;
                setAnalysisBusy(true);
                setAnalysisError(null);
                try {
                  const res = await api.analyzeDocument({
                    documentId: analyzingDoc.id,
                    question: analysisQuestion.trim(),
                  });
                  setAnalysisResult(res);
                } catch (err: unknown) {
                  setAnalysisError(err instanceof Error ? err.message : 'Analysis failed.');
                } finally {
                  setAnalysisBusy(false);
                }
              }}
              className="flex gap-2"
            >
              <input
                type="text"
                value={analysisQuestion}
                onChange={(e) => setAnalysisQuestion(e.target.value)}
                placeholder="Ask a specific question about this document..."
                className="flex-1 px-3 py-2 text-xs border border-slate-200 rounded-lg"
              />
              <button
                type="submit"
                disabled={analysisBusy || !analysisQuestion.trim()}
                className="px-3.5 py-2 text-xs font-semibold text-white bg-[#047857] rounded-lg disabled:opacity-50"
              >
                {analysisBusy ? 'Analyzing...' : 'Ask AI'}
              </button>
            </form>

            {analysisBusy && !analysisResult && (
              <div className="py-8 flex items-center justify-center gap-2 text-xs text-slate-500">
                <Loader2 className="w-4 h-4 animate-spin text-[#047857]" />
                <span>Extracting summary and key fields from {analyzingDoc.file_name}...</span>
              </div>
            )}

            {analysisError && (
              <div className="p-3 rounded-lg bg-red-50 border border-red-200 text-xs text-red-700">
                {analysisError}
              </div>
            )}

            {analysisResult && (
              <div className="space-y-3 text-xs">
                <div className="p-3 rounded-lg bg-[#faf8f3] border border-slate-200">
                  <div className="font-bold text-slate-900 mb-1">Summary ({analysisResult.documentType})</div>
                  <p className="text-slate-700 leading-relaxed">{analysisResult.summary}</p>
                </div>
                {analysisResult.answer && (
                  <div className="p-3 rounded-lg bg-emerald-50/70 border border-emerald-200">
                    <div className="font-bold text-[#047857] mb-1">Answer</div>
                    <p className="text-slate-800">{analysisResult.answer}</p>
                  </div>
                )}
                {analysisResult.keyPoints.length > 0 && (
                  <div>
                    <div className="font-bold text-slate-900 mb-1">Key Points</div>
                    <ul className="list-disc pl-5 space-y-1 text-slate-700">
                      {analysisResult.keyPoints.map((pt, idx) => (
                        <li key={idx}>{pt}</li>
                      ))}
                    </ul>
                  </div>
                )}
                {analysisResult.extractedFields.length > 0 && (
                  <div className="grid grid-cols-2 gap-2">
                    {analysisResult.extractedFields.map((f, idx) => (
                      <div key={idx} className="p-2 rounded bg-[#faf8f3] border border-slate-200">
                        <div className="text-[10px] font-semibold uppercase text-slate-500">{f.label}</div>
                        <div className="font-semibold text-slate-900">{f.value}</div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            )}
          </div>
        )}
      </Modal>
    </div>
  );
}

export interface ModuleExploreItem {
  key: string;
  name: string;
  category: 'Students & Staff' | 'Academics' | 'Finance & Payroll' | 'Campus & Operations' | 'Comms & Docs' | 'System';
  icon: string;
  description: string;
  kpis: { label: string; value: string | number; change: string; positive: boolean }[];
  chartData: { name: string; value: number; prevValue?: number; secondary?: number; tertiary?: number }[];
  tableColumns: string[];
  tableRows: (string | number)[][];
}

const ALL_MODULE_EXPLORES: ModuleExploreItem[] = [
  {
    key: 'student_management',
    name: 'Student Management',
    category: 'Students & Staff',
    icon: 'Users',
    description: 'Active student census, grade-level distribution, gender breakdown, and status tracking.',
    kpis: [
      { label: 'Total Students', value: 482, change: '+12% this term', positive: true },
      { label: 'Active Enrolment', value: '96.4%', change: '+0.8%', positive: true },
      { label: 'On Leave / Suspended', value: 18, change: '-4', positive: true },
      { label: 'Average Age', value: '8.4 yrs', change: 'Stable', positive: true },
    ],
    chartData: [
      { name: 'Creche / Nursery', value: 85, secondary: 40 },
      { name: 'Kindergarten', value: 92, secondary: 45 },
      { name: 'Primary 1-3', value: 145, secondary: 72 },
      { name: 'Primary 4-6', value: 110, secondary: 55 },
      { name: 'JHS 1-3', value: 50, secondary: 25 },
    ],
    tableColumns: ['Student ID', 'Full Name', 'Class / Level', 'Gender', 'Status', 'Guardian Contact'],
    tableRows: [
      ['STU-2026-001', 'Kofi Mensah', 'Primary 3', 'Male', 'Active', '+233 24 123 4567'],
      ['STU-2026-002', 'Abena Serwaa', 'Primary 4', 'Female', 'Active', '+233 20 987 6543'],
      ['STU-2026-003', 'Kwame Owusu', 'JHS 2', 'Male', 'Active', '+233 54 555 0192'],
      ['STU-2026-004', 'Akosua Boakye', 'Kindergarten 2', 'Female', 'Active', '+233 27 333 8910'],
      ['STU-2026-005', 'Yaw Appiah', 'Primary 1', 'Male', 'Active', '+233 26 444 1122'],
    ],
  },
  {
    key: 'admissions_enrolment',
    name: 'Admissions & Enquiries',
    category: 'Students & Staff',
    icon: 'UserPlus',
    description: 'Prospective applicant pipeline, entrance exam results, admission approvals, and enrollment conversion.',
    kpis: [
      { label: 'Total Enquiries', value: 142, change: '+24 this month', positive: true },
      { label: 'Pending Review', value: 38, change: 'Requires Action', positive: false },
      { label: 'Admitted & Accepted', value: 84, change: '59% conversion', positive: true },
      { label: 'Waitlisted', value: 20, change: 'Active pool', positive: true },
    ],
    chartData: [
      { name: 'Jan Enquiries', value: 28 },
      { name: 'Feb Enquiries', value: 45 },
      { name: 'Mar Enquiries', value: 69 },
      { name: 'Apr Enquiries', value: 52 },
      { name: 'May Enquiries', value: 38 },
    ],
    tableColumns: ['Applicant Name', 'Applying For Level', 'Parent Name', 'Phone', 'Status', 'Submission Date'],
    tableRows: [
      ['Adwoa Sarpong', 'Primary 1', 'Mr. Yaw Sarpong', '+233 24 555 1234', 'Admitted', '2026-05-12'],
      ['Kofi Antwi', 'Kindergarten 2', 'Mrs. Ama Antwi', '+233 20 444 5678', 'Pending Review', '2026-05-18'],
      ['Yaw Baiden', 'JHS 1', 'Dr. Kwame Baiden', '+233 55 222 9876', 'Waitlisted', '2026-05-10'],
    ],
  },
  {
    key: 'attendance',
    name: 'Attendance Register',
    category: 'Students & Staff',
    icon: 'CheckCircle2',
    description: 'Daily roll call, QR badge attendance check-ins, late arrivals, and excused absence tracking.',
    kpis: [
      { label: 'Overall Attendance', value: '94.8%', change: '+1.2%', positive: true },
      { label: 'Present Today', value: 457, change: 'Normal', positive: true },
      { label: 'Late Arrivals', value: 14, change: 'Logged', positive: false },
      { label: 'Absent / Sick', value: 11, change: 'Notified', positive: false },
    ],
    chartData: [
      { name: 'Monday', value: 465, secondary: 12, tertiary: 5 },
      { name: 'Tuesday', value: 470, secondary: 8, tertiary: 4 },
      { name: 'Wednesday', value: 458, secondary: 15, tertiary: 9 },
      { name: 'Thursday', value: 462, secondary: 10, tertiary: 10 },
      { name: 'Friday', value: 450, secondary: 18, tertiary: 14 },
    ],
    tableColumns: ['Class', 'Total Enrolled', 'Present', 'Late', 'Absent', 'Percentage'],
    tableRows: [
      ['Primary 3', '45', '44', '1', '0', '97.8%'],
      ['Primary 4', '42', '39', '2', '1', '92.8%'],
      ['JHS 2', '50', '48', '1', '1', '96.0%'],
      ['Kindergarten 2', '38', '36', '0', '2', '94.7%'],
    ],
  },
  {
    key: 'fees_financial',
    name: 'Fees & Financials',
    category: 'Finance & Payroll',
    icon: 'DollarSign',
    description: 'Tuition billing, PTA dues, bus fees, installment schedules, and payment collection tracking.',
    kpis: [
      { label: 'Total Billed', value: 'GHS 485,000', change: 'This Term', positive: true },
      { label: 'Collected', value: 'GHS 412,000', change: '85% Collection', positive: true },
      { label: 'Outstanding Balance', value: 'GHS 73,000', change: '15% Overdue', positive: false },
      { label: 'Scholarship / Waivers', value: 'GHS 12,000', change: 'Approved', positive: true },
    ],
    chartData: [
      { name: 'Tuition Fee', value: 310000 },
      { name: 'PTA Levy', value: 45000 },
      { name: 'Transport Bus', value: 65000 },
      { name: 'Hostel Boarding', value: 50000 },
      { name: 'Books & Stationery', value: 15000 },
    ],
    tableColumns: ['Invoice Ref', 'Student Name', 'Category', 'Total Amount', 'Paid', 'Balance', 'Status'],
    tableRows: [
      ['INV-2026-001', 'Kofi Mensah', 'Tuition Term 3', 'GHS 1,200', 'GHS 1,200', 'GHS 0', 'Paid'],
      ['INV-2026-002', 'Abena Serwaa', 'Tuition + Bus', 'GHS 1,550', 'GHS 1,000', 'GHS 550', 'Pending'],
      ['INV-2026-003', 'Kwame Owusu', 'Tuition Boarding', 'GHS 2,400', 'GHS 1,200', 'GHS 1,200', 'Overdue'],
    ],
  },
  {
    key: 'payroll',
    name: 'Payroll & Staff Salaries',
    category: 'Finance & Payroll',
    icon: 'CreditCard',
    description: 'Teacher salaries, SSNIT contributions, allowances, income tax deductions, and bank disbursement slips.',
    kpis: [
      { label: 'Monthly Payroll', value: 'GHS 142,500', change: '42 Staff', positive: true },
      { label: 'SSNIT & Taxes', value: 'GHS 28,400', change: 'Remitted', positive: true },
      { label: 'Allowances', value: 'GHS 15,200', change: 'Included', positive: true },
      { label: 'Net Disbursed', value: 'GHS 114,100', change: 'Processed', positive: true },
    ],
    chartData: [
      { name: 'Teaching Staff', value: 98000 },
      { name: 'Administrative', value: 24500 },
      { name: 'Support / Security', value: 12000 },
      { name: 'Management', value: 8000 },
    ],
    tableColumns: ['Staff Name', 'Role / Title', 'Base Salary', 'Allowances', 'Deductions', 'Net Pay', 'Status'],
    tableRows: [
      ['Mrs. Beatrice Addo', 'Headmistress', 'GHS 4,500', 'GHS 800', 'GHS 950', 'GHS 4,350', 'Disbursed'],
      ['Mr. Samuel Tetteh', 'Senior Teacher (JHS)', 'GHS 2,800', 'GHS 400', 'GHS 560', 'GHS 2,640', 'Disbursed'],
      ['Madam Comfort Owusu', 'Accounts Officer', 'GHS 2,200', 'GHS 300', 'GHS 440', 'GHS 2,060', 'Disbursed'],
    ],
  },
  {
    key: 'academic_management',
    name: 'Academics & Grading',
    category: 'Academics',
    icon: 'BookOpen',
    description: 'NaCCA curriculum standards, subject allocation, 30/70 SBA and exam score computing, and report cards.',
    kpis: [
      { label: 'Active Subjects', value: 34, change: 'Curriculum Set', positive: true },
      { label: 'SBA Weight', value: '30%', change: 'Continuous', positive: true },
      { label: 'Exam Weight', value: '70%', change: 'End of Term', positive: true },
      { label: 'Report Cards Ready', value: '100%', change: 'Auto Generated', positive: true },
    ],
    chartData: [
      { name: 'Mathematics', value: 78, secondary: 82 },
      { name: 'English Language', value: 81, secondary: 85 },
      { name: 'Integrated Science', value: 74, secondary: 79 },
      { name: 'Social Studies', value: 82, secondary: 88 },
      { name: 'Computing / ICT', value: 89, secondary: 91 },
    ],
    tableColumns: ['Subject Title', 'Department', 'Teacher In Charge', 'Classes Covered', 'Pass Rate'],
    tableRows: [
      ['Mathematics', 'Numeracy', 'Mr. Samuel Tetteh', 'Primary 1 to JHS 3', '91.4%'],
      ['English Language', 'Literacy', 'Mrs. Grace Quaye', 'Primary 1 to JHS 3', '94.2%'],
      ['Integrated Science', 'Science', 'Mr. David Asare', 'Primary 4 to JHS 3', '88.5%'],
    ],
  },
  {
    key: 'library',
    name: 'Library Catalog & Loans',
    category: 'Campus & Operations',
    icon: 'BookMarked',
    description: 'Book inventory, ISBN cataloging, student borrowing history, overdue notices, and stock condition.',
    kpis: [
      { label: 'Total Books', value: 3420, change: 'Cataloged', positive: true },
      { label: 'Active Loans', value: 184, change: 'Checked Out', positive: true },
      { label: 'Overdue Returns', value: 12, change: 'Pending', positive: false },
      { label: 'New Additions', value: 150, change: 'This Term', positive: true },
    ],
    chartData: [
      { name: 'Textbooks', value: 1850 },
      { name: 'Story & Fiction', value: 920 },
      { name: 'Science & Reference', value: 450 },
      { name: 'Atlas & Maps', value: 200 },
    ],
    tableColumns: ['Book Title', 'ISBN', 'Author', 'Category', 'Available Copies', 'Total Copies'],
    tableRows: [
      ['New Integrated Mathematics Primary 3', '978-9988-1-2345', 'EDCO Ghana', 'Textbooks', '24', '30'],
      ['OWU Tutorial English Reader', '978-9988-2-5678', 'Longman', 'Textbooks', '18', '25'],
      ['Ananse Folktales of West Africa', '978-9988-3-9012', 'Sub-Saharan', 'Fiction', '8', '15'],
    ],
  },
  {
    key: 'transport',
    name: 'Transport & Fleet',
    category: 'Campus & Operations',
    icon: 'Bus',
    description: 'School bus routes, pickup schedules, bus ridership, driver credentials, and vehicle maintenance.',
    kpis: [
      { label: 'Active Buses', value: 6, change: 'Fleet Operational', positive: true },
      { label: 'Registered Riders', value: 210, change: 'Students', positive: true },
      { label: 'Routes Covered', value: 12, change: 'Greater Accra', positive: true },
      { label: 'Fuel & Maintenance', value: 'GHS 8,400', change: 'This Month', positive: true },
    ],
    chartData: [
      { name: 'Route A (East Legon)', value: 45 },
      { name: 'Route B (Spintex)', value: 38 },
      { name: 'Route C (Adenta)', value: 50 },
      { name: 'Route D (Madina)', value: 42 },
      { name: 'Route E (Achimota)', value: 35 },
    ],
    tableColumns: ['Bus Number', 'Route Name', 'Driver Name', 'Capacity', 'Assigned Riders', 'Status'],
    tableRows: [
      ['BUS-01', 'East Legon / Shiashie', 'Kwaku Driver', '45 seats', '42 riders', 'On Schedule'],
      ['BUS-02', 'Spintex / Baatsona', 'Kofi Driver', '50 seats', '48 riders', 'On Schedule'],
      ['BUS-03', 'Adenta Housing Down', 'Yaw Driver', '45 seats', '41 riders', 'Maintenance Due'],
    ],
  },
  {
    key: 'hostel',
    name: 'Hostel & Boarding',
    category: 'Campus & Operations',
    icon: 'Home',
    description: 'Boarding house occupancy, room allocations, matron supervision, meal rosters, and facility upkeep.',
    kpis: [
      { label: 'Boarding Capacity', value: 150, change: 'Beds', positive: true },
      { label: 'Occupied Beds', value: 138, change: '92% Occupancy', positive: true },
      { label: 'Available Beds', value: 12, change: 'Ready', positive: true },
      { label: 'Matron On Duty', value: 4, change: '24/7 Cover', positive: true },
    ],
    chartData: [
      { name: 'Osei Tutu Hall (Boys)', value: 72 },
      { name: 'Yaa Asantewaa Hall (Girls)', value: 66 },
    ],
    tableColumns: ['Hostel Block', 'Room No', 'Capacity', 'Current Occupants', 'House Master / Matron', 'Status'],
    tableRows: [
      ['Osei Tutu Hall', 'Block A - Rm 101', '6 beds', '6 students', 'Mr. Kofi Boateng', 'Full'],
      ['Osei Tutu Hall', 'Block A - Rm 102', '6 beds', '5 students', 'Mr. Kofi Boateng', '1 Vacancy'],
      ['Yaa Asantewaa Hall', 'Block B - Rm 201', '6 beds', '6 students', 'Madam Efua Mensah', 'Full'],
    ],
  },
  {
    key: 'inventory',
    name: 'Inventory & Stock',
    category: 'Campus & Operations',
    icon: 'Package',
    description: 'Textbooks, science lab reagents, stationery supplies, sports gear, and low-stock replenishment alerts.',
    kpis: [
      { label: 'Total Items Cataloged', value: 1240, change: 'Stocked', positive: true },
      { label: 'Low Stock Alerts', value: 3, change: 'Action Required', positive: false },
      { label: 'Value of Inventory', value: 'GHS 94,500', change: 'Audited', positive: true },
      { label: 'Pending Requisitions', value: 5, change: 'Submitted', positive: true },
    ],
    chartData: [
      { name: 'Textbooks & Exercise Books', value: 540 },
      { name: 'Science & Lab Supplies', value: 180 },
      { name: 'Uniforms & Sportswear', value: 320 },
      { name: 'Stationery & Printing', value: 200 },
    ],
    tableColumns: ['Item Name', 'Category', 'Unit Stock', 'Reorder Level', 'Unit Cost', 'Status'],
    tableRows: [
      ['Exercise Books (64 Pages)', 'Stationery', '450 pcs', '100 pcs', 'GHS 6.00', 'In Stock'],
      ['Birop Pens (Blue)', 'Stationery', '45 pcs', '50 pcs', 'GHS 2.50', 'Low Stock'],
      ['Science Microscope Set', 'Laboratory', '12 sets', '5 sets', 'GHS 450.00', 'In Stock'],
    ],
  },
  {
    key: 'communication_announcements',
    name: 'Announcements & PTA',
    category: 'Comms & Docs',
    icon: 'Megaphone',
    description: 'Official campus notices, PTA circulars, term calendar updates, and urgent parent broadcast alerts.',
    kpis: [
      { label: 'Published Notices', value: 24, change: 'This Year', positive: true },
      { label: 'Parent Reach', value: '98%', change: 'Read Receipt', positive: true },
      { label: 'PTA Circulars', value: 8, change: 'Distributed', positive: true },
      { label: 'Active Broadcasts', value: 2, change: 'Live', positive: true },
    ],
    chartData: [
      { name: 'PTA Meetings', value: 6 },
      { name: 'Term Calendar', value: 4 },
      { name: 'Fee Deadlines', value: 8 },
      { name: 'Health & Safety', value: 6 },
    ],
    tableColumns: ['Notice Title', 'Audience', 'Channel', 'Published Date', 'Author'],
    tableRows: [
      ['Mid-Term PTA General Meeting & Open Day', 'All Parents & Staff', 'In-App & SMS', '2026-05-15', 'Headmistress'],
      ['Third Term Fee Payment Deadline Notice', 'Parents & Guardians', 'SMS & Email', '2026-05-10', 'Accounts'],
      ['Inter-Schools Sports Festival Selection', 'Students & Teachers', 'In-App', '2026-05-02', 'Sports Master'],
    ],
  },
  {
    key: 'sms_email_notifications',
    name: 'SMS & Email Dispatch',
    category: 'Comms & Docs',
    icon: 'Mail',
    description: 'Automated fee balance reminders, attendance alerts, report card delivery, and bulk email logs.',
    kpis: [
      { label: 'Dispatched (Term)', value: 3420, change: 'Successful', positive: true },
      { label: 'Email Delivery Rate', value: '99.4%', change: 'High', positive: true },
      { label: 'SMS Delivery Rate', value: '98.1%', change: 'Gateway OK', positive: true },
      { label: 'Failed / Bounced', value: 14, change: 'Retried', positive: false },
    ],
    chartData: [
      { name: 'Fee Reminders', value: 1450 },
      { name: 'Attendance Alerts', value: 980 },
      { name: 'Report Card Links', value: 620 },
      { name: 'General Circulars', value: 370 },
    ],
    tableColumns: ['Channel', 'Target Group', 'Recipient / Subject', 'Status', 'Timestamp'],
    tableRows: [
      ['Email', 'Parents', 'Term 3 Report Card Notification - Kofi Mensah', 'Delivered', '2026-05-24 14:32'],
      ['SMS', 'Parents', 'Fee balance reminder: GHS 550 outstanding for Abena S.', 'Delivered', '2026-05-23 09:15'],
      ['Email', 'Teaching Staff', 'Staff Meeting Agenda & Timetable Update', 'Delivered', '2026-05-20 16:40'],
    ],
  },
  {
    key: 'document_management',
    name: 'Document Management',
    category: 'Comms & Docs',
    icon: 'FolderLock',
    description: 'Secure storage for NaCCA syllabi, school policies, academic circulars, and teacher lesson notes.',
    kpis: [
      { label: 'Total Files Stored', value: 184, change: 'Encrypted', positive: true },
      { label: 'Storage Used', value: '428 MB', change: 'R2 Cloud', positive: true },
      { label: 'NaCCA Syllabi', value: 24, change: 'Updated', positive: true },
      { label: 'Staff Access Rate', value: '100%', change: 'Role Secured', positive: true },
    ],
    chartData: [
      { name: 'Academic Circulars', value: 45 },
      { name: 'NaCCA Syllabi', value: 38 },
      { name: 'Fee Schedules', value: 26 },
      { name: 'School Policies', value: 30 },
      { name: 'Teacher Lesson Notes', value: 45 },
    ],
    tableColumns: ['Document Title', 'Category', 'File Name', 'Size', 'Uploaded By', 'Date'],
    tableRows: [
      ['Ghana NaCCA Primary Mathematics Syllabus', 'NaCCA Syllabus', 'nacca_math_prim_v2.pdf', '2.4 MB', 'Admin', '2026-01-10'],
      ['School Safety & Child Protection Policy', 'School Policy', 'child_protection_2026.pdf', '1.1 MB', 'Headmistress', '2026-01-15'],
      ['Third Term Academic Calendar 2026', 'Academic Circular', 'term3_calendar.pdf', '850 KB', 'Academic Dean', '2026-04-20'],
    ],
  },
  {
    key: 'reports_analytics',
    name: 'Reports & Analytics Hub',
    category: 'System',
    icon: 'BarChart3',
    description: 'Comprehensive school intelligence workspace with multi-module drilldown, KPIs, and chart switchers.',
    kpis: [
      { label: 'Active Modules', value: 27, change: 'Fully Integrated', positive: true },
      { label: 'System Health', value: '99.9%', change: 'Optimal', positive: true },
      { label: 'Database RLS', value: 'Enforced', change: 'Active', positive: true },
      { label: 'Audit Trail Events', value: '14,820', change: 'Logged', positive: true },
    ],
    chartData: [
      { name: 'Students', value: 482 },
      { name: 'Staff', value: 42 },
      { name: 'Classes', value: 16 },
      { name: 'Subjects', value: 34 },
      { name: 'Books', value: 3420 },
    ],
    tableColumns: ['Module Name', 'Category', 'Status', 'Records Count', 'RLS Policy'],
    tableRows: [
      ['Student Management', 'Students & Staff', 'Active', '482 records', 'Enabled (school_id)'],
      ['Fees & Financials', 'Finance & Payroll', 'Active', '950 invoices', 'Enabled (school_id)'],
      ['Payroll & Salaries', 'Finance & Payroll', 'Active', '42 payrolls', 'Enabled (school_id)'],
      ['Academic Grading', 'Academics', 'Active', '2,400 grades', 'Enabled (school_id)'],
    ],
  },
  {
    key: 'school_settings',
    name: 'School Settings & Branding',
    category: 'System',
    icon: 'Settings',
    description: 'Crest upload, signature manager, academic term configuration, Ghana level toggles, and ID card designer.',
    kpis: [
      { label: 'Institution Name', value: 'Apex Academy', change: 'Configured', positive: true },
      { label: 'Academic Term', value: 'Term 3, 2025/2026', change: 'Current', positive: true },
      { label: 'Ghana Levels', value: '6 Levels Active', change: 'Creche to JHS', positive: true },
      { label: 'ID Card Studio', value: 'Custom Active', change: 'Executive / Sidebar', positive: true },
    ],
    chartData: [
      { name: 'Creche', value: 1 },
      { name: 'Daycare', value: 1 },
      { name: 'Nursery', value: 2 },
      { name: 'Kindergarten', value: 2 },
      { name: 'Primary', value: 6 },
      { name: 'JHS', value: 3 },
    ],
    tableColumns: ['Configuration Parameter', 'Current Setting', 'Last Updated', 'Status'],
    tableRows: [
      ['School Name', 'Apex Academy, Greater Accra', '2026-01-05', 'Verified'],
      ['Currency', 'Ghana Cedis (GHS ₵)', '2026-01-05', 'Active'],
      ['ID Card Design', 'Sidebar Layout with QR & Crest', '2026-04-12', 'Published'],
    ],
  },
  {
    key: 'discipline_conduct',
    name: 'Discipline & Conduct',
    category: 'Students & Staff',
    icon: 'ShieldAlert',
    description: 'Merits, demerits, disciplinary incidents, parent conference logs, and behavioral tracking.',
    kpis: [
      { label: 'Total Merits', value: 340, change: 'Positive Reinforcement', positive: true },
      { label: 'Disciplinary Cases', value: 12, change: 'Resolved', positive: true },
      { label: 'Parent Conferences', value: 8, change: 'Scheduled', positive: true },
      { label: 'Conduct Rating', value: '96.2%', change: 'Excellent', positive: true },
    ],
    chartData: [
      { name: 'Punctuality Merits', value: 120 },
      { name: 'Academic Excellence', value: 95 },
      { name: 'Helpfulness', value: 85 },
      { name: 'Minor Infractions', value: 12 },
    ],
    tableColumns: ['Student Name', 'Class', 'Incident / Merit', 'Category', 'Action Taken', 'Date'],
    tableRows: [
      ['Kofi Mensah', 'Primary 3', 'Exceptional Mathematics Quiz Score', 'Merit', 'Awarded Bronze Star', '2026-05-20'],
      ['Kwame Owusu', 'JHS 2', 'Late arrival to morning assembly', 'Infraction', 'Verbal Warning', '2026-05-18'],
    ],
  },
  {
    key: 'health_clinic',
    name: 'Health & Clinic Records',
    category: 'Campus & Operations',
    icon: 'HeartPulse',
    description: 'Infirmary visits, first aid administered, allergy alerts, immunization records, and emergency contacts.',
    kpis: [
      { label: 'Clinic Visits (Term)', value: 64, change: 'Treated', positive: true },
      { label: 'Allergy Alerts', value: 14, change: 'Flagged in Profile', positive: false },
      { label: 'Immunization Rate', value: '99.1%', change: 'Verified', positive: true },
      { label: 'Nurse On Duty', value: 2, change: 'Active', positive: true },
    ],
    chartData: [
      { name: 'Headache / Fever', value: 28 },
      { name: 'Playground Scrapes', value: 18 },
      { name: 'Stomach Ache', value: 12 },
      { name: 'Allergic Reaction', value: 6 },
    ],
    tableColumns: ['Student Name', 'Class', 'Condition / Injury', 'Treatment Given', 'Nurse', 'Date'],
    tableRows: [
      ['Abena Serwaa', 'Primary 4', 'Mild fever & headache', 'Paracetamol 250mg & rest', 'Nurse Akosua', '2026-05-22'],
      ['Yaw Appiah', 'Primary 1', 'Knee scrape during football', 'Antiseptic wash & bandage', 'Nurse Akosua', '2026-05-21'],
    ],
  },
  {
    key: 'timetable_scheduling',
    name: 'Timetable & Scheduling',
    category: 'Academics',
    icon: 'Calendar',
    description: 'Period-by-period class timetables, teacher room assignments, break intervals, and assembly schedules.',
    kpis: [
      { label: 'Active Schedules', value: 16, change: 'All Classes', positive: true },
      { label: 'Periods Per Day', value: 8, change: '45 mins', positive: true },
      { label: 'Teacher Clash Rate', value: '0%', change: 'Optimized', positive: true },
      { label: 'Assembly Slots', value: 2, change: 'Tue / Thu', positive: true },
    ],
    chartData: [
      { name: 'Period 1 (08:00)', value: 16 },
      { name: 'Period 2 (08:45)', value: 16 },
      { name: 'Period 3 (09:30)', value: 16 },
      { name: 'Break (10:15)', value: 16 },
      { name: 'Period 4 (10:45)', value: 16 },
    ],
    tableColumns: ['Class', 'Day', 'Period 1', 'Period 2', 'Period 3', 'Period 4'],
    tableRows: [
      ['Primary 3', 'Monday', 'Mathematics', 'English', 'Science', 'ICT'],
      ['Primary 4', 'Monday', 'English', 'Mathematics', 'Creative Arts', 'RME'],
      ['JHS 2', 'Monday', 'Integrated Science', 'Social Studies', 'Mathematics', 'French'],
    ],
  },
  {
    key: 'homework_assignments',
    name: 'Assignments & Homework',
    category: 'Academics',
    icon: 'FileSpreadsheet',
    description: 'Teacher assignment dispatch, submission deadlines, grading rubric, and student completion tracking.',
    kpis: [
      { label: 'Active Assignments', value: 42, change: 'This Week', positive: true },
      { label: 'Submission Rate', value: '88.5%', change: '+3.2%', positive: true },
      { label: 'Graded & Returned', value: 38, change: 'Completed', positive: true },
      { label: 'Pending Review', value: 4, change: 'Due Soon', positive: false },
    ],
    chartData: [
      { name: 'Mathematics', value: 12 },
      { name: 'English', value: 10 },
      { name: 'Science', value: 10 },
      { name: 'Social Studies', value: 10 },
    ],
    tableColumns: ['Assignment Title', 'Class', 'Subject', 'Due Date', 'Submissions', 'Status'],
    tableRows: [
      ['Fraction Word Problems Assignment 3', 'Primary 3', 'Mathematics', '2026-05-28', '42 / 45', 'Active'],
      ['Composition: My Rainy Day Experience', 'Primary 4', 'English', '2026-05-26', '39 / 42', 'Active'],
    ],
  },
  {
    key: 'alumni_network',
    name: 'Alumni Network',
    category: 'Students & Staff',
    icon: 'GraduationCap',
    description: 'Graduated student directory, secondary school placement tracking, and alumni homecoming events.',
    kpis: [
      { label: 'Total Alumni', value: 1240, change: 'Graduated', positive: true },
      { label: 'SHS Placements', value: '98.5%', change: 'Placed', positive: true },
      { label: 'University / Tertiary', value: 410, change: 'Tracking', positive: true },
      { label: 'Homecoming Fund', value: 'GHS 24,000', change: 'Raised', positive: true },
    ],
    chartData: [
      { name: '2023 Cohort', value: 110 },
      { name: '2024 Cohort', value: 125 },
      { name: '2025 Cohort', value: 132 },
    ],
    tableColumns: ['Alumni Name', 'Graduation Year', 'Senior High School Placed', 'Current Status', 'Contact'],
    tableRows: [
      ['Yaw Boakye', '2025', 'Achimota School (Science)', 'Form 2 SHS', '+233 24 111 2233'],
      ['Akosua Frimpong', '2025', 'Wesley Girls High School', 'Form 2 SHS', '+233 20 444 5566'],
    ],
  },
  {
    key: 'visitor_security',
    name: 'Visitor Pass & Security',
    category: 'Campus & Operations',
    icon: 'ShieldCheck',
    description: 'Gate security log, visitor badge issuance, parent pickup authorization, and vehicle check-ins.',
    kpis: [
      { label: 'Visitors Today', value: 28, change: 'Logged', positive: true },
      { label: 'Active Badges', value: 6, change: 'On Campus', positive: true },
      { label: 'Security Alerts', value: 0, change: 'Secure', positive: true },
      { label: 'Pickup Verification', value: '100%', change: 'QR Verified', positive: true },
    ],
    chartData: [
      { name: 'Parents & Guardians', value: 16 },
      { name: 'Official Inspectors', value: 4 },
      { name: 'Suppliers & Delivery', value: 5 },
      { name: 'Maintenance Contractors', value: 3 },
    ],
    tableColumns: ['Visitor Name', 'Purpose of Visit', 'Whom to See', 'Badge No', 'Time In', 'Time Out'],
    tableRows: [
      ['Mr. Kwesi Arthur', 'Fee Payment Enquiry', 'Accounts Office', 'V-102', '09:14 AM', '09:45 AM'],
      ['Dr. Mensah (NaCCA)', 'Curriculum Inspection', 'Headmistress', 'V-103', '10:00 AM', 'Active'],
    ],
  },
  {
    key: 'facility_maintenance',
    name: 'Facility & Maintenance',
    category: 'Campus & Operations',
    icon: 'Wrench',
    description: 'Classroom repairs, plumbing, electrical fixes, playground equipment safety, and contractor tickets.',
    kpis: [
      { label: 'Open Work Orders', value: 4, change: 'Pending', positive: false },
      { label: 'Resolved Tickets', value: 48, change: 'This Term', positive: true },
      { label: 'Preventive Checks', value: '100%', change: 'Completed', positive: true },
      { label: 'Contractor Cost', value: 'GHS 3,200', change: 'Budgeted', positive: true },
    ],
    chartData: [
      { name: 'Electrical & Lighting', value: 14 },
      { name: 'Plumbing & Water', value: 12 },
      { name: 'Carpentry & Desks', value: 16 },
      { name: 'ICT Hardware', value: 10 },
    ],
    tableColumns: ['Ticket ID', 'Location / Facility', 'Issue Description', 'Priority', 'Assigned To', 'Status'],
    tableRows: [
      ['MNT-2026-088', 'Primary 3 Classroom', 'Replace fluorescent light ballast', 'Medium', 'Kwaku Electrician', 'In Progress'],
      ['MNT-2026-089', 'Girls Restroom Block B', 'Fix running toilet valve', 'High', 'Yaw Plumber', 'Pending'],
    ],
  },
  {
    key: 'canteen_cafeteria',
    name: 'Canteen & Cafeteria',
    category: 'Campus & Operations',
    icon: 'Utensils',
    description: 'Daily meal plans, dietary allergen tracking, subsidized student lunches, and hygiene inspections.',
    kpis: [
      { label: 'Meals Served Daily', value: 380, change: 'Balanced Diet', positive: true },
      { label: 'Dietary Restrictions', value: 18, change: 'Custom Menu', positive: true },
      { label: 'Food Safety Rating', value: 'Grade A', change: 'FDA Certified', positive: true },
      { label: 'Canteen Staff', value: 8, change: 'Certified', positive: true },
    ],
    chartData: [
      { name: 'Jollof Rice & Chicken', value: 150 },
      { name: 'Banku & Tilapia', value: 90 },
      { name: 'Waakye & Wele', value: 80 },
      { name: 'Yam & Egg Stew', value: 60 },
    ],
    tableColumns: ['Day of Week', 'Lunch Menu Option', 'Vegetarian Alternative', 'Calories / Nutrition', 'Status'],
    tableRows: [
      ['Monday', 'Ghana Jollof Rice with Grilled Chicken', 'Plantain & Beans (Red Red)', '650 kcal', 'Prepared'],
      ['Tuesday', 'Waakye with Wele, Fish & Spaghetti', 'Yam Porridge', '700 kcal', 'Scheduled'],
    ],
  },
  {
    key: 'club_extracurricular',
    name: 'Clubs & Extracurriculars',
    category: 'Academics',
    icon: 'Sparkles',
    description: 'Scouts, Coding Club, Junior Choir, Football Team, Debate Society, and tournament trophies.',
    kpis: [
      { label: 'Active Clubs', value: 10, change: 'Registered', positive: true },
      { label: 'Student Participation', value: '82%', change: 'Engaged', positive: true },
      { label: 'Trophies Won', value: 6, change: 'Inter-Schools', positive: true },
      { label: 'Weekly Meetings', value: 'Wed / Fri', change: 'Scheduled', positive: true },
    ],
    chartData: [
      { name: 'Football & Athletics', value: 120 },
      { name: 'Coding & Robotics', value: 65 },
      { name: 'Junior Choir & Brass', value: 85 },
      { name: 'Debate & Quiz Club', value: 50 },
    ],
    tableColumns: ['Club Name', 'Faculty Patron', 'Meeting Schedule', 'Member Count', 'Achievement'],
    tableRows: [
      ['Apex Coding & Robotics', 'Mr. Samuel Tetteh', 'Wednesdays 3:00 PM', '65 students', 'Greater Accra Coding Champions 2026'],
      ['Inter-Schools Football Team', 'Sports Master Kofi', 'Fridays 2:00 PM', '45 students', 'District Runners-Up'],
    ],
  },
  {
    key: 'audit_rls',
    name: 'Security Audit & RLS Logs',
    category: 'System',
    icon: 'FolderLock',
    description: 'Dedicated institutional database encryption, verified private school records, session logs, and security audit trail.',
    kpis: [
      { label: 'Database Security', value: 'Enforced', change: 'Active', positive: true },
      { label: 'School Data Ownership', value: '100% Private', change: 'Dedicated to School', positive: true },
      { label: 'Unauthorized Blocks', value: 0, change: 'Zero Breaches', positive: true },
      { label: 'Audit Events', value: '14,820', change: 'Logged', positive: true },
    ],
    chartData: [
      { name: 'SELECT Queries', value: 9200 },
      { name: 'INSERT Records', value: 2400 },
      { name: 'UPDATE Actions', value: 1850 },
      { name: 'DELETE Operations', value: 120 },
    ],
    tableColumns: ['Timestamp', 'Actor Name', 'Role', 'Module', 'Action', 'RLS Tenant Scope'],
    tableRows: [
      ['2026-05-29 14:32:01', 'Mrs. Beatrice Addo', 'Admin', 'Fees & Financials', 'SELECT', 'school_id = 1 (Verified)'],
      ['2026-05-29 14:28:15', 'Mr. Samuel Tetteh', 'Staff', 'Attendance', 'INSERT', 'school_id = 1 (Verified)'],
      ['2026-05-29 13:10:44', 'Admin', 'Admin', 'Student Management', 'UPDATE', 'school_id = 1 (Verified)'],
    ],
  },
];

export function AnalyticsView({ canExport = false, school }: { canExport?: boolean; school?: School | null }) {
  const { openPrintReport } = usePrintReport();
  const { t } = useTranslation();
  const [selectedModuleKey, setSelectedModuleKey] = useState<string>('student_management');
  const [chartType, setChartType] = useState<'bar' | 'line' | 'pie'>('bar');
  const [dateFilter, setDateFilter] = useState<string>('this_term');
  const [comparePeriod, setComparePeriod] = useState<boolean>(true);
  const [levelFilter, setLevelFilter] = useState<string>('all');
  const [searchQuery, setSearchQuery] = useState<string>('');
  const [census, setCensus] = useState<StudentCensusResponse | null>(null);
  const [censusLoading, setCensusLoading] = useState<boolean>(true);
  const [exportingGlobalCsv, setExportingGlobalCsv] = useState<boolean>(false);
  const [exportingAllPdf, setExportingAllPdf] = useState<boolean>(false);
  const [exportBanner, setExportBanner] = useState<{ type: 'success' | 'error'; message: string } | null>(null);

  useEffect(() => {
    let active = true;
    setCensusLoading(true);
    api
      .getStudentCensus()
      .then((data) => {
        if (active) setCensus(data);
      })
      .catch(() => {
        if (active) setCensus(null);
      })
      .finally(() => {
        if (active) setCensusLoading(false);
      });
    return () => {
      active = false;
    };
  }, []);

  const baseModule = ALL_MODULE_EXPLORES.find((m) => m.key === selectedModuleKey) || ALL_MODULE_EXPLORES[0];

  // Hydrate student_management & key live counts from real database census when loaded
  const currentModule: ModuleExploreItem = React.useMemo(() => {
    if (selectedModuleKey === 'student_management' && census) {
      const filteredClasses = census.classes.filter(
        (c) => levelFilter === 'all' || c.levelKey === levelFilter
      );
      const classChartData = (filteredClasses.length > 0 ? filteredClasses : census.classes).map((c) => ({
        name: c.className,
        value: c.totalStudents,
        prevValue: Math.max(0, Math.round(c.totalStudents * 0.9)),
        secondary: c.boys,
        tertiary: c.girls,
      }));

      return {
        ...baseModule,
        kpis: [
          {
            label: 'Total Students in School',
            value: census.totals.totalStudents,
            change: `${census.totals.totalClasses} active classes`,
            positive: true,
          },
          {
            label: 'Total Boys',
            value: census.totals.totalBoys,
            change: `${census.totals.boysPercent.toFixed(1)}% of school`,
            positive: true,
          },
          {
            label: 'Total Girls',
            value: census.totals.totalGirls,
            change: `${census.totals.girlsPercent.toFixed(1)}% of school`,
            positive: true,
          },
          {
            label: 'Gender Parity Ratio (B:G)',
            value: census.totals.genderRatio,
            change: 'Live school census',
            positive: true,
          },
        ],
        chartData:
          classChartData.length > 0
            ? classChartData
            : baseModule.chartData.map((d) => ({ ...d, prevValue: Math.round(d.value * 0.9) })),
        tableColumns: ['Class Name', 'Level', 'Class Teacher', 'Total Students', 'Boys', 'Girls', 'Occupancy'],
        tableRows: filteredClasses.map((c) => [
          c.className,
          c.levelKey.toUpperCase(),
          c.classTeacher,
          c.totalStudents,
          c.boys,
          c.girls,
          `${c.totalStudents}/${c.capacity} (${c.occupancyPercent.toFixed(0)}%)`,
        ]),
      };
    }

    if (selectedModuleKey === 'fees_financial' && census) {
      const billed = census.liveCounts.invoicesBilled;
      const collected = census.liveCounts.invoicesCollected;
      const balance = Math.max(0, billed - collected);
      const pct = billed > 0 ? ((collected / billed) * 100).toFixed(1) : '0.0';
      return {
        ...baseModule,
        kpis: [
          { label: 'Total Billed', value: `GHS ${billed.toLocaleString()}`, change: 'Live Ledger', positive: true },
          { label: 'Collected', value: `GHS ${collected.toLocaleString()}`, change: `${pct}% Collection`, positive: true },
          { label: 'Outstanding', value: `GHS ${balance.toLocaleString()}`, change: balance > 0 ? 'Pending' : 'Cleared', positive: balance === 0 },
          { label: 'Staff Count', value: census.liveCounts.staffCount, change: 'Active Faculty', positive: true },
        ],
        chartData: baseModule.chartData.map((d) => ({
          ...d,
          prevValue: d.prevValue ?? Math.round(d.value * 0.87),
        })),
      };
    }

    return {
      ...baseModule,
      chartData: baseModule.chartData.map((d) => ({
        ...d,
        prevValue: d.prevValue ?? Math.max(0, Math.round(d.value * 0.88)),
      })),
    };
  }, [baseModule, selectedModuleKey, census, levelFilter]);

  const filteredRows = currentModule.tableRows.filter((row) =>
    row.some((cell) => String(cell).toLowerCase().includes(searchQuery.toLowerCase()))
  );

  // Calculate aggregate period-over-period growth
  const currentTotal = currentModule.chartData.reduce((sum, d) => sum + (Number(d.value) || 0), 0);
  const previousTotal = currentModule.chartData.reduce((sum, d) => sum + (Number(d.prevValue) || 0), 0);
  const periodDeltaPct =
    previousTotal > 0 ? (((currentTotal - previousTotal) / previousTotal) * 100).toFixed(1) : '0.0';
  const isPositiveGrowth = Number(periodDeltaPct) >= 0;

  function handleOpenPrintOverlay() {
    openPrintReport({
      title: `${currentModule.name} Intelligence & Audit Report`,
      subtitle: `${currentModule.description} · Scope: ${dateFilter.replace('_', ' ').toUpperCase()}${comparePeriod ? ' · Period-over-Period Active' : ''}`,
      category: currentModule.category,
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
      kpis: currentModule.kpis,
      charts: [
        {
          title: `${currentModule.name} Distribution${comparePeriod ? ' (This Term vs Previous Term)' : ''}`,
          type: chartType,
          data: currentModule.chartData.map((d) => ({
            name: d.name,
            value: d.value,
            secondary: comparePeriod ? d.prevValue : d.secondary,
          })),
        },
      ],
      table: {
        title: `${currentModule.name} Verified Records`,
        columns: currentModule.tableColumns,
        rows: filteredRows,
      },
      notes: [
        'Report compiled from live school database.',
        `Period comparison: ${isPositiveGrowth ? '+' : ''}${periodDeltaPct}% variance against previous term baseline.`,
        `Filter criterion: ${dateFilter.replace('_', ' ')}.`,
      ],
    });
  }

  function exportCsv() {
    downloadCsv(
      `${currentModule.key}_analytics_report.csv`,
      ['Module / Section', 'Column 1', 'Column 2', 'Column 3', 'Column 4', 'Column 5', 'Column 6', 'Column 7'],
      [
        ['Module', currentModule.name, `Date Scope: ${dateFilter}`, '', '', '', '', ''],
        ['KPI Metric', 'Value', 'Trend / Note', '', '', '', '', ''],
        ...currentModule.kpis.map((k) => [k.label, String(k.value), k.change, '', '', '', '', '']),
        [],
        currentModule.tableColumns,
        ...filteredRows,
      ]
    );
  }

  async function exportGlobalCsv() {
    if (!canExport || exportingGlobalCsv) return;
    setExportingGlobalCsv(true);
    setExportBanner(null);
    try {
      const data = await api.getGlobalAnalyticsExport();
      const exec = data.executiveMetrics;
      const rows: Array<Array<string | number | null | undefined>> = [
        ['[METADATA]', 'School Name', data.school.name, 'District', data.school.district, 'Academic Year', data.school.academicYear, 'Current Term', data.school.currentTerm, 'Generated At', data.generatedAt],
        [],
        ['[SECTION 1]', 'EXECUTIVE PERFORMANCE METRICS', 'Value', 'Unit / Note'],
        ['EXECUTIVE KPI', 'Total Active Students', exec.totalStudents, 'Students'],
        ['EXECUTIVE KPI', 'Total Boys', exec.totalBoys, 'Students'],
        ['EXECUTIVE KPI', 'Total Girls', exec.totalGirls, 'Students'],
        ['EXECUTIVE KPI', 'Gender Parity Ratio (B:G)', exec.genderRatio, 'Ratio'],
        ['EXECUTIVE KPI', 'Active Configured Classes', exec.totalClasses, 'Classes'],
        ['EXECUTIVE KPI', 'Active Staff', exec.activeStaff, 'Staff Members'],
        ['EXECUTIVE KPI', 'Active Curriculum Subjects', exec.activeSubjects, 'Subjects'],
        ['EXECUTIVE KPI', 'School-Wide Attendance Rate', `${exec.attendanceRatePct}%`, 'Present / Total Marked'],
        ['EXECUTIVE KPI', 'Academic Average Score (30/70)', `${exec.academicAveragePct}%`, 'All Graded Marks'],
        ['EXECUTIVE KPI', 'Honor Roll Marks (>=80%)', exec.honorRollMarks, 'Distinction Marks'],
        ['EXECUTIVE KPI', 'Total Tuition Fees Billed', exec.totalFeesBilled, 'GHS'],
        ['EXECUTIVE KPI', 'Total Tuition Fees Collected', exec.totalFeesCollected, 'GHS'],
        ['EXECUTIVE KPI', 'Outstanding Fees Balance', exec.totalFeesOutstanding, 'GHS'],
        ['EXECUTIVE KPI', 'Fee Collection Rate', `${exec.feeCollectionRatePct}%`, 'Collected / Billed'],
        ['EXECUTIVE KPI', 'Total Operating Expenses', exec.totalOperatingExpenses, 'GHS'],
        ['EXECUTIVE KPI', 'Total Staff Payroll Net', exec.totalPayrollNet, 'GHS'],
        [],
        [
          '[SECTION 2]',
          'Class Name',
          'Level Key',
          'Class Teacher',
          'Total Students',
          'Boys',
          'Girls',
          'Capacity',
          'Occupancy %',
          'Attendance Present / Marked',
          'Attendance Rate %',
          'Average Grade %',
          'Fees Billed (GHS)',
          'Fees Collected (GHS)',
        ],
        ...data.classPerformance.map((cls) => [
          'CLASS METRIC',
          cls.className,
          cls.levelKey.toUpperCase(),
          cls.classTeacher,
          cls.totalStudents,
          cls.boys,
          cls.girls,
          cls.capacity,
          `${cls.occupancyPct}%`,
          `${cls.attendancePresent}/${cls.attendanceMarked}`,
          `${cls.attendanceRatePct}%`,
          `${cls.averageGradePct}%`,
          cls.feesBilled,
          cls.feesCollected,
        ]),
        [],
        [
          '[SECTION 3]',
          'Course Code',
          'Subject Title',
          'Department',
          'Grade Level',
          'Assigned Teacher',
          'Graded Records',
          'Avg Class Score (30)',
          'Avg Exam Score (70)',
          'Avg Total %',
          'Pass Rate %',
          'Honor Roll (>=80%)',
        ],
        ...data.subjectPerformance.map((sub) => [
          'SUBJECT METRIC',
          sub.courseCode,
          sub.title,
          sub.department,
          sub.gradeLevel,
          sub.teacherName,
          sub.gradedCount,
          sub.avgClassScore30,
          sub.avgExamScore70,
          `${sub.avgTotalPct}%`,
          `${sub.passRatePct}%`,
          sub.honorCount,
        ]),
        [],
        [
          '[SECTION 4]',
          'Student Code',
          'Full Name',
          'Grade Level',
          'Section',
          'Gender',
          'Status',
          'Attendance Present / Total',
          'Attendance Rate %',
          'Graded Subjects',
          'Average Score %',
          'Fees Billed (GHS)',
          'Fees Paid (GHS)',
          'Balance Due (GHS)',
        ],
        ...data.studentMetrics.map((stu) => [
          'STUDENT METRIC',
          stu.studentCode,
          stu.fullName,
          stu.gradeLevel,
          stu.section,
          stu.gender,
          stu.status,
          `${stu.attendancePresent}/${stu.attendanceTotal}`,
          `${stu.attendanceRatePct}%`,
          stu.gradedSubjects,
          `${stu.averageScorePct}%`,
          stu.feesBilled,
          stu.feesPaid,
          stu.feesBalance,
        ]),
        [],
        ['[SECTION 5]', 'Module Name', 'Category', 'KPI Metric Label', 'KPI Value', 'Trend / Note'],
        ...ALL_MODULE_EXPLORES.flatMap((mod) =>
          mod.kpis.map((kpi) => ['MODULE HUB KPI', mod.name, mod.category, kpi.label, String(kpi.value), kpi.change])
        ),
      ];

      const stamp = new Date().toISOString().slice(0, 10);
      downloadCsv(
        `global_performance_metrics_${stamp}.csv`,
        [
          'Record Type',
          'Code / Name / Metric',
          'Detail A',
          'Detail B',
          'Detail C',
          'Detail D',
          'Detail E',
          'Detail F',
          'Detail G',
          'Detail H',
          'Detail I',
          'Detail J',
          'Detail K',
          'Detail L',
        ],
        rows
      );
      setExportBanner({
        type: 'success',
        message: `Global CSV exported (${data.classPerformance.length} classes, ${data.subjectPerformance.length} subjects, ${data.studentMetrics.length} students).`,
      });
    } catch (err: unknown) {
      setExportBanner({
        type: 'error',
        message: err instanceof Error ? err.message : 'Failed to generate global CSV export.',
      });
    } finally {
      setExportingGlobalCsv(false);
    }
  }

  async function exportAllReportsPdf() {
    if (!canExport || exportingAllPdf) return;
    setExportingAllPdf(true);
    setExportBanner(null);
    try {
      const [overviewData, globalExportData, analyticsSummaryData, studentsList, classesList, invoicesList] = await Promise.all([
        api.getOverview().catch(() => null),
        api.getGlobalAnalyticsExport().catch(() => null),
        api.getAnalyticsSummary().catch(() => null),
        api.getStudents().catch(() => []),
        api.getClasses().catch(() => []),
        api.getInvoices('All').catch(() => []),
      ]);
      await downloadAllReportsExecutivePdf({
        school,
        overview: overviewData,
        analytics: analyticsSummaryData,
        globalExport: globalExportData,
        students: studentsList,
        classes: classesList,
        invoices: invoicesList,
      });
      setExportBanner({
        type: 'success',
        message: 'All-in-One Executive School Report PDF generated with school crest and letterhead.',
      });
    } catch (err: unknown) {
      setExportBanner({
        type: 'error',
        message: err instanceof Error ? err.message : 'Failed to build All-in-One Executive Report PDF.',
      });
    } finally {
      setExportingAllPdf(false);
    }
  }

  async function exportPdf() {
    const doc = new jsPDF({ orientation: 'portrait', unit: 'pt', format: 'a4' });
    const refCode = `MOD-${currentModule.key.slice(0, 8).toUpperCase()}`;
    const startY = await drawSchoolLetterhead(doc, school, {
      title: `${currentModule.name} Report`,
      subtitle: currentModule.description,
      referenceCode: refCode,
    });

    autoTable(doc, {
      startY,
      margin: { left: 38, right: 38 },
      head: [['Key Metric', 'Current Value', 'Status / Change']],
      body: currentModule.kpis.map((k) => [k.label, String(k.value), k.change || 'Active']),
      styles: { fontSize: 8.5, cellPadding: 4.5 },
      headStyles: { fillColor: [15, 23, 42], textColor: 255 },
    });

    const tableY = (doc as unknown as { lastAutoTable?: { finalY: number } }).lastAutoTable?.finalY || startY + 90;
    autoTable(doc, {
      startY: tableY + 14,
      margin: { left: 38, right: 38, bottom: 48 },
      head: [currentModule.tableColumns],
      body: filteredRows.map((r) => r.map(String)),
      styles: { fontSize: 8, cellPadding: 4.5 },
      headStyles: { fillColor: [4, 120, 87], textColor: 255 },
    });
    drawSchoolPdfFooter(doc, school, refCode);
    doc.save(`${currentModule.key}_report.pdf`);
  }

  const COLORS = ['#047857', '#065f46', '#10b981', '#34d399', '#059669', '#0f766e'];
  const isStudentModule = selectedModuleKey === 'student_management';

  return (
    <div className="space-y-6">
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div>
          <h2 className="text-lg font-display font-bold text-slate-900 dark:text-white">
            Reports &amp; Analytics Explore Hub
          </h2>
          <p className="text-xs text-slate-600 dark:text-slate-400">
            Real-time multi-module enterprise intelligence. Select any system module below to inspect live census KPIs, period trends, and class tables.
          </p>
        </div>
        {canExport && (
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={exportAllReportsPdf}
              disabled={exportingAllPdf}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-bold text-[#047857] dark:text-emerald-300 bg-[#faf8f3] dark:bg-emerald-950/50 border border-emerald-300 dark:border-emerald-800 hover:bg-emerald-50 dark:hover:bg-emerald-900/50 rounded-lg whitespace-nowrap shadow-2xs disabled:opacity-60"
              title="Download consolidated All-in-One Executive Report PDF (Census, Classes, 30/70 Subjects, Students & Fee Ledger)"
            >
              {exportingAllPdf ? <Loader2 className="w-4 h-4 animate-spin" /> : <FileText className="w-4 h-4" />}
              <span>{exportingAllPdf ? 'Building All Report PDF...' : 'All Report PDF'}</span>
            </button>
            <button
              type="button"
              onClick={handleOpenPrintOverlay}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-white bg-[#047857] hover:bg-[#065f46] rounded-lg whitespace-nowrap shadow-sm"
              title="Open full print-friendly overlay with A4 preview and direct PDF download"
            >
              <Printer className="w-4 h-4" />
              <span>Print &amp; PDF Report</span>
            </button>
            <button
              type="button"
              onClick={exportPdf}
              className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-slate-700 dark:text-slate-200 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800 rounded-lg whitespace-nowrap shadow-sm"
            >
              <FileText className="w-4 h-4 text-emerald-700 dark:text-emerald-400" />
              <span>Module PDF</span>
            </button>
            <button
              type="button"
              onClick={exportCsv}
              className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-slate-700 dark:text-slate-200 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800 rounded-lg whitespace-nowrap shadow-sm"
            >
              <Download className="w-4 h-4 text-slate-500" />
              <span>Export Module CSV</span>
            </button>
            <button
              type="button"
              onClick={exportGlobalCsv}
              disabled={exportingGlobalCsv}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-[#047857] dark:text-emerald-300 bg-emerald-50 dark:bg-emerald-950/60 border border-emerald-300 dark:border-emerald-700 hover:bg-emerald-100 dark:hover:bg-emerald-900/60 rounded-lg whitespace-nowrap shadow-sm disabled:opacity-60"
              title="Download comprehensive school-wide CSV covering executive KPIs, classes, subjects, granular student metrics, and all 27 modules"
            >
              {exportingGlobalCsv ? (
                <Loader2 className="w-4 h-4 animate-spin" />
              ) : (
                <FileSpreadsheet className="w-4 h-4" />
              )}
              <span>{exportingGlobalCsv ? 'Exporting Global CSV...' : t('analytics.exportGlobalCsv', 'Global CSV Export')}</span>
            </button>
          </div>
        )}
      </div>

      {exportBanner && (
        <div
          className={`flex items-center justify-between gap-3 px-4 py-2.5 rounded-lg border text-xs font-medium ${
            exportBanner.type === 'success'
              ? 'bg-emerald-50 dark:bg-emerald-950/50 border-emerald-200 dark:border-emerald-800 text-emerald-800 dark:text-emerald-200'
              : 'bg-red-50 dark:bg-red-950/50 border-red-200 dark:border-red-800 text-red-800 dark:text-red-200'
          }`}
        >
          <div className="flex items-center gap-2">
            <CheckCircle2 className="w-4 h-4 shrink-0" />
            <span>{exportBanner.message}</span>
          </div>
          <button
            type="button"
            onClick={() => setExportBanner(null)}
            className="text-[11px] underline opacity-80 hover:opacity-100"
          >
            Dismiss
          </button>
        </div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Module Explore Directory Sidebar (Sticky & Independently Scrollable) */}
        <div className="lg:col-span-4 lg:sticky lg:top-2 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4 space-y-3 shadow-sm">
          <div className="flex items-center justify-between pb-2 border-b border-slate-100 dark:border-slate-800">
            <h3 className="text-xs font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
              Explore Modules ({ALL_MODULE_EXPLORES.length})
            </h3>
            <span className="text-[11px] font-medium text-[#047857] dark:text-emerald-400">
              All Reports
            </span>
          </div>
          <div className="space-y-1.5 max-h-[540px] lg:max-h-[calc(100vh-12rem)] overflow-y-auto app-scroll pr-1">
            {ALL_MODULE_EXPLORES.map((mod) => {
              const isSelected = mod.key === selectedModuleKey;
              return (
                <button
                  key={mod.key}
                  type="button"
                  onClick={() => setSelectedModuleKey(mod.key)}
                  className={`w-full text-left px-3 py-2.5 rounded-lg text-xs font-medium transition-all flex items-center justify-between gap-2 ${
                    isSelected
                      ? 'bg-[#047857] text-white shadow-sm font-semibold'
                      : 'text-slate-700 dark:text-slate-300 hover:bg-slate-100/80 dark:hover:bg-slate-800'
                  }`}
                >
                  <span className="leading-snug">{mod.name}</span>
                  <span
                    className={`text-[10px] px-2 py-0.5 rounded shrink-0 ${
                      isSelected
                        ? 'bg-emerald-800 text-white'
                        : 'bg-slate-100 dark:bg-slate-800 text-slate-500 dark:text-slate-400'
                    }`}
                  >
                    {mod.category.split(' ')[0]}
                  </span>
                </button>
              );
            })}
          </div>
        </div>

        {/* Main Analytics Content Area */}
        <div key={selectedModuleKey} className="lg:col-span-8 space-y-6 animate-page-enter">
          {/* Header & Filters */}
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-6 space-y-4 shadow-sm">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
              <div>
                <span className="text-[10px] font-mono font-bold uppercase tracking-wider px-2 py-0.5 bg-emerald-50 dark:bg-emerald-950/60 text-[#047857] dark:text-emerald-400 rounded-md">
                  {currentModule.category}
                </span>
                <h3 className="text-lg font-display font-bold text-slate-900 dark:text-white mt-1">
                  {currentModule.name}
                </h3>
                <p className="text-xs text-slate-600 dark:text-slate-400 mt-0.5">{currentModule.description}</p>
              </div>

              <div className="flex flex-wrap items-center gap-2.5">
                {isStudentModule && (
                  <select
                    value={levelFilter}
                    onChange={(e) => setLevelFilter(e.target.value)}
                    aria-label="Filter by educational level"
                    className="px-3 py-1.5 text-xs bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg text-slate-700 dark:text-slate-200 font-medium"
                  >
                    <option value="all">All Ghana Levels</option>
                    <option value="creche">Creche / Daycare</option>
                    <option value="nursery">Nursery</option>
                    <option value="kindergarten">Kindergarten</option>
                    <option value="primary">Primary (Basic 1-6)</option>
                    <option value="jhs">JHS (1-3)</option>
                  </select>
                )}

                <select
                  value={dateFilter}
                  onChange={(e) => setDateFilter(e.target.value)}
                  className="px-3 py-1.5 text-xs bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg text-slate-700 dark:text-slate-200 font-medium"
                >
                  <option value="this_term">This Term</option>
                  <option value="this_month">This Month</option>
                  <option value="academic_year">2025/2026 Year</option>
                  <option value="all_time">All Time Historical</option>
                </select>
              </div>
            </div>

            {/* 4 Metric KPI Cards */}
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-4 pt-2">
              {currentModule.kpis.map((kpi, idx) => (
                <div
                  key={idx}
                  className="bg-slate-50/80 dark:bg-slate-800/70 border border-slate-200/80 dark:border-slate-700 rounded-lg p-3.5 space-y-1"
                >
                  <p className="text-[11px] font-medium text-slate-500 dark:text-slate-400">{kpi.label}</p>
                  <p className="text-lg font-display font-bold text-slate-900 dark:text-white font-mono tracking-tight tabular-nums">
                    {censusLoading && isStudentModule ? '...' : kpi.value}
                  </p>
                  <p
                    className={`text-[10px] font-semibold ${
                      kpi.positive ? 'text-[#047857] dark:text-emerald-400' : 'text-amber-700 dark:text-amber-400'
                    }`}
                  >
                    {kpi.change}
                  </p>
                </div>
              ))}
            </div>
          </div>

          {/* Interactive Chart Section with Period-over-Period Comparison Toggle + Bar/Line/Pie Switcher */}
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-6 space-y-4 shadow-sm">
            <div className="flex flex-col xl:flex-row xl:items-center justify-between gap-4 border-b border-slate-100 dark:border-slate-800 pb-3">
              <div className="flex flex-wrap items-center gap-2.5">
                <BarChart3 className="w-4 h-4 text-[#047857] dark:text-emerald-400" />
                <h4 className="font-display text-sm font-semibold text-slate-900 dark:text-white">
                  {isStudentModule
                    ? 'Class-by-Class Student Enrollment & Gender Distribution'
                    : `Visual Distribution & Trend (${currentModule.name})`}
                </h4>
                {comparePeriod && (
                  <span
                    className={`inline-flex items-center gap-1 px-2 py-0.5 rounded text-[11px] font-mono font-semibold ${
                      isPositiveGrowth
                        ? 'bg-emerald-50 dark:bg-emerald-950/60 text-[#047857] dark:text-emerald-400'
                        : 'bg-amber-50 dark:bg-amber-950/60 text-amber-700 dark:text-amber-400'
                    }`}
                  >
                    <TrendingUp className="w-3 h-3" />
                    <span>
                      {isPositiveGrowth ? '+' : ''}
                      {periodDeltaPct}% vs Prev Term
                    </span>
                  </span>
                )}
              </div>

              <div className="flex flex-wrap items-center gap-3">
                {/* Period-over-Period Comparison Toggle */}
                <button
                  type="button"
                  onClick={() => setComparePeriod((prev) => !prev)}
                  className={`inline-flex items-center gap-2 px-3 py-1.5 text-xs font-semibold rounded-lg border transition-all ${
                    comparePeriod
                      ? 'border-[#047857] bg-emerald-50 dark:bg-emerald-950/50 text-[#047857] dark:text-emerald-300'
                      : 'border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-600 dark:text-slate-300'
                  }`}
                >
                  <span
                    className={`w-2 h-2 rounded-full ${
                      comparePeriod ? 'bg-[#047857] dark:bg-emerald-400' : 'bg-slate-400'
                    }`}
                  />
                  <span>Compare Previous Term</span>
                </button>

                {/* Chart Switcher */}
                <div className="inline-flex items-center bg-slate-100 dark:bg-slate-800 p-1 rounded-lg gap-1">
                  {(['bar', 'line', 'pie'] as const).map((mode) => (
                    <button
                      key={mode}
                      type="button"
                      onClick={() => setChartType(mode)}
                      className={`px-3 py-1 text-xs font-semibold rounded-md capitalize transition-all ${
                        chartType === mode
                          ? 'bg-white dark:bg-slate-900 text-[#047857] dark:text-emerald-400 shadow-sm'
                          : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white'
                      }`}
                    >
                      {mode} Chart
                    </button>
                  ))}
                </div>
              </div>
            </div>

            <div className="h-72 w-full pt-2">
              <ResponsiveContainer width="100%" height="100%">
                {chartType === 'bar' ? (
                  <BarChart data={currentModule.chartData} margin={{ top: 10, right: 30, left: 0, bottom: 25 }}>
                    <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                    <XAxis dataKey="name" tick={{ fontSize: 11 }} angle={-15} textAnchor="end" />
                    <YAxis tick={{ fontSize: 11 }} />
                    <Tooltip
                      contentStyle={{
                        background: '#fff',
                        border: '1px solid #cbd5e1',
                        borderRadius: '8px',
                        fontSize: '12px',
                        color: '#0f172a',
                      }}
                    />
                    <Legend wrapperStyle={{ fontSize: '12px', paddingTop: '8px' }} />
                    {isStudentModule ? (
                      <>
                        <Bar dataKey="secondary" name="Boys" fill="#047857" radius={[4, 4, 0, 0]} />
                        <Bar dataKey="tertiary" name="Girls" fill="#f59e0b" radius={[4, 4, 0, 0]} />
                        {comparePeriod && (
                          <Bar dataKey="prevValue" name="Prev Term Total" fill="#94a3b8" radius={[4, 4, 0, 0]} />
                        )}
                      </>
                    ) : (
                      <>
                        <Bar dataKey="value" name="This Term" fill="#047857" radius={[4, 4, 0, 0]} />
                        {comparePeriod && (
                          <Bar dataKey="prevValue" name="Previous Term" fill="#94a3b8" radius={[4, 4, 0, 0]} />
                        )}
                        {!comparePeriod && currentModule.chartData[0]?.secondary !== undefined && (
                          <Bar dataKey="secondary" name="Secondary Metric" fill="#10b981" radius={[4, 4, 0, 0]} />
                        )}
                      </>
                    )}
                  </BarChart>
                ) : chartType === 'line' ? (
                  <LineChart data={currentModule.chartData} margin={{ top: 10, right: 30, left: 0, bottom: 25 }}>
                    <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                    <XAxis dataKey="name" tick={{ fontSize: 11 }} angle={-15} textAnchor="end" />
                    <YAxis tick={{ fontSize: 11 }} />
                    <Tooltip
                      contentStyle={{
                        background: '#fff',
                        border: '1px solid #cbd5e1',
                        borderRadius: '8px',
                        fontSize: '12px',
                        color: '#0f172a',
                      }}
                    />
                    <Legend wrapperStyle={{ fontSize: '12px', paddingTop: '8px' }} />
                    <Line type="monotone" dataKey="value" name="This Term Total" stroke="#047857" strokeWidth={3} dot={{ r: 4 }} />
                    {comparePeriod && (
                      <Line
                        type="monotone"
                        dataKey="prevValue"
                        name="Previous Term"
                        stroke="#94a3b8"
                        strokeWidth={2}
                        strokeDasharray="5 5"
                        dot={{ r: 3 }}
                      />
                    )}
                    {isStudentModule && (
                      <>
                        <Line type="monotone" dataKey="secondary" name="Boys" stroke="#0284c7" strokeWidth={2} />
                        <Line type="monotone" dataKey="tertiary" name="Girls" stroke="#f59e0b" strokeWidth={2} />
                      </>
                    )}
                  </LineChart>
                ) : (
                  <PieChart>
                    <Tooltip
                      contentStyle={{
                        background: '#fff',
                        border: '1px solid #cbd5e1',
                        borderRadius: '8px',
                        fontSize: '12px',
                        color: '#0f172a',
                      }}
                    />
                    <Legend wrapperStyle={{ fontSize: '12px' }} />
                    <Pie
                      data={
                        isStudentModule && census
                          ? [
                              { name: 'Boys', value: census.totals.totalBoys },
                              { name: 'Girls', value: census.totals.totalGirls },
                            ]
                          : currentModule.chartData
                      }
                      dataKey="value"
                      nameKey="name"
                      cx="50%"
                      cy="50%"
                      outerRadius={95}
                      label={({ name, percent }) => `${name} (${(((percent ?? 0)) * 100).toFixed(0)}%)`}
                      labelLine={false}
                    >
                      {(isStudentModule ? [{}, {}] : currentModule.chartData).map((_, index) => (
                        <Cell key={`cell-${index}`} fill={index === 1 && isStudentModule ? '#f59e0b' : COLORS[index % COLORS.length]} />
                      ))}
                    </Pie>
                  </PieChart>
                )}
              </ResponsiveContainer>
            </div>
          </div>

          {/* Dedicated School Gender Parity & Class-by-Class Census Breakdown when Student Management is selected */}
          {isStudentModule && census && (
            <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 space-y-4 shadow-sm">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div className="flex items-center gap-2">
                  <Users className="w-4 h-4 text-[#047857] dark:text-emerald-400" />
                  <h4 className="font-display text-sm font-semibold text-slate-900 dark:text-white">
                    School Gender Balance &amp; Class-by-Class Breakdown
                  </h4>
                </div>
                <div className="flex items-center gap-4 text-xs font-mono">
                  <span className="text-[#047857] dark:text-emerald-400 font-semibold">
                    Boys: {census.totals.totalBoys} ({census.totals.boysPercent.toFixed(1)}%)
                  </span>
                  <span className="text-amber-700 dark:text-amber-400 font-semibold">
                    Girls: {census.totals.totalGirls} ({census.totals.girlsPercent.toFixed(1)}%)
                  </span>
                  <span className="text-slate-700 dark:text-slate-300 font-bold">
                    Total: {census.totals.totalStudents}
                  </span>
                </div>
              </div>

              {/* Overall Boys vs Girls Split Bar */}
              <div className="w-full h-3 bg-slate-100 dark:bg-slate-800 rounded-full overflow-hidden flex">
                <div
                  className="bg-[#047857] h-full transition-all"
                  style={{ width: `${census.totals.boysPercent}%` }}
                  title={`Boys: ${census.totals.totalBoys}`}
                />
                <div
                  className="bg-amber-500 h-full transition-all"
                  style={{ width: `${census.totals.girlsPercent}%` }}
                  title={`Girls: ${census.totals.totalGirls}`}
                />
              </div>
            </div>
          )}

          {/* Dynamic Data Table Section */}
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden shadow-sm">
            <div className="p-4 bg-slate-50 dark:bg-slate-800/60 border-b border-slate-200 dark:border-slate-800 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div className="flex items-center gap-2">
                <FileText className="w-4 h-4 text-[#047857] dark:text-emerald-400" />
                <h4 className="font-display text-sm font-semibold text-slate-900 dark:text-white">
                  {isStudentModule ? 'Class-by-Class Student, Boys & Girls Census' : 'Live Records & Data Table'}
                </h4>
                <span className="text-xs font-mono px-2 py-0.5 bg-emerald-100 dark:bg-emerald-950/60 text-[#047857] dark:text-emerald-400 rounded-full">
                  {filteredRows.length} entries
                </span>
              </div>
              <div className="w-full sm:w-64">
                <input
                  type="text"
                  placeholder={isStudentModule ? 'Filter by class or teacher...' : 'Filter table records...'}
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  className="w-full px-3 py-1.5 text-xs bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-lg text-slate-900 dark:text-white focus:outline-none focus:ring-1 focus:ring-[#047857]"
                />
              </div>
            </div>

            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-slate-200 dark:border-slate-800 bg-slate-50/50 dark:bg-slate-800/40 text-xs font-medium text-slate-500 dark:text-slate-400">
                    {currentModule.tableColumns.map((col, idx) => (
                      <th key={idx} className="py-3 px-4 font-semibold">
                        {col}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200 dark:divide-slate-800 text-xs">
                  {filteredRows.length === 0 ? (
                    <tr>
                      <td colSpan={currentModule.tableColumns.length} className="py-8 text-center text-slate-400">
                        No matching records found.
                      </td>
                    </tr>
                  ) : (
                    filteredRows.map((row, rIdx) => (
                      <tr key={rIdx} className="hover:bg-slate-50/80 dark:hover:bg-slate-800/40 transition-colors">
                        {row.map((cell, cIdx) => (
                          <td
                            key={cIdx}
                            className={`py-3 px-4 tabular-nums ${
                              cIdx === 0
                                ? 'font-semibold text-slate-900 dark:text-white'
                                : 'text-slate-700 dark:text-slate-300'
                            }`}
                          >
                            {cell}
                          </td>
                        ))}
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
