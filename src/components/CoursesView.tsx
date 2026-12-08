import React, { useCallback, useEffect, useState } from 'react';
import { BookOpen, Download, FileSpreadsheet, Pencil, Plus, Trash2, Upload, UserMinus, UserPlus, Users } from 'lucide-react';
import { api } from '../api';
import type { Course, Student, Teacher } from '../types';
import { Modal } from './Modal';
import { downloadCsv } from '../utils/format';

const sampleCoursesCsv = `course_code,title,grade_level,department,teacher_name,room,schedule,capacity
MTH-B4,Mathematics,Basic 4,STEM,Kwabena Asare,Room 4A,Mon/Wed 08:30,40
ENG-B4,English Language,Basic 4,Languages,Grace Amponsah,Room 4A,Tue/Thu 10:00,40
SCI-B5,Integrated Science,Basic 5,STEM,,Science Lab,Mon/Fri 11:30,35`;

function parseCsvText(raw: string): Array<Record<string, string>> {
  const cleaned = raw.replace(/^\uFEFF/, '').trim();
  if (!cleaned) return [];
  const lines = cleaned.split(/\r?\n/).filter((l) => l.trim().length > 0);
  if (lines.length < 2) return [];
  const headers = lines[0].split(',').map((h) => h.trim());
  const rows: Array<Record<string, string>> = [];
  for (let i = 1; i < lines.length; i++) {
    const cells = lines[i].split(',').map((c) => c.trim().replace(/^"|"$/g, ''));
    const obj: Record<string, string> = {};
    headers.forEach((h, idx) => {
      obj[h] = cells[idx] || '';
    });
    rows.push(obj);
  }
  return rows;
}

const emptyCourseForm = {
  course_code: '',
  title: '',
  department: 'Mathematics',
  grade_level: 'Basic 4',
  teacher_id: '' as string | number,
  room: '',
  schedule: '',
  capacity: 30,
};

interface CoursesViewProps {
  activeClassNames?: string[];
  focusCourseId?: number | null;
  onClearFocus?: () => void;
  readOnly?: boolean;
  canCreate?: boolean;
  canEdit?: boolean;
  canDelete?: boolean;
}

export function CoursesView({
  activeClassNames = [],
  focusCourseId,
  onClearFocus,
  readOnly = false,
  canCreate = true,
  canEdit = true,
  canDelete = false,
}: CoursesViewProps) {
  const [courses, setCourses] = useState<Course[]>([]);
  const [teachers, setTeachers] = useState<Teacher[]>([]);
  const [allStudents, setAllStudents] = useState<Student[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [formOpen, setFormOpen] = useState(false);
  const [editingId, setEditingId] = useState<number | null>(null);
  const [form, setForm] = useState(emptyCourseForm);
  const [submitting, setSubmitting] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);

  const [rosterCourse, setRosterCourse] = useState<Course | null>(null);
  const [enrolledStudents, setEnrolledStudents] = useState<Student[]>([]);
  const [selectedStudentToAdd, setSelectedStudentToAdd] = useState<string>('');
  const [rosterLoading, setRosterLoading] = useState(false);

  const loadData = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [cData, sData] = await Promise.all([api.getCourses(), api.getStudents()]);
      setCourses(cData);
      setAllStudents(sData);
      if (!readOnly) {
        try {
          setTeachers(await api.getTeachers());
        } catch {
          setTeachers([]);
        }
      }
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Failed to load subjects');
    } finally {
      setLoading(false);
    }
  }, [readOnly]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  useEffect(() => {
    if (focusCourseId && courses.length > 0 && !readOnly) {
      const match = courses.find((c) => c.id === focusCourseId);
      if (match) {
        openRoster(match);
      }
      onClearFocus?.();
    }
  }, [focusCourseId, courses, onClearFocus, readOnly]);

  function openCreate() {
    setEditingId(null);
    setForm({
      ...emptyCourseForm,
      grade_level: activeClassNames[0] || emptyCourseForm.grade_level,
      teacher_id: teachers[0]?.id ?? '',
    });
    setFormError(null);
    setFormOpen(true);
  }

  function openEdit(c: Course) {
    setEditingId(c.id);
    setForm({
      course_code: c.course_code,
      title: c.title,
      department: c.department,
      grade_level: c.grade_level,
      teacher_id: c.teacher_id ?? '',
      room: c.room,
      schedule: c.schedule,
      capacity: c.capacity,
    });
    setFormError(null);
    setFormOpen(true);
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setSubmitting(true);
    setFormError(null);
    try {
      const payload = {
        ...form,
        teacher_id: form.teacher_id ? Number(form.teacher_id) : null,
        capacity: Number(form.capacity),
      };
      if (editingId) {
        await api.updateCourse(editingId, payload);
      } else {
        await api.createCourse(payload);
      }
      setFormOpen(false);
      await loadData();
    } catch (err: unknown) {
      setFormError(err instanceof Error ? err.message : 'Unable to save subject');
    } finally {
      setSubmitting(false);
    }
  }

  async function handleDelete(course: Course) {
    try {
      await api.deleteCourse(course.id);
      await loadData();
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Unable to delete subject');
    }
  }

  async function openRoster(course: Course) {
    setRosterCourse(course);
    setRosterLoading(true);
    try {
      const enrolled = await api.getCourseEnrollments(course.id);
      setEnrolledStudents(enrolled);
      const enrolledIds = new Set(enrolled.map((s) => s.id));
      const firstAvailable = allStudents.find((s) => !enrolledIds.has(s.id));
      setSelectedStudentToAdd(firstAvailable ? String(firstAvailable.id) : '');
    } finally {
      setRosterLoading(false);
    }
  }

  async function handleEnrollStudent() {
    if (!rosterCourse || !selectedStudentToAdd) return;
    await api.enrollStudentInCourse(rosterCourse.id, Number(selectedStudentToAdd));
    await openRoster(rosterCourse);
    await loadData();
  }

  async function handleUnenrollStudent(studentId: number) {
    if (!rosterCourse) return;
    await api.unenrollStudentFromCourse(rosterCourse.id, studentId);
    await openRoster(rosterCourse);
    await loadData();
  }

  const [csvUploadOpen, setCsvUploadOpen] = useState(false);
  const [csvText, setCsvText] = useState(sampleCoursesCsv);
  const [importingCsv, setImportingCsv] = useState(false);
  const [importNotice, setImportNotice] = useState<string | null>(null);

  async function handleBulkImportCsv(e: React.FormEvent) {
    e.preventDefault();
    setImportingCsv(true);
    setImportNotice(null);
    try {
      const rows = parseCsvText(csvText);
      if (rows.length === 0) {
        throw new Error('No valid rows found in CSV text.');
      }
      const res = await api.importCleanData({
        category: 'courses',
        rows,
      });
      setImportNotice(res.summary);
      await loadData();
      setCsvUploadOpen(false);
    } catch (err: unknown) {
      setImportNotice(err instanceof Error ? err.message : 'Failed to import CSV');
    } finally {
      setImportingCsv(false);
    }
  }

  const enrolledIds = new Set(enrolledStudents.map((s) => s.id));
  const availableStudents = allStudents.filter((s) => !enrolledIds.has(s.id));

  return (
    <div className="space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <p className="text-sm text-slate-600">
          {readOnly
            ? 'Assigned curriculum subjects, classroom schedules, and teachers.'
            : 'Manage curriculum subjects, room allocations, instructor assignments, and class rosters.'}
        </p>
        {!readOnly && canCreate && (
          <div className="flex items-center gap-2 flex-wrap">
            <button
              type="button"
              onClick={() => {
                setCsvText(sampleCoursesCsv);
                setImportNotice(null);
                setCsvUploadOpen(true);
              }}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-[#047857] bg-emerald-50 border border-emerald-200 hover:bg-emerald-100 rounded-lg transition-colors whitespace-nowrap shrink-0"
            >
              <Upload className="w-4 h-4" />
              <span>Bulk Upload CSV</span>
            </button>
            <button
              type="button"
              onClick={openCreate}
              className="inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold text-white bg-[#047857] hover:bg-[#065f46] rounded-lg transition-colors whitespace-nowrap shrink-0"
            >
              <Plus className="w-4 h-4" />
              <span>Add Subject</span>
            </button>
          </div>
        )}
      </div>

      {importNotice && (
        <div className="bg-emerald-50 border border-emerald-200 text-emerald-900 text-xs px-4 py-3 rounded-lg flex items-center justify-between">
          <span>{importNotice}</span>
          <button type="button" onClick={() => setImportNotice(null)} className="font-semibold underline">Dismiss</button>
        </div>
      )}

      {error && (
        <div className="bg-red-50 border border-red-200 text-red-800 text-sm px-4 py-3 rounded-lg">
          {error}
        </div>
      )}

      <div className="bg-white border border-slate-200 rounded-lg overflow-hidden">
        {loading ? (
          <div className="p-6 text-sm text-slate-500">Loading subjects...</div>
        ) : courses.length === 0 ? (
          <div className="py-14 px-6 text-center">
            <BookOpen className="w-8 h-8 text-slate-300 mx-auto" />
            <h3 className="mt-3 text-sm font-semibold text-slate-900">No subjects scheduled</h3>
            <p className="mt-1 text-xs text-slate-500">Create your first subject to begin class enrollment.</p>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50/70 text-xs font-medium text-slate-500">
                  <th className="py-2.5 px-4">Code</th>
                  <th className="py-2.5 px-4">Subject Title</th>
                  <th className="py-2.5 px-4">Department · Class</th>
                  <th className="py-2.5 px-4">Instructor</th>
                  <th className="py-2.5 px-4">Schedule &amp; Room</th>
                  <th className="py-2.5 px-4 text-right">Seats</th>
                  {!readOnly && <th className="py-2.5 px-4 text-right">Actions</th>}
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200 text-sm">
                {courses.map((c) => (
                  <tr key={c.id} className="hover:bg-slate-50 transition-colors">
                    <td className="py-2.5 px-4 font-mono text-xs text-slate-600 whitespace-nowrap">
                      {c.course_code}
                    </td>
                    <td className="py-2.5 px-4 font-medium text-slate-900">{c.title}</td>
                    <td className="py-2.5 px-4 text-slate-600 whitespace-nowrap">
                      {c.department} · {c.grade_level}
                    </td>
                    <td className="py-2.5 px-4 text-slate-700 whitespace-nowrap">{c.teacher_name}</td>
                    <td className="py-2.5 px-4 text-xs text-slate-500 whitespace-nowrap">
                      {c.schedule} · {c.room}
                    </td>
                    <td className="py-2.5 px-4 text-right font-mono text-xs text-slate-700 tabular-nums">
                      {c.enrolled_count ?? 0}/{c.capacity}
                    </td>
                    {!readOnly && (
                      <td className="py-2.5 px-4 text-right whitespace-nowrap">
                        <div className="inline-flex items-center gap-1">
                          <button
                            type="button"
                            onClick={() => openRoster(c)}
                            className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium text-slate-700 hover:text-slate-900 hover:bg-slate-100 rounded"
                          >
                            <Users className="w-3.5 h-3.5" />
                            <span>Roster</span>
                          </button>
                          {canEdit && (
                            <button
                              type="button"
                              onClick={() => openEdit(c)}
                              title="Edit subject"
                              className="p-1.5 text-slate-500 hover:text-slate-900 rounded hover:bg-slate-100"
                            >
                              <Pencil className="w-4 h-4" />
                            </button>
                          )}
                          {canDelete && (
                            <button
                              type="button"
                              onClick={() => handleDelete(c)}
                              title="Delete subject"
                              className="p-1.5 text-slate-400 hover:text-red-700 rounded hover:bg-red-50"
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

      {/* Create / Edit Modal */}
      <Modal
        open={formOpen}
        onClose={() => setFormOpen(false)}
        title={editingId ? 'Edit Subject' : 'Create Subject'}
        subtitle="Subject metadata, room allocation, and assigned teacher"
      >
        <form onSubmit={handleSubmit} className="space-y-4">
          {formError && (
            <div className="bg-red-50 border border-red-200 text-red-800 text-xs px-3 py-2 rounded">
              {formError}
            </div>
          )}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Subject Code</label>
              <input
                required
                type="text"
                placeholder="MATH-4B"
                value={form.course_code}
                onChange={(e) => setForm({ ...form, course_code: e.target.value })}
                className="w-full px-3 py-2 text-sm font-mono border border-slate-200 rounded-lg"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Subject Title</label>
              <input
                required
                type="text"
                placeholder="Mathematics"
                value={form.title}
                onChange={(e) => setForm({ ...form, title: e.target.value })}
                className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Department</label>
              <select
                value={form.department}
                onChange={(e) => setForm({ ...form, department: e.target.value })}
                className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg bg-white"
              >
                <option>Mathematics</option>
                <option>Sciences</option>
                <option>Humanities</option>
                <option>Computer Science</option>
                <option>Languages</option>
                <option>Arts</option>
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Class / Grade</label>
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
              <label className="block text-xs font-medium text-slate-700 mb-1">Assigned Instructor</label>
              <select
                value={form.teacher_id}
                onChange={(e) => setForm({ ...form, teacher_id: e.target.value })}
                className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg bg-white"
              >
                <option value="">Unassigned</option>
                {teachers.map((t) => (
                  <option key={t.id} value={t.id}>
                    {t.first_name} {t.last_name} ({t.department})
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Capacity</label>
              <input
                type="number"
                min={5}
                max={120}
                value={form.capacity}
                onChange={(e) => setForm({ ...form, capacity: Number(e.target.value) })}
                className="w-full px-3 py-2 text-sm font-mono border border-slate-200 rounded-lg"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Room</label>
              <input
                required
                type="text"
                value={form.room}
                onChange={(e) => setForm({ ...form, room: e.target.value })}
                className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Schedule</label>
              <input
                required
                type="text"
                value={form.schedule}
                onChange={(e) => setForm({ ...form, schedule: e.target.value })}
                className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg"
              />
            </div>
          </div>

          <div className="flex items-center justify-end gap-3 pt-4 border-t border-slate-200">
            <button type="button" onClick={() => setFormOpen(false)} className="px-4 py-2 text-xs text-slate-700">
              Cancel
            </button>
            <button
              type="submit"
              disabled={submitting}
              className="px-4 py-2 text-xs font-semibold text-white bg-[#047857] hover:bg-[#065f46] rounded-lg"
            >
              {submitting ? 'Saving...' : editingId ? 'Save Changes' : 'Create Subject'}
            </button>
          </div>
        </form>
      </Modal>

      {/* Roster Modal */}
      <Modal
        open={Boolean(rosterCourse)}
        onClose={() => setRosterCourse(null)}
        title={rosterCourse ? `${rosterCourse.course_code} · ${rosterCourse.title}` : 'Subject Roster'}
        subtitle={rosterCourse ? `Instructor: ${rosterCourse.teacher_name} · ${rosterCourse.schedule}` : undefined}
      >
        <div className="space-y-4">
          <div className="flex items-center gap-2">
            <select
              value={selectedStudentToAdd}
              onChange={(e) => setSelectedStudentToAdd(e.target.value)}
              disabled={availableStudents.length === 0}
              className="flex-1 px-3 py-2 text-sm border border-slate-200 rounded-lg bg-white"
            >
              {availableStudents.length === 0 ? (
                <option value="">All active students are enrolled</option>
              ) : (
                availableStudents.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.student_code} — {s.first_name} {s.last_name} ({s.grade_level})
                  </option>
                ))
              )}
            </select>
            <button
              type="button"
              onClick={handleEnrollStudent}
              disabled={!selectedStudentToAdd}
              className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-[#047857] hover:bg-[#065f46] rounded-lg disabled:opacity-40 whitespace-nowrap"
            >
              <UserPlus className="w-3.5 h-3.5" />
              <span>Enroll</span>
            </button>
          </div>

          <div className="border border-slate-200 rounded-lg divide-y divide-slate-200 max-h-72 overflow-y-auto">
            {rosterLoading ? (
              <div className="p-4 text-xs text-slate-500">Loading enrolled students...</div>
            ) : enrolledStudents.length === 0 ? (
              <div className="p-6 text-center text-xs text-slate-500">No students enrolled yet.</div>
            ) : (
              enrolledStudents.map((s) => (
                <div key={s.id} className="px-4 py-2.5 flex items-center justify-between text-sm">
                  <div>
                    <span className="font-mono text-xs text-slate-500 mr-2">{s.student_code}</span>
                    <span className="font-medium text-slate-900">
                      {s.first_name} {s.last_name}
                    </span>
                    <span className="ml-2 text-xs text-slate-500">{s.grade_level}</span>
                  </div>
                  <button
                    type="button"
                    onClick={() => handleUnenrollStudent(s.id)}
                    className="inline-flex items-center gap-1 px-2 py-1 text-xs text-slate-500 hover:text-red-700 hover:bg-red-50 rounded"
                  >
                    <UserMinus className="w-3.5 h-3.5" />
                    <span>Drop</span>
                  </button>
                </div>
              ))
            )}
          </div>
        </div>
      </Modal>

      {/* CSV Bulk Upload Modal */}
      <Modal
        open={csvUploadOpen}
        onClose={() => setCsvUploadOpen(false)}
        title="Bulk Upload Subjects & Class Mappings (CSV)"
        subtitle="Paste or upload structured CSV data to create subjects and assign teachers in bulk"
      >
        <form onSubmit={handleBulkImportCsv} className="space-y-4">
          <div className="bg-slate-50 border border-slate-200 rounded-lg p-3.5 space-y-2">
            <div className="flex items-center justify-between">
              <span className="text-xs font-bold text-slate-800 uppercase tracking-wider">Required CSV Columns</span>
              <button
                type="button"
                onClick={() =>
                  downloadCsv(
                    'subjects_template.csv',
                    ['course_code', 'title', 'grade_level', 'department', 'teacher_name', 'room', 'schedule', 'capacity'],
                    [
                      ['MTH-B4', 'Mathematics', 'Basic 4', 'STEM', 'Kwabena Asare', 'Room 4A', 'Mon/Wed 08:30', 40],
                      ['ENG-B4', 'English Language', 'Basic 4', 'Languages', 'Grace Amponsah', 'Room 4A', 'Tue/Thu 10:00', 40],
                      ['SCI-B5', 'Integrated Science', 'Basic 5', 'STEM', '', 'Science Lab', 'Mon/Fri 11:30', 35],
                    ]
                  )
                }
                className="inline-flex items-center gap-1 text-xs font-semibold text-[#047857] hover:underline"
              >
                <Download className="w-3.5 h-3.5" />
                <span>Download Sample CSV Template</span>
              </button>
            </div>
            <p className="text-[11px] text-slate-600 font-mono">
              course_code, title, grade_level, department, teacher_name, room, schedule, capacity
            </p>
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">CSV Data (Comma-Separated)</label>
            <textarea
              required
              rows={8}
              value={csvText}
              onChange={(e) => setCsvText(e.target.value)}
              className="w-full p-3 font-mono text-xs border border-slate-200 rounded-lg bg-white focus:outline-none focus:ring-2 focus:ring-[#047857]"
            />
          </div>

          <div className="flex items-center justify-end gap-3 pt-3 border-t border-slate-200">
            <button
              type="button"
              onClick={() => setCsvUploadOpen(false)}
              className="px-4 py-2 text-xs text-slate-700 hover:bg-slate-100 rounded-lg"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={importingCsv}
              className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-[#047857] hover:bg-[#065f46] rounded-lg disabled:opacity-50"
            >
              <FileSpreadsheet className="w-4 h-4" />
              <span>{importingCsv ? 'Processing...' : 'Import & Map Subjects'}</span>
            </button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
