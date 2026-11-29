import React, { useEffect, useMemo, useState } from 'react';
import QRCode from 'qrcode';
import { Download, Palette, Printer } from 'lucide-react';
import type { School, Student } from '../types';
import {
  downloadIdCardPng,
  IdCardPreviewCard,
  printIdCardsHtml,
  resolveCardDesign,
  studentToCardSubject,
} from './IdCardStudio';
import { Modal } from './Modal';

interface StudentIdCardModalProps {
  student: Student | null;
  school?: School | null;
  schoolName?: string;
  onClose: () => void;
  onOpenDesigner?: () => void;
}

export function StudentIdCardModal({
  student,
  school,
  schoolName = 'Sirbus Northbridge Academy',
  onClose,
  onOpenDesigner,
}: StudentIdCardModalProps) {
  const [qrDataUrl, setQrDataUrl] = useState<string>('');
  const [exporting, setExporting] = useState(false);

  const effectiveSchool = useMemo(
    () => ({
      name: school?.name || schoolName,
      district: school?.district,
      motto: school?.motto,
      phone: school?.phone,
      logo_url: school?.logo_url,
      head_teacher_signature_url: school?.head_teacher_signature_url,
    }),
    [school, schoolName]
  );

  const design = useMemo(() => resolveCardDesign(school), [school]);
  const subject = useMemo(
    () => (student ? studentToCardSubject(student) : null),
    [student]
  );

  useEffect(() => {
    if (!student) {
      setQrDataUrl('');
      return;
    }
    let cancelled = false;
    QRCode.toDataURL(student.student_code, {
      width: 260,
      margin: 1,
      errorCorrectionLevel: 'M',
      color: {
        dark: design.accent_color || '#062e23',
        light: '#ffffff',
      },
    }).then((url) => {
      if (!cancelled) setQrDataUrl(url);
    });
    return () => {
      cancelled = true;
    };
  }, [student, design.accent_color]);

  async function handleDownloadPng() {
    if (!subject || !qrDataUrl) return;
    setExporting(true);
    try {
      await downloadIdCardPng(subject, effectiveSchool, design, qrDataUrl);
    } finally {
      setExporting(false);
    }
  }

  async function handlePrint() {
    if (!subject || !qrDataUrl) return;
    setExporting(true);
    try {
      await printIdCardsHtml([subject], effectiveSchool, design);
    } finally {
      setExporting(false);
    }
  }

  return (
    <Modal
      open={Boolean(student)}
      onClose={onClose}
      title="Student ID &amp; QR Attendance Card"
      subtitle="Live preview, PNG export, and A4 print with passport photo, school crest, and QR code"
      maxWidth="max-w-xl"
    >
      {student && subject && (
        <div className="space-y-5">
          <div className="p-4 bg-slate-50 border border-slate-200 rounded-xl">
            <IdCardPreviewCard
              subject={subject}
              school={effectiveSchool}
              design={design}
              qrDataUrl={qrDataUrl}
            />
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-slate-200">
            <div>
              {onOpenDesigner && (
                <button
                  type="button"
                  onClick={() => {
                    onClose();
                    onOpenDesigner();
                  }}
                  className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-[#047857] bg-emerald-50 hover:bg-emerald-100 rounded-lg whitespace-nowrap shrink-0"
                >
                  <Palette className="w-4 h-4" />
                  <span>Customize ID Design</span>
                </button>
              )}
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={handleDownloadPng}
                disabled={!qrDataUrl || exporting}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-200 hover:bg-slate-50 rounded-lg whitespace-nowrap shrink-0 disabled:opacity-50"
              >
                <Download className="w-4 h-4" />
                <span>Download PNG</span>
              </button>
              <button
                type="button"
                onClick={handlePrint}
                disabled={!qrDataUrl || exporting}
                className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-[#047857] hover:bg-[#065f46] rounded-lg whitespace-nowrap shrink-0 disabled:opacity-50"
              >
                <Printer className="w-4 h-4" />
                <span>Print ID Card</span>
              </button>
            </div>
          </div>
        </div>
      )}
    </Modal>
  );
}
