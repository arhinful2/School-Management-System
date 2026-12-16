import React, { useEffect, useMemo, useState } from 'react';
import QRCode from 'qrcode';
import {
  Check,
  CreditCard,
  Download,
  Palette,
  Printer,
  RefreshCw,
  RotateCcw,
  Save,
  Sparkles,
  Users,
  Wand2,
} from 'lucide-react';
import { api } from '../api';
import type { IdCardDesign, School, Student, Teacher } from '../types';
import { Avatar } from './Avatar';

export const DEFAULT_ID_CARD_DESIGN: IdCardDesign = {
  layout: 'executive',
  header_color: '#062e23',
  accent_color: '#047857',
  background_color: '#ffffff',
  text_color: '#0f172a',
  student_badge_title: 'Official Student ID Card',
  staff_badge_title: 'Official Staff & Worker ID',
  footer_note: 'If found, please return to the school administration office.',
  validity_label: '2025/2026 Academic Year',
  show_photo: true,
  show_logo: true,
  show_motto: true,
  show_qr: true,
  show_contact: true,
  show_signature: true,
};

export function resolveCardDesign(school?: School | null): IdCardDesign {
  const base = school?.id_card_design;
  const schoolAccent =
    school?.primary_color && /^#[0-9a-fA-F]{6}$/.test(school.primary_color)
      ? school.primary_color
      : DEFAULT_ID_CARD_DESIGN.accent_color;
  return {
    ...DEFAULT_ID_CARD_DESIGN,
    accent_color: schoolAccent,
    validity_label: school?.academic_year
      ? `${school.academic_year} Academic Year`
      : DEFAULT_ID_CARD_DESIGN.validity_label,
    ...(base || {}),
  };
}

export type CardSubject =
  | {
      kind: 'student';
      name: string;
      code: string;
      primaryLine: string;
      secondaryLine: string;
      contactLine: string;
      photoUrl?: string;
    }
  | {
      kind: 'staff';
      name: string;
      code: string;
      primaryLine: string;
      secondaryLine: string;
      contactLine: string;
      photoUrl?: string;
    };

export function studentToCardSubject(s: Student): CardSubject {
  return {
    kind: 'student',
    name: `${s.first_name} ${s.last_name}`,
    code: s.student_code,
    primaryLine: `${s.grade_level} · Section ${s.section}`,
    secondaryLine: s.guardian_name ? `Guardian: ${s.guardian_name}` : 'Active Student',
    contactLine: s.alt_phone || s.guardian_phone || s.phone || '—',
    photoUrl: s.photo_url,
  };
}

export function teacherToCardSubject(t: Teacher): CardSubject {
  return {
    kind: 'staff',
    name: `${t.first_name} ${t.last_name}`,
    code: t.employee_code,
    primaryLine: `${t.designation || t.staff_type} · ${t.department}`,
    secondaryLine: `${t.staff_type} Staff`,
    contactLine: t.phone || t.email || '—',
    photoUrl: t.photo_url,
  };
}

function escapeHtml(raw: string): string {
  return String(raw || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function loadCanvasImage(src?: string): Promise<HTMLImageElement | null> {
  if (!src) return Promise.resolve(null);
  return new Promise((resolve) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => resolve(img);
    img.onerror = () => resolve(null);
    img.src = src;
  });
}

function drawRoundedRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number
) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.lineTo(x + w - r, y);
  ctx.quadraticCurveTo(x + w, y, x + w, y + r);
  ctx.lineTo(x + w, y + h - r);
  ctx.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
  ctx.lineTo(x + r, y + h);
  ctx.quadraticCurveTo(x, y + h, x, y + h - r);
  ctx.lineTo(x, y + r);
  ctx.quadraticCurveTo(x, y, x + r, y);
  ctx.closePath();
}

export async function downloadIdCardPng(
  subject: CardSubject,
  school: {
    name: string;
    district?: string;
    motto?: string;
    phone?: string;
    logo_url?: string;
    head_teacher_signature_url?: string;
  },
  design: IdCardDesign,
  qrDataUrl: string
): Promise<void> {
  const isVertical = design.layout === 'vertical';
  const canvas = document.createElement('canvas');
  canvas.width = isVertical ? 520 : 820;
  canvas.height = isVertical ? 820 : 500;
  const ctx = canvas.getContext('2d');
  if (!ctx) return;

  const [photoImg, logoImg, qrImg, sigImg] = await Promise.all([
    design.show_photo ? loadCanvasImage(subject.photoUrl) : Promise.resolve(null),
    design.show_logo ? loadCanvasImage(school.logo_url) : Promise.resolve(null),
    design.show_qr ? loadCanvasImage(qrDataUrl) : Promise.resolve(null),
    design.show_signature ? loadCanvasImage(school.head_teacher_signature_url) : Promise.resolve(null),
  ]);

  ctx.fillStyle = design.background_color || '#ffffff';
  ctx.fillRect(0, 0, canvas.width, canvas.height);

  ctx.strokeStyle = '#cbd5e1';
  ctx.lineWidth = 3;
  drawRoundedRect(ctx, 10, 10, canvas.width - 20, canvas.height - 20, 18);
  ctx.stroke();

  const badgeTitle =
    subject.kind === 'student' ? design.student_badge_title : design.staff_badge_title;

  if (isVertical) {
    // Vertical Portrait Badge
    ctx.fillStyle = design.header_color;
    ctx.fillRect(10, 10, canvas.width - 20, 148);

    if (design.show_logo && logoImg) {
      ctx.save();
      drawRoundedRect(ctx, canvas.width / 2 - 30, 24, 60, 60, 30);
      ctx.clip();
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(canvas.width / 2 - 30, 24, 60, 60);
      ctx.drawImage(logoImg, canvas.width / 2 - 26, 28, 52, 52);
      ctx.restore();
    }

    ctx.fillStyle = '#ffffff';
    ctx.font = 'bold 20px sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText(school.name.slice(0, 34), canvas.width / 2, logoImg && design.show_logo ? 112 : 66);

    ctx.fillStyle = 'rgba(255,255,255,0.85)';
    ctx.font = '600 13px sans-serif';
    ctx.fillText(badgeTitle.toUpperCase(), canvas.width / 2, logoImg && design.show_logo ? 138 : 96);

    // Photo centered
    if (design.show_photo) {
      const px = canvas.width / 2 - 76;
      const py = 180;
      ctx.save();
      drawRoundedRect(ctx, px, py, 152, 152, 16);
      ctx.clip();
      if (photoImg) {
        ctx.drawImage(photoImg, px, py, 152, 152);
      } else {
        ctx.fillStyle = '#ecfdf5';
        ctx.fillRect(px, py, 152, 152);
        ctx.fillStyle = design.accent_color;
        ctx.font = 'bold 48px sans-serif';
        const initials = subject.name
          .split(/\s+/)
          .slice(0, 2)
          .map((w) => w[0] || '')
          .join('')
          .toUpperCase();
        ctx.fillText(initials, canvas.width / 2, py + 92);
      }
      ctx.restore();
      ctx.strokeStyle = design.accent_color;
      ctx.lineWidth = 4;
      drawRoundedRect(ctx, px, py, 152, 152, 16);
      ctx.stroke();
    }

    ctx.fillStyle = design.text_color;
    ctx.font = 'bold 26px sans-serif';
    ctx.fillText(subject.name, canvas.width / 2, 376);

    ctx.fillStyle = design.accent_color;
    ctx.font = 'bold 20px monospace';
    ctx.fillText(subject.code, canvas.width / 2, 408);

    ctx.fillStyle = '#475569';
    ctx.font = '600 16px sans-serif';
    ctx.fillText(subject.primaryLine, canvas.width / 2, 438);
    ctx.font = '14px sans-serif';
    ctx.fillText(subject.secondaryLine, canvas.width / 2, 462);

    if (design.show_contact) {
      ctx.fillText(`Contact: ${subject.contactLine}`, canvas.width / 2, 488);
    }

    if (design.show_qr && qrImg) {
      ctx.drawImage(qrImg, canvas.width / 2 - 84, 514, 168, 168);
      ctx.strokeStyle = '#e2e8f0';
      ctx.lineWidth = 2;
      ctx.strokeRect(canvas.width / 2 - 84, 514, 168, 168);
    }

    ctx.fillStyle = design.accent_color;
    ctx.fillRect(10, canvas.height - 62, canvas.width - 20, 52);
    ctx.fillStyle = '#ffffff';
    ctx.font = '600 12px sans-serif';
    ctx.fillText(design.validity_label, canvas.width / 2, canvas.height - 30);
    ctx.textAlign = 'left';
  } else {
    // Horizontal Layouts ('executive' or 'sidebar')
    if (design.layout === 'sidebar') {
      ctx.fillStyle = design.header_color;
      ctx.fillRect(10, 10, 44, canvas.height - 20);
      ctx.fillStyle = design.accent_color;
      ctx.fillRect(54, 10, canvas.width - 64, 86);
    } else {
      ctx.fillStyle = design.header_color;
      ctx.fillRect(10, 10, canvas.width - 20, 94);
    }

    const headerStartX = design.layout === 'sidebar' ? 74 : 32;

    if (design.show_logo && logoImg) {
      ctx.save();
      drawRoundedRect(ctx, headerStartX, 22, 62, 62, 10);
      ctx.clip();
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(headerStartX, 22, 62, 62);
      ctx.drawImage(logoImg, headerStartX + 4, 26, 54, 54);
      ctx.restore();
    }

    const titleX = design.show_logo && logoImg ? headerStartX + 78 : headerStartX;
    ctx.fillStyle = '#ffffff';
    ctx.font = 'bold 22px sans-serif';
    ctx.fillText(school.name.slice(0, 36), titleX, 50);

    if (design.show_motto && school.motto) {
      ctx.fillStyle = 'rgba(255,255,255,0.82)';
      ctx.font = 'italic 13px sans-serif';
      ctx.fillText(school.motto.slice(0, 54), titleX, 74);
    }

    ctx.fillStyle = '#ffffff';
    ctx.font = '600 13px sans-serif';
    ctx.textAlign = 'right';
    ctx.fillText(badgeTitle.toUpperCase(), canvas.width - 32, 54);
    ctx.fillStyle = 'rgba(255,255,255,0.82)';
    ctx.font = '12px sans-serif';
    ctx.fillText(design.validity_label, canvas.width - 32, 76);
    ctx.textAlign = 'left';

    const contentX = design.layout === 'sidebar' ? 76 : 36;

    // Member Passport Photo
    if (design.show_photo) {
      const px = contentX;
      const py = 128;
      ctx.save();
      drawRoundedRect(ctx, px, py, 148, 174, 12);
      ctx.clip();
      if (photoImg) {
        ctx.drawImage(photoImg, px, py, 148, 174);
      } else {
        ctx.fillStyle = '#ecfdf5';
        ctx.fillRect(px, py, 148, 174);
        ctx.fillStyle = design.accent_color;
        ctx.font = 'bold 42px sans-serif';
        ctx.textAlign = 'center';
        const initials = subject.name
          .split(/\s+/)
          .slice(0, 2)
          .map((w) => w[0] || '')
          .join('')
          .toUpperCase();
        ctx.fillText(initials, px + 74, py + 102);
        ctx.textAlign = 'left';
      }
      ctx.restore();
      ctx.strokeStyle = design.accent_color;
      ctx.lineWidth = 3;
      drawRoundedRect(ctx, px, py, 148, 174, 12);
      ctx.stroke();
    }

    const textX = design.show_photo ? contentX + 174 : contentX;

    ctx.fillStyle = '#64748b';
    ctx.font = 'bold 11px sans-serif';
    ctx.fillText(subject.kind === 'student' ? 'STUDENT NAME' : 'STAFF / WORKER NAME', textX, 146);

    ctx.fillStyle = design.text_color;
    ctx.font = 'bold 26px sans-serif';
    ctx.fillText(subject.name.slice(0, 28), textX, 176);

    ctx.fillStyle = '#64748b';
    ctx.font = 'bold 11px sans-serif';
    ctx.fillText(subject.kind === 'student' ? 'STUDENT ID' : 'EMPLOYEE CODE', textX, 212);

    ctx.fillStyle = design.accent_color;
    ctx.font = 'bold 22px monospace';
    ctx.fillText(subject.code, textX, 240);

    ctx.fillStyle = '#334155';
    ctx.font = '600 16px sans-serif';
    ctx.fillText(subject.primaryLine.slice(0, 34), textX, 276);

    ctx.fillStyle = '#64748b';
    ctx.font = '14px sans-serif';
    ctx.fillText(subject.secondaryLine.slice(0, 36), textX, 300);

    if (design.show_contact) {
      ctx.fillStyle = '#475569';
      ctx.font = '13px monospace';
      ctx.fillText(`Tel: ${subject.contactLine}`, textX, 330);
    }

    if (design.show_qr && qrImg) {
      const qx = canvas.width - 210;
      const qy = 128;
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(qx, qy, 172, 172);
      ctx.drawImage(qrImg, qx + 6, qy + 6, 160, 160);
      ctx.strokeStyle = '#e2e8f0';
      ctx.lineWidth = 2;
      ctx.strokeRect(qx, qy, 172, 172);

      ctx.fillStyle = '#475569';
      ctx.font = 'bold 12px monospace';
      ctx.textAlign = 'center';
      ctx.fillText(subject.code, qx + 86, qy + 194);
      ctx.textAlign = 'left';
    }

    if (design.show_signature && sigImg) {
      ctx.drawImage(sigImg, contentX, 342, 120, 44);
      ctx.fillStyle = '#64748b';
      ctx.font = '10px sans-serif';
      ctx.fillText('Authorized Signature', contentX, 398);
    }

    // Bottom Strip
    ctx.fillStyle = '#f8fafc';
    ctx.fillRect(12, canvas.height - 56, canvas.width - 24, 44);
    ctx.strokeStyle = '#e2e8f0';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(12, canvas.height - 56);
    ctx.lineTo(canvas.width - 12, canvas.height - 56);
    ctx.stroke();

    ctx.fillStyle = '#475569';
    ctx.font = '12px sans-serif';
    ctx.fillText(design.footer_note.slice(0, 76), contentX, canvas.height - 29);
  }

  const link = document.createElement('a');
  link.download = `${subject.code}_id_card.png`;
  link.href = canvas.toDataURL('image/png');
  link.click();
}

export async function printIdCardsHtml(
  items: CardSubject[],
  school: {
    name: string;
    district?: string;
    motto?: string;
    phone?: string;
    logo_url?: string;
    head_teacher_signature_url?: string;
  },
  design: IdCardDesign
): Promise<void> {
  if (items.length === 0) return;
  const qrUrls = await Promise.all(
    items.map((item) =>
      QRCode.toDataURL(item.code, {
        width: 240,
        margin: 1,
        errorCorrectionLevel: 'M',
        color: { dark: design.accent_color || '#062e23', light: '#ffffff' },
      })
    )
  );

  const isVertical = design.layout === 'vertical';
  const cardsHtml = items
    .map((item, idx) => {
      const qr = qrUrls[idx];
      const badgeTitle =
        item.kind === 'student' ? design.student_badge_title : design.staff_badge_title;
      const initials = item.name
        .split(/\s+/)
        .slice(0, 2)
        .map((w) => w[0] || '')
        .join('')
        .toUpperCase();

      const logoBlock =
        design.show_logo && school.logo_url
          ? `<img src="${escapeHtml(school.logo_url)}" style="width:36px;height:36px;object-fit:contain;border-radius:6px;background:#fff;padding:2px;flex-shrink:0;" />`
          : design.show_logo
          ? `<div style="width:36px;height:36px;border-radius:6px;background:#fff;color:${escapeHtml(
              design.header_color
            )};display:flex;align-items:center;justify-content:center;font-weight:800;font-size:12px;flex-shrink:0;">${escapeHtml(
              school.name.slice(0, 2).toUpperCase()
            )}</div>`
          : '';

      const photoBlock = design.show_photo
        ? item.photoUrl
          ? `<img src="${escapeHtml(item.photoUrl)}" style="width:${
              isVertical ? '92px;height:92px' : '82px;height:96px'
            };object-fit:cover;border-radius:8px;border:2px solid ${escapeHtml(
              design.accent_color
            )};flex-shrink:0;background:#fff;" />`
          : `<div style="width:${
              isVertical ? '92px;height:92px' : '82px;height:96px'
            };border-radius:8px;border:2px solid ${escapeHtml(
              design.accent_color
            )};background:#ecfdf5;color:${escapeHtml(
              design.accent_color
            )};display:flex;align-items:center;justify-content:center;font-weight:800;font-size:24px;flex-shrink:0;">${escapeHtml(
              initials
            )}</div>`
        : '';

      const qrBlock = design.show_qr
        ? `<div style="text-align:center;flex-shrink:0;"><img src="${qr}" style="width:${
            isVertical ? '90px;height:90px' : '92px;height:92px'
          };border:1px solid #e2e8f0;border-radius:6px;padding:2px;background:#fff;" /><div style="font-family:monospace;font-size:9px;color:#475569;margin-top:2px;">${escapeHtml(
            item.code
          )}</div></div>`
        : '';

      const sigBlock =
        design.show_signature && school.head_teacher_signature_url
          ? `<div style="text-align:right;"><img src="${escapeHtml(
              school.head_teacher_signature_url
            )}" style="height:22px;object-fit:contain;margin-left:auto;" /><div style="font-size:8px;color:#64748b;">Authorized Signature</div></div>`
          : '';

      if (isVertical) {
        return `
          <div class="card-vertical" style="background:${escapeHtml(design.background_color)};color:${escapeHtml(
            design.text_color
          )};">
            <div style="background:${escapeHtml(design.header_color)};color:#fff;padding:12px 14px;text-align:center;">
              <div style="display:flex;align-items:center;justify-content:center;gap:8px;">
                ${logoBlock}
                <div style="text-align:left;">
                  <div style="font-weight:800;font-size:12px;line-height:1.2;">${escapeHtml(school.name)}</div>
                  ${
                    design.show_motto && school.motto
                      ? `<div style="font-size:9px;opacity:0.85;font-style:italic;">${escapeHtml(school.motto)}</div>`
                      : ''
                  }
                </div>
              </div>
              <div style="margin-top:6px;font-size:9px;font-weight:700;letter-spacing:0.08em;text-transform:uppercase;opacity:0.9;">${escapeHtml(
                badgeTitle
              )}</div>
            </div>
            <div style="padding:14px;text-align:center;display:flex;flex-direction:column;align-items:center;gap:8px;flex:1;">
              ${photoBlock}
              <div>
                <div style="font-weight:800;font-size:15px;">${escapeHtml(item.name)}</div>
                <div style="font-family:monospace;font-size:12px;font-weight:700;color:${escapeHtml(
                  design.accent_color
                )};margin-top:2px;">${escapeHtml(item.code)}</div>
                <div style="font-size:11px;font-weight:600;color:#334155;margin-top:3px;">${escapeHtml(
                  item.primaryLine
                )}</div>
                <div style="font-size:10px;color:#64748b;">${escapeHtml(item.secondaryLine)}</div>
                ${
                  design.show_contact
                    ? `<div style="font-family:monospace;font-size:10px;color:#475569;margin-top:2px;">Tel: ${escapeHtml(
                        item.contactLine
                      )}</div>`
                    : ''
                }
              </div>
              ${qrBlock}
            </div>
            <div style="background:${escapeHtml(design.accent_color)};color:#fff;padding:7px 10px;font-size:9px;display:flex;justify-content:space-between;align-items:center;">
              <span>${escapeHtml(design.validity_label)}</span>
              <span>${escapeHtml(school.phone || '')}</span>
            </div>
          </div>
        `;
      }

      const sidebarAccent =
        design.layout === 'sidebar'
          ? `<div style="width:18px;background:${escapeHtml(design.header_color)};flex-shrink:0;"></div>`
          : '';

      return `
        <div class="card-horiz" style="background:${escapeHtml(design.background_color)};color:${escapeHtml(
          design.text_color
        )};display:flex;">
          ${sidebarAccent}
          <div style="flex:1;display:flex;flex-direction:column;justify-content:space-between;">
            <div style="background:${escapeHtml(
              design.layout === 'sidebar' ? design.accent_color : design.header_color
            )};color:#fff;padding:10px 14px;display:flex;justify-content:space-between;align-items:center;gap:10px;">
              <div style="display:flex;align-items:center;gap:9px;min-width:0;">
                ${logoBlock}
                <div style="min-width:0;">
                  <div style="font-weight:800;font-size:13px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;">${escapeHtml(
                    school.name
                  )}</div>
                  ${
                    design.show_motto && school.motto
                      ? `<div style="font-size:9px;opacity:0.85;font-style:italic;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;">${escapeHtml(
                          school.motto
                        )}</div>`
                      : ''
                  }
                </div>
              </div>
              <div style="text-align:right;flex-shrink:0;">
                <div style="font-size:10px;font-weight:700;text-transform:uppercase;">${escapeHtml(badgeTitle)}</div>
                <div style="font-size:9px;opacity:0.85;">${escapeHtml(design.validity_label)}</div>
              </div>
            </div>

            <div style="padding:12px 14px;display:flex;align-items:center;justify-content:space-between;gap:12px;">
              <div style="display:flex;align-items:center;gap:12px;min-width:0;">
                ${photoBlock}
                <div style="min-width:0;">
                  <div style="font-size:9px;font-weight:700;text-transform:uppercase;color:#64748b;">${
                    item.kind === 'student' ? 'Student Name' : 'Staff / Worker'
                  }</div>
                  <div style="font-size:15px;font-weight:800;line-height:1.2;">${escapeHtml(item.name)}</div>
                  <div style="font-family:monospace;font-size:12px;font-weight:700;color:${escapeHtml(
                    design.accent_color
                  )};margin-top:3px;">${escapeHtml(item.code)}</div>
                  <div style="font-size:11px;font-weight:600;color:#334155;margin-top:3px;">${escapeHtml(
                    item.primaryLine
                  )}</div>
                  <div style="font-size:10px;color:#64748b;">${escapeHtml(item.secondaryLine)}</div>
                  ${
                    design.show_contact
                      ? `<div style="font-family:monospace;font-size:10px;color:#475569;margin-top:2px;">Tel: ${escapeHtml(
                          item.contactLine
                        )}</div>`
                      : ''
                  }
                </div>
              </div>
              ${qrBlock}
            </div>

            <div style="border-top:1px solid #e2e8f0;background:#f8fafc;padding:6px 14px;display:flex;justify-content:space-between;align-items:center;font-size:9px;color:#64748b;">
              <span>${escapeHtml(design.footer_note)}</span>
              ${sigBlock}
            </div>
          </div>
        </div>
      `;
    })
    .join('');

  const iframe = document.createElement('iframe');
  iframe.style.position = 'fixed';
  iframe.style.right = '0';
  iframe.style.bottom = '0';
  iframe.style.width = '0';
  iframe.style.height = '0';
  iframe.style.border = '0';
  document.body.appendChild(iframe);

  const html = `
    <!doctype html>
    <html>
      <head>
        <title>Print ID Cards — ${escapeHtml(school.name)}</title>
        <style>
          @page { size: A4; margin: 10mm; }
          * { box-sizing: border-box; -webkit-print-color-adjust: exact; print-color-adjust: exact; }
          body { font-family: system-ui, -apple-system, sans-serif; margin: 0; padding: 8px; background: #fff; }
          .grid { display: flex; flex-wrap: wrap; gap: 14px; justify-content: flex-start; }
          .card-horiz { width: 430px; min-height: 248px; border: 1.5px solid #cbd5e1; border-radius: 10px; overflow: hidden; page-break-inside: avoid; }
          .card-vertical { width: 256px; min-height: 390px; border: 1.5px solid #cbd5e1; border-radius: 12px; overflow: hidden; display: flex; flex-direction: column; page-break-inside: avoid; }
        </style>
      </head>
      <body>
        <div class="grid">${cardsHtml}</div>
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
      setTimeout(() => document.body.removeChild(iframe), 1200);
    }, 300);
  }
}

export function IdCardPreviewCard({
  subject,
  school,
  design,
  qrDataUrl,
}: {
  subject: CardSubject;
  school: {
    name: string;
    district?: string;
    motto?: string;
    phone?: string;
    logo_url?: string;
    head_teacher_signature_url?: string;
  };
  design: IdCardDesign;
  qrDataUrl: string;
}) {
  const badgeTitle =
    subject.kind === 'student' ? design.student_badge_title : design.staff_badge_title;

  if (design.layout === 'vertical') {
    return (
      <div
        className="w-72 mx-auto border border-slate-300 rounded-xl overflow-hidden shadow-sm flex flex-col"
        style={{ backgroundColor: design.background_color, color: design.text_color }}
      >
        <div className="px-4 py-3.5 text-white text-center" style={{ backgroundColor: design.header_color }}>
          <div className="flex items-center justify-center gap-2.5">
            {design.show_logo && (
              <div className="w-9 h-9 rounded-md bg-white overflow-hidden flex items-center justify-center shrink-0">
                {school.logo_url ? (
                  <img src={school.logo_url} alt="School Crest" className="w-full h-full object-contain p-0.5" />
                ) : (
                  <span className="text-xs font-bold" style={{ color: design.header_color }}>
                    {school.name.slice(0, 2).toUpperCase()}
                  </span>
                )}
              </div>
            )}
            <div className="text-left min-w-0">
              <p className="font-display font-bold text-xs truncate">{school.name}</p>
              {design.show_motto && school.motto && (
                <p className="text-[10px] opacity-85 italic truncate">{school.motto}</p>
              )}
            </div>
          </div>
          <p className="mt-2 text-[10px] font-semibold uppercase tracking-widest opacity-90">{badgeTitle}</p>
        </div>

        <div className="p-4 flex-1 flex flex-col items-center text-center gap-2.5">
          {design.show_photo && (
            <div
              className="rounded-xl p-0.5 border-2 overflow-hidden"
              style={{ borderColor: design.accent_color }}
            >
              <Avatar name={subject.name} photoUrl={subject.photoUrl} size="xl" />
            </div>
          )}

          <div>
            <p className="font-display font-bold text-base leading-tight">{subject.name}</p>
            <p className="font-mono text-xs font-bold mt-0.5" style={{ color: design.accent_color }}>
              {subject.code}
            </p>
            <p className="text-xs font-medium opacity-85 mt-1">{subject.primaryLine}</p>
            <p className="text-[11px] opacity-70">{subject.secondaryLine}</p>
            {design.show_contact && (
              <p className="text-[11px] font-mono opacity-75 mt-0.5">Tel: {subject.contactLine}</p>
            )}
          </div>

          {design.show_qr && (
            <div className="flex flex-col items-center mt-1">
              {qrDataUrl ? (
                <img
                  src={qrDataUrl}
                  alt={`QR ${subject.code}`}
                  className="w-24 h-24 border border-slate-200 rounded-lg p-1 bg-white"
                />
              ) : (
                <div className="w-24 h-24 border border-slate-200 rounded-lg bg-slate-100 animate-pulse" />
              )}
              <span className="mt-1 font-mono text-[10px] opacity-70">{subject.code}</span>
            </div>
          )}
        </div>

        <div
          className="px-3.5 py-2 text-white text-[10px] flex items-center justify-between"
          style={{ backgroundColor: design.accent_color }}
        >
          <span>{design.validity_label}</span>
          <span className="font-mono">{school.phone || ''}</span>
        </div>
      </div>
    );
  }

  return (
    <div
      className="w-full max-w-[490px] mx-auto border border-slate-300 rounded-xl overflow-hidden shadow-sm flex"
      style={{ backgroundColor: design.background_color, color: design.text_color }}
    >
      {design.layout === 'sidebar' && (
        <div className="w-4 shrink-0" style={{ backgroundColor: design.header_color }} />
      )}

      <div className="flex-1 flex flex-col justify-between min-w-0">
        <div
          className="px-4 py-3 text-white flex items-center justify-between gap-3"
          style={{
            backgroundColor:
              design.layout === 'sidebar' ? design.accent_color : design.header_color,
          }}
        >
          <div className="flex items-center gap-2.5 min-w-0">
            {design.show_logo && (
              <div className="w-9 h-9 rounded-md bg-white overflow-hidden flex items-center justify-center shrink-0">
                {school.logo_url ? (
                  <img src={school.logo_url} alt="School Crest" className="w-full h-full object-contain p-0.5" />
                ) : (
                  <span className="text-xs font-bold" style={{ color: design.header_color }}>
                    {school.name.slice(0, 2).toUpperCase()}
                  </span>
                )}
              </div>
            )}
            <div className="min-w-0">
              <p className="font-display text-sm font-bold truncate">{school.name}</p>
              {design.show_motto && school.motto && (
                <p className="text-[10px] opacity-85 italic truncate">{school.motto}</p>
              )}
            </div>
          </div>
          <div className="text-right shrink-0">
            <p className="text-[10px] font-semibold uppercase tracking-wider">{badgeTitle}</p>
            <p className="text-[10px] opacity-80">{design.validity_label}</p>
          </div>
        </div>

        <div className="p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="flex items-center gap-3.5 min-w-0">
            {design.show_photo && (
              <div
                className="rounded-xl p-0.5 border-2 shrink-0"
                style={{ borderColor: design.accent_color }}
              >
                <Avatar name={subject.name} photoUrl={subject.photoUrl} size="xl" />
              </div>
            )}
            <div className="min-w-0 space-y-1">
              <p className="text-[10px] font-bold uppercase tracking-wider opacity-60">
                {subject.kind === 'student' ? 'Student Name' : 'Staff / Worker'}
              </p>
              <p className="font-display text-base font-bold leading-tight truncate">{subject.name}</p>
              <p className="font-mono text-xs font-bold" style={{ color: design.accent_color }}>
                {subject.code}
              </p>
              <p className="text-xs font-medium opacity-85 truncate">{subject.primaryLine}</p>
              <p className="text-[11px] opacity-70 truncate">{subject.secondaryLine}</p>
              {design.show_contact && (
                <p className="text-[11px] font-mono opacity-75 truncate">Tel: {subject.contactLine}</p>
              )}
            </div>
          </div>

          {design.show_qr && (
            <div className="flex flex-col items-center shrink-0">
              {qrDataUrl ? (
                <img
                  src={qrDataUrl}
                  alt={`QR ${subject.code}`}
                  className="w-28 h-28 border border-slate-200 rounded-lg p-1 bg-white"
                />
              ) : (
                <div className="w-28 h-28 border border-slate-200 rounded-lg bg-slate-100 animate-pulse" />
              )}
              <span className="mt-1 font-mono text-[10px] opacity-70">{subject.code}</span>
            </div>
          )}
        </div>

        <div className="px-4 py-2 border-t border-slate-200 bg-slate-50/90 flex items-center justify-between gap-3 text-[10px] text-slate-600">
          <span className="truncate">{design.footer_note}</span>
          {design.show_signature && school.head_teacher_signature_url && (
            <div className="flex items-center gap-1.5 shrink-0">
              <img
                src={school.head_teacher_signature_url}
                alt="Signature"
                className="h-5 object-contain"
              />
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

export function IdCardStudioView({
  school,
  canEdit = true,
  onSchoolUpdated,
}: {
  school: School;
  canEdit?: boolean;
  onSchoolUpdated: (school: School) => void;
}) {
  const [targetType, setTargetType] = useState<'student' | 'staff'>('student');
  const [students, setStudents] = useState<Student[]>([]);
  const [staff, setStaff] = useState<Teacher[]>([]);
  const [selectedId, setSelectedId] = useState<number>(0);
  const [design, setDesign] = useState<IdCardDesign>(() => resolveCardDesign(school));
  const [qrDataUrl, setQrDataUrl] = useState<string>('');
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [printingBulk, setPrintingBulk] = useState(false);
  const [toast, setToast] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    setDesign(resolveCardDesign(school));
  }, [school]);

  useEffect(() => {
    setLoading(true);
    Promise.all([api.getStudents(), api.getTeachers()])
      .then(([sList, tList]) => {
        setStudents(sList);
        setStaff(tList);
        if (sList.length > 0) setSelectedId(sList[0].id);
      })
      .catch((e) => setError(e instanceof Error ? e.message : 'Unable to load school rosters'))
      .finally(() => setLoading(false));
  }, []);

  useEffect(() => {
    if (targetType === 'student') {
      if (students.length > 0 && !students.some((s) => s.id === selectedId)) {
        setSelectedId(students[0].id);
      }
    } else if (staff.length > 0 && !staff.some((t) => t.id === selectedId)) {
      setSelectedId(staff[0].id);
    }
  }, [targetType, students, staff, selectedId]);

  const activeSubject: CardSubject = useMemo(() => {
    if (targetType === 'student') {
      const s = students.find((x) => x.id === selectedId) || students[0];
      if (s) return studentToCardSubject(s);
      return {
        kind: 'student',
        name: 'Owusu Nyarko Cassandra',
        code: 'ADM-26-1001',
        primaryLine: 'Basic 4 · Section A',
        secondaryLine: 'Guardian: Mr. Samuel Owusu',
        contactLine: '024 555 0199',
      };
    }
    const t = staff.find((x) => x.id === selectedId) || staff[0];
    if (t) return teacherToCardSubject(t);
    return {
      kind: 'staff',
      name: 'Elena Rostova',
      code: 'FAC-101',
      primaryLine: 'Senior Teacher · Mathematics',
      secondaryLine: 'Teaching Staff',
      contactLine: '024 555 0144',
    };
  }, [targetType, students, staff, selectedId]);

  useEffect(() => {
    let cancelled = false;
    QRCode.toDataURL(activeSubject.code, {
      width: 260,
      margin: 1,
      errorCorrectionLevel: 'M',
      color: { dark: design.accent_color || '#062e23', light: '#ffffff' },
    }).then((url) => {
      if (!cancelled) setQrDataUrl(url);
    });
    return () => {
      cancelled = true;
    };
  }, [activeSubject.code, design.accent_color]);

  async function extractDominantCrestColor(fallbackHex: string): Promise<string> {
    const crestUrl = school.logo_url || school.crest_url;
    if (!crestUrl) return fallbackHex;
    try {
      const img = await new Promise<HTMLImageElement>((resolve, reject) => {
        const el = new Image();
        if (!crestUrl.startsWith('data:') && !crestUrl.startsWith('/')) {
          el.crossOrigin = 'anonymous';
        }
        el.onload = () => resolve(el);
        el.onerror = () => reject(new Error('Unable to read crest image'));
        el.src =
          !crestUrl.startsWith('data:') && !crestUrl.startsWith('http') && !crestUrl.startsWith('/')
            ? `/${crestUrl}`
            : crestUrl;
      });
      const size = 48;
      const canvas = document.createElement('canvas');
      canvas.width = size;
      canvas.height = size;
      const ctx = canvas.getContext('2d');
      if (!ctx) return fallbackHex;
      ctx.drawImage(img, 0, 0, size, size);
      const { data } = ctx.getImageData(0, 0, size, size);
      const buckets = new Map<string, { r: number; g: number; b: number; weight: number }>();

      for (let i = 0; i < data.length; i += 4) {
        const a = data[i + 3];
        if (a < 140) continue;
        const r = data[i];
        const g = data[i + 1];
        const b = data[i + 2];
        const max = Math.max(r, g, b);
        const min = Math.min(r, g, b);
        const lum = (0.299 * r + 0.587 * g + 0.114 * b) / 255;
        // Skip pure white/cream background and pure black strokes
        if (lum > 0.9 || lum < 0.08) continue;
        const sat = max === 0 ? 0 : (max - min) / max;
        const key = `${Math.round(r / 24)}-${Math.round(g / 24)}-${Math.round(b / 24)}`;
        const score = 1 + sat * 4;
        const existing = buckets.get(key);
        if (existing) {
          existing.r += r * score;
          existing.g += g * score;
          existing.b += b * score;
          existing.weight += score;
        } else {
          buckets.set(key, { r: r * score, g: g * score, b: b * score, weight: score });
        }
      }

      if (buckets.size === 0) return fallbackHex;
      let best: { r: number; g: number; b: number; weight: number } | null = null;
      for (const b of buckets.values()) {
        if (!best || b.weight > best.weight) best = b;
      }
      if (!best) return fallbackHex;

      let r = Math.round(best.r / best.weight);
      let g = Math.round(best.g / best.weight);
      let b = Math.round(best.b / best.weight);
      // Ensure sufficient contrast for white button text
      const lum = (0.299 * r + 0.587 * g + 0.114 * b) / 255;
      if (lum > 0.52) {
        const factor = 0.52 / lum;
        r = Math.max(0, Math.round(r * factor));
        g = Math.max(0, Math.round(g * factor));
        b = Math.max(0, Math.round(b * factor));
      }
      const toHex = (n: number) => Math.max(0, Math.min(255, n)).toString(16).padStart(2, '0');
      return `#${toHex(r)}${toHex(g)}${toHex(b)}`;
    } catch {
      return fallbackHex;
    }
  }

  async function matchSchoolBrandColors() {
    const fallback =
      school.primary_color && /^#[0-9a-fA-F]{6}$/.test(school.primary_color)
        ? school.primary_color
        : '#047857';
    const primary = await extractDominantCrestColor(fallback);
    setDesign((prev) => ({
      ...prev,
      header_color: primary,
      accent_color: primary,
      background_color: '#ffffff',
      text_color: '#0f172a',
    }));
    setToast(`Matched school crest color (${primary.toUpperCase()}) onto ID card.`);
    setTimeout(() => setToast(null), 2600);
  }

  async function applyCrestColorToSystem() {
    setSaving(true);
    setError(null);
    try {
      const fallback =
        design.accent_color && /^#[0-9a-fA-F]{6}$/.test(design.accent_color)
          ? design.accent_color
          : school.primary_color && /^#[0-9a-fA-F]{6}$/.test(school.primary_color)
          ? school.primary_color
          : '#047857';
      const primary = await extractDominantCrestColor(fallback);
      const nextDesign: IdCardDesign = {
        ...design,
        header_color: primary,
        accent_color: primary,
      };
      setDesign(nextDesign);
      await api.updateIdCardDesign(nextDesign);
      const updated = await api.updateSchoolSettings({ primary_color: primary });
      onSchoolUpdated(updated);
      setToast(`Crest brand color (${primary.toUpperCase()}) applied across ID cards and system theme.`);
      setTimeout(() => setToast(null), 3200);
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Unable to apply crest color to system');
    } finally {
      setSaving(false);
    }
  }

  async function resetColorsToDefault() {
    setSaving(true);
    setError(null);
    try {
      const nextDesign: IdCardDesign = {
        ...design,
        header_color: DEFAULT_ID_CARD_DESIGN.header_color,
        accent_color: DEFAULT_ID_CARD_DESIGN.accent_color,
        background_color: DEFAULT_ID_CARD_DESIGN.background_color,
        text_color: DEFAULT_ID_CARD_DESIGN.text_color,
      };
      setDesign(nextDesign);
      await api.updateIdCardDesign(nextDesign);
      const updated = await api.updateSchoolSettings({
        primary_color: DEFAULT_ID_CARD_DESIGN.accent_color,
      });
      onSchoolUpdated(updated);
      setToast('Reset ID card and entire system colors back to default (#047857).');
      setTimeout(() => setToast(null), 3200);
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Unable to reset colors to system default');
    } finally {
      setSaving(false);
    }
  }

  async function handleSaveDesign() {
    setSaving(true);
    setError(null);
    try {
      const updated = await api.updateIdCardDesign(design);
      onSchoolUpdated(updated);
      setToast('ID Card design saved for this school.');
      setTimeout(() => setToast(null), 2600);
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Unable to save ID card template');
    } finally {
      setSaving(false);
    }
  }

  async function handleBulkPrintAll() {
    const list =
      targetType === 'student'
        ? students.map(studentToCardSubject)
        : staff.map(teacherToCardSubject);
    if (list.length === 0) {
      setError(`No ${targetType === 'student' ? 'students' : 'staff members'} found to print.`);
      return;
    }
    setPrintingBulk(true);
    try {
      await printIdCardsHtml(list, school, design);
    } finally {
      setPrintingBulk(false);
    }
  }

  return (
    <div className="space-y-6">
      <div className="bg-white border border-slate-200 rounded-lg p-5 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div className="space-y-1">
          <div className="flex items-center gap-2">
            <CreditCard className="w-4 h-4 text-[#047857]" />
            <h2 className="font-display text-sm font-semibold text-slate-900">
              Live Student &amp; All-Staff ID Card Designer
            </h2>
          </div>
          <p className="text-xs text-slate-500">
            Preview ID cards live with passport photos, school crest, QR attendance codes, and custom brand colors. Print single badges or all campus IDs in one sheet.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-lg overflow-x-auto max-w-full">
            <button
              type="button"
              onClick={() => setTargetType('student')}
              className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                targetType === 'student'
                  ? 'bg-white text-slate-900 shadow-xs font-semibold'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              Student IDs ({students.length})
            </button>
            <button
              type="button"
              onClick={() => setTargetType('staff')}
              className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                targetType === 'staff'
                  ? 'bg-white text-slate-900 shadow-xs font-semibold'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              All Staff &amp; Workers ({staff.length})
            </button>
          </div>

          {canEdit && (
            <button
              type="button"
              onClick={handleSaveDesign}
              disabled={saving}
              className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-[#047857] hover:bg-[#065f46] rounded-lg whitespace-nowrap disabled:opacity-50"
            >
              <Save className="w-3.5 h-3.5" />
              <span>{saving ? 'Saving...' : 'Save Design'}</span>
            </button>
          )}
        </div>
      </div>

      {error && (
        <div className="bg-red-50 border border-red-200 text-red-800 text-xs px-4 py-3 rounded-lg">
          {error}
        </div>
      )}
      {toast && (
        <div className="bg-emerald-50 border border-emerald-200 text-emerald-900 text-xs px-4 py-2.5 rounded-lg flex items-center gap-2">
          <Check className="w-4 h-4 text-[#047857]" />
          <span>{toast}</span>
        </div>
      )}

      <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-start">
        {/* Left: Live Customization Controls */}
        <section className="xl:col-span-5 bg-white border border-slate-200 rounded-lg p-5 space-y-5">
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1.5">
              Preview Member ({targetType === 'student' ? 'Student' : 'Teaching / Non-Teaching Worker'})
            </label>
            <select
              value={selectedId}
              disabled={loading}
              onChange={(e) => setSelectedId(Number(e.target.value))}
              className="w-full px-3 py-2 text-sm bg-white border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#047857]"
            >
              {targetType === 'student'
                ? students.map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.student_code} — {s.first_name} {s.last_name} ({s.grade_level}
                      {s.section})
                    </option>
                  ))
                : staff.map((t) => (
                    <option key={t.id} value={t.id}>
                      {t.employee_code} — {t.first_name} {t.last_name} ({t.staff_type} · {t.designation})
                    </option>
                  ))}
            </select>
          </div>

          <div className="border-t border-slate-200 pt-4 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="text-xs font-semibold uppercase tracking-wider text-slate-700 flex items-center gap-1.5">
                <Palette className="w-3.5 h-3.5 text-[#047857]" />
                <span>Layout &amp; Brand Colors</span>
              </span>
              <div className="flex flex-wrap items-center gap-3">
                <button
                  type="button"
                  onClick={matchSchoolBrandColors}
                  className="inline-flex items-center gap-1 text-[11px] font-medium text-[#047857] hover:underline"
                >
                  <Sparkles className="w-3 h-3" />
                  <span>Match Crest Color</span>
                </button>
                {canEdit && (
                  <>
                    <button
                      type="button"
                      disabled={saving}
                      onClick={applyCrestColorToSystem}
                      className="inline-flex items-center gap-1 text-[11px] font-semibold px-2.5 py-1 rounded-md border border-slate-200 bg-[#faf8f3] text-slate-800 hover:border-[#047857] hover:text-[#047857] disabled:opacity-50"
                    >
                      <Wand2 className="w-3 h-3 text-[#047857]" />
                      <span>Apply Crest Color to System</span>
                    </button>
                    <button
                      type="button"
                      disabled={saving}
                      onClick={resetColorsToDefault}
                      className="inline-flex items-center gap-1 text-[11px] font-semibold px-2.5 py-1 rounded-md border border-slate-200 bg-white text-slate-700 hover:border-slate-400 hover:text-slate-900 disabled:opacity-50"
                    >
                      <RotateCcw className="w-3 h-3 text-slate-600" />
                      <span>Reset Colors to Default</span>
                    </button>
                  </>
                )}
              </div>
            </div>

            <div className="grid grid-cols-3 gap-2">
              {(
                [
                  { id: 'executive', label: 'Executive Banner' },
                  { id: 'sidebar', label: 'Side Stripe' },
                  { id: 'vertical', label: 'Vertical Badge' },
                ] as const
              ).map((lay) => (
                <button
                  key={lay.id}
                  type="button"
                  disabled={!canEdit}
                  onClick={() => setDesign((prev) => ({ ...prev, layout: lay.id }))}
                  className={`px-2.5 py-2 text-xs font-medium rounded-lg border transition-colors ${
                    design.layout === lay.id
                      ? 'border-[#047857] bg-emerald-50 text-[#047857] font-semibold'
                      : 'border-slate-200 text-slate-600 hover:bg-slate-50'
                  }`}
                >
                  {lay.label}
                </button>
              ))}
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 pt-1">
              {(
                [
                  { key: 'header_color', label: 'Header' },
                  { key: 'accent_color', label: 'Accent & QR' },
                  { key: 'background_color', label: 'Card Fill' },
                  { key: 'text_color', label: 'Text Color' },
                ] as const
              ).map((c) => (
                <label key={c.key} className="block space-y-1">
                  <span className="text-[11px] font-medium text-slate-600">{c.label}</span>
                  <div className="flex items-center gap-1.5 border border-slate-200 rounded-lg p-1 bg-white">
                    <input
                      type="color"
                      disabled={!canEdit}
                      value={design[c.key]}
                      onChange={(e) =>
                        setDesign((prev) => ({ ...prev, [c.key]: e.target.value }))
                      }
                      className="w-7 h-7 rounded cursor-pointer border-0 p-0"
                    />
                    <span className="font-mono text-[10px] text-slate-500 uppercase">
                      {design[c.key]}
                    </span>
                  </div>
                </label>
              ))}
            </div>
          </div>

          <div className="border-t border-slate-200 pt-4 grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Student Card Heading
              </label>
              <input
                type="text"
                disabled={!canEdit}
                value={design.student_badge_title}
                onChange={(e) =>
                  setDesign((prev) => ({ ...prev, student_badge_title: e.target.value }))
                }
                className="w-full px-3 py-1.5 text-xs border border-slate-200 rounded-lg"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Staff / Worker Heading
              </label>
              <input
                type="text"
                disabled={!canEdit}
                value={design.staff_badge_title}
                onChange={(e) =>
                  setDesign((prev) => ({ ...prev, staff_badge_title: e.target.value }))
                }
                className="w-full px-3 py-1.5 text-xs border border-slate-200 rounded-lg"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Validity Period</label>
              <input
                type="text"
                disabled={!canEdit}
                value={design.validity_label}
                onChange={(e) =>
                  setDesign((prev) => ({ ...prev, validity_label: e.target.value }))
                }
                className="w-full px-3 py-1.5 text-xs border border-slate-200 rounded-lg"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Footer Note</label>
              <input
                type="text"
                disabled={!canEdit}
                value={design.footer_note}
                onChange={(e) =>
                  setDesign((prev) => ({ ...prev, footer_note: e.target.value }))
                }
                className="w-full px-3 py-1.5 text-xs border border-slate-200 rounded-lg"
              />
            </div>
          </div>

          <div className="border-t border-slate-200 pt-4">
            <p className="text-xs font-semibold text-slate-700 mb-2">Card Fields &amp; Elements</p>
            <div className="grid grid-cols-2 sm:grid-cols-3 gap-2 text-xs">
              {(
                [
                  { key: 'show_photo', label: 'Passport Photo' },
                  { key: 'show_logo', label: 'School Crest Logo' },
                  { key: 'show_qr', label: 'QR Code' },
                  { key: 'show_motto', label: 'School Motto' },
                  { key: 'show_contact', label: 'Phone Contact' },
                  { key: 'show_signature', label: 'Head Signature' },
                ] as const
              ).map((toggle) => (
                <label key={toggle.key} className="flex items-center gap-2 cursor-pointer text-slate-700">
                  <input
                    type="checkbox"
                    disabled={!canEdit}
                    checked={Boolean(design[toggle.key])}
                    onChange={(e) =>
                      setDesign((prev) => ({ ...prev, [toggle.key]: e.target.checked }))
                    }
                    className="accent-[#047857]"
                  />
                  <span>{toggle.label}</span>
                </label>
              ))}
            </div>
          </div>

          {canEdit && (
            <div className="pt-2 flex items-center justify-between border-t border-slate-200">
              <button
                type="button"
                onClick={() => setDesign(DEFAULT_ID_CARD_DESIGN)}
                className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-600 hover:text-slate-900"
              >
                <RefreshCw className="w-3.5 h-3.5" />
                <span>Reset Default</span>
              </button>
              <button
                type="button"
                onClick={handleSaveDesign}
                disabled={saving}
                className="inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-semibold text-white bg-[#047857] hover:bg-[#065f46] rounded-lg"
              >
                <Save className="w-3.5 h-3.5" />
                <span>{saving ? 'Saving...' : 'Save Design'}</span>
              </button>
            </div>
          )}
        </section>

        {/* Right: Real-Time ID Card Preview + Single & Bulk Print */}
        <section className="xl:col-span-7 bg-slate-50 border border-slate-200 rounded-lg p-6 space-y-6">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h3 className="font-display text-sm font-semibold text-slate-900">
                Live Print Preview ({activeSubject.kind === 'student' ? 'Student' : 'Staff / Worker'})
              </h3>
              <p className="text-xs text-slate-500">
                Both photo and QR code embed directly into printed &amp; downloaded ID cards.
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                disabled={!qrDataUrl}
                onClick={() => downloadIdCardPng(activeSubject, school, design, qrDataUrl)}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-200 hover:bg-slate-100 rounded-lg disabled:opacity-50"
              >
                <Download className="w-3.5 h-3.5" />
                <span>Download PNG</span>
              </button>
              <button
                type="button"
                disabled={!qrDataUrl}
                onClick={() => printIdCardsHtml([activeSubject], school, design)}
                className="inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-semibold text-white bg-[#047857] hover:bg-[#065f46] rounded-lg disabled:opacity-50"
              >
                <Printer className="w-3.5 h-3.5" />
                <span>Print This Card</span>
              </button>
              <button
                type="button"
                disabled={printingBulk}
                onClick={handleBulkPrintAll}
                className="inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-semibold text-slate-800 bg-[#faf8f3] hover:bg-emerald-50 border border-slate-300 hover:border-[#047857] rounded-lg disabled:opacity-50"
              >
                <Users className="w-3.5 h-3.5" />
                <span>
                  {printingBulk
                    ? 'Preparing Sheet...'
                    : `Print All ${targetType === 'student' ? 'Student' : 'Staff'} IDs`}
                </span>
              </button>
            </div>
          </div>

          <div className="py-4">
            <IdCardPreviewCard
              subject={activeSubject}
              school={school}
              design={design}
              qrDataUrl={qrDataUrl}
            />
          </div>

          {/* Back Side Info Strip Preview */}
          <div className="max-w-[490px] mx-auto bg-white border border-dashed border-slate-300 rounded-xl p-4 text-xs text-slate-600 space-y-1.5">
            <div className="flex items-center justify-between border-b border-slate-200 pb-1.5">
              <span className="font-semibold text-slate-800 uppercase tracking-wider text-[10px]">
                Card Reverse / Verification Notice
              </span>
              <span className="font-mono text-[10px] text-slate-500">{school.slug}</span>
            </div>
            <p className="text-[11px]">{design.footer_note}</p>
            <p className="text-[11px] font-mono text-slate-500">
              {school.name} · {school.district} · {school.phone}
            </p>
          </div>
        </section>
      </div>
    </div>
  );
}
