import React, { useCallback, useEffect, useState } from 'react';
import { CalendarClock, Check, ClipboardCheck, Plus, Trash2 } from 'lucide-react';
import { api } from '../api';
import type {
  Course,
  HomeworkItem,
  HomeworkSubmission,
  Student,
  Teacher,
  TimetableEntry,
} from '../types';
import { Modal } from './Modal';

const DAYS = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];

export function TimetableView({
  activeClassNames,
  canCreate = false,
  canDelete = false,
}: {
  activeClassNames: string[];
  canCreate?: boolean;
  canDelete?: boolean;
}) {
  const [entries, setEntries] = useState<TimetableEntry[]>([]);
  const [courses, setCourses] = useState<Course[]>([]);
  const [teachers, setTeachers] = useState<Teacher[]>([]);
  const [classFilter, setClassFilter] = useState<string>('All');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [modalOpen, setModalOpen] = useState(false);
  const [form, setForm] = useState({
    day_of_week: 'Monday',
    period_label: 'Period 1',
    start_time: '08:00',
    end_time: '09:00',
    class_name: activeClassNames[0] || 'Basic 4',
    course_id: '',
    teacher_id: '',
    room: 'Room 101',
  });

  const loadData = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [tt, crs] = await Promise.all([
        api.getTimetables(classFilter),
        api.getCourses().catch(() => [] as Course[]),
      ]);
      setEntries(tt);
      setCourses(crs);
      if (canCreate) {
        setTeachers(await api.getTeachers().catch(() => [] as Teacher[]));
      }
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Failed to load timetable');
    } finally {
      setLoading(false);
    }
  }, [classFilter, canCreate]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  async function handleCreate(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    try {
      await api.createTimetable({
        day_of_week: form.day_of_week,
        period_label: form.period_label,
        start_time: form.start_time,
        end_time: form.end_time,
        class_name: form.class_name,
        course_id: form.course_id ? Number(form.course_id) : null,
        teacher_id: form.teacher_id ? Number(form.teacher_id) : null,
        room: form.room,
      });
      setModalOpen(false);
      await loadData();
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Unable to save timetable slot');
    }
  }

  async function handleDelete(id: number) {
    await api.deleteTimetable(id);
    await loadData();
  }

  return (
    <div className="space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="flex items-center gap-3">
          <select
            value={classFilter}
            onChange={(e) => setClassFilter(e.target.value)}
            className="px-3 py-2 text-sm bg-white border border-slate-200 rounded-lg text-slate-900 focus:outline-none focus:ring-2 focus:ring-[#047857]"
          >
            <option value="All">All Active Classes</option>
            {activeClassNames.map((name) => (
              <option key={name} value={name}>
                {name}
              </option>
            ))}
          </select>
          <span className="text-xs text-slate-500 font-mono">{entries.length} period(s)</span>
        </div>

        {canCreate && (
          <button
            type="button"
            onClick={() => {
              setForm((prev) => ({
                ...prev,
                class_name: classFilter !== 'All' ? classFilter : activeClassNames[0] || 'Basic 4',
                course_id: courses[0] ? String(courses[0].id) : '',
                teacher_id: teachers[0] ? String(teachers[0].id) : '',
              }));
              setModalOpen(true);
            }}
            className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-[#047857] hover:bg-[#065f46] rounded-lg whitespace-nowrap shrink-0"
          >
            <Plus className="w-4 h-4" />
            <span>Add Timetable Period</span>
          </button>
        )}
      </div>

      {error && (
        <div className="bg-red-50 border border-red-200 text-red-800 text-sm px-4 py-3 rounded-lg">{error}</div>
      )}

      <div className="bg-white border border-slate-200 rounded-lg overflow-hidden">
        {loading ? (
          <div className="p-6 text-sm text-slate-500">Loading weekly timetable...</div>
        ) : entries.length === 0 ? (
          <div className="py-14 px-6 text-center">
            <CalendarClock className="w-8 h-8 text-slate-300 mx-auto" />
            <h3 className="mt-3 text-sm font-semibold text-slate-900">No timetable periods scheduled</h3>
            <p className="mt-1 text-xs text-slate-500">
              Schedule class periods, subjects, rooms, and assigned teachers.
            </p>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50/70 text-xs font-medium text-slate-500">
                  <th className="py-2.5 px-4">Day</th>
                  <th className="py-2.5 px-4">Period &amp; Time</th>
                  <th className="py-2.5 px-4">Class</th>
                  <th className="py-2.5 px-4">Subject</th>
                  <th className="py-2.5 px-4">Teacher</th>
                  <th className="py-2.5 px-4">Room</th>
                  {canDelete && <th className="py-2.5 px-4 text-right">Action</th>}
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200 text-sm">
                {entries.map((item) => (
                  <tr key={item.id} className="hover:bg-slate-50">
                    <td className="py-2.5 px-4 font-semibold text-slate-900 whitespace-nowrap">{item.day_of_week}</td>
                    <td className="py-2.5 px-4 whitespace-nowrap">
                      <span className="font-medium text-slate-800">{item.period_label}</span>
                      <span className="ml-2 font-mono text-xs text-slate-500 tabular-nums">
                        {item.start_time}–{item.end_time}
                      </span>
                    </td>
                    <td className="py-2.5 px-4 text-slate-700 whitespace-nowrap">{item.class_name}</td>
                    <td className="py-2.5 px-4 whitespace-nowrap">
                      <span className="font-medium text-[#047857]">{item.course_title || 'General'}</span>
                      {item.course_code && (
                        <span className="ml-2 font-mono text-xs text-slate-400">{item.course_code}</span>
                      )}
                    </td>
                    <td className="py-2.5 px-4 text-xs text-slate-600 whitespace-nowrap">
                      {item.teacher_name || 'Unassigned'}
                    </td>
                    <td className="py-2.5 px-4 font-mono text-xs text-slate-600 whitespace-nowrap">{item.room}</td>
                    {canDelete && (
                      <td className="py-2.5 px-4 text-right">
                        <button
                          type="button"
                          onClick={() => handleDelete(item.id)}
                          className="p-1.5 text-slate-400 hover:text-red-700 hover:bg-red-50 rounded"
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

      <Modal open={modalOpen} onClose={() => setModalOpen(false)} title="Add Timetable Period">
        <form onSubmit={handleCreate} className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Day of Week</label>
              <select
                value={form.day_of_week}
                onChange={(e) => setForm({ ...form, day_of_week: e.target.value })}
                className="w-full px-3 py-2 text-sm bg-white border border-slate-200 rounded-lg"
              >
                {DAYS.map((d) => (
                  <option key={d} value={d}>
                    {d}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Class</label>
              <select
                value={form.class_name}
                onChange={(e) => setForm({ ...form, class_name: e.target.value })}
                className="w-full px-3 py-2 text-sm bg-white border border-slate-200 rounded-lg"
              >
                {activeClassNames.map((name) => (
                  <option key={name} value={name}>
                    {name}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Period Label *</label>
              <input
                required
                type="text"
                value={form.period_label}
                onChange={(e) => setForm({ ...form, period_label: e.target.value })}
                className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Room</label>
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
                required
                type="time"
                value={form.start_time}
                onChange={(e) => setForm({ ...form, start_time: e.target.value })}
                className="w-full px-3 py-2 text-sm font-mono border border-slate-200 rounded-lg"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">End Time</label>
              <input
                required
                type="time"
                value={form.end_time}
                onChange={(e) => setForm({ ...form, end_time: e.target.value })}
                className="w-full px-3 py-2 text-sm font-mono border border-slate-200 rounded-lg"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Subject</label>
              <select
                value={form.course_id}
                onChange={(e) => setForm({ ...form, course_id: e.target.value })}
                className="w-full px-3 py-2 text-sm bg-white border border-slate-200 rounded-lg"
              >
                <option value="">General Assembly / Break</option>
                {courses.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.course_code} — {c.title}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Teacher</label>
              <select
                value={form.teacher_id}
                onChange={(e) => setForm({ ...form, teacher_id: e.target.value })}
                className="w-full px-3 py-2 text-sm bg-white border border-slate-200 rounded-lg"
              >
                <option value="">Unassigned</option>
                {teachers.map((t) => (
                  <option key={t.id} value={t.id}>
                    {t.first_name} {t.last_name}
                  </option>
                ))}
              </select>
            </div>
          </div>
          <div className="flex justify-end gap-2 pt-3 border-t border-slate-200">
            <button type="button" onClick={() => setModalOpen(false)} className="px-4 py-2 text-xs text-slate-700">
              Cancel
            </button>
            <button type="submit" className="px-4 py-2 text-xs font-semibold text-white bg-[#047857] rounded-lg">
              Save Period
            </button>
          </div>
        </form>
      </Modal>
    </div>
  );
}

export function HomeworkView({
  activeClassNames,
  isStudentOrParent = false,
  canCreateAssignment = false,
  canGrade = false,
  canDelete = false,
}: {
  activeClassNames: string[];
  isStudentOrParent?: boolean;
  canCreateAssignment?: boolean;
  canGrade?: boolean;
  canDelete?: boolean;
}) {
  const [items, setItems] = useState<HomeworkItem[]>([]);
  const [courses, setCourses] = useState<Course[]>([]);
  const [students, setStudents] = useState<Student[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [createOpen, setCreateOpen] = useState(false);
  const [form, setForm] = useState({
    title: '',
    description: '',
    class_name: activeClassNames[0] || 'Basic 4',
    course_id: '',
    due_date: new Date(Date.now() + 5 * 86400000).toISOString().slice(0, 10),
    max_points: '20',
  });

  const [activeHomework, setActiveHomework] = useState<HomeworkItem | null>(null);
  const [submissions, setSubmissions] = useState<HomeworkSubmission[]>([]);
  const [submissionText, setSubmissionText] = useState('');
  const [submitStudentId, setSubmitStudentId] = useState('');
  const [gradeDrafts, setGradeDrafts] = useState<Record<number, { score: string; feedback: string }>>({});
  const [notice, setNotice] = useState<string | null>(null);

  const loadData = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [hw, crs, stus] = await Promise.all([
        api.getHomework(),
        api.getCourses().catch(() => [] as Course[]),
        api.getStudents().catch(() => [] as Student[]),
      ]);
      setItems(hw);
      setCourses(crs);
      setStudents(stus);
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Failed to load homework assignments');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadData();
  }, [loadData]);

  async function handleCreate(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    try {
      await api.createHomework({
        title: form.title,
        description: form.description,
        class_name: form.class_name,
        course_id: form.course_id ? Number(form.course_id) : null,
        due_date: form.due_date,
        max_points: Number(form.max_points || 20),
      });
      setCreateOpen(false);
      setForm({
        title: '',
        description: '',
        class_name: activeClassNames[0] || 'Basic 4',
        course_id: '',
        due_date: new Date(Date.now() + 5 * 86400000).toISOString().slice(0, 10),
        max_points: '20',
      });
      await loadData();
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Unable to publish assignment');
    }
  }

  async function openSubmissions(hw: HomeworkItem) {
    setActiveHomework(hw);
    setNotice(null);
    setSubmissionText('');
    setSubmitStudentId(students[0] ? String(students[0].id) : '');
    const subs = await api.getHomeworkSubmissions(hw.id);
    setSubmissions(subs);
    const drafts: Record<number, { score: string; feedback: string }> = {};
    for (const s of subs) {
      drafts[s.id] = {
        score: s.score !== null && s.score !== undefined ? String(s.score) : String(hw.max_points),
        feedback: s.feedback || '',
      };
    }
    setGradeDrafts(drafts);
  }

  async function handleSubmitAnswer(e: React.FormEvent) {
    e.preventDefault();
    if (!activeHomework || !submissionText.trim()) return;
    await api.submitHomework(activeHomework.id, {
      student_id: !isStudentOrParent && submitStudentId ? Number(submitStudentId) : undefined,
      submission_text: submissionText.trim(),
    });
    setSubmissionText('');
    setNotice('Assignment response submitted.');
    await openSubmissions(activeHomework);
    await loadData();
  }

  async function handleGradeSubmission(subId: number) {
    if (!activeHomework) return;
    const draft = gradeDrafts[subId];
    if (!draft) return;
    await api.gradeHomeworkSubmission(subId, {
      score: Number(draft.score || 0),
      feedback: draft.feedback,
    });
    setNotice('Submission graded.');
    await openSubmissions(activeHomework);
  }

  async function handleDelete(id: number) {
    await api.deleteHomework(id);
    await loadData();
  }

  return (
    <div className="space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <p className="text-sm text-slate-600">
          {isStudentOrParent
            ? 'View class assignments, due dates, and submit student responses.'
            : 'Publish class homework, inspect student submissions, and record assessment feedback.'}
        </p>
        {canCreateAssignment && !isStudentOrParent && (
          <button
            type="button"
            onClick={() => {
              setForm((prev) => ({
                ...prev,
                class_name: activeClassNames[0] || 'Basic 4',
                course_id: courses[0] ? String(courses[0].id) : '',
              }));
              setCreateOpen(true);
            }}
            className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-[#047857] hover:bg-[#065f46] rounded-lg whitespace-nowrap shrink-0"
          >
            <Plus className="w-4 h-4" />
            <span>Assign Homework</span>
          </button>
        )}
      </div>

      {error && (
        <div className="bg-red-50 border border-red-200 text-red-800 text-sm px-4 py-3 rounded-lg">{error}</div>
      )}

      <div className="bg-white border border-slate-200 rounded-lg overflow-hidden">
        {loading ? (
          <div className="p-6 text-sm text-slate-500">Loading homework assignments...</div>
        ) : items.length === 0 ? (
          <div className="py-14 px-6 text-center">
            <ClipboardCheck className="w-8 h-8 text-slate-300 mx-auto" />
            <h3 className="mt-3 text-sm font-semibold text-slate-900">No homework assignments</h3>
            <p className="mt-1 text-xs text-slate-500">Assignments published by teachers appear here.</p>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50/70 text-xs font-medium text-slate-500">
                  <th className="py-2.5 px-4">Assignment</th>
                  <th className="py-2.5 px-4">Class · Subject</th>
                  <th className="py-2.5 px-4">Due Date</th>
                  <th className="py-2.5 px-4 text-right">Points</th>
                  <th className="py-2.5 px-4 text-right">Submissions</th>
                  <th className="py-2.5 px-4 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200 text-sm">
                {items.map((hw) => (
                  <tr key={hw.id} className="hover:bg-slate-50">
                    <td className="py-2.5 px-4">
                      <p className="font-medium text-slate-900">{hw.title}</p>
                      <p className="text-xs text-slate-500 truncate max-w-md">{hw.description}</p>
                    </td>
                    <td className="py-2.5 px-4 text-xs text-slate-700 whitespace-nowrap">
                      {hw.class_name} · {hw.course_title || 'General'}
                    </td>
                    <td className="py-2.5 px-4 font-mono text-xs text-slate-600 whitespace-nowrap">{hw.due_date}</td>
                    <td className="py-2.5 px-4 text-right font-mono text-xs tabular-nums">{hw.max_points}</td>
                    <td className="py-2.5 px-4 text-right font-mono text-xs tabular-nums">
                      {hw.submission_count ?? 0}
                    </td>
                    <td className="py-2.5 px-4 text-right whitespace-nowrap">
                      <div className="inline-flex items-center gap-1">
                        <button
                          type="button"
                          onClick={() => openSubmissions(hw)}
                          className="px-2.5 py-1 text-xs font-medium text-[#047857] bg-emerald-50 hover:bg-emerald-100 rounded"
                        >
                          {isStudentOrParent ? 'Submit / View' : 'Submissions'}
                        </button>
                        {canDelete && (
                          <button
                            type="button"
                            onClick={() => handleDelete(hw.id)}
                            className="p-1.5 text-slate-400 hover:text-red-700 hover:bg-red-50 rounded"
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

      {/* Create Assignment Modal */}
      <Modal open={createOpen} onClose={() => setCreateOpen(false)} title="Assign Class Homework">
        <form onSubmit={handleCreate} className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div className="sm:col-span-2">
              <label className="block text-xs font-medium text-slate-700 mb-1">Assignment Title *</label>
              <input
                required
                type="text"
                value={form.title}
                onChange={(e) => setForm({ ...form, title: e.target.value })}
                placeholder="e.g. Fractions & Decimals Worksheet"
                className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Target Class</label>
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
                <option value="">General</option>
                {courses.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.course_code} — {c.title}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Due Date</label>
              <input
                required
                type="date"
                value={form.due_date}
                onChange={(e) => setForm({ ...form, due_date: e.target.value })}
                className="w-full px-3 py-2 text-sm font-mono border border-slate-200 rounded-lg"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Max Points</label>
              <input
                required
                type="number"
                min={1}
                value={form.max_points}
                onChange={(e) => setForm({ ...form, max_points: e.target.value })}
                className="w-full px-3 py-2 text-sm font-mono border border-slate-200 rounded-lg"
              />
            </div>
            <div className="sm:col-span-2">
              <label className="block text-xs font-medium text-slate-700 mb-1">Instructions</label>
              <textarea
                rows={3}
                value={form.description}
                onChange={(e) => setForm({ ...form, description: e.target.value })}
                className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg"
              />
            </div>
          </div>
          <div className="flex justify-end gap-2 pt-3 border-t border-slate-200">
            <button type="button" onClick={() => setCreateOpen(false)} className="px-4 py-2 text-xs text-slate-700">
              Cancel
            </button>
            <button type="submit" className="px-4 py-2 text-xs font-semibold text-white bg-[#047857] rounded-lg">
              Publish Homework
            </button>
          </div>
        </form>
      </Modal>

      {/* Submissions & Grading Modal */}
      <Modal
        open={Boolean(activeHomework)}
        onClose={() => setActiveHomework(null)}
        title={activeHomework ? activeHomework.title : 'Submissions'}
        subtitle={activeHomework ? `${activeHomework.class_name} · Due ${activeHomework.due_date} · Max ${activeHomework.max_points} pts` : ''}
      >
        <div className="space-y-4">
          {notice && (
            <div className="bg-emerald-50 border border-emerald-200 text-emerald-900 text-xs px-3 py-2 rounded flex items-center gap-1.5">
              <Check className="w-3.5 h-3.5 text-[#047857]" />
              <span>{notice}</span>
            </div>
          )}

          <form onSubmit={handleSubmitAnswer} className="space-y-2.5 border-b border-slate-200 pb-4">
            {!isStudentOrParent && students.length > 0 && (
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Submit on Behalf of Student</label>
                <select
                  value={submitStudentId}
                  onChange={(e) => setSubmitStudentId(e.target.value)}
                  className="w-full px-3 py-1.5 text-xs bg-white border border-slate-200 rounded-lg"
                >
                  {students.map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.student_code} — {s.first_name} {s.last_name}
                    </option>
                  ))}
                </select>
              </div>
            )}
            <label className="block text-xs font-medium text-slate-700">Student Work / Answer</label>
            <textarea
              rows={2}
              required
              value={submissionText}
              onChange={(e) => setSubmissionText(e.target.value)}
              placeholder="Write or paste completed assignment response..."
              className="w-full px-3 py-2 text-xs border border-slate-200 rounded-lg"
            />
            <div className="flex justify-end">
              <button
                type="submit"
                className="px-3.5 py-1.5 text-xs font-semibold text-white bg-[#047857] hover:bg-[#065f46] rounded-lg"
              >
                Submit Response
              </button>
            </div>
          </form>

          <div className="space-y-2 max-h-64 overflow-y-auto divide-y divide-slate-200">
            {submissions.length === 0 ? (
              <p className="text-xs text-slate-500 py-4 text-center">No submissions recorded yet.</p>
            ) : (
              submissions.map((sub) => (
                <div key={sub.id} className="pt-3 first:pt-0 space-y-2 text-xs">
                  <div className="flex items-center justify-between">
                    <span className="font-semibold text-slate-900">
                      {sub.student_name} <span className="font-mono text-slate-500">({sub.student_code})</span>
                    </span>
                    <span className="font-mono text-slate-500">
                      {sub.status} {sub.score !== null ? `· ${sub.score}/${activeHomework?.max_points}` : ''}
                    </span>
                  </div>
                  <p className="text-slate-700 bg-slate-50 p-2 rounded border border-slate-200">{sub.submission_text}</p>
                  {sub.feedback && <p className="text-[#047857]">Teacher Feedback: {sub.feedback}</p>}
                  {canGrade && !isStudentOrParent && (
                    <div className="flex items-center gap-2">
                      <input
                        type="number"
                        step="0.5"
                        max={activeHomework?.max_points || 100}
                        value={gradeDrafts[sub.id]?.score || ''}
                        onChange={(e) =>
                          setGradeDrafts((prev) => ({
                            ...prev,
                            [sub.id]: { ...prev[sub.id], score: e.target.value },
                          }))
                        }
                        placeholder="Score"
                        className="w-20 px-2 py-1 border border-slate-200 rounded font-mono"
                      />
                      <input
                        type="text"
                        value={gradeDrafts[sub.id]?.feedback || ''}
                        onChange={(e) =>
                          setGradeDrafts((prev) => ({
                            ...prev,
                            [sub.id]: { ...prev[sub.id], feedback: e.target.value },
                          }))
                        }
                        placeholder="Feedback remark..."
                        className="flex-1 px-2 py-1 border border-slate-200 rounded"
                      />
                      <button
                        type="button"
                        onClick={() => handleGradeSubmission(sub.id)}
                        className="px-2.5 py-1 font-semibold text-white bg-[#047857] rounded"
                      >
                        Grade
                      </button>
                    </div>
                  )}
                </div>
              ))
            )}
          </div>
        </div>
      </Modal>
    </div>
  );
}
