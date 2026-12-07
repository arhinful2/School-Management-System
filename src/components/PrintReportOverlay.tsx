import React, { useState, useRef, useEffect, useCallback } from 'react';
import { createPortal } from 'react-dom';
import {
  Printer,
  Download,
  FileSpreadsheet,
  X,
  Check,
  Copy,
  Sliders,
  ShieldCheck,
  Maximize2,
  Minimize2,
  Info,
  CheckCircle2,
} from 'lucide-react';
import jsPDF from 'jspdf';
import autoTable from 'jspdf-autotable';
import { usePrintReport } from '../context/PrintReportContext';
import { drawSchoolLetterhead, drawSchoolPdfFooter, resolveImageForPdf } from '../utils/schoolPdf';

export function PrintReportOverlay() {
  const { isOpen, payload, closePrintReport } = usePrintReport();
  const [orientation, setOrientation] = useState<'portrait' | 'landscape'>('portrait');
  const [colorMode, setColorMode] = useState<'color' | 'monochrome'>('color');
  const [showKpis, setShowKpis] = useState(true);
  const [showCharts, setShowCharts] = useState(true);
  const [showTable, setShowTable] = useState(true);
  const [showSignatures, setShowSignatures] = useState(true);
  const [copied, setCopied] = useState(false);
  const [printBlockedNotice, setPrintBlockedNotice] = useState(false);
  const [generatingPdf, setGeneratingPdf] = useState(false);
  const [zoomLevel, setZoomLevel] = useState<'normal' | 'fit'>('normal');

  const chartCanvasRef = useRef<HTMLCanvasElement | null>(null);

  // Close on Escape key
  useEffect(() => {
    if (!isOpen) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        closePrintReport();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isOpen, closePrintReport]);

  if (!isOpen || !payload) return null;

  const schoolName = payload.schoolName || 'School Management System';
  const schoolDistrict = payload.schoolDistrict || 'Ghana';
  const schoolAddress = payload.schoolAddress || '';
  const schoolPhone = payload.schoolPhone || '';
  const schoolEmail = payload.schoolEmail || '';
  const schoolLogoUrl = payload.schoolLogoUrl || '';
  const schoolMotto = payload.schoolMotto || 'Knowledge, Integrity, Excellence';
  const academicYear = payload.academicYear || '2025/2026 Academic Session';
  const term = payload.term || 'Term 3';
  const referenceCode = payload.referenceCode || `REP-${Date.now().toString().slice(-6)}`;
  const dateStr = payload.date || new Date().toLocaleDateString('en-GB');

  // Trigger browser print with multi-tier fallback
  const handlePrint = () => {
    setPrintBlockedNotice(false);
    document.body.classList.add('print-active');

    try {
      // 1. Try iframe print for clean background isolation
      const iframe = document.createElement('iframe');
      iframe.style.position = 'fixed';
      iframe.style.right = '0';
      iframe.style.bottom = '0';
      iframe.style.width = '0';
      iframe.style.height = '0';
      iframe.style.border = '0';
      document.body.appendChild(iframe);

      const printRoot = document.getElementById('print-document-root');
      const doc = iframe.contentDocument || iframe.contentWindow?.document;
      const safeTitle = `${payload.title} - ${schoolName}`
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;');

      if (doc && printRoot) {
        doc.open();
        doc.write(`<!DOCTYPE html><html><head><title>${safeTitle}</title><style>@page { size: A4 ${orientation === 'landscape' ? 'landscape' : 'portrait'}; margin: 12mm; } * { box-sizing: border-box; -webkit-print-color-adjust: exact; print-color-adjust: exact; } body { font-family: system-ui, -apple-system, sans-serif; margin: 0; padding: 0; background: #fff; color: #0f172a; font-size: 11px; } table { width: 100%; border-collapse: collapse; margin-top: 10px; } th, td { border: 1px solid #cbd5e1; padding: 6px 8px; text-align: left; } th { background-color: ${colorMode === 'color' ? '#047857' : '#334155'}; color: #fff; font-weight: 700; } .kpi-box { border: 1px solid #cbd5e1; padding: 10px; border-radius: 6px; background: #f8fafc; } .no-break { page-break-inside: avoid; }</style></head><body></body></html>`);
        doc.close();
        const cloned = doc.importNode(printRoot, true);
        doc.body.appendChild(cloned);

        setTimeout(() => {
          try {
            iframe.contentWindow?.focus();
            iframe.contentWindow?.print();
            setTimeout(() => {
              if (document.body.contains(iframe)) {
                document.body.removeChild(iframe);
              }
              document.body.classList.remove('print-active');
            }, 1500);
          } catch {
            // If iframe.print() was suppressed by browser security
            setPrintBlockedNotice(true);
            document.body.classList.remove('print-active');
            window.print();
          }
        }, 300);
      } else {
        // Direct window print fallback
        window.print();
        document.body.classList.remove('print-active');
      }
    } catch {
      setPrintBlockedNotice(true);
      document.body.classList.remove('print-active');
    }
  };

  // Generate and download Vector PDF
  const handleDownloadPdf = async () => {
    setGeneratingPdf(true);
    try {
      const doc = new jsPDF({
        orientation: orientation === 'landscape' ? 'landscape' : 'portrait',
        unit: 'pt',
        format: 'a4',
      });

      const pageWidth = doc.internal.pageSize.getWidth();
      const pageHeight = doc.internal.pageSize.getHeight();
      const margin = 36;
      let currentY = margin;

      // Primary theme color
      const primaryRgb: [number, number, number] = colorMode === 'color' ? [4, 120, 87] : [30, 41, 59];
      const accentRgb: [number, number, number] = colorMode === 'color' ? [16, 185, 129] : [71, 85, 105];

      // Official School Letterhead with Logo / Crest & Full School Details
      currentY = await drawSchoolLetterhead(
        doc,
        {
          name: schoolName,
          district: schoolDistrict,
          address: schoolAddress || schoolDistrict,
          phone: schoolPhone,
          email: schoolEmail,
          motto: schoolMotto,
          academic_year: academicYear,
          current_term: term,
          crest_url: schoolLogoUrl,
          logo_url: schoolLogoUrl,
        },
        {
          title: payload.title,
          subtitle: payload.subtitle,
          referenceCode,
          rightNote: `Ref: ${referenceCode} · ${dateStr}`,
        }
      );

      // Executive KPIs
      if (showKpis && payload.kpis && payload.kpis.length > 0) {
        doc.setFont('helvetica', 'bold');
        doc.setFontSize(10);
        doc.setTextColor(...primaryRgb);
        doc.text('EXECUTIVE KEY METRICS', margin, currentY);
        currentY += 10;

        const kpiCount = Math.min(payload.kpis.length, 4);
        const cardGap = 10;
        const cardWidth = (pageWidth - margin * 2 - cardGap * (kpiCount - 1)) / kpiCount;
        const cardHeight = 44;

        payload.kpis.slice(0, 4).forEach((kpi, idx) => {
          const cardX = margin + idx * (cardWidth + cardGap);
          doc.setFillColor(248, 250, 252);
          doc.setDrawColor(226, 232, 240);
          doc.roundedRect(cardX, currentY, cardWidth, cardHeight, 4, 4, 'FD');

          doc.setFont('helvetica', 'normal');
          doc.setFontSize(8);
          doc.setTextColor(100, 116, 139);
          doc.text(kpi.label, cardX + 8, currentY + 14);

          doc.setFont('helvetica', 'bold');
          doc.setFontSize(12);
          doc.setTextColor(15, 23, 42);
          doc.text(String(kpi.value), cardX + 8, currentY + 28);

          if (kpi.change) {
            doc.setFont('helvetica', 'bold');
            doc.setFontSize(7);
            if (colorMode === 'color') {
              doc.setTextColor(kpi.positive ? 4 : 180, kpi.positive ? 120 : 83, kpi.positive ? 87 : 9);
            } else {
              doc.setTextColor(71, 85, 105);
            }
            doc.text(kpi.change, cardX + 8, currentY + 38);
          }
        });

        currentY += cardHeight + 18;
      }

      // Render Charts if requested
      if (showCharts && payload.charts && payload.charts.length > 0) {
        const chart = payload.charts[0];
        doc.setFont('helvetica', 'bold');
        doc.setFontSize(10);
        doc.setTextColor(...primaryRgb);
        doc.text(`VISUAL DISTRIBUTION: ${chart.title.toUpperCase()}`, margin, currentY);
        currentY += 12;

        const chartHeight = 110;
        const chartWidth = pageWidth - margin * 2;

        // Draw Chart Container
        doc.setFillColor(255, 255, 255);
        doc.setDrawColor(226, 232, 240);
        doc.roundedRect(margin, currentY, chartWidth, chartHeight, 4, 4, 'FD');

        const dataPoints = chart.data.slice(0, 7);
        const maxVal = Math.max(1, ...dataPoints.map((d) => Math.max(d.value, d.secondary || 0)));

        if (chart.type === 'pie') {
          // Clean vector representation of pie sectors or distribution meters
          const meterX = margin + 18;
          let meterY = currentY + 22;
          dataPoints.slice(0, 5).forEach((dp, i) => {
            const pct = Math.round((dp.value / maxVal) * 100);
            doc.setFont('helvetica', 'normal');
            doc.setFontSize(8);
            doc.setTextColor(51, 65, 85);
            doc.text(`${dp.name}: ${dp.value} (${pct}%)`, meterX, meterY);

            // Bar indicator
            doc.setFillColor(241, 245, 249);
            doc.rect(meterX + 160, meterY - 7, 200, 8, 'F');
            doc.setFillColor(...primaryRgb);
            doc.rect(meterX + 160, meterY - 7, Math.max(4, (200 * pct) / 100), 8, 'F');

            meterY += 16;
          });
        } else {
          // Bar Chart representation
          const barCount = dataPoints.length;
          const barSlotWidth = (chartWidth - 40) / barCount;
          const barWidth = Math.min(32, barSlotWidth * 0.65);

          // Baseline
          const baseY = currentY + chartHeight - 24;
          doc.setDrawColor(203, 213, 225);
          doc.line(margin + 16, baseY, margin + chartWidth - 16, baseY);

          dataPoints.forEach((dp, i) => {
            const barH = Math.max(6, ((chartHeight - 48) * dp.value) / maxVal);
            const barX = margin + 24 + i * barSlotWidth + (barSlotWidth - barWidth) / 2;
            const barY = baseY - barH;

            // Draw Bar
            doc.setFillColor(...primaryRgb);
            doc.rect(barX, barY, barWidth, barH, 'F');

            // Draw Value on top
            doc.setFont('helvetica', 'bold');
            doc.setFontSize(7);
            doc.setTextColor(30, 41, 59);
            doc.text(String(dp.value), barX + barWidth / 2, barY - 3, { align: 'center' });

            // Draw Name Below
            doc.setFont('helvetica', 'normal');
            doc.setFontSize(7);
            doc.setTextColor(100, 116, 139);
            const shortName = dp.name.length > 12 ? `${dp.name.slice(0, 10)}..` : dp.name;
            doc.text(shortName, barX + barWidth / 2, baseY + 11, { align: 'center' });
          });
        }

        currentY += chartHeight + 16;
      }

      // Render Table via autoTable
      if (showTable && payload.table && payload.table.columns && payload.table.rows.length > 0) {
        autoTable(doc, {
          startY: currentY,
          head: [payload.table.columns],
          body: payload.table.rows.map((row) => row.map((cell) => String(cell))),
          theme: 'grid',
          headStyles: {
            fillColor: primaryRgb,
            textColor: [255, 255, 255],
            fontStyle: 'bold',
            fontSize: 8,
            cellPadding: 5,
          },
          bodyStyles: {
            textColor: [15, 23, 42],
            fontSize: 8,
            cellPadding: 4.5,
          },
          alternateRowStyles: {
            fillColor: [248, 250, 252],
          },
          margin: { left: margin, right: margin, bottom: 48 },
        });

        // Update currentY after table
        // @ts-expect-error autoTable adds lastAutoTable to doc
        currentY = doc.lastAutoTable?.finalY ? doc.lastAutoTable.finalY + 16 : currentY + 100;
      }

      // Render Signatures & Seals
      if (showSignatures) {
        // Check if we need a new page for signatures
        if (currentY > pageHeight - 110) {
          doc.addPage();
          currentY = margin + 20;
        }

        doc.setFont('helvetica', 'bold');
        doc.setFontSize(9);
        doc.setTextColor(...primaryRgb);
        doc.text('OFFICIAL VERIFICATION & SIGNATURES', margin, currentY);
        currentY += 16;

        const sigWidth = (pageWidth - margin * 2 - 40) / 3;

        const signatories = [
          { title: 'PREPARED BY', name: payload.preparedBy || 'System Administrator / Records' },
          { title: 'VERIFIED BY', name: payload.verifiedBy || 'Dean of Academics / Supervisor' },
          { title: 'APPROVED BY', name: payload.approvedBy || 'Head of Institution / Principal' },
        ];

        signatories.forEach((sig, idx) => {
          const sigX = margin + idx * (sigWidth + 20);
          doc.setDrawColor(148, 163, 184);
          doc.setLineDashPattern([2, 2], 0);
          doc.line(sigX, currentY + 24, sigX + sigWidth, currentY + 24);
          doc.setLineDashPattern([], 0);

          doc.setFont('helvetica', 'bold');
          doc.setFontSize(7.5);
          doc.setTextColor(30, 41, 59);
          doc.text(sig.title, sigX + sigWidth / 2, currentY + 34, { align: 'center' });

          doc.setFont('helvetica', 'normal');
          doc.setFontSize(7);
          doc.setTextColor(100, 116, 139);
          doc.text(sig.name, sigX + sigWidth / 2, currentY + 44, { align: 'center' });
        });

        // Official Head Signature image if configured
        const headSig = await resolveImageForPdf(payload.headSignatureUrl);
        if (headSig) {
          try {
            const headSigX = margin + 2 * (sigWidth + 20) + sigWidth / 2 - 36;
            doc.addImage(headSig.dataUrl, headSig.format, headSigX, currentY + 2, 72, 20);
          } catch {
            // ignore optional signature image failure
          }
        }

        // Official Seal Circle Stamp
        const sealX = pageWidth - margin - 36;
        const sealY = currentY + 22;
        doc.setDrawColor(...accentRgb);
        doc.setLineWidth(1.5);
        doc.circle(sealX, sealY, 22, 'S');
        doc.setFont('helvetica', 'bold');
        doc.setFontSize(5.5);
        doc.setTextColor(...primaryRgb);
        doc.text('OFFICIAL SEAL', sealX, sealY - 4, { align: 'center' });
        doc.text('VERIFIED', sealX, sealY + 3, { align: 'center' });
        doc.text(schoolName.slice(0, 16).toUpperCase(), sealX, sealY + 10, { align: 'center' });

        currentY += 56;
      }

      drawSchoolPdfFooter(
        doc,
        {
          name: schoolName,
          district: schoolDistrict,
          address: schoolAddress,
          phone: schoolPhone,
          email: schoolEmail,
        },
        referenceCode
      );

      // Trigger direct PDF blob download
      const safeFileName = `${payload.title.toLowerCase().replace(/[^a-z0-9]+/g, '_')}_${referenceCode}.pdf`;
      doc.save(safeFileName);
    } catch (err) {
      console.error('Failed to generate PDF:', err);
    } finally {
      setGeneratingPdf(false);
    }
  };

  // Export CSV
  const handleExportCsv = () => {
    if (!payload.table) return;
    const rows = [
      ['Title', payload.title],
      ['School', schoolName],
      ['Academic Term', `${academicYear} - ${term}`],
      ['Reference Code', referenceCode],
      ['Date', dateStr],
      [],
      payload.table.columns,
      ...payload.table.rows,
    ];
    const csvContent = rows
      .map((r) => r.map((c) => `"${String(c).replace(/"/g, '""')}"`).join(','))
      .join('\n');
    const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${payload.title.toLowerCase().replace(/[^a-z0-9]+/g, '_')}_${referenceCode}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  // Copy Summary
  const handleCopySummary = () => {
    const lines = [
      `*** ${schoolName.toUpperCase()} - OFFICIAL REPORT ***`,
      `Title: ${payload.title}`,
      `Term: ${academicYear} · ${term}`,
      `Reference: ${referenceCode} · Date: ${dateStr}`,
      '',
    ];
    if (payload.kpis && payload.kpis.length > 0) {
      lines.push('--- KEY METRICS ---');
      payload.kpis.forEach((k) => lines.push(`• ${k.label}: ${k.value} (${k.change || 'N/A'})`));
      lines.push('');
    }
    if (payload.table && payload.table.rows.length > 0) {
      lines.push(`--- DATA RECORDS (${payload.table.rows.length} rows) ---`);
      lines.push(payload.table.columns.join(' | '));
      payload.table.rows.slice(0, 5).forEach((r) => lines.push(r.join(' | ')));
      if (payload.table.rows.length > 5) {
        lines.push(`... and ${payload.table.rows.length - 5} more records.`);
      }
    }
    navigator.clipboard.writeText(lines.join('\n'));
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  return createPortal(
    <div
      className="fixed inset-0 z-[110] flex flex-col bg-slate-900/75 backdrop-blur-xs overflow-hidden"
      role="dialog"
      aria-modal="true"
      aria-labelledby="print-dialog-title"
    >
      {/* Top Controls Toolbar — Cream & White */}
      <header className="bg-white text-slate-900 border-b border-slate-200 px-4 py-2.5 flex flex-wrap items-center justify-between gap-3 shrink-0 shadow-sm">
        <div className="flex items-center gap-3">
          <div className="w-8 h-8 rounded-lg bg-[#047857] flex items-center justify-center font-bold text-white text-sm shrink-0">
            <Printer className="w-4 h-4" />
          </div>
          <div>
            <h2 id="print-dialog-title" className="text-sm font-semibold text-slate-900 truncate max-w-sm sm:max-w-md">
              Print &amp; PDF Studio · {payload.title}
            </h2>
            <p className="text-[11px] text-slate-500">
              A4 Print Preview · Direct PDF Engine Bypasses Browser Popup Restrictions
            </p>
          </div>
        </div>

        {/* Configuration Toolbar */}
        <div className="flex flex-wrap items-center gap-2">
          {/* Orientation Selector */}
          <div className="inline-flex rounded-lg bg-[#faf8f3] p-0.5 border border-slate-200">
            <button
              type="button"
              onClick={() => setOrientation('portrait')}
              className={`px-2.5 py-1 text-xs font-semibold rounded-md transition-all ${
                orientation === 'portrait' ? 'bg-[#047857] text-white shadow-2xs' : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              Portrait
            </button>
            <button
              type="button"
              onClick={() => setOrientation('landscape')}
              className={`px-2.5 py-1 text-xs font-semibold rounded-md transition-all ${
                orientation === 'landscape' ? 'bg-[#047857] text-white shadow-2xs' : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              Landscape
            </button>
          </div>

          {/* Color Mode Selector */}
          <div className="inline-flex rounded-lg bg-[#faf8f3] p-0.5 border border-slate-200">
            <button
              type="button"
              onClick={() => setColorMode('color')}
              className={`px-2.5 py-1 text-xs font-semibold rounded-md transition-all ${
                colorMode === 'color' ? 'bg-white text-slate-900 shadow-2xs border border-slate-200' : 'text-slate-500 hover:text-slate-900'
              }`}
            >
              Color
            </button>
            <button
              type="button"
              onClick={() => setColorMode('monochrome')}
              title="Eco Laser Printer Monochrome Mode"
              className={`px-2.5 py-1 text-xs font-semibold rounded-md transition-all ${
                colorMode === 'monochrome' ? 'bg-white text-slate-900 shadow-2xs border border-slate-200' : 'text-slate-500 hover:text-slate-900'
              }`}
            >
              Eco Mono
            </button>
          </div>

          {/* Section Toggles */}
          <div className="hidden lg:flex items-center gap-3 text-xs text-slate-700 px-2.5 py-1 bg-[#faf8f3] rounded-lg border border-slate-200">
            <label className="flex items-center gap-1.5 cursor-pointer">
              <input
                type="checkbox"
                checked={showKpis}
                onChange={(e) => setShowKpis(e.target.checked)}
                className="w-3.5 h-3.5 text-[#047857] accent-[#047857] rounded"
              />
              <span>KPIs</span>
            </label>
            <label className="flex items-center gap-1.5 cursor-pointer">
              <input
                type="checkbox"
                checked={showCharts}
                onChange={(e) => setShowCharts(e.target.checked)}
                className="w-3.5 h-3.5 text-[#047857] accent-[#047857] rounded"
              />
              <span>Charts</span>
            </label>
            <label className="flex items-center gap-1.5 cursor-pointer">
              <input
                type="checkbox"
                checked={showTable}
                onChange={(e) => setShowTable(e.target.checked)}
                className="w-3.5 h-3.5 text-[#047857] accent-[#047857] rounded"
              />
              <span>Table</span>
            </label>
            <label className="flex items-center gap-1.5 cursor-pointer">
              <input
                type="checkbox"
                checked={showSignatures}
                onChange={(e) => setShowSignatures(e.target.checked)}
                className="w-3.5 h-3.5 text-[#047857] accent-[#047857] rounded"
              />
              <span>Signatures</span>
            </label>
          </div>

          {/* Primary Action Buttons */}
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={handleDownloadPdf}
              disabled={generatingPdf}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-bold text-white bg-[#047857] hover:bg-[#065f46] rounded-lg shadow-2xs transition-all disabled:opacity-50"
            >
              <Download className="w-3.5 h-3.5" />
              <span>{generatingPdf ? 'Building PDF...' : 'Download PDF'}</span>
            </button>

            <button
              type="button"
              onClick={handlePrint}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-slate-800 bg-[#faf8f3] hover:bg-slate-100 border border-slate-200 rounded-lg shadow-2xs transition-all"
            >
              <Printer className="w-3.5 h-3.5 text-[#047857]" />
              <span>Print Physical</span>
            </button>

            {payload.table && (
              <button
                type="button"
                onClick={handleExportCsv}
                title="Export CSV Data"
                className="p-1.5 text-slate-600 hover:text-slate-900 hover:bg-[#faf8f3] rounded-lg transition-colors"
              >
                <FileSpreadsheet className="w-4 h-4" />
              </button>
            )}

            <button
              type="button"
              onClick={handleCopySummary}
              title="Copy Summary to Clipboard"
              className="p-1.5 text-slate-600 hover:text-slate-900 hover:bg-[#faf8f3] rounded-lg transition-colors"
            >
              {copied ? <Check className="w-4 h-4 text-[#047857]" /> : <Copy className="w-4 h-4" />}
            </button>

            <button
              type="button"
              onClick={closePrintReport}
              aria-label="Close Print Preview"
              className="p-1.5 text-slate-500 hover:text-slate-900 hover:bg-slate-100 rounded-lg transition-colors ml-1"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
        </div>
      </header>

      {/* Info notice when popups might be suppressed */}
      {printBlockedNotice && (
        <div className="bg-amber-50 border-b border-amber-200 px-4 py-2 text-xs text-amber-900 flex items-center justify-between">
          <div className="flex items-center gap-2">
            <Info className="w-4 h-4 text-amber-600 shrink-0" />
            <span>
              If your browser suppressed native print dialogs in this sandbox, click <strong>"Download PDF"</strong> to
              save and print the document directly!
            </span>
          </div>
          <button
            type="button"
            onClick={() => setPrintBlockedNotice(false)}
            className="text-amber-800 hover:text-amber-950 font-semibold text-xs underline"
          >
            Dismiss
          </button>
        </div>
      )}

      {/* Scrollable Document Container */}
      <div className="flex-1 overflow-auto p-4 sm:p-8 flex justify-center bg-[#efeae0]/85">
        <div
          id="print-document-root"
          className={`bg-white text-slate-900 shadow-2xl transition-all duration-200 rounded-sm ${
            orientation === 'landscape'
              ? 'w-[297mm] min-h-[210mm] p-[14mm]'
              : 'w-[210mm] min-h-[297mm] p-[14mm]'
          }`}
          style={{
            colorScheme: 'light',
          }}
        >
          {/* Document Header Band */}
          <div className="space-y-4">
            <div
              className={`h-1.5 rounded-full ${
                colorMode === 'color'
                  ? 'bg-gradient-to-r from-[#047857] via-emerald-500 to-[#047857]'
                  : 'bg-slate-800'
              }`}
            />

            {/* School Letterhead */}
            <div className="flex items-start justify-between gap-4 pb-3 border-b-2 border-slate-300">
              <div className="flex items-center gap-3.5">
                {schoolLogoUrl ? (
                  <img
                    src={schoolLogoUrl}
                    alt={`${schoolName} crest`}
                    className="w-14 h-14 rounded-full object-contain border border-slate-200 bg-white p-0.5 shrink-0 shadow-xs"
                  />
                ) : (
                  <div
                    className={`w-14 h-14 rounded-full border-2 border-amber-500 flex items-center justify-center font-display font-extrabold text-white text-lg shrink-0 shadow-sm ${
                      colorMode === 'color' ? 'bg-[#047857]' : 'bg-slate-900'
                    }`}
                  >
                    {schoolName
                      .split(/\s+/)
                      .slice(0, 2)
                      .map((w) => w[0] || '')
                      .join('')
                      .toUpperCase()}
                  </div>
                )}
                <div>
                  <h1
                    className={`font-display text-base font-bold tracking-tight uppercase ${
                      colorMode === 'color' ? 'text-[#047857]' : 'text-slate-900'
                    }`}
                  >
                    {schoolName}
                  </h1>
                  <p className="text-xs text-slate-700 font-semibold">
                    {[schoolAddress, schoolDistrict].filter((v, i, a) => v && a.indexOf(v) === i).join(' · ')}
                  </p>
                  {(schoolPhone || schoolEmail) && (
                    <p className="text-[11px] text-slate-600">
                      {[schoolPhone ? `Tel: ${schoolPhone}` : '', schoolEmail ? `Email: ${schoolEmail}` : '']
                        .filter(Boolean)
                        .join(' · ')}
                    </p>
                  )}
                  <p className="text-[11px] text-slate-400 italic">
                    &ldquo;{schoolMotto}&rdquo; · {academicYear} ({term})
                  </p>
                </div>
              </div>

              <div className="text-right text-xs space-y-0.5">
                <div className="inline-flex items-center gap-1 font-mono text-[10px] px-2 py-0.5 bg-slate-100 rounded text-slate-700">
                  <ShieldCheck className="w-3 h-3 text-[#047857]" />
                  <span>OFFICIAL SCHOOL RECORD</span>
                </div>
                <p className="font-mono text-slate-500 text-[11px]">Ref: {referenceCode}</p>
                <p className="text-slate-500 text-[11px]">Date: {dateStr}</p>
              </div>
            </div>

            {/* Document Title & Category */}
            <div>
              <div className="flex items-center gap-2">
                {payload.category && (
                  <span className="text-[10px] font-mono uppercase font-bold tracking-wider text-slate-500">
                    {payload.category}
                  </span>
                )}
              </div>
              <h2 className="text-xl font-display font-bold text-slate-900 tracking-tight mt-0.5">
                {payload.title}
              </h2>
              {payload.subtitle && (
                <p className="text-xs text-slate-600 mt-0.5 leading-relaxed">{payload.subtitle}</p>
              )}
            </div>

            {/* Executive KPI Cards */}
            {showKpis && payload.kpis && payload.kpis.length > 0 && (
              <div className="pt-1">
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                  {payload.kpis.slice(0, 4).map((kpi, idx) => (
                    <div
                      key={idx}
                      className="p-3 bg-slate-50 border border-slate-200 rounded-lg space-y-1"
                    >
                      <p className="text-[10px] font-medium text-slate-500 uppercase tracking-wider">
                        {kpi.label}
                      </p>
                      <p className="text-base font-display font-bold text-slate-900 font-mono">
                        {kpi.value}
                      </p>
                      {kpi.change && (
                        <p
                          className={`text-[10px] font-semibold ${
                            colorMode === 'color'
                              ? kpi.positive
                                ? 'text-[#047857]'
                                : 'text-amber-700'
                              : 'text-slate-600'
                          }`}
                        >
                          {kpi.change}
                        </p>
                      )}
                    </div>
                  ))}
                </div>
              </div>
            )}

            {/* Printable Visual Chart Rendering */}
            {showCharts && payload.charts && payload.charts.length > 0 && (
              <div className="pt-2 no-break">
                <div className="border border-slate-200 rounded-lg p-4 bg-slate-50/50">
                  <div className="flex items-center justify-between pb-2 border-b border-slate-200 mb-3">
                    <h3 className="text-xs font-bold uppercase tracking-wider text-slate-700">
                      Visual Distribution: {payload.charts[0].title}
                    </h3>
                    <span className="text-[10px] font-mono text-slate-500">
                      {payload.charts[0].type.toUpperCase()} CHART
                    </span>
                  </div>

                  {/* SVG Vector Chart for Physical Sharpness */}
                  <div className="w-full h-44 flex items-end justify-between gap-2 px-4 pb-4 pt-2">
                    {(() => {
                      const chart = payload.charts[0];
                      const points = chart.data.slice(0, 8);
                      const maxVal = Math.max(1, ...points.map((p) => p.value));

                      if (chart.type === 'pie') {
                        return (
                          <div className="w-full flex flex-col justify-center space-y-2 py-2">
                            {points.slice(0, 5).map((p, idx) => {
                              const pct = Math.round((p.value / maxVal) * 100);
                              return (
                                <div key={idx} className="space-y-0.5">
                                  <div className="flex items-center justify-between text-xs font-medium text-slate-700">
                                    <span>{p.name}</span>
                                    <span className="font-mono">{p.value} ({pct}%)</span>
                                  </div>
                                  <div className="h-2 bg-slate-200 rounded-full overflow-hidden">
                                    <div
                                      className={`h-full ${
                                        colorMode === 'color' ? 'bg-[#047857]' : 'bg-slate-800'
                                      }`}
                                      style={{ width: `${pct}%` }}
                                    />
                                  </div>
                                </div>
                              );
                            })}
                          </div>
                        );
                      }

                      return points.map((p, idx) => {
                        const heightPct = Math.round((p.value / maxVal) * 80);
                        return (
                          <div key={idx} className="flex-1 flex flex-col items-center h-full justify-end group">
                            <span className="text-[10px] font-bold font-mono text-slate-700 mb-1">
                              {p.value}
                            </span>
                            <div
                              className={`w-full max-w-[42px] rounded-t-sm transition-all ${
                                colorMode === 'color' ? 'bg-[#047857]' : 'bg-slate-800'
                              }`}
                              style={{ height: `${Math.max(8, heightPct)}%` }}
                            />
                            <span className="text-[10px] text-slate-500 mt-1.5 truncate max-w-[70px] text-center font-medium">
                              {p.name}
                            </span>
                          </div>
                        );
                      });
                    })()}
                  </div>
                </div>
              </div>
            )}

            {/* Formal Data Table */}
            {showTable && payload.table && payload.table.columns && (
              <div className="pt-2 no-break">
                <div className="flex items-center justify-between pb-2 border-b border-slate-200 mb-2">
                  <h3 className="text-xs font-bold uppercase tracking-wider text-slate-700">
                    {payload.table.title || 'Official Records & Data Table'}
                  </h3>
                  <span className="text-[10px] font-mono text-slate-500">
                    {payload.table.rows.length} Total Rows
                  </span>
                </div>

                <div className="border border-slate-200 rounded-lg overflow-hidden">
                  <table className="w-full text-left border-collapse text-xs">
                    <thead>
                      <tr
                        className={
                          colorMode === 'color'
                            ? 'bg-[#047857] text-white font-semibold'
                            : 'bg-slate-800 text-white font-semibold'
                        }
                      >
                        {payload.table.columns.map((col, idx) => (
                          <th key={idx} className="py-2.5 px-3 border-r border-slate-300/30 last:border-r-0">
                            {col}
                          </th>
                        ))}
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-200">
                      {payload.table.rows.length === 0 ? (
                        <tr>
                          <td colSpan={payload.table.columns.length} className="py-6 text-center text-slate-400">
                            No records recorded for this reporting period.
                          </td>
                        </tr>
                      ) : (
                        payload.table.rows.map((row, rIdx) => (
                          <tr
                            key={rIdx}
                            className={rIdx % 2 === 1 ? 'bg-slate-50/80' : 'bg-white'}
                          >
                            {row.map((cell, cIdx) => (
                              <td
                                key={cIdx}
                                className={`py-2 px-3 text-slate-700 border-r border-slate-100 last:border-r-0 ${
                                  cIdx === 0 ? 'font-medium text-slate-900' : ''
                                }`}
                              >
                                {cell}
                              </td>
                            ))}
                          </tr>
                        ))
                      )}
                    </tbody>
                  </table>
                </div>
              </div>
            )}

            {/* Notes & Disclaimers */}
            {payload.notes && payload.notes.length > 0 && (
              <div className="pt-2 text-[11px] text-slate-500 space-y-1 bg-slate-50 p-3 rounded-lg border border-slate-200 no-break">
                <p className="font-bold text-slate-700 text-xs">Administrative Notes:</p>
                <ul className="list-disc pl-4 space-y-0.5">
                  {payload.notes.map((note, i) => (
                    <li key={i}>{note}</li>
                  ))}
                </ul>
              </div>
            )}

            {/* Official Authentication & Signature Section */}
            {showSignatures && (
              <div className="pt-6 border-t border-slate-200 mt-6 no-break">
                <div className="flex items-center justify-between pb-3">
                  <h4 className="text-[10px] font-bold uppercase tracking-wider text-slate-500">
                    Official Verification &amp; Authorized Signatures
                  </h4>
                  <span className="text-[10px] font-mono text-slate-400">
                    {schoolName} Official Stamp
                  </span>
                </div>

                <div className="grid grid-cols-3 gap-6 pt-3 items-end">
                  <div className="space-y-4 text-center">
                    <div className="h-8 flex items-center justify-center font-script text-slate-600 text-sm italic">
                      Administrator
                    </div>
                    <div className="border-t border-slate-400 border-dashed pt-1.5">
                      <p className="text-xs font-bold text-slate-900">
                        {payload.preparedBy || 'Records Officer'}
                      </p>
                      <p className="text-[10px] text-slate-500">Prepared By</p>
                    </div>
                  </div>

                  <div className="space-y-4 text-center">
                    <div className="h-8 flex items-center justify-center font-script text-slate-600 text-sm italic">
                      Dean of Academics
                    </div>
                    <div className="border-t border-slate-400 border-dashed pt-1.5">
                      <p className="text-xs font-bold text-slate-900">
                        {payload.verifiedBy || 'Dean of Academics'}
                      </p>
                      <p className="text-[10px] text-slate-500">Verified &amp; Audited By</p>
                    </div>
                  </div>

                  <div className="space-y-4 text-center">
                    <div className="h-8 flex items-center justify-center font-script text-slate-600 text-sm italic">
                      {payload.headSignatureUrl ? (
                        <img src={payload.headSignatureUrl} alt="Headteacher Signature" className="max-h-8 object-contain" />
                      ) : (
                        'Headteacher'
                      )}
                    </div>
                    <div className="border-t border-slate-400 border-dashed pt-1.5">
                      <p className="text-xs font-bold text-slate-900">
                        {payload.approvedBy || 'Head of Institution'}
                      </p>
                      <p className="text-[10px] text-slate-500">Authorized Signature &amp; Stamp</p>
                    </div>
                  </div>
                </div>

                {/* Footer Security Watermark */}
                <div className="mt-6 pt-3 border-t border-slate-100 flex items-center justify-between text-[10px] text-slate-400 font-mono">
                  <span>{schoolName.toUpperCase()} · OFFICIAL RECORD</span>
                  <span>{[schoolAddress || schoolDistrict, schoolPhone].filter(Boolean).join(' · ')}</span>
                  <span>PAGE 1 OF 1</span>
                </div>
              </div>
            )}
          </div>
        </div>
      </div>
    </div>,
    document.body
  );
}
