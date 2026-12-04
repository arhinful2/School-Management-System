import React, { useCallback, useEffect, useState } from 'react';
import {
  Award,
  Calculator,
  Check,
  CheckCircle2,
  ClipboardCheck,
  Download,
  FileSpreadsheet,
  FileText,
  Pencil,
  Plus,
  Trash2,
} from 'lucide-react';
import jsPDF from 'jspdf';
import autoTable from 'jspdf-autotable';
import { api } from '../api';
import type {
  AssessmentSheetResponse,
  AssessmentSheetRow,
  Course,
  GradeRecord,
  School,
  Student,
} from '../types';
import { drawSchoolLetterhead, drawSchoolPdfFooter } from '../utils/schoolPdf';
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
  onOpenClassResults?: () => void;
  onOpenTerminalReports?: () => void;
  school?: School | null;
  canCreate?: boolean;
  canEdit?: boolean;
  canDelete?: boolean;
  canExport?: boolean;
}

export function MarksEntryView({
  onOpenReport,
  onOpenClassResults,
  onOpenTerminalReports,
  school,
  canCreate = true,
  canEdit = true,
  canDelete = true,
  canExport = true,
}: MarksEntryViewProps) {
  const [activeTab, setActiveTab] = useState<'sheet' | 'register'>('sheet');
  const [courses, setCourses] = useState<Course[]>([]);
  const [students, setStudents] = useState<Student[]>([]);
  const [selectedCourseId, setSelectedCourseId] = useState<number>(0);
  const [selectedTerm, setSelectedTerm] = useState<string>('Term 2');

  // Subject Assessment Sheet state
  const [sheetData, setSheetData] = useState<AssessmentSheetResponse | null>(null);
  const [sheetRows, setSheetRows] = useState<AssessmentSheetRow[]>([]);
  const [sheetDrafts, setSheetDrafts] = useState<Record<number, { class_score: string; exam_score: string }>>({});
  const [sheetLoading, setSheetLoading] = useState(false);
  const [confirmingSheet, setConfirmingSheet] = useState(false);
  const [sheetConfirmedBanner, setSheetConfirmedBanner] = useState<string | null>(null);

  // Register tab state
  const [grades, setGrades] = useState<GradeRecord[]>([]);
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
    if (cData.length > 0) {
      setSelectedCourseId((prev) => (prev > 0 ? prev : cData[0].id));
    }
  }, []);

  const loadSheet = useCallback(async () => {
    const targetCourseId = selectedCourseId || courses[0]?.id;
    const effectiveTerm = selectedTerm === 'All' ? 'Term 2' : selectedTerm;
    if (!targetCourseId) return;
    setSheetLoading(true);
    setError(null);
    try {
      const res = await api.getAssessmentSheet(targetCourseId, effectiveTerm);
      setSheetData(res);
      setSheetRows(res.rows);
      const nextDrafts: Record<number, { class_score: string; exam_score: string }> = {};
      for (const r of res.rows) {
        nextDrafts[r.student_id] = {
          class_score: String(r.class_score ?? r.suggested_class_score ?? 0),
          exam_score: String(r.exam_score ?? r.suggested_exam_score ?? 0),
        };
      }
      setSheetDrafts(nextDrafts);
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Unable to load subject assessment sheet');
    } finally {
      setSheetLoading(false);
    }
  }, [selectedCourseId, selectedTerm, courses]);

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
    if (activeTab === 'sheet') {
      loadSheet();
    } else {
      loadGrades();
    }
  }, [activeTab, loadSheet, loadGrades]);

  function applyCompiledCaScores() {
    setSheetConfirmedBanner(null);
    setSheetDrafts((prev) => {
      const next = { ...prev };
      for (const r of sheetRows) {
        next[r.student_id] = {
          class_score: String(r.suggested_class_score ?? 0),
          exam_score: prev[r.student_id]?.exam_score ?? String(r.exam_score ?? 0),
        };
      }
      return next;
    });
  }

  async function handleConfirmAssessmentSheet() {
    const cid = sheetData?.course.id || selectedCourseId;
    const effectiveTerm = selectedTerm === 'All' ? 'Term 2' : selectedTerm;
    if (!cid || sheetRows.length === 0) return;

    setConfirmingSheet(true);
    setError(null);
    setSheetConfirmedBanner(null);
    try {
      const entries = sheetRows.map((r) => {
        const d = sheetDrafts[r.student_id];
        return {
          student_id: r.student_id,
          class_score: Math.min(30, Math.max(0, Number(d?.class_score ?? r.class_score ?? 0))),
          exam_score: Math.min(70, Math.max(0, Number(d?.exam_score ?? r.exam_score ?? 0))),
        };
      });
      const res = await api.confirmAssessmentSheet({
        course_id: cid,
        term: effectiveTerm,
        assessment_name: 'End of Term Assessment',
        entries,
      });
      setSheetConfirmedBanner(
        `Confirmed ${res.savedCount} student 30/70 scores for ${res.course_title} (${res.term}). Terminal Report Cards & Class Broadsheets have been updated automatically.`
      );
      await loadSheet();
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Failed to confirm assessment sheet');
    } finally {
      setConfirmingSheet(false);
    }
  }

  async function exportAssessmentSheetPdf() {
    if (!sheetData || sheetRows.length === 0) return;
    const doc = new jsPDF({ orientation: 'landscape', unit: 'pt', format: 'a4' });
    const ref = `SHEET-${sheetData.course.course_code}-${sheetData.term.replace(/\s+/g, '').toUpperCase()}`;
    const startY = await drawSchoolLetterhead(doc, school, {
      title: `Subject Assessment Sheet (30% CA + 70% Exam)`,
      subtitle: `${sheetData.course.course_code} — ${sheetData.course.title} (${sheetData.course.grade_level}) · ${sheetData.term}`,
      referenceCode: ref,
    });
    autoTable(doc, {
      startY,
      margin: { left: 38, right: 38, bottom: 48 },
      head: [
        [
          'Student ID',
          'Student Name',
          'Compiled Assignments/Quizzes',
          'Class Score (30%)',
          'End Exam (70%)',
          'Total (100%)',
          'Remark',
        ],
      ],
      body: sheetRows.map((r) => {
        const d = sheetDrafts[r.student_id];
        const cls = Math.min(30, Math.max(0, Number(d?.class_score ?? r.class_score ?? 0)));
        const ex = Math.min(70, Math.max(0, Number(d?.exam_score ?? r.exam_score ?? 0)));
        const tot = Math.round((cls + ex) * 10) / 10;
        const caInfo =
          r.ca_breakdown.length > 0
            ? `${r.ca_breakdown.length} item(s): ${r.ca_raw_earned}/${r.ca_raw_max}`
            : 'No online items';
        return [
          r.student_code,
          r.student_name,
          caInfo,
          cls.toFixed(1),
          ex.toFixed(1),
          tot.toFixed(1),
          computeRemark(tot),
        ];
      }),
      styles: { fontSize: 8.5, cellPadding: 6 },
      headStyles: { fillColor: [4, 120, 87], textColor: 255 },
    });
    drawSchoolPdfFooter(doc, school, ref);
    doc.save(`assessment_sheet_${sheetData.course.course_code.toLowerCase()}_${sheetData.term.replace(/\s+/g, '_').toLowerCase()}.pdf`);
  }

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

  async function exportPdf() {
    if (grades.length === 0) return;
    const doc = new jsPDF({ orientation: 'landscape', unit: 'pt', format: 'a4' });
    const startY = await drawSchoolLetterhead(doc, school, {
      title: '30/70 Marks Entry Register',
      subtitle: `Term: ${selectedTerm} · Entries: ${grades.length}`,
      referenceCode: `MRK-${selectedTerm.replace(/\s+/g, '').toUpperCase()}`,
    });

    autoTable(doc, {
      startY,
      margin: { left: 38, right: 38, bottom: 48 },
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
    drawSchoolPdfFooter(doc, school, `MRK-${selectedTerm.replace(/\s+/g, '').toUpperCase()}`);
    doc.save(`marks_register_${selectedTerm.replace(/\s+/g, '_').toLowerCase()}.pdf`);
  }

  const liveTotal =
    Math.round((Math.min(30, Math.max(0, Number(form.class_score || 0))) + Math.min(70, Math.max(0, Number(form.exam_score || 0)))) * 10) / 10;

  return (
    <div className="space-y-5">
      {/* Header Controls & Tabs */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div className="flex flex-wrap items-center gap-3">
          <div className="inline-flex rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 p-0.5">
            <button
              type="button"
              onClick={() => setActiveTab('sheet')}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-md transition-colors ${
                activeTab === 'sheet'
                  ? 'bg-[#047857] text-white'
                  : 'text-slate-600 dark:text-slate-300 hover:text-slate-900'
              }`}
            >
              <FileSpreadsheet className="w-3.5 h-3.5" />
              <span>Subject Assessment Sheet (30/70)</span>
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('register')}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-md transition-colors ${
                activeTab === 'register'
                  ? 'bg-[#047857] text-white'
                  : 'text-slate-600 dark:text-slate-300 hover:text-slate-900'
              }`}
            >
              <Award className="w-3.5 h-3.5" />
              <span>All Marks Register</span>
            </button>
          </div>

          <select
            value={selectedCourseId}
            onChange={(e) => setSelectedCourseId(Number(e.target.value))}
            className="px-3 py-2 text-xs sm:text-sm bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-lg text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-[#047857]"
          >
            {activeTab === 'register' && <option value={0}>All Subjects</option>}
            {courses.map((c) => (
              <option key={c.id} value={c.id}>
                {c.course_code} — {c.title} ({c.grade_level})
              </option>
            ))}
          </select>

          <select
            value={selectedTerm === 'All' && activeTab === 'sheet' ? 'Term 2' : selectedTerm}
            onChange={(e) => setSelectedTerm(e.target.value)}
            className="px-3 py-2 text-xs sm:text-sm bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-lg text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-[#047857]"
          >
            <option value="Term 1">Term 1</option>
            <option value="Term 2">Term 2</option>
            <option value="Term 3">Term 3</option>
            {activeTab === 'register' && <option value="All">All Terms</option>}
          </select>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {activeTab === 'sheet' ? (
            <>
              {canExport && (
                <button
                  type="button"
                  onClick={exportAssessmentSheetPdf}
                  disabled={sheetRows.length === 0}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-slate-700 dark:text-slate-200 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 hover:bg-slate-50 rounded-lg whitespace-nowrap disabled:opacity-50"
                >
                  <FileText className="w-4 h-4" />
                  <span>Export Sheet PDF</span>
                </button>
              )}
              {(canCreate || canEdit) && (
                <>
                  <button
                    type="button"
                    onClick={applyCompiledCaScores}
                    disabled={sheetRows.length === 0}
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-[#047857] bg-[#eef7f4] dark:bg-emerald-950/60 border border-emerald-200 dark:border-emerald-800 hover:bg-emerald-100 rounded-lg whitespace-nowrap disabled:opacity-50"
                  >
                    <Calculator className="w-4 h-4" />
                    <span>Load Compiled CA (30%)</span>
                  </button>
                  <button
                    type="button"
                    onClick={handleConfirmAssessmentSheet}
                    disabled={confirmingSheet || sheetRows.length === 0}
                    className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-[#047857] hover:bg-[#065f46] rounded-lg whitespace-nowrap disabled:opacity-50"
                  >
                    <CheckCircle2 className="w-4 h-4" />
                    <span>{confirmingSheet ? 'Confirming...' : 'Confirm & Generate Reports'}</span>
                  </button>
                </>
              )}
            </>
          ) : (
            <>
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
            </>
          )}
        </div>
      </div>

      {sheetConfirmedBanner && activeTab === 'sheet' && (
        <div className="bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-800 rounded-xl px-4 py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-center gap-2 text-xs font-medium text-emerald-900 dark:text-emerald-200">
            <Check className="w-4 h-4 text-[#047857] shrink-0" />
            <span>{sheetConfirmedBanner}</span>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            {onOpenClassResults && (
              <button
                type="button"
                onClick={onOpenClassResults}
                className="px-3 py-1.5 text-xs font-semibold text-[#047857] bg-white border border-emerald-300 rounded-lg hover:bg-emerald-50"
              >
                Open Class Broadsheet
              </button>
            )}
            {onOpenTerminalReports && (
              <button
                type="button"
                onClick={onOpenTerminalReports}
                className="px-3 py-1.5 text-xs font-semibold text-white bg-[#047857] hover:bg-[#065f46] rounded-lg"
              >
                View Report Cards
              </button>
            )}
          </div>
        </div>
      )}

      {error && (
        <div className="bg-red-50 dark:bg-red-950/40 border border-red-200 dark:border-red-800 text-red-800 dark:text-red-200 text-sm px-4 py-3 rounded-lg">
          {error}
        </div>
      )}

      {activeTab === 'sheet' ? (
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
          {sheetData && (
            <div className="px-4 py-3 bg-[#faf8f3] dark:bg-slate-800/50 border-b border-slate-200 dark:border-slate-800 flex flex-wrap items-center justify-between gap-2 text-xs">
              <div>
                <span className="font-semibold text-slate-900 dark:text-white">
                  {sheetData.course.course_code} — {sheetData.course.title}
                </span>
                <span className="ml-2 text-slate-500 dark:text-slate-400">
                  Class: {sheetData.course.grade_level} · {sheetData.term} · {sheetData.assessmentsCount} Assignment(s)/Quiz(zes)/Test(s) Compiled
                </span>
              </div>
              <span className="font-mono text-slate-500 tabular-nums">
                {sheetRows.filter((r) => r.synced).length} / {sheetRows.length} synced to Report Cards
              </span>
            </div>
          )}

          {sheetLoading ? (
            <div className="p-6 text-sm text-slate-500">Compiling student assessment scores...</div>
          ) : sheetRows.length === 0 ? (
            <div className="py-12 px-6 text-center">
              <ClipboardCheck className="w-8 h-8 text-slate-300 mx-auto" />
              <h3 className="mt-3 text-sm font-semibold text-slate-900 dark:text-white">
                No students enrolled for this subject yet
              </h3>
              <p className="mt-1 text-xs text-slate-500">
                Select a subject assigned to a class to review Assignments, Class Tests &amp; End-of-Term 30/70 scores.
              </p>
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-800/40 text-xs font-medium text-slate-500 dark:text-slate-400">
                    <th className="py-2.5 px-4">Student</th>
                    <th className="py-2.5 px-4">Graded Assignments / Quizzes / Tests</th>
                    <th className="py-2.5 px-4 text-right">Suggested 30%</th>
                    <th className="py-2.5 px-4 text-right">Class Score (30%)</th>
                    <th className="py-2.5 px-4 text-right">End Exam (70%)</th>
                    <th className="py-2.5 px-4 text-right">Total (100%)</th>
                    <th className="py-2.5 px-4">Grade · Remark</th>
                    <th className="py-2.5 px-4 text-right">Report Card</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200 dark:divide-slate-800 text-sm">
                  {sheetRows.map((row) => {
                    const d = sheetDrafts[row.student_id] || {
                      class_score: String(row.class_score ?? 0),
                      exam_score: String(row.exam_score ?? 0),
                    };
                    const clsVal = Math.min(30, Math.max(0, Number(d.class_score || 0)));
                    const exVal = Math.min(70, Math.max(0, Number(d.exam_score || 0)));
                    const totVal = Math.round((clsVal + exVal) * 10) / 10;
                    return (
                      <tr key={row.student_id} className="hover:bg-slate-50 dark:hover:bg-slate-800/40">
                        <td className="py-2.5 px-4 whitespace-nowrap">
                          <p className="font-medium text-slate-900 dark:text-white">{row.student_name}</p>
                          <p className="font-mono text-xs text-slate-500">
                            {row.student_code} · {row.grade_level}
                          </p>
                        </td>
                        <td className="py-2.5 px-4 text-xs text-slate-600 dark:text-slate-300">
                          {row.ca_breakdown.length === 0 ? (
                            <span className="text-slate-400">No graded online forms yet</span>
                          ) : (
                            <div className="space-y-0.5">
                              {row.ca_breakdown.map((b) => (
                                <p key={b.homework_id} className="truncate max-w-xs">
                                  <span className="font-medium text-slate-800 dark:text-slate-200">
                                    {b.assessment_type}:
                                  </span>{' '}
                                  {b.title} —{' '}
                                  <span className="font-mono font-semibold text-[#047857] dark:text-emerald-400 tabular-nums">
                                    {b.score}/{b.max_points}
                                  </span>
                                </p>
                              ))}
                            </div>
                          )}
                        </td>
                        <td className="py-2.5 px-4 text-right font-mono text-xs text-slate-500 tabular-nums">
                          {row.suggested_class_score.toFixed(1)}
                        </td>
                        <td className="py-2.5 px-4 text-right">
                          <input
                            type="number"
                            min={0}
                            max={30}
                            step="0.5"
                            disabled={!canCreate && !canEdit}
                            value={d.class_score}
                            onChange={(e) => {
                              setSheetConfirmedBanner(null);
                              setSheetDrafts((prev) => ({
                                ...prev,
                                [row.student_id]: { ...d, class_score: e.target.value },
                              }));
                            }}
                            className="w-20 px-2 py-1 text-right text-xs font-mono border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 rounded tabular-nums"
                          />
                        </td>
                        <td className="py-2.5 px-4 text-right">
                          <input
                            type="number"
                            min={0}
                            max={70}
                            step="0.5"
                            disabled={!canCreate && !canEdit}
                            value={d.exam_score}
                            onChange={(e) => {
                              setSheetConfirmedBanner(null);
                              setSheetDrafts((prev) => ({
                                ...prev,
                                [row.student_id]: { ...d, exam_score: e.target.value },
                              }));
                            }}
                            className="w-20 px-2 py-1 text-right text-xs font-mono border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 rounded tabular-nums"
                          />
                        </td>
                        <td className="py-2.5 px-4 text-right font-mono text-xs font-bold text-[#047857] dark:text-emerald-400 tabular-nums">
                          {totVal.toFixed(1)}
                        </td>
                        <td className="py-2.5 px-4 text-xs whitespace-nowrap">
                          <span className="font-semibold text-slate-800 dark:text-slate-200">
                            {computeRemark(totVal)}
                          </span>
                          <span className="ml-2 text-[11px] text-slate-400">
                            {row.synced ? '· Synced' : '· Unconfirmed'}
                          </span>
                        </td>
                        <td className="py-2.5 px-4 text-right whitespace-nowrap">
                          {onOpenReport && (
                            <button
                              type="button"
                              onClick={() => onOpenReport(row.student_id, sheetData?.term || selectedTerm)}
                              className="px-2.5 py-1 text-xs font-medium text-[#047857] hover:bg-emerald-50 rounded"
                            >
                              View Card
                            </button>
                          )}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </div>
      ) : (
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg overflow-hidden">
          {loading ? (
            <div className="p-6 text-sm text-slate-500">Loading marks register...</div>
          ) : grades.length === 0 ? (
            <div className="py-14 px-6 text-center">
              <Award className="w-8 h-8 text-slate-300 mx-auto" />
              <h3 className="mt-3 text-sm font-semibold text-slate-900 dark:text-white">
                No marks recorded for this filter
              </h3>
              <p className="mt-1 text-xs text-slate-500">
                Record 30% class assessment and 70% exam scores to populate Terminal Report Sheets automatically.
              </p>
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-800/40 text-xs font-medium text-slate-500 dark:text-slate-400">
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
                <tbody className="divide-y divide-slate-200 dark:divide-slate-800 text-sm">
                  {grades.map((g) => (
                    <tr key={g.id} className="hover:bg-slate-50 dark:hover:bg-slate-800/40 transition-colors">
                      <td className="py-2.5 px-4 whitespace-nowrap">
                        <span className="font-medium text-slate-900 dark:text-white">{g.student_name}</span>
                        <span className="ml-2 font-mono text-xs text-slate-500">{g.student_code}</span>
                      </td>
                      <td className="py-2.5 px-4 whitespace-nowrap">
                        <span className="font-mono text-xs text-slate-500 mr-2">{g.course_code}</span>
                        <span className="text-slate-700 dark:text-slate-300">{g.course_title}</span>
                      </td>
                      <td className="py-2.5 px-4 text-xs text-slate-600 dark:text-slate-400 whitespace-nowrap">
                        {g.term}
                      </td>
                      <td className="py-2.5 px-4 text-right font-mono text-xs text-slate-700 dark:text-slate-300 tabular-nums">
                        {Number(g.class_score ?? 0).toFixed(1)}
                      </td>
                      <td className="py-2.5 px-4 text-right font-mono text-xs text-slate-700 dark:text-slate-300 tabular-nums">
                        {Number(g.exam_score ?? 0).toFixed(1)}
                      </td>
                      <td className="py-2.5 px-4 text-right font-mono text-xs font-semibold text-[#047857] dark:text-emerald-400 tabular-nums">
                        {Number(g.score).toFixed(1)}
                      </td>
                      <td className="py-2.5 px-4 text-xs font-medium text-slate-700 dark:text-slate-300 whitespace-nowrap">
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
      )}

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
