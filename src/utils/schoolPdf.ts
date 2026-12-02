import jsPDF from 'jspdf';
import autoTable from 'jspdf-autotable';
import type {
  AnalyticsSummary,
  ExamSeatingPlanItem,
  FeeInvoice,
  GlobalAnalyticsExportResponse,
  OverviewData,
  School,
  SchoolClass,
  Student,
} from '../types';

export interface ResolvedPdfImage {
  dataUrl: string;
  format: 'PNG' | 'JPEG';
}

const IMAGE_CACHE = new Map<string, ResolvedPdfImage | null>();

export async function resolveImageForPdf(url?: string | null): Promise<ResolvedPdfImage | null> {
  const clean = typeof url === 'string' ? url.trim() : '';
  if (!clean) return null;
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

  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const el = new Image();
      if (!clean.startsWith('data:') && !clean.startsWith('/')) {
        el.crossOrigin = 'anonymous';
      }
      el.onload = () => resolve(el);
      el.onerror = () => reject(new Error('Image load failed'));
      el.src = clean;
    });

    const maxSide = 320;
    const scale = Math.min(1, maxSide / Math.max(img.naturalWidth || 1, img.naturalHeight || 1));
    const w = Math.max(1, Math.round((img.naturalWidth || 120) * scale));
    const h = Math.max(1, Math.round((img.naturalHeight || 120) * scale));

    const canvas = document.createElement('canvas');
    canvas.width = w;
    canvas.height = h;
    const ctx = canvas.getContext('2d');
    if (!ctx) {
      IMAGE_CACHE.set(clean, null);
      return null;
    }
    ctx.drawImage(img, 0, 0, w, h);
    const pngDataUrl = canvas.toDataURL('image/png');
    const resolved: ResolvedPdfImage = { dataUrl: pngDataUrl, format: 'PNG' };
    IMAGE_CACHE.set(clean, resolved);
    return resolved;
  } catch {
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

  // Divider lines
  const ruleY = 90;
  doc.setDrawColor(15, 23, 42);
  doc.setLineWidth(1.2);
  doc.line(margin, ruleY, pageW - margin, ruleY);
  doc.setDrawColor(4, 120, 87);
  doc.setLineWidth(0.6);
  doc.line(margin, ruleY + 2.5, pageW - margin, ruleY + 2.5);

  // Report / Document Title Row
  let nextY = ruleY + 18;
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(12);
  doc.setTextColor(15, 23, 42);
  doc.text(opts.title.toUpperCase(), margin, nextY);

  const rightMeta =
    opts.rightNote ||
    [
      opts.referenceCode ? `Ref: ${opts.referenceCode}` : '',
      `Generated: ${new Date().toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' })}`,
    ]
      .filter(Boolean)
      .join(' · ');
  if (rightMeta) {
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8);
    doc.setTextColor(100, 116, 139);
    doc.text(rightMeta, pageW - margin, nextY, { align: 'right' });
  }

  if (opts.subtitle) {
    nextY += 13;
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8.5);
    doc.setTextColor(71, 85, 105);
    const wrapped = doc.splitTextToSize(opts.subtitle, pageW - margin * 2);
    doc.text(wrapped, margin, nextY);
    nextY += wrapped.length * 11 + 4;
  } else {
    nextY += 12;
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

  // Signature Footer Row (matching "Prepared by..........   Signature.......... / Finance Officer")
  const sigY = Math.min(pageH - 95, sy + 32);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(9);
  doc.setTextColor(15, 23, 42);
  doc.text('Prepared by........................................................', margin + 12, sigY);
  if (preparedBy) {
    doc.setFont('helvetica', 'italic');
    doc.setFontSize(8);
    doc.setTextColor(71, 85, 105);
    doc.text(preparedBy, margin + 88, sigY - 4);
  }

  const rightSigX = pageW - margin - 210;
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(9);
  doc.setTextColor(15, 23, 42);
  doc.text('Signature........................................................', rightSigX, sigY);
  doc.text('Finance Officer', rightSigX + 108, sigY + 14, { align: 'center' });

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

  // Signature image if uploaded
  const resolvedSig = await resolveImageForPdf(school?.head_teacher_signature_url);
  if (resolvedSig) {
    try {
      doc.addImage(resolvedSig.dataUrl, resolvedSig.format, margin, closingY + 8, 96, 30);
    } catch {
      // Fallback vector signature flourish
      doc.setDrawColor(30, 41, 59);
      doc.setLineWidth(0.9);
      doc.line(margin, closingY + 28, margin + 88, closingY + 22);
    }
  } else {
    doc.setFont('times', 'bolditalic');
    doc.setFontSize(14);
    doc.setTextColor(30, 41, 59);
    doc.text(registrarName || 'Headmaster / Registrar', margin, closingY + 28);
  }

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8.8);
  doc.setTextColor(15, 23, 42);
  doc.text(registrarName || 'Office of the Headmaster / Registrar', margin, closingY + 50);
  doc.text(`(Admissions & Academic Affairs)`, margin, closingY + 61);
  doc.text(`for: ${schoolName.toUpperCase()}`, margin, closingY + 78);
  doc.text('cc: Finance Officer', margin, closingY + 95);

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

  drawSchoolPdfFooter(doc, school, refCode);

  const safeTitle = (plan.title || 'seating_plan').replace(/[^a-z0-9_-]/gi, '_').toLowerCase();
  doc.save(`${safeTitle}_proctor_roster.pdf`);
}

