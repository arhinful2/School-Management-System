import React, { useCallback, useEffect, useState } from 'react';
import {
  ArrowUpRight,
  Check,
  CheckCircle2,
  ClipboardList,
  Plus,
  UserPlus,
} from 'lucide-react';
import { api } from '../api';
import type { AdmissionEnquiry, Student } from '../types';
import { Modal } from './Modal';

interface AdmissionEnquiriesViewProps {
  activeClassNames: string[];
  canCreate?: boolean;
  canEdit?: boolean;
  onAdmitEnquiry: (enquiry: AdmissionEnquiry) => void;
}

export function AdmissionEnquiriesView({
  activeClassNames,
  canCreate = true,
  canEdit = true,
  onAdmitEnquiry,
}: AdmissionEnquiriesViewProps) {
  const [enquiries, setEnquiries] = useState<AdmissionEnquiry[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [formOpen, setFormOpen] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const defaultClass = activeClassNames[0] || 'Basic 4';
  const [form, setForm] = useState({
    student_name: '',
    guardian_name: '',
    phone: '',
    email: '',
    target_grade: defaultClass,
    notes: '',
  });

  const loadEnquiries = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      setEnquiries(await api.getEnquiries());
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Failed to load admission enquiries');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadEnquiries();
  }, [loadEnquiries]);

  async function handleCreate(e: React.FormEvent) {
    e.preventDefault();
    setSubmitting(true);
    try {
      await api.createEnquiry(form);
      setFormOpen(false);
      setForm({
        student_name: '',
        guardian_name: '',
        phone: '',
        email: '',
        target_grade: defaultClass,
        notes: '',
      });
      await loadEnquiries();
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Unable to save enquiry');
    } finally {
      setSubmitting(false);
    }
  }

  async function handleStatusChange(id: number, status: string) {
    await api.updateEnquiryStatus(id, status);
    await loadEnquiries();
  }

  return (
    <div className="space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <p className="text-sm text-slate-600">
          Track prospective family inquiries, campus tours, and convert qualified applicants directly into admissions.
        </p>
        {canCreate && (
          <button
            type="button"
            onClick={() => {
              setForm((prev) => ({ ...prev, target_grade: activeClassNames[0] || prev.target_grade }));
              setFormOpen(true);
            }}
            className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-[#047857] hover:bg-[#065f46] rounded-lg whitespace-nowrap shrink-0"
          >
            <Plus className="w-4 h-4" />
            <span>Log New Enquiry</span>
          </button>
        )}
      </div>

      {error && (
        <div className="bg-red-50 border border-red-200 text-red-800 text-sm px-4 py-3 rounded-lg">
          {error}
        </div>
      )}

      <div className="bg-white border border-slate-200 rounded-lg overflow-hidden">
        {loading ? (
          <div className="p-6 text-sm text-slate-500">Loading admission enquiries...</div>
        ) : enquiries.length === 0 ? (
          <div className="py-14 px-6 text-center">
            <ClipboardList className="w-8 h-8 text-slate-300 mx-auto" />
            <h3 className="mt-3 text-sm font-semibold text-slate-900">No admission enquiries yet</h3>
            <p className="mt-1 text-xs text-slate-500">
              Record prospective student inquiries to manage follow-ups and enrollments.
            </p>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50/70 text-xs font-medium text-slate-500">
                  <th className="py-2.5 px-4">Enquiry #</th>
                  <th className="py-2.5 px-4">Prospective Student</th>
                  <th className="py-2.5 px-4">Guardian &amp; Contact</th>
                  <th className="py-2.5 px-4">Target Class</th>
                  <th className="py-2.5 px-4">Notes</th>
                  <th className="py-2.5 px-4">Status</th>
                  <th className="py-2.5 px-4 text-right">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200 text-sm">
                {enquiries.map((enq) => (
                  <tr key={enq.id} className="hover:bg-slate-50 transition-colors">
                    <td className="py-2.5 px-4 font-mono text-xs text-slate-600 whitespace-nowrap">
                      {enq.enquiry_no}
                    </td>
                    <td className="py-2.5 px-4 font-medium text-slate-900 whitespace-nowrap">
                      {enq.student_name}
                    </td>
                    <td className="py-2.5 px-4 whitespace-nowrap">
                      <span className="text-slate-800">{enq.guardian_name}</span>
                      <span className="block text-xs font-mono text-slate-500">
                        {enq.phone} {enq.email ? `· ${enq.email}` : ''}
                      </span>
                    </td>
                    <td className="py-2.5 px-4 text-slate-700 whitespace-nowrap">{enq.target_grade}</td>
                    <td className="py-2.5 px-4 text-xs text-slate-600 max-w-xs truncate">{enq.notes}</td>
                    <td className="py-2.5 px-4 whitespace-nowrap">
                      <select
                        value={enq.status}
                        disabled={!canEdit}
                        onChange={(e) => handleStatusChange(enq.id, e.target.value)}
                        className="px-2 py-1 text-xs font-medium bg-white border border-slate-200 rounded text-slate-800"
                      >
                        <option value="New">New</option>
                        <option value="Follow-Up">Follow-Up</option>
                        <option value="Admitted">Admitted</option>
                        <option value="Closed">Closed</option>
                      </select>
                    </td>
                    <td className="py-2.5 px-4 text-right whitespace-nowrap">
                      {enq.status !== 'Admitted' && canCreate ? (
                        <button
                          type="button"
                          onClick={() => onAdmitEnquiry(enq)}
                          className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-semibold text-[#047857] bg-emerald-50 hover:bg-emerald-100 rounded"
                        >
                          <UserPlus className="w-3.5 h-3.5" />
                          <span>Admit Student</span>
                        </button>
                      ) : (
                        <span className="inline-flex items-center gap-1 text-xs font-medium text-emerald-700">
                          <CheckCircle2 className="w-3.5 h-3.5" />
                          <span>Admitted</span>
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

      <Modal
        open={formOpen}
        onClose={() => setFormOpen(false)}
        title="Log Admission Enquiry"
        subtitle="Record prospective applicant details for follow-up"
      >
        <form onSubmit={handleCreate} className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Student Full Name *</label>
              <input
                required
                type="text"
                value={form.student_name}
                onChange={(e) => setForm({ ...form, student_name: e.target.value })}
                className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#047857]"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Guardian Name *</label>
              <input
                required
                type="text"
                value={form.guardian_name}
                onChange={(e) => setForm({ ...form, guardian_name: e.target.value })}
                className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#047857]"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Phone *</label>
              <input
                required
                type="text"
                value={form.phone}
                onChange={(e) => setForm({ ...form, phone: e.target.value })}
                className="w-full px-3 py-2 text-sm font-mono border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#047857]"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Email</label>
              <input
                type="email"
                value={form.email}
                onChange={(e) => setForm({ ...form, email: e.target.value })}
                className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#047857]"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Target Class / Basic</label>
              <select
                value={form.target_grade}
                onChange={(e) => setForm({ ...form, target_grade: e.target.value })}
                className="w-full px-3 py-2 text-sm bg-white border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#047857]"
              >
                {(activeClassNames.length > 0 ? activeClassNames : ['Basic 4']).map((cls) => (
                  <option key={cls} value={cls}>
                    {cls}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Notes</label>
              <input
                type="text"
                value={form.notes}
                onChange={(e) => setForm({ ...form, notes: e.target.value })}
                className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#047857]"
              />
            </div>
          </div>

          <div className="flex justify-end gap-2 pt-3 border-t border-slate-200">
            <button
              type="button"
              onClick={() => setFormOpen(false)}
              className="px-4 py-2 text-xs font-medium text-slate-700 hover:bg-slate-100 rounded-lg"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={submitting}
              className="px-4 py-2 text-xs font-semibold text-white bg-[#047857] hover:bg-[#065f46] rounded-lg disabled:opacity-50"
            >
              {submitting ? 'Saving...' : 'Save Enquiry'}
            </button>
          </div>
        </form>
      </Modal>
    </div>
  );
}

export function PromotionView({ activeClassNames }: { activeClassNames: string[] }) {
  const classOptions = activeClassNames.length > 0 ? activeClassNames : ['Basic 4', 'Basic 5'];
  const [students, setStudents] = useState<Student[]>([]);
  const [sourceGrade, setSourceGrade] = useState<string>('All');
  const [targetGrade, setTargetGrade] = useState<string>(classOptions[1] || classOptions[0]);
  const [targetSection, setTargetSection] = useState<string>('');
  const [selectedIds, setSelectedIds] = useState<Set<number>>(new Set());
  const [loading, setLoading] = useState(true);
  const [promoting, setPromoting] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);

  const loadStudents = useCallback(async () => {
    setLoading(true);
    try {
      const data = await api.getStudents({ grade: sourceGrade === 'All' ? undefined : sourceGrade });
      setStudents(data);
      setSelectedIds(new Set());
    } finally {
      setLoading(false);
    }
  }, [sourceGrade]);

  useEffect(() => {
    loadStudents();
  }, [loadStudents]);

  function toggleStudent(id: number) {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }

  function toggleAll() {
    if (selectedIds.size === students.length) {
      setSelectedIds(new Set());
    } else {
      setSelectedIds(new Set(students.map((s) => s.id)));
    }
  }

  async function handlePromote() {
    if (selectedIds.size === 0) return;
    setPromoting(true);
    setNotice(null);
    try {
      const res = await api.promoteStudents({
        student_ids: Array.from(selectedIds),
        target_grade: targetGrade,
        target_section: targetSection || undefined,
      });
      setNotice(`Promoted ${res.promoted} student(s) to ${targetGrade}${targetSection ? ` · Section ${targetSection}` : ''}.`);
      await loadStudents();
    } finally {
      setPromoting(false);
    }
  }

  return (
    <div className="space-y-5">
      <div className="bg-white border border-slate-200 rounded-lg p-5 flex flex-col lg:flex-row lg:items-end justify-between gap-4">
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 flex-1">
          <div>
            <label className="block text-xs font-medium text-slate-600 mb-1">Filter Current Class</label>
            <select
              value={sourceGrade}
              onChange={(e) => setSourceGrade(e.target.value)}
              className="w-full px-3 py-2 text-sm bg-white border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#047857]"
            >
              <option value="All">All Classes</option>
              {classOptions.map((g) => (
                <option key={g} value={g}>{g}</option>
              ))}
            </select>
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-600 mb-1">Promote To Class</label>
            <select
              value={targetGrade}
              onChange={(e) => setTargetGrade(e.target.value)}
              className="w-full px-3 py-2 text-sm bg-white border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#047857]"
            >
              {classOptions.map((g) => (
                <option key={g} value={g}>{g}</option>
              ))}
            </select>
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-600 mb-1">Target Section (Optional)</label>
            <select
              value={targetSection}
              onChange={(e) => setTargetSection(e.target.value)}
              className="w-full px-3 py-2 text-sm bg-white border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#047857]"
            >
              <option value="">Keep existing section</option>
              <option value="A">Section A</option>
              <option value="B">Section B</option>
              <option value="C">Section C</option>
            </select>
          </div>
        </div>

        <button
          type="button"
          onClick={handlePromote}
          disabled={promoting || selectedIds.size === 0}
          className="inline-flex items-center justify-center gap-2 px-4 py-2.5 text-xs font-semibold text-white bg-[#047857] hover:bg-[#065f46] rounded-lg whitespace-nowrap shrink-0 disabled:opacity-50"
        >
          <ArrowUpRight className="w-4 h-4" />
          <span>{promoting ? 'Promoting...' : `Promote Selected (${selectedIds.size})`}</span>
        </button>
      </div>

      {notice && (
        <div className="flex items-center gap-2 bg-emerald-50 border border-emerald-200 text-emerald-900 text-xs font-medium px-4 py-3 rounded-lg">
          <Check className="w-4 h-4 text-[#047857] shrink-0" />
          <span>{notice}</span>
        </div>
      )}

      <div className="bg-white border border-slate-200 rounded-lg overflow-hidden">
        {loading ? (
          <div className="p-6 text-sm text-slate-500">Loading students...</div>
        ) : students.length === 0 ? (
          <div className="p-10 text-center text-xs text-slate-500">
            No students found in {sourceGrade}.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50/70 text-xs font-medium text-slate-500">
                  <th className="py-2.5 px-4 w-10">
                    <input
                      type="checkbox"
                      checked={students.length > 0 && selectedIds.size === students.length}
                      onChange={toggleAll}
                      aria-label="Select all students"
                    />
                  </th>
                  <th className="py-2.5 px-4">ADM No</th>
                  <th className="py-2.5 px-4">Student Name</th>
                  <th className="py-2.5 px-4">Current Class</th>
                  <th className="py-2.5 px-4 text-right">Attendance Rate</th>
                  <th className="py-2.5 px-4">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200 text-sm">
                {students.map((s) => (
                  <tr key={s.id} className="hover:bg-slate-50 transition-colors">
                    <td className="py-2.5 px-4">
                      <input
                        type="checkbox"
                        checked={selectedIds.has(s.id)}
                        onChange={() => toggleStudent(s.id)}
                        aria-label={`Select ${s.first_name} ${s.last_name}`}
                      />
                    </td>
                    <td className="py-2.5 px-4 font-mono text-xs text-slate-600">{s.student_code}</td>
                    <td className="py-2.5 px-4 font-medium text-slate-900">
                      {s.first_name} {s.last_name}
                    </td>
                    <td className="py-2.5 px-4 text-slate-700">
                      {s.grade_level} · Sec {s.section}
                    </td>
                    <td className="py-2.5 px-4 text-right font-mono text-xs tabular-nums">
                      {(s.attendance_rate ?? 100).toFixed(1)}%
                    </td>
                    <td className="py-2.5 px-4 text-xs font-medium text-emerald-700">{s.status}</td>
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
