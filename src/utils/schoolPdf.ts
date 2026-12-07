import jsPDF from 'jspdf';
import autoTable from 'jspdf-autotable';
import QRCode from 'qrcode';
import type {
  AnalyticsSummary,
  ExamSeatingPlanItem,
  FeeInvoice,
  GlobalAnalyticsExportResponse,
  OfficialTranscriptRecord,
  OverviewData,
  PayrollRecord,
  PdfSignatoryCategory,
  ResolvedPdfSigner,
  School,
  SchoolClass,
  Student,
  StudentVoiceReport,
} from '../types';

export interface ResolvedPdfImage {
  dataUrl: string;
  format: 'PNG' | 'JPEG';
}

const IMAGE_CACHE = new Map<string, ResolvedPdfImage | null>();

export async function resolveImageForPdf(url?: string | null): Promise<ResolvedPdfImage | null> {
  const raw = typeof url === 'string' ? url.trim() : '';
  if (!raw) return null;
  const clean =
    !raw.startsWith('data:') &&
    !raw.startsWith('blob:') &&
    !raw.startsWith('http://') &&
    !raw.startsWith('https://') &&
    !raw.startsWith('/')
      ? `/${raw}`
      : raw;

  if (IMAGE_CACHE.has(clean)) return IMAGE_CACHE.get(clean) || null;

  if (clean.startsWith('data:image/png')) {
    const res: ResolvedPdfImage = { dataUrl: clean, format: 'PNG' };
    IMAGE_CACHE.set(clean, res);
    return res;
  }
  if (clean.startsWith('data:image/jpeg') || clean.startsWith('data:image/jpg')) {
    const res: ResolvedPdfImage = { dataUrl: clean, format: 'JPEG' };
    IMAGE_CACHE.set(clean, res);
    return res;
  }

  const rasterizeFromSrc = async (src: string, useCors: boolean): Promise<ResolvedPdfImage> => {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const el = new Image();
      if (useCors && !src.startsWith('data:') && !src.startsWith('blob:') && !src.startsWith('/')) {
        el.crossOrigin = 'anonymous';
      }
      el.onload = () => resolve(el);
      el.onerror = () => reject(new Error('Image load failed'));
      el.src = src;
    });

    const maxSide = 360;
    const nw = img.naturalWidth || 160;
    const nh = img.naturalHeight || 160;
    const scale = Math.min(1, maxSide / Math.max(nw, nh));
    const w = Math.max(1, Math.round(nw * scale));
    const h = Math.max(1, Math.round(nh * scale));

    const canvas = document.createElement('canvas');
    canvas.width = w;
    canvas.height = h;
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('Canvas context unavailable');
    ctx.drawImage(img, 0, 0, w, h);
    const pngDataUrl = canvas.toDataURL('image/png');
    return { dataUrl: pngDataUrl, format: 'PNG' };
  };

  try {
    const resolved = await rasterizeFromSrc(clean, true);
    IMAGE_CACHE.set(clean, resolved);
    return resolved;
  } catch {
    // Fallback for authenticated endpoints (/api/storage/*) or SVG/WebP blobs
    if (!clean.startsWith('data:')) {
      try {
        const res = await fetch(clean, { credentials: 'include' });
        if (res.ok) {
          const blob = await res.blob();
          const objUrl = URL.createObjectURL(blob);
          try {
            const resolved = await rasterizeFromSrc(objUrl, false);
            IMAGE_CACHE.set(clean, resolved);
            return resolved;
          } finally {
            URL.revokeObjectURL(objUrl);
          }
        }
      } catch {
        // Ignore fetch fallback errors cleanly
      }
    }
    IMAGE_CACHE.set(clean, null);
    return null;
  }
}

export function drawFallbackSchoolCrest(doc: jsPDF, x: number, y: number, size: number, initials = 'S') {
  const cx = x + size / 2;
  const cy = y + size / 2;
  const r = size / 2;

  // Outer shield/seal circle
  doc.setFillColor(4, 120, 87);
  doc.setDrawColor(180, 130, 20);
  doc.setLineWidth(1.5);
  doc.circle(cx, cy, r - 1, 'FD');

  // Inner gold ring
  doc.setDrawColor(251, 191, 36);
  doc.setLineWidth(0.9);
  doc.circle(cx, cy, r - 4.5, 'S');

  // Center emblem initials
  doc.setFont('times', 'bold');
  doc.setFontSize(Math.max(11, Math.round(size * 0.36)));
  doc.setTextColor(255, 255, 255);
  doc.text(initials.slice(0, 2).toUpperCase(), cx, cy + size * 0.12, { align: 'center' });
}

export function drawVectorBarcode(doc: jsPDF, x: number, y: number, w: number, h: number, code: string) {
  const chars = (code || '00000000').toUpperCase();
  let seed = 0;
  for (let i = 0; i < chars.length; i++) {
    seed = (seed * 31 + chars.charCodeAt(i)) % 999983;
  }
  const bars = 46;
  const unitW = w / (bars * 1.9);
  let cursor = x;
  doc.setFillColor(15, 23, 42);
  for (let i = 0; i < bars; i++) {
    const bit = ((seed >> (i % 16)) + i * 7 + chars.charCodeAt(i % chars.length)) % 4;
    const barW = i === 0 || i === bars - 1 ? unitW * 1.4 : bit === 0 ? unitW * 1.8 : bit === 1 ? unitW * 1.2 : unitW * 0.7;
    const gapW = bit === 2 ? unitW * 1.2 : unitW * 0.85;
    if (cursor + barW <= x + w) {
      doc.rect(cursor, y, barW, h, 'F');
    }
    cursor += barW + gapW;
    if (cursor >= x + w) break;
  }
}

export interface LetterheadOptions {
  title: string;
  subtitle?: string;
  referenceCode?: string;
  rightNote?: string;
}

export async function drawSchoolLetterhead(
  doc: jsPDF,
  school: Partial<School> | null | undefined,
  opts: LetterheadOptions
): Promise<number> {
  const pageW = doc.internal.pageSize.getWidth();
  const margin = 38;
  const name = (school?.name || 'School Management System').trim();
  const district = (school?.district || 'Ghana').trim();
  const address = (school?.address || district).trim();
  const phone = (school?.phone || '').trim();
  const email = (school?.email || '').trim();
  const motto = (school?.motto || '').trim();
  const academicYear = (school?.academic_year || '').trim();
  const currentTerm = (school?.current_term || '').trim();
  const initials = name
    .split(/\s+/)
    .slice(0, 2)
    .map((w) => w[0] || '')
    .join('');

  // Top accent bar
  doc.setFillColor(4, 120, 87);
  doc.rect(margin, 24, pageW - margin * 2, 3, 'F');

  // Logo / Crest on top left
  const crestUrl = school?.crest_url || school?.logo_url;
  const resolvedCrest = await resolveImageForPdf(crestUrl);
  const crestSize = 48;
  const crestY = 34;
  if (resolvedCrest) {
    try {
      doc.addImage(resolvedCrest.dataUrl, resolvedCrest.format, margin, crestY, crestSize, crestSize);
    } catch {
      drawFallbackSchoolCrest(doc, margin, crestY, crestSize, initials || 'S');
    }
  } else {
    drawFallbackSchoolCrest(doc, margin, crestY, crestSize, initials || 'S');
  }

  // School Details Centered-Left beside Crest
  const textX = margin + crestSize + 14;
  const centerBandX = (textX + (pageW - margin)) / 2;

  doc.setFont('times', 'bold');
  doc.setFontSize(13.5);
  doc.setTextColor(15, 23, 42);
  doc.text(name.toUpperCase(), centerBandX, 46, { align: 'center' });

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8.5);
  doc.setTextColor(4, 120, 87);
  const subLine = [address, district].filter((v, idx, arr) => v && arr.indexOf(v) === idx).join(' · ');
  doc.text(subLine.toUpperCase(), centerBandX, 58, { align: 'center' });

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8);
  doc.setTextColor(71, 85, 105);
  const contactLine = [
    phone ? `Tel: ${phone}` : '',
    email ? `Email: ${email}` : '',
    academicYear ? `${academicYear}${currentTerm ? ` (${currentTerm})` : ''}` : '',
  ]
    .filter(Boolean)
    .join('   |   ');
  doc.text(contactLine, centerBandX, 70, { align: 'center' });

  if (motto) {
    doc.setFont('times', 'italic');
    doc.setFontSize(8);
    doc.setTextColor(100, 116, 139);
    doc.text(`Motto: "${motto}"`, centerBandX, 81, { align: 'center' });
  }

  // Divider lines (formal double academic rule)
  const ruleY = 92;
  doc.setDrawColor(15, 23, 42);
  doc.setLineWidth(1.3);
  doc.line(margin, ruleY, pageW - margin, ruleY);
  doc.setDrawColor(4, 120, 87);
  doc.setLineWidth(0.7);
  doc.line(margin, ruleY + 3, pageW - margin, ruleY + 3);

  // Report / Document Title Row
  let nextY = ruleY + 20;
  const rightMeta =
    opts.rightNote ||
    [
      opts.referenceCode ? `Ref: ${opts.referenceCode}` : '',
      `Issued: ${new Date().toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' })}`,
    ]
      .filter(Boolean)
      .join(' · ');

  const titleMaxW = rightMeta ? pageW - margin * 2 - 155 : pageW - margin * 2;
  doc.setFont('times', 'bold');
  doc.setFontSize(12.5);
  doc.setTextColor(15, 23, 42);
  const titleLines = doc.splitTextToSize(opts.title.toUpperCase(), titleMaxW);
  doc.text(titleLines, margin, nextY);

  if (rightMeta) {
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(7.8);
    doc.setTextColor(71, 85, 105);
    doc.text(rightMeta, pageW - margin, nextY, { align: 'right' });
  }

  nextY += titleLines.length * 14;

  if (opts.subtitle) {
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8.5);
    doc.setTextColor(71, 85, 105);
    const wrapped = doc.splitTextToSize(opts.subtitle, pageW - margin * 2);
    doc.text(wrapped, margin, nextY);
    nextY += wrapped.length * 11.5 + 8;
  } else {
    nextY += 8;
  }

  return nextY;
}

export function drawSchoolPdfFooter(doc: jsPDF, school: Partial<School> | null | undefined, refCode?: string) {
  const totalPages = doc.getNumberOfPages();
  const pageW = doc.internal.pageSize.getWidth();
  const pageH = doc.internal.pageSize.getHeight();
  const margin = 38;
  const schoolName = school?.name || 'School Management System';
  const stamp = new Date().toLocaleString('en-GB', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });

  for (let p = 1; p <= totalPages; p++) {
    doc.setPage(p);
    doc.setDrawColor(203, 213, 225);
    doc.setLineWidth(0.6);
    doc.line(margin, pageH - 34, pageW - margin, pageH - 34);

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7.5);
    doc.setTextColor(100, 116, 139);
    doc.text(
      `${schoolName}${refCode ? ` · Ref: ${refCode}` : ''} · Official Computerized Record`,
      margin,
      pageH - 21
    );
    doc.text(`Page ${p} of ${totalPages} · ${stamp}`, pageW - margin, pageH - 21, { align: 'right' });
  }
}

export function resolveEffectiveSignatoryPair(
  school: Partial<School> | null | undefined,
  category: PdfSignatoryCategory
): { headmaster: ResolvedPdfSigner; secondary: ResolvedPdfSigner | null } {
  const preResolved = school?.resolved_signatories?.[category];
  if (preResolved?.headmaster) {
    return {
      headmaster: preResolved.headmaster,
      secondary: preResolved.secondary || null,
    };
  }
  const rule = school?.pdf_signatories?.[category];
  const headmaster: ResolvedPdfSigner = {
    roleLabel: rule?.headmaster_label || 'Headmaster / Principal',
    name: rule?.headmaster_name || 'Headmaster / Principal',
    designation: 'Head of Institution',
    signatureUrl: school?.head_teacher_signature_url || '',
    source: school?.head_teacher_signature_url ? 'school_settings' : 'title_only',
  };
  let secondary: ResolvedPdfSigner | null = null;
  if (rule ? rule.secondary_enabled : category === 'academic_reports') {
    secondary = {
      roleLabel: rule?.secondary_role_label || (category === 'academic_reports' ? 'Class Teacher / Registrar' : 'Authorized Officer'),
      name: rule?.secondary_name || rule?.secondary_role_label || 'Authorized Officer',
      designation: rule?.secondary_role_label || 'Authorized Officer',
      signatureUrl:
        rule?.secondary_signature_url ||
        (category === 'academic_reports' ? school?.class_teacher_signature_url || '' : ''),
      source: rule?.secondary_signature_url ? 'category_override' : 'title_only',
    };
  }
  return { headmaster, secondary };
}

/**
 * Draws the official dual-signature endorsement footer on any school PDF:
 * always includes the Headmaster / Principal alongside the document-matched
 * role officer (Accountant/Bursar, Security/Librarian, Exam Proctor, Class Teacher).
 */
export async function drawResolvedPdfSignatoryBlock(
  doc: jsPDF,
  school: Partial<School> | null | undefined,
  category: PdfSignatoryCategory,
  preferredStartY?: number
): Promise<number> {
  const pageW = doc.internal.pageSize.getWidth();
  const pageH = doc.internal.pageSize.getHeight();
  const margin = 38;
  const lastTableY = (doc as unknown as { lastAutoTable?: { finalY: number } }).lastAutoTable?.finalY;
  let startY = preferredStartY ?? (lastTableY ? lastTableY + 18 : 560);

  if (startY + 88 > pageH - 42) {
    doc.addPage();
    startY = 54;
  }

  const pair = resolveEffectiveSignatoryPair(school, category);
  const [headSigImg, secSigImg] = await Promise.all([
    resolveImageForPdf(pair.headmaster.signatureUrl),
    pair.secondary ? resolveImageForPdf(pair.secondary.signatureUrl) : Promise.resolve(null),
  ]);

  const drawBox = (
    x: number,
    w: number,
    signer: ResolvedPdfSigner,
    img: ResolvedPdfImage | null,
    isHeadmaster: boolean
  ) => {
    doc.setFillColor(isHeadmaster ? 240 : 248, isHeadmaster ? 253 : 250, isHeadmaster ? 244 : 252);
    doc.setDrawColor(isHeadmaster ? 167 : 203, isHeadmaster ? 243 : 213, isHeadmaster ? 208 : 225);
    doc.setLineWidth(0.7);
    doc.roundedRect(x, startY, w, 74, 4, 4, 'FD');

    if (img) {
      try {
        doc.addImage(img.dataUrl, img.format, x + w / 2 - 48, startY + 6, 96, 28);
      } catch {
        // Fallback cleanly to printed line
      }
    } else {
      doc.setFont('times', 'italic');
      doc.setFontSize(8.5);
      doc.setTextColor(148, 163, 184);
      doc.text('Authorized Digital Sign-Off', x + w / 2, startY + 24, { align: 'center' });
    }

    doc.setDrawColor(100, 116, 139);
    doc.setLineWidth(0.6);
    doc.line(x + 14, startY + 39, x + w - 14, startY + 39);

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(8.2);
    doc.setTextColor(15, 23, 42);
    doc.text(signer.name || signer.roleLabel, x + w / 2, startY + 51, { align: 'center' });

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(7);
    doc.setTextColor(isHeadmaster ? 4 : 71, isHeadmaster ? 120 : 85, isHeadmaster ? 87 : 105);
    doc.text(signer.roleLabel.toUpperCase(), x + w / 2, startY + 61, { align: 'center' });

    if (signer.designation && signer.designation.toLowerCase() !== signer.roleLabel.toLowerCase()) {
      doc.setFont('helvetica', 'normal');
      doc.setFontSize(6.5);
      doc.setTextColor(100, 116, 139);
      doc.text(signer.designation, x + w / 2, startY + 70, { align: 'center' });
    }
  };

  const gap = 18;
  const usableW = pageW - margin * 2;
  if (pair.secondary) {
    const boxW = (usableW - gap) / 2;
    drawBox(margin, boxW, pair.secondary, secSigImg, false);
    drawBox(margin + boxW + gap, boxW, pair.headmaster, headSigImg, true);
  } else {
    const boxW = Math.min(260, usableW);
    drawBox(pageW - margin - boxW, boxW, pair.headmaster, headSigImg, true);
  }

  return startY + 82;
}

export interface BillReceiptPdfInput {
  school?: Partial<School> | null;
  invoice: FeeInvoice;
  studentInvoices?: FeeInvoice[];
  student?: Partial<Student> | null;
  preparedBy?: string;
}

/**
 * Generates an official Bill Statement & Payment Receipt PDF formatted after the
 * classic KNUST Finance Office Students' Section Bill Statement, populated dynamically
 * with the current school's logo/crest and details.
 */
export async function downloadStudentBillReceiptPdf({
  school,
  invoice,
  studentInvoices,
  student,
  preparedBy,
}: BillReceiptPdfInput) {
  const doc = new jsPDF({ orientation: 'portrait', unit: 'pt', format: 'a4' });
  const pageW = doc.internal.pageSize.getWidth();
  const pageH = doc.internal.pageSize.getHeight();
  const margin = 44;

  const schoolName = (school?.name || 'School Management System').trim();
  const schoolLocation = (school?.district || school?.address || 'Ghana').trim();
  const schoolContact = [
    school?.address ? school.address : '',
    school?.phone ? `Tel: ${school.phone}` : '',
    school?.email ? school.email : '',
  ]
    .filter(Boolean)
    .join(' · ');

  const crestUrl = school?.crest_url || school?.logo_url;
  const resolvedCrest = await resolveImageForPdf(crestUrl);
  const initials = schoolName
    .split(/\s+/)
    .slice(0, 2)
    .map((w) => w[0] || '')
    .join('');

  // Top-left school crest
  if (resolvedCrest) {
    try {
      doc.addImage(resolvedCrest.dataUrl, resolvedCrest.format, margin + 4, 30, 52, 52);
    } catch {
      drawFallbackSchoolCrest(doc, margin + 4, 30, 52, initials || 'S');
    }
  } else {
    drawFallbackSchoolCrest(doc, margin + 4, 30, 52, initials || 'S');
  }

  // Classic centered uppercase bold-italic school header (matching reference Bill Statement PDF)
  const headerCenterX = (margin + 66 + (pageW - margin)) / 2;
  doc.setFont('times', 'bolditalic');
  doc.setFontSize(13.5);
  doc.setTextColor(15, 23, 42);
  const titleLines = doc.splitTextToSize(`${schoolName.toUpperCase()}, ${schoolLocation.toUpperCase()}`, pageW - margin * 2 - 74);
  doc.text(titleLines, headerCenterX, 42, { align: 'center' });

  let subY = 42 + titleLines.length * 15;
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(9.5);
  doc.setTextColor(30, 41, 59);
  doc.text("FINANCE OFFICE (STUDENTS' SECTION)", headerCenterX, subY, { align: 'center' });
  subY += 13;
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(9.5);
  doc.text(
    invoice.status === 'Paid' ? 'Bill Statement & Official Payment Receipt' : 'Student Fee Bill Statement',
    headerCenterX,
    subY,
    { align: 'center' }
  );

  if (schoolContact) {
    subY += 11;
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7.5);
    doc.setTextColor(100, 116, 139);
    doc.text(schoolContact, headerCenterX, subY, { align: 'center' });
  }

  // Student & Academic Metadata Grid (2 columns matching reference PDF)
  const metaStartY = Math.max(106, subY + 18);
  const leftLabelX = margin + 12;
  const leftValueX = margin + 96;
  const rightLabelX = pageW * 0.56;
  const rightValueX = pageW * 0.56 + 90;

  const formattedStudentName = student?.last_name && student?.first_name
    ? `${student.last_name.toUpperCase()}, ${student.first_name}`
    : invoice.student_name;
  const classLabel = `${invoice.grade_level || student?.grade_level || '—'}${student?.section ? ` (Section ${student.section})` : ''}`;
  const formattedDate = (invoice.paid_at || invoice.due_date || new Date().toISOString())
    .replace('T', ' ')
    .slice(0, 16);

  const leftMeta: Array<[string, string]> = [
    ['Student ID', invoice.student_code || student?.student_code || '—'],
    ['Receipt / Ref No', invoice.invoice_number || '—'],
    ['Student Name', formattedStudentName],
    ['Class / Level', classLabel],
  ];
  const rightMeta: Array<[string, string]> = [
    ['Academic Year', school?.academic_year || '2025/2026'],
    ['Term / Status', `${school?.current_term || 'Current Term'} · ${invoice.status}`],
    ['Date', formattedDate],
    ['Payment Mode', invoice.status === 'Paid' ? 'Cleared / Official Receipt' : 'Billed Statement'],
  ];

  doc.setFontSize(8.8);
  leftMeta.forEach(([k, v], idx) => {
    const y = metaStartY + idx * 17;
    doc.setFont('helvetica', 'bold');
    doc.setTextColor(15, 23, 42);
    doc.text(k, leftLabelX, y);
    doc.setFont('helvetica', 'normal');
    doc.text(String(v), leftValueX, y);
  });
  rightMeta.forEach(([k, v], idx) => {
    const y = metaStartY + idx * 17;
    doc.setFont('helvetica', 'bold');
    doc.setTextColor(15, 23, 42);
    doc.text(k, rightLabelX, y);
    doc.setFont('helvetica', 'normal');
    doc.text(String(v), rightValueX, y);
  });

  // Table Items (single invoice or full student statement if provided)
  const itemsList =
    studentInvoices && studentInvoices.length > 0
      ? studentInvoices.filter((r) => r.status !== 'Voided')
      : [invoice];

  const tableStartY = metaStartY + leftMeta.length * 17 + 10;

  autoTable(doc, {
    startY: tableStartY,
    margin: { left: margin, right: margin },
    head: [['Sn', 'Item', 'Amount (GHS)']],
    body: itemsList.map((item, idx) => [
      String(idx + 1),
      `${item.description}${itemsList.length > 1 ? ` (${item.invoice_number} · ${item.status})` : ''}`,
      Number(item.amount).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 }),
    ]),
    theme: 'plain',
    styles: {
      font: 'helvetica',
      fontSize: 9,
      textColor: [15, 23, 42],
      cellPadding: { top: 6, bottom: 6, left: 4, right: 4 },
      lineColor: [203, 213, 225],
      lineWidth: { bottom: 0.4 },
    },
    headStyles: {
      fontStyle: 'bold',
      fontSize: 9.5,
      textColor: [15, 23, 42],
      fillColor: false,
      lineColor: [30, 41, 59],
      lineWidth: { top: 1.4, bottom: 0.9 },
    },
    columnStyles: {
      0: { cellWidth: 42 },
      1: { cellWidth: 'auto' },
      2: { halign: 'right', cellWidth: 110 },
    },
  });

  const lastY = (doc as unknown as { lastAutoTable?: { finalY: number } }).lastAutoTable?.finalY || tableStartY + 60;
  // Bottom solid closing rule under itemized table (matching KNUST PDF)
  doc.setDrawColor(30, 41, 59);
  doc.setLineWidth(1.2);
  doc.line(margin, lastY, pageW - margin, lastY);

  // Financial Summary Totals Block
  const totalBilled = itemsList.reduce((sum, item) => sum + Number(item.amount || 0), 0);
  const amountPaid = itemsList
    .filter((item) => item.status === 'Paid')
    .reduce((sum, item) => sum + Number(item.amount || 0), 0);
  const amountPayable = Math.max(0, totalBilled - amountPaid);

  const summaryLabelRightX = pageW - margin - 115;
  const summaryValRightX = pageW - margin - 4;
  const fmtNum = (n: number) =>
    n.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });

  const summaryRows: Array<{ label: string; value: string; highlight?: 'green' | 'dark' }> = [
    { label: 'Total', value: fmtNum(totalBilled), highlight: 'dark' },
    { label: 'Balance from previous academic year', value: '0.00' },
    { label: 'Amount Paid', value: fmtNum(amountPaid), highlight: 'dark' },
    { label: 'Amount Exempted', value: '0.00' },
    { label: 'Amount Refunded', value: '0.00' },
    {
      label: 'Amount Payable',
      value: amountPayable === 0 ? '0.00' : fmtNum(amountPayable),
      highlight: amountPayable === 0 ? 'green' : 'dark',
    },
  ];

  let sy = lastY + 16;
  summaryRows.forEach((row) => {
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(9);
    doc.setTextColor(15, 23, 42);
    doc.text(row.label, summaryLabelRightX, sy, { align: 'right' });

    if (row.highlight === 'green') {
      doc.setTextColor(4, 120, 87);
    } else {
      doc.setTextColor(15, 23, 42);
    }
    doc.text(row.value, summaryValRightX, sy, { align: 'right' });
    sy += 17;
  });

  // Signature Footer Row (Headmaster / Principal mandatory + Finance Officer / Accountant)
  const { headmaster, secondary } = resolveEffectiveSignatoryPair(school, 'fee_receipt');
  const [headSigImg, financeSigImg] = await Promise.all([
    resolveImageForPdf(headmaster.signatureUrl),
    resolveImageForPdf(secondary?.signatureUrl),
  ]);

  let sigY = Math.max(sy + 18, pageH - 135);
  if (sigY + 75 > pageH - 38) {
    doc.addPage();
    sigY = 56;
  }

  const boxW = (pageW - margin * 2 - 18) / 2;
  const leftLabelTitle = (secondary?.roleLabel || 'Finance Officer / Bursar').toUpperCase();
  const leftSignerName = preparedBy || secondary?.name || 'School Accountant / Bursar';

  // Left: Accountant / Bursar / Finance Officer
  if (financeSigImg) {
    try {
      doc.addImage(financeSigImg.dataUrl, financeSigImg.format, margin + boxW / 2 - 44, sigY, 88, 28);
    } catch {
      // ignore signature image error
    }
  }
  doc.setDrawColor(100, 116, 139);
  doc.setLineWidth(0.7);
  doc.line(margin, sigY + 32, margin + boxW, sigY + 32);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8.2);
  doc.setTextColor(15, 23, 42);
  doc.text(leftSignerName, margin + boxW / 2, sigY + 43, { align: 'center' });
  doc.setFontSize(7.2);
  doc.setTextColor(71, 85, 105);
  doc.text(leftLabelTitle, margin + boxW / 2, sigY + 53, { align: 'center' });

  // Right: Mandatory Headmaster / Principal Approval
  const rightX = margin + boxW + 18;
  if (headSigImg) {
    try {
      doc.addImage(headSigImg.dataUrl, headSigImg.format, rightX + boxW / 2 - 44, sigY, 88, 28);
    } catch {
      // ignore signature image error
    }
  }
  doc.line(rightX, sigY + 32, rightX + boxW, sigY + 32);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8.2);
  doc.setTextColor(15, 23, 42);
  doc.text(headmaster.name || 'Headmaster / Principal', rightX + boxW / 2, sigY + 43, { align: 'center' });
  doc.setFontSize(7.2);
  doc.setTextColor(4, 120, 87);
  doc.text(headmaster.roleLabel.toUpperCase(), rightX + boxW / 2, sigY + 53, { align: 'center' });

  drawSchoolPdfFooter(doc, school, invoice.invoice_number);
  doc.save(`${invoice.invoice_number}_bill_receipt.pdf`);
}

export interface AdmissionLetterPdfInput {
  school?: Partial<School> | null;
  student: Student;
  registrarName?: string;
}

/**
 * Generates an official Provisional Offer of Admission Letter PDF formatted
 * after the classic university/school admission letter template with full school
 * details, school crest, barcode, signature, and student passport photo.
 */
export async function downloadAdmissionLetterPdf({
  school,
  student,
  registrarName,
}: AdmissionLetterPdfInput) {
  const doc = new jsPDF({ orientation: 'portrait', unit: 'pt', format: 'a4' });
  const pageW = doc.internal.pageSize.getWidth();
  const pageH = doc.internal.pageSize.getHeight();
  const margin = 42;

  const schoolName = (school?.name || 'School Management System').trim();
  const district = (school?.district || 'Accra, Ghana').trim();
  const address = (school?.address || district).trim();
  const phone = (school?.phone || '—').trim();
  const email = (school?.email || '—').trim();
  const academicYear = (school?.academic_year || '2025/2026').trim();
  const currentTerm = (school?.current_term || 'Term 1').trim();
  const reopening = (school?.reopening_date || 'Scheduled Reopening Date').trim();

  // Top-right admission category tag (just like reference PDF)
  doc.setFont('times', 'bold');
  doc.setFontSize(7.5);
  doc.setTextColor(15, 23, 42);
  doc.text(
    `${(student.category || 'GENERAL ADMISSION').toUpperCase()} (${student.grade_level.toUpperCase()} · SEC ${student.section || 'A'})`,
    pageW - margin,
    30,
    { align: 'right' }
  );

  // Centered Bold Serif Institution Masthead
  doc.setFont('times', 'bold');
  doc.setFontSize(12);
  doc.setTextColor(15, 23, 42);
  doc.text(`${schoolName.toUpperCase()}, ${district.toUpperCase()}`, pageW / 2, 54, { align: 'center' });

  doc.setFontSize(9.5);
  doc.text("REGISTRAR'S DEPARTMENT / ADMISSIONS OFFICE", pageW / 2, 67, { align: 'center' });
  doc.text(address.toUpperCase(), pageW / 2, 79, { align: 'center' });
  doc.text('GHANA WEST AFRICA', pageW / 2, 91, { align: 'center' });

  // 3-Column Crest & Contact Block
  const blockY = 108;
  doc.setFont('times', 'bold');
  doc.setFontSize(8.2);
  doc.setTextColor(15, 23, 42);
  doc.text(`Std. Ref. No: ${student.student_code}`, margin, blockY);
  doc.text(`${student.last_name.toUpperCase()}, ${student.first_name.toUpperCase()}`, margin, blockY + 12);
  const studentAddr = student.address || student.district || student.guardian_name || 'Ghana';
  const wrappedAddr = doc.splitTextToSize(studentAddr.toUpperCase(), 170);
  doc.setFont('times', 'normal');
  doc.text(wrappedAddr.slice(0, 2), margin, blockY + 24);
  if (student.guardian_name) {
    doc.text(`C/O ${student.guardian_name.toUpperCase()}`, margin, blockY + 24 + Math.min(2, wrappedAddr.length) * 10);
  }

  // Center School Crest
  const crestUrl = school?.crest_url || school?.logo_url;
  const resolvedCrest = await resolveImageForPdf(crestUrl);
  const crestX = pageW / 2 - 28;
  const initials = schoolName
    .split(/\s+/)
    .slice(0, 2)
    .map((w) => w[0] || '')
    .join('');
  if (resolvedCrest) {
    try {
      doc.addImage(resolvedCrest.dataUrl, resolvedCrest.format, crestX, blockY - 2, 56, 56);
    } catch {
      drawFallbackSchoolCrest(doc, crestX, blockY - 2, 56, initials || 'S');
    }
  } else {
    drawFallbackSchoolCrest(doc, crestX, blockY - 2, 56, initials || 'S');
  }

  // Right School Contact Column
  doc.setFont('times', 'normal');
  doc.setFontSize(8.2);
  doc.setTextColor(15, 23, 42);
  const rightLines = [
    `Telephone: ${phone}`,
    `Email: ${email}`,
    address,
    `Session: ${academicYear} (${currentTerm})`,
    'West Africa',
  ];
  rightLines.forEach((line, idx) => {
    doc.text(line, pageW - margin, blockY + idx * 11, { align: 'right' });
  });

  // Centered Title: PROVISIONAL OFFER OF ADMISSION
  const titleY = blockY + 74;
  doc.setFont('times', 'bold');
  doc.setFontSize(11);
  doc.setTextColor(15, 23, 42);
  doc.text('PROVISIONAL OFFER OF ADMISSION', pageW / 2, titleY, { align: 'center' });

  // Salutation
  let bodyY = titleY + 22;
  doc.setFont('times', 'normal');
  doc.setFontSize(9.8);
  const titleSalutation = student.gender === 'Male' ? 'Mr.' : student.gender === 'Female' ? 'Ms.' : '';
  doc.text(
    `Dear ${titleSalutation ? `${titleSalutation} ` : ''}${student.first_name} ${student.last_name},`,
    margin,
    bodyY
  );
  bodyY += 16;

  // Numbered clauses styled cleanly after the KNUST admission letter
  const clauses: Array<{ num: string; text: string }> = [
    {
      num: '1.',
      text: `I have the pleasure of offering you provisional admission as a Regular Student to ${schoolName} to pursue studies in ${student.grade_level} (Section ${student.section || 'A'}) starting in the ${academicYear} Academic Year (${currentTerm}). This offer is based on available information confirming that you have met the institutional admission requirements.`,
    },
    {
      num: '2.',
      text: `Your admission is also subject to completion of student health clearance and submission of your valid National Health Insurance Scheme (NHIS) card and emergency guardian contact records to the School Administration.`,
    },
    {
      num: '3.',
      text: `The approved Academic Fees for the ${academicYear} session are detailed on your attached Student Bill Statement. Fees must be settled through the School Finance Office prior to resumption. Fees paid are subject to official institutional fee policies.`,
    },
    {
      num: '4.',
      text: `The School re-opens for ${academicYear} (${currentTerm}) on ${reopening}. All admitted students are expected to report on time for orientation and registration.`,
    },
    {
      num: '5.',
      text: `All students are expected to remain in good academic and moral standing throughout their enrollment and abide by the Students' Guide and institutional regulations promulgated from time to time.`,
    },
    {
      num: '6.',
      text: `You should confirm acceptance of this offer by signing the Matriculation Oath and completing your Student Registration Slip & QR ID verification at the School Portal or Admissions Desk.`,
    },
    {
      num: '7.',
      text: `The School provides dedicated Student Support & Guidance services. Parents and guardians may contact the Admissions & Finance Office directly on ${phone} or ${email} for any assistance.`,
    },
    {
      num: '8.',
      text: `Please ensure your passport photograph and emergency contacts are verified in the Student Portal so your official QR ID Card and Terminal Report Card records are synchronized.`,
    },
  ];

  const textColX = margin + 22;
  const maxBodyW = pageW - margin - textColX;

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8.8);
  doc.setTextColor(15, 23, 42);

  for (const item of clauses) {
    doc.text(item.num, margin, bodyY);
    const wrapped = doc.splitTextToSize(item.text, maxBodyW);
    doc.text(wrapped, textColX, bodyY);
    bodyY += wrapped.length * 11.2 + 5.5;
  }

  // Bold reference reminder line
  bodyY += 2;
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8.5);
  const quoteText = `** You are required to quote your reference number [${student.student_code}] and class [${student.grade_level}${student.section || ''}] in all correspondences and payments to the School.`;
  const wrappedQuote = doc.splitTextToSize(quoteText, pageW - margin * 2);
  doc.text(wrappedQuote, margin, bodyY);
  bodyY += wrappedQuote.length * 11 + 10;

  // Bottom 3-Column Closing Row: Signature (Left) | Barcode (Center) | Student Passport Photo (Right)
  const closingY = Math.max(bodyY + 4, pageH - 178);
  doc.setFont('times', 'normal');
  doc.setFontSize(9.5);
  doc.setTextColor(15, 23, 42);
  doc.text('Yours faithfully,', margin, closingY);

  // Signature image (always uses resolved Headmaster / Principal signatory)
  const { headmaster } = resolveEffectiveSignatoryPair(school, 'academic_reports');
  const resolvedSig = await resolveImageForPdf(headmaster.signatureUrl || school?.head_teacher_signature_url);
  if (resolvedSig) {
    try {
      doc.addImage(resolvedSig.dataUrl, resolvedSig.format, margin, closingY + 8, 96, 30);
    } catch {
      doc.setDrawColor(30, 41, 59);
      doc.setLineWidth(0.9);
      doc.line(margin, closingY + 28, margin + 88, closingY + 22);
    }
  } else {
    doc.setFont('times', 'bolditalic');
    doc.setFontSize(14);
    doc.setTextColor(30, 41, 59);
    doc.text(registrarName || headmaster.name || 'Headmaster / Principal', margin, closingY + 28);
  }

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8.8);
  doc.setTextColor(15, 23, 42);
  doc.text(registrarName || headmaster.name || 'Office of the Headmaster / Principal', margin, closingY + 50);
  doc.text(`${headmaster.roleLabel} (Admissions & Academic Affairs)`, margin, closingY + 61);
  doc.text(`for: ${schoolName.toUpperCase()}`, margin, closingY + 78);
  doc.text('cc: Finance Officer / Registrar', margin, closingY + 95);

  // Center Barcode
  const barcodeW = 165;
  const barcodeX = pageW / 2 - barcodeW / 2 + 12;
  const barcodeY = closingY + 62;
  drawVectorBarcode(doc, barcodeX, barcodeY, barcodeW, 28, student.student_code);

  // Right Passport Photo Box
  const photoW = 86;
  const photoH = 100;
  const photoX = pageW - margin - photoW;
  const photoY = closingY + 2;
  doc.setFillColor(241, 245, 249);
  doc.setDrawColor(148, 163, 184);
  doc.setLineWidth(0.8);
  doc.rect(photoX, photoY, photoW, photoH, 'FD');

  const resolvedPhoto = await resolveImageForPdf(student.photo_url);
  if (resolvedPhoto) {
    try {
      doc.addImage(resolvedPhoto.dataUrl, resolvedPhoto.format, photoX + 2, photoY + 2, photoW - 4, photoH - 4);
    } catch {
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(22);
      doc.setTextColor(71, 85, 105);
      doc.text(
        `${(student.first_name || 'S')[0]}${(student.last_name || '')[0] || ''}`.toUpperCase(),
        photoX + photoW / 2,
        photoY + photoH / 2 + 6,
        { align: 'center' }
      );
    }
  } else {
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(22);
    doc.setTextColor(71, 85, 105);
    doc.text(
      `${(student.first_name || 'S')[0]}${(student.last_name || '')[0] || ''}`.toUpperCase(),
      photoX + photoW / 2,
      photoY + photoH / 2 + 4,
      { align: 'center' }
    );
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7.5);
    doc.text(student.student_code, photoX + photoW / 2, photoY + photoH - 12, { align: 'center' });
  }

  // Exact bottom page / timestamp footer matching reference PDF
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8.5);
  doc.setTextColor(15, 23, 42);
  doc.text('1 of 1', margin, pageH - 26);
  doc.text(
    new Date().toLocaleString('en-US'),
    pageW - margin,
    pageH - 26,
    { align: 'right' }
  );

  doc.save(`${student.student_code}_admission_letter.pdf`);
}

export interface AllReportsExecutiveInput {
  school: Partial<School> | null | undefined;
  overview?: OverviewData | null;
  analytics?: AnalyticsSummary | null;
  globalExport?: GlobalAnalyticsExportResponse | null;
  students?: Student[];
  classes?: SchoolClass[];
  invoices?: FeeInvoice[];
}

/**
 * Generates an All-in-One Executive School Report PDF pack branded with
 * the official school letterhead and crest across every page.
 */
export async function downloadAllReportsExecutivePdf({
  school,
  overview,
  analytics,
  globalExport,
  students = [],
  classes = [],
  invoices = [],
}: AllReportsExecutiveInput) {
  const doc = new jsPDF({ orientation: 'portrait', unit: 'pt', format: 'a4' });
  const refCode = `ALL-REP-${new Date().toISOString().slice(0, 10).replace(/-/g, '')}`;

  const y = await drawSchoolLetterhead(doc, school, {
    title: 'All-In-One Comprehensive School Executive Report',
    subtitle: `School Census, Academic Performance, Attendance & Fee Collection Summary (${school?.academic_year || '2025/2026'} · ${school?.current_term || 'Current Term'})`,
    referenceCode: refCode,
  });

  // Section 1: Executive Summary KPIs
  const exec = globalExport?.executiveMetrics;
  const totalStudents = overview?.metrics.totalStudents ?? exec?.totalStudents ?? students.length;
  const activeStudents = overview?.metrics.activeStudents ?? students.filter((s) => s.status === 'Active').length;
  const attendanceRate = overview?.metrics.todayAttendanceRate ?? exec?.attendanceRatePct ?? 100;
  const feeRate = overview?.metrics.feeCollectionRate ?? exec?.feeCollectionRatePct ?? 0;
  const paidInvoicesTotal = invoices
    .filter((inv) => inv.status === 'Paid')
    .reduce((sum, inv) => sum + Number(inv.amount || 0), 0);
  const totalCollected = exec?.totalFeesCollected ?? paidInvoicesTotal;
  const outstandingTotal = overview?.metrics.outstandingTotal ?? exec?.totalFeesOutstanding ?? 0;
  const classCount = classes.length || exec?.totalClasses || globalExport?.classPerformance.length || analytics?.studentsByLevel.length || 0;

  autoTable(doc, {
    startY: y,
    margin: { left: 38, right: 38 },
    head: [['Executive Metric', 'Value', 'Category / Scope']],
    body: [
      ['Total Enrolled Students', `${activeStudents} Active (${totalStudents} Total)`, 'Student Census'],
      ['Active Classes Configured', `${classCount} Classes`, 'Academic Levels'],
      ['School-Wide Attendance Rate', `${Number(attendanceRate).toFixed(1)}%`, 'Daily Attendance'],
      ['Total Fees Collected (GHS)', `GHS ${Number(totalCollected).toFixed(2)}`, 'Finance & Revenue'],
      ['Outstanding Fee Balance (GHS)', `GHS ${Number(outstandingTotal).toFixed(2)} (${Number(feeRate).toFixed(1)}% Collected)`, 'Fee Arrears'],
      ['Honor Roll / Excellence Marks', `${overview?.gradeSummary.honorRollCount ?? exec?.honorRollMarks ?? 0} Records`, '30/70 Assessments'],
    ],
    styles: { fontSize: 8.5, cellPadding: 5.5 },
    headStyles: { fillColor: [4, 120, 87], textColor: 255, fontStyle: 'bold' },
  });

  // Section 2: Class Performance & Enrollment
  const classRows = globalExport?.classPerformance || [];
  if (classRows.length > 0) {
    let prevY = (doc as unknown as { lastAutoTable?: { finalY: number } }).lastAutoTable?.finalY || y + 140;
    if (prevY > 690) {
      doc.addPage();
      prevY = (await drawSchoolLetterhead(doc, school, {
        title: 'Class Performance & Attendance Summary',
        subtitle: 'Class-by-Class Enrollment, Attendance & Fee standing',
        referenceCode: refCode,
      })) - 24;
    }
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(10.5);
    doc.setTextColor(4, 120, 87);
    doc.text('CLASS-BY-CLASS PERFORMANCE & ATTENDANCE', 38, prevY + 22);

    autoTable(doc, {
      startY: prevY + 30,
      margin: { left: 38, right: 38 },
      head: [['Class / Level', 'Students', 'Attendance %', '30/70 Mean %', 'Collected (GHS)']],
      body: classRows.map((c) => [
        c.className,
        String(c.totalStudents),
        `${Number(c.attendanceRatePct).toFixed(1)}%`,
        `${Number(c.averageGradePct).toFixed(1)}%`,
        Number(c.feesCollected).toFixed(2),
      ]),
      styles: { fontSize: 8.5, cellPadding: 5 },
      headStyles: { fillColor: [15, 23, 42], textColor: 255, fontStyle: 'bold' },
      columnStyles: {
        1: { halign: 'right' },
        2: { halign: 'right' },
        3: { halign: 'right' },
        4: { halign: 'right' },
      },
    });
  }

  // Section 3: Subject Performance (30/70)
  const subjectRows = globalExport?.subjectPerformance || [];
  if (subjectRows.length > 0) {
    let prevY = (doc as unknown as { lastAutoTable?: { finalY: number } }).lastAutoTable?.finalY || 420;
    if (prevY > 690) {
      doc.addPage();
      prevY = (await drawSchoolLetterhead(doc, school, {
        title: 'Subject 30/70 Assessment Averages',
        subtitle: 'School-wide continuous assessment and examination breakdown',
        referenceCode: refCode,
      })) - 24;
    }
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(10.5);
    doc.setTextColor(4, 120, 87);
    doc.text('SUBJECT 30/70 ASSESSMENT AVERAGES', 38, prevY + 22);

    autoTable(doc, {
      startY: prevY + 30,
      margin: { left: 38, right: 38 },
      head: [['Subject / Course', 'Entries', 'Class (30%)', 'Exam (70%)', 'Total Mean (100%)']],
      body: subjectRows.map((s) => [
        s.title,
        String(s.gradedCount),
        Number(s.avgClassScore30).toFixed(1),
        Number(s.avgExamScore70).toFixed(1),
        Number(s.avgTotalPct).toFixed(1),
      ]),
      styles: { fontSize: 8.5, cellPadding: 5 },
      headStyles: { fillColor: [4, 120, 87], textColor: 255, fontStyle: 'bold' },
      columnStyles: {
        1: { halign: 'right' },
        2: { halign: 'right' },
        3: { halign: 'right' },
        4: { halign: 'right', fontStyle: 'bold' },
      },
    });
  }

  // Section 4: Student Register & Balances
  if (students.length > 0) {
    doc.addPage();
    const sStartY = await drawSchoolLetterhead(doc, school, {
      title: 'Student Register, Attendance & Fee Standing',
      subtitle: `Active and Enrolled Students (${students.length} records)`,
      referenceCode: refCode,
    });
    autoTable(doc, {
      startY: sStartY,
      margin: { left: 38, right: 38 },
      head: [['Student ID', 'Student Name', 'Class', 'Guardian', 'Attendance', 'Balance (GHS)', 'Status']],
      body: students.slice(0, 120).map((s) => [
        s.student_code,
        `${s.first_name} ${s.last_name}`,
        `${s.grade_level} ${s.section || ''}`.trim(),
        s.guardian_name || '—',
        `${Number(s.attendance_rate ?? 100).toFixed(1)}%`,
        Number(s.outstanding_balance ?? 0).toFixed(2),
        s.status,
      ]),
      styles: { fontSize: 8, cellPadding: 4.5 },
      headStyles: { fillColor: [4, 120, 87], textColor: 255, fontStyle: 'bold' },
      columnStyles: { 4: { halign: 'right' }, 5: { halign: 'right' } },
    });
  }

  // Section 5: Fee Invoices & Transactions
  if (invoices.length > 0) {
    let prevY = (doc as unknown as { lastAutoTable?: { finalY: number } }).lastAutoTable?.finalY || 420;
    if (prevY > 690) {
      doc.addPage();
      prevY = (await drawSchoolLetterhead(doc, school, {
        title: 'Fee Ledger & Receipt Summary',
        subtitle: `Recent Invoices and Payment Records (${Math.min(invoices.length, 80)} shown)`,
        referenceCode: refCode,
      })) - 24;
    }
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(10.5);
    doc.setTextColor(4, 120, 87);
    doc.text('FEE LEDGER & RECEIPT SUMMARY', 38, prevY + 22);
    autoTable(doc, {
      startY: prevY + 30,
      margin: { left: 38, right: 38, bottom: 48 },
      head: [['Invoice #', 'Student', 'Description', 'Amount (GHS)', 'Status']],
      body: invoices.slice(0, 80).map((inv) => [
        inv.invoice_number,
        `${inv.student_name} (${inv.student_code})`,
        inv.description,
        Number(inv.amount).toFixed(2),
        inv.status,
      ]),
      styles: { fontSize: 8, cellPadding: 4.5 },
      headStyles: { fillColor: [15, 23, 42], textColor: 255, fontStyle: 'bold' },
      columnStyles: { 3: { halign: 'right' } },
    });
  }

  await drawResolvedPdfSignatoryBlock(doc, school, 'general_executive');
  drawSchoolPdfFooter(doc, school, refCode);
  doc.save(`${(school?.slug || 'school').replace(/[^a-z0-9_-]/gi, '_')}_all_reports_executive.pdf`);
}

export async function downloadExamSeatingPlanPdf(
  school: Partial<School> | null | undefined,
  plan: ExamSeatingPlanItem
) {
  const doc = new jsPDF({ orientation: 'portrait', unit: 'pt', format: 'a4' });
  const pageW = doc.internal.pageSize.getWidth();
  const pageH = doc.internal.pageSize.getHeight();
  const margin = 38;
  const refCode = `SEAT-${plan.id || 1}-${Date.now().toString().slice(-6)}`;

  // 1. School Letterhead
  let startY = await drawSchoolLetterhead(doc, school, {
    title: 'EXAM HALL SEATING PLAN & PROCTOR ROSTER',
    subtitle: `${plan.room_name} · ${plan.exam_date} · ${plan.session_time}`,
    referenceCode: refCode,
    rightNote: 'OFFICIAL EXAM PROCTOR ROSTER',
  });

  // 2. Examination Session Meta Card
  doc.setFillColor(248, 250, 252);
  doc.setDrawColor(226, 232, 240);
  doc.roundedRect(margin, startY, pageW - margin * 2, 48, 4, 4, 'FD');

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8);
  doc.setTextColor(4, 120, 87);
  doc.text('EXAM VENUE & SESSION DETAILS', margin + 12, startY + 13);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(7.5);
  doc.setTextColor(71, 85, 105);
  doc.text(`Venue / Room: ${plan.room_name}`, margin + 12, startY + 26);
  doc.text(`Date & Time: ${plan.exam_date} (${plan.session_time})`, margin + 12, startY + 38);

  const col2X = margin + 170;
  doc.text(`Strategy: ${plan.seating_strategy.replace(/_/g, ' ').toUpperCase()}`, col2X, startY + 26);
  doc.text(`Desk Grid: ${plan.rows_count} Rows × ${plan.cols_count} Columns (${plan.rows_count * plan.cols_count} Desks)`, col2X, startY + 38);

  const col3X = margin + 345;
  const seatedStudents = plan.assignments.filter((a) => a.student_id > 0);
  doc.text(`Chief Proctor: ${plan.invigilator || 'Staff Invigilator'}`, col3X, startY + 26);
  doc.text(`Assigned Candidates: ${seatedStudents.length} / ${plan.assignments.length}`, col3X, startY + 38);

  startY += 58;

  // 3. Hall Floor Plan Grid Preview
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8.5);
  doc.setTextColor(15, 23, 42);
  doc.text('EXAM HALL DESK LAYOUT (FRONT / BOARD DIRECTION)', margin, startY);

  // Front Board Banner
  doc.setFillColor(15, 23, 42);
  doc.roundedRect(margin, startY + 5, pageW - margin * 2, 13, 2, 2, 'F');
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(6.5);
  doc.setTextColor(255, 255, 255);
  doc.text('▲ FRONT OF EXAMINATION HALL / CHIEF PROCTOR DESK ▲', pageW / 2, startY + 14, { align: 'center' });

  // Draw Grid Cells
  const gridStartY = startY + 24;
  const totalGridW = pageW - margin * 2;
  const cellGap = 4;
  const cellW = (totalGridW - cellGap * (plan.cols_count - 1)) / plan.cols_count;
  const cellH = 26;

  for (let r = 1; r <= plan.rows_count; r++) {
    for (let c = 1; c <= plan.cols_count; c++) {
      const cellX = margin + (c - 1) * (cellW + cellGap);
      const cellY = gridStartY + (r - 1) * (cellH + cellGap);
      const seat = plan.assignments.find((a) => a.row === r && a.col === c);

      if (seat && seat.student_id > 0) {
        if (seat.has_conflict) {
          doc.setFillColor(254, 242, 242);
          doc.setDrawColor(239, 68, 68);
        } else {
          doc.setFillColor(240, 253, 244);
          doc.setDrawColor(74, 222, 128);
        }
        doc.roundedRect(cellX, cellY, cellW, cellH, 2, 2, 'FD');

        doc.setFont('helvetica', 'bold');
        doc.setFontSize(6.5);
        doc.setTextColor(seat.has_conflict ? 185 : 4, seat.has_conflict ? 28 : 120, seat.has_conflict ? 28 : 87);
        doc.text(`${seat.desk_number} [${seat.grade_level}]`, cellX + 3, cellY + 8);

        doc.setFont('helvetica', 'normal');
        doc.setFontSize(6);
        doc.setTextColor(15, 23, 42);
        const nameTrunc = seat.student_name.length > 13 ? seat.student_name.slice(0, 12) + '…' : seat.student_name;
        doc.text(nameTrunc, cellX + 3, cellY + 16);

        doc.setFontSize(5.5);
        doc.setTextColor(100, 116, 139);
        doc.text(seat.student_code, cellX + 3, cellY + 23);
      } else {
        // Vacant Desk
        doc.setFillColor(248, 250, 252);
        doc.setDrawColor(226, 232, 240);
        doc.roundedRect(cellX, cellY, cellW, cellH, 2, 2, 'FD');

        doc.setFont('helvetica', 'normal');
        doc.setFontSize(6);
        doc.setTextColor(148, 163, 184);
        doc.text(`${seat?.desk_number || 'Desk'}`, cellX + 3, cellY + 10);
        doc.text('(Vacant)', cellX + 3, cellY + 19);
      }
    }
  }

  const currentGridY = gridStartY + plan.rows_count * (cellH + cellGap) + 12;

  // 4. Candidate Roll Call & Verification Table (AutoTable)
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8.5);
  doc.setTextColor(15, 23, 42);
  doc.text('CANDIDATE DESK ROSTER & ATTENDANCE VERIFICATION', margin, currentGridY);

  autoTable(doc, {
    startY: currentGridY + 6,
    margin: { left: margin, right: margin, bottom: 65 },
    head: [['Desk #', 'Candidate ID', 'Student Full Name', 'Class / Grade', 'Exam Paper', 'Candidate Signature', 'Verify', 'Remarks']],
    body: seatedStudents.map((s) => [
      s.desk_number,
      s.student_code,
      s.student_name,
      s.grade_level,
      s.course_title || s.exam_name || 'Paper 1',
      '',
      '[   ]',
      s.has_conflict ? `Notice: ${s.conflict_reason}` : '',
    ]),
    styles: { fontSize: 7, cellPadding: 3.5 },
    headStyles: { fillColor: [4, 120, 87], textColor: 255, fontStyle: 'bold' },
    columnStyles: {
      0: { cellWidth: 42, fontStyle: 'bold', halign: 'center' },
      1: { cellWidth: 55, fontStyle: 'bold' },
      2: { cellWidth: 105 },
      3: { cellWidth: 52 },
      4: { cellWidth: 95 },
      5: { cellWidth: 70 },
      6: { cellWidth: 32, halign: 'center' },
      7: { cellWidth: 68 },
    },
    didDrawPage: () => {
      drawSchoolPdfFooter(doc, school, refCode);
    },
  });

  // 5. Proctor Sign-Off & Declaration Section
  let finalY = (doc as unknown as { lastAutoTable?: { finalY: number } }).lastAutoTable?.finalY || 650;
  if (finalY > pageH - 110) {
    doc.addPage();
    finalY = 50;
  }

  doc.setFillColor(248, 250, 252);
  doc.setDrawColor(203, 213, 225);
  doc.roundedRect(margin, finalY + 8, pageW - margin * 2, 48, 3, 3, 'FD');

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(7.5);
  doc.setTextColor(15, 23, 42);
  doc.text('INVIGILATOR / CHIEF PROCTOR DECLARATION', margin + 10, finalY + 19);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(6.5);
  doc.setTextColor(71, 85, 105);
  doc.text('I certify that the candidate desk allocation was verified without unauthorized communication, and all student attendance signatures collected.', margin + 10, finalY + 28);

  doc.text('Chief Invigilator Signature: __________________________', margin + 10, finalY + 44);
  doc.text('Date: ____________', margin + 250, finalY + 44);
  doc.text('Total Present: ______   Absent: ______', margin + 340, finalY + 44);

  await drawResolvedPdfSignatoryBlock(doc, school, 'exam_proctor', finalY + 64);
  drawSchoolPdfFooter(doc, school, refCode);

  const safeTitle = (plan.title || 'seating_plan').replace(/[^a-z0-9_-]/gi, '_').toLowerCase();
  doc.save(`${safeTitle}_proctor_roster.pdf`);
}

/**
 * Generates multi-up 2x4 A4 Printable Adhesive QR Desk Stickers & Hall Badges
 * featuring school crest/name, candidate photo/initials, desk number, and scannable QR code.
 */
export async function downloadExamDeskStickersPdf(
  school: Partial<School> | null | undefined,
  plan: ExamSeatingPlanItem,
  students: Student[] = []
) {
  const occupied = plan.assignments.filter((a) => a && a.student_id > 0);
  if (occupied.length === 0) return;

  const doc = new jsPDF({ orientation: 'portrait', unit: 'pt', format: 'a4' });
  const pageW = doc.internal.pageSize.getWidth();
  const pageH = doc.internal.pageSize.getHeight();
  const margin = 28;
  const colGap = 14;
  const rowGap = 14;
  const cols = 2;
  const rowsPerPage = 4;
  const cardW = (pageW - margin * 2 - colGap) / cols;
  const cardH = (pageH - margin * 2 - 28 - rowGap * (rowsPerPage - 1)) / rowsPerPage;

  const schoolName = (school?.name || 'School Campus').trim();
  const crestUrl = school?.crest_url || school?.logo_url;
  const resolvedCrest = await resolveImageForPdf(crestUrl);
  const schoolInitials = schoolName
    .split(/\s+/)
    .slice(0, 2)
    .map((w) => w[0] || '')
    .join('');

  const studentMap = new Map<number, Student>();
  for (const st of students) {
    studentMap.set(st.id, st);
  }

  // Pre-resolve QR codes & candidate photos in parallel
  const prepared = await Promise.all(
    occupied.map(async (seat) => {
      const payload = seat.qr_code_payload || `EXAMSEAT:${plan.id}:${seat.desk_number}:${seat.student_code}`;
      let qrDataUrl = '';
      try {
        qrDataUrl = await QRCode.toDataURL(payload, { width: 180, margin: 1 });
      } catch {
        qrDataUrl = '';
      }
      const stObj = studentMap.get(seat.student_id);
      const photo = await resolveImageForPdf(stObj?.photo_url);
      return { seat, qrDataUrl, photo };
    })
  );

  for (let i = 0; i < prepared.length; i++) {
    const slotOnPage = i % (cols * rowsPerPage);
    if (i > 0 && slotOnPage === 0) {
      doc.addPage();
    }

    const r = Math.floor(slotOnPage / cols);
    const c = slotOnPage % cols;
    const x = margin + c * (cardW + colGap);
    const y = margin + r * (cardH + rowGap);

    const { seat, qrDataUrl, photo } = prepared[i];

    // Cut border (dashed outer guide)
    doc.setDrawColor(148, 163, 184);
    doc.setLineWidth(0.7);
    doc.setFillColor(255, 255, 255);
    doc.roundedRect(x, y, cardW, cardH, 6, 6, 'FD');

    // Top school strip
    doc.setFillColor(4, 120, 87);
    doc.roundedRect(x, y, cardW, 24, 6, 6, 'F');
    doc.rect(x, y + 12, cardW, 12, 'F');

    if (resolvedCrest) {
      try {
        doc.addImage(resolvedCrest.dataUrl, resolvedCrest.format, x + 6, y + 4, 16, 16);
      } catch {
        // Ignore image fallback
      }
    } else {
      doc.setFillColor(255, 255, 255);
      doc.circle(x + 14, y + 12, 7, 'F');
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(6.5);
      doc.setTextColor(4, 120, 87);
      doc.text(schoolInitials || 'SC', x + 14, y + 14.5, { align: 'center' });
    }

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(7.5);
    doc.setTextColor(255, 255, 255);
    const truncSchool = schoolName.length > 28 ? schoolName.slice(0, 27) + '…' : schoolName;
    doc.text(truncSchool.toUpperCase(), x + 26, y + 11.5);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(6);
    doc.text(`${plan.room_name} · ${plan.exam_date} (${plan.session_time})`, x + 26, y + 19.5);

    // Desk number prominent pill
    doc.setFillColor(15, 23, 42);
    doc.roundedRect(x + 8, y + 31, 66, 22, 4, 4, 'F');
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(6);
    doc.setTextColor(148, 163, 184);
    doc.text('DESK NO.', x + 41, y + 39, { align: 'center' });
    doc.setFontSize(10);
    doc.setTextColor(255, 255, 255);
    doc.text(seat.desk_number, x + 41, y + 49.5, { align: 'center' });

    // Grade pill beside desk number
    doc.setFillColor(240, 253, 244);
    doc.setDrawColor(167, 243, 208);
    doc.roundedRect(x + 80, y + 31, cardW - 156, 22, 4, 4, 'FD');
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(7.5);
    doc.setTextColor(4, 120, 87);
    doc.text(seat.grade_level || 'Candidate', x + 80 + (cardW - 156) / 2, y + 44.5, { align: 'center' });

    // Photo thumbnail (left middle)
    const photoX = x + 8;
    const photoY = y + 60;
    const photoW = 46;
    const photoH = 54;
    doc.setFillColor(241, 245, 249);
    doc.setDrawColor(203, 213, 225);
    doc.roundedRect(photoX, photoY, photoW, photoH, 4, 4, 'FD');
    if (photo) {
      try {
        doc.addImage(photo.dataUrl, photo.format, photoX + 1.5, photoY + 1.5, photoW - 3, photoH - 3);
      } catch {
        // Fallback initials
      }
    } else {
      const stInit = seat.student_name
        .split(/\s+/)
        .slice(0, 2)
        .map((n) => n[0] || '')
        .join('')
        .toUpperCase();
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(13);
      doc.setTextColor(71, 85, 105);
      doc.text(stInit || 'ST', photoX + photoW / 2, photoY + photoH / 2 + 4, { align: 'center' });
    }

    // Candidate details (middle)
    const infoX = photoX + photoW + 8;
    const infoMaxW = cardW - (infoX - x) - 70;
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(9.5);
    doc.setTextColor(15, 23, 42);
    const wrappedName = doc.splitTextToSize(seat.student_name, infoMaxW);
    doc.text(wrappedName.slice(0, 2), infoX, y + 70);

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(7.5);
    doc.setTextColor(4, 120, 87);
    doc.text(`ID: ${seat.student_code}`, infoX, y + 92);

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7);
    doc.setTextColor(71, 85, 105);
    const paperTitle = seat.course_title || seat.exam_name || plan.title;
    const wrappedPaper = doc.splitTextToSize(paperTitle, infoMaxW);
    doc.text(wrappedPaper.slice(0, 2), infoX, y + 104);

    // QR Code on right
    const qrSize = 58;
    const qrX = x + cardW - qrSize - 8;
    const qrY = y + 58;
    if (qrDataUrl) {
      doc.addImage(qrDataUrl, 'PNG', qrX, qrY, qrSize, qrSize);
    }
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(5.5);
    doc.setTextColor(100, 116, 139);
    doc.text('SCAN CHECK-IN', qrX + qrSize / 2, qrY + qrSize + 7, { align: 'center' });

    // Footer verification bar
    doc.setFillColor(248, 250, 252);
    doc.setDrawColor(226, 232, 240);
    doc.line(x + 8, y + cardH - 22, x + cardW - 8, y + cardH - 22);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(6.2);
    doc.setTextColor(71, 85, 105);
    doc.text('Proctor Check: [  ] ID Verified   [  ] Present   Booklets: ____', x + 8, y + cardH - 10);
  }

  drawSchoolPdfFooter(doc, school, `TAGS-${plan.id}`);
  const safeTitle = (plan.title || 'exam_hall').replace(/[^a-z0-9_-]/gi, '_').toLowerCase();
  doc.save(`${safeTitle}_qr_desk_stickers.pdf`);
}

/**
 * Generates an official Student Voice & Safeguarding Triage Report PDF with school letterhead.
 */
export async function downloadStudentVoiceReportPdf(
  school: Partial<School> | null | undefined,
  reports: StudentVoiceReport[],
  subtitle = 'Confidential Safeguarding, Bullying, Welfare & Lost-and-Found Register'
) {
  const doc = new jsPDF({ orientation: 'portrait', unit: 'pt', format: 'a4' });
  const refCode = `VOICE-${new Date().toISOString().slice(0, 10).replace(/-/g, '')}`;
  const startY = await drawSchoolLetterhead(doc, school, {
    title: 'STUDENT VOICE & CAMPUS SAFEGUARDING REGISTER',
    subtitle,
    referenceCode: refCode,
    rightNote: `${reports.length} CASE RECORDS`,
  });

  const openCount = reports.filter((r) => r.status === 'open' || r.status === 'investigating').length;
  const criticalCount = reports.filter((r) => (r.urgency === 'critical' || r.urgency === 'high') && r.status !== 'resolved').length;
  const resolvedCount = reports.filter((r) => r.status === 'resolved' || r.status === 'action_taken').length;

  autoTable(doc, {
    startY,
    margin: { left: 38, right: 38 },
    head: [['Total Submissions', 'Active Investigation', 'High / Critical Unresolved', 'Action Taken / Resolved']],
    body: [[String(reports.length), String(openCount), String(criticalCount), String(resolvedCount)]],
    styles: { fontSize: 8.5, halign: 'center', fontStyle: 'bold', cellPadding: 5 },
    headStyles: { fillColor: [15, 23, 42], textColor: 255, fontSize: 7.5 },
  });

  const tableStartY = ((doc as unknown as { lastAutoTable?: { finalY: number } }).lastAutoTable?.finalY || startY + 40) + 14;

  autoTable(doc, {
    startY: tableStartY,
    margin: { left: 38, right: 38, bottom: 50 },
    head: [['Ticket', 'Category', 'Urgency', 'Title & Summary', 'Reporter', 'Status', 'Action / Resolution']],
    body: reports.map((r) => [
      r.ticket_code,
      r.category.replace(/_/g, ' ').toUpperCase(),
      r.urgency.toUpperCase(),
      `${r.title}\n${r.location ? `@ ${r.location} · ` : ''}${r.incident_date || ''}`,
      r.is_anonymous ? 'Anonymous' : r.reporter_name || 'Named',
      r.status.replace(/_/g, ' ').toUpperCase(),
      r.action_taken || 'Pending admin review',
    ]),
    styles: { fontSize: 7.5, cellPadding: 4.5, overflow: 'linebreak' },
    headStyles: { fillColor: [4, 120, 87], textColor: 255, fontStyle: 'bold' },
    columnStyles: {
      0: { cellWidth: 66, fontStyle: 'bold' },
      1: { cellWidth: 58 },
      2: { cellWidth: 48, fontStyle: 'bold' },
      4: { cellWidth: 64 },
      5: { cellWidth: 64 },
    },
    didDrawPage: () => {
      drawSchoolPdfFooter(doc, school, refCode);
    },
  });

  await drawResolvedPdfSignatoryBlock(doc, school, 'campus_ops');
  drawSchoolPdfFooter(doc, school, refCode);
  doc.save(`${(school?.slug || 'school').replace(/[^a-z0-9_-]/gi, '_')}_student_voice_register.pdf`);
}

export interface GenericTablePdfOptions {
  title: string;
  subtitle?: string;
  refCode?: string;
  columns: string[];
  rows: Array<Array<string | number>>;
  rightAlignedCols?: number[];
  summaryPairs?: Array<{ label: string; value: string }>;
  filename: string;
  landscape?: boolean;
  signatoryCategory?: PdfSignatoryCategory;
}

/**
 * Generates any tabular School Report PDF on the All Reports Hub cleanly wrapped
 * in the official School Letterhead, School Crest/Logo, and Footer stamp.
 */
export async function downloadGenericTablePdf(
  school: Partial<School> | null | undefined,
  opts: GenericTablePdfOptions
) {
  const doc = new jsPDF({
    orientation: opts.landscape ? 'landscape' : 'portrait',
    unit: 'pt',
    format: 'a4',
  });
  const refCode = opts.refCode || `RPT-${new Date().toISOString().slice(0, 10).replace(/-/g, '')}`;

  let currentY = await drawSchoolLetterhead(doc, school, {
    title: opts.title,
    subtitle: opts.subtitle,
    referenceCode: refCode,
  });

  if (opts.summaryPairs && opts.summaryPairs.length > 0) {
    autoTable(doc, {
      startY: currentY,
      margin: { left: 38, right: 38 },
      head: [opts.summaryPairs.map((p) => p.label)],
      body: [opts.summaryPairs.map((p) => p.value)],
      styles: { fontSize: 8.5, halign: 'center', fontStyle: 'bold', cellPadding: 5 },
      headStyles: { fillColor: [15, 23, 42], textColor: 255, fontSize: 7.5 },
    });
    currentY = ((doc as unknown as { lastAutoTable?: { finalY: number } }).lastAutoTable?.finalY || currentY + 42) + 14;
  }

  const columnStyles: Record<number, { halign?: 'left' | 'center' | 'right' }> = {};
  for (const idx of opts.rightAlignedCols || []) {
    columnStyles[idx] = { halign: 'right' };
  }

  autoTable(doc, {
    startY: currentY,
    margin: { left: 38, right: 38, bottom: 52 },
    head: [opts.columns],
    body: opts.rows.length > 0 ? opts.rows : [['No matching records available for this filter.', ...opts.columns.slice(1).map(() => '')]],
    styles: { fontSize: 8, cellPadding: 4.5, overflow: 'linebreak' },
    headStyles: { fillColor: [4, 120, 87], textColor: 255, fontStyle: 'bold' },
    columnStyles,
    didDrawPage: () => {
      drawSchoolPdfFooter(doc, school, refCode);
    },
  });

  await drawResolvedPdfSignatoryBlock(doc, school, opts.signatoryCategory || 'general_executive');
  drawSchoolPdfFooter(doc, school, refCode);
  doc.save(opts.filename.endsWith('.pdf') ? opts.filename : `${opts.filename}.pdf`);
}

/**
 * Generates an Official Multi-Term Academic Transcript PDF (distinct from single-term Terminal Report Cards)
 * featuring chronological term coursework, Term & Cumulative GPAs (4.00 scale), registrar seal/signature,
 * verification barcode, and Alumni/Student standing attestation.
 */
export async function downloadOfficialTranscriptPdf(
  transcript: OfficialTranscriptRecord,
  schoolOverride?: Partial<School> | null
) {
  const doc = new jsPDF({ orientation: 'portrait', unit: 'pt', format: 'a4' });
  const pageW = doc.internal.pageSize.getWidth();
  const pageH = doc.internal.pageSize.getHeight();
  const margin = 38;
  const school = { ...transcript.school, ...(schoolOverride || {}) };
  const refCode = transcript.cumulative.verificationCode;

  let currentY = await drawSchoolLetterhead(doc, school, {
    title: 'OFFICIAL ACADEMIC TRANSCRIPT',
    subtitle: `${transcript.student.is_alumni ? 'GRADUATE / ALUMNI ACADEMIC RECORD' : 'CUMULATIVE INSTITUTIONAL ACADEMIC RECORD'} · OFFICE OF THE ACADEMIC REGISTRAR`,
    referenceCode: refCode,
    rightNote: `Control No: ${refCode}`,
  });

  // Candidate / Alumni Profile Grid
  autoTable(doc, {
    startY: currentY,
    margin: { left: margin, right: margin },
    theme: 'grid',
    styles: { fontSize: 8.2, cellPadding: 4.5, textColor: [15, 23, 42], lineColor: [203, 213, 225] },
    columnStyles: {
      0: { fontStyle: 'bold', fillColor: [248, 250, 252], cellWidth: 92 },
      1: { cellWidth: 162 },
      2: { fontStyle: 'bold', fillColor: [248, 250, 252], cellWidth: 96 },
      3: { cellWidth: 'auto' },
    },
    body: [
      [
        'Full Name',
        `${transcript.student.first_name} ${transcript.student.last_name}`.toUpperCase(),
        'Student / Alumni ID',
        transcript.student.student_code,
      ],
      [
        'Class / Level',
        `${transcript.student.grade_level}${transcript.student.section ? ` (${transcript.student.section})` : ''}`,
        'Academic Status',
        transcript.student.is_alumni ? 'Graduated · Alumni Record' : transcript.student.status,
      ],
      [
        'Admission Form',
        transcript.student.admission_form_no || '—',
        'Date of Birth / Gender',
        `${transcript.student.date_of_birth || '—'} · ${transcript.student.gender || '—'}`,
      ],
      [
        'Enrolled Since',
        transcript.student.enrollment_date || '—',
        'Recipient / Purpose',
        transcript.request?.destination || 'Official Institutional Record',
      ],
    ],
  });

  currentY = ((doc as unknown as { lastAutoTable?: { finalY: number } }).lastAutoTable?.finalY || currentY + 75) + 12;

  if (transcript.terms.length === 0) {
    doc.setFont('helvetica', 'italic');
    doc.setFontSize(9);
    doc.setTextColor(100, 116, 139);
    doc.text('No finalized coursework grades have been posted to this academic record yet.', margin, currentY + 12);
    currentY += 32;
  } else {
    for (const termBlock of transcript.terms) {
      if (currentY > pageH - 165) {
        doc.addPage();
        currentY = 44;
      }

      // Term Header Strip
      doc.setFillColor(15, 23, 42);
      doc.rect(margin, currentY, pageW - margin * 2, 18, 'F');
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(8.5);
      doc.setTextColor(255, 255, 255);
      doc.text(`${termBlock.academicYear} · ${termBlock.term.toUpperCase()}`, margin + 8, currentY + 12);
      doc.text(
        `Courses: ${termBlock.creditsCount}   |   Term Mean: ${termBlock.termAverage.toFixed(1)}%   |   Term GPA: ${termBlock.termGpa.toFixed(2)} / 4.00`,
        pageW - margin - 8,
        currentY + 12,
        { align: 'right' }
      );
      currentY += 18;

      autoTable(doc, {
        startY: currentY,
        margin: { left: margin, right: margin, bottom: 52 },
        head: [['Code', 'Course / Subject Title', 'Class (30%)', 'Exam (70%)', 'Total (%)', 'WAEC/GES Grade', 'GP', 'Status']],
        body: termBlock.courses.map((c) => [
          c.courseCode,
          c.courseTitle,
          c.classScore.toFixed(1),
          c.examScore.toFixed(1),
          c.totalScore.toFixed(1),
          c.letterGrade,
          c.gradePoint.toFixed(1),
          c.status,
        ]),
        styles: { fontSize: 7.8, cellPadding: 3.8, textColor: [15, 23, 42] },
        headStyles: { fillColor: [4, 120, 87], textColor: 255, fontStyle: 'bold', fontSize: 7.5 },
        alternateRowStyles: { fillColor: [248, 250, 252] },
        columnStyles: {
          0: { cellWidth: 54, fontStyle: 'bold' },
          2: { halign: 'right', cellWidth: 48 },
          3: { halign: 'right', cellWidth: 48 },
          4: { halign: 'right', cellWidth: 46, fontStyle: 'bold' },
          5: { halign: 'center', cellWidth: 72 },
          6: { halign: 'right', cellWidth: 32, fontStyle: 'bold' },
          7: { halign: 'center', cellWidth: 36 },
        },
        didDrawPage: () => {
          drawSchoolPdfFooter(doc, school, refCode);
        },
      });

      currentY = ((doc as unknown as { lastAutoTable?: { finalY: number } }).lastAutoTable?.finalY || currentY + 60) + 10;
    }
  }

  if (currentY > pageH - 175) {
    doc.addPage();
    currentY = 44;
  }

  // Cumulative Academic Summary Box
  autoTable(doc, {
    startY: currentY,
    margin: { left: margin, right: margin },
    head: [['Total Courses Assessed', 'Cumulative Average', 'Cumulative GPA (4.00)', 'Academic Standing']],
    body: [[
      String(transcript.cumulative.totalCourses),
      `${transcript.cumulative.cumulativeAverage.toFixed(1)}%`,
      transcript.cumulative.cumulativeGpa.toFixed(2),
      transcript.cumulative.standing,
    ]],
    styles: { fontSize: 8.8, halign: 'center', fontStyle: 'bold', cellPadding: 5.5 },
    headStyles: { fillColor: [15, 23, 42], textColor: 255, fontSize: 7.5 },
  });

  currentY = ((doc as unknown as { lastAutoTable?: { finalY: number } }).lastAutoTable?.finalY || currentY + 48) + 10;

  // Conduct & Grading Key Box
  doc.setFillColor(248, 250, 252);
  doc.setDrawColor(203, 213, 225);
  doc.roundedRect(margin, currentY, pageW - margin * 2, 34, 4, 4, 'FD');
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(7.5);
  doc.setTextColor(15, 23, 42);
  doc.text('CONDUCT & REGISTRAR OBSERVATIONS:', margin + 8, currentY + 12);
  doc.setFont('helvetica', 'normal');
  doc.setTextColor(51, 65, 85);
  doc.text(doc.splitTextToSize(transcript.cumulative.conductSummary, pageW - margin * 2 - 16).slice(0, 1), margin + 8, currentY + 23);
  doc.setFontSize(6.8);
  doc.setTextColor(100, 116, 139);
  doc.text('Scale: 80–100 (4.0) · 75–79 (3.7) · 70–74 (3.3) · 65–69 (3.0) · 60–64 (2.7) · 55–59 (2.3) · 50–54 (2.0) · 40–49 (1.0–1.5) · <40 (Fail)', margin + 8, currentY + 31);

  currentY += 48;

  // Verification Barcode + Dual Academic / Headmaster Signatures
  drawVectorBarcode(doc, margin, currentY + 6, 128, 22, refCode);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(7);
  doc.setTextColor(71, 85, 105);
  doc.text(`VERIFY CODE: ${refCode}`, margin, currentY + 38);

  const { headmaster, secondary } = resolveEffectiveSignatoryPair(school, 'academic_reports');
  const [resolvedHeadSig, resolvedSecSig] = await Promise.all([
    resolveImageForPdf(headmaster.signatureUrl || school.head_teacher_signature_url),
    resolveImageForPdf(secondary?.signatureUrl),
  ]);

  if (secondary) {
    const regBoxX = margin + 150;
    const regBoxW = 165;
    if (resolvedSecSig) {
      try {
        doc.addImage(resolvedSecSig.dataUrl, resolvedSecSig.format, regBoxX + 35, currentY - 6, 95, 26);
      } catch {
        // Ignore signature render failure
      }
    }
    doc.setDrawColor(100, 116, 139);
    doc.setLineWidth(0.7);
    doc.line(regBoxX, currentY + 24, regBoxX + regBoxW, currentY + 24);
    doc.setFont('times', 'bold');
    doc.setFontSize(8.2);
    doc.setTextColor(15, 23, 42);
    doc.text(secondary.name || secondary.roleLabel, regBoxX + regBoxW / 2, currentY + 35, { align: 'center' });
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7);
    doc.setTextColor(100, 116, 139);
    doc.text(secondary.roleLabel, regBoxX + regBoxW / 2, currentY + 45, { align: 'center' });
  }

  const sigBoxX = pageW - margin - 175;
  if (resolvedHeadSig) {
    try {
      doc.addImage(resolvedHeadSig.dataUrl, resolvedHeadSig.format, sigBoxX + 40, currentY - 6, 95, 26);
    } catch {
      // Ignore signature render failure
    }
  }
  doc.setDrawColor(100, 116, 139);
  doc.setLineWidth(0.7);
  doc.line(sigBoxX, currentY + 24, pageW - margin, currentY + 24);
  doc.setFont('times', 'bold');
  doc.setFontSize(8.2);
  doc.setTextColor(15, 23, 42);
  doc.text(headmaster.name || 'Headmaster / Principal', sigBoxX + 87, currentY + 35, { align: 'center' });
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(7);
  doc.setTextColor(4, 120, 87);
  doc.text(`${headmaster.roleLabel} · ${transcript.cumulative.issuedDate}`, sigBoxX + 87, currentY + 45, { align: 'center' });

  drawSchoolPdfFooter(doc, school, refCode);
  const safeCode = transcript.student.student_code.replace(/[^a-z0-9_-]/gi, '_');
  doc.save(`${safeCode}_official_academic_transcript.pdf`);
}

/**
 * Generates an official monthly Staff & Worker Payslip Voucher PDF with
 * automatic Payroll Officer / Accountant + mandatory Headmaster signatures.
 */
export async function downloadStaffPayslipPdf(
  school: Partial<School> | null | undefined,
  record: PayrollRecord
) {
  const doc = new jsPDF({ orientation: 'portrait', unit: 'pt', format: 'a4' });
  const margin = 38;
  const refCode = `PAY-${record.employee_code}-${record.pay_month}`;
  const currency = school?.currency || 'GHS';
  const fmt = (n: number) => `${currency} ${Number(n || 0).toFixed(2)}`;

  let currentY = await drawSchoolLetterhead(doc, school, {
    title: 'OFFICIAL STAFF SALARY PAYSLIP VOUCHER',
    subtitle: `Pay Period: ${record.pay_month} · Category: ${record.staff_type}`,
    referenceCode: refCode,
    rightNote: record.status === 'Paid' ? `PAID ${record.paid_at || ''}` : 'PENDING DISBURSEMENT',
  });

  autoTable(doc, {
    startY: currentY,
    margin: { left: margin, right: margin },
    theme: 'grid',
    styles: { fontSize: 8.5, cellPadding: 5, textColor: [15, 23, 42], lineColor: [203, 213, 225] },
    columnStyles: {
      0: { fontStyle: 'bold', fillColor: [248, 250, 252], cellWidth: 100 },
      1: { cellWidth: 160 },
      2: { fontStyle: 'bold', fillColor: [248, 250, 252], cellWidth: 100 },
      3: { cellWidth: 'auto' },
    },
    body: [
      ['Staff Name', record.staff_name, 'Employee Code', record.employee_code],
      ['Department', record.department, 'Designation', record.designation],
      ['Staff Type', record.staff_type, 'Pay Month', record.pay_month],
      ['Payment Status', record.status, 'Paid Date', record.paid_at || 'Pending Disbursement'],
    ],
  });

  currentY = ((doc as unknown as { lastAutoTable?: { finalY: number } }).lastAutoTable?.finalY || currentY + 90) + 14;

  const earningsRows: Array<[string, string, string]> = [
    ['Basic Monthly Salary', 'Base Pay', fmt(record.basic_salary)],
    ['Monthly Allowances', 'Transport / Housing / Responsibility', `+${fmt(record.allowances)}`],
  ];
  if (Number(record.overtime_pay || 0) > 0) {
    earningsRows.push([
      `Overtime Pay (${record.overtime_hours || 0} hrs)`,
      'Verified Attendance Overtime',
      `+${fmt(record.overtime_pay || 0)}`,
    ]);
  }
  earningsRows.push(['Statutory / Standard Deductions', 'Tax, SSNIT & Advances', `-${fmt(record.deductions)}`]);
  if (Number(record.late_deduction || 0) > 0) {
    earningsRows.push([
      `Late Check-In Adjustment (${record.late_days || 0} days)`,
      'Attendance Synchronization',
      `-${fmt(record.late_deduction || 0)}`,
    ]);
  }
  if (Number(record.absent_deduction || 0) > 0) {
    earningsRows.push([
      `Unexcused Absence Deduction (${record.absent_days || 0} days)`,
      'Attendance Synchronization',
      `-${fmt(record.absent_deduction || 0)}`,
    ]);
  }
  earningsRows.push(['NET SALARY PAYABLE', 'Total Take-Home Disbursement', fmt(record.net_pay)]);

  autoTable(doc, {
    startY: currentY,
    margin: { left: margin, right: margin },
    head: [['Compensation / Deduction Component', 'Notes', `Amount (${currency})`]],
    body: earningsRows,
    styles: { fontSize: 8.8, cellPadding: 6 },
    headStyles: { fillColor: [4, 120, 87], textColor: 255, fontStyle: 'bold' },
    columnStyles: {
      2: { halign: 'right', fontStyle: 'bold', cellWidth: 115 },
    },
  });

  await drawResolvedPdfSignatoryBlock(doc, school, 'payroll_payslip');
  drawSchoolPdfFooter(doc, school, refCode);
  doc.save(`${record.employee_code}_${record.pay_month}_payslip.pdf`);
}



