import nodemailer from 'nodemailer';

export interface EmailProviderStatus {
  configured: boolean;
  provider: 'gmail-smtp' | 'preview-log';
  smtpUserMasked: string | null;
  fromName: string;
}

export interface BrandedSchoolMeta {
  name: string;
  district?: string;
  phone?: string;
  email?: string;
  address?: string;
  motto?: string;
  logo_url?: string;
  primary_color?: string;
}

export interface GmailProviderConfig {
  host: string;
  port: number;
  user: string;
  appPassword: string;
  fromName?: string;
}

function getGmailConfig(provider?: GmailProviderConfig) {
  const user = (provider?.user || process.env.GMAIL_SMTP_USER || '').trim();
  const appPassword = (provider?.appPassword || process.env.GMAIL_SMTP_APP_PASSWORD || '').trim();
  const fromName = (provider?.fromName || process.env.GMAIL_FROM_NAME || 'Sirbus Campus OS').trim();
  return {
    configured: Boolean(user && appPassword),
    user,
    appPassword,
    fromName,
    host: provider?.host || 'smtp.gmail.com',
    port: provider?.port || 465,
  };
}

export function isEmailConfigured(): boolean {
  return getGmailConfig().configured;
}

export function getEmailProviderStatus(provider?: GmailProviderConfig): EmailProviderStatus {
  const cfg = getGmailConfig(provider);
  let masked: string | null = null;
  if (cfg.user) {
    const [local, domain] = cfg.user.split('@');
    masked = domain
      ? `${(local || '').slice(0, 2)}•••@${domain}`
      : `${cfg.user.slice(0, 2)}•••`;
  }
  return {
    configured: cfg.configured,
    provider: cfg.configured ? 'gmail-smtp' : 'preview-log',
    smtpUserMasked: masked,
    fromName: cfg.fromName,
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

function safeBrandColor(color?: string): string {
  return /^#[0-9a-fA-F]{6}$/.test(String(color || '')) ? String(color) : '#047857';
}

function isSafeHttpsUrl(url?: string): boolean {
  if (!url) return false;
  return /^https?:\/\/[^\s"'<>]+$/i.test(url.trim());
}

function parseDataImage(url?: string): { mime: string; ext: string; base64: string } | null {
  if (!url) return null;
  const match = url.trim().match(/^data:(image\/(png|jpeg|jpg|webp));base64,([A-Za-z0-9+/=]+)$/);
  if (!match) return null;
  const mime = match[1] === 'image/jpg' ? 'image/jpeg' : match[1];
  const ext = match[2] === 'jpeg' || match[2] === 'jpg' ? 'jpg' : match[2];
  return { mime, ext, base64: match[3] };
}

export function buildBrandedSchoolEmailHtml(params: {
  school: BrandedSchoolMeta;
  recipientName?: string;
  subject: string;
  bodyText: string;
  otpCode?: string;
  badgeLabel?: string;
  footerNote?: string;
  useCidLogo?: boolean;
}): string {
  const accent = safeBrandColor(params.school.primary_color);
  const schoolName = escapeHtml(params.school.name || 'Sirbus Campus OS');
  const district = escapeHtml(params.school.district || 'Ghana School Management System');
  const motto = params.school.motto ? escapeHtml(params.school.motto) : '';
  const contactLine = [params.school.phone, params.school.email]
    .filter(Boolean)
    .map((v) => escapeHtml(String(v)))
    .join(' · ');

  const initials = escapeHtml(
    (params.school.name || 'SC')
      .split(/\s+/)
      .slice(0, 2)
      .map((w) => w[0] || '')
      .join('')
      .toUpperCase() || 'SC'
  );

  let logoMarkup = `<div style="width:52px;height:52px;border-radius:10px;background:#ffffff;color:${accent};font-weight:700;font-size:18px;line-height:52px;text-align:center;border:1px solid rgba(255,255,255,0.4);">${initials}</div>`;
  if (params.useCidLogo && parseDataImage(params.school.logo_url)) {
    logoMarkup = `<img src="cid:school-logo@sirbus" alt="${schoolName} logo" width="52" height="52" style="width:52px;height:52px;object-fit:contain;border-radius:10px;background:#ffffff;padding:3px;display:block;" />`;
  } else if (isSafeHttpsUrl(params.school.logo_url)) {
    logoMarkup = `<img src="${escapeHtml(params.school.logo_url!)}" alt="${schoolName} logo" width="52" height="52" style="width:52px;height:52px;object-fit:contain;border-radius:10px;background:#ffffff;padding:3px;display:block;" />`;
  } else if (params.school.logo_url?.startsWith('data:image/')) {
    logoMarkup = `<img src="${params.school.logo_url}" alt="${schoolName} logo" width="52" height="52" style="width:52px;height:52px;object-fit:contain;border-radius:10px;background:#ffffff;padding:3px;display:block;" />`;
  }

  const formattedParagraphs = escapeHtml(params.bodyText)
    .split(/\n+/)
    .filter((p) => p.trim().length > 0)
    .map((p) => `<p style="margin:0 0 12px 0;color:#334155;font-size:14px;line-height:1.6;">${p}</p>`)
    .join('');

  const greeting = params.recipientName
    ? `<p style="margin:0 0 12px 0;color:#0f172a;font-size:14px;font-weight:600;">Hello ${escapeHtml(
        params.recipientName
      )},</p>`
    : '';

  const otpSection = params.otpCode
    ? `
      <div style="margin:20px 0;padding:18px;border:1px dashed ${accent};border-radius:10px;background:#f8faf9;text-align:center;">
        <div style="font-size:11px;font-weight:700;letter-spacing:0.12em;text-transform:uppercase;color:#64748b;margin-bottom:6px;">
          One-Time Verification Code
        </div>
        <div style="font-family:ui-monospace,SFMono-Regular,Menlo,monospace;font-size:30px;font-weight:800;letter-spacing:0.25em;color:${accent};">
          ${escapeHtml(params.otpCode)}
        </div>
        <div style="font-size:11px;color:#64748b;margin-top:6px;">
          Expires in 10 minutes. Never share this code with anyone.
        </div>
      </div>
    `
    : '';

  const badge = params.badgeLabel
    ? `<span style="display:inline-block;padding:3px 10px;border-radius:6px;background:rgba(255,255,255,0.16);color:#ffffff;font-size:11px;font-weight:600;letter-spacing:0.05em;">${escapeHtml(
        params.badgeLabel
      )}</span>`
    : '';

  return `
    <!doctype html>
    <html>
      <body style="margin:0;padding:24px;background:#f4f7f5;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,sans-serif;color:#0f172a;">
        <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="max-width:600px;margin:0 auto;background:#ffffff;border:1px solid #e2e8f0;border-radius:12px;overflow:hidden;">
          <tr>
            <td style="background:${accent};padding:20px 24px;">
              <table role="presentation" width="100%" cellspacing="0" cellpadding="0">
                <tr>
                  <td width="64" valign="middle">${logoMarkup}</td>
                  <td valign="middle">
                    <div style="color:#ffffff;font-size:17px;font-weight:700;line-height:1.25;">${schoolName}</div>
                    <div style="color:rgba(255,255,255,0.88);font-size:12px;margin-top:2px;">${district}</div>
                    ${motto ? `<div style="color:rgba(255,255,255,0.78);font-size:11px;font-style:italic;margin-top:2px;">&ldquo;${motto}&rdquo;</div>` : ''}
                  </td>
                  <td align="right" valign="top">${badge}</td>
                </tr>
              </table>
            </td>
          </tr>
          <tr>
            <td style="padding:24px;">
              <h2 style="margin:0 0 14px 0;font-size:17px;font-weight:700;color:#0f172a;">${escapeHtml(
                params.subject
              )}</h2>
              ${greeting}
              ${formattedParagraphs}
              ${otpSection}
            </td>
          </tr>
          <tr>
            <td style="background:#f8fafc;border-top:1px solid #e2e8f0;padding:14px 24px;font-size:11px;color:#64748b;line-height:1.5;">
              <div style="font-weight:600;color:#334155;">${schoolName}</div>
              ${contactLine ? `<div>${contactLine}</div>` : ''}
              ${params.school.address ? `<div>${escapeHtml(params.school.address)}</div>` : ''}
              <div style="margin-top:6px;color:#94a3b8;">${escapeHtml(
                params.footerNote || 'Official communication sent via Sirbus Campus OS School Management System.'
              )}</div>
            </td>
          </tr>
        </table>
      </body>
    </html>
  `;
}

export async function sendBrandedSchoolEmail(params: {
  to: string | string[];
  school: BrandedSchoolMeta;
  recipientName?: string;
  subject: string;
  bodyText: string;
  otpCode?: string;
  badgeLabel?: string;
  footerNote?: string;
}, provider?: GmailProviderConfig): Promise<{
  delivered: boolean;
  provider: 'gmail-smtp' | 'preview-log';
  messageId?: string;
  previewHtml: string;
  error?: string;
}> {
  const cfg = getGmailConfig(provider);
  const dataLogo = parseDataImage(params.school.logo_url);
  const previewHtml = buildBrandedSchoolEmailHtml({
    ...params,
    useCidLogo: false,
  });

  if (!cfg.configured) {
    return {
      delivered: false,
      provider: 'preview-log',
      previewHtml,
    };
  }

  const smtpHtml = buildBrandedSchoolEmailHtml({
    ...params,
    useCidLogo: Boolean(dataLogo),
  });

  const transporter = nodemailer.createTransport({
    host: cfg.host,
    port: cfg.port,
    secure: cfg.port === 465,
    requireTLS: cfg.port !== 465,
    auth: {
      user: cfg.user,
      pass: cfg.appPassword,
    },
  });

  const attachments: Array<{
    filename: string;
    content: Buffer;
    cid: string;
    contentType: string;
  }> = [];

  if (dataLogo) {
    attachments.push({
      filename: `school-logo.${dataLogo.ext}`,
      content: Buffer.from(dataLogo.base64, 'base64'),
      cid: 'school-logo@sirbus',
      contentType: dataLogo.mime,
    });
  }

  const senderLabel = (params.school.name || cfg.fromName).replace(/["<>]/g, '').trim();
  const toList = Array.isArray(params.to) ? params.to : [params.to];

  try {
    const info = await transporter.sendMail({
      from: `"${senderLabel}" <${cfg.user}>`,
      to: toList.join(', '),
      replyTo: params.school.email || cfg.user,
      subject: `[${params.school.name}] ${params.subject}`,
      text: `${params.school.name}\n\n${params.bodyText}${
        params.otpCode ? `\n\nVerification Code: ${params.otpCode}\nExpires in 10 minutes.` : ''
      }`,
      html: smtpHtml,
      attachments,
    });

    return {
      delivered: true,
      provider: 'gmail-smtp',
      messageId: info.messageId,
      previewHtml,
    };
  } catch (err: unknown) {
    return {
      delivered: false,
      provider: 'gmail-smtp',
      previewHtml,
      error: err instanceof Error ? err.message : 'Gmail SMTP dispatch failed',
    };
  }
}
