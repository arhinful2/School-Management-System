import React, { useCallback, useEffect, useState } from 'react';
import { Check, Download, Files, Pencil, Printer, Sparkles, Wand2 } from 'lucide-react';
import jsPDF from 'jspdf';
import autoTable from 'jspdf-autotable';
import { api } from '../api';
import type { GradingScaleBand, ReportCardAiResult, Student, TerminalReportData } from '../types';
import { drawFallbackSchoolCrest, drawSchoolPdfFooter, resolveEffectiveSignatoryPair, resolveImageForPdf } from '../utils/schoolPdf';
import { Modal } from './Modal';

const DEFAULT_GRADING_SCALE: GradingScaleBand[] = [
  { grade: '1', min_score: 80, max_score: 100, remark: 'Excellent', description: '80 - 100' },
  { grade: '2', min_score: 70, max_score: 79, remark: 'Very Good', description: '70 - 79' },
  { grade: '3', min_score: 60, max_score: 69, remark: 'Good', description: '60 - 69' },
  { grade: '4', min_score: 50, max_score: 59, remark: 'Credit', description: '50 - 59' },
  { grade: '5', min_score: 40, max_score: 49, remark: 'Pass', description: '40 - 49' },
  { grade: '9', min_score: 0, max_score: 39, remark: 'Weak', description: 'Below 40' },
];

export function appendTerminalReportToDoc(doc: jsPDF, report: TerminalReportData) {
  const pageW = doc.internal.pageSize.getWidth();
  const scale = report.gradingScale && report.gradingScale.length > 0 ? report.gradingScale : DEFAULT_GRADING_SCALE;

  // Soft mint header
  doc.setFillColor(238, 247, 244);
  doc.roundedRect(36, 28, pageW - 72, 74, 6, 6, 'F');

  const logoSrc = report.school.logo_url || report.school.crest_url;
  let drewCrest = false;
  if (logoSrc && logoSrc.startsWith('data:image/')) {
    try {
      const fmt = logoSrc.includes('image/png') ? 'PNG' : 'JPEG';
      doc.addImage(logoSrc, fmt, 46, 39, 50, 50);
      drewCrest = true;
    } catch {
      // Fallback gracefully if image format unsupported
    }
  }
  if (!drewCrest) {
    const initials = (report.school.name || 'S')
      .split(/\s+/)
      .slice(0, 2)
      .map((w) => w[0] || '')
      .join('');
    drawFallbackSchoolCrest(doc, 46, 39, 50, initials || 'S');
  }
  const photoSrc = report.student.photo_url;
  let drewStudentPhoto = false;
  doc.setFillColor(255, 255, 255);
  doc.setDrawColor(167, 243, 208);
  doc.setLineWidth(1);
  doc.roundedRect(pageW - 96, 39, 50, 50, 4, 4, 'FD');
  if (
    photoSrc &&
    (photoSrc.startsWith('data:image/png') ||
      photoSrc.startsWith('data:image/jpeg') ||
      photoSrc.startsWith('data:image/jpg'))
  ) {
    try {
      const fmt = photoSrc.includes('image/png') ? 'PNG' : 'JPEG';
      doc.addImage(photoSrc, fmt, pageW - 95, 40, 48, 48);
      drewStudentPhoto = true;
    } catch {
      // Fallback gracefully to framed initials
    }
  }
  if (!drewStudentPhoto) {
    const stuInitials = `${report.student.first_name?.[0] || ''}${report.student.last_name?.[0] || ''}`.toUpperCase() || 'ST';
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(14);
    doc.setTextColor(4, 120, 87);
    doc.text(stuInitials, pageW - 71, 69, { align: 'center' });
  }

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(15);
  doc.setTextColor(4, 120, 87);
  doc.text(report.school.name.toUpperCase(), pageW / 2, 50, { align: 'center' });
  doc.setFontSize(9.5);
  doc.setTextColor(51, 65, 85);
  doc.text(report.school.district.toUpperCase(), pageW / 2, 65, { align: 'center' });
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8.5);
  doc.text(`${report.school.phone} · ${report.school.email}`, pageW / 2, 78, { align: 'center' });
  if (report.school.motto) {
    doc.setFont('helvetica', 'italic');
    doc.setFontSize(8);
    doc.setTextColor(4, 120, 87);
    doc.text(`"${report.school.motto}"`, pageW / 2, 92, { align: 'center' });
  }

  // Emerald banner
  doc.setFillColor(4, 120, 87);
  doc.roundedRect(36, 110, pageW - 72, 22, 3, 3, 'F');
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(10);
  doc.setTextColor(255, 255, 255);
  doc.text('TERMINAL REPORT SHEET', pageW / 2, 125, { align: 'center' });

  // Metadata
  doc.setTextColor(15, 23, 42);
  doc.setFontSize(9.5);
  doc.text(`NAME: ${report.student.last_name} ${report.student.first_name}`, 40, 152);
  doc.text(`BASIC: ${report.student.grade_level}${report.student.section}`, 40, 170);
  doc.text(`YEAR: ${report.school.academic_year}`, 210, 170);
  doc.text(`TERM: ${report.term}`, 390, 170);
  doc.text(`POSITION: ${report.position}`, 40, 188);
  doc.text(`TOTAL MARKS: ${report.totalMarks.toFixed(1)}`, 210, 188);
  doc.text(`ROLL NO: ${report.student.roll_no || 1}`, 390, 188);
  doc.text(`REOPENING: ${report.school.reopening_date || 'Next Term'}`, 40, 206);

  autoTable(doc, {
    startY: 222,
    margin: { left: 36, right: 36 },
    head: [['SUBJECT', 'CLASS (30%)', 'EXAMS (70%)', 'TOTAL (100%)', 'GRADE', 'POSITION', 'REMARKS']],
    body: report.subjects.map((sub) => [
      sub.subject,
      sub.class_score.toFixed(1),
      sub.exam_score.toFixed(1),
      sub.total_score.toFixed(1),
      sub.letter_grade || '—',
      sub.position,
      sub.remarks,
    ]),
    styles: { fontSize: 8.5, cellPadding: 5.5 },
    headStyles: { fillColor: [4, 120, 87], textColor: 255 },
    columnStyles: {
      1: { halign: 'right' },
      2: { halign: 'right' },
      3: { halign: 'right', fontStyle: 'bold' },
      4: { halign: 'center' },
      5: { halign: 'center' },
    },
  });

  const finalY = (doc as unknown as { lastAutoTable?: { finalY: number } }).lastAutoTable?.finalY || 460;
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(9.5);
  doc.setTextColor(15, 23, 42);
  doc.text(
    `ATTENDANCE: ${report.attendance.attended}    OUT OF: ${report.attendance.outOf}    PROMOTED TO: ${report.meta.promoted_to || '—'}`,
    40,
    finalY + 24
  );
  doc.text(`CONDUCT: ${report.meta.conduct}`, 40, finalY + 42);
  doc.text(`ATTITUDE: ${report.meta.attitude}`, 40, finalY + 58);
  doc.text(`INTEREST: ${report.meta.interest}`, 40, finalY + 74);
  doc.text(`CLASS TEACHER'S REMARKS: ${report.meta.teacher_remarks}`, 40, finalY + 90);

  // Signature Boxes
  const sigY = finalY + 106;
  const { headmaster, secondary } = resolveEffectiveSignatoryPair(report.school, 'academic_reports');
  const ctSigUrl = secondary?.signatureUrl || report.school.class_teacher_signature_url;
  const htSigUrl = headmaster.signatureUrl || report.school.head_teacher_signature_url;

  doc.setDrawColor(203, 213, 225);
  doc.rect(40, sigY, 220, 42);
  doc.rect(pageW - 260, sigY, 220, 42);
  if (ctSigUrl?.startsWith('data:image/')) {
    try {
      const fmt = ctSigUrl.includes('image/png') ? 'PNG' : 'JPEG';
      doc.addImage(ctSigUrl, fmt, 95, sigY + 4, 110, 34);
    } catch {
      // ignore invalid image
    }
  }
  if (htSigUrl?.startsWith('data:image/')) {
    try {
      const fmt = htSigUrl.includes('image/png') ? 'PNG' : 'JPEG';
      doc.addImage(htSigUrl, fmt, pageW - 205, sigY + 4, 110, 34);
    } catch {
      // ignore invalid image
    }
  }
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8);
  doc.setTextColor(51, 65, 85);
  doc.text((secondary?.roleLabel || 'CLASS TEACHER SIGNATURE').toUpperCase(), 150, sigY + 54, { align: 'center' });
  doc.text((headmaster.roleLabel || 'HEAD TEACHER SIGNATURE').toUpperCase(), pageW - 150, sigY + 54, { align: 'center' });
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(7);
  doc.setTextColor(100, 116, 139);
  if (secondary?.name) doc.text(secondary.name, 150, sigY + 63, { align: 'center' });
  if (headmaster.name) doc.text(headmaster.name, pageW - 150, sigY + 63, { align: 'center' });

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(7.5);
  doc.setTextColor(100, 116, 139);
  const scaleText = scale.map((b) => `${b.min_score}-${b.max_score} (${b.grade}) ${b.remark}`).join('  |  ');
  const wrappedScale = doc.splitTextToSize(`GRADING SCALE: ${scaleText}`, pageW - 80);
  doc.text(wrappedScale, 40, sigY + 76);
}

export async function appendTerminalReportToDocAsync(doc: jsPDF, report: TerminalReportData) {
  const { headmaster, secondary } = resolveEffectiveSignatoryPair(report.school, 'academic_reports');
  const rawCtSig = secondary?.signatureUrl || report.school.class_teacher_signature_url;
  const rawHtSig = headmaster.signatureUrl || report.school.head_teacher_signature_url;
  const [logoImg, photoImg, ctSigImg, htSigImg] = await Promise.all([
    resolveImageForPdf(report.school.crest_url || report.school.logo_url),
    resolveImageForPdf(report.student.photo_url),
    resolveImageForPdf(rawCtSig),
    resolveImageForPdf(rawHtSig),
  ]);
  const hydrated: TerminalReportData = {
    ...report,
    school: {
      ...report.school,
      logo_url: logoImg?.dataUrl || report.school.logo_url,
      crest_url: logoImg?.dataUrl || report.school.crest_url,
      class_teacher_signature_url: ctSigImg?.dataUrl || rawCtSig,
      head_teacher_signature_url: htSigImg?.dataUrl || rawHtSig,
      resolved_signatories: report.school.resolved_signatories
        ? {
            ...report.school.resolved_signatories,
            academic_reports: {
              category: 'academic_reports',
              headmaster: {
                ...headmaster,
                signatureUrl: htSigImg?.dataUrl || headmaster.signatureUrl,
              },
              secondary: secondary
                ? {
                    ...secondary,
                    signatureUrl: ctSigImg?.dataUrl || secondary.signatureUrl,
                  }
                : null,
            },
          }
        : undefined,
    },
    student: {
      ...report.student,
      photo_url: photoImg?.dataUrl || report.student.photo_url,
    },
  };
  appendTerminalReportToDoc(doc, hydrated);
}

interface TerminalReportViewProps {
  initialStudentId?: number | null;
  initialTerm?: string;
  readOnly?: boolean;
  lockedStudentId?: number | null;
  linkedStudentIds?: number[];
  canEditMeta?: boolean;
  canExport?: boolean;
  canPrint?: boolean;
}

export function TerminalReportView({
  initialStudentId,
  initialTerm,
  readOnly = false,
  lockedStudentId = null,
  linkedStudentIds = [],
  canEditMeta,
  canExport = true,
  canPrint = true,
}: TerminalReportViewProps) {
  const allowEditMeta = canEditMeta ?? !readOnly;
  const [students, setStudents] = useState<Student[]>([]);
  const [studentId, setStudentId] = useState<number>(
    initialStudentId || lockedStudentId || linkedStudentIds[0] || 0
  );
  const [term, setTerm] = useState<string>(initialTerm || 'Term 2');
  const [report, setReport] = useState<TerminalReportData | null>(null);
  const [loading, setLoading] = useState(true);
  const [bulkDownloading, setBulkDownloading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const [metaModalOpen, setMetaModalOpen] = useState(false);
  const [metaForm, setMetaForm] = useState({
    conduct: 'Respectful',
    attitude: 'Hardworking',
    interest: 'Reading',
    teacher_remarks: '',
    promoted_to: '',
  });
  const [savingMeta, setSavingMeta] = useState(false);
  const [savedToast, setSavedToast] = useState(false);

  const [aiGenerating, setAiGenerating] = useState(false);
  const [aiTone, setAiTone] = useState<'encouraging' | 'excellence' | 'constructive' | 'holistic'>('encouraging');
  const [aiResult, setAiResult] = useState<ReportCardAiResult | null>(null);

  const handleGenerateAiComments = useCallback(
    async (targetTone?: 'encouraging' | 'excellence' | 'constructive' | 'holistic') => {
      if (!report) return;
      const toneToUse = targetTone || aiTone;
      setAiGenerating(true);
      try {
        const avgScore = report.subjects.length > 0
          ? report.subjects.reduce((acc, s) => acc + (s.total_score || 0), 0) / report.subjects.length
          : 0;
        const attendanceRate = report.attendance && report.attendance.outOf > 0
          ? Math.round((report.attendance.attended / report.attendance.outOf) * 100)
          : undefined;
        const res = await api.generateAiReportComments({
          student_name: `${report.student.first_name} ${report.student.last_name}`,
          grade_level: report.student.grade_level,
          term,
          average_score: avgScore,
          class_rank: report.position ? `${report.position} of ${report.classSize}` : undefined,
          attendance_rate: attendanceRate,
          conduct: metaForm.conduct,
          attitude: metaForm.attitude,
          interest: metaForm.interest,
          tone: toneToUse,
          subjects: report.subjects.map((s) => ({
            title: s.subject,
            score: s.total_score,
            grade: s.letter_grade || 'B',
          })),
        });
        setAiResult(res);
        setMetaForm((prev) => ({
          ...prev,
          teacher_remarks: res.teacher_remarks || prev.teacher_remarks,
          conduct: res.conduct_recommendation || prev.conduct,
        }));
      } catch (err) {
        console.error('Failed to generate AI report comments:', err);
      } finally {
        setAiGenerating(false);
      }
    },
    [aiTone, metaForm.attitude, metaForm.conduct, metaForm.interest, report, term]
  );

  useEffect(() => {
    api
      .getStudents()
      .then((list) => {
        setStudents(list);
        if (initialStudentId && list.some((s) => s.id === initialStudentId)) {
          setStudentId(initialStudentId);
        } else if (list.length === 1) {
          setStudentId(list[0].id);
        } else if (lockedStudentId && list.some((s) => s.id === lockedStudentId) && !studentId) {
          setStudentId(lockedStudentId);
        } else if (list.length > 0 && (!studentId || !list.some((s) => s.id === studentId))) {
          setStudentId(list[0].id);
        } else if (list.length === 0) {
          setLoading(false);
        }
      })
      .catch((err: unknown) => {
        setError(err instanceof Error ? err.message : 'Unable to load student list');
        setLoading(false);
      });
  }, [initialStudentId, lockedStudentId, studentId]);

  const loadReport = useCallback(async () => {
    if (!studentId) return;
    setLoading(true);
    setError(null);
    try {
      const data = await api.getTerminalReport(studentId, term);
      setReport(data);
      setMetaForm({
        conduct: data.meta.conduct || 'Respectful',
        attitude: data.meta.attitude || 'Hardworking',
        interest: data.meta.interest || 'Reading',
        teacher_remarks: data.meta.teacher_remarks || '',
        promoted_to: data.meta.promoted_to || '',
      });
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Unable to generate terminal report');
    } finally {
      setLoading(false);
    }
  }, [studentId, term]);

  useEffect(() => {
    loadReport();
  }, [loadReport]);

  async function handleSaveMeta(e: React.FormEvent) {
    e.preventDefault();
    if (!report) return;
    setSavingMeta(true);
    try {
      await api.updateTerminalReportMeta({
        student_id: report.student.id,
        term,
        ...metaForm,
      });
      setMetaModalOpen(false);
      setSavedToast(true);
      setTimeout(() => setSavedToast(false), 2500);
      await loadReport();
    } finally {
      setSavingMeta(false);
    }
  }

  function handlePrint() {
    if (!report) return;
    const scale = report.gradingScale && report.gradingScale.length > 0 ? report.gradingScale : DEFAULT_GRADING_SCALE;
    const iframe = document.createElement('iframe');
    iframe.style.position = 'fixed';
    iframe.style.right = '0';
    iframe.style.bottom = '0';
    iframe.style.width = '0';
    iframe.style.height = '0';
    iframe.style.border = '0';
    document.body.appendChild(iframe);

    const esc = (s: string) =>
      String(s || '')
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;');

    const rowsHtml = report.subjects
      .map(
        (sub) => `
      <tr>
        <td style="color:#047857;font-weight:600;padding:7px 10px;border-bottom:1px solid #e2e8f0;">${esc(sub.subject)}</td>
        <td style="text-align:right;font-family:monospace;padding:7px 10px;border-bottom:1px solid #e2e8f0;">${sub.class_score.toFixed(1)}</td>
        <td style="text-align:right;font-family:monospace;padding:7px 10px;border-bottom:1px solid #e2e8f0;">${sub.exam_score.toFixed(1)}</td>
        <td style="text-align:right;font-family:monospace;font-weight:700;color:#047857;padding:7px 10px;border-bottom:1px solid #e2e8f0;">${sub.total_score.toFixed(1)}</td>
        <td style="text-align:center;font-family:monospace;font-weight:600;padding:7px 10px;border-bottom:1px solid #e2e8f0;">${esc(sub.letter_grade || '—')}</td>
        <td style="text-align:center;font-family:monospace;font-weight:600;padding:7px 10px;border-bottom:1px solid #e2e8f0;">${esc(sub.position)}</td>
        <td style="padding:7px 10px;border-bottom:1px solid #e2e8f0;">${esc(sub.remarks)}</td>
      </tr>
    `
      )
      .join('');

    const logoBlock = report.school.logo_url
      ? `<img src="${esc(report.school.logo_url)}" style="width:52px;height:52px;object-fit:contain;border-radius:50%;background:#fff;border:1px solid #047857;" />`
      : `<div style="width:52px;height:52px;border:2px solid #047857;border-radius:50%;display:flex;align-items:center;justify-content:center;font-weight:700;color:#047857;background:#fff;">${esc(report.school.name.slice(0, 3).toUpperCase())}</div>`;

    const photoBlock = report.student.photo_url
      ? `<img src="${esc(report.student.photo_url)}" style="width:52px;height:52px;object-fit:cover;border-radius:4px;border:1px solid #047857;" />`
      : `<div style="width:52px;height:52px;border:1px solid #047857;border-radius:4px;display:flex;align-items:center;justify-content:center;font-weight:700;background:#fff;color:#047857;">${esc(report.student.first_name[0] || '')}${esc(report.student.last_name[0] || '')}</div>`;

    const resolvedPair = resolveEffectiveSignatoryPair(report.school, 'academic_reports');
    const resolvedCtSigUrl = resolvedPair.secondary?.signatureUrl || report.school.class_teacher_signature_url;
    const resolvedHtSigUrl = resolvedPair.headmaster.signatureUrl || report.school.head_teacher_signature_url;

    const ctSig = resolvedCtSigUrl
      ? `<img src="${esc(resolvedCtSigUrl)}" style="max-height:42px;object-fit:contain;margin:0 auto 4px;" />`
      : `<div style="height:38px;"></div>`;

    const htSig = resolvedHtSigUrl
      ? `<img src="${esc(resolvedHtSigUrl)}" style="max-height:42px;object-fit:contain;margin:0 auto 4px;" />`
      : `<div style="height:38px;"></div>`;

    const scaleItems = scale
      .map((b) => `<span><strong>${b.min_score}-${b.max_score}</strong> (${esc(b.grade)}) ${esc(b.remark)}</span>`)
      .join(' &nbsp;·&nbsp; ');

    const html = `
      <!doctype html>
      <html>
        <head>
          <title>Terminal Report — ${esc(report.student.first_name)} ${esc(report.student.last_name)}</title>
          <style>
            @page { size: A4 portrait; margin: 12mm; }
            body { font-family: system-ui, -apple-system, sans-serif; color: #0f172a; margin: 0; font-size: 12px; }
            .banner { background: #eef7f4; padding: 14px 18px; display: flex; justify-content: space-between; align-items: center; border-radius: 6px; }
            .strip { background: #047857; color: #fff; text-align: center; padding: 6px; font-weight: 700; letter-spacing: 0.18em; font-size: 12px; margin: 10px 0; border-radius: 4px; }
            .meta-grid { width: 100%; border-collapse: collapse; margin-bottom: 12px; font-size: 11px; }
            .meta-grid td { padding: 4px 6px; border-bottom: 1px solid #cbd5e1; }
            .marks-table { width: 100%; border-collapse: collapse; font-size: 11px; }
            .marks-table th { background: #047857; color: #fff; padding: 7px 10px; text-align: left; font-size: 10px; }
          </style>
        </head>
        <body>
          <div class="banner">
            ${logoBlock}
            <div style="text-align:center;">
              <div style="font-size:17px;font-weight:800;color:#047857;text-transform:uppercase;">${esc(report.school.name)}</div>
              <div style="font-size:11px;font-weight:700;color:#334155;">${esc(report.school.district)}</div>
              <div style="font-size:10px;color:#64748b;">${esc(report.school.phone)}</div>
              ${report.school.motto ? `<div style="font-size:10px;font-style:italic;color:#047857;margin-top:2px;">"${esc(report.school.motto)}"</div>` : ''}
            </div>
            ${photoBlock}
          </div>
          <div class="strip">TERMINAL REPORT SHEET</div>
          <table class="meta-grid">
            <tr>
              <td><strong>NAME:</strong></td>
              <td colspan="3" style="color:#047857;font-weight:700;font-size:13px;">${esc(report.student.last_name)} ${esc(report.student.first_name)}</td>
              <td><strong>YEAR:</strong></td>
              <td>${esc(report.school.academic_year)}</td>
              <td><strong>TERM:</strong></td>
              <td>${esc(report.term.replace('Term ', ''))}</td>
            </tr>
            <tr>
              <td><strong>CLASS/BASIC:</strong></td>
              <td>${esc(report.student.grade_level)}${esc(report.student.section)}</td>
              <td><strong>POSITION:</strong></td>
              <td>${esc(report.position)}</td>
              <td><strong>TOTAL MARKS:</strong></td>
              <td>${report.totalMarks.toFixed(1)}</td>
              <td><strong>ROLL NO:</strong></td>
              <td>${report.student.roll_no || 1}</td>
            </tr>
            <tr>
              <td><strong>REOPENING:</strong></td>
              <td colspan="7">${esc(report.school.reopening_date || 'Next Term')}</td>
            </tr>
          </table>
          <table class="marks-table">
            <thead>
              <tr>
                <th>SUBJECT</th>
                <th style="text-align:right;">CLASS<br/>30.0%</th>
                <th style="text-align:right;">EXAMS<br/>70.0%</th>
                <th style="text-align:right;">TOTAL<br/>100%</th>
                <th style="text-align:center;">GRADE</th>
                <th style="text-align:center;">POSITION</th>
                <th>REMARKS</th>
              </tr>
            </thead>
            <tbody>${rowsHtml}</tbody>
          </table>
          <div style="margin-top:14px;font-size:11px;line-height:1.8;">
            <div><strong>ATTENDANCE:</strong> ${report.attendance.attended} &nbsp;&nbsp; <strong>OUT OF:</strong> ${report.attendance.outOf} &nbsp;&nbsp; <strong>PROMOTED TO:</strong> ${esc(report.meta.promoted_to || '—')}</div>
            <div><strong>CONDUCT:</strong> ${esc(report.meta.conduct)}</div>
            <div><strong>ATTITUDE:</strong> ${esc(report.meta.attitude)}</div>
            <div><strong>INTEREST:</strong> ${esc(report.meta.interest)}</div>
            <div><strong>CLASS TEACHER'S REMARKS:</strong> ${esc(report.meta.teacher_remarks)}</div>
          </div>
          <div style="margin-top:18px;display:flex;justify-content:space-between;gap:24px;">
            <div style="flex:1;text-align:center;">${ctSig}<div style="border-top:1px dashed #94a3b8;padding-top:5px;font-size:10px;font-weight:700;">CLASS TEACHER SIGNATURE</div></div>
            <div style="flex:1;text-align:center;">${htSig}<div style="border-top:1px dashed #94a3b8;padding-top:5px;font-size:10px;font-weight:700;">HEAD TEACHER SIGNATURE</div></div>
          </div>
          <div style="margin-top:14px;border-top:1px solid #cbd5e1;padding-top:8px;font-size:10px;color:#475569;">
            <strong>GRADING SCALE:</strong> ${scaleItems}
          </div>
        </body>
      </html>
    `;

    const doc = iframe.contentDocument || iframe.contentWindow?.document;
    if (doc) {
      doc.open();
      doc.write(html);
      doc.close();
      setTimeout(() => {
        iframe.contentWindow?.focus();
        iframe.contentWindow?.print();
        setTimeout(() => document.body.removeChild(iframe), 1000);
      }, 200);
    }
  }

  async function handleDownloadPdf() {
    if (!report) return;
    const doc = new jsPDF({ orientation: 'portrait', unit: 'pt', format: 'a4' });
    await appendTerminalReportToDocAsync(doc, report);
    drawSchoolPdfFooter(doc, report.school, `${report.student.student_code}-${term.replace(/\s+/g, '')}`);
    doc.save(`${report.student.student_code}_${term.replace(/\s+/g, '_')}_terminal_report.pdf`);
  }

  async function handleDownloadBulkClassPdf() {
    if (!report) return;
    setBulkDownloading(true);
    setError(null);
    try {
      const bulk = await api.getBulkTerminalReports(report.student.grade_level, term);
      if (!bulk.reports || bulk.reports.length === 0) {
        setError(`No student reports found for ${report.student.grade_level}.`);
        return;
      }
      const doc = new jsPDF({ orientation: 'portrait', unit: 'pt', format: 'a4' });
      for (let idx = 0; idx < bulk.reports.length; idx++) {
        if (idx > 0) doc.addPage();
        await appendTerminalReportToDocAsync(doc, bulk.reports[idx]);
      }
      drawSchoolPdfFooter(doc, report.school, `${report.student.grade_level}-${term.replace(/\s+/g, '')}`);
      doc.save(
        `${report.student.grade_level.replace(/\s+/g, '_')}_${term.replace(/\s+/g, '_')}_class_reports.pdf`
      );
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Unable to generate bulk class report cards PDF.');
    } finally {
      setBulkDownloading(false);
    }
  }

  const termNumber = term.replace('Term ', '');
  const activeScale =
    report?.gradingScale && report.gradingScale.length > 0 ? report.gradingScale : DEFAULT_GRADING_SCALE;

  return (
    <div className="space-y-5">
      {/* Control Toolbar */}
      <div className="bg-white border border-slate-200 rounded-lg p-4 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div className="flex flex-wrap items-center gap-3">
          {(!readOnly || students.length > 1) && (
            <select
              value={studentId}
              onChange={(e) => setStudentId(Number(e.target.value))}
              className="px-3 py-2 text-sm bg-white border border-slate-200 rounded-lg text-slate-900 focus:outline-none focus:ring-2 focus:ring-[#047857]"
            >
              {students.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.student_code} — {s.last_name} {s.first_name} ({s.grade_level}{s.section})
                </option>
              ))}
            </select>
          )}

          <select
            value={term}
            onChange={(e) => setTerm(e.target.value)}
            className="px-3 py-2 text-sm bg-white border border-slate-200 rounded-lg text-slate-900 focus:outline-none focus:ring-2 focus:ring-[#047857]"
          >
            <option value="Term 1">Term 1</option>
            <option value="Term 2">Term 2</option>
            <option value="Term 3">Term 3</option>
          </select>

          {savedToast && (
            <span className="inline-flex items-center gap-1 text-xs font-medium text-[#047857]">
              <Check className="w-3.5 h-3.5" />
              <span>Remarks updated</span>
            </span>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {allowEditMeta && report && (
            <>
              <button
                type="button"
                onClick={() => {
                  setMetaModalOpen(true);
                  if (!metaForm.teacher_remarks) {
                    handleGenerateAiComments();
                  }
                }}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-emerald-800 bg-emerald-50 border border-emerald-200 hover:bg-emerald-100 rounded-lg whitespace-nowrap shrink-0 transition-colors shadow-xs"
              >
                <Sparkles className="w-3.5 h-3.5 text-emerald-600" />
                <span>AI Draft Remarks</span>
              </button>
              <button
                type="button"
                onClick={() => setMetaModalOpen(true)}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-200 hover:bg-slate-50 rounded-lg whitespace-nowrap shrink-0"
              >
                <Pencil className="w-3.5 h-3.5" />
                <span>Edit Conduct &amp; Remarks</span>
              </button>
            </>
          )}
          {!readOnly && canExport && report && (
            <button
              type="button"
              onClick={handleDownloadBulkClassPdf}
              disabled={bulkDownloading}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-200 hover:bg-slate-50 rounded-lg whitespace-nowrap shrink-0 disabled:opacity-50"
            >
              <Files className="w-4 h-4 text-[#047857]" />
              <span>
                {bulkDownloading
                  ? 'Building Class PDF...'
                  : `Bulk ${report.student.grade_level} PDF`}
              </span>
            </button>
          )}
          {canExport && (
            <button
              type="button"
              onClick={handleDownloadPdf}
              disabled={!report}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-200 hover:bg-slate-50 rounded-lg whitespace-nowrap shrink-0 disabled:opacity-50"
            >
              <Download className="w-4 h-4" />
              <span>Download PDF</span>
            </button>
          )}
          {canPrint && (
            <button
              type="button"
              onClick={handlePrint}
              disabled={!report}
              className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-[#047857] hover:bg-[#065f46] rounded-lg whitespace-nowrap shrink-0 disabled:opacity-50"
            >
              <Printer className="w-4 h-4" />
              <span>Print Report Sheet</span>
            </button>
          )}
        </div>
      </div>

      {error && (
        <div className="bg-red-50 border border-red-200 text-red-800 text-sm px-4 py-3 rounded-lg">
          {error}
        </div>
      )}

      {loading ? (
        <div className="bg-white border border-slate-200 rounded-lg p-12 text-center text-sm text-slate-500">
          Generating Terminal Report Sheet...
        </div>
      ) : !report ? (
        <div className="bg-white border border-slate-200 rounded-lg p-12 text-center text-sm text-slate-500">
          Select a student to preview their Terminal Report Sheet.
        </div>
      ) : (
        /* Printable / Image 1 Terminal Report Sheet */
        <div className="max-w-4xl mx-auto bg-white border border-slate-200 rounded-lg shadow-xs p-6 sm:p-8 space-y-5">
          {/* Soft Mint Header Banner */}
          <div className="bg-[#eef7f4] rounded-lg px-5 py-4 flex items-center justify-between gap-4 border border-emerald-100">
            {/* School Crest */}
            <div className="w-16 h-16 rounded-full bg-white border-2 border-[#047857] overflow-hidden flex flex-col items-center justify-center shrink-0">
              {report.school.logo_url ? (
                <img
                  src={report.school.logo_url}
                  alt={`${report.school.name} crest`}
                  className="w-full h-full object-contain p-1"
                />
              ) : (
                <svg viewBox="0 0 40 40" className="w-9 h-9 text-[#047857]" fill="none" stroke="currentColor" strokeWidth="1.8">
                  <circle cx="20" cy="20" r="16" />
                  <path d="M12 24l8-11 8 11H12z" />
                  <path d="M20 9v15" />
                </svg>
              )}
            </div>

            <div className="text-center min-w-0">
              <h2 className="font-display text-lg sm:text-xl font-bold text-[#047857] uppercase tracking-wide">
                {report.school.name}
              </h2>
              <p className="text-xs font-bold text-slate-700 uppercase tracking-wider mt-0.5">
                {report.school.district}
              </p>
              <p className="text-xs text-slate-500 font-mono mt-0.5">
                {report.school.district.split(' ')[0]} | {report.school.phone}
              </p>
              {report.school.motto && (
                <p className="text-[11px] italic text-[#047857] mt-0.5">
                  &ldquo;{report.school.motto}&rdquo;
                </p>
              )}
            </div>

            {/* Student Photo / Portrait Box */}
            <div className="w-16 h-16 rounded-md bg-white border border-slate-200 overflow-hidden flex items-center justify-center shrink-0">
              {report.student.photo_url ? (
                <img
                  src={
                    !report.student.photo_url.startsWith('data:') &&
                    !report.student.photo_url.startsWith('http') &&
                    !report.student.photo_url.startsWith('/')
                      ? `/${report.student.photo_url}`
                      : report.student.photo_url
                  }
                  alt={`${report.student.first_name} ${report.student.last_name}`}
                  referrerPolicy="no-referrer"
                  className="w-full h-full object-cover"
                  onError={(e) => {
                    e.currentTarget.style.display = 'none';
                    const sibling = e.currentTarget.nextElementSibling as HTMLElement | null;
                    if (sibling) sibling.style.display = 'flex';
                  }}
                />
              ) : null}
              <span
                className="font-display font-bold text-lg text-[#047857] items-center justify-center w-full h-full"
                style={{ display: report.student.photo_url ? 'none' : 'flex' }}
              >
                {report.student.first_name[0]}
                {report.student.last_name[0]}
              </span>
            </div>
          </div>

          {/* Solid Emerald Title Strip */}
          <div className="bg-[#047857] text-white text-center py-2 rounded font-display font-semibold tracking-[0.2em] text-xs sm:text-sm">
            TERMINAL REPORT SHEET
          </div>

          {/* Student Metadata Grid */}
          <div className="text-xs sm:text-sm space-y-2.5 px-1">
            <div className="grid grid-cols-12 border-b border-slate-200 pb-2 items-baseline">
              <span className="col-span-3 sm:col-span-2 font-semibold text-slate-600 uppercase text-[11px]">
                NAME:
              </span>
              <span className="col-span-9 sm:col-span-10 font-display font-bold text-base text-[#047857]">
                {report.student.last_name} {report.student.first_name}
              </span>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-6 gap-3 border-b border-slate-200 pb-2 items-baseline">
              <div>
                <span className="text-[11px] font-semibold text-slate-500 uppercase mr-2">BASIC:</span>
                <span className="font-semibold text-slate-900">
                  {report.student.grade_level.replace('Basic ', '')}{report.student.section}
                </span>
              </div>
              <div className="sm:col-span-2">
                <span className="text-[11px] font-semibold text-slate-500 uppercase mr-2">YEAR:</span>
                <span className="font-mono font-semibold text-slate-900">{report.school.academic_year}</span>
              </div>
              <div className="sm:col-span-3">
                <span className="text-[11px] font-semibold text-slate-500 uppercase mr-2">TERM:</span>
                <span className="font-mono font-semibold text-slate-900">{termNumber}</span>
              </div>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-6 gap-3 border-b border-slate-200 pb-2 items-baseline">
              <div>
                <span className="text-[11px] font-semibold text-slate-500 uppercase mr-2">POSITION:</span>
                <span className="font-mono font-semibold text-slate-900">{report.position}</span>
              </div>
              <div className="sm:col-span-2">
                <span className="text-[11px] font-semibold text-slate-500 uppercase mr-2">TOTAL MARKS:</span>
                <span className="font-mono font-semibold text-slate-900 tabular-nums">
                  {report.totalMarks.toFixed(1)}
                </span>
              </div>
              <div className="sm:col-span-3">
                <span className="text-[11px] font-semibold text-slate-500 uppercase mr-2">ROLL NO:</span>
                <span className="font-mono font-semibold text-slate-900">{report.student.roll_no || 1}</span>
              </div>
            </div>

            <div className="grid grid-cols-12 border-b border-slate-200 pb-2 items-baseline">
              <span className="col-span-4 sm:col-span-2 font-semibold text-slate-600 uppercase text-[11px]">
                REOPENING:
              </span>
              <span className="col-span-8 sm:col-span-10 font-medium text-slate-900">
                {report.school.reopening_date || 'Tuesday, 21st April, 2026'}
              </span>
            </div>
          </div>

          {/* 30/70 Subject Table */}
          <div className="overflow-x-auto border border-slate-200 rounded-md">
            <table className="w-full text-left border-collapse text-xs sm:text-sm">
              <thead>
                <tr className="bg-[#047857] text-white text-[11px] font-semibold">
                  <th className="py-2.5 px-3.5">SUBJECT</th>
                  <th className="py-2.5 px-3 text-right">
                    CLASS SCORE
                    <span className="block font-mono text-[10px] font-normal text-emerald-100">30.0%</span>
                  </th>
                  <th className="py-2.5 px-3 text-right">
                    EXAMS
                    <span className="block font-mono text-[10px] font-normal text-emerald-100">70.0%</span>
                  </th>
                  <th className="py-2.5 px-3 text-right">
                    TOTAL SCORE
                    <span className="block font-mono text-[10px] font-normal text-emerald-100">100%</span>
                  </th>
                  <th className="py-2.5 px-3 text-center">GRADE</th>
                  <th className="py-2.5 px-3 text-center">POSITION</th>
                  <th className="py-2.5 px-3.5">REMARKS</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200">
                {report.subjects.length === 0 ? (
                  <tr>
                    <td colSpan={7} className="py-8 text-center text-xs text-slate-500">
                      No subject marks entered for {term} yet. Use Marks Entry to record 30/70 scores.
                    </td>
                  </tr>
                ) : (
                  report.subjects.map((sub) => (
                    <tr key={sub.course_id} className="hover:bg-slate-50">
                      <td className="py-2.5 px-3.5 font-semibold text-[#047857]">{sub.subject}</td>
                      <td className="py-2.5 px-3 text-right font-mono tabular-nums text-slate-800">
                        {sub.class_score.toFixed(1)}
                      </td>
                      <td className="py-2.5 px-3 text-right font-mono tabular-nums text-slate-800">
                        {sub.exam_score.toFixed(1)}
                      </td>
                      <td className="py-2.5 px-3 text-right font-mono font-bold tabular-nums text-[#047857]">
                        {sub.total_score.toFixed(1)}
                      </td>
                      <td className="py-2.5 px-3 text-center font-mono font-semibold text-slate-800">
                        {sub.letter_grade || '—'}
                      </td>
                      <td className="py-2.5 px-3 text-center font-mono font-semibold text-slate-800">
                        {sub.position}
                      </td>
                      <td className="py-2.5 px-3.5 text-slate-700 font-medium">{sub.remarks}</td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>

          {/* Attendance, Conduct & Remarks */}
          <div className="space-y-2.5 text-xs sm:text-sm pt-2">
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 border-b border-slate-200 pb-2">
              <div>
                <span className="font-semibold text-slate-600 uppercase text-[11px] mr-2">ATTENDANCE:</span>
                <span className="font-mono font-semibold text-slate-900">{report.attendance.attended}</span>
              </div>
              <div>
                <span className="font-semibold text-slate-600 uppercase text-[11px] mr-2">OUT OF:</span>
                <span className="font-mono font-semibold text-slate-900">{report.attendance.outOf}</span>
              </div>
              <div>
                <span className="font-semibold text-slate-600 uppercase text-[11px] mr-2">PROMOTED TO:</span>
                <span className="font-semibold text-slate-900">{report.meta.promoted_to || '—'}</span>
              </div>
            </div>

            <div className="border-b border-slate-200 pb-1.5">
              <span className="font-semibold text-slate-600 uppercase text-[11px] mr-2">CONDUCT:</span>
              <span className="font-semibold text-slate-900">{report.meta.conduct}</span>
            </div>
            <div className="border-b border-slate-200 pb-1.5">
              <span className="font-semibold text-slate-600 uppercase text-[11px] mr-2">ATTITUDE:</span>
              <span className="font-semibold text-slate-900">{report.meta.attitude}</span>
            </div>
            <div className="border-b border-slate-200 pb-1.5">
              <span className="font-semibold text-slate-600 uppercase text-[11px] mr-2">INTEREST:</span>
              <span className="font-semibold text-slate-900">{report.meta.interest}</span>
            </div>
            <div className="border-b border-slate-200 pb-1.5">
              <span className="font-semibold text-slate-600 uppercase text-[11px] mr-2">
                CLASS TEACHER&apos;S REMARKS:
              </span>
              <span className="font-semibold text-slate-900">{report.meta.teacher_remarks}</span>
            </div>
          </div>

          {/* Signature Boxes */}
          {(() => {
            const pair = resolveEffectiveSignatoryPair(report.school, 'academic_reports');
            const ctUrl = pair.secondary?.signatureUrl || report.school.class_teacher_signature_url;
            const htUrl = pair.headmaster.signatureUrl || report.school.head_teacher_signature_url;
            return (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-6 pt-4">
                <div className="text-center">
                  <div className="h-14 border border-slate-300 bg-[#f8fafc] rounded flex items-center justify-center font-display italic text-slate-500 text-sm overflow-hidden px-2">
                    {ctUrl ? (
                      <img
                        src={ctUrl}
                        alt="Class Teacher Signature"
                        className="max-h-12 object-contain"
                      />
                    ) : (
                      pair.secondary?.name || 'Class Teacher Verified'
                    )}
                  </div>
                  <p className="mt-1.5 text-[11px] font-bold uppercase tracking-wider text-slate-700">
                    {(pair.secondary?.roleLabel || 'CLASS TEACHER SIGNATURE').toUpperCase()}
                  </p>
                  {pair.secondary?.name && (
                    <p className="text-[11px] text-slate-500">{pair.secondary.name}</p>
                  )}
                </div>
                <div className="text-center">
                  <div className="h-14 border border-slate-300 bg-[#f8fafc] rounded flex items-center justify-center font-display italic text-slate-500 text-sm overflow-hidden px-2">
                    {htUrl ? (
                      <img
                        src={htUrl}
                        alt="Head Teacher Signature"
                        className="max-h-12 object-contain"
                      />
                    ) : (
                      pair.headmaster.name || 'Head Teacher Approved'
                    )}
                  </div>
                  <p className="mt-1.5 text-[11px] font-bold uppercase tracking-wider text-slate-700">
                    {(pair.headmaster.roleLabel || 'HEAD TEACHER SIGNATURE').toUpperCase()}
                  </p>
                  {pair.headmaster.name && (
                    <p className="text-[11px] text-slate-500">{pair.headmaster.name}</p>
                  )}
                </div>
              </div>
            );
          })()}

          {/* Dynamic Grading Scale Footer */}
          <div className="border-t border-slate-200 pt-4 text-[11px] text-slate-600">
            <p className="font-bold uppercase tracking-wider text-slate-800 mb-2">GRADING SCALE</p>
            <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-2 font-mono">
              {activeScale.map((b, idx) => (
                <div key={`${b.grade}-${idx}`}>
                  {b.min_score} - {b.max_score} ({b.grade}) ·{' '}
                  <span className="font-sans font-semibold text-slate-800">{b.remark}</span>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* Edit Report Meta Modal with AI Comment Generator */}
      <Modal
        open={metaModalOpen}
        onClose={() => setMetaModalOpen(false)}
        title="Terminal Report Conduct & Teacher Remarks"
        subtitle={report ? `${report.student.first_name} ${report.student.last_name} · ${term} · ${report.student.grade_level}` : ''}
      >
        <form onSubmit={handleSaveMeta} className="space-y-4">
          {/* AI Generator Assistant Panel */}
          {report && (
            <div className="p-3.5 bg-gradient-to-r from-emerald-50/80 via-emerald-50/40 to-white rounded-xl border border-emerald-200/90 shadow-2xs space-y-3">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2">
                  <span className="p-1.5 rounded-lg bg-[#047857] text-white">
                    <Sparkles className="w-4 h-4" />
                  </span>
                  <div>
                    <h4 className="text-xs font-bold text-slate-900 tracking-tight">AI Report Card Comment Generator</h4>
                    <p className="text-[11px] text-slate-500">Drafts personalized remarks calibrated to grades, attendance &amp; conduct.</p>
                  </div>
                </div>
                <div className="flex items-center gap-1.5 text-[11px] font-medium text-emerald-900 bg-white/90 border border-emerald-200 px-2 py-0.5 rounded-md">
                  <span>Avg: {(report.subjects.length > 0 ? report.subjects.reduce((a, s) => a + (s.total_score || 0), 0) / report.subjects.length : 0).toFixed(1)}%</span>
                  {report.position && <span>· #{report.position}</span>}
                </div>
              </div>

              {/* Tone Selection */}
              <div>
                <label className="block text-[11px] font-semibold text-slate-700 uppercase tracking-wider mb-1.5">
                  Tone &amp; Pedagogical Focus
                </label>
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-1.5">
                  {[
                    { id: 'encouraging', label: 'Encouraging & Warm' },
                    { id: 'excellence', label: 'High Academic Merit' },
                    { id: 'constructive', label: 'Constructive Growth' },
                    { id: 'holistic', label: 'Holistic & Creative' },
                  ].map((t) => (
                    <button
                      key={t.id}
                      type="button"
                      onClick={() => {
                        const newTone = t.id as any;
                        setAiTone(newTone);
                        handleGenerateAiComments(newTone);
                      }}
                      className={`px-2.5 py-1.5 text-xs font-medium rounded-lg border text-center transition-all ${
                        aiTone === t.id
                          ? 'bg-[#047857] text-white border-[#047857] shadow-xs'
                          : 'bg-white text-slate-700 border-slate-200 hover:border-emerald-300'
                      }`}
                    >
                      {t.label}
                    </button>
                  ))}
                </div>
              </div>

              <div className="flex items-center justify-between pt-1">
                <button
                  type="button"
                  onClick={() => handleGenerateAiComments()}
                  disabled={aiGenerating}
                  className="inline-flex items-center gap-2 px-3.5 py-1.5 text-xs font-semibold text-white bg-[#047857] hover:bg-[#065f46] rounded-lg shadow-xs transition-colors disabled:opacity-50"
                >
                  <Sparkles className={`w-3.5 h-3.5 ${aiGenerating ? 'animate-spin' : ''}`} />
                  <span>{aiGenerating ? 'Generating Remarks...' : 'Generate New Remarks'}</span>
                </button>

                {aiResult?.key_strengths && aiResult.key_strengths.length > 0 && (
                  <div className="hidden sm:flex items-center gap-1.5">
                    {aiResult.key_strengths.map((ks, i) => (
                      <span key={i} className="text-[10px] font-medium bg-emerald-100 text-emerald-800 px-2 py-0.5 rounded-full">
                        ✓ {ks}
                      </span>
                    ))}
                  </div>
                )}
              </div>

              {aiResult?.headteacher_remarks && (
                <div className="p-2 bg-white/90 border border-emerald-100 rounded-lg text-[11px] text-slate-700">
                  <span className="font-semibold text-emerald-900">Suggested Headmaster Remark: </span>
                  &ldquo;{aiResult.headteacher_remarks}&rdquo;
                </div>
              )}
            </div>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Conduct</label>
              <input
                type="text"
                value={metaForm.conduct}
                onChange={(e) => setMetaForm({ ...metaForm, conduct: e.target.value })}
                className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#047857]"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Attitude</label>
              <input
                type="text"
                value={metaForm.attitude}
                onChange={(e) => setMetaForm({ ...metaForm, attitude: e.target.value })}
                className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#047857]"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Interest</label>
              <input
                type="text"
                value={metaForm.interest}
                onChange={(e) => setMetaForm({ ...metaForm, interest: e.target.value })}
                className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#047857]"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Promoted To (Optional)</label>
              <input
                type="text"
                value={metaForm.promoted_to}
                onChange={(e) => setMetaForm({ ...metaForm, promoted_to: e.target.value })}
                placeholder="e.g. Basic 5"
                className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#047857]"
              />
            </div>
            <div className="sm:col-span-2">
              <div className="flex items-center justify-between mb-1">
                <label className="block text-xs font-medium text-slate-700">Class Teacher&apos;s Remarks</label>
                {report && (
                  <button
                    type="button"
                    onClick={() => handleGenerateAiComments()}
                    disabled={aiGenerating}
                    className="text-[11px] font-semibold text-[#047857] hover:underline inline-flex items-center gap-1"
                  >
                    <Sparkles className="w-3 h-3" />
                    <span>Auto-Draft with AI</span>
                  </button>
                )}
              </div>
              <textarea
                rows={3}
                value={metaForm.teacher_remarks}
                onChange={(e) => setMetaForm({ ...metaForm, teacher_remarks: e.target.value })}
                placeholder="Enter formal teacher remarks or click Auto-Draft with AI above..."
                className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#047857]"
              />
            </div>
          </div>

          <div className="flex justify-end gap-2 pt-3 border-t border-slate-200">
            <button
              type="button"
              onClick={() => setMetaModalOpen(false)}
              className="px-4 py-2 text-xs font-medium text-slate-700 hover:bg-slate-100 rounded-lg"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={savingMeta}
              className="px-4 py-2 text-xs font-semibold text-white bg-[#047857] hover:bg-[#065f46] rounded-lg disabled:opacity-50"
            >
              {savingMeta ? 'Saving...' : 'Save Remarks'}
            </button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
