import React, { useCallback, useEffect, useState } from 'react';
import { Award, Download, FileText, Pencil, Plus, Trash2 } from 'lucide-react';
import jsPDF from 'jspdf';
import autoTable from 'jspdf-autotable';
import { api } from '../api';
import type { Course, GradeRecord, Student } from '../types';
import { Modal } from './Modal';

function computeRemark(total: number): string {
  if (total >= 80) return 'Excellent';
  if (total >= 70) return 'Very Good';
  if (total >= 60) return 'Good';
  if (total >= 50) return 'Credit';
  if (total >= 40) return 'Pass';
  return 'Weak';
}

interface MarksEntryViewProps {
  onOpenReport?: (studentId: number, term: string) => void;
  canCreate?: boolean;
  canEdit?: boolean;
  canDelete?: boolean;
  canExport?: boolean;
}

export function MarksEntryView({
  onOpenReport,
  canCreate = true,
  canEdit = true,
  canDelete = true,
  canExport = true,
}: MarksEntryViewProps) {
  const [grades, setGrades] = useState<GradeRecord[]>([]);
  const [courses, setCourses] = useState<Course[]>([]);
  const [students, setStudents] = useState<Student[]>([]);
  const [selectedCourseId, setSelectedCourseId] = useState<number>(0);
  const [selectedTerm, setSelectedTerm] = useState<string>('Term 2');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [formOpen, setFormOpen] = useState(false);
  const [editingId, setEditingId] = useState<number | null>(null);
  const [form, setForm] = useState({
    student_id: '',
    course_id: '',
    assessment_name: 'End of Term Assessment',
    term: 'Term 2',
    class_score: '26',
    exam_score: '62',
  });
  const [submitting, setSubmitting] = useState(false);

  const loadMeta = useCallback(async () => {
    const [cData, sData] = await Promise.all([api.getCourses(), api.getStudents()]);
    setCourses(cData);
    setStudents(sData);
  }, []);

  const loadGrades = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const data = await api.getGrades({
        course_id: selectedCourseId || undefined,
        term: selectedTerm,
      });
      setGrades(data);
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Failed to load marks');
    } finally {
      setLoading(false);
    }
  }, [selectedCourseId, selectedTerm]);

  useEffect(() => {
    loadMeta();
  }, [loadMeta]);

  useEffect(() => {
    loadGrades();
  }, [loadGrades]);

  function openCreate() {
    setEditingId(null);
    setForm({
      student_id: students[0] ? String(students[0].id) : '',
      course_id: selectedCourseId ? String(selectedCourseId) : courses[0] ? String(courses[0].id) : '',
      assessment_name: 'End of Term Assessment',
      term: selectedTerm === 'All' ? 'Term 2' : selectedTerm,
      class_score: '25',
      exam_score: '60',
    });
    setFormOpen(true);
  }

  function openEdit(g: GradeRecord) {
    setEditingId(g.id);
    setForm({
      student_id: String(g.student_id),
      course_id: String(g.course_id),
      assessment_name: g.assessment_name,
      term: g.term,
      class_score: String(g.class_score ?? Math.round(g.score * 0.3 * 10) / 10),
      exam_score: String(g.exam_score ?? Math.round(g.score * 0.7 * 10) / 10),
    });
    setFormOpen(true);
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setSubmitting(true);
    setError(null);
    try {
      const cls = Math.min(30, Math.max(0, Number(form.class_score)));
      const ex = Math.min(70, Math.max(0, Number(form.exam_score)));
      if (editingId) {
        await api.updateGrade(editingId, {
          assessment_name: form.assessment_name,
          term: form.term,
          class_score: cls,
          exam_score: ex,
        });
      } else {
        await api.createGrade({
          student_id: Number(form.student_id),
          course_id: Number(form.course_id),
          assessment_name: form.assessment_name,
          term: form.term,
          class_score: cls,
          exam_score: ex,
        });
      }
      setFormOpen(false);
      await loadGrades();
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Unable to save marks');
    } finally {
      setSubmitting(false);
    }
  }

  async function handleDelete(id: number) {
    await api.deleteGrade(id);
    await loadGrades();
  }

  function exportCsv() {
    const headers = ['Student ID', 'Student Name', 'Subject Code', 'Subject', 'Term', 'Class Score (30%)', 'Exams (70%)', 'Total (100%)', 'Remarks'];
    const rows = grades.map((g) => [
      g.student_code,
      g.student_name,
      g.course_code,
      g.course_title,
      g.term,
      g.class_score,
      g.exam_score,
      g.score,
      computeRemark(g.score),
    ]);
    const csv = [headers, ...rows]
      .map((line) => line.map((v) => `"${String(v).replace(/"/g, '""')}"`).join(','))
      .join('\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `marks_${selectedTerm.replace(/\s+/g, '_').toLowerCase()}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  }

  function exportPdf() {
    if (grades.length === 0) return;
    const doc = new jsPDF({ orientation: 'landscape', unit: 'pt', format: 'a4' });
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(15);
    doc.setTextColor(6, 46, 35);
    doc.text('30/70 Marks Entry Register', 40, 40);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(9);
    doc.setTextColor(100, 116, 139);
    doc.text(`Term: ${selectedTerm} · Entries: ${grades.length}`, 40, 56);

    autoTable(doc, {
      startY: 72,
      head: [['Student ID', 'Student Name', 'Subject', 'Term', 'Class (30%)', 'Exams (70%)', 'Total (100%)', 'Remarks']],
      body: grades.map((g) => [
        g.student_code,
        g.student_name,
        `${g.course_code} · ${g.course_title}`,
        g.term,
        g.class_score.toFixed(1),
        g.exam_score.toFixed(1),
        g.score.toFixed(1),
        computeRemark(g.score),
      ]),
      styles: { fontSize: 8.5, cellPadding: 6 },
      headStyles: { fillColor: [4, 120, 87], textColor: 255 },
    });
    doc.save(`marks_register_${selectedTerm.replace(/\s+/g, '_').toLowerCase()}.pdf`);
  }

  const liveTotal =
    Math.round((Math.min(30, Math.max(0, Number(form.class_score || 0))) + Math.min(70, Math.max(0, Number(form.exam_score || 0)))) * 10) / 10;

  return (
    <div className="space-y-5">
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div className="flex flex-wrap items-center gap-3">
          <select
            value={selectedCourseId}
            onChange={(e) => setSelectedCourseId(Number(e.target.value))}
            className="px-3 py-2 text-sm bg-white border border-slate-200 rounded-lg text-slate-900 focus:outline-none focus:ring-2 focus:ring-[#047857]"
          >
            <option value={0}>All Subjects</option>
            {courses.map((c) => (
              <option key={c.id} value={c.id}>
                {c.course_code} — {c.title}
              </option>
            ))}
          </select>

          <select
            value={selectedTerm}
            onChange={(e) => setSelectedTerm(e.target.value)}
            className="px-3 py-2 text-sm bg-white border border-slate-200 rounded-lg text-slate-900 focus:outline-none focus:ring-2 focus:ring-[#047857]"
          >
            <option value="Term 1">Term 1</option>
            <option value="Term 2">Term 2</option>
            <option value="Term 3">Term 3</option>
            <option value="All">All Terms</option>
          </select>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {canExport && (
            <>
              <button
                type="button"
                onClick={exportPdf}
                disabled={grades.length === 0}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-200 hover:bg-slate-50 rounded-lg whitespace-nowrap shrink-0 disabled:opacity-50"
              >
                <FileText className="w-4 h-4" />
                <span>Export PDF</span>
              </button>
              <button
                type="button"
                onClick={exportCsv}
                disabled={grades.length === 0}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-200 hover:bg-slate-50 rounded-lg whitespace-nowrap shrink-0 disabled:opacity-50"
              >
                <Download className="w-4 h-4" />
                <span>Export CSV</span>
              </button>
            </>
          )}
          {canCreate && (
            <button
              type="button"
              onClick={openCreate}
              className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-[#047857] hover:bg-[#065f46] rounded-lg whitespace-nowrap shrink-0"
            >
              <Plus className="w-4 h-4" />
              <span>Enter Subject Score</span>
            </button>
          )}
        </div>
      </div>

      {error && (
        <div className="bg-red-50 border border-red-200 text-red-800 text-sm px-4 py-3 rounded-lg">
          {error}
        </div>
      )}

      <div className="bg-white border border-slate-200 rounded-lg overflow-hidden">
        {loading ? (
          <div className="p-6 text-sm text-slate-500">Loading marks register...</div>
        ) : grades.length === 0 ? (
          <div className="py-14 px-6 text-center">
            <Award className="w-8 h-8 text-slate-300 mx-auto" />
            <h3 className="mt-3 text-sm font-semibold text-slate-900">No marks recorded for this filter</h3>
            <p className="mt-1 text-xs text-slate-500">
              Record 30% class assessment and 70% exam scores to populate Terminal Report Sheets automatically.
            </p>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50/70 text-xs font-medium text-slate-500">
                  <th className="py-2.5 px-4">Student</th>
                  <th className="py-2.5 px-4">Subject</th>
                  <th className="py-2.5 px-4">Term</th>
                  <th className="py-2.5 px-4 text-right">Class Score (30%)</th>
                  <th className="py-2.5 px-4 text-right">Exams (70%)</th>
                  <th className="py-2.5 px-4 text-right">Total (100%)</th>
                  <th className="py-2.5 px-4">Remarks</th>
                  <th className="py-2.5 px-4 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200 text-sm">
                {grades.map((g) => (
                  <tr key={g.id} className="hover:bg-slate-50 transition-colors">
                    <td className="py-2.5 px-4 whitespace-nowrap">
                      <span className="font-medium text-slate-900">{g.student_name}</span>
                      <span className="ml-2 font-mono text-xs text-slate-500">{g.student_code}</span>
                    </td>
                    <td className="py-2.5 px-4 whitespace-nowrap">
                      <span className="font-mono text-xs text-slate-500 mr-2">{g.course_code}</span>
                      <span className="text-slate-700">{g.course_title}</span>
                    </td>
                    <td className="py-2.5 px-4 text-xs text-slate-600 whitespace-nowrap">{g.term}</td>
                    <td className="py-2.5 px-4 text-right font-mono text-xs text-slate-700 tabular-nums">
                      {Number(g.class_score ?? 0).toFixed(1)}
                    </td>
                    <td className="py-2.5 px-4 text-right font-mono text-xs text-slate-700 tabular-nums">
                      {Number(g.exam_score ?? 0).toFixed(1)}
                    </td>
                    <td className="py-2.5 px-4 text-right font-mono text-xs font-semibold text-[#047857] tabular-nums">
                      {Number(g.score).toFixed(1)}
                    </td>
                    <td className="py-2.5 px-4 text-xs font-medium text-slate-700 whitespace-nowrap">
                      {computeRemark(g.score)}
                    </td>
                    <td className="py-2.5 px-4 text-right whitespace-nowrap">
                      <div className="inline-flex items-center gap-1">
                        {onOpenReport && (
                          <button
                            type="button"
                            onClick={() => onOpenReport(g.student_id, g.term)}
                            className="px-2 py-1 text-xs font-medium text-[#047857] hover:bg-emerald-50 rounded"
                          >
                            Report Sheet
                          </button>
                        )}
                        {canEdit && (
                          <button
                            type="button"
                            onClick={() => openEdit(g)}
                            title="Edit marks"
                            className="p-1.5 text-slate-500 hover:text-slate-900 rounded hover:bg-slate-100"
                          >
                            <Pencil className="w-4 h-4" />
                          </button>
                        )}
                        {canDelete && (
                          <button
                            type="button"
                            onClick={() => handleDelete(g.id)}
                            title="Archive mark"
                            className="p-1.5 text-slate-400 hover:text-red-700 rounded hover:bg-red-50"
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

      <Modal
        open={formOpen}
        onClose={() => setFormOpen(false)}
        title={editingId ? 'Edit 30/70 Subject Score' : 'Record 30/70 Subject Score'}
        subtitle="Class assessment (max 30.0) + Terminal Exam (max 70.0) = Total 100%"
      >
        <form onSubmit={handleSubmit} className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            {!editingId && (
              <>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">Student</label>
                  <select
                    required
                    value={form.student_id}
                    onChange={(e) => setForm({ ...form, student_id: e.target.value })}
                    className="w-full px-3 py-2 text-sm bg-white border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#047857]"
                  >
                    {students.map((s) => (
                      <option key={s.id} value={s.id}>
                        {s.student_code} — {s.first_name} {s.last_name} ({s.grade_level})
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
                    className="w-full px-3 py-2 text-sm bg-white border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#047857]"
                  >
                    {courses.map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.course_code} — {c.title}
                      </option>
                    ))}
                  </select>
                </div>
              </>
            )}

            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Assessment Label</label>
              <input
                required
                type="text"
                value={form.assessment_name}
                onChange={(e) => setForm({ ...form, assessment_name: e.target.value })}
                className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#047857]"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Term</label>
              <select
                value={form.term}
                onChange={(e) => setForm({ ...form, term: e.target.value })}
                className="w-full px-3 py-2 text-sm bg-white border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#047857]"
              >
                <option value="Term 1">Term 1</option>
                <option value="Term 2">Term 2</option>
                <option value="Term 3">Term 3</option>
              </select>
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Class Score (Max 30.0)</label>
              <input
                required
                type="number"
                min={0}
                max={30}
                step="0.1"
                value={form.class_score}
                onChange={(e) => setForm({ ...form, class_score: e.target.value })}
                className="w-full px-3 py-2 text-sm font-mono border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#047857]"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Exam Score (Max 70.0)</label>
              <input
                required
                type="number"
                min={0}
                max={70}
                step="0.1"
                value={form.exam_score}
                onChange={(e) => setForm({ ...form, exam_score: e.target.value })}
                className="w-full px-3 py-2 text-sm font-mono border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#047857]"
              />
            </div>
          </div>

          <div className="bg-[#eef7f4] border border-emerald-200 rounded-lg px-4 py-2.5 flex items-center justify-between text-xs">
            <span className="text-slate-700 font-medium">Calculated Total &amp; Remark</span>
            <span className="font-mono font-bold text-[#047857] tabular-nums">
              {liveTotal.toFixed(1)} / 100.0 · {computeRemark(liveTotal)}
            </span>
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
              {submitting ? 'Saving...' : editingId ? 'Save Marks' : 'Save Subject Score'}
            </button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
