import React, { useEffect, useState, useCallback } from 'react';
import {
  Archive,
  Award,
  CheckCircle2,
  Clock,
  Eye,
  FileText,
  Pencil,
  Plus,
  QrCode,
  RotateCcw,
  Search,
  Trash2,
  Upload,
  UserPlus,
} from 'lucide-react';
import { api } from '../api';
import type { School, Student, StudentDossier, StudentStatus } from '../types';
import { formatCurrency, readImageFileAsDataUrl } from '../utils/format';
import { downloadAdmissionLetterPdf } from '../utils/schoolPdf';
import { Avatar } from './Avatar';
import { Drawer, ImageZoomModal, Modal } from './Modal';
import { StudentIdCardModal } from './StudentIdCardModal';
import { TablePagination } from './TablePagination';

const emptyForm = {
  first_name: '',
  last_name: '',
  email: '',
  phone: '',
  date_of_birth: '2014-05-15',
  grade_level: 'Basic 4',
  section: 'B',
  guardian_name: '',
  guardian_phone: '',
  photo_url: '',
  status: 'Active' as StudentStatus,
};

interface StudentsViewProps {
  activeClassNames?: string[];
  focusStudentId?: number | null;
  onClearFocus?: () => void;
  readOnly?: boolean;
  canCreate?: boolean;
  canEdit?: boolean;
  canDelete?: boolean;
  canPrint?: boolean;
  school?: School | null;
  schoolName?: string;
  onAdmitNew?: () => void;
  onViewReport?: (studentId: number) => void;
  onOpenIdDesigner?: () => void;
}

export function StudentsView({
  activeClassNames = [],
  focusStudentId,
  onClearFocus,
  readOnly = false,
  canCreate = true,
  canEdit = true,
  canDelete = false,
  canPrint = true,
  school,
  schoolName,
  onAdmitNew,
  onViewReport,
  onOpenIdDesigner,
}: StudentsViewProps) {
  const [students, setStudents] = useState<Student[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [query, setQuery] = useState('');
  const [gradeFilter, setGradeFilter] = useState('All');
  const [statusFilter, setStatusFilter] = useState('All');
  const [showArchived, setShowArchived] = useState(false);
  const [page, setPage] = useState(1);
  const [limit, setLimit] = useState(25);
  const [total, setTotal] = useState(0);
  const [totalPages, setTotalPages] = useState(1);

  const [formOpen, setFormOpen] = useState(false);
  const [editingId, setEditingId] = useState<number | null>(null);
  const [form, setForm] = useState(emptyForm);
  const [submitting, setSubmitting] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);

  const [dossierOpen, setDossierOpen] = useState(false);
  const [dossier, setDossier] = useState<StudentDossier | null>(null);
  const [dossierLoading, setDossierLoading] = useState(false);
  const [idCardStudent, setIdCardStudent] = useState<Student | null>(null);
  const [zoomImage, setZoomImage] = useState<{ url?: string | null; title: string; subtitle?: string } | null>(null);

  const availableGrades = ['All', ...activeClassNames];

  const loadStudents = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await api.getStudentsPaginated({
        q: query,
        grade: gradeFilter,
        status: statusFilter,
        archived: showArchived,
        page,
        limit,
      });
      setStudents(res.items || []);
      setTotal(res.total || 0);
      setTotalPages(res.totalPages || 1);
      if (res.page && res.page !== page) setPage(res.page);
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Failed to load students');
    } finally {
      setLoading(false);
    }
  }, [query, gradeFilter, statusFilter, showArchived, page, limit]);

  useEffect(() => {
    const timer = setTimeout(() => {
      loadStudents();
    }, 150);
    return () => clearTimeout(timer);
  }, [loadStudents]);

  const openDossierById = useCallback(async (studentId: number) => {
    setDossierOpen(true);
    setDossierLoading(true);
    setDossier(null);
    try {
      const data = await api.getStudentDossier(studentId);
      setDossier(data);
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Failed to load student profile');
      setDossierOpen(false);
    } finally {
      setDossierLoading(false);
    }
  }, []);

  useEffect(() => {
    if (focusStudentId) {
      openDossierById(focusStudentId);
      onClearFocus?.();
    }
  }, [focusStudentId, onClearFocus, openDossierById]);

  function openEdit(student: Student) {
    setEditingId(student.id);
    setForm({
      first_name: student.first_name,
      last_name: student.last_name,
      email: student.email,
      phone: student.phone,
      date_of_birth: student.date_of_birth,
      grade_level: student.grade_level,
      section: student.section,
      guardian_name: student.guardian_name,
      guardian_phone: student.guardian_phone,
      photo_url: student.photo_url || '',
      status: student.status,
    });
    setFormError(null);
    setFormOpen(true);
  }

  async function handleStudentPhotoUpload(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    setFormError(null);
    try {
      const dataUrl = await readImageFileAsDataUrl(file, 2 * 1024 * 1024);
      const uploaded = await api
        .uploadStorageAsset({
          category: 'students',
          data_url: dataUrl,
          file_name: file.name,
        })
        .catch(() => ({ url: dataUrl }));
      setForm((prev) => ({ ...prev, photo_url: uploaded.url }));
    } catch (err: unknown) {
      setFormError(err instanceof Error ? err.message : 'Unable to upload passport photo.');
    }
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setSubmitting(true);
    setFormError(null);
    try {
      if (editingId) {
        await api.updateStudent(editingId, form);
      } else {
        await api.createStudent(form);
      }
      setFormOpen(false);
      await loadStudents();
    } catch (err: unknown) {
      setFormError(err instanceof Error ? err.message : 'Unable to save student');
    } finally {
      setSubmitting(false);
    }
  }

  async function handleDelete(student: Student) {
    try {
      await api.deleteStudent(student.id);
      await loadStudents();
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Unable to archive student');
    }
  }

  async function handleRestore(student: Student) {
    try {
      await api.restoreStudent(student.id);
      await loadStudents();
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Unable to restore student');
    }
  }

  async function openDossier(student: Student) {
    await openDossierById(student.id);
  }

  return (
    <div className="space-y-5">
      {/* Toolbar */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
        {!readOnly ? (
          <div className="flex flex-wrap items-center gap-3">
            <div className="relative w-full sm:w-72">
              <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="text"
                value={query}
                onChange={(e) => {
                  setQuery(e.target.value);
                  setPage(1);
                }}
                placeholder="Search name, ADM No, email, guardian..."
                className="w-full pl-9 pr-3 py-2 text-sm bg-white border border-slate-200 rounded-lg text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-[#047857]"
              />
            </div>

            <select
              aria-label="Filter by student status"
              value={statusFilter}
              onChange={(e) => {
                setStatusFilter(e.target.value);
                setPage(1);
              }}
              className="px-3 py-2 text-xs font-medium bg-white border border-slate-200 rounded-lg text-slate-700 focus:outline-none focus:ring-2 focus:ring-[#047857]"
            >
              <option value="All">All Statuses</option>
              <option value="Active">Active</option>
              <option value="On Leave">On Leave</option>
              <option value="Graduated">Graduated</option>
            </select>

            <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-lg overflow-x-auto">
              {availableGrades.map((grade) => (
                <button
                  key={grade}
                  type="button"
                  onClick={() => {
                    setGradeFilter(grade);
                    setPage(1);
                  }}
                  className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
                    gradeFilter === grade
                      ? 'bg-white text-slate-900 shadow-xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  {grade}
                </button>
              ))}
            </div>
          </div>
        ) : (
          <p className="text-sm text-slate-600">
            Student academic profile, QR ID badge, and terminal report card access.
          </p>
        )}

        {!readOnly && (
          <div className="flex items-center gap-2 shrink-0">
            {(canEdit || canDelete) && (
              <button
                type="button"
                onClick={() => {
                  setShowArchived((v) => !v);
                  setPage(1);
                }}
                className={`inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium border rounded-lg whitespace-nowrap transition-colors ${
                  showArchived
                    ? 'bg-[#047857] border-[#047857] text-white shadow-2xs'
                    : 'bg-white border-slate-200 text-slate-700 hover:bg-[#faf8f3]'
                }`}
              >
                <Archive className="w-3.5 h-3.5" />
                <span>{showArchived ? 'Viewing Archived' : 'Archived'}</span>
              </button>
            )}
            {canCreate && (
              <button
                type="button"
                onClick={() => {
                  if (onAdmitNew) {
                    onAdmitNew();
                  } else {
                    setEditingId(null);
                    setForm({ ...emptyForm, grade_level: activeClassNames[0] || 'Basic 4' });
                    setFormOpen(true);
                  }
                }}
                className="inline-flex items-center justify-center gap-2 px-4 py-2 text-xs font-semibold text-white bg-[#047857] hover:bg-[#065f46] rounded-lg transition-colors whitespace-nowrap shrink-0"
              >
                <Plus className="w-4 h-4" />
                <span>New Admission</span>
              </button>
            )}
          </div>
        )}
      </div>

      {error && (
        <div className="bg-red-50 border border-red-200 text-red-800 text-sm px-4 py-3 rounded-lg">
          {error}
        </div>
      )}

      {/* Roster Table */}
      <div className="bg-white border border-slate-200 rounded-lg overflow-hidden">
        {loading ? (
          <div className="divide-y divide-slate-200">
            {[0, 1, 2, 3].map((i) => (
              <div key={i} className="px-4 py-3.5 flex items-center justify-between animate-pulse">
                <div className="h-4 w-48 bg-slate-200 rounded" />
                <div className="h-4 w-24 bg-slate-100 rounded" />
              </div>
            ))}
          </div>
        ) : students.length === 0 ? (
          <div className="py-14 px-6 text-center">
            <UserPlus className="w-8 h-8 text-slate-300 mx-auto" />
            <h3 className="mt-3 text-sm font-semibold text-slate-900">No students match your filter</h3>
            <p className="mt-1 text-xs text-slate-500">
              Adjust your search criteria or admit a new student into the school register.
            </p>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50/70 text-xs font-medium text-slate-500">
                  <th className="py-2.5 px-4">ADM No</th>
                  <th className="py-2.5 px-4">Full Name</th>
                  <th className="py-2.5 px-4">Class &amp; Section</th>
                  <th className="py-2.5 px-4">Guardian</th>
                  <th className="py-2.5 px-4 text-right">Attendance</th>
                  <th className="py-2.5 px-4 text-right">Balance</th>
                  <th className="py-2.5 px-4">Status</th>
                  <th className="py-2.5 px-4 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200 text-sm">
                {students.map((s) => (
                  <tr key={s.id} className="hover:bg-slate-50 transition-colors">
                    <td className="py-2.5 px-4 font-mono text-xs text-slate-600 whitespace-nowrap">
                      {s.student_code}
                    </td>
                    <td className="py-2.5 px-4 whitespace-nowrap">
                      <div className="flex items-center gap-3">
                        <div
                          className="cursor-pointer hover:opacity-80 transition-opacity inline-block"
                          onClick={() => setZoomImage({ url: s.photo_url, title: `${s.first_name} ${s.last_name}`, subtitle: `Student ID: ${s.student_code} · ${s.grade_level}` })}
                          title="Click to view full photo"
                        >
                          <Avatar
                            name={`${s.first_name} ${s.last_name}`}
                            photoUrl={s.photo_url}
                            size="sm"
                          />
                        </div>
                        <div className="min-w-0">
                          <button
                            type="button"
                            onClick={() => openDossier(s)}
                            className="font-medium text-slate-900 hover:underline text-left"
                          >
                            {s.first_name} {s.last_name}
                          </button>
                          <p className="text-xs text-slate-500">{s.email}</p>
                        </div>
                      </div>
                    </td>
                    <td className="py-2.5 px-4 text-slate-700 whitespace-nowrap">
                      {s.grade_level} · Sec {s.section}
                    </td>
                    <td className="py-2.5 px-4 whitespace-nowrap">
                      <span className="text-slate-800">{s.guardian_name}</span>
                      <span className="block text-xs font-mono text-slate-500">{s.guardian_phone}</span>
                    </td>
                    <td className="py-2.5 px-4 text-right font-mono text-xs text-slate-700 tabular-nums">
                      {(s.attendance_rate ?? 100).toFixed(1)}%
                    </td>
                    <td className="py-2.5 px-4 text-right font-mono text-xs text-slate-700 tabular-nums">
                      {formatCurrency(s.outstanding_balance ?? 0, 'GHS', 2)}
                    </td>
                    <td className="py-2.5 px-4 whitespace-nowrap">
                      {s.status === 'Active' ? (
                        <span className="inline-flex items-center gap-1 text-xs font-medium text-emerald-700">
                          <CheckCircle2 className="w-3.5 h-3.5" />
                          <span>Active</span>
                        </span>
                      ) : (
                        <span className="inline-flex items-center gap-1 text-xs font-medium text-amber-700">
                          <Clock className="w-3.5 h-3.5" />
                          <span>{s.status}</span>
                        </span>
                      )}
                    </td>
                    <td className="py-2.5 px-4 text-right whitespace-nowrap">
                      <div className="inline-flex items-center gap-1">
                        {onViewReport && (
                          <button
                            type="button"
                            onClick={() => onViewReport(s.id)}
                            title="Open Terminal Report Sheet"
                            className="p-1.5 text-[#047857] hover:bg-emerald-50 rounded"
                          >
                            <Award className="w-4 h-4" />
                          </button>
                        )}
                        {canPrint && (
                          <button
                            type="button"
                            onClick={() => void downloadAdmissionLetterPdf({ school: school || { name: schoolName }, student: s })}
                            title="Download Provisional Admission Letter (PDF)"
                            className="p-1.5 text-slate-600 hover:text-[#047857] rounded hover:bg-emerald-50"
                          >
                            <FileText className="w-4 h-4" />
                          </button>
                        )}
                        {canPrint && (
                          <button
                            type="button"
                            onClick={() => setIdCardStudent(s)}
                            title="Student ID & QR badge"
                            className="p-1.5 text-slate-500 hover:text-slate-900 rounded hover:bg-slate-100"
                          >
                            <QrCode className="w-4 h-4" />
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => openDossier(s)}
                          title="View academic record"
                          className="p-1.5 text-slate-500 hover:text-slate-900 rounded hover:bg-slate-100"
                        >
                          <Eye className="w-4 h-4" />
                        </button>
                        {!readOnly && canEdit && !showArchived && (
                          <button
                            type="button"
                            onClick={() => openEdit(s)}
                            title="Edit student"
                            className="p-1.5 text-slate-500 hover:text-slate-900 rounded hover:bg-slate-100"
                          >
                            <Pencil className="w-4 h-4" />
                          </button>
                        )}
                        {!readOnly && canDelete && !showArchived && (
                          <button
                            type="button"
                            onClick={() => handleDelete(s)}
                            title="Archive student"
                            className="p-1.5 text-slate-400 hover:text-red-700 rounded hover:bg-red-50"
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
                        )}
                        {!readOnly && (canEdit || canDelete) && showArchived && (
                          <button
                            type="button"
                            onClick={() => handleRestore(s)}
                            title="Restore student"
                            className="inline-flex items-center gap-1 px-2 py-1 text-xs font-medium text-[#047857] bg-emerald-50 hover:bg-emerald-100 rounded"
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

      {/* Edit Modal */}
      <Modal
        open={formOpen}
        onClose={() => setFormOpen(false)}
        title={editingId ? 'Edit Student Record' : 'Enroll New Student'}
        subtitle="Academic registration and guardian contact information"
      >
        <form onSubmit={handleSubmit} className="space-y-4">
          {formError && (
            <div className="bg-red-50 border border-red-200 text-red-800 text-xs px-3 py-2 rounded">
              {formError}
            </div>
          )}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">First Name</label>
              <input
                required
                type="text"
                value={form.first_name}
                onChange={(e) => setForm({ ...form, first_name: e.target.value })}
                className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Last Name</label>
              <input
                required
                type="text"
                value={form.last_name}
                onChange={(e) => setForm({ ...form, last_name: e.target.value })}
                className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Student Email</label>
              <input
                required
                type="email"
                value={form.email}
                onChange={(e) => setForm({ ...form, email: e.target.value })}
                className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Phone</label>
              <input
                type="text"
                value={form.phone}
                onChange={(e) => setForm({ ...form, phone: e.target.value })}
                className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Date of Birth</label>
              <input
                type="date"
                value={form.date_of_birth}
                onChange={(e) => setForm({ ...form, date_of_birth: e.target.value })}
                className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg"
              />
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Class</label>
                <select
                  value={form.grade_level}
                  onChange={(e) => setForm({ ...form, grade_level: e.target.value })}
                  className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg bg-white"
                >
                  {Array.from(new Set([...(activeClassNames.length > 0 ? activeClassNames : ['Basic 4']), form.grade_level])).map((cls) => (
                    <option key={cls} value={cls}>
                      {cls}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Section</label>
                <select
                  value={form.section}
                  onChange={(e) => setForm({ ...form, section: e.target.value })}
                  className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg bg-white"
                >
                  <option>A</option>
                  <option>B</option>
                  <option>C</option>
                </select>
              </div>
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Guardian Name</label>
              <input
                required
                type="text"
                value={form.guardian_name}
                onChange={(e) => setForm({ ...form, guardian_name: e.target.value })}
                className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Guardian Phone</label>
              <input
                required
                type="text"
                value={form.guardian_phone}
                onChange={(e) => setForm({ ...form, guardian_phone: e.target.value })}
                className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Status</label>
              <select
                value={form.status}
                onChange={(e) => setForm({ ...form, status: e.target.value as StudentStatus })}
                className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg bg-white"
              >
                <option value="Active">Active</option>
                <option value="On Leave">On Leave</option>
                <option value="Graduated">Graduated</option>
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Passport Photo (JPG/PNG, max 2 MB)</label>
              <div className="flex items-center gap-3">
                <Avatar
                  name={`${form.first_name} ${form.last_name}` || 'Student'}
                  photoUrl={form.photo_url}
                  size="md"
                />
                <label className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-slate-700 bg-slate-50 border border-slate-200 hover:bg-slate-100 rounded-lg cursor-pointer">
                  <Upload className="w-3.5 h-3.5" />
                  <span>{form.photo_url ? 'Replace Photo' : 'Upload Photo'}</span>
                  <input type="file" accept="image/png,image/jpeg,image/webp" className="hidden" onChange={handleStudentPhotoUpload} />
                </label>
              </div>
            </div>
          </div>

          <div className="flex items-center justify-end gap-3 pt-4 border-t border-slate-200">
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
              {submitting ? 'Saving...' : 'Save Changes'}
            </button>
          </div>
        </form>
      </Modal>

      {/* Student Dossier Drawer */}
      <Drawer
        open={dossierOpen}
        onClose={() => setDossierOpen(false)}
        title={dossier ? `${dossier.student.first_name} ${dossier.student.last_name}` : 'Student Dossier'}
        subtitle={
          dossier
            ? `${dossier.student.student_code} · ${dossier.student.grade_level} Section ${dossier.student.section} · ${dossier.student.status}`
            : 'Loading academic profile...'
        }
      >
        {dossierLoading || !dossier ? (
          <div className="space-y-4 animate-pulse">
            <div className="h-20 bg-slate-100 rounded-lg" />
            <div className="h-40 bg-slate-100 rounded-lg" />
          </div>
        ) : (
          <div className="space-y-6">
            <div className="flex items-center gap-4 p-4 bg-slate-50 border border-slate-200 rounded-lg">
              <div
                className="cursor-pointer hover:opacity-80 transition-opacity inline-block"
                onClick={() => setZoomImage({ url: dossier.student.photo_url, title: `${dossier.student.first_name} ${dossier.student.last_name}`, subtitle: `Student ID: ${dossier.student.student_code} · ${dossier.student.grade_level}` })}
                title="Click to zoom passport photo"
              >
                <Avatar
                  name={`${dossier.student.first_name} ${dossier.student.last_name}`}
                  photoUrl={dossier.student.photo_url}
                  size="lg"
                />
              </div>
              <div className="min-w-0">
                <p className="font-display text-base font-bold text-slate-900 truncate">
                  {dossier.student.first_name} {dossier.student.last_name}
                </p>
                <p className="text-xs font-mono text-slate-600 mt-0.5">
                  {dossier.student.student_code} · {dossier.student.grade_level} Section {dossier.student.section}
                </p>
                <p className="text-xs text-[#047857] font-medium mt-0.5">
                  Outstanding Balance: {formatCurrency(dossier.student.outstanding_balance ?? 0, 'GHS', 2)}
                </p>
              </div>
            </div>

            <div className="grid grid-cols-3 border border-slate-200 rounded-lg divide-x divide-slate-200">
              <div className="p-4">
                <p className="text-xs text-slate-500">Attendance Rate</p>
                <p className="mt-1 text-lg font-semibold font-mono text-slate-900 tabular-nums">
                  {dossier.attendanceSummary.rate}%
                </p>
                <p className="text-xs text-slate-500 tabular-nums">
                  {dossier.attendanceSummary.present}P · {dossier.attendanceSummary.late}L · {dossier.attendanceSummary.absent}A
                </p>
              </div>
              <div className="p-4">
                <p className="text-xs text-slate-500">Subjects</p>
                <p className="mt-1 text-lg font-semibold font-mono text-slate-900 tabular-nums">
                  {dossier.courses.length}
                </p>
                <p className="text-xs text-slate-500">Enrolled</p>
              </div>
              <div className="p-4">
                <p className="text-xs text-slate-500">Assessments</p>
                <p className="mt-1 text-lg font-semibold font-mono text-slate-900 tabular-nums">
                  {dossier.grades.length}
                </p>
                <p className="text-xs text-slate-500">Recorded marks</p>
              </div>
            </div>

            <div>
              <h3 className="text-xs font-semibold text-slate-900 uppercase tracking-wider mb-2">
                Contact &amp; Guardian
              </h3>
              <dl className="grid grid-cols-2 gap-y-2 gap-x-4 text-sm border-t border-slate-200 pt-3">
                <div>
                  <dt className="text-xs text-slate-500">Student Email</dt>
                  <dd className="text-slate-900">{dossier.student.email}</dd>
                </div>
                <div>
                  <dt className="text-xs text-slate-500">Date of Birth</dt>
                  <dd className="font-mono text-xs text-slate-900">{dossier.student.date_of_birth}</dd>
                </div>
                <div>
                  <dt className="text-xs text-slate-500">Guardian</dt>
                  <dd className="text-slate-900">{dossier.student.guardian_name}</dd>
                </div>
                <div>
                  <dt className="text-xs text-slate-500">Guardian Phone</dt>
                  <dd className="font-mono text-xs text-slate-900">{dossier.student.guardian_phone}</dd>
                </div>
              </dl>
            </div>

            {dossier.siblings && dossier.siblings.length > 0 && (
              <div>
                <h3 className="text-xs font-semibold text-slate-900 uppercase tracking-wider mb-2">
                  Linked Siblings ({dossier.siblings.length} in Same Family / Household)
                </h3>
                <div className="border border-emerald-200 bg-emerald-50/40 rounded-lg divide-y divide-emerald-100">
                  {dossier.siblings.map((sib) => (
                    <div key={sib.id} className="px-3.5 py-2.5 flex items-center justify-between text-xs">
                      <div className="flex items-center gap-2.5">
                        <Avatar name={`${sib.first_name} ${sib.last_name}`} photoUrl={sib.photo_url} size="xs" />
                        <div>
                          <p className="font-semibold text-slate-900">
                            {sib.first_name} {sib.last_name}
                          </p>
                          <p className="text-slate-500 font-mono">
                            {sib.student_code} · {sib.grade_level} {sib.section}
                          </p>
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={() => void openDossierById(sib.id)}
                        className="px-2.5 py-1 text-[11px] font-semibold text-[#047857] bg-white border border-emerald-200 hover:bg-emerald-50 rounded-md"
                      >
                        Open Sibling
                      </button>
                    </div>
                  ))}
                </div>
              </div>
            )}

            <div>
              <h3 className="text-xs font-semibold text-slate-900 uppercase tracking-wider mb-2">
                Academic Grades (30/70)
              </h3>
              {dossier.grades.length === 0 ? (
                <p className="text-xs text-slate-500 border-t border-slate-200 pt-3">No grades recorded yet.</p>
              ) : (
                <div className="border border-slate-200 rounded-lg divide-y divide-slate-200">
                  {dossier.grades.map((g) => (
                    <div key={g.id} className="px-4 py-2.5 flex items-center justify-between text-sm">
                      <div>
                        <p className="font-medium text-slate-900">{g.course_title}</p>
                        <p className="text-xs text-slate-500">
                          {g.term} · Class {g.class_score}/30 + Exam {g.exam_score}/70
                        </p>
                      </div>
                      <div className="text-right font-mono text-xs tabular-nums">
                        <span className="font-semibold text-[#047857]">{g.score}/100</span>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>

            <div className="pt-2 border-t border-slate-200 flex flex-wrap justify-end gap-2">
              <button
                type="button"
                onClick={() => void downloadAdmissionLetterPdf({ school: school || { name: schoolName }, student: dossier.student })}
                className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-lg"
              >
                <FileText className="w-4 h-4 text-[#047857]" />
                <span>Admission Letter PDF</span>
              </button>
              {onViewReport && (
                <button
                  type="button"
                  onClick={() => {
                    const sid = dossier.student.id;
                    setDossierOpen(false);
                    onViewReport(sid);
                  }}
                  className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium text-[#047857] bg-emerald-50 hover:bg-emerald-100 rounded-lg"
                >
                  <Award className="w-4 h-4" />
                  <span>Open Terminal Report</span>
                </button>
              )}
              <button
                type="button"
                onClick={() => setIdCardStudent(dossier.student)}
                className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-[#047857] hover:bg-[#065f46] rounded-lg"
              >
                <QrCode className="w-4 h-4" />
                <span>View &amp; Print QR ID Card</span>
              </button>
            </div>
          </div>
        )}
      </Drawer>

      <StudentIdCardModal
        student={idCardStudent}
        school={school}
        schoolName={school?.name || schoolName}
        onOpenDesigner={onOpenIdDesigner}
        onClose={() => setIdCardStudent(null)}
      />

      <ImageZoomModal
        open={Boolean(zoomImage)}
        onClose={() => setZoomImage(null)}
        imageUrl={zoomImage?.url}
        title={zoomImage?.title || ''}
        subtitle={zoomImage?.subtitle}
      />
    </div>
  );
}
