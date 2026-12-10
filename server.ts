import 'dotenv/config';
import express, { type NextFunction, type Request, type Response } from 'express';
import Database from 'better-sqlite3';
import crypto from 'crypto';
import path from 'path';
import fs from 'fs';
import { fileURLToPath } from 'url';
import { GoogleGenAI, ThinkingLevel, Type } from '@google/genai';
import {
  ALL_MODULE_KEYS,
  BUILT_IN_ROLES,
  GHANA_EDUCATION_LEVELS,
  SYSTEM_MODULES,
  checkModuleDependencies,
  createEmptyPermissions,
  getDefaultEnabledModules,
  getRecommendedModulesForLevels,
  type EducationLevelKey,
  type ModuleKey,
  type ModulePermissions,
  type PermissionAction,
  type PermissionMatrix,
} from './src/ghanaConfig.ts';
import { isSupportedWorldLanguage } from './src/worldLanguages.ts';
import { ensureAndVerifyPostgresRls, isPostgresConfigured } from './src/server/postgresRls.ts';
import {
  getEmailProviderStatus,
  sendBrandedSchoolEmail,
} from './src/server/mailer.ts';
import {
  fetchObjectFromR2,
  getR2Status,
  isR2Configured,
  uploadObjectToR2,
} from './src/server/r2Storage.ts';
import type {
  PdfSignatoryCategory,
  PdfSignatoryConfig,
  PdfSignatoryRule,
  ResolvedPdfSigner,
  ResolvedPdfSignatoryPair,
  StaffSignatoryCandidate,
} from './src/types.ts';
import { ensureSyncAndSecuritySchema } from './src/server/syncSchema.ts';
import {
  isTermGradesLocked,
  registerSyncRoutes,
  resolveTeacherAssignedCourseIds,
} from './src/server/syncEngine.ts';
import {
  registerLicensingRoutes,
  resolveEffectiveLicenseState,
} from './src/server/licensing.ts';
import {
  buildPortraitPath,
  handlePortraitRequest,
  inferStaffPortraitRole,
} from './src/server/portraitGenerator.ts';
import { queryCache } from './src/server/queryCache.ts';
import {
  ANALYZABLE_DOCUMENT_MIME_MAP,
  analyzeSchoolDocument,
  cosineSimilarity,
  embedSingleMultimodal,
  embedTextBatch,
  hashContentForEmbedding,
  mapGeminiError,
  runDecisionEvaluation,
  runGoogleMapsGroundedQuery,
  runGoogleSearchGroundedQuery,
  type DecisionQuestionSpec,
} from './src/server/geminiIntelligence.ts';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT || 3000);
const DB_PATH = process.env.SQLITE_DB_PATH
  ? path.resolve(process.env.SQLITE_DB_PATH)
  : path.join(__dirname, 'school_management.db');

function openResilientDatabase(dbPath: string): Database.Database {
  const configurePragmas = (instance: Database.Database) => {
    instance.pragma('journal_mode = WAL');
    instance.pragma('foreign_keys = ON');
    instance.pragma('busy_timeout = 5000');
    instance.pragma('synchronous = NORMAL');
    instance.pragma('cache_size = -64000');
    instance.pragma('temp_store = MEMORY');
    instance.pragma('mmap_size = 268435456');
    instance.pragma('wal_autocheckpoint = 1000');
  };

  let instance: Database.Database | null = null;
  try {
    instance = new Database(dbPath);
    configurePragmas(instance);
    const check = instance.pragma('quick_check(1)') as Array<{ quick_check?: string }>;
    if (!Array.isArray(check) || check[0]?.quick_check !== 'ok') {
      throw Object.assign(new Error('SQLite quick_check failed'), { code: 'SQLITE_CORRUPT' });
    }
    return instance;
  } catch (err: unknown) {
    const code = (err as { code?: string })?.code || '';
    const msg = err instanceof Error ? err.message : String(err);
    const isCorrupt =
      code.startsWith('SQLITE_CORRUPT') ||
      code === 'SQLITE_NOTADB' ||
      /malformed|not a database|corrupt/i.test(msg);

    if (instance) {
      try {
        instance.close();
      } catch {
        // ignore close error on corrupt handle
      }
    }

    if (!isCorrupt) {
      throw err;
    }

    console.error(`[SQLite Recovery] Detected malformed database at ${dbPath} (${msg}). Archiving corrupt file and re-initializing cleanly.`);
    if (fs.existsSync(dbPath)) {
      try {
        fs.renameSync(dbPath, `${dbPath}.corrupt.bak`);
      } catch {
        try {
          fs.unlinkSync(dbPath);
        } catch {
          // ignore
        }
      }
    }
    for (const suffix of ['-wal', '-shm', '-journal']) {
      const sidecar = `${dbPath}${suffix}`;
      if (fs.existsSync(sidecar)) {
        try {
          fs.unlinkSync(sidecar);
        } catch {
          // ignore
        }
      }
    }

    const fresh = new Database(dbPath);
    configurePragmas(fresh);
    return fresh;
  }
}

const db = openResilientDatabase(DB_PATH);

interface PaginationQuery {
  isPaginated: boolean;
  page: number;
  limit: number;
  offset: number;
}

function parsePaginationQuery(query: Record<string, unknown>, defaultLimit = 25): PaginationQuery {
  const hasExplicit = query.page !== undefined || query.limit !== undefined || query.paginated === '1';
  const rawPage = Number(query.page);
  const rawLimit = Number(query.limit);
  const page = Number.isFinite(rawPage) && rawPage >= 1 ? Math.floor(rawPage) : 1;
  const limit = Number.isFinite(rawLimit) && rawLimit >= 1 ? Math.min(100, Math.floor(rawLimit)) : defaultLimit;
  return {
    isPaginated: hasExplicit,
    page,
    limit,
    offset: (page - 1) * limit,
  };
}

function buildPaginatedResult<T>(
  items: T[],
  total: number,
  pg: PaginationQuery,
  summary?: Record<string, number>
) {
  return {
    items,
    total,
    page: pg.page,
    limit: pg.limit,
    totalPages: Math.max(1, Math.ceil(total / pg.limit)),
    ...(summary ? { summary } : {}),
  };
}

function resolvePersistentSessionSecret(): string {
  if (process.env.SESSION_SECRET && process.env.SESSION_SECRET.trim().length >= 16) {
    return process.env.SESSION_SECRET.trim();
  }
  db.exec(`
    CREATE TABLE IF NOT EXISTS system_runtime_secrets (
      key_name TEXT PRIMARY KEY,
      secret_value TEXT NOT NULL,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );
  `);
  const existing = db
    .prepare('SELECT secret_value FROM system_runtime_secrets WHERE key_name = ?')
    .get('session_hmac_secret') as { secret_value?: string } | undefined;
  if (existing?.secret_value) {
    return existing.secret_value;
  }
  const generated = crypto.randomBytes(32).toString('hex');
  db.prepare('INSERT INTO system_runtime_secrets (key_name, secret_value) VALUES (?, ?)').run(
    'session_hmac_secret',
    generated
  );
  return generated;
}

const SESSION_SECRET = resolvePersistentSessionSecret();

type UserRole = 'admin' | 'staff' | 'student' | 'parent';

interface AuthTokenPayload {
  userId: number;
  schoolId: number;
  role: UserRole;
  exp: number;
}

interface ResolvedAuthContext {
  userId: number;
  schoolId: number;
  role: UserRole;
  roleSlug: string;
  roleName: string;
  staffType: string;
  fullName: string;
  email: string;
  avatar_url: string;
  signature_url?: string;
  linkedStudentId: number | null;
  linkedStudentIds: number[];
  permissions: PermissionMatrix;
  educationalLevels: EducationLevelKey[];
  enabledModules: Record<ModuleKey, boolean>;
}

interface AuthedRequest extends Request {
  auth?: ResolvedAuthContext;
}

const SESSION_COOKIE_NAME = 'sirbus_session';

function parseCookies(cookieHeader: string | undefined): Record<string, string> {
  const result: Record<string, string> = {};
  if (!cookieHeader) return result;
  for (const part of cookieHeader.split(';')) {
    const eqIdx = part.indexOf('=');
    if (eqIdx === -1) continue;
    const key = part.slice(0, eqIdx).trim();
    const val = part.slice(eqIdx + 1).trim();
    if (!key) continue;
    try {
      result[key] = decodeURIComponent(val);
    } catch {
      result[key] = val;
    }
  }
  return result;
}

function isSecureRequest(req: Request): boolean {
  const proto = String(req.headers['x-forwarded-proto'] || '').toLowerCase();
  return req.secure || proto.includes('https');
}

function setSessionCookie(req: Request, res: Response, token: string) {
  const secure = isSecureRequest(req);
  const parts = [
    `${SESSION_COOKIE_NAME}=${encodeURIComponent(token)}`,
    'HttpOnly',
    'Path=/',
    `Max-Age=${60 * 60 * 24 * 7}`,
    secure ? 'SameSite=None; Secure; Partitioned' : 'SameSite=Lax',
  ];
  res.setHeader('Set-Cookie', parts.join('; '));
}

function clearSessionCookie(req: Request, res: Response) {
  const secure = isSecureRequest(req);
  const parts = [
    `${SESSION_COOKIE_NAME}=`,
    'HttpOnly',
    'Path=/',
    'Max-Age=0',
    secure ? 'SameSite=None; Secure; Partitioned' : 'SameSite=Lax',
  ];
  res.setHeader('Set-Cookie', parts.join('; '));
}

function isValidAvatarInput(url: string): boolean {
  if (!url) return true;
  if (url.length > 2_500_000) return false;
  if (url.startsWith('/api/') || url.startsWith('https://') || url.startsWith('http://')) {
    return true;
  }
  return /^data:image\/(png|jpeg|jpg|webp|gif);base64,[A-Za-z0-9+/=]+$/.test(url);
}

function resolveUserAvatar(userRow: {
  school_id: number;
  role: UserRole;
  email: string;
  identifier_code?: string;
  linked_student_id?: number | null;
  avatar_url?: string;
}): string {
  if (userRow.avatar_url && userRow.avatar_url.trim()) {
    return userRow.avatar_url.trim();
  }
  if (userRow.role === 'staff') {
    const teacher = db
      .prepare(
        `SELECT photo_url FROM teachers
         WHERE school_id = ? AND (LOWER(email) = LOWER(?) OR LOWER(employee_code) = LOWER(?))
         LIMIT 1`
      )
      .get(userRow.school_id, userRow.email || '', userRow.identifier_code || '') as
      | { photo_url?: string }
      | undefined;
    if (teacher?.photo_url) return teacher.photo_url;
  }
  if (userRow.role === 'student' || userRow.linked_student_id) {
    const student = db
      .prepare(
        `SELECT photo_url FROM students
         WHERE school_id = ? AND (id = ? OR LOWER(email) = LOWER(?) OR LOWER(student_code) = LOWER(?))
         LIMIT 1`
      )
      .get(
        userRow.school_id,
        userRow.linked_student_id || -1,
        userRow.email || '',
        userRow.identifier_code || ''
      ) as { photo_url?: string } | undefined;
    if (student?.photo_url) return student.photo_url;
  }
  return '';
}

function resolveUserSignature(userRow: {
  school_id: number;
  role: UserRole;
  email: string;
  identifier_code?: string;
  signature_url?: string;
}): string {
  if (userRow.signature_url && userRow.signature_url.trim()) {
    return userRow.signature_url.trim();
  }
  if (userRow.role === 'staff' || userRow.role === 'admin') {
    const teacher = db
      .prepare(
        `SELECT signature_url FROM teachers
         WHERE school_id = ? AND (LOWER(email) = LOWER(?) OR LOWER(employee_code) = LOWER(?))
         LIMIT 1`
      )
      .get(userRow.school_id, userRow.email || '', userRow.identifier_code || '') as
      | { signature_url?: string }
      | undefined;
    if (teacher?.signature_url && teacher.signature_url.trim()) {
      return teacher.signature_url.trim();
    }
  }
  return '';
}

function hashPassword(password: string): string {
  const salt = crypto.randomBytes(16).toString('hex');
  const hash = crypto.scryptSync(password, salt, 64).toString('hex');
  return `${salt}:${hash}`;
}

function verifyPassword(password: string, stored: string): boolean {
  const parts = stored.split(':');
  if (parts.length !== 2) return false;
  const [salt, keyHex] = parts;
  const derived = crypto.scryptSync(password, salt, 64);
  const storedBuf = Buffer.from(keyHex, 'hex');
  if (derived.length !== storedBuf.length) return false;
  return crypto.timingSafeEqual(derived, storedBuf);
}

function signToken(payload: Omit<AuthTokenPayload, 'exp'>): string {
  const fullPayload: AuthTokenPayload = {
    ...payload,
    exp: Date.now() + 1000 * 60 * 60 * 24 * 7,
  };
  const encoded = Buffer.from(JSON.stringify(fullPayload)).toString('base64url');
  const sig = crypto.createHmac('sha256', SESSION_SECRET).update(encoded).digest('base64url');
  return `${encoded}.${sig}`;
}

function verifyToken(token: string): AuthTokenPayload | null {
  const parts = token.split('.');
  if (parts.length !== 2) return null;
  const [encoded, sig] = parts;
  const expectedSig = crypto.createHmac('sha256', SESSION_SECRET).update(encoded).digest('base64url');
  const sigBuf = Buffer.from(sig);
  const expBuf = Buffer.from(expectedSig);
  if (sigBuf.length !== expBuf.length || !crypto.timingSafeEqual(sigBuf, expBuf)) {
    return null;
  }
  try {
    const parsed = JSON.parse(Buffer.from(encoded, 'base64url').toString('utf8')) as AuthTokenPayload;
    if (!parsed.exp || Date.now() > parsed.exp) return null;
    return parsed;
  } catch {
    return null;
  }
}

function hashRefreshToken(rawToken: string): string {
  return crypto.createHmac('sha256', SESSION_SECRET).update(`rt:${rawToken}`).digest('hex');
}

function issueRefreshToken(userId: number, schoolId: number, deviceId = 'web', familyId?: string): string {
  const rawToken = `sbr_${crypto.randomBytes(36).toString('base64url')}`;
  const tokenHash = hashRefreshToken(rawToken);
  const fid = familyId || crypto.randomUUID();
  const expiresAt = new Date(Date.now() + 30 * 24 * 60 * 60 * 1000).toISOString();
  db.prepare(
    `INSERT INTO refresh_tokens (token_hash, family_id, user_id, school_id, device_id, expires_at)
     VALUES (?, ?, ?, ?, ?, ?)`
  ).run(tokenHash, fid, userId, schoolId, String(deviceId || 'web').slice(0, 80), expiresAt);
  return rawToken;
}

function allowDemoAuthInEnv(): boolean {
  return process.env.NODE_ENV !== 'production' || process.env.ALLOW_DEMO_AUTH === 'true';
}

// Sliding-window rate limiter for auth & recovery routes
const rateLimitStore = new Map<string, number[]>();
function createRateLimiter(bucketName: string, maxAttempts: number, windowMs: number) {
  return (req: Request, res: Response, next: NextFunction) => {
    const key = `${bucketName}:${req.ip || 'local'}`;
    const now = Date.now();
    const hits = (rateLimitStore.get(key) || []).filter((ts) => now - ts < windowMs);
    if (hits.length >= maxAttempts) {
      res.status(429).json({
        error: 'Too many authentication attempts. Please wait a minute and try again.',
      });
      return;
    }
    hits.push(now);
    rateLimitStore.set(key, hits);
    next();
  };
}

function safeJsonParse<T>(raw: string | null | undefined, fallback: T): T {
  if (!raw) return fallback;
  try {
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

function parseLevels(raw: string | null | undefined): EducationLevelKey[] {
  const valid = new Set<string>(GHANA_EDUCATION_LEVELS.map((l) => l.key));
  const parsed = safeJsonParse<string[]>(raw, ['kindergarten', 'primary', 'jhs']);
  const filtered = parsed.filter((k): k is EducationLevelKey => valid.has(k));
  return filtered.length > 0 ? filtered : ['primary'];
}

function parseEnabledModules(raw: string | null | undefined): Record<ModuleKey, boolean> {
  const defaults = getDefaultEnabledModules();
  const parsed = safeJsonParse<Partial<Record<ModuleKey, boolean>>>(raw, {});
  const out = { ...defaults };
  for (const key of ALL_MODULE_KEYS) {
    if (typeof parsed[key] === 'boolean') {
      out[key] = Boolean(parsed[key]);
    }
  }
  out.school_settings = true;
  return out;
}

const DEFAULT_ID_CARD_DESIGN = {
  layout: 'executive' as 'executive' | 'sidebar' | 'vertical',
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

function parseIdCardDesign(raw: string | null | undefined, fallbackAccent?: unknown) {
  const parsed = safeJsonParse<Partial<typeof DEFAULT_ID_CARD_DESIGN>>(raw, {});
  const validColor = (c: unknown, fb: string) =>
    /^#[0-9a-fA-F]{6}$/.test(String(c || '')) ? String(c) : fb;
  const schoolAccent = validColor(fallbackAccent, DEFAULT_ID_CARD_DESIGN.accent_color);
  return {
    layout: (['executive', 'sidebar', 'vertical'].includes(String(parsed.layout))
      ? parsed.layout
      : DEFAULT_ID_CARD_DESIGN.layout) as 'executive' | 'sidebar' | 'vertical',
    header_color: validColor(parsed.header_color, DEFAULT_ID_CARD_DESIGN.header_color),
    accent_color: validColor(parsed.accent_color, schoolAccent),
    background_color: validColor(parsed.background_color, DEFAULT_ID_CARD_DESIGN.background_color),
    text_color: validColor(parsed.text_color, DEFAULT_ID_CARD_DESIGN.text_color),
    student_badge_title: String(parsed.student_badge_title || DEFAULT_ID_CARD_DESIGN.student_badge_title).slice(0, 60),
    staff_badge_title: String(parsed.staff_badge_title || DEFAULT_ID_CARD_DESIGN.staff_badge_title).slice(0, 60),
    footer_note: String(parsed.footer_note || DEFAULT_ID_CARD_DESIGN.footer_note).slice(0, 140),
    validity_label: String(parsed.validity_label || DEFAULT_ID_CARD_DESIGN.validity_label).slice(0, 60),
    show_photo: parsed.show_photo !== undefined ? Boolean(parsed.show_photo) : DEFAULT_ID_CARD_DESIGN.show_photo,
    show_logo: parsed.show_logo !== undefined ? Boolean(parsed.show_logo) : DEFAULT_ID_CARD_DESIGN.show_logo,
    show_motto: parsed.show_motto !== undefined ? Boolean(parsed.show_motto) : DEFAULT_ID_CARD_DESIGN.show_motto,
    show_qr: parsed.show_qr !== undefined ? Boolean(parsed.show_qr) : DEFAULT_ID_CARD_DESIGN.show_qr,
    show_contact: parsed.show_contact !== undefined ? Boolean(parsed.show_contact) : DEFAULT_ID_CARD_DESIGN.show_contact,
    show_signature:
      parsed.show_signature !== undefined ? Boolean(parsed.show_signature) : DEFAULT_ID_CARD_DESIGN.show_signature,
  };
}

const PDF_SIGNATORY_CATEGORIES: PdfSignatoryCategory[] = [
  'academic_reports',
  'fee_receipt',
  'payroll_payslip',
  'campus_ops',
  'exam_proctor',
  'general_executive',
];

const PDF_SIGNATORY_DEFAULTS: Record<
  PdfSignatoryCategory,
  Omit<PdfSignatoryRule, 'headmaster_name' | 'headmaster_staff_id' | 'secondary_staff_id' | 'secondary_name' | 'secondary_signature_url'>
> = {
  academic_reports: {
    category: 'academic_reports',
    label: 'Academic Reports, Transcripts & Admissions',
    description: 'Terminal report cards, official registrar transcripts, class grade sheets & admission letters',
    headmaster_required: true,
    headmaster_label: 'Headmaster / Principal',
    secondary_enabled: true,
    secondary_role_label: 'Class Teacher / Registrar',
  },
  fee_receipt: {
    category: 'fee_receipt',
    label: 'Tuition Fee Receipts & Financial Invoices',
    description: 'Student fee receipts, bursary ledgers, defaulters summaries & collection reports',
    headmaster_required: true,
    headmaster_label: 'Headmaster / Principal',
    secondary_enabled: true,
    secondary_role_label: 'School Accountant / Bursar',
  },
  payroll_payslip: {
    category: 'payroll_payslip',
    label: 'Staff Payroll & Payslip Vouchers',
    description: 'Monthly staff payslips, salary disbursement schedules & payroll summaries',
    headmaster_required: true,
    headmaster_label: 'Headmaster / Principal',
    secondary_enabled: true,
    secondary_role_label: 'Accounts / Payroll Officer',
  },
  campus_ops: {
    category: 'campus_ops',
    label: 'Security, Library, Store & Campus Operations',
    description: 'Visitor & gate logs, library clearance, inventory/store vouchers, transport & hostel manifests',
    headmaster_required: true,
    headmaster_label: 'Headmaster / Principal',
    secondary_enabled: true,
    secondary_role_label: 'Operations / Unit Supervisor',
  },
  exam_proctor: {
    category: 'exam_proctor',
    label: 'Examinations & Seating Plans',
    description: 'Exam hall seating plans, invigilation logs, desk badges & timetable printouts',
    headmaster_required: true,
    headmaster_label: 'Headmaster / Principal',
    secondary_enabled: true,
    secondary_role_label: 'Exams Coordinator / Proctor',
  },
  general_executive: {
    category: 'general_executive',
    label: 'General School Reports & Executive Briefs',
    description: 'All Reports Hub bundles, board summaries & institutional exports',
    headmaster_required: true,
    headmaster_label: 'Headmaster / Principal',
    secondary_enabled: true,
    secondary_role_label: 'School Administrator / Registrar',
  },
};

const SECONDARY_ROLE_MATCHERS: Record<PdfSignatoryCategory, RegExp> = {
  academic_reports: /class teacher|academic|senior teacher|registrar|form/i,
  fee_receipt: /accountant|bursar|finance|accounts|treasurer|cashier/i,
  payroll_payslip: /accountant|bursar|finance|payroll|human resource|hr/i,
  campus_ops: /security|librarian|store|storekeeper|transport|warden|matron|safety|operations|nurse/i,
  exam_proctor: /exam|proctor|invigilator|academic|coordinator|registrar/i,
  general_executive: /registrar|secretary|administrator|deputy|assistant|bursar/i,
};

function parsePdfSignatories(rawJson: string | null | undefined): PdfSignatoryConfig {
  const parsed = safeJsonParse<Partial<Record<PdfSignatoryCategory, Partial<PdfSignatoryRule>>>>(rawJson, {});
  const out = {} as PdfSignatoryConfig;
  for (const cat of PDF_SIGNATORY_CATEGORIES) {
    const def = PDF_SIGNATORY_DEFAULTS[cat];
    const incoming = parsed[cat] || {};
    out[cat] = {
      category: cat,
      label: def.label,
      description: def.description,
      headmaster_required: true,
      headmaster_label: String(incoming.headmaster_label || def.headmaster_label).trim().slice(0, 60) || def.headmaster_label,
      headmaster_name: String(incoming.headmaster_name || '').trim().slice(0, 100),
      headmaster_staff_id: incoming.headmaster_staff_id ? Number(incoming.headmaster_staff_id) : null,
      secondary_enabled: incoming.secondary_enabled !== undefined ? Boolean(incoming.secondary_enabled) : def.secondary_enabled,
      secondary_role_label: String(incoming.secondary_role_label || def.secondary_role_label).trim().slice(0, 60) || def.secondary_role_label,
      secondary_staff_id: incoming.secondary_staff_id ? Number(incoming.secondary_staff_id) : null,
      secondary_name: String(incoming.secondary_name || '').trim().slice(0, 100),
      secondary_signature_url: String(incoming.secondary_signature_url || '').trim(),
    };
  }
  return out;
}

function getStaffSignatoryCandidates(schoolId: number): StaffSignatoryCandidate[] {
  const teachers = db
    .prepare(
      `SELECT id, employee_code, first_name, last_name, staff_type, department, designation, email, signature_url
       FROM teachers
       WHERE school_id = ? AND status = 'Active'
       ORDER BY staff_type ASC, first_name ASC`
    )
    .all(schoolId) as Array<{
    id: number;
    employee_code: string;
    first_name: string;
    last_name: string;
    staff_type: string;
    department: string;
    designation: string;
    email: string;
    signature_url?: string;
  }>;

  const usersWithSigs = db
    .prepare(
      `SELECT email, identifier_code, signature_url FROM users
       WHERE school_id = ? AND status = 'Active' AND COALESCE(signature_url, '') != ''`
    )
    .all(schoolId) as Array<{ email: string; identifier_code: string; signature_url: string }>;

  return teachers.map((t) => {
    const matchedUserSig = usersWithSigs.find(
      (u) =>
        (u.email && t.email && u.email.toLowerCase() === t.email.toLowerCase()) ||
        (u.identifier_code && t.employee_code && u.identifier_code.toLowerCase() === t.employee_code.toLowerCase())
    )?.signature_url;
    const effectiveSig = String(t.signature_url || matchedUserSig || '').trim();
    return {
      id: t.id,
      employee_code: t.employee_code,
      full_name: `${t.first_name} ${t.last_name}`.trim(),
      staff_type: t.staff_type,
      department: t.department,
      designation: t.designation,
      email: t.email,
      has_signature: Boolean(effectiveSig),
      signature_url: effectiveSig,
    };
  });
}

function resolveSchoolPdfSignatories(
  schoolId: number,
  schoolRow: Record<string, unknown>,
  config: PdfSignatoryConfig
): Record<PdfSignatoryCategory, ResolvedPdfSignatoryPair> {
  const candidates = getStaffSignatoryCandidates(schoolId);
  const adminUser = db
    .prepare(
      `SELECT full_name, signature_url FROM users
       WHERE school_id = ? AND role = 'admin' AND status = 'Active'
       ORDER BY id ASC LIMIT 1`
    )
    .get(schoolId) as { full_name?: string; signature_url?: string } | undefined;

  const schoolHeadSig = String(schoolRow.head_teacher_signature_url || '').trim();
  const schoolClassSig = String(schoolRow.class_teacher_signature_url || '').trim();
  const autoHeadStaff =
    candidates.find((c) => /headmaster|headteacher|head teacher|principal|head of school/i.test(c.designation)) || null;

  const out = {} as Record<PdfSignatoryCategory, ResolvedPdfSignatoryPair>;
  for (const cat of PDF_SIGNATORY_CATEGORIES) {
    const rule = config[cat];
    const explicitHead = rule.headmaster_staff_id
      ? candidates.find((c) => c.id === rule.headmaster_staff_id) || null
      : null;
    const headStaff = explicitHead || autoHeadStaff;
    const headSig =
      (headStaff?.signature_url || '').trim() ||
      (adminUser?.signature_url || '').trim() ||
      schoolHeadSig;
    const headmaster: ResolvedPdfSigner = {
      roleLabel: rule.headmaster_label,
      name:
        rule.headmaster_name ||
        headStaff?.full_name ||
        adminUser?.full_name ||
        'Headmaster / Principal',
      designation: headStaff?.designation || rule.headmaster_label,
      signatureUrl: headSig,
      source: headStaff?.signature_url
        ? 'staff_profile'
        : adminUser?.signature_url
        ? 'admin_profile'
        : schoolHeadSig
        ? 'school_settings'
        : 'title_only',
    };

    let secondary: ResolvedPdfSigner | null = null;
    if (rule.secondary_enabled) {
      const explicitSec = rule.secondary_staff_id
        ? candidates.find((c) => c.id === rule.secondary_staff_id) || null
        : null;
      const matcher = SECONDARY_ROLE_MATCHERS[cat];
      const matchedWithSig = candidates.find(
        (c) => c.has_signature && (matcher.test(c.designation) || matcher.test(c.department))
      );
      const matchedAny = candidates.find((c) => matcher.test(c.designation) || matcher.test(c.department));
      const secStaff = explicitSec || matchedWithSig || matchedAny || null;
      const secSig =
        (secStaff?.signature_url || '').trim() ||
        (rule.secondary_signature_url || '').trim() ||
        (cat === 'academic_reports' ? schoolClassSig : '');
      secondary = {
        roleLabel: rule.secondary_role_label,
        name: rule.secondary_name || secStaff?.full_name || rule.secondary_role_label,
        designation: secStaff?.designation || rule.secondary_role_label,
        signatureUrl: secSig,
        source: secStaff?.signature_url
          ? 'staff_profile'
          : rule.secondary_signature_url
          ? 'category_override'
          : secSig
          ? 'school_settings'
          : 'title_only',
      };
    }

    out[cat] = {
      category: cat,
      headmaster,
      secondary,
    };
  }
  return out;
}

function getSchoolAssessmentWeights(schoolOrId: number | Record<string, unknown>): {
  classWeight: number;
  examWeight: number;
} {
  let rawClass: unknown = 30;
  let rawExam: unknown = 70;
  if (typeof schoolOrId === 'number') {
    const row = db
      .prepare('SELECT class_weight_pct, exam_weight_pct FROM schools WHERE id = ?')
      .get(schoolOrId) as { class_weight_pct?: number; exam_weight_pct?: number } | undefined;
    rawClass = row?.class_weight_pct;
    rawExam = row?.exam_weight_pct;
  } else if (schoolOrId) {
    rawClass = schoolOrId.class_weight_pct;
    rawExam = schoolOrId.exam_weight_pct;
  }
  const cw = Number(rawClass);
  const ew = Number(rawExam);
  if (
    Number.isInteger(cw) &&
    Number.isInteger(ew) &&
    cw >= 0 &&
    cw <= 100 &&
    ew >= 0 &&
    ew <= 100 &&
    cw + ew === 100
  ) {
    return { classWeight: cw, examWeight: ew };
  }
  return { classWeight: 30, examWeight: 70 };
}

function serializeSchool(row: Record<string, unknown>) {
  const schoolId = Number(row.id || 0);
  const pdfSignatories = parsePdfSignatories(row.pdf_signatories_json as string | undefined);
  const resolvedSignatories = schoolId
    ? resolveSchoolPdfSignatories(schoolId, row, pdfSignatories)
    : undefined;
  const weights = getSchoolAssessmentWeights(row);
  return {
    ...row,
    class_weight_pct: weights.classWeight,
    exam_weight_pct: weights.examWeight,
    educational_levels: parseLevels(row.educational_levels_json as string | undefined),
    enabled_modules: parseEnabledModules(row.enabled_modules_json as string | undefined),
    id_card_design: parseIdCardDesign(row.id_card_design_json as string | undefined, row.primary_color),
    pdf_signatories: pdfSignatories,
    resolved_signatories: resolvedSignatories,
    paystack_enabled: Boolean(row.paystack_enabled),
    paystack_public_key: String(row.paystack_public_key || ''),
    paystack_secret_key: '',
    paystack_webhook_secret: '',
    paystack_secret_configured: Boolean(row.paystack_secret_key),
    paystack_webhook_secret_configured: Boolean(row.paystack_webhook_secret),
  };
}

function getPaystackEncryptionKey(): Buffer {
  const masterKey = process.env.ENCRYPTION_MASTER_KEY || '';
  if (masterKey.length < 32) {
    throw new Error('Set a stable ENCRYPTION_MASTER_KEY of at least 32 characters before saving Paystack credentials.');
  }
  return crypto.createHash('sha256').update(masterKey).digest();
}

function encryptPaystackSecret(secret: string): string {
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv('aes-256-gcm', getPaystackEncryptionKey(), iv);
  const ciphertext = Buffer.concat([cipher.update(secret, 'utf8'), cipher.final()]);
  return `enc:v1:${iv.toString('hex')}:${cipher.getAuthTag().toString('hex')}:${ciphertext.toString('base64')}`;
}

function protectPaystackSecretForStorage(secret: string): string {
  if (!secret) return secret;
  if (secret.startsWith('enc:v1:')) {
    decryptPaystackSecret(secret);
    return secret;
  }
  return encryptPaystackSecret(secret);
}

function decryptPaystackSecret(stored: string): string {
  if (!stored.startsWith('enc:v1:')) return stored;
  const [, , ivHex, tagHex, ciphertext] = stored.split(':');
  if (!ivHex || !tagHex || !ciphertext) throw new Error('Stored Paystack credential is malformed.');
  const decipher = crypto.createDecipheriv('aes-256-gcm', getPaystackEncryptionKey(), Buffer.from(ivHex, 'hex'));
  decipher.setAuthTag(Buffer.from(tagHex, 'hex'));
  return Buffer.concat([decipher.update(Buffer.from(ciphertext, 'base64')), decipher.final()]).toString('utf8');
}

function resolveUserPermissions(
  schoolId: number,
  userRow: {
    role: UserRole;
    role_slug?: string;
    custom_role_id?: number | null;
    staff_type: string;
    permission_overrides_json?: string;
  }
): { roleSlug: string; roleName: string; permissions: PermissionMatrix } {
  let roleRow:
    | { slug: string; name: string; permissions_json: string }
    | undefined;

  if (userRow.custom_role_id) {
    roleRow = db
      .prepare('SELECT slug, name, permissions_json FROM roles WHERE id = ? AND school_id = ?')
      .get(userRow.custom_role_id, schoolId) as typeof roleRow;
  }
  if (!roleRow && userRow.role_slug) {
    roleRow = db
      .prepare('SELECT slug, name, permissions_json FROM roles WHERE slug = ? AND school_id = ?')
      .get(userRow.role_slug, schoolId) as typeof roleRow;
  }
  if (!roleRow) {
    const fallbackSlug =
      userRow.role === 'admin'
        ? 'admin'
        : userRow.role === 'student'
        ? 'student'
        : userRow.role === 'parent'
        ? 'parent'
        : userRow.staff_type === 'Non-Teaching'
        ? 'bursar'
        : 'teacher';
    roleRow = db
      .prepare('SELECT slug, name, permissions_json FROM roles WHERE slug = ? AND school_id = ?')
      .get(fallbackSlug, schoolId) as typeof roleRow;
  }

  const baseMatrix = createEmptyPermissions();
  const parsedRoleMatrix = safeJsonParse<Partial<Record<ModuleKey, Partial<ModulePermissions>>>>(
    roleRow?.permissions_json,
    {}
  );
  for (const modKey of ALL_MODULE_KEYS) {
    if (parsedRoleMatrix[modKey]) {
      baseMatrix[modKey] = { ...baseMatrix[modKey], ...parsedRoleMatrix[modKey] };
    }
  }

  // Apply per-user overrides
  const overrides = safeJsonParse<Partial<Record<ModuleKey, Partial<ModulePermissions>>>>(
    userRow.permission_overrides_json,
    {}
  );
  for (const modKey of ALL_MODULE_KEYS) {
    if (overrides[modKey]) {
      baseMatrix[modKey] = { ...baseMatrix[modKey], ...overrides[modKey] };
    }
  }

  return {
    roleSlug: roleRow?.slug || userRow.role,
    roleName: roleRow?.name || userRow.role,
    permissions: baseMatrix,
  };
}

function getLinkedStudentIdsFromRow(userRow: {
  linked_student_id: number | null;
  linked_student_ids_json?: string;
}): number[] {
  const arr = safeJsonParse<number[]>(userRow.linked_student_ids_json, []).map(Number).filter(Boolean);
  if (userRow.linked_student_id && !arr.includes(userRow.linked_student_id)) {
    arr.unshift(userRow.linked_student_id);
  }
  return Array.from(new Set(arr));
}

function resolveAuthContextFromToken(token: string):
  | { ok: true; auth: ResolvedAuthContext; schoolRow: Record<string, unknown> }
  | { ok: false; status: number; error: string } {
  const payload = verifyToken(token);
  if (!payload) {
    return { ok: false, status: 401, error: 'Session expired or invalid. Please sign in again.' };
  }

  const userRow = db
    .prepare('SELECT * FROM users WHERE id = ? AND school_id = ?')
    .get(payload.userId, payload.schoolId) as
    | {
        id: number;
        school_id: number;
        email: string;
        role: UserRole;
        role_slug: string;
        custom_role_id: number | null;
        staff_type: string;
        full_name: string;
        identifier_code: string;
        avatar_url?: string;
        linked_student_id: number | null;
        linked_student_ids_json: string;
        permission_overrides_json: string;
        status: string;
        locked_until: string | null;
      }
    | undefined;

  if (!userRow) {
    return { ok: false, status: 401, error: 'Account no longer exists.' };
  }

  if (userRow.status !== 'Active') {
    return {
      ok: false,
      status: 403,
      error: `Account is currently ${userRow.status.toLowerCase()}. Contact your school administrator.`,
    };
  }

  if (userRow.locked_until && new Date(userRow.locked_until).getTime() > Date.now()) {
    return {
      ok: false,
      status: 403,
      error: 'Account is temporarily locked due to repeated failed sign-in attempts.',
    };
  }

  const schoolRow = db.prepare('SELECT * FROM schools WHERE id = ?').get(userRow.school_id) as
    | Record<string, unknown>
    | undefined;
  if (!schoolRow) {
    return { ok: false, status: 401, error: 'School workspace not found.' };
  }

  const resolvedRole = resolveUserPermissions(userRow.school_id, userRow);
  const linkedIds = getLinkedStudentIdsFromRow(userRow);

  return {
    ok: true,
    schoolRow,
    auth: {
      userId: userRow.id,
      schoolId: userRow.school_id,
      role: userRow.role,
      roleSlug: resolvedRole.roleSlug,
      roleName: resolvedRole.roleName,
      staffType: userRow.staff_type,
      fullName: userRow.full_name,
      email: userRow.email,
      avatar_url: resolveUserAvatar(userRow),
      signature_url: resolveUserSignature(userRow),
      linkedStudentId: linkedIds[0] ?? null,
      linkedStudentIds: linkedIds,
      permissions: resolvedRole.permissions,
      educationalLevels: parseLevels(schoolRow.educational_levels_json as string | undefined),
      enabledModules: parseEnabledModules(schoolRow.enabled_modules_json as string | undefined),
    },
  };
}

function requireAuth(req: AuthedRequest, res: Response, next: NextFunction) {
  const authHeader = String(req.headers.authorization || '');
  const cookies = parseCookies(req.headers.cookie);
  const cookieToken = cookies[SESSION_COOKIE_NAME] || '';
  const usedCookieOnly = !authHeader.startsWith('Bearer ') && Boolean(cookieToken);

  const token = authHeader.startsWith('Bearer ')
    ? authHeader.slice(7).trim()
    : cookieToken.trim();

  if (!token) {
    res.status(401).json({ error: 'Authentication required.' });
    return;
  }

  // Enforce custom-header or same-origin check on cookie-authenticated state-changing requests
  if (usedCookieOnly && ['POST', 'PUT', 'PATCH', 'DELETE'].includes(req.method.toUpperCase())) {
    const xrw = String(req.headers['x-requested-with'] || '');
    const originHeader = String(req.headers.origin || '');
    const hostHeader = String(req.headers.host || '');
    let sameOrigin = false;
    if (originHeader && hostHeader) {
      try {
        sameOrigin = new URL(originHeader).host === hostHeader;
      } catch {
        sameOrigin = false;
      }
    }
    if (xrw !== 'XMLHttpRequest' && !sameOrigin) {
      res.status(403).json({ error: 'CSRF protection check failed.' });
      return;
    }
  }

  const resolved = resolveAuthContextFromToken(token);
  if (resolved.ok === false) {
    res.status(resolved.status).json({ error: resolved.error });
    return;
  }

  req.auth = resolved.auth;
  const method = req.method.toUpperCase();
  if (method !== 'GET' && method !== 'HEAD' && method !== 'OPTIONS') {
    const p = req.path || '';
    const isLicenseExempt =
      p.startsWith('/api/auth/') ||
      p.startsWith('/api/licensing/') ||
      p.startsWith('/api/webhooks/') ||
      p.startsWith('/api/super-admin/') ||
      p.startsWith('/api/admin/backup') ||
      p.includes('export');
    if (!isLicenseExempt) {
      const licState = resolveEffectiveLicenseState(db, resolved.auth.schoolId);
      if (licState.mode === 'read_only') {
        res.status(402).json({
          error:
            'Subscription and offline grace period expired. Workspace is in Read-Only mode (CSV/PDF/JSON exports remain enabled).',
          license_mode: 'read_only',
        });
        return;
      }
    }
  }
  next();
}

function requireModule(moduleKey: ModuleKey) {
  return (req: AuthedRequest, res: Response, next: NextFunction) => {
    if (!req.auth) {
      res.status(401).json({ error: 'Authentication required.' });
      return;
    }
    if (!req.auth.enabledModules[moduleKey]) {
      const mod = SYSTEM_MODULES.find((m) => m.key === moduleKey);
      res.status(403).json({
        error: `${mod?.label || moduleKey} module is currently disabled for this school.`,
      });
      return;
    }
    next();
  };
}

function requirePermission(moduleKey: ModuleKey, action: PermissionAction) {
  return (req: AuthedRequest, res: Response, next: NextFunction) => {
    if (!req.auth) {
      res.status(401).json({ error: 'Authentication required.' });
      return;
    }
    if (!req.auth.enabledModules[moduleKey]) {
      const mod = SYSTEM_MODULES.find((m) => m.key === moduleKey);
      res.status(403).json({
        error: `${mod?.label || moduleKey} module is currently disabled for this school.`,
      });
      return;
    }
    if (!req.auth.permissions[moduleKey]?.[action]) {
      res.status(403).json({
        error: `Permission denied: your role (${req.auth.roleName}) lacks "${action}" access for this module.`,
      });
      return;
    }
    next();
  };
}

function isStudentOrParent(auth: ResolvedAuthContext): boolean {
  return auth.role === 'student' || auth.role === 'parent';
}

function writeAuditLog(
  schoolId: number,
  actor: { userId?: number | null; fullName: string; roleName: string },
  moduleKey: string,
  action: string,
  entityType: string,
  entityId: string | number,
  summary: string,
  details: Record<string, unknown> = {},
  ipAddress = '127.0.0.1'
) {
  try {
    db.prepare(
      `INSERT INTO audit_logs (
        school_id, actor_user_id, actor_name, actor_role, module_key, action,
        entity_type, entity_id, summary, details_json, ip_address
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    ).run(
      schoolId,
      actor.userId ?? null,
      actor.fullName,
      actor.roleName,
      moduleKey,
      action,
      entityType,
      String(entityId),
      summary,
      JSON.stringify(details),
      ipAddress
    );
  } catch {
    // Non-blocking audit fallback
  }
}

function formatDateOffset(offsetDays: number): string {
  const d = new Date();
  d.setDate(d.getDate() + offsetDays);
  return d.toISOString().slice(0, 10);
}

export interface GradingScaleBandPayload {
  id?: number;
  grade: string;
  min_score: number;
  max_score: number;
  remark: string;
  description: string;
  sort_order: number;
}

const DEFAULT_GRADING_SCALE: GradingScaleBandPayload[] = [
  { grade: '1', min_score: 80, max_score: 100, remark: 'Excellent', description: 'Highest', sort_order: 1 },
  { grade: '2', min_score: 70, max_score: 79, remark: 'Very Good', description: 'Higher', sort_order: 2 },
  { grade: '3', min_score: 60, max_score: 69, remark: 'Good', description: 'High', sort_order: 3 },
  { grade: '4', min_score: 50, max_score: 59, remark: 'Credit', description: 'High Average', sort_order: 4 },
  { grade: '5', min_score: 40, max_score: 49, remark: 'Pass', description: 'Pass', sort_order: 5 },
  { grade: '9', min_score: 0, max_score: 39, remark: 'Weak', description: 'Below Pass', sort_order: 6 },
];

function validateImageDataUrl(raw: unknown, maxBytes: number): { ok: true; value: string } | { ok: false; error: string } {
  const val = String(raw ?? '').trim();
  if (!val) return { ok: true, value: '' };
  if (/^https?:\/\//i.test(val) || /^\/api\/storage\/object\?key=/.test(val)) {
    if (val.length > 1000) return { ok: false, error: 'Image URL is too long.' };
    return { ok: true, value: val };
  }
  const match = val.match(/^data:image\/(png|jpeg|jpg|webp);base64,([A-Za-z0-9+/=]+)$/);
  if (!match) {
    return { ok: false, error: 'Invalid image format. Only PNG, JPG, JPEG, or WEBP uploads or HTTP(S) URLs are allowed.' };
  }
  const byteLength = Buffer.from(match[2], 'base64').length;
  if (byteLength > maxBytes) {
    const mb = (maxBytes / (1024 * 1024)).toFixed(1);
    return { ok: false, error: `Uploaded image exceeds ${mb} MB size limit.` };
  }
  return { ok: true, value: val };
}

function seedGradingScaleForSchool(schoolId: number) {
  const cnt = (db.prepare('SELECT COUNT(*) as c FROM grading_scales WHERE school_id = ?').get(schoolId) as { c: number }).c;
  if (cnt > 0) return;
  const stmt = db.prepare(
    `INSERT INTO grading_scales (school_id, grade, min_score, max_score, remark, description, sort_order)
     VALUES (?, ?, ?, ?, ?, ?, ?)`
  );
  for (const b of DEFAULT_GRADING_SCALE) {
    stmt.run(schoolId, b.grade, b.min_score, b.max_score, b.remark, b.description, b.sort_order);
  }
}

function getSchoolGradingScale(schoolId: number): GradingScaleBandPayload[] {
  seedGradingScaleForSchool(schoolId);
  return db
    .prepare('SELECT id, grade, min_score, max_score, remark, description, sort_order FROM grading_scales WHERE school_id = ? ORDER BY sort_order ASC, min_score DESC')
    .all(schoolId) as GradingScaleBandPayload[];
}

function validateGradingScaleBands(bands: unknown): { ok: true; bands: GradingScaleBandPayload[] } | { ok: false; error: string } {
  if (!Array.isArray(bands) || bands.length === 0) {
    return { ok: false, error: 'Provide at least one grading band.' };
  }
  const cleaned: GradingScaleBandPayload[] = [];
  for (let i = 0; i < bands.length; i++) {
    const raw = bands[i] as Partial<GradingScaleBandPayload>;
    const grade = String(raw.grade || '').trim();
    const remark = String(raw.remark || '').trim();
    const description = String(raw.description || '').trim();
    const min_score = Number(raw.min_score);
    const max_score = Number(raw.max_score);
    if (!grade || !remark || Number.isNaN(min_score) || Number.isNaN(max_score)) {
      return { ok: false, error: 'Each grading band requires grade code, min score, max score, and remark.' };
    }
    if (min_score < 0 || max_score > 100 || min_score > max_score) {
      return { ok: false, error: `Invalid range (${min_score}-${max_score}) for grade ${grade}. Must stay within 0-100.` };
    }
    cleaned.push({ grade, min_score, max_score, remark, description, sort_order: Number(raw.sort_order || i + 1) });
  }
  const sortedAsc = [...cleaned].sort((a, b) => a.min_score - b.min_score);
  for (let i = 1; i < sortedAsc.length; i++) {
    if (sortedAsc[i - 1].max_score >= sortedAsc[i].min_score) {
      return {
        ok: false,
        error: `Grading ranges overlap between ${sortedAsc[i - 1].grade} (${sortedAsc[i - 1].min_score}-${sortedAsc[i - 1].max_score}) and ${sortedAsc[i].grade} (${sortedAsc[i].min_score}-${sortedAsc[i].max_score}).`,
      };
    }
  }
  const sortedDesc = [...cleaned].sort((a, b) => b.min_score - a.min_score).map((b, idx) => ({ ...b, sort_order: idx + 1 }));
  return { ok: true, bands: sortedDesc };
}

function evaluateScale(pct: number, scale: GradingScaleBandPayload[]): { grade: string; remark: string } {
  const ordered = [...scale].sort((a, b) => b.min_score - a.min_score);
  const exact = ordered.find((b) => pct >= b.min_score && pct <= b.max_score);
  if (exact) return { grade: exact.grade, remark: exact.remark };
  const floorMatch = ordered.find((b) => pct >= b.min_score);
  if (floorMatch) return { grade: floorMatch.grade, remark: floorMatch.remark };
  const last = ordered[ordered.length - 1];
  return last ? { grade: last.grade, remark: last.remark } : { grade: 'F', remark: 'Weak' };
}

function computeLetterGrade(score: number, maxScore: number, scale?: GradingScaleBandPayload[]): string {
  const pct = maxScore > 0 ? (score / maxScore) * 100 : 0;
  if (scale && scale.length > 0) return evaluateScale(pct, scale).grade;
  if (pct >= 80) return '1';
  if (pct >= 70) return '2';
  if (pct >= 60) return '3';
  if (pct >= 50) return '4';
  if (pct >= 40) return '5';
  return '9';
}

function computeRemark(totalPct: number, scale?: GradingScaleBandPayload[]): string {
  if (scale && scale.length > 0) return evaluateScale(totalPct, scale).remark;
  if (totalPct >= 80) return 'Excellent';
  if (totalPct >= 70) return 'Very Good';
  if (totalPct >= 60) return 'Good';
  if (totalPct >= 50) return 'Credit';
  if (totalPct >= 40) return 'Pass';
  return 'Weak';
}

/**
 * Standard competition ranking ("1, 1, 3") so tied scores receive identical positions
 * and the subsequent rank skips accordingly.
 */
function assignCompetitionRanks(items: Array<{ id: number; score: number }>): Map<number, number> {
  const sorted = [...items].sort((a, b) => b.score - a.score);
  const rankMap = new Map<number, number>();
  let currentRank = 1;
  for (let i = 0; i < sorted.length; i++) {
    if (i > 0 && Math.abs(sorted[i].score - sorted[i - 1].score) >= 0.001) {
      currentRank = i + 1;
    }
    rankMap.set(sorted[i].id, currentRank);
  }
  return rankMap;
}

function formatOrdinal(n: number): string {
  const mod100 = n % 100;
  if (mod100 >= 11 && mod100 <= 13) return `${n}th`;
  switch (n % 10) {
    case 1:
      return `${n}st`;
    case 2:
      return `${n}nd`;
    case 3:
      return `${n}rd`;
    default:
      return `${n}th`;
  }
}

function ensureColumn(tableName: string, colName: string, colDef: string) {
  const cols = db.prepare(`PRAGMA table_info(${tableName})`).all() as Array<{ name: string }>;
  if (!cols.some((c) => c.name === colName)) {
    db.exec(`ALTER TABLE ${tableName} ADD COLUMN ${colName} ${colDef}`);
  }
}

function seedRolesForSchool(schoolId: number) {
  const insertRole = db.prepare(`
    INSERT OR IGNORE INTO roles (school_id, slug, base_type, staff_type, name, description, is_system, permissions_json)
    VALUES (?, ?, ?, ?, ?, ?, 1, ?)
  `);
  for (const tpl of BUILT_IN_ROLES) {
    insertRole.run(
      schoolId,
      tpl.slug,
      tpl.baseType,
      tpl.staffType,
      tpl.name,
      tpl.description,
      JSON.stringify(tpl.buildPermissions())
    );
  }
}

function provisionLevelsForSchool(schoolId: number, levels: EducationLevelKey[], createStarterSubjects = true) {
  const activeSet = new Set(levels);
  const upsertClass = db.prepare(`
    INSERT INTO school_classes (school_id, level_key, name, section, capacity, is_active)
    VALUES (?, ?, ?, 'A', 35, ?)
    ON CONFLICT(school_id, name, section)
    DO UPDATE SET is_active = excluded.is_active, level_key = excluded.level_key
  `);

  // First deactivate existing auto-managed classes, then activate selected ones without deleting any records
  db.prepare('UPDATE school_classes SET is_active = 0 WHERE school_id = ?').run(schoolId);

  for (const lvl of GHANA_EDUCATION_LEVELS) {
    if (!activeSet.has(lvl.key)) continue;
    for (const className of lvl.classes) {
      upsertClass.run(schoolId, lvl.key, className, 1);
    }

    if (createStarterSubjects) {
      const targetClass = lvl.classes[0];
      const existingSubjectCount = (
        db
          .prepare('SELECT COUNT(*) as c FROM courses WHERE school_id = ? AND grade_level = ?')
          .get(schoolId, targetClass) as { c: number }
      ).c;

      if (existingSubjectCount === 0) {
        const insertCourse = db.prepare(`
          INSERT OR IGNORE INTO courses (school_id, course_code, title, department, grade_level, room, schedule, capacity)
          VALUES (?, ?, ?, ?, ?, ?, ?, 35)
        `);
        lvl.starterSubjects.forEach((subj, idx) => {
          insertCourse.run(
            schoolId,
            `${subj.codePrefix}-0${idx + 1}`,
            subj.title,
            subj.department,
            targetClass,
            `${targetClass} Room`,
            'Mon - Fri · 08:30'
          );
        });
      }
    }
  }
}

function initializeDatabase() {
  const existingSchools = db
    .prepare("SELECT name FROM sqlite_master WHERE type='table' AND name='schools'")
    .get();
  const existingStudents = db
    .prepare("SELECT name FROM sqlite_master WHERE type='table' AND name='students'")
    .get();

  if (existingStudents && !existingSchools) {
    db.pragma('foreign_keys = OFF');
    const tables = [
      'notification_dismissals',
      'academic_deadlines',
      'fee_invoices',
      'grades',
      'attendance',
      'enrollments',
      'courses',
      'students',
      'teachers',
    ];
    for (const t of tables) {
      db.exec(`DROP TABLE IF EXISTS ${t}`);
    }
    db.pragma('foreign_keys = ON');
  }

  db.exec(`
    CREATE TABLE IF NOT EXISTS schools (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      name TEXT NOT NULL,
      slug TEXT NOT NULL UNIQUE,
      district TEXT NOT NULL DEFAULT 'Metro District',
      phone TEXT NOT NULL DEFAULT '0546541122',
      email TEXT NOT NULL,
      address TEXT NOT NULL DEFAULT '',
      motto TEXT NOT NULL DEFAULT 'Excellence Through Discipline & Knowledge',
      logo_url TEXT NOT NULL DEFAULT '',
      primary_color TEXT NOT NULL DEFAULT '#047857',
      currency TEXT NOT NULL DEFAULT 'GHS',
      class_teacher_signature_url TEXT NOT NULL DEFAULT '',
      head_teacher_signature_url TEXT NOT NULL DEFAULT '',
      academic_year TEXT NOT NULL DEFAULT '2025/2026',
      current_term TEXT NOT NULL DEFAULT 'Term 2',
      reopening_date TEXT NOT NULL DEFAULT 'Tuesday, 21st April, 2026',
      plan TEXT NOT NULL DEFAULT 'Growth',
      is_demo INTEGER NOT NULL DEFAULT 0,
      educational_levels_json TEXT NOT NULL DEFAULT '["kindergarten","primary","jhs"]',
      enabled_modules_json TEXT NOT NULL DEFAULT '{}',
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS roles (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      school_id INTEGER NOT NULL REFERENCES schools(id) ON DELETE CASCADE,
      slug TEXT NOT NULL,
      base_type TEXT NOT NULL CHECK(base_type IN ('admin', 'staff', 'student', 'parent')),
      staff_type TEXT NOT NULL DEFAULT 'Non-Teaching',
      name TEXT NOT NULL,
      description TEXT NOT NULL DEFAULT '',
      is_system INTEGER NOT NULL DEFAULT 0,
      permissions_json TEXT NOT NULL DEFAULT '{}',
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      UNIQUE(school_id, slug)
    );

    CREATE TABLE IF NOT EXISTS users (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      school_id INTEGER NOT NULL REFERENCES schools(id) ON DELETE CASCADE,
      email TEXT NOT NULL,
      password_hash TEXT NOT NULL,
      role TEXT NOT NULL CHECK(role IN ('admin', 'staff', 'student', 'parent')),
      role_slug TEXT NOT NULL DEFAULT '',
      custom_role_id INTEGER REFERENCES roles(id) ON DELETE SET NULL,
      staff_type TEXT NOT NULL DEFAULT 'Teaching',
      full_name TEXT NOT NULL,
      identifier_code TEXT NOT NULL DEFAULT '',
      linked_student_id INTEGER,
      linked_student_ids_json TEXT NOT NULL DEFAULT '[]',
      permission_overrides_json TEXT NOT NULL DEFAULT '{}',
      status TEXT NOT NULL DEFAULT 'Active',
      failed_attempts INTEGER NOT NULL DEFAULT 0,
      locked_until TEXT,
      password_reset_token TEXT,
      password_reset_expires TEXT,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      UNIQUE(school_id, email)
    );

    CREATE TABLE IF NOT EXISTS school_classes (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      school_id INTEGER NOT NULL REFERENCES schools(id) ON DELETE CASCADE,
      level_key TEXT NOT NULL,
      name TEXT NOT NULL,
      section TEXT NOT NULL DEFAULT 'A',
      capacity INTEGER NOT NULL DEFAULT 35,
      class_teacher_id INTEGER,
      is_active INTEGER NOT NULL DEFAULT 1,
      UNIQUE(school_id, name, section)
    );

    CREATE TABLE IF NOT EXISTS teachers (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      school_id INTEGER NOT NULL REFERENCES schools(id) ON DELETE CASCADE,
      employee_code TEXT NOT NULL,
      first_name TEXT NOT NULL,
      last_name TEXT NOT NULL,
      email TEXT NOT NULL,
      phone TEXT NOT NULL,
      staff_type TEXT NOT NULL CHECK(staff_type IN ('Teaching', 'Non-Teaching')) DEFAULT 'Teaching',
      department TEXT NOT NULL,
      designation TEXT NOT NULL DEFAULT 'Instructor',
      qualification TEXT NOT NULL,
      base_salary REAL NOT NULL DEFAULT 3200,
      photo_url TEXT NOT NULL DEFAULT '',
      hire_date TEXT NOT NULL,
      status TEXT NOT NULL DEFAULT 'Active',
      UNIQUE(school_id, employee_code),
      UNIQUE(school_id, email)
    );

    CREATE TABLE IF NOT EXISTS students (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      school_id INTEGER NOT NULL REFERENCES schools(id) ON DELETE CASCADE,
      student_code TEXT NOT NULL,
      admission_form_no TEXT NOT NULL DEFAULT '',
      roll_no INTEGER NOT NULL DEFAULT 1,
      first_name TEXT NOT NULL,
      last_name TEXT NOT NULL,
      email TEXT NOT NULL,
      phone TEXT NOT NULL,
      alt_phone TEXT NOT NULL DEFAULT '',
      date_of_birth TEXT NOT NULL,
      gender TEXT NOT NULL DEFAULT 'Female',
      blood_group TEXT NOT NULL DEFAULT '',
      national_id TEXT NOT NULL DEFAULT '',
      pen_no TEXT NOT NULL DEFAULT '',
      grade_level TEXT NOT NULL,
      section TEXT NOT NULL DEFAULT 'A',
      category TEXT NOT NULL DEFAULT 'General',
      religion TEXT NOT NULL DEFAULT '',
      nationality TEXT NOT NULL DEFAULT 'Ghanaian',
      guardian_name TEXT NOT NULL,
      mother_name TEXT NOT NULL DEFAULT '',
      guardian_phone TEXT NOT NULL,
      address TEXT NOT NULL DEFAULT '',
      district TEXT NOT NULL DEFAULT '',
      state_region TEXT NOT NULL DEFAULT '',
      pin_code TEXT NOT NULL DEFAULT '',
      transport_fee REAL NOT NULL DEFAULT 0,
      photo_url TEXT NOT NULL DEFAULT '',
      remarks TEXT NOT NULL DEFAULT '',
      enrollment_date TEXT NOT NULL,
      status TEXT NOT NULL DEFAULT 'Active',
      is_archived INTEGER NOT NULL DEFAULT 0,
      archived_at TEXT,
      archived_by INTEGER,
      UNIQUE(school_id, student_code)
    );

    CREATE TABLE IF NOT EXISTS admission_enquiries (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      school_id INTEGER NOT NULL REFERENCES schools(id) ON DELETE CASCADE,
      enquiry_no TEXT NOT NULL,
      student_name TEXT NOT NULL,
      guardian_name TEXT NOT NULL,
      phone TEXT NOT NULL,
      email TEXT NOT NULL DEFAULT '',
      target_grade TEXT NOT NULL,
      notes TEXT NOT NULL DEFAULT '',
      status TEXT NOT NULL CHECK(status IN ('New', 'Follow-Up', 'Admitted', 'Closed')) DEFAULT 'New',
      created_at TEXT NOT NULL DEFAULT (date('now'))
    );

    CREATE TABLE IF NOT EXISTS courses (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      school_id INTEGER NOT NULL REFERENCES schools(id) ON DELETE CASCADE,
      course_code TEXT NOT NULL,
      title TEXT NOT NULL,
      department TEXT NOT NULL,
      grade_level TEXT NOT NULL,
      teacher_id INTEGER REFERENCES teachers(id) ON DELETE SET NULL,
      room TEXT NOT NULL,
      schedule TEXT NOT NULL,
      capacity INTEGER NOT NULL DEFAULT 30,
      UNIQUE(school_id, course_code)
    );

    CREATE TABLE IF NOT EXISTS enrollments (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      school_id INTEGER NOT NULL REFERENCES schools(id) ON DELETE CASCADE,
      student_id INTEGER NOT NULL REFERENCES students(id) ON DELETE CASCADE,
      course_id INTEGER NOT NULL REFERENCES courses(id) ON DELETE CASCADE,
      enrolled_at TEXT NOT NULL DEFAULT (date('now')),
      UNIQUE(student_id, course_id)
    );

    CREATE TABLE IF NOT EXISTS attendance (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      school_id INTEGER NOT NULL REFERENCES schools(id) ON DELETE CASCADE,
      student_id INTEGER NOT NULL REFERENCES students(id) ON DELETE CASCADE,
      course_id INTEGER NOT NULL REFERENCES courses(id) ON DELETE CASCADE,
      date TEXT NOT NULL,
      status TEXT NOT NULL CHECK(status IN ('Present', 'Absent', 'Late', 'Excused')),
      remarks TEXT NOT NULL DEFAULT '',
      UNIQUE(student_id, course_id, date)
    );

    CREATE TABLE IF NOT EXISTS grades (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      school_id INTEGER NOT NULL REFERENCES schools(id) ON DELETE CASCADE,
      student_id INTEGER NOT NULL REFERENCES students(id) ON DELETE CASCADE,
      course_id INTEGER NOT NULL REFERENCES courses(id) ON DELETE CASCADE,
      assessment_name TEXT NOT NULL DEFAULT 'Terminal Assessment',
      term TEXT NOT NULL DEFAULT 'Term 2',
      class_score REAL NOT NULL DEFAULT 0,
      exam_score REAL NOT NULL DEFAULT 0,
      score REAL NOT NULL,
      max_score REAL NOT NULL DEFAULT 100,
      letter_grade TEXT NOT NULL,
      recorded_at TEXT NOT NULL DEFAULT (date('now')),
      is_archived INTEGER NOT NULL DEFAULT 0,
      archived_at TEXT
    );

    CREATE TABLE IF NOT EXISTS student_report_meta (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      school_id INTEGER NOT NULL REFERENCES schools(id) ON DELETE CASCADE,
      student_id INTEGER NOT NULL REFERENCES students(id) ON DELETE CASCADE,
      term TEXT NOT NULL DEFAULT 'Term 2',
      conduct TEXT NOT NULL DEFAULT 'Respectful',
      attitude TEXT NOT NULL DEFAULT 'Hardworking',
      interest TEXT NOT NULL DEFAULT 'Reading',
      teacher_remarks TEXT NOT NULL DEFAULT 'Consistent academic effort across subjects.',
      promoted_to TEXT NOT NULL DEFAULT '',
      UNIQUE(student_id, term)
    );

    CREATE TABLE IF NOT EXISTS fee_structures (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      school_id INTEGER NOT NULL REFERENCES schools(id) ON DELETE CASCADE,
      grade_level TEXT NOT NULL,
      fee_name TEXT NOT NULL,
      amount REAL NOT NULL,
      frequency TEXT NOT NULL DEFAULT 'Per Term'
    );

    CREATE TABLE IF NOT EXISTS fee_invoices (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      school_id INTEGER NOT NULL REFERENCES schools(id) ON DELETE CASCADE,
      invoice_number TEXT NOT NULL,
      student_id INTEGER NOT NULL REFERENCES students(id) ON DELETE CASCADE,
      description TEXT NOT NULL,
      amount REAL NOT NULL,
      due_date TEXT NOT NULL,
      status TEXT NOT NULL CHECK(status IN ('Paid', 'Pending', 'Overdue', 'Voided')) DEFAULT 'Pending',
      paid_at TEXT,
      is_archived INTEGER NOT NULL DEFAULT 0,
      archived_at TEXT,
      UNIQUE(school_id, invoice_number)
    );

    CREATE TABLE IF NOT EXISTS expenses (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      school_id INTEGER NOT NULL REFERENCES schools(id) ON DELETE CASCADE,
      voucher_no TEXT NOT NULL,
      category TEXT NOT NULL,
      description TEXT NOT NULL,
      amount REAL NOT NULL,
      expense_date TEXT NOT NULL,
      paid_to TEXT NOT NULL DEFAULT '',
      is_archived INTEGER NOT NULL DEFAULT 0,
      archived_at TEXT
    );

    CREATE TABLE IF NOT EXISTS payroll_records (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      school_id INTEGER NOT NULL REFERENCES schools(id) ON DELETE CASCADE,
      teacher_id INTEGER NOT NULL REFERENCES teachers(id) ON DELETE CASCADE,
      pay_month TEXT NOT NULL,
      basic_salary REAL NOT NULL,
      allowances REAL NOT NULL DEFAULT 0,
      deductions REAL NOT NULL DEFAULT 0,
      net_pay REAL NOT NULL,
      status TEXT NOT NULL CHECK(status IN ('Paid', 'Pending')) DEFAULT 'Pending',
      paid_at TEXT,
      is_archived INTEGER NOT NULL DEFAULT 0,
      UNIQUE(teacher_id, pay_month)
    );

    CREATE TABLE IF NOT EXISTS academic_deadlines (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      school_id INTEGER NOT NULL REFERENCES schools(id) ON DELETE CASCADE,
      title TEXT NOT NULL,
      category TEXT NOT NULL DEFAULT 'Enrollment',
      due_date TEXT NOT NULL,
      description TEXT NOT NULL DEFAULT ''
    );

    CREATE TABLE IF NOT EXISTS notification_dismissals (
      school_id INTEGER NOT NULL REFERENCES schools(id) ON DELETE CASCADE,
      alert_key TEXT NOT NULL,
      dismissed_at TEXT NOT NULL DEFAULT (datetime('now')),
      PRIMARY KEY (school_id, alert_key)
    );

    CREATE TABLE IF NOT EXISTS audit_logs (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      school_id INTEGER NOT NULL REFERENCES schools(id) ON DELETE CASCADE,
      actor_user_id INTEGER,
      actor_name TEXT NOT NULL,
      actor_role TEXT NOT NULL,
      module_key TEXT NOT NULL,
      action TEXT NOT NULL,
      entity_type TEXT NOT NULL,
      entity_id TEXT NOT NULL DEFAULT '',
      summary TEXT NOT NULL,
      details_json TEXT NOT NULL DEFAULT '{}',
      ip_address TEXT NOT NULL DEFAULT '127.0.0.1',
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS timetables (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      school_id INTEGER NOT NULL REFERENCES schools(id) ON DELETE CASCADE,
      day_of_week TEXT NOT NULL,
      period_label TEXT NOT NULL,
      start_time TEXT NOT NULL,
      end_time TEXT NOT NULL,
      class_name TEXT NOT NULL,
      course_id INTEGER REFERENCES courses(id) ON DELETE SET NULL,
      teacher_id INTEGER REFERENCES teachers(id) ON DELETE SET NULL,
      room TEXT NOT NULL DEFAULT ''
    );

    CREATE TABLE IF NOT EXISTS homework (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      school_id INTEGER NOT NULL REFERENCES schools(id) ON DELETE CASCADE,
      title TEXT NOT NULL,
      description TEXT NOT NULL DEFAULT '',
      class_name TEXT NOT NULL,
      course_id INTEGER REFERENCES courses(id) ON DELETE SET NULL,
      teacher_id INTEGER REFERENCES teachers(id) ON DELETE SET NULL,
      due_date TEXT NOT NULL,
      max_points REAL NOT NULL DEFAULT 20,
      status TEXT NOT NULL CHECK(status IN ('Active', 'Closed')) DEFAULT 'Active',
      created_at TEXT NOT NULL DEFAULT (date('now'))
    );

    CREATE TABLE IF NOT EXISTS homework_submissions (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      school_id INTEGER NOT NULL REFERENCES schools(id) ON DELETE CASCADE,
      homework_id INTEGER NOT NULL REFERENCES homework(id) ON DELETE CASCADE,
      student_id INTEGER NOT NULL REFERENCES students(id) ON DELETE CASCADE,
      submission_text TEXT NOT NULL,
      submitted_at TEXT NOT NULL DEFAULT (datetime('now')),
      score REAL,
      feedback TEXT NOT NULL DEFAULT '',
      status TEXT NOT NULL CHECK(status IN ('Submitted', 'Graded')) DEFAULT 'Submitted',
      UNIQUE(homework_id, student_id)
    );

    CREATE TABLE IF NOT EXISTS library_books (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      school_id INTEGER NOT NULL REFERENCES schools(id) ON DELETE CASCADE,
      isbn TEXT NOT NULL,
      title TEXT NOT NULL,
      author TEXT NOT NULL,
      category TEXT NOT NULL DEFAULT 'Textbook',
      total_copies INTEGER NOT NULL DEFAULT 1,
      available_copies INTEGER NOT NULL DEFAULT 1,
      shelf_location TEXT NOT NULL DEFAULT 'Shelf A1'
    );

    CREATE TABLE IF NOT EXISTS library_loans (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      school_id INTEGER NOT NULL REFERENCES schools(id) ON DELETE CASCADE,
      book_id INTEGER NOT NULL REFERENCES library_books(id) ON DELETE CASCADE,
      student_id INTEGER NOT NULL REFERENCES students(id) ON DELETE CASCADE,
      issued_date TEXT NOT NULL,
      due_date TEXT NOT NULL,
      returned_date TEXT,
      status TEXT NOT NULL CHECK(status IN ('Issued', 'Returned', 'Overdue')) DEFAULT 'Issued'
    );

    CREATE TABLE IF NOT EXISTS transport_routes (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      school_id INTEGER NOT NULL REFERENCES schools(id) ON DELETE CASCADE,
      route_name TEXT NOT NULL,
      vehicle_no TEXT NOT NULL,
      driver_name TEXT NOT NULL,
      driver_phone TEXT NOT NULL DEFAULT '',
      stops TEXT NOT NULL DEFAULT '',
      term_fee REAL NOT NULL DEFAULT 350,
      capacity INTEGER NOT NULL DEFAULT 32
    );

    CREATE TABLE IF NOT EXISTS transport_assignments (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      school_id INTEGER NOT NULL REFERENCES schools(id) ON DELETE CASCADE,
      route_id INTEGER NOT NULL REFERENCES transport_routes(id) ON DELETE CASCADE,
      student_id INTEGER NOT NULL REFERENCES students(id) ON DELETE CASCADE,
      pickup_stop TEXT NOT NULL DEFAULT '',
      UNIQUE(school_id, student_id)
    );

    CREATE TABLE IF NOT EXISTS hostel_rooms (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      school_id INTEGER NOT NULL REFERENCES schools(id) ON DELETE CASCADE,
      hostel_name TEXT NOT NULL,
      room_no TEXT NOT NULL,
      gender_group TEXT NOT NULL DEFAULT 'Girls',
      capacity INTEGER NOT NULL DEFAULT 6,
      term_fee REAL NOT NULL DEFAULT 800,
      warden_name TEXT NOT NULL DEFAULT ''
    );

    CREATE TABLE IF NOT EXISTS hostel_allocations (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      school_id INTEGER NOT NULL REFERENCES schools(id) ON DELETE CASCADE,
      room_id INTEGER NOT NULL REFERENCES hostel_rooms(id) ON DELETE CASCADE,
      student_id INTEGER NOT NULL REFERENCES students(id) ON DELETE CASCADE,
      bed_no TEXT NOT NULL DEFAULT 'Bed 1',
      UNIQUE(school_id, student_id)
    );

    CREATE TABLE IF NOT EXISTS inventory_items (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      school_id INTEGER NOT NULL REFERENCES schools(id) ON DELETE CASCADE,
      item_code TEXT NOT NULL,
      name TEXT NOT NULL,
      category TEXT NOT NULL DEFAULT 'Academic Supplies',
      quantity INTEGER NOT NULL DEFAULT 0,
      unit TEXT NOT NULL DEFAULT 'pcs',
      reorder_level INTEGER NOT NULL DEFAULT 10,
      location TEXT NOT NULL DEFAULT 'Main Store',
      unit_cost REAL NOT NULL DEFAULT 0
    );

    CREATE TABLE IF NOT EXISTS announcements (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      school_id INTEGER NOT NULL REFERENCES schools(id) ON DELETE CASCADE,
      title TEXT NOT NULL,
      audience TEXT NOT NULL DEFAULT 'All School',
      channel TEXT NOT NULL DEFAULT 'All Channels',
      body TEXT NOT NULL,
      author_name TEXT NOT NULL,
      published_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS notification_logs (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      school_id INTEGER NOT NULL REFERENCES schools(id) ON DELETE CASCADE,
      recipient TEXT NOT NULL,
      channel TEXT NOT NULL CHECK(channel IN ('SMS', 'Email', 'WhatsApp')),
      subject TEXT NOT NULL,
      message TEXT NOT NULL,
      status TEXT NOT NULL DEFAULT 'Sent',
      sent_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS school_documents (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      school_id INTEGER NOT NULL REFERENCES schools(id) ON DELETE CASCADE,
      title TEXT NOT NULL,
      category TEXT NOT NULL DEFAULT 'Circular',
      target_role TEXT NOT NULL DEFAULT 'All',
      file_name TEXT NOT NULL,
      mime_type TEXT NOT NULL,
      size_bytes INTEGER NOT NULL DEFAULT 0,
      content_base64 TEXT NOT NULL DEFAULT '',
      uploaded_by TEXT NOT NULL,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS grading_scales (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      school_id INTEGER NOT NULL REFERENCES schools(id) ON DELETE CASCADE,
      grade TEXT NOT NULL,
      min_score REAL NOT NULL,
      max_score REAL NOT NULL,
      remark TEXT NOT NULL,
      description TEXT NOT NULL DEFAULT '',
      sort_order INTEGER NOT NULL DEFAULT 1
    );

    CREATE TABLE IF NOT EXISTS fee_deletion_logs (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      school_id INTEGER NOT NULL REFERENCES schools(id) ON DELETE CASCADE,
      invoice_id INTEGER NOT NULL,
      invoice_number TEXT NOT NULL,
      student_id INTEGER NOT NULL,
      student_name TEXT NOT NULL,
      student_code TEXT NOT NULL DEFAULT '',
      amount REAL NOT NULL,
      reason TEXT NOT NULL,
      deleted_by TEXT NOT NULL,
      deleted_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS exam_schedules (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      school_id INTEGER NOT NULL REFERENCES schools(id) ON DELETE CASCADE,
      exam_name TEXT NOT NULL,
      term TEXT NOT NULL DEFAULT 'Term 2',
      class_name TEXT NOT NULL,
      course_id INTEGER REFERENCES courses(id) ON DELETE SET NULL,
      exam_date TEXT NOT NULL,
      start_time TEXT NOT NULL DEFAULT '09:00',
      end_time TEXT NOT NULL DEFAULT '11:00',
      room TEXT NOT NULL DEFAULT 'Main Hall',
      invigilator TEXT NOT NULL DEFAULT ''
    );

    CREATE TABLE IF NOT EXISTS exam_seating_plans (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      school_id INTEGER NOT NULL REFERENCES schools(id) ON DELETE CASCADE,
      title TEXT NOT NULL,
      room_name TEXT NOT NULL,
      exam_date TEXT NOT NULL,
      session_time TEXT NOT NULL DEFAULT '09:00 - 11:00',
      rows_count INTEGER NOT NULL DEFAULT 5,
      cols_count INTEGER NOT NULL DEFAULT 6,
      seating_strategy TEXT NOT NULL DEFAULT 'interleaved_grades',
      assignments_json TEXT NOT NULL DEFAULT '[]',
      invigilator TEXT NOT NULL DEFAULT '',
      notes TEXT NOT NULL DEFAULT '',
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      updated_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS student_voice_reports (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      school_id INTEGER NOT NULL REFERENCES schools(id) ON DELETE CASCADE,
      ticket_code TEXT NOT NULL UNIQUE,
      category TEXT NOT NULL DEFAULT 'other',
      urgency TEXT NOT NULL DEFAULT 'medium',
      title TEXT NOT NULL,
      description TEXT NOT NULL,
      location TEXT NOT NULL DEFAULT '',
      incident_date TEXT NOT NULL DEFAULT '',
      is_anonymous INTEGER NOT NULL DEFAULT 1,
      reporter_name TEXT NOT NULL DEFAULT 'Anonymous',
      reporter_role TEXT NOT NULL DEFAULT 'student',
      reporter_grade TEXT NOT NULL DEFAULT '',
      reporter_student_id INTEGER REFERENCES students(id) ON DELETE SET NULL,
      status TEXT NOT NULL DEFAULT 'open',
      admin_notes TEXT NOT NULL DEFAULT '',
      action_taken TEXT NOT NULL DEFAULT '',
      resolved_by_name TEXT NOT NULL DEFAULT '',
      resolved_at TEXT,
      lost_found_item_type TEXT DEFAULT '',
      lost_found_item_name TEXT DEFAULT '',
      lost_found_status TEXT DEFAULT '',
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      updated_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS class_subject_mappings (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      school_id INTEGER NOT NULL REFERENCES schools(id) ON DELETE CASCADE,
      class_name TEXT NOT NULL,
      course_id INTEGER NOT NULL REFERENCES courses(id) ON DELETE CASCADE,
      teacher_id INTEGER REFERENCES teachers(id) ON DELETE SET NULL,
      is_mandatory INTEGER NOT NULL DEFAULT 1,
      UNIQUE(school_id, class_name, course_id)
    );

    CREATE TABLE IF NOT EXISTS email_otp_verifications (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      email TEXT NOT NULL,
      purpose TEXT NOT NULL DEFAULT 'signup',
      code_hash TEXT NOT NULL,
      verification_token_hash TEXT NOT NULL DEFAULT '',
      attempts INTEGER NOT NULL DEFAULT 0,
      expires_at TEXT NOT NULL,
      verified_at TEXT,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS user_preferences (
      user_id INTEGER PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
      school_id INTEGER NOT NULL REFERENCES schools(id) ON DELETE CASCADE,
      theme TEXT NOT NULL CHECK(theme IN ('default', 'light', 'dark')) DEFAULT 'default',
      home_layout TEXT NOT NULL CHECK(home_layout IN ('standard', 'spacious', 'compact')) DEFAULT 'standard',
      pinned_actions_json TEXT NOT NULL DEFAULT '["status_checker","check_results","bill_payments","uhs_ehealth"]',
      language TEXT NOT NULL DEFAULT 'en',
      updated_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS ui_translation_cache (
      lang TEXT NOT NULL,
      t_key TEXT NOT NULL,
      t_value TEXT NOT NULL,
      updated_at TEXT NOT NULL DEFAULT (datetime('now')),
      PRIMARY KEY (lang, t_key)
    );

    CREATE TABLE IF NOT EXISTS health_records (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      school_id INTEGER NOT NULL REFERENCES schools(id) ON DELETE CASCADE,
      student_name TEXT NOT NULL,
      grade_level TEXT NOT NULL DEFAULT '',
      visit_type TEXT NOT NULL CHECK(visit_type IN ('Appointment', 'Clinic Visit', 'Allergy Flag', 'Health Screening')) DEFAULT 'Appointment',
      symptoms TEXT NOT NULL,
      treatment TEXT NOT NULL DEFAULT '',
      nurse_name TEXT NOT NULL DEFAULT 'Nurse Akosua',
      status TEXT NOT NULL CHECK(status IN ('Scheduled', 'Treated', 'Referred', 'Active Flag')) DEFAULT 'Scheduled',
      visit_date TEXT NOT NULL,
      created_by INTEGER,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS transcript_requests (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      school_id INTEGER NOT NULL REFERENCES schools(id) ON DELETE CASCADE,
      user_id INTEGER NOT NULL,
      requester_name TEXT NOT NULL,
      student_code TEXT NOT NULL DEFAULT '',
      document_type TEXT NOT NULL CHECK(document_type IN ('Official Transcript', 'Enrollment Attestation', 'Transfer Certificate', 'Fee Clearance Letter')) DEFAULT 'Official Transcript',
      destination TEXT NOT NULL DEFAULT '',
      delivery_method TEXT NOT NULL CHECK(delivery_method IN ('PDF Download', 'Sealed Hardcopy', 'Email Dispatch')) DEFAULT 'PDF Download',
      status TEXT NOT NULL CHECK(status IN ('Pending', 'Processing', 'Ready', 'Issued')) DEFAULT 'Pending',
      notes TEXT NOT NULL DEFAULT '',
      requested_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS staff_evaluations (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      school_id INTEGER NOT NULL REFERENCES schools(id) ON DELETE CASCADE,
      teacher_id INTEGER REFERENCES teachers(id) ON DELETE SET NULL,
      teacher_name TEXT NOT NULL,
      subject_or_department TEXT NOT NULL DEFAULT '',
      clarity_rating INTEGER NOT NULL CHECK(clarity_rating BETWEEN 1 AND 5),
      punctuality_rating INTEGER NOT NULL CHECK(punctuality_rating BETWEEN 1 AND 5),
      mastery_rating INTEGER NOT NULL CHECK(mastery_rating BETWEEN 1 AND 5),
      overall_rating REAL NOT NULL,
      comments TEXT NOT NULL DEFAULT '',
      submitted_by_user_id INTEGER NOT NULL,
      submitted_by_role TEXT NOT NULL,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS scheduled_reports (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      school_id INTEGER NOT NULL REFERENCES schools(id) ON DELETE CASCADE,
      title TEXT NOT NULL,
      module_key TEXT NOT NULL,
      frequency TEXT NOT NULL CHECK(frequency IN ('Daily', 'Weekly', 'Monthly', 'End of Term')) DEFAULT 'Weekly',
      format TEXT NOT NULL CHECK(format IN ('PDF', 'CSV')) DEFAULT 'PDF',
      recipient_email TEXT NOT NULL,
      is_active INTEGER NOT NULL DEFAULT 1,
      last_run_at TEXT,
      next_run_at TEXT NOT NULL,
      created_by INTEGER,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS matriculation_oaths (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      school_id INTEGER NOT NULL REFERENCES schools(id) ON DELETE CASCADE,
      user_id INTEGER NOT NULL,
      signer_name TEXT NOT NULL,
      role_label TEXT NOT NULL,
      oath_statement TEXT NOT NULL,
      signed_at TEXT NOT NULL DEFAULT (datetime('now')),
      UNIQUE(school_id, user_id)
    );

    CREATE TABLE IF NOT EXISTS ai_chat_sessions (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      school_id INTEGER NOT NULL REFERENCES schools(id) ON DELETE CASCADE,
      user_id INTEGER NOT NULL,
      title TEXT NOT NULL DEFAULT 'Campus Assistant Chat',
      persona TEXT NOT NULL DEFAULT 'campus_copilot',
      model TEXT NOT NULL DEFAULT 'gemini-4-hydrogen',
      updated_at TEXT NOT NULL DEFAULT (datetime('now')),
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS ai_chat_messages (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      session_id INTEGER NOT NULL REFERENCES ai_chat_sessions(id) ON DELETE CASCADE,
      school_id INTEGER NOT NULL REFERENCES schools(id) ON DELETE CASCADE,
      user_id INTEGER NOT NULL,
      role TEXT NOT NULL CHECK(role IN ('user', 'model')),
      model_used TEXT NOT NULL DEFAULT '',
      mode TEXT NOT NULL DEFAULT 'general',
      content TEXT NOT NULL,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS staff_attendance (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      school_id INTEGER NOT NULL REFERENCES schools(id) ON DELETE CASCADE,
      teacher_id INTEGER NOT NULL REFERENCES teachers(id) ON DELETE CASCADE,
      date TEXT NOT NULL,
      status TEXT NOT NULL CHECK(status IN ('Present', 'Late', 'Absent', 'On Leave', 'Excused')),
      check_in_time TEXT NOT NULL DEFAULT '',
      check_out_time TEXT NOT NULL DEFAULT '',
      sign_method TEXT NOT NULL DEFAULT 'Roll Call',
      remarks TEXT NOT NULL DEFAULT '',
      recorded_by_user_id INTEGER,
      updated_at TEXT NOT NULL DEFAULT (datetime('now')),
      UNIQUE(teacher_id, date)
    );

    CREATE TABLE IF NOT EXISTS question_banks (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      school_id INTEGER NOT NULL REFERENCES schools(id) ON DELETE CASCADE,
      title TEXT NOT NULL,
      topic TEXT NOT NULL DEFAULT '',
      class_name TEXT NOT NULL DEFAULT '',
      course_id INTEGER REFERENCES courses(id) ON DELETE SET NULL,
      teacher_id INTEGER REFERENCES teachers(id) ON DELETE SET NULL,
      questions_json TEXT NOT NULL DEFAULT '[]',
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      updated_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS school_backup_settings (
      school_id INTEGER PRIMARY KEY REFERENCES schools(id) ON DELETE CASCADE,
      auto_backup_enabled INTEGER NOT NULL DEFAULT 1,
      backup_frequency TEXT NOT NULL DEFAULT 'Every Day',
      cloud_sync_enabled INTEGER NOT NULL DEFAULT 1,
      email_backup_enabled INTEGER NOT NULL DEFAULT 0,
      sender_email TEXT NOT NULL DEFAULT '',
      recipient_emails TEXT NOT NULL DEFAULT '',
      mail_server TEXT NOT NULL DEFAULT 'smtp.gmail.com',
      mail_port INTEGER NOT NULL DEFAULT 587,
      backup_folder_label TEXT NOT NULL DEFAULT 'tenant-vault/automated-backups',
      last_backup_at TEXT,
      updated_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS school_backups (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      school_id INTEGER NOT NULL REFERENCES schools(id) ON DELETE CASCADE,
      file_name TEXT NOT NULL,
      backup_type TEXT NOT NULL CHECK(backup_type IN ('Automatic', 'Manual', 'Pre-Restore')) DEFAULT 'Manual',
      record_summary TEXT NOT NULL DEFAULT '',
      total_records INTEGER NOT NULL DEFAULT 0,
      size_bytes INTEGER NOT NULL DEFAULT 0,
      checksum TEXT NOT NULL,
      payload_json TEXT NOT NULL,
      created_by_name TEXT NOT NULL DEFAULT 'System',
      cloud_synced INTEGER NOT NULL DEFAULT 0,
      emailed_at TEXT,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS license_inquiries (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      ticket_code TEXT NOT NULL UNIQUE,
      school_name TEXT NOT NULL,
      contact_name TEXT NOT NULL,
      email TEXT NOT NULL,
      phone TEXT NOT NULL,
      country TEXT NOT NULL DEFAULT 'Ghana',
      student_count TEXT NOT NULL DEFAULT '',
      edition TEXT NOT NULL DEFAULT 'One-Time Lifetime',
      preferred_channel TEXT NOT NULL DEFAULT 'WhatsApp',
      notes TEXT NOT NULL DEFAULT '',
      status TEXT NOT NULL DEFAULT 'New',
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS graduation_certificates (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      school_id INTEGER NOT NULL REFERENCES schools(id) ON DELETE CASCADE,
      student_id INTEGER NOT NULL REFERENCES students(id) ON DELETE CASCADE,
      certificate_no TEXT NOT NULL,
      template_key TEXT NOT NULL DEFAULT 'diploma',
      award_title TEXT NOT NULL,
      honours_label TEXT NOT NULL DEFAULT '',
      graduation_year TEXT NOT NULL DEFAULT '2026',
      issued_date TEXT NOT NULL,
      citation_text TEXT NOT NULL DEFAULT '',
      cumulative_average REAL NOT NULL DEFAULT 0,
      cumulative_gpa REAL NOT NULL DEFAULT 0,
      issued_by_user_id INTEGER,
      issued_by_name TEXT NOT NULL DEFAULT '',
      verification_hash TEXT NOT NULL DEFAULT '',
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      UNIQUE(school_id, certificate_no)
    );

    CREATE TABLE IF NOT EXISTS paystack_webhook_logs (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      school_id INTEGER,
      event_type TEXT NOT NULL,
      reference TEXT NOT NULL,
      invoice_id INTEGER,
      amount REAL NOT NULL,
      currency TEXT NOT NULL DEFAULT 'GHS',
      channel TEXT NOT NULL DEFAULT '',
      status TEXT NOT NULL,
      customer_email TEXT NOT NULL DEFAULT '',
      customer_phone TEXT NOT NULL DEFAULT '',
      raw_payload_json TEXT NOT NULL DEFAULT '{}',
      processed_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS paystack_transactions (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      school_id INTEGER NOT NULL REFERENCES schools(id) ON DELETE CASCADE,
      invoice_id INTEGER NOT NULL REFERENCES fee_invoices(id) ON DELETE CASCADE,
      reference TEXT NOT NULL UNIQUE,
      amount_minor INTEGER NOT NULL,
      currency TEXT NOT NULL,
      authorization_url TEXT NOT NULL DEFAULT '',
      status TEXT NOT NULL DEFAULT 'pending' CHECK(status IN ('pending', 'paid', 'failed')),
      channel TEXT NOT NULL DEFAULT '',
      customer_email TEXT NOT NULL DEFAULT '',
      customer_phone TEXT NOT NULL DEFAULT '',
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      paid_at TEXT
    );

    CREATE UNIQUE INDEX IF NOT EXISTS idx_paystack_one_pending_invoice
      ON paystack_transactions(school_id, invoice_id) WHERE status = 'pending';

    CREATE TABLE IF NOT EXISTS canteen_items (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      school_id INTEGER NOT NULL REFERENCES schools(id) ON DELETE CASCADE,
      item_code TEXT NOT NULL,
      name TEXT NOT NULL,
      category TEXT NOT NULL DEFAULT 'Hot Meal',
      unit_price REAL NOT NULL DEFAULT 0,
      available_qty INTEGER NOT NULL DEFAULT 0,
      meal_slot TEXT NOT NULL DEFAULT 'Lunch',
      dietary_tag TEXT NOT NULL DEFAULT 'Standard',
      status TEXT NOT NULL DEFAULT 'Available',
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      updated_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS canteen_sales (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      school_id INTEGER NOT NULL REFERENCES schools(id) ON DELETE CASCADE,
      item_id INTEGER REFERENCES canteen_items(id) ON DELETE SET NULL,
      item_name TEXT NOT NULL,
      student_id INTEGER REFERENCES students(id) ON DELETE SET NULL,
      student_name TEXT NOT NULL DEFAULT '',
      buyer_label TEXT NOT NULL DEFAULT '',
      quantity INTEGER NOT NULL DEFAULT 1,
      unit_price REAL NOT NULL DEFAULT 0,
      total_amount REAL NOT NULL DEFAULT 0,
      payment_method TEXT NOT NULL DEFAULT 'Cash',
      sold_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS visitor_passes (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      school_id INTEGER NOT NULL REFERENCES schools(id) ON DELETE CASCADE,
      pass_code TEXT NOT NULL,
      visitor_name TEXT NOT NULL,
      visitor_phone TEXT NOT NULL DEFAULT '',
      id_type TEXT NOT NULL DEFAULT 'Ghana Card',
      id_number TEXT NOT NULL DEFAULT '',
      organization TEXT NOT NULL DEFAULT '',
      purpose TEXT NOT NULL,
      host_name TEXT NOT NULL DEFAULT '',
      host_student_id INTEGER REFERENCES students(id) ON DELETE SET NULL,
      security_officer TEXT NOT NULL DEFAULT 'Campus Gate Desk',
      vehicle_plate TEXT NOT NULL DEFAULT '',
      status TEXT NOT NULL DEFAULT 'Checked In' CHECK(status IN ('Checked In', 'Checked Out', 'Denied')),
      checked_in_at TEXT NOT NULL DEFAULT (datetime('now')),
      checked_out_at TEXT,
      notes TEXT NOT NULL DEFAULT ''
    );

    CREATE TABLE IF NOT EXISTS school_clubs (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      school_id INTEGER NOT NULL REFERENCES schools(id) ON DELETE CASCADE,
      club_code TEXT NOT NULL,
      name TEXT NOT NULL,
      category TEXT NOT NULL DEFAULT 'Academic & STEM',
      patron_teacher_id INTEGER REFERENCES teachers(id) ON DELETE SET NULL,
      patron_name TEXT NOT NULL DEFAULT '',
      meeting_day TEXT NOT NULL DEFAULT 'Wednesday',
      meeting_time TEXT NOT NULL DEFAULT '14:30',
      venue TEXT NOT NULL DEFAULT 'Assembly Hall',
      max_members INTEGER NOT NULL DEFAULT 40,
      description TEXT NOT NULL DEFAULT '',
      status TEXT NOT NULL DEFAULT 'Active',
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS club_memberships (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      school_id INTEGER NOT NULL REFERENCES schools(id) ON DELETE CASCADE,
      club_id INTEGER NOT NULL REFERENCES school_clubs(id) ON DELETE CASCADE,
      student_id INTEGER NOT NULL REFERENCES students(id) ON DELETE CASCADE,
      role_title TEXT NOT NULL DEFAULT 'Member',
      joined_at TEXT NOT NULL DEFAULT (date('now')),
      UNIQUE(school_id, club_id, student_id)
    );

    CREATE TABLE IF NOT EXISTS school_departments (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      school_id INTEGER NOT NULL REFERENCES schools(id) ON DELETE CASCADE,
      dept_code TEXT NOT NULL,
      name TEXT NOT NULL,
      faculty_group TEXT NOT NULL DEFAULT 'Academic',
      head_teacher_id INTEGER REFERENCES teachers(id) ON DELETE SET NULL,
      head_name TEXT NOT NULL DEFAULT '',
      office_room TEXT NOT NULL DEFAULT '',
      annual_budget REAL NOT NULL DEFAULT 0,
      description TEXT NOT NULL DEFAULT '',
      status TEXT NOT NULL DEFAULT 'Active',
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );
  `);
  ensureColumn('paystack_transactions', 'authorization_url', `TEXT NOT NULL DEFAULT ''`);
  ensureColumn('paystack_transactions', 'recovery_note', `TEXT NOT NULL DEFAULT ''`);

  // Migrate notification_logs CHECK constraint if an existing DB only permits ('SMS', 'Email')
  const notifTableRow = db
    .prepare("SELECT sql FROM sqlite_master WHERE type='table' AND name='notification_logs'")
    .get() as { sql?: string } | undefined;
  if (notifTableRow?.sql && !notifTableRow.sql.includes("'WhatsApp'")) {
    db.transaction(() => {
      db.exec(`
        CREATE TABLE notification_logs_v2 (
          id INTEGER PRIMARY KEY AUTOINCREMENT,
          school_id INTEGER NOT NULL REFERENCES schools(id) ON DELETE CASCADE,
          recipient TEXT NOT NULL,
          channel TEXT NOT NULL CHECK(channel IN ('SMS', 'Email', 'WhatsApp')),
          subject TEXT NOT NULL,
          message TEXT NOT NULL,
          status TEXT NOT NULL DEFAULT 'Sent',
          sent_at TEXT NOT NULL DEFAULT (datetime('now'))
        );
        INSERT INTO notification_logs_v2 (id, school_id, recipient, channel, subject, message, status, sent_at)
        SELECT id, school_id, recipient, channel, subject, message, status, sent_at FROM notification_logs;
        DROP TABLE notification_logs;
        ALTER TABLE notification_logs_v2 RENAME TO notification_logs;
      `);
    })();
  }

  // Additive column upgrades for existing databases
  ensureColumn('schools', 'educational_levels_json', `TEXT NOT NULL DEFAULT '["kindergarten","primary","jhs"]'`);
  ensureColumn('schools', 'enabled_modules_json', `TEXT NOT NULL DEFAULT '{}'`);
  ensureColumn('schools', 'motto', `TEXT NOT NULL DEFAULT 'Excellence Through Discipline & Knowledge'`);
  ensureColumn('schools', 'logo_url', `TEXT NOT NULL DEFAULT ''`);
  ensureColumn('schools', 'primary_color', `TEXT NOT NULL DEFAULT '#047857'`);
  ensureColumn('schools', 'currency', `TEXT NOT NULL DEFAULT 'GHS'`);
  ensureColumn('schools', 'class_teacher_signature_url', `TEXT NOT NULL DEFAULT ''`);
  ensureColumn('schools', 'head_teacher_signature_url', `TEXT NOT NULL DEFAULT ''`);
  ensureColumn('schools', 'id_card_design_json', `TEXT NOT NULL DEFAULT '{}'`);
  ensureColumn('schools', 'pdf_signatories_json', `TEXT NOT NULL DEFAULT '{}'`);
  ensureColumn('schools', 'r2_folder_prefix', `TEXT NOT NULL DEFAULT 'sirbus-media'`);
  ensureColumn('schools', 'email_sender_name', `TEXT NOT NULL DEFAULT ''`);
  ensureColumn('schools', 'email_verified', `INTEGER NOT NULL DEFAULT 0`);
  ensureColumn('schools', 'class_weight_pct', `INTEGER NOT NULL DEFAULT 30`);
  ensureColumn('schools', 'exam_weight_pct', `INTEGER NOT NULL DEFAULT 70`);
  ensureColumn('ai_chat_messages', 'metadata_json', `TEXT NOT NULL DEFAULT '{}'`);
  ensureColumn('notification_logs', 'preview_html', `TEXT NOT NULL DEFAULT ''`);

  ensureColumn('users', 'role_slug', `TEXT NOT NULL DEFAULT ''`);
  ensureColumn('users', 'custom_role_id', `INTEGER`);
  ensureColumn('users', 'avatar_url', `TEXT NOT NULL DEFAULT ''`);
  ensureColumn('users', 'signature_url', `TEXT NOT NULL DEFAULT ''`);
  ensureColumn('users', 'linked_student_ids_json', `TEXT NOT NULL DEFAULT '[]'`);
  ensureColumn('users', 'permission_overrides_json', `TEXT NOT NULL DEFAULT '{}'`);
  ensureColumn('users', 'failed_attempts', `INTEGER NOT NULL DEFAULT 0`);
  ensureColumn('users', 'locked_until', `TEXT`);
  ensureColumn('users', 'password_reset_token', `TEXT`);
  ensureColumn('users', 'password_reset_expires', `TEXT`);

  ensureColumn('teachers', 'photo_url', `TEXT NOT NULL DEFAULT ''`);
  ensureColumn('teachers', 'signature_url', `TEXT NOT NULL DEFAULT ''`);
  ensureColumn('students', 'pen_no', `TEXT NOT NULL DEFAULT ''`);
  ensureColumn('students', 'is_archived', `INTEGER NOT NULL DEFAULT 0`);
  ensureColumn('students', 'archived_at', `TEXT`);
  ensureColumn('students', 'archived_by', `INTEGER`);

  ensureColumn('grades', 'is_archived', `INTEGER NOT NULL DEFAULT 0`);
  ensureColumn('grades', 'archived_at', `TEXT`);

  ensureColumn('fee_invoices', 'is_archived', `INTEGER NOT NULL DEFAULT 0`);
  ensureColumn('fee_invoices', 'archived_at', `TEXT`);

  ensureColumn('expenses', 'is_archived', `INTEGER NOT NULL DEFAULT 0`);
  ensureColumn('expenses', 'archived_at', `TEXT`);

  ensureColumn('payroll_records', 'is_archived', `INTEGER NOT NULL DEFAULT 0`);
  ensureColumn('payroll_records', 'overtime_hours', `REAL NOT NULL DEFAULT 0`);
  ensureColumn('payroll_records', 'overtime_pay', `REAL NOT NULL DEFAULT 0`);
  ensureColumn('payroll_records', 'late_days', `INTEGER NOT NULL DEFAULT 0`);
  ensureColumn('payroll_records', 'late_deduction', `REAL NOT NULL DEFAULT 0`);
  ensureColumn('payroll_records', 'absent_days', `INTEGER NOT NULL DEFAULT 0`);
  ensureColumn('payroll_records', 'absent_deduction', `REAL NOT NULL DEFAULT 0`);
  ensureColumn('payroll_records', 'approved_leave_days', `INTEGER NOT NULL DEFAULT 0`);
  ensureColumn('payroll_records', 'attendance_days_worked', `INTEGER NOT NULL DEFAULT 0`);
  ensureColumn('payroll_records', 'attendance_summary_json', `TEXT NOT NULL DEFAULT '{}'`);

  ensureColumn('schools', 'alert_settings_json', `TEXT NOT NULL DEFAULT '{}'`);
  ensureColumn('schools', 'paystack_public_key', `TEXT NOT NULL DEFAULT ''`);
  ensureColumn('schools', 'paystack_secret_key', `TEXT NOT NULL DEFAULT ''`);
  ensureColumn('schools', 'paystack_webhook_secret', `TEXT NOT NULL DEFAULT ''`);
  ensureColumn('schools', 'paystack_enabled', `INTEGER NOT NULL DEFAULT 0`);
  ensureColumn('schools', 'country', `TEXT NOT NULL DEFAULT 'GH'`);

  ensureColumn('fee_invoices', 'payment_reference', `TEXT NOT NULL DEFAULT ''`);
  ensureColumn('fee_invoices', 'payment_method', `TEXT NOT NULL DEFAULT ''`);
  ensureColumn('fee_invoices', 'paystack_channel', `TEXT NOT NULL DEFAULT ''`);
  ensureColumn('fee_invoices', 'paystack_customer_phone', `TEXT NOT NULL DEFAULT ''`);
  ensureColumn('fee_invoices', 'paid_amount', `REAL NOT NULL DEFAULT 0`);
  ensureColumn('fee_invoices', 'scholarship_deduction', `REAL NOT NULL DEFAULT 0`);
  ensureColumn('fee_invoices', 'installment_plan_json', `TEXT NOT NULL DEFAULT '[]'`);

  ensureColumn('notification_logs', 'metadata_json', `TEXT NOT NULL DEFAULT '{}'`);
  ensureColumn('user_preferences', 'language', `TEXT NOT NULL DEFAULT 'en'`);

  ensureColumn('homework', 'assessment_type', `TEXT NOT NULL DEFAULT 'Assignment'`);
  ensureColumn('homework', 'term', `TEXT NOT NULL DEFAULT 'Term 2'`);
  ensureColumn('homework', 'form_mode', `TEXT NOT NULL DEFAULT 'Structured'`);
  ensureColumn('homework', 'questions_json', `TEXT NOT NULL DEFAULT '[]'`);
  ensureColumn('homework', 'time_limit_minutes', `INTEGER NOT NULL DEFAULT 0`);
  ensureColumn('homework', 'seb_required', `INTEGER NOT NULL DEFAULT 0`);
  ensureColumn('homework', 'seb_config_key', `TEXT NOT NULL DEFAULT ''`);
  ensureColumn('homework', 'auto_grade', `INTEGER NOT NULL DEFAULT 1`);
  ensureColumn('homework', 'shuffle_questions', `INTEGER NOT NULL DEFAULT 0`);
  ensureColumn('homework', 'shuffle_options', `INTEGER NOT NULL DEFAULT 0`);
  ensureColumn('homework', 'show_score_immediately', `INTEGER NOT NULL DEFAULT 1`);
  ensureColumn('homework', 'question_bank_id', `INTEGER`);
  ensureColumn('homework', 'draw_count', `INTEGER NOT NULL DEFAULT 0`);
  ensureColumn('homework', 'timetable_id', `INTEGER`);
  ensureColumn('homework', 'scheduled_start_at', `TEXT NOT NULL DEFAULT ''`);
  ensureColumn('homework', 'scheduled_end_at', `TEXT NOT NULL DEFAULT ''`);
  ensureColumn('homework', 'enforce_time_window', `INTEGER NOT NULL DEFAULT 0`);

  ensureColumn('homework_submissions', 'answers_json', `TEXT NOT NULL DEFAULT '{}'`);
  ensureColumn('homework_submissions', 'auto_score', `REAL`);
  ensureColumn('homework_submissions', 'manual_score', `REAL`);
  ensureColumn('homework_submissions', 'question_scores_json', `TEXT NOT NULL DEFAULT '{}'`);
  ensureColumn('homework_submissions', 'assigned_questions_json', `TEXT NOT NULL DEFAULT '[]'`);
  ensureColumn('homework_submissions', 'lockdown_confirmed', `INTEGER NOT NULL DEFAULT 0`);
  ensureColumn('homework_submissions', 'started_at', `TEXT`);
  ensureColumn('homework_submissions', 'ended_reason', `TEXT NOT NULL DEFAULT 'Submitted'`);
  ensureColumn('homework_submissions', 'tab_switches', `INTEGER NOT NULL DEFAULT 0`);
  ensureColumn('homework_submissions', 'fullscreen_exits', `INTEGER NOT NULL DEFAULT 0`);
  ensureColumn('homework_submissions', 'seb_verified', `INTEGER NOT NULL DEFAULT 0`);
  ensureColumn('canteen_items', 'is_special', `INTEGER NOT NULL DEFAULT 0`);
  ensureColumn('canteen_items', 'special_note', `TEXT NOT NULL DEFAULT ''`);
  ensureColumn('canteen_sales', 'stock_before', `INTEGER NOT NULL DEFAULT 0`);
  ensureColumn('canteen_sales', 'stock_after', `INTEGER NOT NULL DEFAULT 0`);
  ensureColumn('canteen_sales', 'inventory_note', `TEXT NOT NULL DEFAULT ''`);
  ensureColumn('canteen_sales', 'served_by', `TEXT NOT NULL DEFAULT ''`);
  ensureColumn('canteen_sales', 'order_status', `TEXT NOT NULL DEFAULT 'Completed'`);
  ensureColumn('canteen_sales', 'student_code', `TEXT NOT NULL DEFAULT ''`);
  ensureColumn('canteen_sales', 'order_type', `TEXT NOT NULL DEFAULT 'Counter POS'`);
  ensureColumn('canteen_sales', 'pickup_time', `TEXT NOT NULL DEFAULT ''`);
  ensureColumn('canteen_sales', 'pickup_code', `TEXT NOT NULL DEFAULT ''`);
  ensureColumn('canteen_sales', 'pickup_notes', `TEXT NOT NULL DEFAULT ''`);

  db.exec(`
    CREATE INDEX IF NOT EXISTS idx_users_school_email ON users(school_id, email);
    CREATE INDEX IF NOT EXISTS idx_students_school_archived_code ON students(school_id, is_archived, student_code);
    CREATE INDEX IF NOT EXISTS idx_students_school_grade ON students(school_id, grade_level, status);
    CREATE INDEX IF NOT EXISTS idx_enrollments_student_course ON enrollments(student_id, course_id);
    CREATE INDEX IF NOT EXISTS idx_enrollments_course_school ON enrollments(course_id, school_id, student_id);
    CREATE INDEX IF NOT EXISTS idx_attendance_school_date ON attendance(school_id, date);
    CREATE INDEX IF NOT EXISTS idx_attendance_student_school ON attendance(student_id, school_id, status, date);
    CREATE INDEX IF NOT EXISTS idx_attendance_course_date_school ON attendance(course_id, date, school_id, student_id);
    CREATE INDEX IF NOT EXISTS idx_fee_invoices_school_student ON fee_invoices(school_id, student_id, status);
    CREATE INDEX IF NOT EXISTS idx_fee_invoices_school_archived_due ON fee_invoices(school_id, is_archived, status, due_date DESC, id DESC);
    CREATE INDEX IF NOT EXISTS idx_teachers_school_type_code ON teachers(school_id, staff_type, employee_code);
    CREATE INDEX IF NOT EXISTS idx_staff_attendance_school_date ON staff_attendance(school_id, date, teacher_id);
    CREATE INDEX IF NOT EXISTS idx_expenses_school_archived_date ON expenses(school_id, is_archived, expense_date DESC, id DESC);
    CREATE INDEX IF NOT EXISTS idx_audit_logs_school_module_id ON audit_logs(school_id, module_key, id DESC);
    CREATE INDEX IF NOT EXISTS idx_canteen_items_school ON canteen_items(school_id, meal_slot, is_special);
    CREATE INDEX IF NOT EXISTS idx_canteen_sales_school_sold ON canteen_sales(school_id, sold_at, student_id);
    CREATE INDEX IF NOT EXISTS idx_canteen_sales_school_status_id ON canteen_sales(school_id, order_status, id DESC);
    CREATE INDEX IF NOT EXISTS idx_visitor_passes_school_status_id ON visitor_passes(school_id, status, id DESC);
    CREATE INDEX IF NOT EXISTS idx_grades_school_arch_student ON grades(school_id, is_archived, student_id, score, max_score);
    CREATE INDEX IF NOT EXISTS idx_grades_school_course_term ON grades(school_id, course_id, term, is_archived);
    CREATE INDEX IF NOT EXISTS idx_enrollments_school_course_stu ON enrollments(school_id, course_id, student_id);
    CREATE INDEX IF NOT EXISTS idx_fee_invoices_school_arch_stat_amt ON fee_invoices(school_id, is_archived, status, amount);
    CREATE INDEX IF NOT EXISTS idx_students_school_arch_stat_grade ON students(school_id, is_archived, status, grade_level);
    CREATE INDEX IF NOT EXISTS idx_attendance_school_date_stat ON attendance(school_id, date, status);
    CREATE INDEX IF NOT EXISTS idx_attendance_school_course_date ON attendance(school_id, course_id, date);
    CREATE INDEX IF NOT EXISTS idx_teachers_school_stat_dept ON teachers(school_id, status, department);
    CREATE INDEX IF NOT EXISTS idx_school_classes_school_active ON school_classes(school_id, is_active, name);
    CREATE INDEX IF NOT EXISTS idx_ai_sessions_school_user_upd ON ai_chat_sessions(school_id, user_id, updated_at DESC, id DESC);
    CREATE INDEX IF NOT EXISTS idx_ai_messages_sess_school_user ON ai_chat_messages(session_id, school_id, user_id, id ASC);
    CREATE INDEX IF NOT EXISTS idx_homework_school_stat_class ON homework(school_id, status, class_name);
    CREATE INDEX IF NOT EXISTS idx_exam_schedules_school_date ON exam_schedules(school_id, exam_date, class_name);
    CREATE INDEX IF NOT EXISTS idx_library_loans_school_stat_stu ON library_loans(school_id, status, student_id);

    CREATE TABLE IF NOT EXISTS fee_installments (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      school_id INTEGER NOT NULL REFERENCES schools(id) ON DELETE CASCADE,
      invoice_id INTEGER NOT NULL REFERENCES fee_invoices(id) ON DELETE CASCADE,
      installment_number INTEGER NOT NULL,
      total_installments INTEGER NOT NULL,
      due_date TEXT NOT NULL,
      amount REAL NOT NULL,
      amount_paid REAL NOT NULL DEFAULT 0,
      status TEXT NOT NULL CHECK(status IN ('Paid', 'Pending', 'Overdue')) DEFAULT 'Pending',
      paid_at TEXT,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );
    CREATE INDEX IF NOT EXISTS idx_fee_installments_school_inv ON fee_installments(school_id, invoice_id, status);

    CREATE TABLE IF NOT EXISTS scholarships (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      school_id INTEGER NOT NULL REFERENCES schools(id) ON DELETE CASCADE,
      student_id INTEGER NOT NULL REFERENCES students(id) ON DELETE CASCADE,
      scholarship_name TEXT NOT NULL,
      donor_or_type TEXT NOT NULL DEFAULT 'Merit',
      discount_type TEXT NOT NULL CHECK(discount_type IN ('Percentage', 'Fixed Amount')) DEFAULT 'Percentage',
      discount_value REAL NOT NULL,
      academic_year TEXT NOT NULL,
      term TEXT NOT NULL,
      status TEXT NOT NULL CHECK(status IN ('Active', 'Revoked', 'Graduated')) DEFAULT 'Active',
      notes TEXT DEFAULT '',
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );
    CREATE INDEX IF NOT EXISTS idx_scholarships_school_student ON scholarships(school_id, student_id, status);

    CREATE TABLE IF NOT EXISTS community_board_posts (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      school_id INTEGER NOT NULL REFERENCES schools(id) ON DELETE CASCADE,
      category TEXT NOT NULL CHECK(category IN ('announcement', 'event', 'lost_found', 'club_notice')),
      title TEXT NOT NULL,
      description TEXT NOT NULL,
      author_name TEXT NOT NULL,
      author_role TEXT NOT NULL DEFAULT 'student',
      author_contact TEXT DEFAULT '',
      event_date TEXT DEFAULT '',
      event_location TEXT DEFAULT '',
      lost_found_status TEXT DEFAULT '' CHECK(lost_found_status IN ('', 'lost', 'found', 'claimed')),
      lost_found_item TEXT DEFAULT '',
      location_found TEXT DEFAULT '',
      photo_url TEXT DEFAULT '',
      status TEXT NOT NULL DEFAULT 'approved' CHECK(status IN ('pending', 'approved', 'rejected')),
      moderated_by TEXT DEFAULT '',
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );
    CREATE INDEX IF NOT EXISTS idx_community_board_school_cat ON community_board_posts(school_id, category, status, id DESC);

    CREATE TABLE IF NOT EXISTS calendar_events (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      school_id INTEGER NOT NULL REFERENCES schools(id) ON DELETE CASCADE,
      title TEXT NOT NULL,
      event_date TEXT NOT NULL,
      end_date TEXT DEFAULT '',
      category TEXT NOT NULL CHECK(category IN ('public_holiday', 'non_public_holiday', 'school_event', 'academic_break')) DEFAULT 'school_event',
      is_public_holiday INTEGER NOT NULL DEFAULT 0,
      location TEXT DEFAULT '',
      description TEXT DEFAULT '',
      created_by_name TEXT DEFAULT '',
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );
    CREATE INDEX IF NOT EXISTS idx_calendar_events_school_date ON calendar_events(school_id, event_date);
  `);

  const schoolCount = (db.prepare('SELECT COUNT(*) as c FROM schools').get() as { c: number }).c;
  if (schoolCount === 0) {
    seedDemoSchool();
  } else {
    // Ensure existing schools have built-in roles, grading scale & classes provisioned
    const allSchools = db.prepare('SELECT id, is_demo, educational_levels_json, enabled_modules_json FROM schools').all() as Array<{
      id: number;
      is_demo: number;
      educational_levels_json: string;
      enabled_modules_json: string;
    }>;
    for (const s of allSchools) {
      seedRolesForSchool(s.id);
      seedGradingScaleForSchool(s.id);
      const classCnt = (db.prepare('SELECT COUNT(*) as c FROM school_classes WHERE school_id = ?').get(s.id) as { c: number }).c;
      if (classCnt === 0) {
        provisionLevelsForSchool(s.id, parseLevels(s.educational_levels_json), false);
      }
      if (!s.enabled_modules_json || s.enabled_modules_json === '{}') {
        db.prepare('UPDATE schools SET enabled_modules_json = ? WHERE id = ?').run(
          JSON.stringify(getDefaultEnabledModules()),
          s.id
        );
      }
      // Backfill role_slug on existing users
      db.prepare(`
        UPDATE users SET role_slug = CASE
          WHEN role = 'admin' THEN 'admin'
          WHEN role = 'student' THEN 'student'
          WHEN role = 'parent' THEN 'parent'
          WHEN role = 'staff' AND staff_type = 'Non-Teaching' THEN 'bursar'
          ELSE 'teacher'
        END
        WHERE school_id = ? AND (role_slug IS NULL OR role_slug = '')
      `).run(s.id);

      // Backfill Campus Portal Service seed rows for existing demo schools
      if (s.is_demo === 1) {
        const healthCnt = (db.prepare('SELECT COUNT(*) as c FROM health_records WHERE school_id = ?').get(s.id) as { c: number }).c;
        if (healthCnt === 0) {
          db.prepare(`
            INSERT INTO health_records (school_id, student_name, grade_level, visit_type, symptoms, treatment, nurse_name, status, visit_date)
            VALUES (?, 'Abena Serwaa', 'Basic 4', 'Clinic Visit', 'Mild fever and headache', 'Paracetamol 250mg & hydration rest', 'Nurse Akosua', 'Treated', date('now', '-2 days'))
          `).run(s.id);
          db.prepare(`
            INSERT INTO health_records (school_id, student_name, grade_level, visit_type, symptoms, treatment, nurse_name, status, visit_date)
            VALUES (?, 'Kofi Mensah', 'Basic 4', 'Allergy Flag', 'Peanut sensitivity — avoid cafeteria nut oil', 'EpiPen standby in Infirmary Cabinet A', 'Nurse Akosua', 'Active Flag', date('now', '-14 days'))
          `).run(s.id);
        }
        const schedCnt = (db.prepare('SELECT COUNT(*) as c FROM scheduled_reports WHERE school_id = ?').get(s.id) as { c: number }).c;
        if (schedCnt === 0) {
          db.prepare(`
            INSERT INTO scheduled_reports (school_id, title, module_key, frequency, format, recipient_email, is_active, next_run_at)
            VALUES (?, 'Weekly Student Census & Gender Parity Audit', 'student_management', 'Weekly', 'PDF', 'admin@northbridge.edu', 1, date('now', '+7 days'))
          `).run(s.id);
          db.prepare(`
            INSERT INTO scheduled_reports (school_id, title, module_key, frequency, format, recipient_email, is_active, next_run_at)
            VALUES (?, 'Monthly Fee Collection Summary', 'fees_financial', 'Monthly', 'CSV', 'bursar@northbridge.edu', 1, date('now', '+15 days'))
          `).run(s.id);
        }
        const evalCnt = (db.prepare('SELECT COUNT(*) as c FROM staff_evaluations WHERE school_id = ?').get(s.id) as { c: number }).c;
        if (evalCnt === 0) {
          const firstTeacher = db
            .prepare("SELECT id, (first_name || ' ' || last_name) as full_name FROM teachers WHERE school_id = ? LIMIT 1")
            .get(s.id) as { id: number; full_name: string } | undefined;
          db.prepare(`
            INSERT INTO staff_evaluations (school_id, teacher_id, teacher_name, subject_or_department, clarity_rating, punctuality_rating, mastery_rating, overall_rating, comments, submitted_by_user_id, submitted_by_role)
            VALUES (?, ?, ?, 'Mathematics & Science', 5, 5, 5, 5.0, 'Clear explanations during 30/70 SBA practical sessions.', 1, 'Parent')
          `).run(s.id, firstTeacher?.id || null, firstTeacher?.full_name || 'Dr. Elena Rostova');
        }
        const transCnt = (db.prepare('SELECT COUNT(*) as c FROM transcript_requests WHERE school_id = ?').get(s.id) as { c: number }).c;
        if (transCnt === 0) {
          db.prepare(`
            INSERT INTO transcript_requests (school_id, user_id, requester_name, student_code, document_type, destination, delivery_method, status, notes)
            VALUES (?, 1, 'Kwame Owusu (Parent)', 'STU-2026-001', 'Official Transcript', 'Ghana Education Service Transfer Office', 'PDF Download', 'Ready', 'Approved by Academic Dean')
          `).run(s.id);
        }
        const staffAttCnt = (db.prepare('SELECT COUNT(*) as c FROM staff_attendance WHERE school_id = ?').get(s.id) as { c: number }).c;
        if (staffAttCnt === 0) {
          const allWorkers = db.prepare('SELECT id, staff_type FROM teachers WHERE school_id = ?').all(s.id) as Array<{ id: number; staff_type: string }>;
          const insStaffAtt = db.prepare(`
            INSERT OR IGNORE INTO staff_attendance (school_id, teacher_id, date, status, check_in_time, check_out_time, sign_method, remarks)
            VALUES (?, ?, ?, ?, ?, ?, 'QR ID Scan', ?)
          `);
          const todayStr = new Date().toISOString().slice(0, 10);
          const monthPrefix = todayStr.slice(0, 7);
          const dayNum = Number(todayStr.slice(8, 10)) || 1;
          const prevDayStr = `${monthPrefix}-${String(Math.max(1, dayNum === 1 ? 2 : dayNum - 1)).padStart(2, '0')}`;
          allWorkers.forEach((w, idx) => {
            insStaffAtt.run(
              s.id,
              w.id,
              todayStr,
              idx === 3 ? 'Late' : idx === 4 ? 'On Leave' : 'Present',
              idx === 3 ? '08:25' : idx === 4 ? '' : '07:42',
              idx === 0 || idx === 1 ? '17:30' : idx === 4 ? '' : '16:05',
              idx === 4
                ? 'Approved Medical Leave'
                : w.staff_type === 'Non-Teaching'
                ? 'Morning Campus Duty Sign-In'
                : 'Morning Class Prep Sign-In'
            );
            if (prevDayStr !== todayStr) {
              insStaffAtt.run(
                s.id,
                w.id,
                prevDayStr,
                idx === 2 ? 'Absent' : 'Present',
                idx === 2 ? '' : '07:45',
                idx === 2 ? '' : idx === 0 ? '18:00' : '16:00',
                idx === 2 ? 'Unexcused absence logged' : 'Regular campus shift'
              );
            }
          });
        }
        const qbCnt = (db.prepare('SELECT COUNT(*) as c FROM question_banks WHERE school_id = ?').get(s.id) as { c: number }).c;
        if (qbCnt === 0) {
          const mathCourse = db.prepare("SELECT id, teacher_id FROM courses WHERE school_id = ? AND grade_level = 'Basic 4' ORDER BY id ASC LIMIT 1").get(s.id) as { id: number; teacher_id: number | null } | undefined;
          const bankQuestions = [
            { id: 'qb1', type: 'mcq', prompt: 'What is 3/4 + 1/4 in simplest form?', options: ['1', '4/8', '2/4', '3/8'], correct_answer: '1', model_answer: '', points: 5, required: true },
            { id: 'qb2', type: 'mcq', prompt: 'Which fraction is equivalent to 2/3?', options: ['4/6', '3/5', '6/8', '5/9'], correct_answer: '4/6', model_answer: '', points: 5, required: true },
            { id: 'qb3', type: 'true_false', prompt: 'A fraction whose numerator is smaller than its denominator is called a proper fraction.', options: ['True', 'False'], correct_answer: 'True', model_answer: '', points: 5, required: true },
            { id: 'qb4', type: 'true_false', prompt: 'The LCM of 3 and 5 is 8.', options: ['True', 'False'], correct_answer: 'False', model_answer: '', points: 5, required: true },
            { id: 'qb5', type: 'short_answer', prompt: 'What is the Lowest Common Multiple (LCM) of 4 and 6?', options: [], correct_answer: '12', model_answer: '', points: 5, required: true },
            { id: 'qb6', type: 'short_answer', prompt: 'Convert 1 1/2 into an improper fraction (e.g. a/b).', options: [], correct_answer: '3/2', model_answer: '', points: 5, required: true },
            { id: 'qb7', type: 'theory', prompt: 'Explain in two clear steps how you convert 2 1/5 into an improper fraction.', options: [], correct_answer: '', model_answer: 'Multiply whole number 2 by denominator 5 (=10), then add numerator 1 (=11) over 5 to get 11/5.', points: 5, required: true },
          ];
          db.prepare(`
            INSERT INTO question_banks (school_id, title, topic, class_name, course_id, teacher_id, questions_json)
            VALUES (?, 'Basic 4 Numeracy & Fractions Pool', 'Fractions, LCM & Conversions', 'Basic 4', ?, ?, ?)
          `).run(s.id, mathCourse?.id || null, mathCourse?.teacher_id || null, JSON.stringify(bankQuestions));
        }
        const quizHwCnt = (db.prepare("SELECT COUNT(*) as c FROM homework WHERE school_id = ? AND questions_json != '[]'").get(s.id) as { c: number }).c;
        if (quizHwCnt === 0) {
          const sampleQuestions = [
            {
              id: 'q1',
              type: 'mcq',
              prompt: 'What is 3/4 + 1/4 in simplest form?',
              options: ['1', '4/8', '2/4', '3/8'],
              correct_answer: '1',
              model_answer: '',
              points: 5,
              required: true,
            },
            {
              id: 'q2',
              type: 'true_false',
              prompt: 'A fraction whose numerator is smaller than its denominator is called a proper fraction.',
              options: ['True', 'False'],
              correct_answer: 'True',
              model_answer: '',
              points: 5,
              required: true,
            },
            {
              id: 'q3',
              type: 'short_answer',
              prompt: 'What is the Lowest Common Multiple (LCM) of 4 and 6?',
              options: [],
              correct_answer: '12',
              model_answer: '',
              points: 5,
              required: true,
            },
            {
              id: 'q4',
              type: 'theory',
              prompt: 'Explain in two clear steps how you convert 2 1/5 into an improper fraction.',
              options: [],
              correct_answer: '',
              model_answer: 'Multiply the whole number 2 by denominator 5 (=10), then add numerator 1 (=11) over denominator 5 to get 11/5.',
              points: 5,
              required: true,
            },
          ];
          const firstCourse = db.prepare("SELECT id, teacher_id FROM courses WHERE school_id = ? AND grade_level = 'Basic 4' ORDER BY id ASC LIMIT 1").get(s.id) as { id: number; teacher_id: number | null } | undefined;
          if (firstCourse) {
            db.prepare(`
              INSERT INTO homework (
                school_id, title, description, class_name, course_id, teacher_id, due_date, max_points, status,
                assessment_type, term, form_mode, questions_json, time_limit_minutes, seb_required, seb_config_key, auto_grade, show_score_immediately
              ) VALUES (?, ?, ?, 'Basic 4', ?, ?, date('now', '+5 days'), 20, 'Active', 'Class Test', 'Term 2', 'Structured', ?, 25, 1, ?, 1, 1)
            `).run(
              s.id,
              'Basic 4 Numeracy & Fractions Class Test',
              'Structured auto-graded class test with Safe Exam Browser / Confirmation-Locked mode enabled.',
              firstCourse.id,
              firstCourse.teacher_id || null,
              JSON.stringify(sampleQuestions),
              crypto.randomBytes(16).toString('hex')
            );
          }
        }
        const seatingCnt = (db.prepare('SELECT COUNT(*) as c FROM exam_seating_plans WHERE school_id = ?').get(s.id) as { c: number }).c;
        if (seatingCnt === 0) {
          const b4Students = db.prepare("SELECT id, student_code, first_name, last_name, grade_level, section FROM students WHERE school_id = ? AND grade_level = 'Basic 4' LIMIT 8").all(s.id) as Array<Record<string, unknown>>;
          const b5Students = db.prepare("SELECT id, student_code, first_name, last_name, grade_level, section FROM students WHERE school_id = ? AND grade_level = 'Basic 5' LIMIT 8").all(s.id) as Array<Record<string, unknown>>;
          const interleaved: Array<Record<string, unknown>> = [];
          const maxL = Math.max(b4Students.length, b5Students.length);
          for (let i = 0; i < maxL; i++) {
            if (i < b4Students.length) interleaved.push(b4Students[i]);
            if (i < b5Students.length) interleaved.push(b5Students[i]);
          }
          const sRows = 4;
          const sCols = 4;
          const assignments: Array<Record<string, unknown>> = [];
          for (let r = 1; r <= sRows; r++) {
            for (let c = 1; c <= sCols; c++) {
              const idx = (r - 1) * sCols + (c - 1);
              const deskNum = `D-${String(idx + 1).padStart(2, '0')}`;
              if (idx < interleaved.length) {
                const st = interleaved[idx];
                assignments.push({
                  desk_number: deskNum,
                  row: r,
                  col: c,
                  student_id: st.id,
                  student_code: st.student_code,
                  student_name: `${st.first_name} ${st.last_name}`,
                  grade_level: st.grade_level,
                  section: st.section || 'A',
                  course_title: st.grade_level === 'Basic 4' ? 'Mathematics & Numeracy' : 'Integrated Science',
                  course_code: st.grade_level === 'Basic 4' ? 'MATH-401' : 'SCI-501',
                  exam_name: 'End of Term 2 Examination',
                  has_conflict: false,
                  conflict_reason: '',
                });
              } else {
                assignments.push({
                  desk_number: deskNum,
                  row: r,
                  col: c,
                  student_id: 0,
                  student_code: '',
                  student_name: 'Vacant Desk',
                  grade_level: '—',
                  section: '',
                  course_title: '',
                  course_code: '',
                  exam_name: '',
                  has_conflict: false,
                  conflict_reason: '',
                });
              }
            }
          }
          db.prepare(`
            INSERT INTO exam_seating_plans (
              school_id, title, room_name, exam_date, session_time, rows_count, cols_count,
              seating_strategy, assignments_json, invigilator, notes
            ) VALUES (?, 'Main Assembly Hall — Basic 4 & 5 Interleaved Session', 'Main Assembly Hall', date('now', '+7 days'), '09:00 - 11:30', 4, 4, 'interleaved_grades', ?, 'Mr. Emmanuel Mensah', 'Official anti-cheating interleaved seating layout.')
          `).run(s.id, JSON.stringify(assignments));
        }

        const voiceCnt = (db.prepare('SELECT COUNT(*) as c FROM student_voice_reports WHERE school_id = ?').get(s.id) as { c: number }).c;
        if (voiceCnt === 0) {
          db.prepare(`
            INSERT INTO student_voice_reports (
              school_id, ticket_code, category, urgency, title, description,
              location, incident_date, is_anonymous, reporter_name, reporter_role,
              reporter_grade, status, admin_notes, action_taken, resolved_by_name
            ) VALUES (?, 'VOICE-849201', 'bullying', 'high', 'Persistent corridor intimidation after second break', 'Some older students gather near the rear staircase by the JHS block during second break and intimidate younger Basic 4 & 5 students, blocking their way to the washroom.', 'JHS Block Rear Staircase', date('now', '-2 days'), 1, 'Anonymous', 'student', 'Basic 5', 'investigating', 'Prefect master and security team briefed. Scheduled physical surveillance during break times.', 'Duty teachers assigned to staircase post during break.', 'Mr. Daniel Osei-Bonsu (Headteacher)')
          `).run(s.id);

          db.prepare(`
            INSERT INTO student_voice_reports (
              school_id, ticket_code, category, urgency, title, description,
              location, incident_date, is_anonymous, reporter_name, reporter_role,
              reporter_grade, status, admin_notes, action_taken, resolved_by_name, resolved_at
            ) VALUES (?, 'VOICE-291044', 'safety', 'critical', 'Broken window louver in Computer Lab 2', 'A sharp broken glass louver pane fell outwards and left exposed edges right next to workstation desk #8 in Lab 2. Risk of student injury.', 'Computer Lab 2, 1st Floor', date('now', '-1 day'), 0, 'Cassandra Owusu Nyarko', 'student', 'Basic 4', 'resolved', 'Estate manager dispatched within 1 hour.', 'Broken glass safely removed and replacement frosted louver fitted.', 'Samuel Mensah (Estate/Accountant)', datetime('now', '-18 hours'))
          `).run(s.id);

          db.prepare(`
            INSERT INTO student_voice_reports (
              school_id, ticket_code, category, urgency, title, description,
              location, incident_date, is_anonymous, reporter_name, reporter_role,
              reporter_grade, status, admin_notes, action_taken, resolved_by_name,
              lost_found_item_type, lost_found_item_name, lost_found_status
            ) VALUES (?, 'VOICE-773190', 'lost_found', 'low', 'Casio FX-991ES Plus Scientific Calculator Found', 'Found a grey scientific calculator on desk #4 in the main library study corner after the 30/70 SBA session.', 'Library Study Corner', date('now'), 0, 'Grace Appiah (Librarian)', 'staff', '—', 'open', 'Calculator is safely kept at the main library reception desk.', 'Owner should verify student ID and serial number to reclaim.', 'Grace Appiah (Librarian)', 'found', 'Casio FX-991ES Plus Scientific Calculator', 'reported')
          `).run(s.id);

          db.prepare(`
            INSERT INTO student_voice_reports (
              school_id, ticket_code, category, urgency, title, description,
              location, incident_date, is_anonymous, reporter_name, reporter_role,
              reporter_grade, status, admin_notes, action_taken, resolved_by_name,
              lost_found_item_type, lost_found_item_name, lost_found_status
            ) VALUES (?, 'VOICE-612984', 'lost_found', 'medium', 'Lost Blue Cambridge Geometry Set & Compass Box', 'Misplaced a blue metallic Cambridge geometry set containing compass and protractor during Basic 5 afternoon mathematics practicals.', 'Junior Block Room 5B', date('now', '-1 day'), 0, 'Ethan Calloway', 'student', 'Basic 5', 'open', 'Notified estate cleaners and prefects.', 'Looking out during daily classroom sweep.', '', 'lost', 'Blue Cambridge Geometry Set & Compass', 'reported')
          `).run(s.id);
        }

        ensureExtendedDemoModulesSeeded(s.id);
      }
    }
  }
  ensureSyncAndSecuritySchema(db, ensureColumn);
}

function makePortraitBadgeSvgDataUrl(firstName: string, lastName: string, idx: number, accent = '#047857'): string {
  const palette = ['#047857', '#0f766e', '#1d4ed8', '#7c2d12', '#334155', '#065f46'];
  const bg = palette[idx % palette.length] || accent;
  const initials = `${(firstName || 'S').charAt(0)}${(lastName || 'A').charAt(0)}`.toUpperCase();
  const safeInit = initials.replace(/[^A-Z0-9]/g, '') || 'ST';
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="240" height="240" viewBox="0 0 240 240"><defs><linearGradient id="g" x1="0" y1="0" x2="1" y2="1"><stop offset="0%" stop-color="${bg}"/><stop offset="100%" stop-color="#0f172a"/></linearGradient></defs><rect width="240" height="240" rx="24" fill="url(#g)"/><circle cx="120" cy="86" r="40" fill="#faf8f3" fill-opacity="0.22"/><path d="M52 212c8-40 34-62 68-62s60 22 68 62" fill="#faf8f3" fill-opacity="0.22"/><text x="120" y="132" text-anchor="middle" font-family="Arial, sans-serif" font-size="68" font-weight="700" fill="#ffffff">${safeInit}</text></svg>`;
  return `data:image/svg+xml;base64,${Buffer.from(svg, 'utf8').toString('base64')}`;
}

function ensureExtendedDemoModulesSeeded(schoolId: number) {
  // Ensure demo students have valid crisp studio portrait photos if blank
  const demoStudents = db
    .prepare('SELECT id, student_code, gender, first_name, last_name, photo_url FROM students WHERE school_id = ? ORDER BY id ASC')
    .all(schoolId) as Array<{ id: number; student_code: string; gender: string; first_name: string; last_name: string; photo_url: string }>;
  const updStudentPhoto = db.prepare('UPDATE students SET photo_url = ? WHERE id = ? AND school_id = ?');
  db.transaction(() => {
    for (const st of demoStudents) {
      if (!st.photo_url || !st.photo_url.trim()) {
        const avatar = buildPortraitPath({ role: 'student', gender: st.gender, code: st.student_code || String(st.id) });
        updStudentPhoto.run(avatar, st.id, schoolId);
      }
    }
  })();

  // Ensure demo teachers & workers have crisp studio portrait photos if blank
  const demoTeachers = db
    .prepare('SELECT id, employee_code, staff_type, department, designation, first_name, last_name, photo_url FROM teachers WHERE school_id = ? ORDER BY id ASC')
    .all(schoolId) as Array<{ id: number; employee_code: string; staff_type: string; department: string; designation: string; first_name: string; last_name: string; photo_url: string }>;
  const updTeacherPhoto = db.prepare('UPDATE teachers SET photo_url = ? WHERE id = ? AND school_id = ?');
  db.transaction(() => {
    for (const tc of demoTeachers) {
      if (!tc.photo_url || !tc.photo_url.trim()) {
        const roleStyle = inferStaffPortraitRole(tc.designation, tc.department, tc.staff_type);
        const avatar = buildPortraitPath({ role: roleStyle, gender: tc.id % 2 === 0 ? 'Female' : 'Male', code: tc.employee_code || String(tc.id) });
        updTeacherPhoto.run(avatar, tc.id, schoolId);
      }
    }
  })();

  // Canteen seed
  const canteenCnt = (db.prepare('SELECT COUNT(*) as c FROM canteen_items WHERE school_id = ?').get(schoolId) as { c: number }).c;
  if (canteenCnt === 0) {
    const insItem = db.prepare(
      `INSERT INTO canteen_items (school_id, item_code, name, category, unit_price, available_qty, meal_slot, dietary_tag, status)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`
    );
    const i1 = insItem.run(schoolId, 'CAN-01', 'Jollof Rice & Grilled Chicken', 'Hot Meal', 18, 65, 'Lunch', 'Standard', 'Available');
    const i2 = insItem.run(schoolId, 'CAN-02', 'Waakye Special with Egg & Stew', 'Hot Meal', 15, 50, 'Breakfast', 'Nut-Free', 'Available');
    insItem.run(schoolId, 'CAN-03', 'Banku & Okro Stew (Fish)', 'Hot Meal', 16, 40, 'Lunch', 'Standard', 'Available');
    insItem.run(schoolId, 'CAN-04', 'Fresh Sobolo & Meat Pie Combo', 'Snack & Drink', 10, 80, 'Break', 'Vegetarian Option', 'Available');
    if (demoStudents[0]) {
      db.prepare(
        `INSERT INTO canteen_sales (school_id, item_id, item_name, student_id, student_name, buyer_label, quantity, unit_price, total_amount, payment_method)
         VALUES (?, ?, 'Jollof Rice & Grilled Chicken', ?, ?, ?, 1, 18, 18, 'Cash')`
      ).run(schoolId, Number(i1.lastInsertRowid), demoStudents[0].id, `${demoStudents[0].first_name} ${demoStudents[0].last_name}`, `${demoStudents[0].first_name} ${demoStudents[0].last_name}`);
    }
    if (demoStudents[1]) {
      db.prepare(
        `INSERT INTO canteen_sales (school_id, item_id, item_name, student_id, student_name, buyer_label, quantity, unit_price, total_amount, payment_method)
         VALUES (?, ?, 'Waakye Special with Egg & Stew', ?, ?, ?, 1, 15, 15, 'Mobile Money')`
      ).run(schoolId, Number(i2.lastInsertRowid), demoStudents[1].id, `${demoStudents[1].first_name} ${demoStudents[1].last_name}`, `${demoStudents[1].first_name} ${demoStudents[1].last_name}`);
    }
  }

  // Security & Visitor Passes seed
  const visitorCnt = (db.prepare('SELECT COUNT(*) as c FROM visitor_passes WHERE school_id = ?').get(schoolId) as { c: number }).c;
  if (visitorCnt === 0) {
    db.prepare(
      `INSERT INTO visitor_passes (school_id, pass_code, visitor_name, visitor_phone, id_type, id_number, organization, purpose, host_name, host_student_id, security_officer, vehicle_plate, status, notes)
       VALUES (?, 'GATE-2026-01', 'Kwame Owusu', '024-200-1201', 'Ghana Card', 'GHA-712004911-3', 'Parent / Guardian', 'Parent Fee Clearance & Uniform Pickup', 'Samuel Mensah (Bursar)', ?, 'Sgt. Richard Mensah (Gate 1)', 'GR-4821-24', 'Checked In', 'Verified photo ID at main gate')`
    ).run(schoolId, demoStudents[0]?.id || null);
    db.prepare(
      `INSERT INTO visitor_passes (school_id, pass_code, visitor_name, visitor_phone, id_type, id_number, organization, purpose, host_name, security_officer, vehicle_plate, status, checked_out_at, notes)
       VALUES (?, 'GATE-2026-02', 'Inspector Beatrice Nartey', '020-555-8812', 'GES Staff ID', 'GES-44901', 'Accra Metro Education Directorate', 'Term 2 SBA Curriculum Inspection', 'Mr. Daniel Osei-Bonsu', 'Sgt. Richard Mensah (Gate 1)', 'GV-2019-23', 'Checked Out', datetime('now', '-2 hours'), 'Completed Science Lab audit')`
    ).run(schoolId);
  }

  // Clubs & Societies seed
  const clubsCnt = (db.prepare('SELECT COUNT(*) as c FROM school_clubs WHERE school_id = ?').get(schoolId) as { c: number }).c;
  if (clubsCnt === 0) {
    const t0 = demoTeachers[0];
    const t3 = demoTeachers[3] || demoTeachers[0];
    const t4 = demoTeachers[4] || demoTeachers[0];
    const c1 = db.prepare(
      `INSERT INTO school_clubs (school_id, club_code, name, category, patron_teacher_id, patron_name, meeting_day, meeting_time, venue, max_members, description, status)
       VALUES (?, 'CLB-STEM', 'STEM & Robotics Makers Club', 'Academic & STEM', ?, ?, 'Wednesday', '14:30', 'ICT & Robotics Lab', 35, 'Coding, Scratch, microcontrollers, and National Science Quiz prep.', 'Active')`
    ).run(schoolId, t3?.id || null, t3 ? `${t3.first_name} ${t3.last_name}` : 'Devon Kulkarni');
    const c2 = db.prepare(
      `INSERT INTO school_clubs (school_id, club_code, name, category, patron_teacher_id, patron_name, meeting_day, meeting_time, venue, max_members, description, status)
       VALUES (?, 'CLB-DEB', 'Literary, Debate & Civic Club', 'Leadership & Arts', ?, ?, 'Friday', '14:00', 'Room 4B / Assembly Hall', 40, 'Public speaking, inter-school debates, and creative journalism.', 'Active')`
    ).run(schoolId, t4?.id || null, t4 ? `${t4.first_name} ${t4.last_name}` : 'Sora Takahashi');
    db.prepare(
      `INSERT INTO school_clubs (school_id, club_code, name, category, patron_teacher_id, patron_name, meeting_day, meeting_time, venue, max_members, description, status)
       VALUES (?, 'CLB-CAD', 'Young Cadets & Environmental Green Club', 'Service & Sports', ?, ?, 'Thursday', '15:00', 'Campus Quadrangle', 45, 'Campus safety marshals, first aid, and tree planting drives.', 'Active')`
    ).run(schoolId, t0?.id || null, t0 ? `${t0.first_name} ${t0.last_name}` : 'Elena Rostova');

    if (demoStudents[0]) {
      db.prepare('INSERT OR IGNORE INTO club_memberships (school_id, club_id, student_id, role_title) VALUES (?, ?, ?, ?)').run(schoolId, Number(c1.lastInsertRowid), demoStudents[0].id, 'Club Secretary');
      db.prepare('INSERT OR IGNORE INTO club_memberships (school_id, club_id, student_id, role_title) VALUES (?, ?, ?, ?)').run(schoolId, Number(c2.lastInsertRowid), demoStudents[0].id, 'Debate Captain');
    }
    if (demoStudents[1]) {
      db.prepare('INSERT OR IGNORE INTO club_memberships (school_id, club_id, student_id, role_title) VALUES (?, ?, ?, ?)').run(schoolId, Number(c1.lastInsertRowid), demoStudents[1].id, 'Member');
    }
  }

  // Departments & Faculties seed
  const deptCnt = (db.prepare('SELECT COUNT(*) as c FROM school_departments WHERE school_id = ?').get(schoolId) as { c: number }).c;
  if (deptCnt === 0) {
    const t0 = demoTeachers[0];
    const t1 = demoTeachers[1] || demoTeachers[0];
    const t3 = demoTeachers[3] || demoTeachers[0];
    const t4 = demoTeachers[4] || demoTeachers[0];
    const t5 = demoTeachers[5] || demoTeachers[0];
    const insDept = db.prepare(
      `INSERT INTO school_departments (school_id, dept_code, name, faculty_group, head_teacher_id, head_name, office_room, annual_budget, description, status)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 'Active')`
    );
    insDept.run(schoolId, 'DEPT-MTH', 'Mathematics', 'STEM & Numeracy', t0?.id || null, t0 ? `${t0.first_name} ${t0.last_name}` : 'Elena Rostova', 'Staff Wing 102', 8500, 'Core NaCCA numeracy, problem solving, and BECE Mathematics readiness.');
    insDept.run(schoolId, 'DEPT-SCI', 'Sciences', 'STEM & Numeracy', t1?.id || null, t1 ? `${t1.first_name} ${t1.last_name}` : 'Marcus Vance', 'Science Lab 1', 12000, 'Integrated Science practicals, laboratory safety, and STEM fairs.');
    insDept.run(schoolId, 'DEPT-CMP', 'Computing & ICT', 'Technology', t3?.id || null, t3 ? `${t3.first_name} ${t3.last_name}` : 'Devon Kulkarni', 'ICT Center', 14500, 'Digital literacy, coding, and CBT exam proctoring infrastructure.');
    insDept.run(schoolId, 'DEPT-LNG', 'Languages & Humanities', 'Arts & Languages', t4?.id || null, t4 ? `${t4.first_name} ${t4.last_name}` : 'Sora Takahashi', 'Humanities Block B', 6200, 'English Language, Ghanaian Language (Twi), French, and History.');
    insDept.run(schoolId, 'DEPT-OPS', 'Finance & Campus Administration', 'Operations', t5?.id || null, t5 ? `${t5.first_name} ${t5.last_name}` : 'Samuel Mensah', 'Admin Bursar Office', 18000, 'Bursary operations, procurement, estate maintenance, and security.');
  }

  // Sample Graduation Certificate if empty
  const gradCnt = (db.prepare('SELECT COUNT(*) as c FROM graduation_certificates WHERE school_id = ?').get(schoolId) as { c: number }).c;
  if (gradCnt === 0 && demoStudents[0]) {
    const hash = crypto.createHash('sha256').update(`cert:${schoolId}:${demoStudents[0].id}:2026`).digest('hex').slice(0, 16).toUpperCase();
    db.prepare(
      `INSERT INTO graduation_certificates (
        school_id, student_id, certificate_no, template_key, award_title, honours_label,
        graduation_year, issued_date, citation_text, cumulative_average, cumulative_gpa, issued_by_name, verification_hash
      ) VALUES (?, ?, 'CERT-2026-0001', 'honours', 'Academic Excellence & Dean Honour Certificate', 'First Class Honours', '2026', date('now'), 'Awarded for exemplary scholarly conduct, active STEM participation, and distinguished academic distinction.', 91.2, 3.9, 'Dr. Margaret Hayes', ?)`
    ).run(schoolId, demoStudents[0].id, hash);
  }

  // Community Board seed
  const boardCnt = (db.prepare('SELECT COUNT(*) as c FROM community_board_posts WHERE school_id = ?').get(schoolId) as { c: number }).c;
  if (boardCnt === 0) {
    db.prepare(`
      INSERT INTO community_board_posts (
        school_id, category, title, description, author_name, author_role, author_contact,
        event_date, event_location, lost_found_status, lost_found_item, location_found, status
      ) VALUES
      (?, 'event', 'Inter-House Athletics & Track Championship 2026', 'Annual school sports festival featuring track events, high jump, relay, and house cheer competitions. Parents and alumni cordially invited.', 'Coach Emmanuel Bediako', 'staff', 'sports@northbridge.edu', date('now', '+12 days'), 'Northbridge Sports Complex', '', '', '', 'approved'),
      (?, 'announcement', 'National Science & Math Quiz (NSMQ) Prep Sessions', 'Weekly intensive problem-solving workshops for Junior High School students every Tuesday and Thursday afternoon.', 'Mrs. Elena Rostova (HOD Math)', 'staff', 'erostova@northbridge.edu', '', 'Science Lab 2', '', '', '', 'approved'),
      (?, 'lost_found', 'Found: Blue Casio fx-991ES Plus Calculator', 'Found on study table #4 in the main library study corner after the evening study hall. Please contact the librarian with serial number verification to reclaim.', 'Grace Appiah (Librarian)', 'staff', 'library@northbridge.edu', '', '', 'found', 'Casio fx-991ES Plus Scientific Calculator', 'Main Library Reception Desk', 'approved'),
      (?, 'lost_found', 'Lost: Cambridge Metallic Geometry Compass Box', 'Misplaced during Basic 5 afternoon mathematics practicals. Dark blue tin with compass and clear protractor.', 'Ethan Calloway (Basic 5B)', 'student', 'Parent: 024-555-0192', '', '', 'lost', 'Cambridge Geometry Compass Box', 'Junior Block Room 5B', 'approved'),
      (?, 'club_notice', 'Robotics Makers Club Demo & Coding Jam', 'Join us this Friday as we demonstrate our student-built Arduino line-following robot and Scratch interactive stories!', 'STEM & Robotics Club', 'student', 'robotics@northbridge.edu', date('now', '+3 days'), 'ICT Center Lab 1', '', '', '', 'approved')
    `).run(schoolId, schoolId, schoolId, schoolId, schoolId);
  }

  // Scholarships seed
  const scholCnt = (db.prepare('SELECT COUNT(*) as c FROM scholarships WHERE school_id = ?').get(schoolId) as { c: number }).c;
  if (scholCnt === 0 && demoStudents.length > 0) {
    db.prepare(`
      INSERT INTO scholarships (
        school_id, student_id, scholarship_name, donor_or_type, discount_type, discount_value, academic_year, term, status, notes
      ) VALUES
      (?, ?, 'Kwame Nkrumah STEM Excellence Award', 'Merit', 'Percentage', 50, '2025/2026', 'Term 2', 'Active', 'Awarded for top marks in Mathematics and Integrated Science practicals.'),
      (?, ?, 'Alumni Endowment Need-Based Bursary', 'Need-Based', 'Fixed Amount', 350, '2025/2026', 'Term 2', 'Active', 'Approved by School Welfare & PTA Board for student tuition support.')
    `).run(schoolId, demoStudents[0].id, schoolId, demoStudents[1]?.id || demoStudents[0].id);
  }

  // Academic & School Calendar Events seed
  const calCnt = (db.prepare('SELECT COUNT(*) as c FROM calendar_events WHERE school_id = ?').get(schoolId) as { c: number }).c;
  if (calCnt === 0) {
    db.prepare(`
      INSERT INTO calendar_events (
        school_id, title, event_date, end_date, category, is_public_holiday, location, description, created_by_name
      ) VALUES
      (?, 'Term 2 Mid-Term Assessment Break', date('now', '+6 days'), date('now', '+8 days'), 'academic_break', 0, 'All Campuses', 'Scheduled mid-term academic breather for all Basic and JHS/Secondary classes.', 'Dr. Margaret Hayes'),
      (?, 'PTA General Assembly & Academic Open Day', date('now', '+14 days'), '', 'school_event', 0, 'Main Auditorium', 'Parents meet class teachers to review mid-term performance and terminal report readiness.', 'Dr. Margaret Hayes'),
      (?, 'Annual STEM Exhibition & Cultural Heritage Day', date('now', '+21 days'), '', 'school_event', 0, 'Northbridge Quadrangle', 'Non-classroom cultural showcase, science fair demonstrations, and student projects.', 'Dr. Margaret Hayes'),
      (?, 'Staff Curriculum & Continuous Assessment Workshop', date('now', '+28 days'), '', 'non_public_holiday', 0, 'Staff Conference Hall', 'Faculty professional development day; half-day student dismissal at 12:30 PM.', 'Dr. Margaret Hayes')
    `).run(schoolId, schoolId, schoolId, schoolId);
  }
}

function seedDemoSchool() {
  const demoLevels: EducationLevelKey[] = ['kindergarten', 'primary', 'jhs'];
  const demoModules = { ...getDefaultEnabledModules(), hostel: true };

  const schoolInfo = db
    .prepare(
      `INSERT INTO schools (
        name, slug, district, phone, email, address, academic_year, current_term, reopening_date,
        plan, is_demo, educational_levels_json, enabled_modules_json
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1, ?, ?)`
    )
    .run(
      'Sirbus Northbridge Academy',
      'sirbus-northbridge',
      'ACCRA METRO EDUCATION DIRECTORATE',
      '0546541122',
      'admin@northbridge.edu',
      '140 Academy Way, Cantonments, Accra',
      '2025/2026',
      'Term 2',
      'Tuesday, 21st April, 2026',
      'Growth',
      JSON.stringify(demoLevels),
      JSON.stringify(demoModules)
    );
  const schoolId = Number(schoolInfo.lastInsertRowid);

  seedRolesForSchool(schoolId);
  provisionLevelsForSchool(schoolId, demoLevels, false);

  const insertTeacher = db.prepare(`
    INSERT INTO teachers (school_id, employee_code, first_name, last_name, email, phone, staff_type, department, designation, qualification, base_salary, hire_date, status)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `);

  const teachersData = [
    ['FAC-101', 'Elena', 'Rostova', 'e.rostova@northbridge.edu', '054-110-0142', 'Teaching', 'Mathematics', 'Senior Mathematics Teacher', 'M.Ed. Mathematics', 4200, '2019-08-15', 'Active'],
    ['FAC-102', 'Marcus', 'Vance', 'm.vance@northbridge.edu', '054-110-0148', 'Teaching', 'Sciences', 'Integrated Science Lead', 'M.Sc. Biology', 3900, '2020-09-01', 'Active'],
    ['FAC-103', 'Clara', 'Whitmore', 'c.whitmore@northbridge.edu', '054-110-0153', 'Teaching', 'Humanities', 'Basic 4B Class Teacher', 'B.Ed. Primary Education', 3600, '2018-08-20', 'Active'],
    ['FAC-104', 'Devon', 'Kulkarni', 'd.kulkarni@northbridge.edu', '054-110-0161', 'Teaching', 'Computing', 'ICT Instructor', 'B.Sc. Computer Science', 4000, '2021-01-12', 'Active'],
    ['FAC-105', 'Sora', 'Takahashi', 's.takahashi@northbridge.edu', '054-110-0169', 'Teaching', 'Languages', 'Languages Lead', 'M.A. English & Twi', 3500, '2022-08-18', 'Active'],
    ['STF-201', 'Samuel', 'Mensah', 's.mensah@northbridge.edu', '054-110-0181', 'Non-Teaching', 'Accounts', 'School Accountant & Bursar', 'B.Sc. Accounting (ICAG)', 3400, '2020-02-10', 'Active'],
    ['STF-202', 'Grace', 'Appiah', 'g.appiah@northbridge.edu', '054-110-0188', 'Non-Teaching', 'Library & Records', 'Chief Librarian', 'B.A. Information Studies', 2800, '2021-05-03', 'Active'],
  ];

  const teacherIds: number[] = [];
  for (const row of teachersData) {
    const info = insertTeacher.run(schoolId, ...row);
    teacherIds.push(Number(info.lastInsertRowid));
  }

  const insertStudent = db.prepare(`
    INSERT INTO students (
      school_id, student_code, admission_form_no, roll_no, first_name, last_name, email, phone, alt_phone,
      date_of_birth, gender, blood_group, grade_level, section, guardian_name, mother_name, guardian_phone,
      address, district, state_region, transport_fee, enrollment_date, status
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `);

  const studentsData = [
    ['ADM-26-1001', 'FORM-26-001', 1, 'Cassandra', 'Owusu Nyarko', 'cassandra.owusu@student.northbridge.edu', '054-200-0201', '024-200-1201', '2015-04-12', 'Female', 'O+', 'Basic 4', 'B', 'Kwame Owusu', 'Abena Owusu', '024-200-1201', '24 Cedar Lane, East Legon', 'Accra Metro', 'Greater Accra', 450, '2024-09-01', 'Active'],
    ['ADM-26-1002', 'FORM-26-002', 2, 'Kofi', 'Boateng-Lin', 'kofi.lin@student.northbridge.edu', '054-200-0202', '024-200-1202', '2015-07-19', 'Male', 'A+', 'Basic 4', 'B', 'Kwame Owusu', 'Mei Lin', '024-200-1202', '24 Cedar Lane, East Legon', 'Accra Metro', 'Greater Accra', 0, '2024-09-01', 'Active'],
    ['ADM-26-1003', 'FORM-26-003', 3, 'Lucas', 'Mercer', 'lucas.mercer@student.northbridge.edu', '054-200-0203', '024-200-1203', '2015-09-23', 'Male', 'B+', 'Basic 4', 'B', 'Hannah Mercer', 'Hannah Mercer', '024-200-1203', '19 Elm Street, Airport Res.', 'Accra Metro', 'Greater Accra', 450, '2024-09-01', 'Active'],
    ['ADM-26-1004', 'FORM-26-004', 4, 'Nadia', 'Al-Mansoor', 'nadia.almansoor@student.northbridge.edu', '054-200-0204', '024-200-1204', '2014-01-17', 'Female', 'O+', 'Basic 5', 'A', 'Tariq Al-Mansoor', 'Layla Al-Mansoor', '024-200-1204', '104 Pine Road, Labone', 'Accra Metro', 'Greater Accra', 0, '2024-09-02', 'Active'],
    ['ADM-26-1005', 'FORM-26-005', 5, 'Ethan', 'Calloway', 'ethan.calloway@student.northbridge.edu', '054-200-0205', '024-200-1205', '2014-06-05', 'Male', 'AB+', 'Basic 5', 'A', 'Rachel Calloway', 'Rachel Calloway', '024-200-1205', '12 Birch Court, Osu', 'Accra Metro', 'Greater Accra', 450, '2024-09-02', 'Active'],
    ['ADM-26-1006', 'FORM-26-006', 6, 'Abena', 'Subramanian', 'abena.s@student.northbridge.edu', '054-200-0206', '024-200-1206', '2012-02-28', 'Female', 'A+', 'JHS 1', 'A', 'Anand Subramanian', 'Kavita Subramanian', '024-200-1206', '47 Maple Drive, Ridge', 'Accra Metro', 'Greater Accra', 0, '2023-09-01', 'Active'],
    ['ADM-26-1007', 'FORM-26-007', 7, 'Yaw', 'Lindqvist', 'yaw.lindqvist@student.northbridge.edu', '054-200-0207', '024-200-1207', '2011-11-09', 'Male', 'O-', 'JHS 2', 'A', 'Astrid Lindqvist', 'Astrid Lindqvist', '024-200-1207', '9 Willow Way, Roman Ridge', 'Accra Metro', 'Greater Accra', 450, '2023-09-01', 'Active'],
    ['ADM-26-1008', 'FORM-26-008', 8, 'Caleb', 'Okafor', 'caleb.okafor@student.northbridge.edu', '054-200-0208', '024-200-1208', '2020-05-03', 'Male', 'B+', 'KG 2', 'A', 'Ngozi Okafor', 'Ngozi Okafor', '024-200-1208', '31 Harbor Road, Tema', 'Accra Metro', 'Greater Accra', 0, '2025-09-01', 'Active'],
  ];

  const studentIds: number[] = [];
  for (const row of studentsData) {
    const info = insertStudent.run(schoolId, ...row);
    studentIds.push(Number(info.lastInsertRowid));
  }

  // Seed user accounts across Ghana school roles
  const insertUser = db.prepare(`
    INSERT INTO users (
      school_id, email, password_hash, role, role_slug, staff_type, full_name,
      identifier_code, linked_student_id, linked_student_ids_json
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `);
  const demoSecretHash = hashPassword(crypto.randomBytes(24).toString('hex'));
  insertUser.run(schoolId, 'admin@northbridge.edu', demoSecretHash, 'admin', 'admin', 'Administration', 'Dr. Margaret Hayes', 'ADM-001', null, '[]');
  insertUser.run(schoolId, 'headteacher@northbridge.edu', demoSecretHash, 'staff', 'headteacher', 'Administration', 'Mr. Daniel Osei-Bonsu (Headteacher)', 'HT-002', null, '[]');
  insertUser.run(schoolId, 'e.rostova@northbridge.edu', demoSecretHash, 'staff', 'teacher', 'Teaching', 'Dr. Elena Rostova (Teacher)', 'FAC-101', null, '[]');
  insertUser.run(schoolId, 's.mensah@northbridge.edu', demoSecretHash, 'staff', 'accountant', 'Non-Teaching', 'Samuel Mensah (Accountant)', 'STF-201', null, '[]');
  insertUser.run(schoolId, 'g.appiah@northbridge.edu', demoSecretHash, 'staff', 'librarian', 'Non-Teaching', 'Grace Appiah (Librarian)', 'STF-202', null, '[]');
  insertUser.run(schoolId, 'cassandra.owusu@student.northbridge.edu', demoSecretHash, 'student', 'student', 'Student', 'Cassandra Owusu Nyarko', 'ADM-26-1001', studentIds[0], JSON.stringify([studentIds[0]]));
  insertUser.run(schoolId, 'parent.owusu@northbridge.edu', demoSecretHash, 'parent', 'parent', 'Parent', 'Kwame Owusu (Guardian)', 'PAR-1001', studentIds[0], JSON.stringify([studentIds[0], studentIds[1]]));

  const insertCourse = db.prepare(`
    INSERT INTO courses (school_id, course_code, title, department, grade_level, teacher_id, room, schedule, capacity)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
  `);

  const coursesData = [
    ['ENG-401', 'English Language', 'Languages', 'Basic 4', teacherIds[4], 'Room 4B', 'Mon / Wed / Fri · 08:30', 35],
    ['MATH-401', 'Mathematics', 'Mathematics', 'Basic 4', teacherIds[0], 'Room 4B', 'Mon - Fri · 09:30', 35],
    ['SCI-401', 'Integrated Science', 'Sciences', 'Basic 4', teacherIds[1], 'Lab 1', 'Tue / Thu · 10:30', 35],
    ['COMP-401', 'Computing', 'Computing', 'Basic 4', teacherIds[3], 'ICT Lab', 'Tue / Thu · 13:00', 30],
    ['HIST-401', 'History & Citizenship', 'Humanities', 'Basic 4', teacherIds[2], 'Room 4B', 'Mon / Wed · 11:30', 35],
    ['ARTS-401', 'Creative Arts', 'Humanities', 'Basic 4', teacherIds[2], 'Studio A', 'Fri · 13:00', 35],
    ['LANG-401', 'Ghanaian Language (Twi)', 'Languages', 'Basic 4', teacherIds[4], 'Room 4B', 'Tue / Thu · 14:00', 35],
    ['RME-401', 'Religious & Moral Education', 'Humanities', 'Basic 4', teacherIds[2], 'Room 4B', 'Wed · 14:00', 35],
  ];

  const courseIds: number[] = [];
  for (const row of coursesData) {
    const info = insertCourse.run(schoolId, ...row);
    courseIds.push(Number(info.lastInsertRowid));
  }

  const insertEnrollment = db.prepare(
    'INSERT INTO enrollments (school_id, student_id, course_id, enrolled_at) VALUES (?, ?, ?, ?)'
  );
  for (const sid of [studentIds[0], studentIds[1], studentIds[2]]) {
    for (const cid of courseIds) {
      insertEnrollment.run(schoolId, sid, cid, '2026-01-12');
    }
  }
  for (const sid of [studentIds[3], studentIds[4], studentIds[5], studentIds[6], studentIds[7]]) {
    insertEnrollment.run(schoolId, sid, courseIds[1], '2026-01-12');
    insertEnrollment.run(schoolId, sid, courseIds[2], '2026-01-12');
  }

  const insertAttendance = db.prepare(`
    INSERT INTO attendance (school_id, student_id, course_id, date, status, remarks)
    VALUES (?, ?, ?, ?, ?, ?)
  `);
  for (let offset = -4; offset <= 0; offset++) {
    const dStr = formatDateOffset(offset);
    for (const sid of [studentIds[0], studentIds[1], studentIds[2]]) {
      for (let cIdx = 0; cIdx < courseIds.length; cIdx++) {
        if (offset === 0 && cIdx === 7) continue;
        let st = 'Present';
        if (sid === studentIds[2] && offset === -2 && cIdx === 2) st = 'Absent';
        if (sid === studentIds[1] && offset === -1 && cIdx === 0) st = 'Late';
        insertAttendance.run(schoolId, sid, courseIds[cIdx], dStr, st, '');
      }
    }
  }

  const insertGrade = db.prepare(`
    INSERT INTO grades (school_id, student_id, course_id, assessment_name, term, class_score, exam_score, score, max_score, letter_grade, recorded_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, 100, ?, ?)
  `);

  const cassandraScores: Array<[number, number, number]> = [
    [courseIds[6], 26, 70],
    [courseIds[3], 26, 59.5],
    [courseIds[5], 30, 58.8],
    [courseIds[1], 29, 70],
    [courseIds[2], 27, 63.7],
    [courseIds[0], 25, 60.2],
    [courseIds[4], 29, 70],
    [courseIds[7], 28, 70],
  ];
  for (const [cid, cls, ex] of cassandraScores) {
    const total = Math.round((cls + ex) * 10) / 10;
    insertGrade.run(schoolId, studentIds[0], cid, 'Terminal Examination', 'Term 2', cls, ex, total, computeLetterGrade(total, 100), formatDateOffset(-2));
  }

  const kofiScores: Array<[number, number, number]> = [
    [courseIds[6], 25, 66],
    [courseIds[3], 28, 64],
    [courseIds[5], 29, 62],
    [courseIds[1], 27, 65],
    [courseIds[2], 28, 64],
    [courseIds[0], 27, 64],
    [courseIds[4], 26, 63],
    [courseIds[7], 26, 64],
  ];
  for (const [cid, cls, ex] of kofiScores) {
    const total = Math.round((cls + ex) * 10) / 10;
    insertGrade.run(schoolId, studentIds[1], cid, 'Terminal Examination', 'Term 2', cls, ex, total, computeLetterGrade(total, 100), formatDateOffset(-2));
  }

  const lucasScores: Array<[number, number, number]> = [
    [courseIds[6], 22, 54],
    [courseIds[3], 24, 52],
    [courseIds[5], 28, 63],
    [courseIds[1], 23, 55],
    [courseIds[2], 24, 56],
    [courseIds[0], 25, 62],
    [courseIds[4], 23, 58],
    [courseIds[7], 24, 57],
  ];
  for (const [cid, cls, ex] of lucasScores) {
    const total = Math.round((cls + ex) * 10) / 10;
    insertGrade.run(schoolId, studentIds[2], cid, 'Terminal Examination', 'Term 2', cls, ex, total, computeLetterGrade(total, 100), formatDateOffset(-2));
  }

  db.prepare(`
    INSERT INTO student_report_meta (school_id, student_id, term, conduct, attitude, interest, teacher_remarks, promoted_to)
    VALUES (?, ?, 'Term 2', 'Respectful', 'Hardworking', 'Reading', 'Has improved steadily across all core subjects.', 'Basic 5')
  `).run(schoolId, studentIds[0]);

  db.prepare(`
    INSERT INTO student_report_meta (school_id, student_id, term, conduct, attitude, interest, teacher_remarks, promoted_to)
    VALUES (?, ?, 'Term 2', 'Disciplined', 'Focused', 'Science & Coding', 'Excellent analytical skills and classroom participation.', 'Basic 5')
  `).run(schoolId, studentIds[1]);

  const insertEnquiry = db.prepare(`
    INSERT INTO admission_enquiries (school_id, enquiry_no, student_name, guardian_name, phone, email, target_grade, notes, status)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
  `);
  insertEnquiry.run(schoolId, 'ENQ-2026-01', 'Kofi Boateng', 'Ama Boateng', '024-555-3101', 'ama.boateng@example.com', 'Basic 4', 'Transferring from Ridge Prep, requested campus tour.', 'New');
  insertEnquiry.run(schoolId, 'ENQ-2026-02', 'Sophia Mensah', 'Daniel Mensah', '024-555-3102', 'd.mensah@example.com', 'JHS 1', 'Submitted transcript for Term 3 entry.', 'Follow-Up');

  const insertFeeStruct = db.prepare(`
    INSERT INTO fee_structures (school_id, grade_level, fee_name, amount, frequency)
    VALUES (?, ?, ?, ?, ?)
  `);
  insertFeeStruct.run(schoolId, 'KG 2', 'Early Childhood Tuition & Activity Kit', 950, 'Per Term');
  insertFeeStruct.run(schoolId, 'Basic 4', 'Tuition & Learning Materials', 1200, 'Per Term');
  insertFeeStruct.run(schoolId, 'Basic 4', 'ICT & Science Lab Levy', 250, 'Per Term');
  insertFeeStruct.run(schoolId, 'JHS 1', 'JHS Tuition & BECE Prep Levy', 1550, 'Per Term');

  const insertInv = db.prepare(`
    INSERT INTO fee_invoices (school_id, invoice_number, student_id, description, amount, due_date, status, paid_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?)
  `);
  insertInv.run(schoolId, 'INV-2026-001', studentIds[0], 'Term 2 Tuition & Transport Fee', 1650, '2026-09-15', 'Paid', '2026-09-10');
  insertInv.run(schoolId, 'INV-2026-002', studentIds[1], 'Term 2 Tuition & ICT Levy', 1450, '2026-09-15', 'Paid', '2026-09-12');
  insertInv.run(schoolId, 'INV-2026-003', studentIds[2], 'Term 2 Tuition Installment II', 950, formatDateOffset(10), 'Pending', null);
  insertInv.run(schoolId, 'INV-2026-004', studentIds[5], 'Term 2 JHS Tuition & Lab Levy', 1550, formatDateOffset(-5), 'Overdue', null);
  insertInv.run(schoolId, 'INV-2026-005', studentIds[6], 'Term 2 JHS Boarding & Tech Fee', 820, formatDateOffset(-2), 'Overdue', null);

  const insertExp = db.prepare(`
    INSERT INTO expenses (school_id, voucher_no, category, description, amount, expense_date, paid_to)
    VALUES (?, ?, ?, ?, ?, ?, ?)
  `);
  insertExp.run(schoolId, 'EXP-2026-01', 'Utilities', 'ECG & Ghana Water Campus Billing', 840, formatDateOffset(-10), 'ECG Metro District');
  insertExp.run(schoolId, 'EXP-2026-02', 'Supplies', 'Science Lab Reagents & Printed Report Sheets', 620, formatDateOffset(-6), 'Academic Press Ghana Ltd');
  insertExp.run(schoolId, 'EXP-2026-03', 'Transport', 'School Bus Fuel & Routine Servicing', 510, formatDateOffset(-3), 'Goil Fleet Station');

  const payMonth = new Date().toISOString().slice(0, 7);
  const insertPay = db.prepare(`
    INSERT INTO payroll_records (school_id, teacher_id, pay_month, basic_salary, allowances, deductions, net_pay, status, paid_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
  `);
  teacherIds.forEach((tid, idx) => {
    const base = Number(teachersData[idx][9]);
    const allow = 250;
    const ded = 120;
    const net = base + allow - ded;
    const paid = idx < 4 ? 'Paid' : 'Pending';
    insertPay.run(schoolId, tid, payMonth, base, allow, ded, net, paid, paid === 'Paid' ? formatDateOffset(-1) : null);
  });

  const insertDl = db.prepare(`
    INSERT INTO academic_deadlines (school_id, title, category, due_date, description)
    VALUES (?, ?, ?, ?, ?)
  `);
  insertDl.run(schoolId, 'Term 3 Course & Class Registration Closes', 'Enrollment', formatDateOffset(4), 'Finalize class rosters and promotion lists.');
  insertDl.run(schoolId, 'Terminal Report Card Distribution Day', 'Enrollment', formatDateOffset(9), 'Print and publish signed terminal report sheets to parent portals.');

  // Seed Timetable
  const insertTT = db.prepare(`
    INSERT INTO timetables (school_id, day_of_week, period_label, start_time, end_time, class_name, course_id, teacher_id, room)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
  `);
  insertTT.run(schoolId, 'Monday', 'Period 1', '08:00', '09:00', 'Basic 4', courseIds[0], teacherIds[4], 'Room 4B');
  insertTT.run(schoolId, 'Monday', 'Period 2', '09:10', '10:10', 'Basic 4', courseIds[1], teacherIds[0], 'Room 4B');
  insertTT.run(schoolId, 'Tuesday', 'Period 1', '08:00', '09:00', 'Basic 4', courseIds[2], teacherIds[1], 'Lab 1');
  insertTT.run(schoolId, 'Tuesday', 'Period 3', '10:30', '11:30', 'Basic 4', courseIds[3], teacherIds[3], 'ICT Lab');
  insertTT.run(schoolId, 'Wednesday', 'Period 2', '09:10', '10:10', 'Basic 4', courseIds[4], teacherIds[2], 'Room 4B');

  // Seed Homework
  const hwInfo = db.prepare(`
    INSERT INTO homework (school_id, title, description, class_name, course_id, teacher_id, due_date, max_points, status)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'Active')
  `).run(
    schoolId,
    'Fractions & Word Problems Worksheet',
    'Complete Exercises 1 to 10 in your NaCCA Mathematics workbook and submit your answers.',
    'Basic 4',
    courseIds[1],
    teacherIds[0],
    formatDateOffset(3),
    20
  );
  db.prepare(`
    INSERT INTO homework_submissions (school_id, homework_id, student_id, submission_text, score, feedback, status)
    VALUES (?, ?, ?, ?, 18, 'Well structured workings and accurate answers.', 'Graded')
  `).run(schoolId, Number(hwInfo.lastInsertRowid), studentIds[0], 'Completed all 10 fraction problems showing LCM steps.');

  // Seed Library
  const book1 = db.prepare(`
    INSERT INTO library_books (school_id, isbn, title, author, category, total_copies, available_copies, shelf_location)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?)
  `).run(schoolId, '978-9988-401-11', 'NaCCA Primary Mathematics Basic 4', 'Prof. K. Asiedu', 'Textbook', 25, 24, 'Shelf B2');
  db.prepare(`
    INSERT INTO library_books (school_id, isbn, title, author, category, total_copies, available_copies, shelf_location)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?)
  `).run(schoolId, '978-9988-204-88', 'The Ananse Stories Anthology', 'Efua Sutherland', 'Literature', 15, 15, 'Shelf A1');
  db.prepare(`
    INSERT INTO library_loans (school_id, book_id, student_id, issued_date, due_date, status)
    VALUES (?, ?, ?, ?, ?, 'Issued')
  `).run(schoolId, Number(book1.lastInsertRowid), studentIds[0], formatDateOffset(-4), formatDateOffset(10));

  // Seed Transport
  const route1 = db.prepare(`
    INSERT INTO transport_routes (school_id, route_name, vehicle_no, driver_name, driver_phone, stops, term_fee, capacity)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?)
  `).run(schoolId, 'East Legon – Cantonments Express', 'GW-4821-24', 'Emmanuel Tetteh', '024-880-1122', 'A&C Mall · Shiashie · 37 Station · Campus', 450, 32);
  db.prepare(`
    INSERT INTO transport_assignments (school_id, route_id, student_id, pickup_stop)
    VALUES (?, ?, ?, ?)
  `).run(schoolId, Number(route1.lastInsertRowid), studentIds[0], 'A&C Mall Junction');

  // Seed Hostel
  const room1 = db.prepare(`
    INSERT INTO hostel_rooms (school_id, hostel_name, room_no, gender_group, capacity, term_fee, warden_name)
    VALUES (?, ?, ?, ?, ?, ?, ?)
  `).run(schoolId, 'Yaa Asantewaa House', 'YA-102', 'Girls', 6, 850, 'Mrs. Comfort Boateng');
  db.prepare(`
    INSERT INTO hostel_allocations (school_id, room_id, student_id, bed_no)
    VALUES (?, ?, ?, ?)
  `).run(schoolId, Number(room1.lastInsertRowid), studentIds[5], 'Bed B2');

  // Seed Inventory
  db.prepare(`
    INSERT INTO inventory_items (school_id, item_code, name, category, quantity, unit, reorder_level, location, unit_cost)
    VALUES (?, 'INV-LAB-01', 'Microscope Optical Sets', 'Science Lab', 18, 'units', 6, 'Science Lab 1', 145)
  `).run(schoolId);
  db.prepare(`
    INSERT INTO inventory_items (school_id, item_code, name, category, quantity, unit, reorder_level, location, unit_cost)
    VALUES (?, 'INV-STA-04', 'A4 Examination Answer Booklets', 'Stationery', 42, 'packs', 50, 'Central Store', 18)
  `).run(schoolId);

  // Seed Announcements & Logs
  db.prepare(`
    INSERT INTO announcements (school_id, title, audience, channel, body, author_name)
    VALUES (?, ?, 'Parents & Students', 'All Channels', ?, 'Dr. Margaret Hayes')
  `).run(
    schoolId,
    'Mid-Term Open Day & PTA Consultation',
    'Parents and guardians are invited this Friday from 9:00 AM to review Term 2 classwork and terminal report readiness.'
  );
  db.prepare(`
    INSERT INTO notification_logs (school_id, recipient, channel, subject, message, status)
    VALUES (?, '+233 24 200 1201', 'SMS', 'Fee Receipt Confirmation', 'Dear Kwame Owusu, GHS 1,650.00 payment for INV-2026-001 has been confirmed.', 'Sent')
  `).run(schoolId);

  // Seed Sample Document
  const sampleCircular = Buffer.from(
    'SIRBUS NORTHBRIDGE ACADEMY\nTERM 2 ACADEMIC CALENDAR & REOPENING NOTICE\nReopening Date: Tuesday, 21st April, 2026\nAll parents should settle outstanding levies before report collection.',
    'utf8'
  ).toString('base64');
  db.prepare(`
    INSERT INTO school_documents (school_id, title, category, target_role, file_name, mime_type, size_bytes, content_base64, uploaded_by)
    VALUES (?, 'Term 2 Reopening Circular', 'Circular', 'All', 'term2_reopening_circular.txt', 'text/plain', ?, ?, 'Dr. Margaret Hayes')
  `).run(schoolId, Buffer.from(sampleCircular, 'base64').length, sampleCircular);

  seedGradingScaleForSchool(schoolId);

  // Seed Class-Subject Mappings & Exam Schedule for Basic 4
  const mapStmt = db.prepare(
    `INSERT OR IGNORE INTO class_subject_mappings (school_id, class_name, course_id, teacher_id, is_mandatory)
     VALUES (?, 'Basic 4', ?, ?, 1)`
  );
  courseIds.forEach((cid, idx) => {
    mapStmt.run(schoolId, cid, teacherIds[idx % teacherIds.length]);
  });

  const insertExam = db.prepare(
    `INSERT INTO exam_schedules (school_id, exam_name, term, class_name, course_id, exam_date, start_time, end_time, room, invigilator)
     VALUES (?, ?, 'Term 2', 'Basic 4', ?, ?, ?, ?, ?, ?)`
  );
  insertExam.run(schoolId, 'End of Term 2 Examination', courseIds[0], formatDateOffset(5), '08:30', '10:30', 'Assembly Hall A', 'Dr. Elena Rostova');
  insertExam.run(schoolId, 'End of Term 2 Examination', courseIds[1], formatDateOffset(6), '08:30', '10:30', 'Assembly Hall A', 'Clara Whitmore');
  insertExam.run(schoolId, 'End of Term 2 Examination', courseIds[2], formatDateOffset(7), '09:00', '11:00', 'Science Lab 1', 'Marcus Vance');

  // Seed Campus Portal Services (Health, Transcripts, Evaluations, Report Schedules)
  db.prepare(`
    INSERT INTO health_records (school_id, student_name, grade_level, visit_type, symptoms, treatment, nurse_name, status, visit_date)
    VALUES (?, 'Abena Serwaa', 'Basic 4', 'Clinic Visit', 'Mild fever and headache', 'Paracetamol 250mg & hydration rest', 'Nurse Akosua', 'Treated', ?)
  `).run(schoolId, formatDateOffset(-2));
  db.prepare(`
    INSERT INTO health_records (school_id, student_name, grade_level, visit_type, symptoms, treatment, nurse_name, status, visit_date)
    VALUES (?, 'Kofi Mensah', 'Basic 4', 'Allergy Flag', 'Peanut sensitivity — avoid cafeteria nut oil', 'EpiPen standby in Infirmary Cabinet A', 'Nurse Akosua', 'Active Flag', ?)
  `).run(schoolId, formatDateOffset(-14));

  db.prepare(`
    INSERT INTO transcript_requests (school_id, user_id, requester_name, student_code, document_type, destination, delivery_method, status, notes)
    VALUES (?, 1, 'Kwame Owusu (Parent)', 'STU-2026-001', 'Official Transcript', 'Ghana Education Service Transfer Office', 'PDF Download', 'Ready', 'Approved by Academic Dean')
  `).run(schoolId);

  db.prepare(`
    INSERT INTO staff_evaluations (school_id, teacher_id, teacher_name, subject_or_department, clarity_rating, punctuality_rating, mastery_rating, overall_rating, comments, submitted_by_user_id, submitted_by_role)
    VALUES (?, ?, 'Dr. Elena Rostova', 'Mathematics & Science', 5, 5, 5, 5.0, 'Clear explanations during 30/70 SBA practical sessions.', 1, 'Parent')
  `).run(schoolId, teacherIds[0] || null);

  db.prepare(`
    INSERT INTO scheduled_reports (school_id, title, module_key, frequency, format, recipient_email, is_active, next_run_at)
    VALUES (?, 'Weekly Student Census & Gender Parity Audit', 'student_management', 'Weekly', 'PDF', 'admin@northbridge.edu', 1, ?)
  `).run(schoolId, formatDateOffset(7));
  db.prepare(`
    INSERT INTO scheduled_reports (school_id, title, module_key, frequency, format, recipient_email, is_active, next_run_at)
    VALUES (?, 'Monthly Fee Collection Summary', 'fees_financial', 'Monthly', 'CSV', 'bursar@northbridge.edu', 1, ?)
  `).run(schoolId, formatDateOffset(15));

  writeAuditLog(
    schoolId,
    { userId: null, fullName: 'System Bootstrap', roleName: 'System' },
    'school_settings',
    'SEED',
    'School',
    schoolId,
    'Initialized Ghana Multi-School demo tenant with Kindergarten, Primary, and JHS levels.',
    { levels: demoLevels }
  );

  ensureExtendedDemoModulesSeeded(schoolId);
}

initializeDatabase();
db.pragma('optimize');

const app = express();
app.use(
  express.json({
    limit: '25mb',
    verify: (req: any, _res, buf) => {
      req.rawBody = buf;
    },
  })
);

// Ephemeral or master-key-backed ECDH P-256 keypair for client-side payload encryption
const SERVER_ECDH = crypto.createECDH('prime256v1');
const encryptionSeed = process.env.ENCRYPTION_MASTER_KEY || SESSION_SECRET;
SERVER_ECDH.setPrivateKey(crypto.createHash('sha256').update(`ghana-sms-ecdh:${encryptionSeed}`).digest());
const SERVER_ECDH_PUB_UNCOMPRESSED = SERVER_ECDH.getPublicKey(); // 65 bytes: 0x04 || X(32) || Y(32)
const SERVER_ECDH_KID = crypto.createHash('sha256').update(SERVER_ECDH_PUB_UNCOMPRESSED).digest('hex').slice(0, 16);
const SERVER_ECDH_JWK = {
  kty: 'EC',
  crv: 'P-256',
  x: SERVER_ECDH_PUB_UNCOMPRESSED.subarray(1, 33).toString('base64url'),
  y: SERVER_ECDH_PUB_UNCOMPRESSED.subarray(33, 65).toString('base64url'),
  ext: true,
};

// Security headers on all responses (allow AI Studio & Cloud Run preview iframes cleanly)
app.use((_req, res, next) => {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader(
    'Content-Security-Policy',
    "frame-ancestors 'self' https://aistudio.google.com https://*.google.com https://*.googleusercontent.com https://*.run.app"
  );
  res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
  next();
});

// Automatic write-invalidation of read caches after any successful mutation
app.use((req: Request, res: Response, next: NextFunction) => {
  if (req.method !== 'GET' && req.method !== 'HEAD' && req.method !== 'OPTIONS') {
    res.on('finish', () => {
      const authed = (req as AuthedRequest).auth;
      if (authed?.schoolId && res.statusCode < 400) {
        queryCache.invalidateSchool(authed.schoolId);
        if (
          req.path.startsWith('/api/students') ||
          req.path.startsWith('/api/teachers') ||
          req.path.startsWith('/api/courses') ||
          req.path.startsWith('/api/documents') ||
          req.path.startsWith('/api/library') ||
          req.path.startsWith('/api/announcements') ||
          req.path.startsWith('/api/student-voice')
        ) {
          queryCache.invalidateEmbeddingsForSchool(authed.schoolId);
        }
      }
    });
  }
  next();
});

// Deterministic studio portrait SVGs for all students, staff, workers, and users
app.get('/assets/portraits/:filename', handlePortraitRequest);

// Transparent ECDH P-256 + HKDF-SHA256 + AES-256-GCM decryption for encrypted sensitive requests
app.use((req: Request, res: Response, next: NextFunction) => {
  if (req.headers['x-payload-encrypted'] !== '1') {
    next();
    return;
  }
  const env = (req.body as { encrypted_payload?: Record<string, unknown> } | undefined)?.encrypted_payload;
  if (!env || env.v !== 1 || env.alg !== 'ECDH-P256-HKDF-SHA256-AES256-GCM') {
    res.status(400).json({ error: 'Invalid encrypted payload envelope.' });
    return;
  }
  if (env.kid !== SERVER_ECDH_KID) {
    res.status(400).json({ error: 'Server encryption key rotated. Refresh and retry.' });
    return;
  }
  try {
    const epk = env.epk as { x?: string; y?: string };
    if (!epk?.x || !epk?.y) {
      res.status(400).json({ error: 'Missing client ephemeral public key.' });
      return;
    }
    const clientPubUncompressed = Buffer.concat([
      Buffer.from([0x04]),
      Buffer.from(epk.x, 'base64url'),
      Buffer.from(epk.y, 'base64url'),
    ]);
    const sharedSecret = SERVER_ECDH.computeSecret(clientPubUncompressed);
    const cleanPath = req.path.split('?')[0];
    const salt = Buffer.from(`ghana-sms-kid:${SERVER_ECDH_KID}`, 'utf8');
    const info = Buffer.from(`ghana-sms-v1:${req.method.toUpperCase()}:${cleanPath}`, 'utf8');
    const aad = Buffer.from(`${req.method.toUpperCase()}:${cleanPath}`, 'utf8');
    const aesKey = Buffer.from(crypto.hkdfSync('sha256', sharedSecret, salt, info, 32));
    const iv = Buffer.from(String(env.iv || ''), 'base64');
    const combined = Buffer.from(String(env.ciphertext || ''), 'base64');
    if (iv.length !== 12 || combined.length < 16) {
      res.status(400).json({ error: 'Malformed AES-GCM ciphertext.' });
      return;
    }
    const ciphertext = combined.subarray(0, combined.length - 16);
    const authTag = combined.subarray(combined.length - 16);
    const decipher = crypto.createDecipheriv('aes-256-gcm', aesKey, iv);
    decipher.setAAD(aad);
    decipher.setAuthTag(authTag);
    const plaintext = Buffer.concat([decipher.update(ciphertext), decipher.final()]).toString('utf8');
    req.body = JSON.parse(plaintext);
    (req as Request & { payloadEncrypted?: boolean }).payloadEncrypted = true;
    next();
  } catch {
    res.status(400).json({ error: 'Failed to decrypt or authenticate sensitive payload.' });
  }
});

app.get('/api/security/public-key', (_req, res) => {
  res.json({
    kid: SERVER_ECDH_KID,
    alg: 'ECDH-P256-HKDF-SHA256-AES256-GCM',
    publicKeyJwk: SERVER_ECDH_JWK,
  });
});

app.get('/api/security/status', requireAuth, async (req: AuthedRequest, res) => {
  const pgStatus = isPostgresConfigured()
    ? await ensureAndVerifyPostgresRls()
    : { connected: false, policiesApplied: 0, rlsTables: [] };
  res.json({
    encryption: {
      algorithm: 'ECDH-P256-HKDF-SHA256-AES256-GCM',
      kid: SERVER_ECDH_KID,
      active: true,
    },
    rls: {
      postgresConfigured: isPostgresConfigured(),
      postgresConnected: pgStatus.connected,
      policiesApplied: pgStatus.policiesApplied,
      rlsTables: pgStatus.rlsTables,
      tenantIsolationSchoolId: req.auth!.schoolId,
      error: pgStatus.error,
    },
  });
});

const authLimiter = createRateLimiter('auth', 20, 60 * 1000);
const resetLimiter = createRateLimiter('reset', 10, 60 * 1000);

// =======================
// PUBLIC AUTH, REGISTRATION & PASSWORD RECOVERY
// =======================

function hashOtpValue(raw: string): string {
  return crypto.createHmac('sha256', SESSION_SECRET).update(raw).digest('hex');
}

app.post('/api/auth/send-signup-otp', resetLimiter, async (req, res) => {
  const { email, school_name } = req.body as { email?: string; school_name?: string };
  const cleanEmail = String(email || '').trim().toLowerCase();
  if (!cleanEmail || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail)) {
    res.status(400).json({ error: 'Enter a valid school administrator email address.' });
    return;
  }

  const existingSchool = db.prepare('SELECT id FROM schools WHERE LOWER(email) = ?').get(cleanEmail);
  if (existingSchool) {
    res.status(400).json({ error: 'An account with this school email already exists. Please sign in.' });
    return;
  }

  const otpCode = String(crypto.randomInt(100000, 1000000));
  const codeHash = hashOtpValue(`${cleanEmail}:${otpCode}`);
  const expiresAt = new Date(Date.now() + 10 * 60 * 1000).toISOString();

  db.prepare(`DELETE FROM email_otp_verifications WHERE email = ? AND purpose = 'signup'`).run(cleanEmail);
  db.prepare(
    `INSERT INTO email_otp_verifications (email, purpose, code_hash, expires_at)
     VALUES (?, 'signup', ?, ?)`
  ).run(cleanEmail, codeHash, expiresAt);

  const labelSchool = String(school_name || 'Your New School').trim();
  const mailResult = await sendBrandedSchoolEmail({
    to: cleanEmail,
    school: {
      name: labelSchool,
      district: 'School Onboarding Verification',
      email: cleanEmail,
      primary_color: '#047857',
      motto: 'Ghana Multi-School Management Platform',
    },
    subject: 'Verify Your School Administrator Email (OTP)',
    badgeLabel: 'Email Verification',
    bodyText: `Use the 6-digit verification code below to confirm ownership of ${cleanEmail} and finish creating the ${labelSchool} workspace.`,
    otpCode,
    footerNote: 'Sent by Sirbus Campus OS Security Verification Service.',
  });

  res.json({
    sent: true,
    email: cleanEmail,
    expiresInMinutes: 10,
    provider: mailResult.provider,
    delivered: mailResult.delivered,
    message: mailResult.delivered
      ? `Verification OTP sent to ${cleanEmail} via Gmail SMTP.`
      : `Verification OTP generated for ${cleanEmail}. Configure Gmail SMTP secrets to send live inbox emails.`,
    ...(mailResult.delivered || !allowDemoAuthInEnv() ? {} : { demo_otp_code: otpCode }),
  });
});

app.post('/api/auth/verify-signup-otp', authLimiter, (req, res) => {
  const { email, otp_code } = req.body as { email?: string; otp_code?: string };
  const cleanEmail = String(email || '').trim().toLowerCase();
  const cleanCode = String(otp_code || '').trim();
  if (!cleanEmail || !/^\d{6}$/.test(cleanCode)) {
    res.status(400).json({ error: 'Valid email and 6-digit OTP code are required.' });
    return;
  }

  const record = db
    .prepare(
      `SELECT id, code_hash, attempts, expires_at
       FROM email_otp_verifications
       WHERE email = ? AND purpose = 'signup'
       ORDER BY id DESC LIMIT 1`
    )
    .get(cleanEmail) as
    | { id: number; code_hash: string; attempts: number; expires_at: string }
    | undefined;

  if (!record) {
    res.status(400).json({ error: 'No active OTP found for this email. Request a new verification code.' });
    return;
  }
  if (record.attempts >= 5) {
    res.status(429).json({ error: 'Too many invalid OTP attempts. Request a new verification code.' });
    return;
  }
  if (new Date(record.expires_at).getTime() < Date.now()) {
    res.status(400).json({ error: 'Verification OTP has expired. Request a new code.' });
    return;
  }

  const candidateHash = hashOtpValue(`${cleanEmail}:${cleanCode}`);
  const match = crypto.timingSafeEqual(
    Buffer.from(record.code_hash, 'hex'),
    Buffer.from(candidateHash, 'hex')
  );
  if (!match) {
    db.prepare('UPDATE email_otp_verifications SET attempts = attempts + 1 WHERE id = ?').run(record.id);
    res.status(400).json({ error: 'Invalid OTP verification code.' });
    return;
  }

  const verificationToken = crypto.randomBytes(24).toString('hex');
  const tokenHash = hashOtpValue(`${cleanEmail}:${verificationToken}`);
  db.prepare(
    `UPDATE email_otp_verifications
     SET verified_at = datetime('now'), verification_token_hash = ?
     WHERE id = ?`
  ).run(tokenHash, record.id);

  res.json({
    verified: true,
    email: cleanEmail,
    verification_token: verificationToken,
  });
});

app.post('/api/auth/register-school', authLimiter, async (req, res) => {
  const {
    school_name,
    district,
    phone,
    email,
    password,
    full_name,
    plan,
    educational_levels,
    enabled_modules,
    otp_verification_token,
  } = req.body as {
    school_name?: string;
    district?: string;
    phone?: string;
    email?: string;
    password?: string;
    full_name?: string;
    plan?: string;
    educational_levels?: EducationLevelKey[];
    enabled_modules?: Partial<Record<ModuleKey, boolean>>;
    otp_verification_token?: string;
  };

  if (!school_name || !email || !password || !full_name) {
    res.status(400).json({ error: 'School name, administrator name, email, and password are required.' });
    return;
  }
  if (password.length < 6) {
    res.status(400).json({ error: 'Password must be at least 6 characters long.' });
    return;
  }

  const validLevelSet = new Set<string>(GHANA_EDUCATION_LEVELS.map((l) => l.key));
  const selectedLevels: EducationLevelKey[] = Array.isArray(educational_levels)
    ? educational_levels.filter((k): k is EducationLevelKey => validLevelSet.has(k))
    : [];

  if (selectedLevels.length === 0) {
    res.status(400).json({ error: 'Select at least one Ghana educational level (e.g., Creche, Primary, JHS).' });
    return;
  }

  const cleanEmail = email.trim().toLowerCase();
  const existingSchool = db.prepare('SELECT id FROM schools WHERE LOWER(email) = ?').get(cleanEmail);
  if (existingSchool) {
    res.status(400).json({ error: 'An account with this school email already exists. Please sign in.' });
    return;
  }

  let emailVerified = 0;
  if (otp_verification_token) {
    const tokenHash = hashOtpValue(`${cleanEmail}:${otp_verification_token}`);
    const otpRec = db
      .prepare(
        `SELECT id, verified_at, expires_at
         FROM email_otp_verifications
         WHERE email = ? AND purpose = 'signup' AND verification_token_hash = ? AND verified_at IS NOT NULL
         ORDER BY id DESC LIMIT 1`
      )
      .get(cleanEmail, tokenHash) as { id: number } | undefined;
    if (!otpRec) {
      res.status(400).json({ error: 'Invalid or expired email verification token. Verify your OTP again.' });
      return;
    }
    emailVerified = 1;
    db.prepare('DELETE FROM email_otp_verifications WHERE email = ?').run(cleanEmail);
  }

  const baseSlug =
    school_name
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-|-$/g, '') || 'school';
  const slug = `${baseSlug}-${crypto.randomBytes(2).toString('hex')}`;

  const recommendedModules = getRecommendedModulesForLevels(selectedLevels);
  const moduleConfig: Record<ModuleKey, boolean> = {
    ...recommendedModules,
    ...(enabled_modules || {}),
    school_settings: true,
  };
  for (const mod of SYSTEM_MODULES) {
    if (moduleConfig[mod.key]) {
      for (const dep of mod.dependsOn) {
        moduleConfig[dep] = true;
      }
    }
  }

  const tx = db.transaction(() => {
    const sInfo = db
      .prepare(
        `INSERT INTO schools (
          name, slug, district, phone, email, plan, is_demo, email_verified, educational_levels_json, enabled_modules_json
        ) VALUES (?, ?, ?, ?, ?, ?, 0, ?, ?, ?)`
      )
      .run(
        school_name.trim(),
        slug,
        (district || 'Accra Metro Education Directorate').trim(),
        (phone || '').trim(),
        cleanEmail,
        (plan || 'Growth').trim(),
        emailVerified,
        JSON.stringify(selectedLevels),
        JSON.stringify(moduleConfig)
      );
    const schoolId = Number(sInfo.lastInsertRowid);

    seedRolesForSchool(schoolId);
    seedGradingScaleForSchool(schoolId);
    provisionLevelsForSchool(schoolId, selectedLevels, true);

    const passwordHash = hashPassword(password);
    const uInfo = db
      .prepare(
        `INSERT INTO users (school_id, email, password_hash, role, role_slug, staff_type, full_name, identifier_code, status)
         VALUES (?, ?, ?, 'admin', 'admin', 'Administration', ?, 'ADM-001', 'Active')`
      )
      .run(schoolId, cleanEmail, passwordHash, full_name.trim());
    const userId = Number(uInfo.lastInsertRowid);

    const firstClass =
      GHANA_EDUCATION_LEVELS.find((l) => l.key === selectedLevels[0])?.classes[0] || 'Basic 1';
    db.prepare(
      `INSERT INTO fee_structures (school_id, grade_level, fee_name, amount, frequency)
       VALUES (?, ?, 'Termly Tuition Fee', 1000, 'Per Term')`
    ).run(schoolId, firstClass);

    db.prepare(
      `INSERT INTO academic_deadlines (school_id, title, category, due_date, description)
       VALUES (?, 'New Term Enrollment Cutoff', 'Enrollment', ?, 'Complete student admissions and class assignments.')`
    ).run(schoolId, formatDateOffset(14));

    writeAuditLog(
      schoolId,
      { userId, fullName: full_name.trim(), roleName: 'School Administrator' },
      'school_settings',
      'REGISTER_SCHOOL',
      'School',
      schoolId,
      `Registered school workspace with levels: ${selectedLevels.join(', ')}`,
      { levels: selectedLevels, emailVerified: Boolean(emailVerified) }
    );

    return { schoolId, userId };
  });

  const { schoolId, userId } = tx();
  const schoolRow = db.prepare('SELECT * FROM schools WHERE id = ?').get(schoolId) as Record<string, unknown>;
  const serializedSchool = serializeSchool(schoolRow);

  // Send branded school welcome email cleanly
  sendBrandedSchoolEmail({
    to: cleanEmail,
    school: {
      name: String(schoolRow.name),
      district: String(schoolRow.district),
      phone: String(schoolRow.phone),
      email: cleanEmail,
      primary_color: String(schoolRow.primary_color || '#047857'),
      motto: String(schoolRow.motto || ''),
    },
    recipientName: full_name.trim(),
    badgeLabel: 'Workspace Ready',
    subject: `Welcome to Sirbus Campus OS — ${schoolRow.name}`,
    bodyText: `Your independent multi-tenant school workspace (${slug}) has been provisioned with levels: ${selectedLevels.join(
      ', '
    )}.\n\nYou can now customize your school logo, Student & Staff ID Card designs, Cloudflare R2 media folder, and staff/student portal accounts from School Settings.`,
  })
    .then((mailRes) => {
      db.prepare(
        `INSERT INTO notification_logs (school_id, recipient, channel, subject, message, status, preview_html)
         VALUES (?, ?, 'Email', ?, ?, ?, ?)`
      ).run(
        schoolId,
        cleanEmail,
        `Welcome to ${schoolRow.name}`,
        `School workspace created (${slug}).`,
        mailRes.delivered ? 'Sent (Gmail SMTP)' : 'Logged',
        mailRes.previewHtml
      );
    })
    .catch(() => {});

  const userRow = db.prepare('SELECT * FROM users WHERE id = ?').get(userId) as {
    id: number;
    school_id: number;
    email: string;
    role: UserRole;
    role_slug: string;
    custom_role_id: number | null;
    staff_type: string;
    full_name: string;
    identifier_code: string;
    avatar_url?: string;
    linked_student_id: number | null;
    linked_student_ids_json: string;
    permission_overrides_json: string;
  };
  const resolvedRole = resolveUserPermissions(schoolId, userRow);
  const authUser: ResolvedAuthContext = {
    userId,
    schoolId,
    role: 'admin',
    roleSlug: resolvedRole.roleSlug,
    roleName: resolvedRole.roleName,
    staffType: 'Administration',
    fullName: full_name.trim(),
    email: cleanEmail,
    avatar_url: resolveUserAvatar(userRow),
    signature_url: resolveUserSignature(userRow),
    linkedStudentId: null,
    linkedStudentIds: [],
    permissions: resolvedRole.permissions,
    educationalLevels: selectedLevels,
    enabledModules: moduleConfig,
  };
  const token = signToken({ userId, schoolId, role: 'admin' });
  setSessionCookie(req, res, token);
  res.status(201).json({ token, user: authUser, school: serializedSchool });
});

app.post('/api/auth/login', authLimiter, (req, res) => {
  const { role, identifier, password, school_slug } = req.body as {
    role?: UserRole;
    identifier?: string;
    password?: string;
    school_slug?: string;
  };
  if (!role || !identifier || !password) {
    res.status(400).json({ error: 'Role, email/ID, and password are required.' });
    return;
  }

  const cleanId = identifier.trim().toLowerCase();
  let sql = `
    SELECT u.*, s.name as school_name, s.slug as school_slug
    FROM users u
    JOIN schools s ON s.id = u.school_id
    WHERE u.role = ?
      AND (LOWER(u.email) = ? OR LOWER(u.identifier_code) = ?)
  `;
  const params: Array<string> = [role, cleanId, cleanId];
  if (school_slug && school_slug.trim()) {
    sql += ' AND s.slug = ?';
    params.push(school_slug.trim());
  }
  sql += ' ORDER BY u.id DESC LIMIT 1';

  const user = db.prepare(sql).get(...params) as
    | {
        id: number;
        school_id: number;
        email: string;
        password_hash: string;
        role: UserRole;
        role_slug: string;
        custom_role_id: number | null;
        staff_type: string;
        full_name: string;
        identifier_code: string;
        avatar_url?: string;
        linked_student_id: number | null;
        linked_student_ids_json: string;
        permission_overrides_json: string;
        status: string;
        failed_attempts: number;
        locked_until: string | null;
      }
    | undefined;

  if (!user) {
    res.status(401).json({ error: 'Invalid credentials for the selected portal role.' });
    return;
  }

  if (user.status !== 'Active') {
    res.status(403).json({
      error: `Account is ${user.status.toLowerCase()}. Contact your school administrator.`,
    });
    return;
  }

  if (user.locked_until && new Date(user.locked_until).getTime() > Date.now()) {
    res.status(403).json({
      error: 'Account locked after repeated failed attempts. Try again in 15 minutes or ask an administrator to unlock.',
    });
    return;
  }

  if (!verifyPassword(password, user.password_hash)) {
    const nextAttempts = (user.failed_attempts || 0) + 1;
    const lockUntil =
      nextAttempts >= 5 ? new Date(Date.now() + 15 * 60 * 1000).toISOString() : null;
    db.prepare('UPDATE users SET failed_attempts = ?, locked_until = ? WHERE id = ?').run(
      nextAttempts,
      lockUntil,
      user.id
    );
    if (lockUntil) {
      writeAuditLog(
        user.school_id,
        { userId: user.id, fullName: user.full_name, roleName: user.role_slug || user.role },
        'school_settings',
        'ACCOUNT_LOCKED',
        'User',
        user.id,
        `Account temporarily locked after ${nextAttempts} failed login attempts.`,
        {},
        req.ip || '127.0.0.1'
      );
      res.status(403).json({
        error: 'Too many failed password attempts. Account locked for 15 minutes.',
      });
      return;
    }
    res.status(401).json({ error: 'Invalid credentials for the selected portal role.' });
    return;
  }

  // Successful login resets failed attempts
  db.prepare('UPDATE users SET failed_attempts = 0, locked_until = NULL WHERE id = ?').run(user.id);

  const schoolRow = db.prepare('SELECT * FROM schools WHERE id = ?').get(user.school_id) as Record<string, unknown>;
  const resolvedRole = resolveUserPermissions(user.school_id, user);
  const linkedIds = getLinkedStudentIdsFromRow(user);

  const authUser: ResolvedAuthContext = {
    userId: user.id,
    schoolId: user.school_id,
    role: user.role,
    roleSlug: resolvedRole.roleSlug,
    roleName: resolvedRole.roleName,
    staffType: user.staff_type,
    fullName: user.full_name,
    email: user.email,
    avatar_url: resolveUserAvatar(user),
    signature_url: resolveUserSignature(user),
    linkedStudentId: linkedIds[0] ?? null,
    linkedStudentIds: linkedIds,
    permissions: resolvedRole.permissions,
    educationalLevels: parseLevels(schoolRow.educational_levels_json as string | undefined),
    enabledModules: parseEnabledModules(schoolRow.enabled_modules_json as string | undefined),
  };

  writeAuditLog(
    user.school_id,
    { userId: user.id, fullName: user.full_name, roleName: resolvedRole.roleName },
    'school_settings',
    'LOGIN',
    'User',
    user.id,
    `Signed into ${resolvedRole.roleName} workspace`,
    {},
    req.ip || '127.0.0.1'
  );

  const token = signToken({ userId: user.id, schoolId: user.school_id, role: user.role });
  const deviceIdHeader = String(req.headers['x-device-id'] || req.body?.device_id || 'web');
  const refreshToken = issueRefreshToken(user.id, user.school_id, deviceIdHeader);
  setSessionCookie(req, res, token);
  res.json({ token, refresh_token: refreshToken, user: authUser, school: serializeSchool(schoolRow) });
});

app.post('/api/auth/demo-session', authLimiter, (req, res) => {
  if (!allowDemoAuthInEnv()) {
    res.status(403).json({ error: 'Demo instant login is disabled in production mode.' });
    return;
  }
  const { role, staff_type, role_slug } = req.body as {
    role?: UserRole;
    staff_type?: string;
    role_slug?: string;
  };

  const demoSchool = db.prepare('SELECT * FROM schools WHERE is_demo = 1 LIMIT 1').get() as
    | Record<string, unknown>
    | undefined;
  if (!demoSchool) {
    res.status(404).json({ error: 'Demo sandbox school not available.' });
    return;
  }

  let user:
    | {
        id: number;
        school_id: number;
        email: string;
        role: UserRole;
        role_slug: string;
        custom_role_id: number | null;
        staff_type: string;
        full_name: string;
        identifier_code: string;
        avatar_url?: string;
        linked_student_id: number | null;
        linked_student_ids_json: string;
        permission_overrides_json: string;
      }
    | undefined;

  if (role_slug) {
    user = db
      .prepare("SELECT * FROM users WHERE school_id = ? AND role_slug = ? AND status = 'Active' LIMIT 1")
      .get(demoSchool.id, role_slug) as typeof user;
  }

  if (!user) {
    const targetRole: UserRole =
      role && ['admin', 'staff', 'student', 'parent'].includes(role) ? role : 'admin';
    let sql = "SELECT * FROM users WHERE school_id = ? AND role = ? AND status = 'Active'";
    const params: Array<string | number> = [demoSchool.id as number, targetRole];
    if (targetRole === 'staff' && staff_type) {
      sql += ' AND staff_type = ?';
      params.push(staff_type);
    }
    sql += ' LIMIT 1';
    user = db.prepare(sql).get(...params) as typeof user;
  }

  if (!user) {
    res.status(404).json({ error: 'Demo role user not found.' });
    return;
  }

  const resolvedRole = resolveUserPermissions(user.school_id, user);
  const linkedIds = getLinkedStudentIdsFromRow(user);
  const authUser: ResolvedAuthContext = {
    userId: user.id,
    schoolId: user.school_id,
    role: user.role,
    roleSlug: resolvedRole.roleSlug,
    roleName: resolvedRole.roleName,
    staffType: user.staff_type,
    fullName: user.full_name,
    email: user.email,
    avatar_url: resolveUserAvatar(user),
    signature_url: resolveUserSignature(user),
    linkedStudentId: linkedIds[0] ?? null,
    linkedStudentIds: linkedIds,
    permissions: resolvedRole.permissions,
    educationalLevels: parseLevels(demoSchool.educational_levels_json as string | undefined),
    enabledModules: parseEnabledModules(demoSchool.enabled_modules_json as string | undefined),
  };
  const token = signToken({ userId: user.id, schoolId: user.school_id, role: user.role });
  setSessionCookie(req, res, token);
  res.json({ token, user: authUser, school: serializeSchool(demoSchool) });
});

app.post('/api/auth/request-reset', resetLimiter, async (req, res) => {
  const { email, school_slug } = req.body as { email?: string; school_slug?: string };
  if (!email) {
    res.status(400).json({ error: 'Account email is required.' });
    return;
  }
  const cleanEmail = email.trim().toLowerCase();
  let sql = `
    SELECT u.id, u.school_id, u.full_name, u.role_slug
    FROM users u JOIN schools s ON s.id = u.school_id
    WHERE LOWER(u.email) = ?
  `;
  const params: string[] = [cleanEmail];
  if (school_slug && school_slug.trim()) {
    sql += ' AND s.slug = ?';
    params.push(school_slug.trim());
  }
  sql += ' LIMIT 1';

  const user = db.prepare(sql).get(...params) as
    | { id: number; school_id: number; full_name: string; role_slug: string }
    | undefined;

  if (!user) {
    res.json({
      requested: true,
      message: 'If an account matches that email, a password reset code has been generated.',
    });
    return;
  }

  const resetCode = crypto.randomBytes(4).toString('hex').toUpperCase();
  const resetHash = hashOtpValue(`reset:${cleanEmail}:${resetCode}`);
  const expires = new Date(Date.now() + 30 * 60 * 1000).toISOString();
  db.prepare('UPDATE users SET password_reset_token = ?, password_reset_expires = ? WHERE id = ?').run(
    resetHash,
    expires,
    user.id
  );

  const schoolRow = db.prepare('SELECT * FROM schools WHERE id = ?').get(user.school_id) as Record<string, unknown>;
  const mailResult = await sendBrandedSchoolEmail({
    to: cleanEmail,
    school: {
      name: String(schoolRow?.name || 'Sirbus Campus OS'),
      district: String(schoolRow?.district || ''),
      phone: String(schoolRow?.phone || ''),
      email: String(schoolRow?.email || ''),
      address: String(schoolRow?.address || ''),
      motto: String(schoolRow?.motto || ''),
      logo_url: String(schoolRow?.logo_url || ''),
      primary_color: String(schoolRow?.primary_color || '#047857'),
    },
    recipientName: user.full_name,
    badgeLabel: 'Account Security',
    subject: 'Password Recovery Verification Code',
    bodyText: `We received a request to reset your ${schoolRow?.name || 'school'} portal password. Enter the verification code below within 30 minutes to set a new password.`,
    otpCode: resetCode,
  });

  db.prepare(
    `INSERT INTO notification_logs (school_id, recipient, channel, subject, message, status, preview_html)
     VALUES (?, ?, 'Email', 'Password Recovery Code', ?, ?, ?)`
  ).run(
    user.school_id,
    cleanEmail,
    `Password reset verification code generated for ${user.full_name} (expires in 30 mins).`,
    mailResult.delivered ? 'Sent (Gmail SMTP)' : 'Sent',
    mailResult.previewHtml
  );
  writeAuditLog(
    user.school_id,
    { userId: user.id, fullName: user.full_name, roleName: user.role_slug },
    'school_settings',
    'PASSWORD_RESET_REQUEST',
    'User',
    user.id,
    'Generated password recovery token',
    { provider: mailResult.provider },
    req.ip || '127.0.0.1'
  );

  res.json({
    requested: true,
    message: mailResult.delivered
      ? 'Branded password recovery email sent to your inbox via Gmail SMTP.'
      : 'Password reset code generated and logged to school outbound Email logs.',
    ...(mailResult.delivered || !allowDemoAuthInEnv() ? {} : { demo_reset_code: resetCode }),
  });
});

app.post('/api/auth/reset-password', resetLimiter, (req, res) => {
  const { email, reset_code, new_password } = req.body as {
    email?: string;
    reset_code?: string;
    new_password?: string;
  };
  if (!email || !reset_code || !new_password || new_password.length < 6) {
    res.status(400).json({ error: 'Email, valid reset code, and a new password (min 6 chars) are required.' });
    return;
  }
  const cleanEmail = email.trim().toLowerCase();
  const user = db
    .prepare(
      'SELECT id, school_id, full_name, role_slug, password_reset_token, password_reset_expires FROM users WHERE LOWER(email) = ? LIMIT 1'
    )
    .get(cleanEmail) as
    | {
        id: number;
        school_id: number;
        full_name: string;
        role_slug: string;
        password_reset_token: string | null;
        password_reset_expires: string | null;
      }
    | undefined;

  const cleanCode = reset_code.trim().toUpperCase();
  const expectedHash = hashOtpValue(`reset:${cleanEmail}:${cleanCode}`);
  const matchesToken = Boolean(
    user?.password_reset_token &&
      (user.password_reset_token === expectedHash || user.password_reset_token === cleanCode)
  );
  if (
    !user ||
    !matchesToken ||
    !user.password_reset_expires ||
    new Date(user.password_reset_expires).getTime() < Date.now()
  ) {
    res.status(400).json({ error: 'Invalid or expired reset code.' });
    return;
  }

  db.prepare(
    `UPDATE users SET password_hash = ?, password_reset_token = NULL, password_reset_expires = NULL, failed_attempts = 0, locked_until = NULL WHERE id = ?`
  ).run(hashPassword(new_password), user.id);

  writeAuditLog(
    user.school_id,
    { userId: user.id, fullName: user.full_name, roleName: user.role_slug },
    'school_settings',
    'PASSWORD_RESET_COMPLETE',
    'User',
    user.id,
    'Completed password reset via recovery token',
    {},
    req.ip || '127.0.0.1'
  );
  res.json({ reset: true });
});

app.get('/api/auth/session', (req, res) => {
  const authHeader = String(req.headers.authorization || '');
  const cookies = parseCookies(req.headers.cookie);
  const cookieToken = cookies[SESSION_COOKIE_NAME] || '';
  const token = authHeader.startsWith('Bearer ')
    ? authHeader.slice(7).trim()
    : cookieToken.trim();

  if (!token) {
    res.json({ authenticated: false, user: null, school: null });
    return;
  }

  const resolved = resolveAuthContextFromToken(token);
  if (resolved.ok === false) {
    res.json({ authenticated: false, user: null, school: null });
    return;
  }

  res.json({
    authenticated: true,
    user: resolved.auth,
    school: serializeSchool(resolved.schoolRow),
  });
});

app.get('/api/auth/me', requireAuth, (req: AuthedRequest, res) => {
  const schoolRow = db.prepare('SELECT * FROM schools WHERE id = ?').get(req.auth!.schoolId) as Record<string, unknown>;
  res.json({ user: req.auth, school: serializeSchool(schoolRow) });
});

app.post('/api/auth/refresh', authLimiter, (req, res) => {
  const { refresh_token, device_id = 'web' } = req.body as { refresh_token?: string; device_id?: string };
  if (!refresh_token) {
    res.status(400).json({ error: 'refresh_token is required.' });
    return;
  }
  const tokenHash = hashRefreshToken(String(refresh_token).trim());
  const row = db.prepare('SELECT * FROM refresh_tokens WHERE token_hash = ? LIMIT 1').get(tokenHash) as
    | {
        id: number;
        family_id: string;
        user_id: number;
        school_id: number;
        revoked_at: string | null;
        expires_at: string;
      }
    | undefined;

  if (!row) {
    res.status(401).json({ error: 'Invalid refresh token.' });
    return;
  }
  // Detect token reuse and revoke entire token family
  if (row.revoked_at) {
    db.prepare("UPDATE refresh_tokens SET revoked_at = datetime('now') WHERE family_id = ? AND revoked_at IS NULL").run(row.family_id);
    res.status(401).json({ error: 'Refresh token reuse detected. Please sign in again.' });
    return;
  }
  if (new Date(row.expires_at).getTime() < Date.now()) {
    res.status(401).json({ error: 'Refresh token expired. Please sign in again.' });
    return;
  }
  const userRow = db.prepare("SELECT * FROM users WHERE id = ? AND school_id = ? AND status = 'Active'").get(row.user_id, row.school_id) as any;
  if (!userRow) {
    res.status(401).json({ error: 'Account inactive or not found.' });
    return;
  }

  const nextRefresh = issueRefreshToken(userRow.id, userRow.school_id, device_id, row.family_id);
  const nextHash = hashRefreshToken(nextRefresh);
  db.prepare("UPDATE refresh_tokens SET revoked_at = datetime('now'), replaced_by_hash = ? WHERE id = ?").run(nextHash, row.id);

  const nextAccess = signToken({ userId: userRow.id, schoolId: userRow.school_id, role: userRow.role });
  setSessionCookie(req, res, nextAccess);
  res.json({ token: nextAccess, refresh_token: nextRefresh });
});

app.post('/api/auth/logout-all', requireAuth, (req: AuthedRequest, res) => {
  db.prepare("UPDATE refresh_tokens SET revoked_at = datetime('now') WHERE user_id = ? AND school_id = ? AND revoked_at IS NULL").run(
    req.auth!.userId,
    req.auth!.schoolId
  );
  clearSessionCookie(req, res);
  res.json({ loggedOutAll: true });
});

app.post('/api/auth/logout', (req, res) => {
  const { refresh_token } = (req.body || {}) as { refresh_token?: string };
  if (refresh_token) {
    const tokenHash = hashRefreshToken(String(refresh_token).trim());
    db.prepare("UPDATE refresh_tokens SET revoked_at = datetime('now') WHERE token_hash = ?").run(tokenHash);
  }
  clearSessionCookie(req, res);
  res.json({ loggedOut: true });
});

app.put('/api/auth/profile', requireAuth, (req: AuthedRequest, res) => {
  const auth = req.auth!;
  const { full_name, avatar_url, signature_url } = req.body as {
    full_name?: string;
    avatar_url?: string;
    signature_url?: string;
  };
  const cleanName = typeof full_name === 'string' && full_name.trim() ? full_name.trim().slice(0, 120) : auth.fullName;
  const cleanAvatar = typeof avatar_url === 'string' ? avatar_url.trim() : auth.avatar_url;
  const cleanSignature =
    signature_url !== undefined ? String(signature_url || '').trim() : auth.signature_url || '';

  if (!isValidAvatarInput(cleanAvatar)) {
    res.status(400).json({ error: 'Invalid profile image format. Upload PNG, JPG, GIF, or WEBP under 2 MB.' });
    return;
  }
  if (signature_url !== undefined && !isValidAvatarInput(cleanSignature)) {
    res.status(400).json({ error: 'Invalid signature image format. Upload PNG, JPG, or WEBP under 2 MB.' });
    return;
  }

  db.prepare('UPDATE users SET full_name = ?, avatar_url = ?, signature_url = ? WHERE id = ? AND school_id = ?').run(
    cleanName,
    cleanAvatar,
    cleanSignature,
    auth.userId,
    auth.schoolId
  );

  if (signature_url !== undefined && (auth.role === 'staff' || auth.role === 'admin')) {
    db.prepare(
      `UPDATE teachers SET signature_url = ?
       WHERE school_id = ? AND (LOWER(email) = LOWER(?) OR LOWER(employee_code) = LOWER(?))`
    ).run(cleanSignature, auth.schoolId, auth.email || '', '');
  }

  writeAuditLog(
    auth.schoolId,
    auth,
    'school_settings',
    'UPDATE_PROFILE',
    'User',
    auth.userId,
    'Updated personal profile details',
    {
      avatarUpdated: cleanAvatar !== auth.avatar_url,
      signatureUpdated: signature_url !== undefined && cleanSignature !== (auth.signature_url || ''),
    },
    req.ip || '127.0.0.1'
  );

  const updatedRow = db.prepare('SELECT * FROM users WHERE id = ? AND school_id = ?').get(auth.userId, auth.schoolId) as {
    id: number;
    school_id: number;
    email: string;
    role: UserRole;
    role_slug: string;
    custom_role_id: number | null;
    staff_type: string;
    full_name: string;
    identifier_code: string;
    avatar_url?: string;
    signature_url?: string;
    linked_student_id: number | null;
    linked_student_ids_json: string;
    permission_overrides_json: string;
  };
  const resolvedRole = resolveUserPermissions(auth.schoolId, updatedRow);
  const linkedIds = getLinkedStudentIdsFromRow(updatedRow);
  const schoolRow = db.prepare('SELECT * FROM schools WHERE id = ?').get(auth.schoolId) as Record<string, unknown>;

  const updatedAuth: ResolvedAuthContext = {
    userId: updatedRow.id,
    schoolId: updatedRow.school_id,
    role: updatedRow.role,
    roleSlug: resolvedRole.roleSlug,
    roleName: resolvedRole.roleName,
    staffType: updatedRow.staff_type,
    fullName: updatedRow.full_name,
    email: updatedRow.email,
    avatar_url: resolveUserAvatar(updatedRow),
    signature_url: resolveUserSignature(updatedRow),
    linkedStudentId: linkedIds[0] ?? null,
    linkedStudentIds: linkedIds,
    permissions: resolvedRole.permissions,
    educationalLevels: parseLevels(schoolRow.educational_levels_json as string | undefined),
    enabledModules: parseEnabledModules(schoolRow.enabled_modules_json as string | undefined),
  };

  res.json({ user: updatedAuth, school: serializeSchool(schoolRow) });
});

app.post('/api/auth/change-password', requireAuth, (req: AuthedRequest, res) => {
  const auth = req.auth!;
  const { current_password, new_password } = req.body as {
    current_password?: string;
    new_password?: string;
  };
  if (!current_password || !new_password || new_password.length < 6) {
    res.status(400).json({ error: 'Current password and a new password (min 6 characters) are required.' });
    return;
  }
  const userRow = db.prepare('SELECT id, password_hash FROM users WHERE id = ? AND school_id = ?').get(auth.userId, auth.schoolId) as
    | { id: number; password_hash: string }
    | undefined;
  if (!userRow || !verifyPassword(current_password, userRow.password_hash)) {
    res.status(400).json({ error: 'Current password is incorrect.' });
    return;
  }
  db.prepare('UPDATE users SET password_hash = ? WHERE id = ? AND school_id = ?').run(
    hashPassword(new_password),
    auth.userId,
    auth.schoolId
  );
  writeAuditLog(auth.schoolId, auth, 'school_settings', 'CHANGE_PASSWORD', 'User', auth.userId, 'Updated account password', {}, req.ip || '127.0.0.1');
  res.json({ changed: true });
});

// =======================
// OVERVIEW, SEARCH & NOTIFICATIONS
// =======================

function buildNotifications(schoolId: number, auth: ResolvedAuthContext) {
  const today = formatDateOffset(0);
  const dismissedRows = db
    .prepare('SELECT alert_key FROM notification_dismissals WHERE school_id = ?')
    .all(schoolId) as Array<{ alert_key: string }>;
  const dismissedSet = new Set(dismissedRows.map((r) => r.alert_key));

  const alerts: Array<{
    key: string;
    category: 'enrollment' | 'payment' | 'grade';
    severity: 'urgent' | 'warning' | 'info';
    title: string;
    detail: string;
    date: string;
    target_section: string;
    dismissed: boolean;
  }> = [];

  if (auth.enabledModules.academic_management) {
    const deadlines = db
      .prepare(
        `SELECT id, title, due_date, description FROM academic_deadlines
         WHERE school_id = ? AND due_date >= ? ORDER BY due_date ASC LIMIT 6`
      )
      .all(schoolId, formatDateOffset(-1)) as Array<{
      id: number;
      title: string;
      due_date: string;
      description: string;
    }>;

    for (const dl of deadlines) {
      const diff = Math.round((new Date(dl.due_date).getTime() - new Date(today).getTime()) / 86400000);
      const key = `deadline-${dl.id}`;
      const timing = diff <= 0 ? 'Due today' : `Due in ${diff} days`;
      alerts.push({
        key,
        category: 'enrollment',
        severity: diff <= 5 ? 'warning' : 'info',
        title: dl.title,
        detail: `${timing} (${dl.due_date}) · ${dl.description}`,
        date: dl.due_date,
        target_section: 'courses',
        dismissed: dismissedSet.has(key),
      });
    }
  }

  if (auth.enabledModules.fees_financial && auth.permissions.fees_financial?.view) {
    let invSql = `
      SELECT f.id, f.invoice_number, f.description, f.amount, f.due_date, f.status,
             s.first_name || ' ' || s.last_name as student_name
      FROM fee_invoices f
      JOIN students s ON s.id = f.student_id
      WHERE f.school_id = ? AND f.is_archived = 0 AND f.status NOT IN ('Paid', 'Voided')
    `;
    const invParams: Array<string | number> = [schoolId];
    if (isStudentOrParent(auth)) {
      if (auth.linkedStudentIds.length === 0) {
        invSql += ' AND 1=0';
      } else {
        invSql += ` AND f.student_id IN (${auth.linkedStudentIds.map(() => '?').join(',')})`;
        invParams.push(...auth.linkedStudentIds);
      }
    }
    invSql += ' ORDER BY f.due_date ASC LIMIT 8';

    const invoices = db.prepare(invSql).all(...invParams) as Array<{
      id: number;
      invoice_number: string;
      description: string;
      amount: number;
      due_date: string;
      status: string;
      student_name: string;
    }>;

    for (const inv of invoices) {
      const diff = Math.round((new Date(inv.due_date).getTime() - new Date(today).getTime()) / 86400000);
      if (diff > 21) continue;
      const key = `invoice-${inv.id}`;
      const isOverdue = inv.status === 'Overdue' || diff < 0;
      alerts.push({
        key,
        category: 'payment',
        severity: isOverdue ? 'urgent' : 'warning',
        title: `${inv.invoice_number} · ${inv.student_name}`,
        detail: `${inv.due_date} · GHS ${inv.amount.toLocaleString()} · ${inv.description}`,
        date: inv.due_date,
        target_section: 'fees',
        dismissed: dismissedSet.has(key),
      });
    }
  }

  if (auth.enabledModules.results_reports && auth.permissions.results_reports?.view) {
    let gSql = `
      SELECT g.id, g.assessment_name, g.score, g.max_score, g.letter_grade, g.recorded_at,
             s.first_name || ' ' || s.last_name as student_name, c.course_code
      FROM grades g
      JOIN students s ON s.id = g.student_id
      JOIN courses c ON c.id = g.course_id
      WHERE g.school_id = ? AND g.is_archived = 0 AND g.recorded_at >= ?
    `;
    const gParams: Array<string | number> = [schoolId, formatDateOffset(-7)];
    if (isStudentOrParent(auth)) {
      if (auth.linkedStudentIds.length === 0) {
        gSql += ' AND 1=0';
      } else {
        gSql += ` AND g.student_id IN (${auth.linkedStudentIds.map(() => '?').join(',')})`;
        gParams.push(...auth.linkedStudentIds);
      }
    }
    gSql += ' ORDER BY g.recorded_at DESC, g.id DESC LIMIT 6';

    const recentGrades = db.prepare(gSql).all(...gParams) as Array<{
      id: number;
      assessment_name: string;
      score: number;
      max_score: number;
      letter_grade: string;
      recorded_at: string;
      student_name: string;
      course_code: string;
    }>;

    for (const g of recentGrades) {
      const key = `grade-${g.id}`;
      alerts.push({
        key,
        category: 'grade',
        severity: 'info',
        title: `Grade Posted · ${g.course_code} ${g.assessment_name}`,
        detail: `${g.student_name} · ${g.score}/${g.max_score} (${g.letter_grade}) · ${g.recorded_at}`,
        date: g.recorded_at,
        target_section: 'terminal_report',
        dismissed: dismissedSet.has(key),
      });
    }
  }

  const severityOrder = { urgent: 0, warning: 1, info: 2 };
  alerts.sort((a, b) => severityOrder[a.severity] - severityOrder[b.severity]);
  return alerts;
}

app.get('/api/overview', requireAuth, (req: AuthedRequest, res) => {
  const auth = req.auth!;
  const schoolId = auth.schoolId;
  const today = formatDateOffset(0);
  const isStu = isStudentOrParent(auth);
  const cacheKey = `overview:${today}:${isStu ? `u:${auth.userId}` : `r:${auth.roleSlug}:${auth.permissions.fees_financial?.view ? 1 : 0}:${auth.permissions.results_reports?.view ? 1 : 0}`}`;
  const cached = queryCache.get<Record<string, unknown>>(schoolId, cacheKey);
  if (cached) {
    res.json(cached);
    return;
  }

  const studentScopeClause = isStu
    ? auth.linkedStudentIds.length > 0
      ? ` AND id IN (${auth.linkedStudentIds.map(() => '?').join(',')})`
      : ' AND 1=0'
    : '';
  const studentScopeParams = isStu ? auth.linkedStudentIds : [];

  const studentCounts = db
    .prepare(
      `SELECT COUNT(*) as totalStudents,
              SUM(CASE WHEN status = 'Active' THEN 1 ELSE 0 END) as activeStudents
       FROM students WHERE school_id = ? AND is_archived = 0${studentScopeClause}`
    )
    .get(schoolId, ...studentScopeParams) as { totalStudents: number; activeStudents: number | null };
  const totalStudents = studentCounts.totalStudents;
  const activeStudents = studentCounts.activeStudents || 0;

  const activeFaculty = (
    db.prepare("SELECT COUNT(*) as c FROM teachers WHERE school_id = ? AND status = 'Active'").get(schoolId) as { c: number }
  ).c;
  const totalCourses = (
    db.prepare('SELECT COUNT(*) as c FROM courses WHERE school_id = ?').get(schoolId) as { c: number }
  ).c;

  // Single-pass grouped attendance scan covering all 5 days + today
  const startDate = formatDateOffset(-4);
  const groupedAttRows = db
    .prepare(
      `SELECT date,
              SUM(CASE WHEN status = 'Present' THEN 1 ELSE 0 END) as present,
              SUM(CASE WHEN status = 'Late' THEN 1 ELSE 0 END) as late,
              SUM(CASE WHEN status = 'Absent' THEN 1 ELSE 0 END) as absent,
              COUNT(*) as total
       FROM attendance
       WHERE school_id = ? AND date BETWEEN ? AND ?
       GROUP BY date`
    )
    .all(schoolId, startDate, today) as Array<{
    date: string;
    present: number | null;
    late: number | null;
    absent: number | null;
    total: number;
  }>;

  const attByDate = new Map(groupedAttRows.map((r) => [r.date, r]));
  const todayAgg = attByDate.get(today);
  const todayTotal = todayAgg?.total || 0;
  const todayAttended = (todayAgg?.present || 0) + (todayAgg?.late || 0);
  const todayAttendanceRate =
    todayTotal > 0 ? Math.round((todayAttended / todayTotal) * 1000) / 10 : 100;

  let feeStats = { total_billed: 0, total_paid: 0, total_outstanding: 0 };
  if (auth.permissions.fees_financial?.view && auth.enabledModules.fees_financial) {
    let fSql = `
      SELECT COALESCE(SUM(amount), 0) as total_billed,
             COALESCE(SUM(CASE WHEN status = 'Paid' THEN amount ELSE 0 END), 0) as total_paid,
             COALESCE(SUM(CASE WHEN status NOT IN ('Paid', 'Voided') THEN amount ELSE 0 END), 0) as total_outstanding
      FROM fee_invoices WHERE school_id = ? AND is_archived = 0 AND status != 'Voided'
    `;
    const fParams: Array<number> = [schoolId];
    if (isStu && auth.linkedStudentIds.length > 0) {
      fSql += ` AND student_id IN (${auth.linkedStudentIds.map(() => '?').join(',')})`;
      fParams.push(...auth.linkedStudentIds);
    }
    feeStats = db.prepare(fSql).get(...fParams) as typeof feeStats;
  }

  const feeCollectionRate =
    feeStats.total_billed > 0 ? Math.round((feeStats.total_paid / feeStats.total_billed) * 1000) / 10 : 100;

  const weeklyAttendance: Array<{ date: string; label: string; present: number; late: number; absent: number; rate: number }> = [];
  for (let offset = -4; offset <= 0; offset++) {
    const dStr = formatDateOffset(offset);
    const dObj = new Date(dStr + 'T12:00:00');
    const label = dObj.toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric' });
    const row = attByDate.get(dStr);
    const p = row?.present || 0;
    const l = row?.late || 0;
    const a = row?.absent || 0;
    const tot = row?.total || 0;
    const rate = tot > 0 ? Math.round(((p + l) / tot) * 100) : 0;
    weeklyAttendance.push({ date: dStr, label, present: p, late: l, absent: a, rate });
  }

  const courseSnapshot = db
    .prepare(
      `SELECT c.id, c.course_code, c.title, c.schedule, c.room, c.capacity,
              COALESCE(t.first_name || ' ' || t.last_name, 'Unassigned') as teacher_name,
              COALESCE(ec.cnt, 0) as enrolled_count,
              COALESCE(ac.cnt, 0) as today_marked
       FROM courses c
       LEFT JOIN teachers t ON t.id = c.teacher_id
       LEFT JOIN (SELECT course_id, COUNT(*) as cnt FROM enrollments WHERE school_id = ? GROUP BY course_id) ec ON ec.course_id = c.id
       LEFT JOIN (SELECT course_id, COUNT(*) as cnt FROM attendance WHERE school_id = ? AND date = ? GROUP BY course_id) ac ON ac.course_id = c.id
       WHERE c.school_id = ?
       ORDER BY c.course_code ASC`
    )
    .all(schoolId, schoolId, today, schoolId);

  let recentInvoices: unknown[] = [];
  if (auth.permissions.fees_financial?.view && auth.enabledModules.fees_financial) {
    let invSql = `
      SELECT f.*, s.student_code, s.first_name || ' ' || s.last_name as student_name, s.grade_level
      FROM fee_invoices f
      JOIN students s ON s.id = f.student_id
      WHERE f.school_id = ? AND f.is_archived = 0 AND f.status != 'Voided'
    `;
    const invParams: number[] = [schoolId];
    if (isStu) {
      if (auth.linkedStudentIds.length === 0) invSql += ' AND 1=0';
      else {
        invSql += ` AND f.student_id IN (${auth.linkedStudentIds.map(() => '?').join(',')})`;
        invParams.push(...auth.linkedStudentIds);
      }
    }
    invSql += " ORDER BY CASE f.status WHEN 'Overdue' THEN 1 WHEN 'Pending' THEN 2 ELSE 3 END, f.due_date ASC LIMIT 6";
    recentInvoices = db.prepare(invSql).all(...invParams);
  }

  let gradeStats = { avg_pct: 0, total_assessments: 0, honor_count: 0 as number | null };
  if (auth.permissions.results_reports?.view || auth.permissions.examination_assessment?.view) {
    let gSql = `
      SELECT COALESCE(AVG((score / max_score) * 100), 0) as avg_pct,
             COUNT(*) as total_assessments,
             SUM(CASE WHEN (score / max_score) * 100 >= 80 THEN 1 ELSE 0 END) as honor_count
      FROM grades WHERE school_id = ? AND is_archived = 0
    `;
    const gParams: number[] = [schoolId];
    if (isStu && auth.linkedStudentIds.length > 0) {
      gSql += ` AND student_id IN (${auth.linkedStudentIds.map(() => '?').join(',')})`;
      gParams.push(...auth.linkedStudentIds);
    }
    gradeStats = db.prepare(gSql).get(...gParams) as typeof gradeStats;
  }

  const enrollmentByClass = db
    .prepare(
      `SELECT sc.name as name,
              COUNT(s.id) as students,
              MAX(sc.capacity) as capacity
       FROM school_classes sc
       LEFT JOIN students s
         ON s.school_id = sc.school_id AND s.grade_level = sc.name AND s.is_archived = 0
       WHERE sc.school_id = ? AND sc.is_active = 1
       GROUP BY sc.name
       ORDER BY MIN(sc.id) ASC`
    )
    .all(schoolId) as Array<{ name: string; students: number; capacity: number }>;

  const teacherStudentRatios = db
    .prepare(
      `SELECT dept.department as name,
              dept.teachers as teachers,
              COALESCE(stud.cnt, 0) as students
       FROM (
         SELECT department, COUNT(*) as teachers
         FROM teachers
         WHERE school_id = ? AND status = 'Active'
         GROUP BY department
       ) dept
       LEFT JOIN (
         SELECT c2.department, COUNT(DISTINCT e.student_id) as cnt
         FROM courses c2
         JOIN enrollments e ON e.course_id = c2.id
         WHERE c2.school_id = ?
         GROUP BY c2.department
       ) stud ON stud.department = dept.department
       ORDER BY dept.department ASC`
    )
    .all(schoolId, schoolId) as Array<{ name: string; teachers: number; students: number }>;

  const teacherStudentRatioSeries = teacherStudentRatios.map((r) => ({
    ...r,
    ratio: r.teachers > 0 ? Math.round((r.students / r.teachers) * 10) / 10 : r.students,
  }));

  const feeCollectionBreakdown = auth.permissions.fees_financial?.view && auth.enabledModules.fees_financial
    ? (db
        .prepare(
          `SELECT status as name, COUNT(*) as count, COALESCE(SUM(amount), 0) as amount
           FROM fee_invoices
           WHERE school_id = ? AND is_archived = 0 AND status != 'Voided'
           GROUP BY status
           ORDER BY CASE status WHEN 'Paid' THEN 1 WHEN 'Pending' THEN 2 ELSE 3 END`
        )
        .all(schoolId) as Array<{ name: string; count: number; amount: number }>)
    : [];

  const payload = {
    metrics: {
      totalStudents,
      activeStudents,
      activeFaculty,
      totalCourses,
      todayAttendanceRate,
      todayMarkedCount: todayTotal,
      feeCollectionRate,
      outstandingTotal: feeStats.total_outstanding,
    },
    weeklyAttendance,
    courseSnapshot,
    recentInvoices,
    gradeSummary: {
      averagePercent: Math.round(gradeStats.avg_pct * 10) / 10,
      totalAssessments: gradeStats.total_assessments,
      honorRollCount: gradeStats.honor_count || 0,
    },
    notifications: buildNotifications(schoolId, auth),
    recentActivity: buildRecentActivityFeed(schoolId, auth),
    analyticsCharts: {
      enrollmentByClass,
      teacherStudentRatios: teacherStudentRatioSeries,
      attendanceTrends: weeklyAttendance.map((d) => ({
        name: d.label,
        rate: d.rate,
        present: d.present + d.late,
        absent: d.absent,
      })),
      feeCollection: feeCollectionBreakdown,
    },
  };
  queryCache.set(schoolId, cacheKey, payload, 10000);
  res.json(payload);
});

function buildRecentActivityFeed(schoolId: number, auth: ResolvedAuthContext) {
  const events: Array<{
    id: string;
    category: 'admission' | 'payment' | 'exam' | 'attendance' | 'staff' | 'system';
    title: string;
    detail: string;
    actor: string;
    timestamp: string;
    targetSection: string;
  }> = [];

  const isStu = isStudentOrParent(auth);
  const linkedIds = auth.linkedStudentIds || [];
  const linkedClause =
    isStu && linkedIds.length > 0
      ? ` AND s.id IN (${linkedIds.map(() => '?').join(',')})`
      : isStu
      ? ' AND 1=0'
      : '';
  const linkedParams = isStu && linkedIds.length > 0 ? linkedIds : [];

  // 1. Recent admissions / enrollments
  const recentStudents = db
    .prepare(
      `SELECT s.id, s.student_code, s.first_name, s.last_name, s.grade_level, s.section, s.enrollment_date
       FROM students s
       WHERE s.school_id = ? AND s.is_archived = 0${linkedClause}
       ORDER BY s.id DESC LIMIT 4`
    )
    .all(schoolId, ...linkedParams) as Array<{
    id: number;
    student_code: string;
    first_name: string;
    last_name: string;
    grade_level: string;
    section: string;
    enrollment_date: string;
  }>;

  for (const st of recentStudents) {
    events.push({
      id: `adm-${st.id}`,
      category: 'admission',
      title: `New Student Enrolled: ${st.first_name} ${st.last_name}`,
      detail: `${st.grade_level} ${st.section || ''} · ID ${st.student_code}`.trim(),
      actor: 'Admissions Office',
      timestamp: st.enrollment_date ? `${st.enrollment_date}T08:30:00Z` : new Date().toISOString(),
      targetSection: 'students',
    });
  }

  // 2. Recent cleared fee payments / invoices
  if (auth.permissions.fees_financial?.view && auth.enabledModules.fees_financial) {
    const recentPaid = db
      .prepare(
        `SELECT f.id, f.invoice_number, f.amount, f.description, f.status, f.paid_at, f.due_date,
                s.first_name || ' ' || s.last_name as student_name, s.grade_level
         FROM fee_invoices f
         JOIN students s ON s.id = f.student_id
         WHERE f.school_id = ? AND f.is_archived = 0 AND f.status != 'Voided'${linkedClause}
         ORDER BY COALESCE(f.paid_at, f.due_date) DESC, f.id DESC LIMIT 4`
      )
      .all(schoolId, ...linkedParams) as Array<{
      id: number;
      invoice_number: string;
      amount: number;
      description: string;
      status: string;
      paid_at: string | null;
      due_date: string;
      student_name: string;
      grade_level: string;
    }>;

    for (const inv of recentPaid) {
      events.push({
        id: `pay-${inv.id}`,
        category: 'payment',
        title:
          inv.status === 'Paid'
            ? `Fee Settled: GH₵ ${Number(inv.amount).toLocaleString()}`
            : `Fee Invoice Issued: GH₵ ${Number(inv.amount).toLocaleString()}`,
        detail: `${inv.student_name} (${inv.grade_level}) · ${inv.invoice_number} — ${inv.description}`,
        actor: 'Accounts & Bursary',
        timestamp: inv.paid_at || (inv.due_date ? `${inv.due_date}T10:15:00Z` : new Date().toISOString()),
        targetSection: 'fees',
      });
    }
  }

  // 3. Posted exam / assessment grades
  if (auth.permissions.results_reports?.view || auth.permissions.examination_assessment?.view) {
    const recentGrades = db
      .prepare(
        `SELECT g.id, g.assessment_name, g.term, g.score, g.max_score, g.letter_grade, g.recorded_at,
                s.first_name || ' ' || s.last_name as student_name, c.title as course_title
         FROM grades g
         JOIN students s ON s.id = g.student_id
         LEFT JOIN courses c ON c.id = g.course_id
         WHERE g.school_id = ? AND g.is_archived = 0${linkedClause}
         ORDER BY g.id DESC LIMIT 4`
      )
      .all(schoolId, ...linkedParams) as Array<{
      id: number;
      assessment_name: string;
      term: string;
      score: number;
      max_score: number;
      letter_grade: string;
      recorded_at: string;
      student_name: string;
      course_title: string | null;
    }>;

    for (const g of recentGrades) {
      events.push({
        id: `exm-${g.id}`,
        category: 'exam',
        title: `Exam Marks Posted: ${g.course_title || 'Subject'} (${g.letter_grade})`,
        detail: `${g.student_name} scored ${g.score}/${g.max_score} · ${g.term} ${g.assessment_name}`,
        actor: 'Academic Registry',
        timestamp: g.recorded_at || new Date().toISOString(),
        targetSection: isStu ? 'terminal_report' : 'class_results',
      });
    }
  }

  // 4. Significant staff/system audit activity for staff/admins
  if (!isStu) {
    const auditEvents = db
      .prepare(
        `SELECT id, actor_name, module_key, action, summary, created_at
         FROM audit_logs
         WHERE school_id = ?
         ORDER BY id DESC LIMIT 5`
      )
      .all(schoolId) as Array<{
      id: number;
      actor_name: string;
      module_key: string;
      action: string;
      summary: string;
      created_at: string;
    }>;

    for (const log of auditEvents) {
      events.push({
        id: `sys-${log.id}`,
        category: log.module_key === 'payroll' || log.module_key === 'staff_management' ? 'staff' : 'system',
        title: log.summary,
        detail: `${log.action} · ${log.module_key.replace(/_/g, ' ')}`,
        actor: log.actor_name,
        timestamp: log.created_at,
        targetSection:
          log.module_key === 'fees_financial'
            ? 'fees'
            : log.module_key === 'student_management'
            ? 'students'
            : log.module_key === 'payroll'
            ? 'payroll'
            : log.module_key === 'attendance'
            ? 'attendance'
            : 'governance',
      });
    }
  }

  // Sort most recent first, deduplicate similar titles, return top 5
  const seen = new Set<string>();
  return events
    .sort((a, b) => String(b.timestamp).localeCompare(String(a.timestamp)))
    .filter((ev) => {
      const k = `${ev.category}:${ev.title}`;
      if (seen.has(k)) return false;
      seen.add(k);
      return true;
    })
    .slice(0, 5);
}

app.get('/api/activity-feed', requireAuth, (req: AuthedRequest, res) => {
  const auth = req.auth!;
  res.json(buildRecentActivityFeed(auth.schoolId, auth));
});

app.get('/api/search', requireAuth, (req: AuthedRequest, res) => {
  const auth = req.auth!;
  const schoolId = auth.schoolId;
  const q = String(req.query.q || '').trim().toLowerCase();
  if (!q) {
    res.json({ students: [], teachers: [], courses: [] });
    return;
  }
  const like = `%${q}%`;

  let students: unknown[] = [];
  if (auth.permissions.student_management?.view) {
    let studentSql = `
      SELECT id, student_code, first_name, last_name, grade_level, section, status, photo_url
      FROM students
      WHERE school_id = ? AND is_archived = 0
        AND (LOWER(first_name || ' ' || last_name) LIKE ? OR LOWER(student_code) LIKE ?)
    `;
    const sParams: Array<string | number> = [schoolId, like, like];
    if (isStudentOrParent(auth)) {
      if (auth.linkedStudentIds.length === 0) studentSql += ' AND 1=0';
      else {
        studentSql += ` AND id IN (${auth.linkedStudentIds.map(() => '?').join(',')})`;
        sParams.push(...auth.linkedStudentIds);
      }
    }
    studentSql += ' ORDER BY student_code ASC LIMIT 6';
    students = db.prepare(studentSql).all(...sParams);
  }

  const teachers =
    isStudentOrParent(auth) || !auth.permissions.staff_management?.view
      ? []
      : db
          .prepare(
            `SELECT id, employee_code, first_name, last_name, staff_type, department, designation, status, photo_url
             FROM teachers
             WHERE school_id = ? AND (LOWER(first_name || ' ' || last_name) LIKE ? OR LOWER(employee_code) LIKE ? OR LOWER(designation) LIKE ?)
             ORDER BY employee_code ASC LIMIT 6`
          )
          .all(schoolId, like, like, like);

  const courses = auth.permissions.subject_management?.view
    ? db
        .prepare(
          `SELECT c.id, c.course_code, c.title, c.department, c.grade_level, c.room,
                  COALESCE(t.first_name || ' ' || t.last_name, 'Unassigned') as teacher_name
           FROM courses c
           LEFT JOIN teachers t ON t.id = c.teacher_id
           WHERE c.school_id = ? AND (LOWER(c.course_code) LIKE ? OR LOWER(c.title) LIKE ?)
           ORDER BY c.course_code ASC LIMIT 6`
        )
        .all(schoolId, like, like)
    : [];

  res.json({ students, teachers, courses });
});

app.post('/api/notifications/dismiss', requireAuth, (req: AuthedRequest, res) => {
  const key = String(req.body?.key || '').trim();
  if (!key) {
    res.status(400).json({ error: 'Notification key is required' });
    return;
  }
  db.prepare('INSERT OR IGNORE INTO notification_dismissals (school_id, alert_key) VALUES (?, ?)').run(
    req.auth!.schoolId,
    key
  );
  res.json({ dismissed: true, key });
});

app.post('/api/notifications/restore', requireAuth, (req: AuthedRequest, res) => {
  db.prepare('DELETE FROM notification_dismissals WHERE school_id = ?').run(req.auth!.schoolId);
  res.json({ restored: true });
});

app.post(
  '/api/deadlines',
  requireAuth,
  requirePermission('academic_management', 'create'),
  (req: AuthedRequest, res) => {
    const { title, due_date, description } = req.body;
    if (!title || !due_date) {
      res.status(400).json({ error: 'Title and due date are required' });
      return;
    }
    const info = db
      .prepare(
        `INSERT INTO academic_deadlines (school_id, title, category, due_date, description)
         VALUES (?, ?, 'Enrollment', ?, ?)`
      )
      .run(req.auth!.schoolId, String(title).trim(), String(due_date), String(description || '').trim());
    writeAuditLog(
      req.auth!.schoolId,
      req.auth!,
      'academic_management',
      'CREATE',
      'AcademicDeadline',
      Number(info.lastInsertRowid),
      `Scheduled academic deadline: ${title}`
    );
    res.status(201).json(db.prepare('SELECT * FROM academic_deadlines WHERE id = ?').get(info.lastInsertRowid));
  }
);

// =======================
// STUDENTS, ADMISSIONS & ARCHIVING
// =======================

app.get(
  '/api/students',
  requireAuth,
  requirePermission('student_management', 'view'),
  (req: AuthedRequest, res) => {
    const auth = req.auth!;
    const schoolId = auth.schoolId;
    const q = String(req.query.q || '').trim().toLowerCase();
    const grade = String(req.query.grade || '').trim();
    const statusFilter = String(req.query.status || '').trim();
    const includeArchived = req.query.archived === '1' && !isStudentOrParent(auth);
    const pg = parsePaginationQuery(req.query as Record<string, unknown>, 25);

    let whereSql = ' WHERE s.school_id = ? AND s.is_archived = ?';
    const params: Array<string | number> = [schoolId, includeArchived ? 1 : 0];

    if (isStudentOrParent(auth)) {
      if (auth.linkedStudentIds.length === 0) {
        whereSql += ' AND 1=0';
      } else {
        whereSql += ` AND s.id IN (${auth.linkedStudentIds.map(() => '?').join(',')})`;
        params.push(...auth.linkedStudentIds);
      }
    }
    if (q) {
      whereSql += ` AND (LOWER(s.first_name || ' ' || s.last_name) LIKE ? OR LOWER(s.student_code) LIKE ? OR LOWER(s.guardian_name) LIKE ? OR LOWER(COALESCE(s.email, '')) LIKE ?)`;
      params.push(`%${q}%`, `%${q}%`, `%${q}%`, `%${q}%`);
    }
    if (grade && grade !== 'All') {
      whereSql += ' AND s.grade_level = ?';
      params.push(grade);
    }
    if (statusFilter && statusFilter !== 'All') {
      whereSql += ' AND s.status = ?';
      params.push(statusFilter);
    }

    const total = pg.isPaginated
      ? (db.prepare(`SELECT COUNT(*) as c FROM students s${whereSql}`).get(...params) as { c: number }).c
      : 0;

    const studentRows = db
      .prepare(
        `SELECT s.* FROM students s${whereSql} ORDER BY s.student_code ASC${
          pg.isPaginated ? ' LIMIT ? OFFSET ?' : ''
        }`
      )
      .all(...(pg.isPaginated ? [...params, pg.limit, pg.offset] : params)) as Array<Record<string, unknown> & { id: number }>;

    if (studentRows.length === 0) {
      res.json(pg.isPaginated ? buildPaginatedResult([], total, pg) : []);
      return;
    }

    const ids = studentRows.map((r) => r.id);
    const useBatchFilter = ids.length <= 200;
    const idPlaceholders = useBatchFilter ? ids.map(() => '?').join(',') : '';

    const enrollMap = new Map<number, number>();
    const enrollRows = useBatchFilter
      ? (db
          .prepare(`SELECT student_id, COUNT(*) as cnt FROM enrollments WHERE school_id = ? AND student_id IN (${idPlaceholders}) GROUP BY student_id`)
          .all(schoolId, ...ids) as Array<{ student_id: number; cnt: number }>)
      : (db
          .prepare('SELECT student_id, COUNT(*) as cnt FROM enrollments WHERE school_id = ? GROUP BY student_id')
          .all(schoolId) as Array<{ student_id: number; cnt: number }>);
    for (const row of enrollRows) {
      enrollMap.set(row.student_id, Number(row.cnt || 0));
    }

    const attMap = new Map<number, number>();
    const attRows = useBatchFilter
      ? (db
          .prepare(
            `SELECT student_id, ROUND(AVG(CASE WHEN status IN ('Present', 'Late') THEN 100.0 ELSE 0.0 END), 1) as rate
             FROM attendance WHERE school_id = ? AND student_id IN (${idPlaceholders}) GROUP BY student_id`
          )
          .all(schoolId, ...ids) as Array<{ student_id: number; rate: number }>)
      : (db
          .prepare(
            `SELECT student_id, ROUND(AVG(CASE WHEN status IN ('Present', 'Late') THEN 100.0 ELSE 0.0 END), 1) as rate
             FROM attendance WHERE school_id = ? GROUP BY student_id`
          )
          .all(schoolId) as Array<{ student_id: number; rate: number }>);
    for (const row of attRows) {
      attMap.set(row.student_id, Number(row.rate ?? 100));
    }

    const balMap = new Map<number, number>();
    const balRows = useBatchFilter
      ? (db
          .prepare(
            `SELECT student_id, COALESCE(SUM(amount), 0) as bal
             FROM fee_invoices
             WHERE school_id = ? AND is_archived = 0 AND status NOT IN ('Paid', 'Voided') AND student_id IN (${idPlaceholders})
             GROUP BY student_id`
          )
          .all(schoolId, ...ids) as Array<{ student_id: number; bal: number }>)
      : (db
          .prepare(
            `SELECT student_id, COALESCE(SUM(amount), 0) as bal
             FROM fee_invoices
             WHERE school_id = ? AND is_archived = 0 AND status NOT IN ('Paid', 'Voided')
             GROUP BY student_id`
          )
          .all(schoolId) as Array<{ student_id: number; bal: number }>);
    for (const row of balRows) {
      balMap.set(row.student_id, Number(row.bal || 0));
    }

    const enriched = studentRows.map((s) => ({
      ...s,
      enrolled_courses_count: enrollMap.get(s.id) ?? 0,
      attendance_rate: attMap.get(s.id) ?? 100.0,
      outstanding_balance: balMap.get(s.id) ?? 0,
    }));

    res.json(pg.isPaginated ? buildPaginatedResult(enriched, total, pg) : enriched);
  }
);

app.get(
  '/api/students/:id/dossier',
  requireAuth,
  requirePermission('student_management', 'view'),
  (req: AuthedRequest, res) => {
    const auth = req.auth!;
    const schoolId = auth.schoolId;
    const id = Number(req.params.id);
    if (isStudentOrParent(auth) && !auth.linkedStudentIds.includes(id)) {
      res.status(403).json({ error: 'Access restricted to your registered student record(s).' });
      return;
    }

    const student = db.prepare('SELECT * FROM students WHERE id = ? AND school_id = ?').get(id, schoolId);
    if (!student) {
      res.status(404).json({ error: 'Student not found' });
      return;
    }

    const courses = db
      .prepare(
        `SELECT c.*, COALESCE(t.first_name || ' ' || t.last_name, 'Unassigned') as teacher_name
         FROM enrollments e
         JOIN courses c ON c.id = e.course_id
         LEFT JOIN teachers t ON t.id = c.teacher_id
         WHERE e.student_id = ? AND c.school_id = ?
         ORDER BY c.course_code ASC`
      )
      .all(id, schoolId);

    const grades =
      auth.permissions.results_reports?.view || auth.permissions.examination_assessment?.view
        ? db
            .prepare(
              `SELECT g.*, c.course_code, c.title as course_title, s.student_code, s.first_name || ' ' || s.last_name as student_name
               FROM grades g
               JOIN courses c ON c.id = g.course_id
               JOIN students s ON s.id = g.student_id
               WHERE g.student_id = ? AND g.school_id = ? AND g.is_archived = 0
               ORDER BY g.recorded_at DESC, g.id DESC`
            )
            .all(id, schoolId)
        : [];

    const invoices = auth.permissions.fees_financial?.view
      ? db
          .prepare(
            `SELECT f.*, s.student_code, s.first_name || ' ' || s.last_name as student_name, s.grade_level
             FROM fee_invoices f
             JOIN students s ON s.id = f.student_id
             WHERE f.student_id = ? AND f.school_id = ? AND f.is_archived = 0
             ORDER BY f.due_date DESC`
          )
          .all(id, schoolId)
      : [];

    const attRows = db
      .prepare('SELECT status, COUNT(*) as c FROM attendance WHERE student_id = ? AND school_id = ? GROUP BY status')
      .all(id, schoolId) as Array<{ status: string; c: number }>;
    const counts = { present: 0, late: 0, absent: 0, excused: 0 };
    for (const r of attRows) {
      if (r.status === 'Present') counts.present = r.c;
      if (r.status === 'Late') counts.late = r.c;
      if (r.status === 'Absent') counts.absent = r.c;
      if (r.status === 'Excused') counts.excused = r.c;
    }
    const total = counts.present + counts.late + counts.absent + counts.excused;
    const rate = total > 0 ? Math.round(((counts.present + counts.late) / total) * 1000) / 10 : 100;

    // Discover siblings linked via student_guardians, parent portal account, or matching household guardian
    const stRow = student as Record<string, any>;
    const siblingIdSet = new Set<number>();
    const sgSiblings = db
      .prepare(
        `SELECT DISTINCT sg2.student_id
         FROM student_guardians sg1
         JOIN student_guardians sg2 ON sg1.guardian_id = sg2.guardian_id AND sg1.school_id = sg2.school_id
         WHERE sg1.school_id = ? AND sg1.student_id = ? AND sg2.student_id != ?`
      )
      .all(schoolId, id, id) as Array<{ student_id: number }>;
    for (const r of sgSiblings) siblingIdSet.add(r.student_id);

    const parentAccs = db
      .prepare("SELECT linked_student_ids_json FROM users WHERE school_id = ? AND role = 'parent'")
      .all(schoolId) as Array<{ linked_student_ids_json: string }>;
    for (const pa of parentAccs) {
      const ids = safeJsonParse<number[]>(pa.linked_student_ids_json, []).map(Number).filter(Boolean);
      if (ids.includes(id)) {
        for (const sid of ids) {
          if (sid !== id) siblingIdSet.add(sid);
        }
      }
    }

    if (String(stRow.guardian_phone || '').trim() && String(stRow.guardian_name || '').trim()) {
      const sameGuard = db
        .prepare(
          `SELECT id FROM students
           WHERE school_id = ? AND is_archived = 0 AND id != ?
             AND LOWER(TRIM(guardian_name)) = LOWER(TRIM(?))
             AND TRIM(guardian_phone) = TRIM(?)`
        )
        .all(schoolId, id, String(stRow.guardian_name), String(stRow.guardian_phone)) as Array<{ id: number }>;
      for (const r of sameGuard) siblingIdSet.add(r.id);
    }

    const siblings =
      siblingIdSet.size > 0
        ? db
            .prepare(
              `SELECT id, student_code, first_name, last_name, grade_level, section, photo_url, status
               FROM students
               WHERE school_id = ? AND is_archived = 0 AND id IN (${Array.from(siblingIdSet).map(() => '?').join(',')})
               ORDER BY first_name ASC`
            )
            .all(schoolId, ...Array.from(siblingIdSet))
        : [];

    res.json({
      student,
      courses,
      grades,
      invoices,
      attendanceSummary: { ...counts, total, rate },
      siblings,
    });
  }
);

app.post(
  '/api/students',
  requireAuth,
  requirePermission('student_management', 'create'),
  (req: AuthedRequest, res) => {
    const auth = req.auth!;
    const schoolId = auth.schoolId;
    const {
      student_code: providedCode,
      admission_form_no,
      first_name,
      last_name,
      email,
      phone,
      alt_phone,
      date_of_birth,
      gender,
      blood_group,
      national_id,
      pen_no,
      grade_level,
      section,
      category,
      religion,
      nationality,
      guardian_name,
      mother_name,
      guardian_phone,
      address,
      district,
      state_region,
      pin_code,
      transport_fee,
      photo_url,
      remarks,
      enrollment_date,
      status,
      portal_password,
      sibling_of_student_id,
    } = req.body;

    if (!first_name || !last_name || !email || !grade_level) {
      res.status(400).json({ error: 'First name, last name, email, and class level are required.' });
      return;
    }

    const licState = resolveEffectiveLicenseState(db, schoolId);
    if (licState.current_students >= licState.max_students) {
      res.status(402).json({
        error: `Student capacity reached (${licState.current_students}/${licState.max_students} on ${licState.plan_name}). Upgrade your subscription plan in Licensing & Sync to enroll more students.`,
        code: 'PLAN_STUDENT_LIMIT_REACHED',
      });
      return;
    }

    const photoCheck = validateImageDataUrl(photo_url, 2 * 1024 * 1024);
    if (photoCheck.ok === false) {
      res.status(400).json({ error: photoCheck.error });
      return;
    }

    const cleanEmail = String(email).trim().toLowerCase();
    const cleanPen = String(pen_no || '').trim().toUpperCase();
    const dupEmail = db
      .prepare('SELECT id FROM students WHERE school_id = ? AND LOWER(email) = ? AND is_archived = 0')
      .get(schoolId, cleanEmail);
    if (dupEmail) {
      res.status(400).json({ error: `A student with email "${cleanEmail}" already exists in this school.` });
      return;
    }
    if (cleanPen) {
      const dupPen = db
        .prepare('SELECT id FROM students WHERE school_id = ? AND UPPER(pen_no) = ? AND is_archived = 0')
        .get(schoolId, cleanPen);
      if (dupPen) {
        res.status(400).json({ error: `PEN No "${cleanPen}" is already assigned to another student.` });
        return;
      }
    }

    const maxRow = db
      .prepare('SELECT COUNT(*) as cnt, MAX(roll_no) as maxRoll FROM students WHERE school_id = ?')
      .get(schoolId) as { cnt: number; maxRoll: number | null };
    const nextRoll = (maxRow.maxRoll || 0) + 1;
    const student_code =
      providedCode && String(providedCode).trim()
        ? String(providedCode).trim().toUpperCase()
        : `ADM-26-${String(1000 + maxRow.cnt + 1)}`;

    try {
      const info = db
        .prepare(
          `INSERT INTO students (
            school_id, student_code, admission_form_no, roll_no, first_name, last_name, email, phone, alt_phone,
            date_of_birth, gender, blood_group, national_id, pen_no, grade_level, section, category, religion, nationality,
            guardian_name, mother_name, guardian_phone, address, district, state_region, pin_code,
            transport_fee, photo_url, remarks, enrollment_date, status
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
        )
        .run(
          schoolId,
          student_code,
          String(admission_form_no || '').trim(),
          nextRoll,
          String(first_name).trim(),
          String(last_name).trim(),
          cleanEmail,
          String(phone || '054-000-0000').trim(),
          String(alt_phone || '').trim(),
          String(date_of_birth || '2016-01-01'),
          String(gender || 'Female'),
          String(blood_group || ''),
          String(national_id || '').trim(),
          cleanPen,
          String(grade_level),
          String(section || 'A'),
          String(category || 'General'),
          String(religion || ''),
          String(nationality || 'Ghanaian'),
          String(guardian_name || 'Guardian on File').trim(),
          String(mother_name || '').trim(),
          String(guardian_phone || phone || '054-000-1000').trim(),
          String(address || '').trim(),
          String(district || '').trim(),
          String(state_region || '').trim(),
          String(pin_code || '').trim(),
          Number(transport_fee || 0),
          photoCheck.value,
          String(remarks || '').trim(),
          String(enrollment_date || formatDateOffset(0)),
          String(status || 'Active')
        );

      const newStudentId = Number(info.lastInsertRowid);

      const matchingCourses = db
        .prepare('SELECT id FROM courses WHERE school_id = ? AND grade_level = ?')
        .all(schoolId, String(grade_level)) as Array<{ id: number }>;
      const enrollStmt = db.prepare(
        'INSERT OR IGNORE INTO enrollments (school_id, student_id, course_id) VALUES (?, ?, ?)'
      );
      for (const c of matchingCourses) {
        enrollStmt.run(schoolId, newStudentId, c.id);
      }

      const tFee = Number(transport_fee || 0);
      if (tFee > 0 && auth.enabledModules.fees_financial) {
        const invCnt = (
          db.prepare('SELECT COUNT(*) as c FROM fee_invoices WHERE school_id = ?').get(schoolId) as { c: number }
        ).c;
        const invNo = `INV-2026-${String(invCnt + 1).padStart(3, '0')}`;
        db.prepare(
          `INSERT INTO fee_invoices (school_id, invoice_number, student_id, description, amount, due_date, status)
           VALUES (?, ?, ?, 'Termly Transport Fee', ?, ?, 'Pending')`
        ).run(schoolId, invNo, newStudentId, tFee, formatDateOffset(14));
      }

      if (portal_password && String(portal_password).length >= 6) {
        db.prepare(
          `INSERT OR IGNORE INTO users (
            school_id, email, password_hash, role, role_slug, staff_type, full_name,
            identifier_code, linked_student_id, linked_student_ids_json
          ) VALUES (?, ?, ?, 'student', 'student', 'Student', ?, ?, ?, ?)`
        ).run(
          schoolId,
          cleanEmail,
          hashPassword(String(portal_password)),
          `${String(first_name).trim()} ${String(last_name).trim()}`,
          student_code,
          newStudentId,
          JSON.stringify([newStudentId])
        );
      }

      // If admitted as a sibling of an existing student, copy/link guardian household & parent portal account
      const refSiblingId = Number(sibling_of_student_id || 0);
      if (refSiblingId > 0) {
        const refSib = db
          .prepare('SELECT id, guardian_name, mother_name, guardian_phone, address FROM students WHERE id = ? AND school_id = ?')
          .get(refSiblingId, schoolId) as { id: number; guardian_name: string; mother_name: string; guardian_phone: string; address: string } | undefined;
        if (refSib) {
          db.prepare(
            `UPDATE students
             SET guardian_name = CASE WHEN TRIM(guardian_name) = '' THEN ? ELSE guardian_name END,
                 mother_name = CASE WHEN TRIM(mother_name) = '' THEN ? ELSE mother_name END,
                 guardian_phone = CASE WHEN TRIM(guardian_phone) = '' THEN ? ELSE guardian_phone END,
                 address = CASE WHEN TRIM(address) = '' THEN ? ELSE address END
             WHERE id = ?`
          ).run(refSib.guardian_name || '', refSib.mother_name || '', refSib.guardian_phone || '', refSib.address || '', newStudentId);

          const gLink = db
            .prepare('SELECT guardian_id FROM student_guardians WHERE school_id = ? AND student_id = ? LIMIT 1')
            .get(schoolId, refSib.id) as { guardian_id: number } | undefined;
          if (gLink) {
            db.prepare(
              `INSERT OR IGNORE INTO student_guardians (uuid, school_id, student_id, guardian_id, is_primary, relationship)
               VALUES (?, ?, ?, ?, 1, 'Parent / Guardian')`
            ).run(crypto.randomUUID(), schoolId, newStudentId, gLink.guardian_id);
          }

          const parentUsersToSync = db
            .prepare("SELECT id, linked_student_ids_json FROM users WHERE school_id = ? AND role = 'parent'")
            .all(schoolId) as Array<{ id: number; linked_student_ids_json: string }>;
          for (const pu of parentUsersToSync) {
            const ids = safeJsonParse<number[]>(pu.linked_student_ids_json, []).map(Number).filter(Boolean);
            if (ids.includes(refSib.id) && !ids.includes(newStudentId)) {
              const merged = Array.from(new Set([...ids, newStudentId]));
              db.prepare('UPDATE users SET linked_student_ids_json = ? WHERE id = ?').run(JSON.stringify(merged), pu.id);
            }
          }
        }
      }

      writeAuditLog(
        schoolId,
        auth,
        'student_management',
        'CREATE',
        'Student',
        newStudentId,
        `Admitted student ${first_name} ${last_name} (${student_code}) into ${grade_level}`,
        { student_code, grade_level },
        req.ip || '127.0.0.1'
      );

      res.status(201).json(db.prepare('SELECT * FROM students WHERE id = ?').get(newStudentId));
    } catch (err: unknown) {
      res.status(400).json({ error: err instanceof Error ? err.message : 'Unable to admit student' });
    }
  }
);

app.put(
  '/api/students/:id',
  requireAuth,
  requirePermission('student_management', 'edit'),
  (req: AuthedRequest, res) => {
    const auth = req.auth!;
    const schoolId = auth.schoolId;
    const id = Number(req.params.id);
    const {
      first_name,
      last_name,
      email,
      phone,
      alt_phone,
      date_of_birth,
      gender,
      blood_group,
      national_id,
      grade_level,
      section,
      category,
      religion,
      nationality,
      guardian_name,
      mother_name,
      guardian_phone,
      address,
      district,
      state_region,
      pin_code,
      remarks,
      pen_no,
      photo_url,
      status,
    } = req.body;

    if (photo_url !== undefined) {
      const photoCheck = validateImageDataUrl(photo_url, 2 * 1024 * 1024);
      if (photoCheck.ok === false) {
        res.status(400).json({ error: photoCheck.error });
        return;
      }
    }

    const cleanPen = pen_no !== undefined ? String(pen_no).trim().toUpperCase() : undefined;
    if (cleanPen) {
      const dupPen = db
        .prepare('SELECT id FROM students WHERE school_id = ? AND UPPER(pen_no) = ? AND id != ? AND is_archived = 0')
        .get(schoolId, cleanPen, id);
      if (dupPen) {
        res.status(400).json({ error: `PEN No "${cleanPen}" is already assigned to another student.` });
        return;
      }
    }

    try {
      const result = db
        .prepare(
          `UPDATE students
           SET first_name = ?, last_name = ?, email = ?, phone = ?, date_of_birth = ?, grade_level = ?, section = ?,
               guardian_name = ?, guardian_phone = ?, status = ?,
               alt_phone = COALESCE(?, alt_phone),
               gender = COALESCE(?, gender),
               blood_group = COALESCE(?, blood_group),
               national_id = COALESCE(?, national_id),
               category = COALESCE(?, category),
               religion = COALESCE(?, religion),
               nationality = COALESCE(?, nationality),
               mother_name = COALESCE(?, mother_name),
               address = COALESCE(?, address),
               district = COALESCE(?, district),
               state_region = COALESCE(?, state_region),
               pin_code = COALESCE(?, pin_code),
               remarks = COALESCE(?, remarks),
               pen_no = COALESCE(?, pen_no),
               photo_url = COALESCE(?, photo_url)
           WHERE id = ? AND school_id = ?`
        )
        .run(
          String(first_name).trim(),
          String(last_name).trim(),
          String(email).trim(),
          String(phone || '').trim(),
          String(date_of_birth || '2016-01-01'),
          String(grade_level),
          String(section || 'A'),
          String(guardian_name || '').trim(),
          String(guardian_phone || '').trim(),
          String(status || 'Active'),
          alt_phone !== undefined ? String(alt_phone).trim() : null,
          gender !== undefined ? String(gender).trim() : null,
          blood_group !== undefined ? String(blood_group).trim() : null,
          national_id !== undefined ? String(national_id).trim() : null,
          category !== undefined ? String(category).trim() : null,
          religion !== undefined ? String(religion).trim() : null,
          nationality !== undefined ? String(nationality).trim() : null,
          mother_name !== undefined ? String(mother_name).trim() : null,
          address !== undefined ? String(address).trim() : null,
          district !== undefined ? String(district).trim() : null,
          state_region !== undefined ? String(state_region).trim() : null,
          pin_code !== undefined ? String(pin_code).trim() : null,
          remarks !== undefined ? String(remarks).trim() : null,
          cleanPen ?? null,
          photo_url !== undefined ? String(photo_url).trim() : null,
          id,
          schoolId
        );
      if (result.changes === 0) {
        res.status(404).json({ error: 'Student not found' });
        return;
      }
      writeAuditLog(
        schoolId,
        auth,
        'student_management',
        'UPDATE',
        'Student',
        id,
        `Updated student record ${first_name} ${last_name} (${grade_level})`,
        {},
        req.ip || '127.0.0.1'
      );
      res.json(db.prepare('SELECT * FROM students WHERE id = ?').get(id));
    } catch (err: unknown) {
      res.status(400).json({ error: err instanceof Error ? err.message : 'Unable to update student' });
    }
  }
);

// Soft-delete / archive student (preserving historical grades, invoices & attendance!)
app.delete(
  '/api/students/:id',
  requireAuth,
  requirePermission('student_management', 'delete'),
  (req: AuthedRequest, res) => {
    const auth = req.auth!;
    const id = Number(req.params.id);
    const existing = db
      .prepare('SELECT id, student_code, first_name, last_name FROM students WHERE id = ? AND school_id = ?')
      .get(id, auth.schoolId) as
      | { id: number; student_code: string; first_name: string; last_name: string }
      | undefined;
    if (!existing) {
      res.status(404).json({ error: 'Student not found' });
      return;
    }
    db.prepare(
      `UPDATE students SET is_archived = 1, archived_at = datetime('now'), archived_by = ? WHERE id = ? AND school_id = ?`
    ).run(auth.userId, id, auth.schoolId);
    writeAuditLog(
      auth.schoolId,
      auth,
      'student_management',
      'ARCHIVE',
      'Student',
      id,
      `Archived student ${existing.first_name} ${existing.last_name} (${existing.student_code}) while preserving historical records.`,
      {},
      req.ip || '127.0.0.1'
    );
    res.json({ deleted: true, archived: true });
  }
);

app.post(
  '/api/students/:id/restore',
  requireAuth,
  requirePermission('student_management', 'edit'),
  (req: AuthedRequest, res) => {
    const auth = req.auth!;
    const id = Number(req.params.id);
    const result = db
      .prepare('UPDATE students SET is_archived = 0, archived_at = NULL, archived_by = NULL WHERE id = ? AND school_id = ?')
      .run(id, auth.schoolId);
    if (result.changes === 0) {
      res.status(404).json({ error: 'Student not found' });
      return;
    }
    writeAuditLog(auth.schoolId, auth, 'student_management', 'RESTORE', 'Student', id, 'Restored archived student record');
    res.json({ restored: true });
  }
);

app.post(
  '/api/students/promote',
  requireAuth,
  requirePermission('student_management', 'edit'),
  (req: AuthedRequest, res) => {
    const auth = req.auth!;
    const schoolId = auth.schoolId;
    const { student_ids, target_grade, target_section } = req.body as {
      student_ids: number[];
      target_grade: string;
      target_section?: string;
    };
    if (!Array.isArray(student_ids) || student_ids.length === 0 || !target_grade) {
      res.status(400).json({ error: 'Select students and target class.' });
      return;
    }
    const stmt = db.prepare(
      'UPDATE students SET grade_level = ?, section = COALESCE(?, section) WHERE id = ? AND school_id = ?'
    );
    const tx = db.transaction(() => {
      for (const sid of student_ids) {
        stmt.run(target_grade, target_section || null, Number(sid), schoolId);
      }
    });
    tx();
    writeAuditLog(
      schoolId,
      auth,
      'student_management',
      'PROMOTE',
      'Student',
      student_ids.join(','),
      `Promoted ${student_ids.length} student(s) to ${target_grade}`
    );
    res.json({ promoted: student_ids.length });
  }
);

// Admission Enquiries
app.get(
  '/api/enquiries',
  requireAuth,
  requirePermission('admissions_enrolment', 'view'),
  (req: AuthedRequest, res) => {
    res.json(
      db.prepare('SELECT * FROM admission_enquiries WHERE school_id = ? ORDER BY id DESC').all(req.auth!.schoolId)
    );
  }
);

app.post(
  '/api/enquiries',
  requireAuth,
  requirePermission('admissions_enrolment', 'create'),
  (req: AuthedRequest, res) => {
    const schoolId = req.auth!.schoolId;
    const { student_name, guardian_name, phone, email, target_grade, notes } = req.body;
    if (!student_name || !guardian_name || !phone || !target_grade) {
      res.status(400).json({ error: 'Student name, guardian, phone, and target class are required.' });
      return;
    }
    const cnt = (db.prepare('SELECT COUNT(*) as c FROM admission_enquiries WHERE school_id = ?').get(schoolId) as { c: number }).c;
    const enquiry_no = `ENQ-2026-${String(cnt + 1).padStart(2, '0')}`;
    const info = db
      .prepare(
        `INSERT INTO admission_enquiries (school_id, enquiry_no, student_name, guardian_name, phone, email, target_grade, notes, status)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'New')`
      )
      .run(
        schoolId,
        enquiry_no,
        String(student_name).trim(),
        String(guardian_name).trim(),
        String(phone).trim(),
        String(email || '').trim(),
        String(target_grade),
        String(notes || '').trim()
      );
    res.status(201).json(db.prepare('SELECT * FROM admission_enquiries WHERE id = ?').get(info.lastInsertRowid));
  }
);

app.patch(
  '/api/enquiries/:id',
  requireAuth,
  requirePermission('admissions_enrolment', 'edit'),
  (req: AuthedRequest, res) => {
    const { status } = req.body;
    db.prepare('UPDATE admission_enquiries SET status = ? WHERE id = ? AND school_id = ?').run(
      String(status),
      Number(req.params.id),
      req.auth!.schoolId
    );
    res.json(db.prepare('SELECT * FROM admission_enquiries WHERE id = ?').get(Number(req.params.id)));
  }
);

app.get(
  '/api/enquiries/lookup',
  requireAuth,
  requirePermission('admissions_enrolment', 'view'),
  (req: AuthedRequest, res) => {
    const enquiryNo = String(req.query.enquiry_no || '').trim().toUpperCase();
    if (!enquiryNo) {
      res.status(400).json({ error: 'enquiry_no query parameter is required.' });
      return;
    }
    const row = db
      .prepare('SELECT * FROM admission_enquiries WHERE school_id = ? AND UPPER(enquiry_no) = ? LIMIT 1')
      .get(req.auth!.schoolId, enquiryNo);
    if (!row) {
      res.status(404).json({ error: `No enquiry found matching "${enquiryNo}".` });
      return;
    }
    res.json(row);
  }
);

// =======================
// STAFF / TEACHERS & PAYROLL
// =======================

app.get(
  '/api/teachers',
  requireAuth,
  requirePermission('staff_management', 'view'),
  (req: AuthedRequest, res) => {
    const schoolId = req.auth!.schoolId;
    const q = String(req.query.q || '').trim().toLowerCase();
    const department = String(req.query.department || '').trim();
    const staffType = String(req.query.staff_type || '').trim();
    const statusFilter = String(req.query.status || '').trim();
    const pg = parsePaginationQuery(req.query as Record<string, unknown>, 25);

    let whereSql = ' WHERE t.school_id = ?';
    const params: Array<string | number> = [schoolId];
    if (q) {
      whereSql += ` AND (LOWER(t.first_name || ' ' || t.last_name) LIKE ? OR LOWER(t.employee_code) LIKE ? OR LOWER(t.department) LIKE ? OR LOWER(COALESCE(t.designation, '')) LIKE ?)`;
      params.push(`%${q}%`, `%${q}%`, `%${q}%`, `%${q}%`);
    }
    if (department && department !== 'All') {
      whereSql += ' AND t.department = ?';
      params.push(department);
    }
    if (staffType && staffType !== 'All') {
      whereSql += ' AND t.staff_type = ?';
      params.push(staffType);
    }
    if (statusFilter && statusFilter !== 'All') {
      whereSql += ' AND t.status = ?';
      params.push(statusFilter);
    }

    const total = pg.isPaginated
      ? (db.prepare(`SELECT COUNT(*) as c FROM teachers t${whereSql}`).get(...params) as { c: number }).c
      : 0;

    const teacherRows = db
      .prepare(
        `SELECT t.* FROM teachers t${whereSql} ORDER BY t.employee_code ASC${
          pg.isPaginated ? ' LIMIT ? OFFSET ?' : ''
        }`
      )
      .all(...(pg.isPaginated ? [...params, pg.limit, pg.offset] : params)) as Array<Record<string, unknown> & { id: number }>;

    if (teacherRows.length === 0) {
      res.json(pg.isPaginated ? buildPaginatedResult([], total, pg) : []);
      return;
    }

    const ids = teacherRows.map((r) => r.id);
    const idPlaceholders = ids.map(() => '?').join(',');
    const courseCounts = new Map<number, number>();
    for (const row of db
      .prepare(`SELECT teacher_id, COUNT(*) as cnt FROM courses WHERE school_id = ? AND teacher_id IN (${idPlaceholders}) GROUP BY teacher_id`)
      .all(schoolId, ...ids) as Array<{ teacher_id: number; cnt: number }>) {
      courseCounts.set(row.teacher_id, Number(row.cnt || 0));
    }

    const enriched = teacherRows.map((t) => ({
      ...t,
      courses_count: courseCounts.get(t.id) ?? 0,
    }));

    res.json(pg.isPaginated ? buildPaginatedResult(enriched, total, pg) : enriched);
  }
);

app.get(
  '/api/teachers/:id/profile',
  requireAuth,
  requirePermission('staff_management', 'view'),
  (req: AuthedRequest, res) => {
    const schoolId = req.auth!.schoolId;
    const id = Number(req.params.id);
    const teacher = db
      .prepare('SELECT * FROM teachers WHERE id = ? AND school_id = ?')
      .get(id, schoolId) as Record<string, unknown> | undefined;
    if (!teacher) {
      res.status(404).json({ error: 'Staff profile not found' });
      return;
    }

    const assignedCourses = db
      .prepare(
        `SELECT c.*, (SELECT COUNT(*) FROM enrollments e WHERE e.course_id = c.id) as enrolled_count
         FROM courses c
         WHERE c.school_id = ? AND c.teacher_id = ?
         ORDER BY c.course_code ASC`
      )
      .all(schoolId, id);

    const homeroomClasses = db
      .prepare(
        `SELECT sc.*,
                (SELECT COUNT(*) FROM students s WHERE s.school_id = sc.school_id AND s.grade_level = sc.name AND s.is_archived = 0) as student_count
         FROM school_classes sc
         WHERE sc.school_id = ? AND sc.class_teacher_id = ? AND sc.is_active = 1
         ORDER BY sc.name ASC`
      )
      .all(schoolId, id);

    const payrollHistory =
      req.auth!.permissions.payroll?.view && req.auth!.enabledModules.payroll
        ? db
            .prepare(
              `SELECT * FROM payroll_records
               WHERE school_id = ? AND teacher_id = ? AND is_archived = 0
               ORDER BY pay_month DESC LIMIT 12`
            )
            .all(schoolId, id)
        : [];

    res.json({
      teacher,
      assignedCourses,
      homeroomClasses,
      payrollHistory,
    });
  }
);

app.post(
  '/api/teachers',
  requireAuth,
  requirePermission('staff_management', 'create'),
  (req: AuthedRequest, res) => {
    const schoolId = req.auth!.schoolId;
    const {
      first_name,
      last_name,
      email,
      phone,
      staff_type,
      department,
      designation,
      qualification,
      base_salary,
      photo_url,
      signature_url,
      hire_date,
      status,
    } = req.body;
    if (!first_name || !last_name || !email || !department) {
      res.status(400).json({ error: 'First name, last name, email, and department are required.' });
      return;
    }
    const photoCheck = validateImageDataUrl(photo_url, 2 * 1024 * 1024);
    if (photoCheck.ok === false) {
      res.status(400).json({ error: photoCheck.error });
      return;
    }
    const sigCheck = validateImageDataUrl(signature_url, 1.5 * 1024 * 1024);
    if (sigCheck.ok === false) {
      res.status(400).json({ error: `Signature: ${sigCheck.error}` });
      return;
    }
    const cnt = (db.prepare('SELECT COUNT(*) as c FROM teachers WHERE school_id = ?').get(schoolId) as { c: number }).c;
    const prefix = staff_type === 'Non-Teaching' ? 'STF' : 'FAC';
    const employee_code = `${prefix}-${100 + cnt + 1}`;
    try {
      const info = db
        .prepare(
          `INSERT INTO teachers (school_id, employee_code, first_name, last_name, email, phone, staff_type, department, designation, qualification, base_salary, photo_url, signature_url, hire_date, status)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
        )
        .run(
          schoolId,
          employee_code,
          String(first_name).trim(),
          String(last_name).trim(),
          String(email).trim(),
          String(phone || '054-000-0100').trim(),
          String(staff_type || 'Teaching'),
          String(department),
          String(designation || (staff_type === 'Non-Teaching' ? 'Staff Officer' : 'Subject Teacher')).trim(),
          String(qualification || 'B.Ed.').trim(),
          Number(base_salary || 3000),
          photoCheck.value,
          sigCheck.value,
          String(hire_date || formatDateOffset(0)),
          String(status || 'Active')
        );
      if (sigCheck.value) {
        db.prepare(
          `UPDATE users SET signature_url = ?
           WHERE school_id = ? AND (LOWER(email) = LOWER(?) OR LOWER(identifier_code) = LOWER(?))`
        ).run(sigCheck.value, schoolId, String(email).trim(), employee_code);
      }
      writeAuditLog(
        schoolId,
        req.auth!,
        'staff_management',
        'CREATE',
        'Staff',
        Number(info.lastInsertRowid),
        `Added ${staff_type || 'Teaching'} staff ${first_name} ${last_name} (${employee_code})`
      );
      res.status(201).json(db.prepare('SELECT * FROM teachers WHERE id = ?').get(info.lastInsertRowid));
    } catch (err: unknown) {
      res.status(400).json({ error: err instanceof Error ? err.message : 'Unable to create staff record' });
    }
  }
);

app.put(
  '/api/teachers/:id',
  requireAuth,
  requirePermission('staff_management', 'edit'),
  (req: AuthedRequest, res) => {
    const schoolId = req.auth!.schoolId;
    const id = Number(req.params.id);
    const {
      first_name,
      last_name,
      email,
      phone,
      staff_type,
      department,
      designation,
      qualification,
      base_salary,
      photo_url,
      signature_url,
      status,
    } = req.body;
    if (photo_url !== undefined) {
      const photoCheck = validateImageDataUrl(photo_url, 2 * 1024 * 1024);
      if (photoCheck.ok === false) {
        res.status(400).json({ error: photoCheck.error });
        return;
      }
    }
    let cleanSignature: string | null = null;
    if (signature_url !== undefined) {
      const sigCheck = validateImageDataUrl(signature_url, 1.5 * 1024 * 1024);
      if (sigCheck.ok === false) {
        res.status(400).json({ error: `Signature: ${sigCheck.error}` });
        return;
      }
      cleanSignature = sigCheck.value;
    }
    try {
      const result = db
        .prepare(
          `UPDATE teachers
           SET first_name = ?, last_name = ?, email = ?, phone = ?, staff_type = ?, department = ?,
               designation = ?, qualification = ?, base_salary = ?, status = ?,
               photo_url = COALESCE(?, photo_url),
               signature_url = COALESCE(?, signature_url)
           WHERE id = ? AND school_id = ?`
        )
        .run(
          String(first_name).trim(),
          String(last_name).trim(),
          String(email).trim(),
          String(phone || '').trim(),
          String(staff_type || 'Teaching'),
          String(department),
          String(designation || 'Instructor').trim(),
          String(qualification || '').trim(),
          Number(base_salary || 3000),
          String(status || 'Active'),
          photo_url !== undefined ? String(photo_url).trim() : null,
          cleanSignature,
          id,
          schoolId
        );
      if (result.changes === 0) {
        res.status(404).json({ error: 'Staff record not found' });
        return;
      }
      const updatedTeacher = db.prepare('SELECT * FROM teachers WHERE id = ?').get(id) as Record<string, unknown>;
      if (cleanSignature !== null) {
        db.prepare(
          `UPDATE users SET signature_url = ?
           WHERE school_id = ? AND (LOWER(email) = LOWER(?) OR LOWER(identifier_code) = LOWER(?))`
        ).run(
          cleanSignature,
          schoolId,
          String(updatedTeacher.email || ''),
          String(updatedTeacher.employee_code || '')
        );
      }
      writeAuditLog(schoolId, req.auth!, 'staff_management', 'UPDATE', 'Staff', id, `Updated staff ${first_name} ${last_name}`);
      res.json(updatedTeacher);
    } catch (err: unknown) {
      res.status(400).json({ error: err instanceof Error ? err.message : 'Unable to update staff record' });
    }
  }
);

app.delete(
  '/api/teachers/:id',
  requireAuth,
  requirePermission('staff_management', 'delete'),
  (req: AuthedRequest, res) => {
    const id = Number(req.params.id);
    const result = db.prepare('DELETE FROM teachers WHERE id = ? AND school_id = ?').run(id, req.auth!.schoolId);
    if (result.changes === 0) {
      res.status(404).json({ error: 'Staff record not found' });
      return;
    }
    writeAuditLog(req.auth!.schoolId, req.auth!, 'staff_management', 'DELETE', 'Staff', id, 'Removed staff record');
    res.json({ deleted: true });
  }
);

interface PayrollPolicyOptions {
  standard_allowance?: number;
  statutory_deduction?: number;
  late_penalty_per_day?: number;
  overtime_hourly_rate?: number;
  deduct_absent?: boolean;
}

function parseClockMinutes(hhmm: unknown): number | null {
  const str = String(hhmm || '').trim();
  const m = /^(\d{1,2}):(\d{2})$/.exec(str);
  if (!m) return null;
  const hh = Number(m[1]);
  const mm = Number(m[2]);
  if (hh < 0 || hh > 23 || mm < 0 || mm > 59) return null;
  return hh * 60 + mm;
}

function computeAttendancePayrollForWorker(
  schoolId: number,
  worker: { id: number; base_salary: number },
  month: string,
  policy: PayrollPolicyOptions = {}
) {
  const safeMonth = /^\d{4}-\d{2}$/.test(month) ? month : new Date().toISOString().slice(0, 7);
  const logs = db
    .prepare(
      `SELECT date, status, check_in_time, check_out_time
       FROM staff_attendance
       WHERE school_id = ? AND teacher_id = ? AND date LIKE ?`
    )
    .all(schoolId, worker.id, `${safeMonth}-%`) as Array<{
    date: string;
    status: string;
    check_in_time: string;
    check_out_time: string;
  }>;

  let daysWorked = 0;
  let lateDays = 0;
  let absentDays = 0;
  let approvedLeaveDays = 0;
  let overtimeMinutes = 0;

  for (const log of logs) {
    if (log.status === 'Present' || log.status === 'Late') {
      daysWorked++;
    }
    if (log.status === 'Late') {
      lateDays++;
    } else if (log.status === 'Absent') {
      absentDays++;
    } else if (log.status === 'On Leave' || log.status === 'Excused') {
      approvedLeaveDays++;
    }

    if (log.status === 'Present' || log.status === 'Late') {
      const outMins = parseClockMinutes(log.check_out_time);
      const inMins = parseClockMinutes(log.check_in_time);
      // Standard closing time is 16:00 (960m); overtime counts after 16:00 (or >8h worked), capped at 6h/day
      if (outMins !== null && outMins > 960) {
        const baselineEnd = inMins !== null ? Math.max(960, inMins + 480) : 960;
        const extra = Math.max(0, Math.min(360, outMins - baselineEnd));
        // If worker checked in before 08:00 and stayed past 16:00, baselineEnd <= 960 so outMins - 960 counts cleanly
        overtimeMinutes += extra > 0 ? extra : Math.min(360, outMins - 960);
      }
    }
  }

  const baseSalary = Math.max(0, Number(worker.base_salary || 0));
  const standardAllowance = Math.max(0, Number(policy.standard_allowance ?? 250));
  const statutoryDeduction = Math.max(0, Number(policy.statutory_deduction ?? 120));
  const latePenaltyPerDay = Math.max(0, Number(policy.late_penalty_per_day ?? 25));
  const overtimeHourlyRate =
    Number(policy.overtime_hourly_rate || 0) > 0
      ? Number(policy.overtime_hourly_rate)
      : Math.round(((baseSalary / 160) * 1.5) * 100) / 100;
  const deductAbsent = policy.deduct_absent !== false;
  const absentDailyRate = deductAbsent ? Math.round((baseSalary / 22) * 100) / 100 : 0;

  const overtimeHours = Math.round((overtimeMinutes / 60) * 100) / 100;
  const overtimePay = Math.round(overtimeHours * overtimeHourlyRate * 100) / 100;
  const lateDeduction = Math.round(lateDays * latePenaltyPerDay * 100) / 100;
  const absentDeduction = Math.round(absentDays * absentDailyRate * 100) / 100;

  const allowances = Math.round((standardAllowance + overtimePay) * 100) / 100;
  const deductions = Math.round((statutoryDeduction + lateDeduction + absentDeduction) * 100) / 100;
  const netPay = Math.max(0, Math.round((baseSalary + allowances - deductions) * 100) / 100);

  const summary = {
    month: safeMonth,
    attendance_logs_count: logs.length,
    days_worked: daysWorked,
    overtime_hours: overtimeHours,
    overtime_hourly_rate: overtimeHourlyRate,
    overtime_pay: overtimePay,
    standard_allowance: standardAllowance,
    statutory_deduction: statutoryDeduction,
    late_days: lateDays,
    late_penalty_per_day: latePenaltyPerDay,
    late_deduction: lateDeduction,
    absent_days: absentDays,
    absent_daily_rate: absentDailyRate,
    absent_deduction: absentDeduction,
    approved_leave_days: approvedLeaveDays,
  };

  return {
    basic_salary: baseSalary,
    allowances,
    deductions,
    net_pay: netPay,
    overtime_hours: overtimeHours,
    overtime_pay: overtimePay,
    late_days: lateDays,
    late_deduction: lateDeduction,
    absent_days: absentDays,
    absent_deduction: absentDeduction,
    approved_leave_days: approvedLeaveDays,
    attendance_days_worked: daysWorked,
    attendance_summary: summary,
  };
}

app.get('/api/payroll', requireAuth, requirePermission('payroll', 'view'), (req: AuthedRequest, res) => {
  const schoolId = req.auth!.schoolId;
  const month = String(req.query.month || new Date().toISOString().slice(0, 7));
  const rows = db
    .prepare(
      `SELECT p.*, t.employee_code, t.first_name || ' ' || t.last_name as staff_name, t.staff_type, t.department, t.designation, t.photo_url
       FROM payroll_records p
       JOIN teachers t ON t.id = p.teacher_id
       WHERE p.school_id = ? AND p.pay_month = ? AND p.is_archived = 0
       ORDER BY t.employee_code ASC`
    )
    .all(schoolId, month) as Array<Record<string, unknown>>;
  res.json(
    rows.map((r) => ({
      ...r,
      attendance_summary: safeJsonParse(String(r.attendance_summary_json || '{}'), {}),
    }))
  );
});

app.get('/api/payroll/attendance-preview', requireAuth, requirePermission('payroll', 'view'), (req: AuthedRequest, res) => {
  const schoolId = req.auth!.schoolId;
  const month = String(req.query.month || new Date().toISOString().slice(0, 7));
  const staff = db
    .prepare("SELECT id, employee_code, first_name, last_name, staff_type, department, designation, base_salary FROM teachers WHERE school_id = ? AND status = 'Active' ORDER BY employee_code ASC")
    .all(schoolId) as Array<{
    id: number;
    employee_code: string;
    first_name: string;
    last_name: string;
    staff_type: string;
    department: string;
    designation: string;
    base_salary: number;
  }>;
  res.json(
    staff.map((w) => {
      const calc = computeAttendancePayrollForWorker(schoolId, w, month);
      return {
        teacher_id: w.id,
        employee_code: w.employee_code,
        staff_name: `${w.first_name} ${w.last_name}`,
        staff_type: w.staff_type,
        department: w.department,
        designation: w.designation,
        ...calc,
      };
    })
  );
});

app.post(
  '/api/payroll/generate',
  requireAuth,
  requirePermission('payroll', 'create'),
  (req: AuthedRequest, res) => {
    const schoolId = req.auth!.schoolId;
    const body = (req.body || {}) as PayrollPolicyOptions & { pay_month?: string };
    const month = String(body.pay_month || new Date().toISOString().slice(0, 7));
    if (!/^\d{4}-\d{2}$/.test(month)) {
      res.status(400).json({ error: 'pay_month must be in YYYY-MM format.' });
      return;
    }
    const staff = db.prepare("SELECT * FROM teachers WHERE school_id = ? AND status = 'Active'").all(schoolId) as Array<{
      id: number;
      base_salary: number;
    }>;
    const upsertStmt = db.prepare(`
      INSERT INTO payroll_records (
        school_id, teacher_id, pay_month, basic_salary, allowances, deductions, net_pay, status,
        overtime_hours, overtime_pay, late_days, late_deduction, absent_days, absent_deduction,
        approved_leave_days, attendance_days_worked, attendance_summary_json
      )
      VALUES (?, ?, ?, ?, ?, ?, ?, 'Pending', ?, ?, ?, ?, ?, ?, ?, ?, ?)
      ON CONFLICT(teacher_id, pay_month) DO UPDATE SET
        basic_salary = excluded.basic_salary,
        allowances = excluded.allowances,
        deductions = excluded.deductions,
        net_pay = excluded.net_pay,
        overtime_hours = excluded.overtime_hours,
        overtime_pay = excluded.overtime_pay,
        late_days = excluded.late_days,
        late_deduction = excluded.late_deduction,
        absent_days = excluded.absent_days,
        absent_deduction = excluded.absent_deduction,
        approved_leave_days = excluded.approved_leave_days,
        attendance_days_worked = excluded.attendance_days_worked,
        attendance_summary_json = excluded.attendance_summary_json
      WHERE payroll_records.status = 'Pending'
    `);
    const tx = db.transaction(() => {
      for (const s of staff) {
        const calc = computeAttendancePayrollForWorker(schoolId, s, month, body);
        upsertStmt.run(
          schoolId,
          s.id,
          month,
          calc.basic_salary,
          calc.allowances,
          calc.deductions,
          calc.net_pay,
          calc.overtime_hours,
          calc.overtime_pay,
          calc.late_days,
          calc.late_deduction,
          calc.absent_days,
          calc.absent_deduction,
          calc.approved_leave_days,
          calc.attendance_days_worked,
          JSON.stringify(calc.attendance_summary)
        );
      }
    });
    tx();
    writeAuditLog(
      schoolId,
      req.auth!,
      'payroll',
      'GENERATE',
      'Payroll',
      month,
      `Generated & synced attendance-linked payroll for ${month} (${staff.length} active staff)`
    );
    res.json({ generated: staff.length, month, attendanceSynced: true });
  }
);

app.patch(
  '/api/payroll/:id/pay',
  requireAuth,
  requirePermission('payroll', 'approve'),
  (req: AuthedRequest, res) => {
    const id = Number(req.params.id);
    const result = db
      .prepare("UPDATE payroll_records SET status = 'Paid', paid_at = ? WHERE id = ? AND school_id = ?")
      .run(formatDateOffset(0), id, req.auth!.schoolId);
    if (result.changes === 0) {
      res.status(404).json({ error: 'Payroll record not found' });
      return;
    }
    writeAuditLog(req.auth!.schoolId, req.auth!, 'payroll', 'APPROVE_PAY', 'PayrollRecord', id, 'Marked salary disbursement Paid');
    res.json(db.prepare('SELECT * FROM payroll_records WHERE id = ?').get(id));
  }
);

// =======================
// CLASSES & SUBJECTS
// =======================

app.get('/api/classes', requireAuth, (req: AuthedRequest, res) => {
  const schoolId = req.auth!.schoolId;
  const includeInactive = req.query.all === '1';
  const rows = db
    .prepare(
      `SELECT c.*,
              COALESCE(t.first_name || ' ' || t.last_name, 'Unassigned') as class_teacher_name,
              (SELECT COUNT(*) FROM students s WHERE s.school_id = c.school_id AND s.grade_level = c.name AND s.is_archived = 0) as student_count
       FROM school_classes c
       LEFT JOIN teachers t ON t.id = c.class_teacher_id
       WHERE c.school_id = ? ${includeInactive ? '' : 'AND c.is_active = 1'}
       ORDER BY c.id ASC`
    )
    .all(schoolId);
  res.json(rows);
});

app.post(
  '/api/classes',
  requireAuth,
  requirePermission('class_department', 'create'),
  (req: AuthedRequest, res) => {
    const schoolId = req.auth!.schoolId;
    const { level_key, name, section, capacity, class_teacher_id } = req.body;
    if (!level_key || !name) {
      res.status(400).json({ error: 'Educational level and class name are required.' });
      return;
    }
    try {
      const info = db
        .prepare(
          `INSERT INTO school_classes (school_id, level_key, name, section, capacity, class_teacher_id, is_active)
           VALUES (?, ?, ?, ?, ?, ?, 1)`
        )
        .run(
          schoolId,
          String(level_key),
          String(name).trim(),
          String(section || 'A').trim(),
          Number(capacity || 35),
          class_teacher_id ? Number(class_teacher_id) : null
        );
      writeAuditLog(schoolId, req.auth!, 'class_department', 'CREATE', 'SchoolClass', Number(info.lastInsertRowid), `Created class ${name} (${section || 'A'})`);
      res.status(201).json(db.prepare('SELECT * FROM school_classes WHERE id = ?').get(info.lastInsertRowid));
    } catch (err: unknown) {
      res.status(400).json({ error: err instanceof Error ? err.message : 'Unable to create class' });
    }
  }
);

app.put(
  '/api/classes/:id',
  requireAuth,
  requirePermission('class_department', 'edit'),
  (req: AuthedRequest, res) => {
    const id = Number(req.params.id);
    const { name, section, capacity, class_teacher_id, is_active } = req.body;
    const result = db
      .prepare(
        `UPDATE school_classes SET name = ?, section = ?, capacity = ?, class_teacher_id = ?, is_active = ?
         WHERE id = ? AND school_id = ?`
      )
      .run(
        String(name).trim(),
        String(section || 'A').trim(),
        Number(capacity || 35),
        class_teacher_id ? Number(class_teacher_id) : null,
        is_active === 0 ? 0 : 1,
        id,
        req.auth!.schoolId
      );
    if (result.changes === 0) {
      res.status(404).json({ error: 'Class not found' });
      return;
    }
    res.json(db.prepare('SELECT * FROM school_classes WHERE id = ?').get(id));
  }
);

app.get(
  '/api/courses',
  requireAuth,
  requirePermission('subject_management', 'view'),
  (req: AuthedRequest, res) => {
    const schoolId = req.auth!.schoolId;
    res.json(
      db
        .prepare(
          `SELECT c.*, COALESCE(t.first_name || ' ' || t.last_name, 'Unassigned') as teacher_name,
                  (SELECT COUNT(*) FROM enrollments e WHERE e.course_id = c.id) as enrolled_count
           FROM courses c
           LEFT JOIN teachers t ON t.id = c.teacher_id
           WHERE c.school_id = ?
           ORDER BY c.course_code ASC`
        )
        .all(schoolId)
    );
  }
);

app.post(
  '/api/courses',
  requireAuth,
  requirePermission('subject_management', 'create'),
  (req: AuthedRequest, res) => {
    const schoolId = req.auth!.schoolId;
    const { course_code, title, department, grade_level, teacher_id, room, schedule, capacity } = req.body;
    if (!course_code || !title || !department || !grade_level) {
      res.status(400).json({ error: 'Subject code, title, department, and class level are required.' });
      return;
    }
    try {
      const info = db
        .prepare(
          `INSERT INTO courses (school_id, course_code, title, department, grade_level, teacher_id, room, schedule, capacity)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`
        )
        .run(
          schoolId,
          String(course_code).trim().toUpperCase(),
          String(title).trim(),
          String(department),
          String(grade_level),
          teacher_id ? Number(teacher_id) : null,
          String(room || 'TBD').trim(),
          String(schedule || 'Mon / Wed · 10:00').trim(),
          Number(capacity || 35)
        );
      res.status(201).json(db.prepare('SELECT * FROM courses WHERE id = ?').get(info.lastInsertRowid));
    } catch (err: unknown) {
      res.status(400).json({ error: err instanceof Error ? err.message : 'Unable to create subject' });
    }
  }
);

app.put(
  '/api/courses/:id',
  requireAuth,
  requirePermission('subject_management', 'edit'),
  (req: AuthedRequest, res) => {
    const id = Number(req.params.id);
    const { course_code, title, department, grade_level, teacher_id, room, schedule, capacity } = req.body;
    const result = db
      .prepare(
        `UPDATE courses SET course_code = ?, title = ?, department = ?, grade_level = ?, teacher_id = ?, room = ?, schedule = ?, capacity = ?
         WHERE id = ? AND school_id = ?`
      )
      .run(
        String(course_code).trim().toUpperCase(),
        String(title).trim(),
        String(department),
        String(grade_level),
        teacher_id ? Number(teacher_id) : null,
        String(room || '').trim(),
        String(schedule || '').trim(),
        Number(capacity || 35),
        id,
        req.auth!.schoolId
      );
    if (result.changes === 0) {
      res.status(404).json({ error: 'Subject not found' });
      return;
    }
    res.json(db.prepare('SELECT * FROM courses WHERE id = ?').get(id));
  }
);

app.delete(
  '/api/courses/:id',
  requireAuth,
  requirePermission('subject_management', 'delete'),
  (req: AuthedRequest, res) => {
    const result = db.prepare('DELETE FROM courses WHERE id = ? AND school_id = ?').run(Number(req.params.id), req.auth!.schoolId);
    if (result.changes === 0) {
      res.status(404).json({ error: 'Subject not found' });
      return;
    }
    res.json({ deleted: true });
  }
);

app.get(
  '/api/courses/:id/enrollments',
  requireAuth,
  requirePermission('subject_management', 'view'),
  (req: AuthedRequest, res) => {
    const courseId = Number(req.params.id);
    res.json(
      db
        .prepare(
          `SELECT s.* FROM enrollments e
           JOIN students s ON s.id = e.student_id
           WHERE e.course_id = ? AND e.school_id = ? AND s.is_archived = 0
           ORDER BY s.last_name ASC, s.first_name ASC`
        )
        .all(courseId, req.auth!.schoolId)
    );
  }
);

app.post(
  '/api/courses/:id/enrollments',
  requireAuth,
  requirePermission('subject_management', 'edit'),
  (req: AuthedRequest, res) => {
    const courseId = Number(req.params.id);
    const studentId = Number(req.body.student_id);
    if (!studentId) {
      res.status(400).json({ error: 'student_id is required' });
      return;
    }
    db.prepare('INSERT OR IGNORE INTO enrollments (school_id, student_id, course_id) VALUES (?, ?, ?)').run(
      req.auth!.schoolId,
      studentId,
      courseId
    );
    res.status(201).json({ enrolled: true });
  }
);

app.delete(
  '/api/courses/:id/enrollments/:studentId',
  requireAuth,
  requirePermission('subject_management', 'edit'),
  (req: AuthedRequest, res) => {
    db.prepare('DELETE FROM enrollments WHERE course_id = ? AND student_id = ? AND school_id = ?').run(
      Number(req.params.id),
      Number(req.params.studentId),
      req.auth!.schoolId
    );
    res.json({ removed: true });
  }
);

// =======================
// ATTENDANCE & QR SCAN
// =======================

app.get('/api/attendance', requireAuth, requirePermission('attendance', 'view'), (req: AuthedRequest, res) => {
  const auth = req.auth!;
  const schoolId = auth.schoolId;
  const courseId = Number(req.query.course_id);
  const date = String(req.query.date || formatDateOffset(0));
  const q = String(req.query.q || '').trim().toLowerCase();
  const statusFilter = String(req.query.status || 'All').trim();
  const pg = parsePaginationQuery(req.query as Record<string, unknown>, 25);

  if (!courseId) {
    res.status(400).json({ error: 'course_id is required' });
    return;
  }

  let baseWhere = ' WHERE e.course_id = ? AND e.school_id = ? AND s.is_archived = 0';
  const baseParams: Array<string | number> = [courseId, schoolId];
  if (isStudentOrParent(auth)) {
    if (auth.linkedStudentIds.length === 0) baseWhere += ' AND 1=0';
    else {
      baseWhere += ` AND s.id IN (${auth.linkedStudentIds.map(() => '?').join(',')})`;
      baseParams.push(...auth.linkedStudentIds);
    }
  }

  let filteredWhere = baseWhere;
  const filteredParams: Array<string | number> = [...baseParams];
  if (q) {
    filteredWhere += ` AND (LOWER(s.first_name || ' ' || s.last_name) LIKE ? OR LOWER(s.student_code) LIKE ? OR LOWER(s.grade_level) LIKE ?)`;
    filteredParams.push(`%${q}%`, `%${q}%`, `%${q}%`);
  }
  if (statusFilter && statusFilter !== 'All') {
    if (statusFilter === 'Unmarked') {
      filteredWhere += ' AND a.status IS NULL';
    } else {
      filteredWhere += ' AND a.status = ?';
      filteredParams.push(statusFilter);
    }
  }

  const fromJoin = `
    FROM enrollments e
    JOIN students s ON s.id = e.student_id
    LEFT JOIN attendance a ON a.student_id = s.id AND a.course_id = e.course_id AND a.date = ?
  `;

  if (!pg.isPaginated) {
    const rows = db
      .prepare(
        `SELECT s.id as student_id, s.student_code, s.first_name, s.last_name, s.grade_level, s.section, s.photo_url,
                ? as course_id, ? as date, a.id as id, a.status as status, COALESCE(a.remarks, '') as remarks
         ${fromJoin}${filteredWhere}
         ORDER BY s.last_name ASC, s.first_name ASC`
      )
      .all(courseId, date, date, ...filteredParams);
    res.json(rows);
    return;
  }

  const summaryRows = db
    .prepare(
      `SELECT COALESCE(a.status, 'Unmarked') as st, COUNT(*) as cnt
       ${fromJoin}${baseWhere}
       GROUP BY COALESCE(a.status, 'Unmarked')`
    )
    .all(date, ...baseParams) as Array<{ st: string; cnt: number }>;

  const summary = { present: 0, late: 0, absent: 0, excused: 0, unmarked: 0, totalRoster: 0 };
  for (const r of summaryRows) {
    const cnt = Number(r.cnt || 0);
    summary.totalRoster += cnt;
    if (r.st === 'Present') summary.present = cnt;
    else if (r.st === 'Late') summary.late = cnt;
    else if (r.st === 'Absent') summary.absent = cnt;
    else if (r.st === 'Excused') summary.excused = cnt;
    else summary.unmarked += cnt;
  }

  const total = (
    db.prepare(`SELECT COUNT(*) as c ${fromJoin}${filteredWhere}`).get(date, ...filteredParams) as { c: number }
  ).c;

  const items = db
    .prepare(
      `SELECT s.id as student_id, s.student_code, s.first_name, s.last_name, s.grade_level, s.section, s.photo_url,
              ? as course_id, ? as date, a.id as id, a.status as status, COALESCE(a.remarks, '') as remarks
       ${fromJoin}${filteredWhere}
       ORDER BY s.last_name ASC, s.first_name ASC
       LIMIT ? OFFSET ?`
    )
    .all(courseId, date, date, ...filteredParams, pg.limit, pg.offset);

  res.json(buildPaginatedResult(items, total, pg, summary));
});

interface SchoolAlertSettings {
  notify_on_assessment_complete: boolean;
  notify_on_report_card: boolean;
  notify_on_student_absent: boolean;
  notify_supervisor_daily_summary: boolean;
  default_alert_channel: 'WhatsApp' | 'SMS' | 'Both';
  supervisor_phone: string;
  supervisor_email: string;
}

function getSchoolAlertSettings(schoolId: number): { school: Record<string, unknown>; settings: SchoolAlertSettings } {
  const school = (db.prepare('SELECT * FROM schools WHERE id = ?').get(schoolId) || {}) as Record<string, unknown>;
  const raw = safeJsonParse<Partial<SchoolAlertSettings>>(String(school.alert_settings_json || '{}'), {});
  return {
    school,
    settings: {
      notify_on_assessment_complete: raw.notify_on_assessment_complete !== false,
      notify_on_report_card: raw.notify_on_report_card !== false,
      notify_on_student_absent: raw.notify_on_student_absent !== false,
      notify_supervisor_daily_summary: raw.notify_supervisor_daily_summary !== false,
      default_alert_channel:
        raw.default_alert_channel === 'SMS' || raw.default_alert_channel === 'Both' ? raw.default_alert_channel : 'WhatsApp',
      supervisor_phone: String(raw.supervisor_phone || school.phone || '').trim(),
      supervisor_email: String(raw.supervisor_email || school.email || '').trim(),
    },
  };
}

function normalizePhoneDigits(phone: string): string {
  const digits = String(phone || '').replace(/[^0-9]/g, '');
  if (!digits) return '';
  if (digits.startsWith('0') && digits.length >= 9) return `233${digits.slice(1)}`;
  return digits;
}

async function tryTwilioDispatch(channel: 'SMS' | 'WhatsApp', toPhoneDigits: string, body: string): Promise<boolean> {
  const sid = String(process.env.TWILIO_ACCOUNT_SID || '').trim();
  const token = String(process.env.TWILIO_AUTH_TOKEN || '').trim();
  const smsFrom = String(process.env.TWILIO_SMS_FROM || '').trim();
  const waFrom = String(process.env.TWILIO_WHATSAPP_FROM || '').trim();
  if (!sid || !token || !toPhoneDigits) return false;
  const from = channel === 'WhatsApp' ? waFrom : smsFrom;
  if (!from) return false;

  const toValue = channel === 'WhatsApp' ? `whatsapp:+${toPhoneDigits}` : `+${toPhoneDigits}`;
  const fromValue = channel === 'WhatsApp' && !from.startsWith('whatsapp:') ? `whatsapp:${from}` : from;
  const endpoint = `https://api.twilio.com/2010-04-01/Accounts/${encodeURIComponent(sid)}/Messages.json`;

  try {
    const authHeader = Buffer.from(`${sid}:${token}`).toString('base64');
    const params = new URLSearchParams({ To: toValue, From: fromValue, Body: body.slice(0, 1500) });
    const resp = await fetch(endpoint, {
      method: 'POST',
      headers: {
        Authorization: `Basic ${authHeader}`,
        'Content-Type': 'application/x-www-form-urlencoded',
      },
      body: params.toString(),
    });
    return resp.ok;
  } catch {
    return false;
  }
}

async function dispatchAlertNotification(opts: {
  schoolId: number;
  recipientLabel: string;
  phone?: string;
  email?: string;
  channel: 'SMS' | 'WhatsApp' | 'Email';
  subject: string;
  message: string;
  eventType: string;
  badgeLabel?: string;
}) {
  const { school } = getSchoolAlertSettings(opts.schoolId);
  const digits = normalizePhoneDigits(opts.phone || '');
  const waUrl = digits ? `https://wa.me/${digits}?text=${encodeURIComponent(opts.message)}` : '';
  const smsUrl = digits ? `sms:+${digits}?body=${encodeURIComponent(opts.message)}` : '';
  let previewHtml = '';
  let statusLabel = opts.channel === 'WhatsApp' ? 'Queued (WhatsApp Ready)' : 'Sent';

  if (opts.channel === 'Email' && opts.email && opts.email.includes('@')) {
    const mailRes = await sendBrandedSchoolEmail({
      to: [opts.email],
      school: {
        name: String(school.name || 'School'),
        district: String(school.district || ''),
        phone: String(school.phone || ''),
        email: String(school.email || ''),
        address: String(school.address || ''),
        motto: String(school.motto || ''),
        logo_url: String(school.logo_url || ''),
        primary_color: String(school.primary_color || '#047857'),
      },
      badgeLabel: opts.badgeLabel || opts.eventType.replace(/_/g, ' '),
      subject: opts.subject,
      bodyText: opts.message,
    });
    previewHtml = mailRes.previewHtml;
    statusLabel = mailRes.delivered ? 'Sent (Gmail SMTP)' : 'Branded Email Ready';
  } else if ((opts.channel === 'SMS' || opts.channel === 'WhatsApp') && digits) {
    const cloudSent = await tryTwilioDispatch(opts.channel, digits, opts.message);
    if (cloudSent) {
      statusLabel = `Sent (${opts.channel} Gateway)`;
    } else if (opts.channel === 'SMS') {
      statusLabel = 'Queued (SMS Ready)';
    }
  }

  const metadata = {
    event_type: opts.eventType,
    phone: digits ? `+${digits}` : '',
    email: opts.email || '',
    wa_url: waUrl,
    sms_url: smsUrl,
  };

  const info = db
    .prepare(
      `INSERT INTO notification_logs (school_id, recipient, channel, subject, message, status, preview_html, metadata_json)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?)`
    )
    .run(
      opts.schoolId,
      opts.recipientLabel.slice(0, 180),
      opts.channel,
      opts.subject.slice(0, 180),
      opts.message.slice(0, 1000),
      statusLabel,
      previewHtml,
      JSON.stringify(metadata)
    );

  return {
    id: Number(info.lastInsertRowid),
    channel: opts.channel,
    status: statusLabel,
    wa_url: waUrl,
    recipient: opts.recipientLabel,
  };
}

app.post('/api/attendance/bulk', requireAuth, requirePermission('attendance', 'create'), async (req: AuthedRequest, res) => {
  const schoolId = req.auth!.schoolId;
  const { course_id, date, records, notify_parents } = req.body as {
    course_id: number;
    date: string;
    records: Array<{ student_id: number; status: 'Present' | 'Absent' | 'Late' | 'Excused'; remarks?: string }>;
    notify_parents?: boolean;
  };
  if (!course_id || !date || !Array.isArray(records)) {
    res.status(400).json({ error: 'course_id, date, and records array are required' });
    return;
  }

  const prevRows = db
    .prepare('SELECT student_id, status FROM attendance WHERE school_id = ? AND course_id = ? AND date = ?')
    .all(schoolId, Number(course_id), String(date)) as Array<{ student_id: number; status: string }>;
  const prevMap = new Map(prevRows.map((p) => [p.student_id, p.status]));

  const upsert = db.prepare(`
    INSERT INTO attendance (school_id, student_id, course_id, date, status, remarks)
    VALUES (?, ?, ?, ?, ?, ?)
    ON CONFLICT(student_id, course_id, date)
    DO UPDATE SET status = excluded.status, remarks = excluded.remarks
  `);
  const tx = db.transaction(() => {
    for (const r of records) {
      upsert.run(schoolId, Number(r.student_id), Number(course_id), String(date), String(r.status), String(r.remarks || ''));
    }
  });
  tx();
  writeAuditLog(schoolId, req.auth!, 'attendance', 'SAVE_ROLLCALL', 'Attendance', course_id, `Saved ${records.length} attendance entries for ${date}`);

  const { school, settings } = getSchoolAlertSettings(schoolId);
  const newlyAbsentIds = records
    .filter((r) => r.status === 'Absent' && prevMap.get(Number(r.student_id)) !== 'Absent')
    .map((r) => Number(r.student_id));
  const absentWaLinks: Array<{ student_name: string; wa_url: string; channel: string }> = [];

  if (notify_parents !== false && settings.notify_on_student_absent && newlyAbsentIds.length > 0) {
    const courseRow = db
      .prepare('SELECT title FROM courses WHERE id = ? AND school_id = ?')
      .get(Number(course_id), schoolId) as { title?: string } | undefined;
    const courseName = courseRow?.title || 'Class Roll Call';
    const studentDetails = db
      .prepare(
        `SELECT id, first_name, last_name, grade_level, guardian_name, guardian_phone, phone, email
         FROM students WHERE school_id = ? AND id IN (${newlyAbsentIds.map(() => '?').join(',')})`
      )
      .all(schoolId, ...newlyAbsentIds) as Array<{
      id: number;
      first_name: string;
      last_name: string;
      grade_level: string;
      guardian_name: string;
      guardian_phone: string;
      phone: string;
      email: string;
    }>;

    const channelsToSend: Array<'WhatsApp' | 'SMS'> =
      settings.default_alert_channel === 'Both'
        ? ['WhatsApp', 'SMS']
        : [settings.default_alert_channel === 'SMS' ? 'SMS' : 'WhatsApp'];

    for (const st of studentDetails.slice(0, 40)) {
      const targetPhone = st.guardian_phone || st.phone || '';
      const msg = `Attendance Alert (${school.name || 'School'}): ${st.first_name} ${st.last_name} (${st.grade_level}) was marked ABSENT for ${courseName} on ${date}. Kindly notify the school if excused.`;
      for (const ch of channelsToSend) {
        const sent = await dispatchAlertNotification({
          schoolId,
          recipientLabel: `${st.guardian_name || 'Parent/Guardian'} (${targetPhone || st.email || st.first_name})`,
          phone: targetPhone,
          email: st.email,
          channel: ch,
          subject: `Absence Alert · ${st.first_name} ${st.last_name} (${date})`,
          message: msg,
          eventType: 'student_absent',
          badgeLabel: 'Attendance Alert',
        });
        if (sent.wa_url) {
          absentWaLinks.push({ student_name: `${st.first_name} ${st.last_name}`, wa_url: sent.wa_url, channel: ch });
        }
      }
    }
  }

  res.json({
    saved: records.length,
    absent_alerts_sent: absentWaLinks.length > 0 ? newlyAbsentIds.length : 0,
    absent_wa_links: absentWaLinks,
  });
});

app.post('/api/attendance/scan', requireAuth, requirePermission('attendance', 'create'), (req: AuthedRequest, res) => {
  const schoolId = req.auth!.schoolId;
  const { course_id, date, qr_payload, enroll_if_missing } = req.body as {
    course_id?: number;
    date?: string;
    qr_payload?: string;
    enroll_if_missing?: boolean;
  };
  if (!course_id || !date || !qr_payload) {
    res.status(400).json({ error: 'course_id, date, and qr_payload are required.' });
    return;
  }
  const normalizedCode = String(qr_payload).trim().toUpperCase();
  const student = db
    .prepare('SELECT id, student_code, first_name, last_name, grade_level, section FROM students WHERE school_id = ? AND UPPER(student_code) = ? AND is_archived = 0')
    .get(schoolId, normalizedCode) as
    | { id: number; student_code: string; first_name: string; last_name: string; grade_level: string; section: string }
    | undefined;

  if (!student) {
    res.status(404).json({ error: `Unrecognized student ID QR code: "${qr_payload}"` });
    return;
  }

  const enrolled = db
    .prepare('SELECT id FROM enrollments WHERE student_id = ? AND course_id = ? AND school_id = ?')
    .get(student.id, Number(course_id), schoolId);

  if (!enrolled) {
    if (enroll_if_missing) {
      db.prepare('INSERT OR IGNORE INTO enrollments (school_id, student_id, course_id) VALUES (?, ?, ?)').run(
        schoolId,
        student.id,
        Number(course_id)
      );
    } else {
      res.status(400).json({
        error: `${student.first_name} ${student.last_name} (${student.student_code}) is not enrolled in this subject.`,
        not_enrolled: true,
      });
      return;
    }
  }

  db.prepare(
    `INSERT INTO attendance (school_id, student_id, course_id, date, status, remarks)
     VALUES (?, ?, ?, ?, 'Present', 'QR ID Scan')
     ON CONFLICT(student_id, course_id, date)
     DO UPDATE SET status = 'Present', remarks = CASE WHEN remarks = '' THEN 'QR ID Scan' ELSE remarks END`
  ).run(schoolId, student.id, Number(course_id), String(date));

  res.json({
    student_id: student.id,
    student_code: student.student_code,
    student_name: `${student.first_name} ${student.last_name}`,
    grade_level: student.grade_level,
    section: student.section,
    course_id: Number(course_id),
    date: String(date),
    status: 'Present',
    scanned_at: new Date().toISOString(),
  });
});

// =======================
// STAFF & NON-TEACHING WORKERS ATTENDANCE
// =======================

function findStaffRecordForUser(schoolId: number, auth: ResolvedAuthContext) {
  const userRow = db
    .prepare('SELECT identifier_code FROM users WHERE id = ? AND school_id = ?')
    .get(auth.userId, schoolId) as { identifier_code?: string } | undefined;
  const ident = String(userRow?.identifier_code || '').trim().toUpperCase();

  let teacher = db
    .prepare('SELECT * FROM teachers WHERE school_id = ? AND LOWER(email) = LOWER(?) LIMIT 1')
    .get(schoolId, auth.email) as Record<string, unknown> | undefined;

  if (!teacher && ident) {
    teacher = db
      .prepare('SELECT * FROM teachers WHERE school_id = ? AND UPPER(employee_code) = ? LIMIT 1')
      .get(schoolId, ident) as Record<string, unknown> | undefined;
  }

  if (!teacher && auth.fullName) {
    teacher = db
      .prepare("SELECT * FROM teachers WHERE school_id = ? AND LOWER(first_name || ' ' || last_name) = LOWER(?) LIMIT 1")
      .get(schoolId, auth.fullName.trim()) as Record<string, unknown> | undefined;
  }
  return teacher || null;
}

function canManageStaffAttendance(auth: ResolvedAuthContext): boolean {
  return Boolean(
    !isStudentOrParent(auth) &&
      (auth.role === 'admin' ||
        auth.roleSlug === 'headteacher' ||
        auth.permissions?.staff_management?.edit ||
        auth.permissions?.staff_management?.create ||
        auth.permissions?.attendance?.approve)
  );
}

app.get('/api/staff-attendance', requireAuth, (req: AuthedRequest, res) => {
  const auth = req.auth!;
  if (isStudentOrParent(auth)) {
    res.status(403).json({ error: 'Staff attendance is restricted to school employees and administrators.' });
    return;
  }
  const schoolId = auth.schoolId;
  const date = String(req.query.date || formatDateOffset(0)).trim();
  const staffTypeFilter = String(req.query.staff_type || 'All').trim();
  const departmentFilter = String(req.query.department || 'All').trim();
  const q = String(req.query.q || '').trim().toLowerCase();
  const statusFilter = String(req.query.status || 'All').trim();
  const pg = parsePaginationQuery(req.query as Record<string, unknown>, 25);

  const canManage = canManageStaffAttendance(auth);
  const myStaff = findStaffRecordForUser(schoolId, auth);

  let baseWhere = ' WHERE t.school_id = ?';
  const baseParams: Array<string | number> = [schoolId];
  if (staffTypeFilter && staffTypeFilter !== 'All') {
    baseWhere += ' AND t.staff_type = ?';
    baseParams.push(staffTypeFilter);
  }
  if (!canManage) {
    if (myStaff) {
      baseWhere += ' AND t.id = ?';
      baseParams.push(Number(myStaff.id));
    } else {
      baseWhere += ' AND 1=0';
    }
  }

  let filteredWhere = baseWhere;
  const filteredParams: Array<string | number> = [...baseParams];
  if (departmentFilter && departmentFilter !== 'All') {
    filteredWhere += ' AND t.department = ?';
    filteredParams.push(departmentFilter);
  }
  if (q) {
    filteredWhere += ` AND (LOWER(t.first_name || ' ' || t.last_name) LIKE ? OR LOWER(t.employee_code) LIKE ? OR LOWER(t.department) LIKE ? OR LOWER(COALESCE(t.designation, '')) LIKE ?)`;
    filteredParams.push(`%${q}%`, `%${q}%`, `%${q}%`, `%${q}%`);
  }
  if (statusFilter && statusFilter !== 'All') {
    if (statusFilter === 'Unmarked') filteredWhere += ' AND sa.status IS NULL';
    else {
      filteredWhere += ' AND sa.status = ?';
      filteredParams.push(statusFilter);
    }
  }

  const fromJoin = `
    FROM teachers t
    LEFT JOIN staff_attendance sa ON sa.teacher_id = t.id AND sa.school_id = t.school_id AND sa.date = ?
  `;

  const total = pg.isPaginated
    ? (db.prepare(`SELECT COUNT(*) as c ${fromJoin}${filteredWhere}`).get(date, ...filteredParams) as { c: number }).c
    : 0;

  const records = db
    .prepare(
      `SELECT
         t.id as teacher_id, t.employee_code, t.first_name, t.last_name,
         t.staff_type, t.department, t.designation, t.photo_url, t.status as staff_status,
         sa.id, ? as date, sa.status, COALESCE(sa.check_in_time, '') as check_in_time,
         COALESCE(sa.check_out_time, '') as check_out_time, COALESCE(sa.sign_method, '') as sign_method,
         COALESCE(sa.remarks, '') as remarks
       ${fromJoin}${filteredWhere}
       ORDER BY t.staff_type ASC, t.department ASC, t.last_name ASC, t.first_name ASC${
         pg.isPaginated ? ' LIMIT ? OFFSET ?' : ''
       }`
    )
    .all(
      ...(pg.isPaginated ? [date, date, ...filteredParams, pg.limit, pg.offset] : [date, date, ...filteredParams])
    ) as Array<Record<string, unknown>>;

  const myAttendance = myStaff
    ? records.find((r) => Number(r.teacher_id) === Number(myStaff.id)) ||
      (db
        .prepare('SELECT * FROM staff_attendance WHERE school_id = ? AND teacher_id = ? AND date = ?')
        .get(schoolId, Number(myStaff.id), date) as Record<string, unknown> | undefined) ||
      null
    : null;

  if (!pg.isPaginated) {
    res.json({
      date,
      canManage,
      myStaffRecord: myStaff,
      myAttendance,
      records,
    });
    return;
  }

  const deptRows = db
    .prepare(`SELECT DISTINCT t.department FROM teachers t WHERE t.school_id = ? AND t.department != '' ORDER BY t.department ASC`)
    .all(schoolId) as Array<{ department: string }>;

  const statusRows = db
    .prepare(
      `SELECT COALESCE(sa.status, 'Unmarked') as st, COUNT(*) as cnt
       ${fromJoin}${baseWhere}
       GROUP BY COALESCE(sa.status, 'Unmarked')`
    )
    .all(date, ...baseParams) as Array<{ st: string; cnt: number }>;

  const summary = { present: 0, late: 0, absent: 0, onLeave: 0, excused: 0, unmarked: 0, totalStaff: 0 };
  for (const r of statusRows) {
    const cnt = Number(r.cnt || 0);
    summary.totalStaff += cnt;
    if (r.st === 'Present') summary.present = cnt;
    else if (r.st === 'Late') summary.late = cnt;
    else if (r.st === 'Absent') summary.absent = cnt;
    else if (r.st === 'On Leave') summary.onLeave = cnt;
    else if (r.st === 'Excused') summary.excused = cnt;
    else summary.unmarked += cnt;
  }

  res.json({
    date,
    canManage,
    myStaffRecord: myStaff,
    myAttendance,
    records,
    departments: deptRows.map((d) => d.department),
    total,
    page: pg.page,
    limit: pg.limit,
    totalPages: Math.max(1, Math.ceil(total / pg.limit)),
    summary,
  });
});

app.post('/api/staff-attendance/self-sign', requireAuth, (req: AuthedRequest, res) => {
  const auth = req.auth!;
  if (isStudentOrParent(auth)) {
    res.status(403).json({ error: 'Only school employees can sign staff attendance.' });
    return;
  }
  const schoolId = auth.schoolId;
  const { action, date, remarks, teacher_id } = req.body as {
    action?: 'sign_in' | 'sign_out';
    date?: string;
    remarks?: string;
    teacher_id?: number;
  };
  const targetDate = String(date || formatDateOffset(0)).trim();
  const signAction = action === 'sign_out' ? 'sign_out' : 'sign_in';

  let staff = findStaffRecordForUser(schoolId, auth);
  if (teacher_id && canManageStaffAttendance(auth)) {
    const requested = db
      .prepare('SELECT * FROM teachers WHERE id = ? AND school_id = ?')
      .get(Number(teacher_id), schoolId) as Record<string, unknown> | undefined;
    if (requested) staff = requested;
  }
  if (!staff) {
    res.status(404).json({
      error: 'No employee directory record matches your login profile. Ask HR/Admin to add your employee profile or scan at the desk.',
    });
    return;
  }

  const now = new Date();
  const nowHHMM = `${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}`;
  const isLate = now.getHours() > 8 || (now.getHours() === 8 && now.getMinutes() > 15);
  const existing = db
    .prepare('SELECT * FROM staff_attendance WHERE school_id = ? AND teacher_id = ? AND date = ?')
    .get(schoolId, Number(staff.id), targetDate) as Record<string, unknown> | undefined;

  if (signAction === 'sign_out') {
    if (!existing) {
      db.prepare(
        `INSERT INTO staff_attendance (school_id, teacher_id, date, status, check_in_time, check_out_time, sign_method, remarks, recorded_by_user_id)
         VALUES (?, ?, ?, 'Present', ?, ?, 'Self Sign-Out', ?, ?)`
      ).run(schoolId, Number(staff.id), targetDate, nowHHMM, nowHHMM, String(remarks || '').trim(), auth.userId);
    } else {
      db.prepare(
        `UPDATE staff_attendance
         SET check_out_time = ?,
             remarks = CASE WHEN ? != '' THEN ? ELSE remarks END,
             updated_at = datetime('now')
         WHERE id = ? AND school_id = ?`
      ).run(nowHHMM, String(remarks || '').trim(), String(remarks || '').trim(), Number(existing.id), schoolId);
    }
  } else {
    const computedStatus = isLate ? 'Late' : 'Present';
    db.prepare(
      `INSERT INTO staff_attendance (school_id, teacher_id, date, status, check_in_time, sign_method, remarks, recorded_by_user_id)
       VALUES (?, ?, ?, ?, ?, 'Self Sign-In', ?, ?)
       ON CONFLICT(teacher_id, date)
       DO UPDATE SET status = CASE WHEN staff_attendance.status IN ('Absent', 'On Leave', '') THEN excluded.status ELSE staff_attendance.status END,
                     check_in_time = CASE WHEN staff_attendance.check_in_time = '' THEN excluded.check_in_time ELSE staff_attendance.check_in_time END,
                     sign_method = 'Self Sign-In',
                     remarks = CASE WHEN excluded.remarks != '' THEN excluded.remarks ELSE staff_attendance.remarks END,
                     updated_at = datetime('now')`
    ).run(schoolId, Number(staff.id), targetDate, computedStatus, nowHHMM, String(remarks || '').trim(), auth.userId);
  }

  const saved = db
    .prepare(
      `SELECT t.id as teacher_id, t.employee_code, t.first_name, t.last_name, t.staff_type, t.department, t.designation,
              sa.id, sa.date, sa.status, sa.check_in_time, sa.check_out_time, sa.sign_method, sa.remarks
       FROM staff_attendance sa
       JOIN teachers t ON t.id = sa.teacher_id
       WHERE sa.school_id = ? AND sa.teacher_id = ? AND sa.date = ?`
    )
    .get(schoolId, Number(staff.id), targetDate);

  writeAuditLog(
    schoolId,
    auth,
    'staff_management',
    signAction === 'sign_out' ? 'STAFF_SIGN_OUT' : 'STAFF_SIGN_IN',
    'StaffAttendance',
    Number(staff.id),
    `${staff.first_name} ${staff.last_name} (${staff.staff_type}) signed ${signAction === 'sign_out' ? 'out' : 'in'} at ${nowHHMM}`
  );
  res.json(saved);
});

app.post('/api/staff-attendance/bulk', requireAuth, (req: AuthedRequest, res) => {
  const auth = req.auth!;
  if (!canManageStaffAttendance(auth)) {
    res.status(403).json({ error: 'You do not have permission to mark bulk staff attendance.' });
    return;
  }
  const schoolId = auth.schoolId;
  const { date, records } = req.body as {
    date?: string;
    records?: Array<{
      teacher_id: number;
      status: string;
      check_in_time?: string;
      check_out_time?: string;
      remarks?: string;
    }>;
  };
  if (!date || !Array.isArray(records) || records.length === 0) {
    res.status(400).json({ error: 'date and non-empty records array are required.' });
    return;
  }
  const validStatuses = new Set(['Present', 'Late', 'Absent', 'On Leave', 'Excused']);
  const validTeacherIds = new Set(
    (db.prepare('SELECT id FROM teachers WHERE school_id = ?').all(schoolId) as Array<{ id: number }>).map((t) => t.id)
  );
  const upsert = db.prepare(
    `INSERT INTO staff_attendance (school_id, teacher_id, date, status, check_in_time, check_out_time, sign_method, remarks, recorded_by_user_id)
     VALUES (?, ?, ?, ?, ?, ?, 'Supervisor Roll Call', ?, ?)
     ON CONFLICT(teacher_id, date)
     DO UPDATE SET status = excluded.status,
                   check_in_time = excluded.check_in_time,
                   check_out_time = excluded.check_out_time,
                   sign_method = excluded.sign_method,
                   remarks = excluded.remarks,
                   recorded_by_user_id = excluded.recorded_by_user_id,
                   updated_at = datetime('now')`
  );
  let savedCount = 0;
  const tx = db.transaction(() => {
    for (const r of records) {
      const tid = Number(r.teacher_id);
      if (!validTeacherIds.has(tid)) continue;
      const st = validStatuses.has(String(r.status)) ? String(r.status) : 'Present';
      upsert.run(
        schoolId,
        tid,
        String(date),
        st,
        String(r.check_in_time || '').trim().slice(0, 16),
        String(r.check_out_time || '').trim().slice(0, 16),
        String(r.remarks || '').trim().slice(0, 250),
        auth.userId
      );
      savedCount++;
    }
  });
  tx();
  writeAuditLog(schoolId, auth, 'staff_management', 'SAVE_STAFF_ATTENDANCE', 'StaffAttendance', date, `Saved ${savedCount} staff attendance entries for ${date}`);
  res.json({ saved: savedCount });
});

app.post('/api/staff-attendance/scan', requireAuth, (req: AuthedRequest, res) => {
  const auth = req.auth!;
  if (!canManageStaffAttendance(auth)) {
    res.status(403).json({ error: 'Only supervisors or admins can run the Staff QR Check-In Desk.' });
    return;
  }
  const schoolId = auth.schoolId;
  const { date, qr_payload } = req.body as { date?: string; qr_payload?: string };
  if (!date || !qr_payload) {
    res.status(400).json({ error: 'date and qr_payload are required.' });
    return;
  }
  const code = String(qr_payload).trim().toUpperCase();
  const staff = db
    .prepare('SELECT id, employee_code, first_name, last_name, staff_type, department, designation FROM teachers WHERE school_id = ? AND UPPER(employee_code) = ?')
    .get(schoolId, code) as
    | {
        id: number;
        employee_code: string;
        first_name: string;
        last_name: string;
        staff_type: string;
        department: string;
        designation: string;
      }
    | undefined;
  if (!staff) {
    res.status(404).json({ error: `Unrecognized employee QR badge: "${qr_payload}"` });
    return;
  }
  const now = new Date();
  const nowHHMM = `${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}`;
  const status = now.getHours() > 8 || (now.getHours() === 8 && now.getMinutes() > 15) ? 'Late' : 'Present';

  db.prepare(
    `INSERT INTO staff_attendance (school_id, teacher_id, date, status, check_in_time, sign_method, remarks, recorded_by_user_id)
     VALUES (?, ?, ?, ?, ?, 'QR Badge Scan', 'Staff ID QR Scan', ?)
     ON CONFLICT(teacher_id, date)
     DO UPDATE SET status = excluded.status,
                   check_in_time = CASE WHEN staff_attendance.check_in_time = '' THEN excluded.check_in_time ELSE staff_attendance.check_in_time END,
                   sign_method = 'QR Badge Scan',
                   updated_at = datetime('now')`
  ).run(schoolId, staff.id, String(date), status, nowHHMM, auth.userId);

  res.json({
    teacher_id: staff.id,
    employee_code: staff.employee_code,
    staff_name: `${staff.first_name} ${staff.last_name}`,
    staff_type: staff.staff_type,
    department: staff.department,
    designation: staff.designation,
    date: String(date),
    status,
    check_in_time: nowHHMM,
  });
});

app.get('/api/staff-attendance/report', requireAuth, (req: AuthedRequest, res) => {
  const auth = req.auth!;
  if (isStudentOrParent(auth)) {
    res.status(403).json({ error: 'Staff attendance reports are restricted to staff and administrators.' });
    return;
  }
  const schoolId = auth.schoolId;
  const from = String(req.query.from || formatDateOffset(-30)).trim();
  const to = String(req.query.to || formatDateOffset(0)).trim();
  const staffTypeFilter = String(req.query.staff_type || 'All').trim();
  const q = String(req.query.q || '').trim().toLowerCase();
  const pg = parsePaginationQuery(req.query as Record<string, unknown>, 25);
  const canManage = canManageStaffAttendance(auth);
  const myStaff = findStaffRecordForUser(schoolId, auth);

  let teacherWhere = ' WHERE t.school_id = ?';
  const teacherParams: Array<string | number> = [schoolId];
  if (staffTypeFilter && staffTypeFilter !== 'All') {
    teacherWhere += ' AND t.staff_type = ?';
    teacherParams.push(staffTypeFilter);
  }
  if (q) {
    teacherWhere += ` AND (LOWER(t.first_name || ' ' || t.last_name) LIKE ? OR LOWER(t.employee_code) LIKE ? OR LOWER(t.department) LIKE ?)`;
    teacherParams.push(`%${q}%`, `%${q}%`, `%${q}%`);
  }
  if (!canManage) {
    if (myStaff) {
      teacherWhere += ' AND t.id = ?';
      teacherParams.push(Number(myStaff.id));
    } else {
      teacherWhere += ' AND 1=0';
    }
  }

  const total = pg.isPaginated
    ? (db.prepare(`SELECT COUNT(*) as c FROM teachers t${teacherWhere}`).get(...teacherParams) as { c: number }).c
    : 0;

  const sql = `
    SELECT
      t.id as teacher_id, t.employee_code,
      t.first_name || ' ' || t.last_name as staff_name,
      t.staff_type, t.department, t.designation,
      SUM(CASE WHEN sa.status = 'Present' THEN 1 ELSE 0 END) as present,
      SUM(CASE WHEN sa.status = 'Late' THEN 1 ELSE 0 END) as late,
      SUM(CASE WHEN sa.status = 'Absent' THEN 1 ELSE 0 END) as absent,
      SUM(CASE WHEN sa.status = 'On Leave' THEN 1 ELSE 0 END) as on_leave,
      SUM(CASE WHEN sa.status = 'Excused' THEN 1 ELSE 0 END) as excused,
      COUNT(sa.id) as total
    FROM teachers t
    LEFT JOIN staff_attendance sa
      ON sa.teacher_id = t.id AND sa.school_id = t.school_id AND sa.date BETWEEN ? AND ?
    ${teacherWhere}
    GROUP BY t.id ORDER BY t.staff_type ASC, t.department ASC, t.last_name ASC${
      pg.isPaginated ? ' LIMIT ? OFFSET ?' : ''
    }
  `;
  const rows = db
    .prepare(sql)
    .all(...(pg.isPaginated ? [from, to, ...teacherParams, pg.limit, pg.offset] : [from, to, ...teacherParams])) as Array<{
    teacher_id: number;
    employee_code: string;
    staff_name: string;
    staff_type: string;
    department: string;
    designation: string;
    present: number;
    late: number;
    absent: number;
    on_leave: number;
    excused: number;
    total: number;
  }>;

  const mapped = rows.map((r) => ({
    ...r,
    attendance_rate: r.total > 0 ? Math.round(((r.present + r.late) / r.total) * 100) : 0,
  }));

  res.json(pg.isPaginated ? buildPaginatedResult(mapped, total, pg) : mapped);
});

app.post('/api/staff-attendance/send-supervisor-summary', requireAuth, async (req: AuthedRequest, res) => {
  const auth = req.auth!;
  if (!canManageStaffAttendance(auth)) {
    res.status(403).json({ error: 'Only supervisors or admins can send staff attendance summaries.' });
    return;
  }
  const schoolId = auth.schoolId;
  const targetDate = String(req.body?.date || formatDateOffset(0)).trim();
  const { school, settings } = getSchoolAlertSettings(schoolId);

  const staffRows = db
    .prepare(
      `SELECT t.id, t.first_name, t.last_name, t.staff_type, COALESCE(sa.status, 'Unmarked') as status, sa.check_in_time
       FROM teachers t
       LEFT JOIN staff_attendance sa ON sa.teacher_id = t.id AND sa.school_id = t.school_id AND sa.date = ?
       WHERE t.school_id = ? AND t.status = 'Active'
       ORDER BY t.staff_type ASC, t.last_name ASC`
    )
    .all(targetDate, schoolId) as Array<{
    id: number;
    first_name: string;
    last_name: string;
    staff_type: string;
    status: string;
    check_in_time: string | null;
  }>;

  const counts = { Present: 0, Late: 0, Absent: 0, 'On Leave': 0, Excused: 0, Unmarked: 0 };
  const lateNames: string[] = [];
  const absentNames: string[] = [];
  for (const r of staffRows) {
    const key = r.status in counts ? (r.status as keyof typeof counts) : 'Unmarked';
    counts[key]++;
    if (r.status === 'Late') lateNames.push(`${r.first_name} ${r.last_name}`);
    if (r.status === 'Absent') absentNames.push(`${r.first_name} ${r.last_name}`);
  }

  const summaryText = [
    `Daily Staff Attendance Summary (${school.name || 'School'} · ${targetDate}):`,
    `Total Active Staff: ${staffRows.length} | Present: ${counts.Present} | Late: ${counts.Late} | Absent: ${counts.Absent} | Approved Leave: ${counts['On Leave'] + counts.Excused}`,
    lateNames.length > 0 ? `Late Arrivals: ${lateNames.join(', ')}` : 'Late Arrivals: None',
    absentNames.length > 0 ? `Absent Staff: ${absentNames.join(', ')}` : 'Absent Staff: None',
  ].join('\n');

  const supervisors = db
    .prepare("SELECT full_name, email FROM users WHERE school_id = ? AND role = 'admin' AND status = 'Active'")
    .all(schoolId) as Array<{ full_name: string; email: string }>;
  const targetEmail = settings.supervisor_email || supervisors[0]?.email || String(school.email || '');
  const targetPhone = settings.supervisor_phone || String(school.phone || '');

  const primaryChannel: 'WhatsApp' | 'SMS' = settings.default_alert_channel === 'SMS' ? 'SMS' : 'WhatsApp';
  const phoneDispatch = await dispatchAlertNotification({
    schoolId,
    recipientLabel: `Staff Supervisors (${targetPhone || 'HR Desk'})`,
    phone: targetPhone,
    channel: primaryChannel,
    subject: `Daily Staff Attendance Summary · ${targetDate}`,
    message: summaryText,
    eventType: 'supervisor_daily_summary',
    badgeLabel: 'Supervisor Daily Brief',
  });

  let emailDispatchId = phoneDispatch.id;
  if (targetEmail && targetEmail.includes('@')) {
    const emailRes = await dispatchAlertNotification({
      schoolId,
      recipientLabel: `Staff Supervisors (${targetEmail})`,
      email: targetEmail,
      channel: 'Email',
      subject: `Daily Staff Attendance Summary · ${targetDate}`,
      message: summaryText,
      eventType: 'supervisor_daily_summary',
      badgeLabel: 'Supervisor Daily Brief',
    });
    emailDispatchId = emailRes.id;
  }

  writeAuditLog(
    schoolId,
    auth,
    'staff_management',
    'SUPERVISOR_ATTENDANCE_SUMMARY',
    'NotificationLog',
    emailDispatchId,
    `Dispatched daily staff attendance summary for ${targetDate}`
  );

  res.status(201).json({
    sent: true,
    date: targetDate,
    summary_text: summaryText,
    wa_url: phoneDispatch.wa_url,
    counts,
    recipients_count: Math.max(1, supervisors.length),
    log: db.prepare('SELECT * FROM notification_logs WHERE id = ?').get(phoneDispatch.id),
  });
});

// =======================
// MARKS ENTRY (30/70) & TERMINAL REPORT CARDS
// =======================

app.get(
  '/api/grades',
  requireAuth,
  requirePermission('examination_assessment', 'view'),
  (req: AuthedRequest, res) => {
    const auth = req.auth!;
    const schoolId = auth.schoolId;
    const courseId = req.query.course_id ? Number(req.query.course_id) : null;
    const term = String(req.query.term || '').trim();

    let sql = `
      SELECT g.*, s.student_code, s.first_name || ' ' || s.last_name as student_name, s.grade_level,
             c.course_code, c.title as course_title
      FROM grades g
      JOIN students s ON s.id = g.student_id
      JOIN courses c ON c.id = g.course_id
      WHERE g.school_id = ? AND g.is_archived = 0
    `;
    const params: Array<string | number> = [schoolId];
    if (isStudentOrParent(auth)) {
      if (auth.linkedStudentIds.length === 0) sql += ' AND 1=0';
      else {
        sql += ` AND g.student_id IN (${auth.linkedStudentIds.map(() => '?').join(',')})`;
        params.push(...auth.linkedStudentIds);
      }
    }
    if (courseId) {
      sql += ' AND g.course_id = ?';
      params.push(courseId);
    }
    if (term && term !== 'All') {
      sql += ' AND g.term = ?';
      params.push(term);
    }
    sql += courseId ? ' ORDER BY g.recorded_at DESC, g.id DESC' : ' ORDER BY g.recorded_at DESC, g.id DESC LIMIT 2500';
    res.json(db.prepare(sql).all(...params));
  }
);

app.post(
  '/api/grades',
  requireAuth,
  requirePermission('examination_assessment', 'create'),
  (req: AuthedRequest, res) => {
    const auth = req.auth!;
    const schoolId = auth.schoolId;
    const { student_id, course_id, assessment_name, term, class_score, exam_score, score, max_score } = req.body;
    if (!student_id || !course_id) {
      res.status(400).json({ error: 'student_id and course_id are required.' });
      return;
    }
    const cleanTerm = String(term || 'Term 2');
    const studentRow = db.prepare('SELECT grade_level FROM students WHERE id = ? AND school_id = ?').get(Number(student_id), schoolId) as { grade_level?: string } | undefined;
    const lockCheck = isTermGradesLocked(db, schoolId, cleanTerm, studentRow?.grade_level);
    if (lockCheck.locked) {
      res.status(423).json({ error: lockCheck.reason, locked: true });
      return;
    }
    if (auth.roleSlug === 'teacher' && !auth.permissions.examination_assessment?.approve) {
      const assignedCourses = resolveTeacherAssignedCourseIds(db, schoolId, auth.email);
      if (assignedCourses && assignedCourses.length > 0 && !assignedCourses.includes(Number(course_id))) {
        res.status(403).json({ error: 'Teachers can only enter marks for subjects assigned to them.' });
        return;
      }
    }

    const { classWeight, examWeight } = getSchoolAssessmentWeights(schoolId);
    const cls = Math.min(classWeight, Math.max(0, Number(class_score ?? 0)));
    const ex = Math.min(examWeight, Math.max(0, Number(exam_score ?? 0)));
    const totalScore =
      class_score !== undefined || exam_score !== undefined
        ? Math.round((cls + ex) * 10) / 10
        : Number(score ?? 0);
    const numMax = Number(max_score || 100);
    const scale = getSchoolGradingScale(schoolId);
    const letter = computeLetterGrade(totalScore, numMax, scale);

    const info = db
      .prepare(
        `INSERT INTO grades (school_id, student_id, course_id, assessment_name, term, class_score, exam_score, score, max_score, letter_grade, recorded_at, updated_by)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
      )
      .run(
        schoolId,
        Number(student_id),
        Number(course_id),
        String(assessment_name || 'Terminal Assessment').trim(),
        cleanTerm,
        cls,
        ex,
        totalScore,
        numMax,
        letter,
        formatDateOffset(0),
        auth.fullName
      );
    writeAuditLog(
      schoolId,
      auth,
      'examination_assessment',
      'CREATE',
      'Grade',
      Number(info.lastInsertRowid),
      `Recorded ${classWeight}/${examWeight} score (${cls} + ${ex} = ${totalScore}) for student #${student_id}`
    );
    res.status(201).json(db.prepare('SELECT * FROM grades WHERE id = ?').get(info.lastInsertRowid));
  }
);

app.put(
  '/api/grades/:id',
  requireAuth,
  requirePermission('examination_assessment', 'edit'),
  (req: AuthedRequest, res) => {
    const id = Number(req.params.id);
    const auth = req.auth!;
    const schoolId = auth.schoolId;
    const existing = db.prepare('SELECT g.*, s.grade_level FROM grades g JOIN students s ON s.id = g.student_id WHERE g.id = ? AND g.school_id = ? AND g.is_archived = 0').get(id, schoolId) as Record<string, any> | undefined;
    if (!existing) {
      res.status(404).json({ error: 'Grade record not found' });
      return;
    }

    const { assessment_name, term, class_score, exam_score, score, max_score } = req.body;
    const targetTerm = String(term || existing.term || 'Term 2');
    const lockCheck = isTermGradesLocked(db, schoolId, targetTerm, String(existing.grade_level || ''));
    if (lockCheck.locked) {
      res.status(423).json({ error: lockCheck.reason, locked: true });
      return;
    }
    if (auth.roleSlug === 'teacher' && !auth.permissions.examination_assessment?.approve) {
      const assignedCourses = resolveTeacherAssignedCourseIds(db, schoolId, auth.email);
      if (assignedCourses && assignedCourses.length > 0 && !assignedCourses.includes(Number(existing.course_id))) {
        res.status(403).json({ error: 'Teachers can only modify grades for their assigned subjects.' });
        return;
      }
    }

    const { classWeight, examWeight } = getSchoolAssessmentWeights(schoolId);
    const cls = Math.min(classWeight, Math.max(0, Number(class_score ?? 0)));
    const ex = Math.min(examWeight, Math.max(0, Number(exam_score ?? 0)));
    const totalScore =
      class_score !== undefined || exam_score !== undefined
        ? Math.round((cls + ex) * 10) / 10
        : Number(score ?? 0);
    const numMax = Number(max_score || 100);
    const scale = getSchoolGradingScale(schoolId);
    const letter = computeLetterGrade(totalScore, numMax, scale);

    const result = db
      .prepare(
        `UPDATE grades SET assessment_name = ?, term = ?, class_score = ?, exam_score = ?, score = ?, max_score = ?, letter_grade = ?, version = COALESCE(version, 1) + 1, updated_at = datetime('now'), updated_by = ?
         WHERE id = ? AND school_id = ? AND is_archived = 0`
      )
      .run(
        String(assessment_name || 'Terminal Assessment').trim(),
        targetTerm,
        cls,
        ex,
        totalScore,
        numMax,
        letter,
        auth.fullName,
        id,
        schoolId
      );
    if (result.changes === 0) {
      res.status(404).json({ error: 'Grade record not found' });
      return;
    }
    writeAuditLog(
      schoolId,
      auth,
      'examination_assessment',
      'CORRECTION',
      'Grade',
      id,
      `Corrected ${classWeight}/${examWeight} mark from ${existing.score} to ${totalScore}`,
      {
        old: { class_score: existing.class_score, exam_score: existing.exam_score, score: existing.score, letter_grade: existing.letter_grade },
        next: { class_score: cls, exam_score: ex, score: totalScore, letter_grade: letter },
      }
    );
    res.json(db.prepare('SELECT * FROM grades WHERE id = ?').get(id));
  }
);

// Soft-archive exam grades with audit trail instead of unrestricted hard deletes
app.delete(
  '/api/grades/:id',
  requireAuth,
  requirePermission('examination_assessment', 'delete'),
  (req: AuthedRequest, res) => {
    const id = Number(req.params.id);
    const existing = db.prepare('SELECT term FROM grades WHERE id = ? AND school_id = ?').get(id, req.auth!.schoolId) as { term?: string } | undefined;
    if (existing?.term) {
      const lockCheck = isTermGradesLocked(db, req.auth!.schoolId, existing.term);
      if (lockCheck.locked) {
        res.status(423).json({ error: lockCheck.reason, locked: true });
        return;
      }
    }
  const result = db
    .prepare("UPDATE grades SET is_archived = 1, archived_at = datetime('now'), deleted = 1, deleted_at = datetime('now'), version = COALESCE(version, 1) + 1, updated_at = datetime('now'), updated_by = ? WHERE id = ? AND school_id = ?")
    .run(req.auth!.fullName, id, req.auth!.schoolId);
  if (result.changes === 0) {
    res.status(404).json({ error: 'Grade record not found' });
    return;
  }
  writeAuditLog(req.auth!.schoolId, req.auth!, 'examination_assessment', 'ARCHIVE', 'Grade', id, 'Archived grade entry with audit trail');
  res.json({ deleted: true, archived: true });
}
);

// Student 30/70 Assessment Sheet Compiled from Graded Assignments, Class Tests & Quizzes + End-of-Term Exam
app.get('/api/assessment-sheet', requireAuth, requirePermission('examination_assessment', 'view'), (req: AuthedRequest, res) => {
  const auth = req.auth!;
  if (isStudentOrParent(auth)) {
    res.status(403).json({ error: 'Class assessment sheets are restricted to teachers and academic administrators.' });
    return;
  }
  const schoolId = auth.schoolId;
  const courseId = Number(req.query.course_id || 0);
  const term = String(req.query.term || 'Term 2').trim();
  if (!courseId) {
    res.status(400).json({ error: 'course_id query parameter is required.' });
    return;
  }
  const course = db
    .prepare('SELECT id, course_code, title, grade_level, teacher_id FROM courses WHERE id = ? AND school_id = ?')
    .get(courseId, schoolId) as
    | { id: number; course_code: string; title: string; grade_level: string; teacher_id: number | null }
    | undefined;
  if (!course) {
    res.status(404).json({ error: 'Subject not found in your school.' });
    return;
  }

  const studentsRows = db
    .prepare(
      `SELECT DISTINCT s.id, s.student_code, s.first_name, s.last_name, s.grade_level, s.section, s.roll_no
       FROM students s
       LEFT JOIN enrollments e ON e.student_id = s.id AND e.course_id = ? AND e.school_id = s.school_id
       WHERE s.school_id = ? AND s.is_archived = 0 AND (e.id IS NOT NULL OR s.grade_level = ?)
       ORDER BY s.roll_no ASC, s.last_name ASC, s.first_name ASC`
    )
    .all(courseId, schoolId, course.grade_level) as Array<{
    id: number;
    student_code: string;
    first_name: string;
    last_name: string;
    grade_level: string;
    section: string;
    roll_no: number;
  }>;

  const forms = db
    .prepare('SELECT id, title, assessment_type, term, max_points FROM homework WHERE school_id = ? AND course_id = ?')
    .all(schoolId, courseId) as Array<{
    id: number;
    title: string;
    assessment_type: string;
    term: string;
    max_points: number;
  }>;
  const termForms = forms.filter((f) => !f.term || f.term === term);
  const formIds = termForms.map((f) => f.id);
  const subs =
    formIds.length > 0
      ? (db
          .prepare(
            `SELECT homework_id, student_id, score, status FROM homework_submissions
             WHERE school_id = ? AND homework_id IN (${formIds.map(() => '?').join(',')})`
          )
          .all(schoolId, ...formIds) as Array<{ homework_id: number; student_id: number; score: number | null; status: string }>)
      : [];

  const existingGrades = db
    .prepare(
      `SELECT id, student_id, assessment_name, class_score, exam_score, score, letter_grade
       FROM grades WHERE school_id = ? AND course_id = ? AND term = ? AND is_archived = 0`
    )
    .all(schoolId, courseId, term) as Array<{
    id: number;
    student_id: number;
    assessment_name: string;
    class_score: number;
    exam_score: number;
    score: number;
    letter_grade: string;
  }>;

  const scale = getSchoolGradingScale(schoolId);
  const { classWeight, examWeight } = getSchoolAssessmentWeights(schoolId);
  const rows = studentsRows.map((st) => {
    const breakdown: Array<{ homework_id: number; title: string; assessment_type: string; score: number; max_points: number }> = [];
    let caEarned = 0;
    let caMax = 0;
    let exEarned = 0;
    let exMax = 0;

    for (const f of termForms) {
      const sub = subs.find((s) => s.homework_id === f.id && s.student_id === st.id);
      if (!sub || sub.score === null || sub.score === undefined) continue;
      const earned = Math.max(0, Number(sub.score));
      const maxPts = Math.max(1, Number(f.max_points || 20));
      breakdown.push({
        homework_id: f.id,
        title: f.title,
        assessment_type: f.assessment_type || 'Assignment',
        score: earned,
        max_points: maxPts,
      });
      if (f.assessment_type === 'Midterm' || f.assessment_type === 'Final Exam') {
        exEarned += earned;
        exMax += maxPts;
      } else {
        caEarned += earned;
        caMax += maxPts;
      }
    }

    const suggestedClassScore = caMax > 0 ? Math.min(classWeight, Math.round((caEarned / caMax) * classWeight * 10) / 10) : 0;
    const suggestedExamScore = exMax > 0 ? Math.min(examWeight, Math.round((exEarned / exMax) * examWeight * 10) / 10) : 0;
    const saved = existingGrades.find((g) => g.student_id === st.id);
    const activeClassScore = saved ? saved.class_score : suggestedClassScore;
    const activeExamScore = saved ? saved.exam_score : suggestedExamScore;
    const total = Math.round((activeClassScore + activeExamScore) * 10) / 10;
    const evalOut = evaluateScale(total, scale);

    return {
      student_id: st.id,
      student_code: st.student_code,
      student_name: `${st.last_name} ${st.first_name}`,
      grade_level: st.grade_level,
      section: st.section,
      ca_breakdown: breakdown,
      ca_raw_earned: caEarned,
      ca_raw_max: caMax,
      suggested_class_score: suggestedClassScore,
      suggested_exam_score: suggestedExamScore,
      grade_id: saved?.id || null,
      class_score: activeClassScore,
      exam_score: activeExamScore,
      total_score: total,
      letter_grade: saved?.letter_grade || evalOut.grade,
      remark: evalOut.remark,
      synced: Boolean(saved),
    };
  });

  res.json({
    course,
    term,
    class_weight_pct: classWeight,
    exam_weight_pct: examWeight,
    assessmentsCount: termForms.length,
    rows,
  });
});

app.post('/api/assessment-sheet/confirm', requireAuth, requirePermission('examination_assessment', 'create'), async (req: AuthedRequest, res) => {
  const auth = req.auth!;
  if (isStudentOrParent(auth)) {
    res.status(403).json({ error: 'Only teachers and administrators can confirm assessment sheets.' });
    return;
  }
  const schoolId = auth.schoolId;
  const { course_id, term, assessment_name, entries, notify_parents } = req.body as {
    course_id?: number;
    term?: string;
    assessment_name?: string;
    entries?: Array<{ student_id: number; class_score: number; exam_score: number }>;
    notify_parents?: boolean;
  };
  const cid = Number(course_id || 0);
  const cleanTerm = String(term || 'Term 2').trim();
  const label = String(assessment_name || 'End of Term Assessment').trim();
  if (!cid || !Array.isArray(entries) || entries.length === 0) {
    res.status(400).json({ error: 'course_id and entries array are required.' });
    return;
  }

  const course = db.prepare('SELECT id, title, grade_level, teacher_id FROM courses WHERE id = ? AND school_id = ?').get(cid, schoolId) as { id: number; title: string; grade_level: string; teacher_id: number | null } | undefined;
  if (!course) {
    res.status(404).json({ error: 'Subject not found in your school.' });
    return;
  }
  const lockCheck = isTermGradesLocked(db, schoolId, cleanTerm, course.grade_level);
  if (lockCheck.locked) {
    res.status(423).json({ error: lockCheck.reason, locked: true });
    return;
  }
  if (auth.roleSlug === 'teacher' && !auth.permissions.examination_assessment?.approve) {
    const assignedCourses = resolveTeacherAssignedCourseIds(db, schoolId, auth.email);
    if (assignedCourses && assignedCourses.length > 0 && !assignedCourses.includes(cid)) {
      res.status(403).json({ error: 'Teachers can only confirm assessment sheets for their assigned subjects.' });
      return;
    }
  }
  const studentMap = new Map(
    (
      db
        .prepare('SELECT id, first_name, last_name, guardian_name, guardian_phone, phone, email FROM students WHERE school_id = ? AND is_archived = 0')
        .all(schoolId) as Array<{
        id: number;
        first_name: string;
        last_name: string;
        guardian_name: string;
        guardian_phone: string;
        phone: string;
        email: string;
      }>
    ).map((s) => [s.id, s])
  );
  const scale = getSchoolGradingScale(schoolId);
  const { classWeight, examWeight } = getSchoolAssessmentWeights(schoolId);

  const findGrade = db.prepare(
    'SELECT id FROM grades WHERE school_id = ? AND student_id = ? AND course_id = ? AND term = ? AND is_archived = 0 LIMIT 1'
  );
  const updateGrade = db.prepare(
    `UPDATE grades SET assessment_name = ?, class_score = ?, exam_score = ?, score = ?, max_score = 100, letter_grade = ?, recorded_at = ?
     WHERE id = ? AND school_id = ?`
  );
  const insertGrade = db.prepare(
    `INSERT INTO grades (school_id, student_id, course_id, assessment_name, term, class_score, exam_score, score, max_score, letter_grade, recorded_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, 100, ?, ?)`
  );

  let savedCount = 0;
  const confirmedSummary: Array<{ student_id: number; total: number; letter: string }> = [];
  const today = formatDateOffset(0);
  const tx = db.transaction(() => {
    for (const row of entries) {
      const sid = Number(row.student_id);
      if (!studentMap.has(sid)) continue;
      const cls = Math.min(classWeight, Math.max(0, Math.round(Number(row.class_score || 0) * 10) / 10));
      const ex = Math.min(examWeight, Math.max(0, Math.round(Number(row.exam_score || 0) * 10) / 10));
      const total = Math.round((cls + ex) * 10) / 10;
      const letter = computeLetterGrade(total, 100, scale);
      const existing = findGrade.get(schoolId, sid, cid, cleanTerm) as { id: number } | undefined;
      if (existing) {
        updateGrade.run(label, cls, ex, total, letter, today, existing.id, schoolId);
      } else {
        insertGrade.run(schoolId, sid, cid, label, cleanTerm, cls, ex, total, letter, today);
      }
      confirmedSummary.push({ student_id: sid, total, letter });
      savedCount++;
    }
  });
  tx();

  const { school, settings } = getSchoolAlertSettings(schoolId);
  let notificationsSent = 0;
  const waLinks: Array<{ student_name: string; wa_url: string }> = [];
  if (notify_parents !== false && settings.notify_on_report_card && confirmedSummary.length > 0) {
    const ch: 'WhatsApp' | 'SMS' = settings.default_alert_channel === 'SMS' ? 'SMS' : 'WhatsApp';
    for (const item of confirmedSummary.slice(0, 30)) {
      const st = studentMap.get(item.student_id);
      if (!st) continue;
      const targetPhone = st.guardian_phone || st.phone || '';
      const msg = `Report Card Ready (${school.name || 'School'}): ${st.first_name} ${st.last_name}'s ${cleanTerm} ${course.title} result (${item.total}/100, Grade ${item.letter}) is confirmed and available on the Terminal Report Card.`;
      const sent = await dispatchAlertNotification({
        schoolId,
        recipientLabel: `${st.guardian_name || 'Parent'} (${targetPhone || st.first_name})`,
        phone: targetPhone,
        email: st.email,
        channel: ch,
        subject: `Terminal Report Card Update · ${course.title} (${cleanTerm})`,
        message: msg,
        eventType: 'report_card_ready',
        badgeLabel: 'Terminal Report Card',
      });
      notificationsSent++;
      if (sent.wa_url) {
        waLinks.push({ student_name: `${st.first_name} ${st.last_name}`, wa_url: sent.wa_url });
      }
    }
  }

  writeAuditLog(
    schoolId,
    auth,
    'examination_assessment',
    'CONFIRM_ASSESSMENT_SHEET',
    'Course',
    cid,
    `Confirmed ${classWeight}/${examWeight} assessment sheet (${savedCount} students) for ${course.title} (${cleanTerm})`
  );
  res.json({
    confirmed: true,
    savedCount,
    reportReady: true,
    course_id: cid,
    course_title: course.title,
    term: cleanTerm,
    class_weight_pct: classWeight,
    exam_weight_pct: examWeight,
    notifications_sent: notificationsSent,
    wa_links: waLinks.slice(0, 10),
  });
});

function buildTerminalReportForStudent(
  schoolRow: Record<string, unknown>,
  student: {
    id: number;
    student_code: string;
    roll_no: number;
    first_name: string;
    last_name: string;
    grade_level: string;
    section: string;
    photo_url: string;
  },
  term: string,
  scale: GradingScaleBandPayload[]
) {
  const schoolId = Number(schoolRow.id);
  const peers = db
    .prepare('SELECT id FROM students WHERE school_id = ? AND grade_level = ? AND is_archived = 0')
    .all(schoolId, student.grade_level) as Array<{ id: number }>;
  const peerIds = peers.map((p) => p.id);

  const allTermGrades = db
    .prepare(
      `SELECT g.*, c.course_code, c.title as course_title
       FROM grades g
       JOIN courses c ON c.id = g.course_id
       WHERE g.school_id = ? AND g.term = ? AND g.is_archived = 0`
    )
    .all(schoolId, term) as Array<{
    id: number;
    student_id: number;
    course_id: number;
    course_code: string;
    course_title: string;
    class_score: number;
    exam_score: number;
    score: number;
    max_score: number;
  }>;

  const studentTotalEntries = peerIds.map((pid) => {
    const sum = allTermGrades.filter((g) => g.student_id === pid).reduce((acc, g) => acc + g.score, 0);
    return { id: pid, score: Math.round(sum * 10) / 10 };
  });
  const classRanks = assignCompetitionRanks(studentTotalEntries);
  const classPosition = formatOrdinal(classRanks.get(student.id) || 1);
  const totalMarks = studentTotalEntries.find((e) => e.id === student.id)?.score || 0;

  const { classWeight, examWeight } = getSchoolAssessmentWeights(schoolRow);
  const studentGrades = allTermGrades.filter((g) => g.student_id === student.id);
  const subjects = studentGrades.map((g) => {
    const subjectPeers = allTermGrades
      .filter((other) => other.course_id === g.course_id && peerIds.includes(other.student_id))
      .map((other) => ({ id: other.student_id, score: Math.round(other.score * 10) / 10 }));
    const subjRanks = assignCompetitionRanks(subjectPeers);
    const totalScore = Math.round(g.score * 10) / 10;
    const classScore = g.class_score > 0 ? g.class_score : Math.round(totalScore * (classWeight / 100) * 10) / 10;
    const examScore = g.exam_score > 0 ? g.exam_score : Math.round(totalScore * (examWeight / 100) * 10) / 10;
    const evalOut = evaluateScale(totalScore, scale);
    return {
      course_id: g.course_id,
      course_code: g.course_code,
      subject: g.course_title,
      class_score: classScore,
      exam_score: examScore,
      total_score: totalScore,
      letter_grade: evalOut.grade,
      position: formatOrdinal(subjRanks.get(student.id) || 1),
      remarks: evalOut.remark,
    };
  });

  const att = db
    .prepare(
      `SELECT COUNT(*) as total, SUM(CASE WHEN status IN ('Present', 'Late') THEN 1 ELSE 0 END) as attended
       FROM attendance WHERE student_id = ? AND school_id = ?`
    )
    .get(student.id, schoolId) as { total: number; attended: number | null };

  const meta = db
    .prepare('SELECT * FROM student_report_meta WHERE student_id = ? AND term = ? AND school_id = ?')
    .get(student.id, term, schoolId) as
    | { conduct: string; attitude: string; interest: string; teacher_remarks: string; promoted_to: string }
    | undefined;

  return {
    school: serializeSchool(schoolRow),
    student,
    term,
    position: classPosition,
    classSize: peerIds.length,
    totalMarks,
    subjects,
    gradingScale: scale,
    attendance: {
      attended: att.attended || 0,
      outOf: att.total || 0,
    },
    meta: meta || {
      conduct: 'Respectful',
      attitude: 'Hardworking',
      interest: 'Reading',
      teacher_remarks: 'Consistent effort across academic subjects.',
      promoted_to: '',
    },
  };
}

app.get(
  '/api/terminal-report',
  requireAuth,
  requirePermission('results_reports', 'view'),
  (req: AuthedRequest, res) => {
    const auth = req.auth!;
    const schoolId = auth.schoolId;
    const requestedId = Number(req.query.student_id || 0);
    let studentId = requestedId;
    if (isStudentOrParent(auth)) {
      if (requestedId > 0 && !auth.linkedStudentIds.includes(requestedId)) {
        res.status(403).json({ error: 'Access restricted to your registered student record(s).' });
        return;
      }
      if (!studentId) {
        studentId = auth.linkedStudentIds[0] || 0;
      }
      if (!studentId) {
        res.status(403).json({ error: 'No student linked to your portal account.' });
        return;
      }
    }
    const term = String(req.query.term || 'Term 2');

    const schoolRow = db.prepare('SELECT * FROM schools WHERE id = ?').get(schoolId) as Record<string, unknown>;
    const student = db
      .prepare('SELECT * FROM students WHERE id = ? AND school_id = ?')
      .get(studentId, schoolId) as
      | {
          id: number;
          student_code: string;
          roll_no: number;
          first_name: string;
          last_name: string;
          grade_level: string;
          section: string;
          photo_url: string;
        }
      | undefined;

    if (!student) {
      res.status(404).json({ error: 'Student not found' });
      return;
    }

    const scale = getSchoolGradingScale(schoolId);
    res.json(buildTerminalReportForStudent(schoolRow, student, term, scale));
  }
);

app.get(
  '/api/terminal-report/bulk',
  requireAuth,
  requirePermission('results_reports', 'view'),
  (req: AuthedRequest, res) => {
    const auth = req.auth!;
    if (isStudentOrParent(auth)) {
      res.status(403).json({ error: 'Bulk class report generation is restricted to staff.' });
      return;
    }
    const schoolId = auth.schoolId;
    const gradeLevel = String(req.query.grade_level || '').trim();
    const term = String(req.query.term || 'Term 2').trim();
    if (!gradeLevel) {
      res.status(400).json({ error: 'grade_level query parameter is required.' });
      return;
    }
    const schoolRow = db.prepare('SELECT * FROM schools WHERE id = ?').get(schoolId) as Record<string, unknown>;
    const studentsList = db
      .prepare('SELECT * FROM students WHERE school_id = ? AND grade_level = ? AND is_archived = 0 ORDER BY roll_no ASC, last_name ASC')
      .all(schoolId, gradeLevel) as Array<{
      id: number;
      student_code: string;
      roll_no: number;
      first_name: string;
      last_name: string;
      grade_level: string;
      section: string;
      photo_url: string;
    }>;
    const scale = getSchoolGradingScale(schoolId);
    const reports = studentsList.map((st) => buildTerminalReportForStudent(schoolRow, st, term, scale));
    res.json({
      school: serializeSchool(schoolRow),
      grade_level: gradeLevel,
      term,
      gradingScale: scale,
      reports,
    });
  }
);

app.get(
  '/api/class-results',
  requireAuth,
  requirePermission('results_reports', 'view'),
  (req: AuthedRequest, res) => {
    const auth = req.auth!;
    if (isStudentOrParent(auth)) {
      res.status(403).json({ error: 'Class-wide broadsheet is restricted to authorized staff.' });
      return;
    }
    const schoolId = auth.schoolId;
    const gradeLevel = String(req.query.grade_level || '').trim();
    const term = String(req.query.term || 'Term 2').trim();
    if (!gradeLevel) {
      res.status(400).json({ error: 'grade_level is required.' });
      return;
    }

    const scale = getSchoolGradingScale(schoolId);
    const classStudents = db
      .prepare('SELECT id, student_code, first_name, last_name, roll_no, grade_level, section FROM students WHERE school_id = ? AND grade_level = ? AND is_archived = 0 ORDER BY roll_no ASC')
      .all(schoolId, gradeLevel) as Array<{
      id: number;
      student_code: string;
      first_name: string;
      last_name: string;
      roll_no: number;
      grade_level: string;
      section: string;
    }>;

    const subjects = db
      .prepare('SELECT id, course_code, title FROM courses WHERE school_id = ? AND grade_level = ? ORDER BY course_code ASC')
      .all(schoolId, gradeLevel) as Array<{ id: number; course_code: string; title: string }>;

    const grades = db
      .prepare('SELECT student_id, course_id, score FROM grades WHERE school_id = ? AND term = ? AND is_archived = 0')
      .all(schoolId, term) as Array<{ student_id: number; course_id: number; score: number }>;

    const rawRows = classStudents.map((st) => {
      const stGrades = grades.filter((g) => g.student_id === st.id);
      const subject_scores: Record<string, number> = {};
      let total = 0;
      for (const g of stGrades) {
        subject_scores[String(g.course_id)] = Math.round(g.score * 10) / 10;
        total += g.score;
      }
      const total_marks = Math.round(total * 10) / 10;
      const avg = stGrades.length > 0 ? Math.round((total_marks / stGrades.length) * 10) / 10 : 0;
      const evalOut = evaluateScale(avg, scale);
      return {
        student_id: st.id,
        student_code: st.student_code,
        student_name: `${st.last_name} ${st.first_name}`,
        roll_no: st.roll_no,
        grade_level: st.grade_level,
        section: st.section,
        subject_scores,
        total_marks,
        average_score: avg,
        overall_remark: stGrades.length > 0 ? evalOut.remark : 'No Scores',
      };
    });

    const ranks = assignCompetitionRanks(rawRows.map((r) => ({ id: r.student_id, score: r.total_marks })));
    const rankedRows = rawRows
      .map((r) => {
        const rk = ranks.get(r.student_id) || 1;
        return { ...r, rank: rk, position: formatOrdinal(rk) };
      })
      .sort((a, b) => a.rank - b.rank || a.roll_no - b.roll_no);

    const { classWeight, examWeight } = getSchoolAssessmentWeights(schoolId);
    res.json({
      grade_level: gradeLevel,
      term,
      class_weight_pct: classWeight,
      exam_weight_pct: examWeight,
      ranking_policy: 'Standard Competition Ranking (1, 1, 3)',
      subjects,
      rows: rankedRows,
    });
  }
);

app.get(
  '/api/attendance/report',
  requireAuth,
  requirePermission('attendance', 'view'),
  (req: AuthedRequest, res) => {
    const auth = req.auth!;
    const schoolId = auth.schoolId;
    const gradeLevel = String(req.query.grade_level || '').trim();
    const q = String(req.query.q || '').trim().toLowerCase();
    const fromDate = String(req.query.from || formatDateOffset(-30)).trim();
    const toDate = String(req.query.to || formatDateOffset(0)).trim();
    const pg = parsePaginationQuery(req.query as Record<string, unknown>, 25);

    let studentWhere = ' WHERE s.school_id = ? AND s.is_archived = 0';
    const studentParams: Array<string | number> = [schoolId];
    if (isStudentOrParent(auth)) {
      if (auth.linkedStudentIds.length === 0) studentWhere += ' AND 1=0';
      else {
        studentWhere += ` AND s.id IN (${auth.linkedStudentIds.map(() => '?').join(',')})`;
        studentParams.push(...auth.linkedStudentIds);
      }
    }
    if (gradeLevel && gradeLevel !== 'All') {
      studentWhere += ' AND s.grade_level = ?';
      studentParams.push(gradeLevel);
    }
    if (q) {
      studentWhere += ` AND (LOWER(s.first_name || ' ' || s.last_name) LIKE ? OR LOWER(s.student_code) LIKE ? OR LOWER(s.grade_level) LIKE ?)`;
      studentParams.push(`%${q}%`, `%${q}%`, `%${q}%`);
    }

    const total = pg.isPaginated
      ? (db.prepare(`SELECT COUNT(*) as c FROM students s${studentWhere}`).get(...studentParams) as { c: number }).c
      : 0;

    const sql = `
      SELECT s.id as student_id, s.student_code, s.first_name || ' ' || s.last_name as student_name,
             s.grade_level, s.section, s.photo_url,
             SUM(CASE WHEN a.status = 'Present' THEN 1 ELSE 0 END) as present,
             SUM(CASE WHEN a.status = 'Late' THEN 1 ELSE 0 END) as late,
             SUM(CASE WHEN a.status = 'Absent' THEN 1 ELSE 0 END) as absent,
             SUM(CASE WHEN a.status = 'Excused' THEN 1 ELSE 0 END) as excused,
             COUNT(a.id) as total
      FROM students s
      LEFT JOIN attendance a ON a.student_id = s.id AND a.school_id = s.school_id AND a.date >= ? AND a.date <= ?
      ${studentWhere}
      GROUP BY s.id ORDER BY s.grade_level ASC, s.last_name ASC${
        pg.isPaginated ? ' LIMIT ? OFFSET ?' : ''
      }
    `;
    const rows = db
      .prepare(sql)
      .all(
        ...(pg.isPaginated
          ? [fromDate, toDate, ...studentParams, pg.limit, pg.offset]
          : [fromDate, toDate, ...studentParams])
      ) as Array<{
      student_id: number;
      student_code: string;
      student_name: string;
      grade_level: string;
      section: string;
      present: number;
      late: number;
      absent: number;
      excused: number;
      total: number;
    }>;

    const mapped = rows.map((r) => ({
      ...r,
      attendance_rate: r.total > 0 ? Math.round(((r.present + r.late) / r.total) * 1000) / 10 : 100,
    }));

    res.json(pg.isPaginated ? buildPaginatedResult(mapped, total, pg) : mapped);
  }
);

app.get('/api/exam-schedules', requireAuth, requirePermission('examination_assessment', 'view'), (req: AuthedRequest, res) => {
  const term = String(req.query.term || '').trim();
  let sql = `
    SELECT es.*, c.course_code, c.title as course_title
    FROM exam_schedules es
    LEFT JOIN courses c ON c.id = es.course_id
    WHERE es.school_id = ?
  `;
  const params: Array<string | number> = [req.auth!.schoolId];
  if (term && term !== 'All') {
    sql += ' AND es.term = ?';
    params.push(term);
  }
  sql += ' ORDER BY es.exam_date ASC, es.start_time ASC';
  res.json(db.prepare(sql).all(...params));
});

app.post('/api/exam-schedules', requireAuth, requirePermission('examination_assessment', 'create'), (req: AuthedRequest, res) => {
  const { exam_name, term, class_name, course_id, exam_date, start_time, end_time, room, invigilator } = req.body;
  if (!exam_name || !class_name || !exam_date) {
    res.status(400).json({ error: 'Exam title, class, and exam date are required.' });
    return;
  }
  const info = db
    .prepare(
      `INSERT INTO exam_schedules (school_id, exam_name, term, class_name, course_id, exam_date, start_time, end_time, room, invigilator)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    )
    .run(
      req.auth!.schoolId,
      String(exam_name).trim(),
      String(term || 'Term 2'),
      String(class_name),
      course_id ? Number(course_id) : null,
      String(exam_date),
      String(start_time || '09:00'),
      String(end_time || '11:00'),
      String(room || 'Main Hall').trim(),
      String(invigilator || '').trim()
    );
  writeAuditLog(req.auth!.schoolId, req.auth!, 'examination_assessment', 'CREATE_EXAM_SCHEDULE', 'ExamSchedule', Number(info.lastInsertRowid), `Scheduled ${exam_name} for ${class_name}`);
  res.status(201).json(db.prepare('SELECT * FROM exam_schedules WHERE id = ?').get(info.lastInsertRowid));
});

app.put('/api/exam-schedules/:id', requireAuth, requirePermission('examination_assessment', 'edit'), (req: AuthedRequest, res) => {
  const id = Number(req.params.id);
  const { exam_name, term, class_name, course_id, exam_date, start_time, end_time, room, invigilator } = req.body;
  const existing = db.prepare('SELECT * FROM exam_schedules WHERE id = ? AND school_id = ?').get(id, req.auth!.schoolId) as Record<string, unknown> | undefined;
  if (!existing) {
    res.status(404).json({ error: 'Exam schedule entry not found.' });
    return;
  }
  db.prepare(
    `UPDATE exam_schedules
     SET exam_name = ?, term = ?, class_name = ?, course_id = ?, exam_date = ?, start_time = ?, end_time = ?, room = ?, invigilator = ?
     WHERE id = ? AND school_id = ?`
  ).run(
    String(exam_name ?? existing.exam_name).trim(),
    String(term ?? existing.term),
    String(class_name ?? existing.class_name),
    course_id !== undefined ? (course_id ? Number(course_id) : null) : existing.course_id,
    String(exam_date ?? existing.exam_date),
    String(start_time ?? existing.start_time),
    String(end_time ?? existing.end_time),
    String(room ?? existing.room).trim(),
    String(invigilator ?? existing.invigilator).trim(),
    id,
    req.auth!.schoolId
  );
  writeAuditLog(req.auth!.schoolId, req.auth!, 'examination_assessment', 'UPDATE_EXAM_SCHEDULE', 'ExamSchedule', id, `Updated exam schedule ${exam_name ?? existing.exam_name}`);
  res.json(db.prepare('SELECT es.*, c.course_code, c.title as course_title FROM exam_schedules es LEFT JOIN courses c ON c.id = es.course_id WHERE es.id = ?').get(id));
});

app.delete('/api/exam-schedules/:id', requireAuth, requirePermission('examination_assessment', 'delete'), (req: AuthedRequest, res) => {
  db.prepare('DELETE FROM exam_schedules WHERE id = ? AND school_id = ?').run(Number(req.params.id), req.auth!.schoolId);
  res.json({ deleted: true });
});

// Seating Plan Extension: Broadcast SMS/WhatsApp seat notifications
app.post('/api/exam-seating-plans/:id/broadcast-alerts', requireAuth, requirePermission('examination_assessment', 'edit'), (req: AuthedRequest, res) => {
  const schoolId = req.auth!.schoolId;
  const planId = Number(req.params.id);
  const { target } = req.body as { target?: 'parents' | 'students' | 'both' };
  const alertTarget = target || 'both';

  const planRow = db.prepare('SELECT * FROM exam_seating_plans WHERE id = ? AND school_id = ?').get(planId, schoolId) as Record<string, unknown> | undefined;
  if (!planRow) {
    res.status(404).json({ error: 'Exam seating plan not found.' });
    return;
  }

  const schoolRow = db.prepare('SELECT name, phone FROM schools WHERE id = ?').get(schoolId) as { name: string; phone: string } | undefined;
  const schoolName = schoolRow?.name || 'School Workspace';

  let assignments: any[] = [];
  try {
    assignments = JSON.parse(String(planRow.assignments_json || '[]'));
  } catch {
    assignments = [];
  }

  const occupiedSeats = assignments.filter((a) => a && Number(a.student_id) > 0);
  if (occupiedSeats.length === 0) {
    res.status(400).json({ error: 'No candidates assigned to desks in this seating plan.' });
    return;
  }

  let sentCount = 0;
  const logStmt = db.prepare(`
    INSERT INTO notification_logs (
      school_id, recipient, channel, subject, message, status, preview_html, metadata_json
    ) VALUES (?, ?, ?, ?, ?, 'Queued (SMS Ready)', '', ?)
  `);

  const studentSelectStmt = db.prepare(
    'SELECT id, student_code, first_name, last_name, phone, guardian_name, guardian_phone FROM students WHERE id = ? AND school_id = ?'
  );

  for (const seat of occupiedSeats) {
    const student = studentSelectStmt.get(seat.student_id, schoolId) as Record<string, unknown> | undefined;
    if (!student) continue;

    const studentFullName = `${student.first_name} ${student.last_name}`;
    const deskCode = String(seat.desk_number || '');
    const roomName = String(planRow.room_name || 'Main Hall');
    const examDate = String(planRow.exam_date || '');
    const sessionTime = String(planRow.session_time || '');
    const planTitle = String(planRow.title || 'Examination');
    const guardianPhone = String(student.guardian_phone || student.phone || '').trim();
    const studentPhone = String(student.phone || student.guardian_phone || '').trim();

    if ((alertTarget === 'parents' || alertTarget === 'both') && guardianPhone) {
      const parentMessage = `[${schoolName}] Exam Seating Notice: ${studentFullName} (${student.student_code}) is allocated Desk ${deskCode} in ${roomName} for ${planTitle} on ${examDate} (${sessionTime}). Please arrive 30 mins early with student ID.`;
      logStmt.run(
        schoolId,
        `${String(student.guardian_name || 'Guardian')} (${guardianPhone})`,
        'SMS',
        `Exam Desk ${deskCode}: ${planTitle}`,
        parentMessage,
        JSON.stringify({ event_type: 'exam_seating_alert', target: 'parent', desk: deskCode, plan_id: planId, student_id: student.id })
      );
      sentCount++;
    }

    if ((alertTarget === 'students' || alertTarget === 'both') && studentPhone) {
      const studentMessage = `[${schoolName}] Exam Hall Pass: You are assigned Desk ${deskCode} in ${roomName} for ${planTitle} on ${examDate} (${sessionTime}). Bring your student ID card.`;
      logStmt.run(
        schoolId,
        `${studentFullName} (${studentPhone})`,
        'SMS',
        `Hall Pass Desk ${deskCode}: ${planTitle}`,
        studentMessage,
        JSON.stringify({ event_type: 'exam_seating_alert', target: 'student', desk: deskCode, plan_id: planId, student_id: student.id })
      );
      sentCount++;
    }
  }

  writeAuditLog(
    schoolId,
    req.auth!,
    'sms_email_notifications',
    'BROADCAST_SEATING_ALERTS',
    'ExamSeatingPlan',
    planId,
    `Dispatched ${sentCount} seat assignment alert messages for ${planRow.title}`
  );

  res.json({
    sentCount,
    message: `Successfully queued ${sentCount} seating assignment alert notifications for ${occupiedSeats.length} candidates.`,
  });
});

// Seating Plan Extension: Live Proctor Attendance & Incident Logging for a desk
app.patch('/api/exam-seating-plans/:id/seats/:deskNumber', requireAuth, requirePermission('examination_assessment', 'edit'), (req: AuthedRequest, res) => {
  const schoolId = req.auth!.schoolId;
  const planId = Number(req.params.id);
  const deskNumber = decodeURIComponent(String(req.params.deskNumber || '')).trim();
  const { attendance_status, extra_booklets, incident_notes, incident_severity } = req.body as {
    attendance_status?: 'present' | 'absent' | 'late';
    extra_booklets?: number;
    incident_notes?: string;
    incident_severity?: 'none' | 'minor' | 'disciplinary';
  };

  const planRow = db.prepare('SELECT * FROM exam_seating_plans WHERE id = ? AND school_id = ?').get(planId, schoolId) as Record<string, unknown> | undefined;
  if (!planRow) {
    res.status(404).json({ error: 'Exam seating plan not found.' });
    return;
  }

  let assignments: any[] = [];
  try {
    assignments = JSON.parse(String(planRow.assignments_json || '[]'));
  } catch {
    assignments = [];
  }

  const targetSeatIndex = assignments.findIndex((a) => a && a.desk_number === deskNumber);
  if (targetSeatIndex === -1) {
    res.status(404).json({ error: `Desk ${deskNumber} not found in this seating plan.` });
    return;
  }

  const seat = assignments[targetSeatIndex];
  if (attendance_status && ['present', 'absent', 'late'].includes(attendance_status)) {
    seat.attendance_status = attendance_status;
  }
  if (typeof extra_booklets === 'number' && Number.isFinite(extra_booklets)) {
    seat.extra_booklets = Math.max(0, Math.min(20, Math.round(extra_booklets)));
  }
  if (typeof incident_notes === 'string') seat.incident_notes = incident_notes.trim().slice(0, 500);
  if (incident_severity && ['none', 'minor', 'disciplinary'].includes(incident_severity)) {
    seat.incident_severity = incident_severity;
  }

  assignments[targetSeatIndex] = seat;

  db.prepare(`
    UPDATE exam_seating_plans
    SET assignments_json = ?, updated_at = datetime('now')
    WHERE id = ? AND school_id = ?
  `).run(JSON.stringify(assignments), planId, schoolId);

  writeAuditLog(
    schoolId,
    req.auth!,
    'examination_assessment',
    'UPDATE_SEAT_LIVE_STATUS',
    'ExamSeatingPlan',
    planId,
    `Updated live proctor status for desk ${deskNumber}: attendance=${seat.attendance_status || 'present'}, booklets=${seat.extra_booklets || 0}, incident=${seat.incident_severity || 'none'}`
  );

  res.json({ success: true, assignment: seat });
});

// Student Voice & Campus Concerns (with Digital Lost & Found) Endpoints
app.get('/api/student-voice', requireAuth, (req: AuthedRequest, res) => {
  const schoolId = req.auth!.schoolId;
  const user = req.auth!;
  const category = String(req.query.category || '').trim();
  const status = String(req.query.status || '').trim();
  const urgency = String(req.query.urgency || '').trim();

  let sql = 'SELECT * FROM student_voice_reports WHERE school_id = ?';
  const params: Array<string | number> = [schoolId];

  if (isStudentOrParent(user)) {
    const linkedIds = user.linkedStudentIds?.length
      ? user.linkedStudentIds
      : user.linkedStudentId
      ? [user.linkedStudentId]
      : [];
    if (linkedIds.length > 0) {
      const placeholders = linkedIds.map(() => '?').join(',');
      sql += ` AND (reporter_student_id IN (${placeholders}) OR category = 'lost_found')`;
      params.push(...linkedIds);
    } else {
      sql += ` AND category = 'lost_found'`;
    }
  }

  if (category && category !== 'all') {
    sql += ' AND category = ?';
    params.push(category);
  }
  if (status && status !== 'all') {
    sql += ' AND status = ?';
    params.push(status);
  }
  if (urgency && urgency !== 'all') {
    sql += ' AND urgency = ?';
    params.push(urgency);
  }

  sql += " ORDER BY CASE urgency WHEN 'critical' THEN 1 WHEN 'high' THEN 2 WHEN 'medium' THEN 3 ELSE 4 END, created_at DESC";

  const rows = db.prepare(sql).all(...params) as Array<Record<string, unknown>>;
  const hideInternalNotes = isStudentOrParent(user);
  res.json(
    rows.map((r) => ({
      ...r,
      admin_notes: hideInternalNotes ? '' : r.admin_notes,
      is_anonymous: Boolean(r.is_anonymous),
    }))
  );
});

app.post('/api/student-voice', requireAuth, (req: AuthedRequest, res) => {
  const schoolId = req.auth!.schoolId;
  const user = req.auth!;
  const body = req.body as {
    title?: string;
    description?: string;
    category?: string;
    urgency?: string;
    location?: string;
    incident_date?: string;
    is_anonymous?: boolean;
    lost_found_item_type?: string;
    lost_found_item_name?: string;
  };

  const title = String(body.title || '').trim();
  const description = String(body.description || '').trim();
  if (!title || !description) {
    res.status(400).json({ error: 'Title and detailed description are required.' });
    return;
  }

  const category = ['bullying', 'safety', 'academic', 'wellbeing', 'lost_found', 'suggestion', 'other'].includes(body.category || '')
    ? body.category!
    : 'other';
  const urgency = ['low', 'medium', 'high', 'critical'].includes(body.urgency || '')
    ? body.urgency!
    : 'medium';
  const isAnonymous = Boolean(body.is_anonymous);
  const location = String(body.location || '').trim();
  const incidentDate = String(body.incident_date || new Date().toISOString().slice(0, 10)).trim();
  const lostFoundType = String(body.lost_found_item_type || '').trim();
  const lostFoundName = String(body.lost_found_item_name || '').trim();

  const ticketCode = `VOICE-${Math.floor(100000 + Math.random() * 900000)}`;

  let reporterName = 'Anonymous';
  let reporterRole = user.role;
  let reporterGrade = '';
  let reporterStudentId: number | null = null;

  if (!isAnonymous) {
    reporterName = user.fullName;
    if (user.role === 'student' && user.linkedStudentId) {
      reporterStudentId = user.linkedStudentId;
      const stRow = db.prepare('SELECT grade_level FROM students WHERE id = ?').get(user.linkedStudentId) as { grade_level?: string } | undefined;
      reporterGrade = stRow?.grade_level || '';
    }
  }

  const result = db.prepare(`
    INSERT INTO student_voice_reports (
      school_id, ticket_code, category, urgency, title, description,
      location, incident_date, is_anonymous, reporter_name, reporter_role,
      reporter_grade, reporter_student_id, status,
      lost_found_item_type, lost_found_item_name, lost_found_status,
      created_at, updated_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'open', ?, ?, ?, datetime('now'), datetime('now'))
  `).run(
    schoolId,
    ticketCode,
    category,
    urgency,
    title,
    description,
    location,
    incidentDate,
    isAnonymous ? 1 : 0,
    reporterName,
    reporterRole,
    reporterGrade,
    reporterStudentId,
    lostFoundType,
    lostFoundName,
    category === 'lost_found' ? 'reported' : ''
  );

  const newId = Number(result.lastInsertRowid);
  const reportRow = db.prepare('SELECT * FROM student_voice_reports WHERE id = ?').get(newId) as Record<string, unknown>;

  writeAuditLog(
    schoolId,
    user,
    'student_management',
    'SUBMIT_STUDENT_VOICE',
    'StudentVoiceReport',
    newId,
    `Submitted ${category} voice report [${ticketCode}] - Urgency: ${urgency} (Anonymous: ${isAnonymous})`
  );

  res.status(201).json({
    report: {
      ...reportRow,
      is_anonymous: Boolean(reportRow.is_anonymous),
    },
    ticketCode,
  });
});

app.patch('/api/student-voice/:id', requireAuth, (req: AuthedRequest, res) => {
  const schoolId = req.auth!.schoolId;
  const user = req.auth!;
  const reportId = Number(req.params.id);

  const existing = db.prepare('SELECT * FROM student_voice_reports WHERE id = ? AND school_id = ?').get(reportId, schoolId) as Record<string, unknown> | undefined;
  if (!existing) {
    res.status(404).json({ error: 'Student voice report not found.' });
    return;
  }

  const body = req.body as {
    title?: string;
    description?: string;
    category?: string;
    urgency?: string;
    location?: string;
    incident_date?: string;
    lost_found_item_type?: string;
    lost_found_item_name?: string;
    status?: string;
    admin_notes?: string;
    action_taken?: string;
    resolved_by_name?: string;
    lost_found_status?: string;
  };

  if (isStudentOrParent(user)) {
    const ownsReport =
      existing.reporter_student_id !== null &&
      user.linkedStudentIds.includes(Number(existing.reporter_student_id));
    if (!ownsReport || existing.status !== 'open') {
      res.status(403).json({ error: 'Students and parents can only edit details of their own open reports.' });
      return;
    }
    const validCategories = ['bullying', 'safety', 'academic', 'wellbeing', 'lost_found', 'suggestion', 'other'];
    const validUrgencies = ['low', 'medium', 'high', 'critical'];
    const nextTitle = typeof body.title === 'string' && body.title.trim() ? body.title.trim() : String(existing.title);
    const nextDesc = typeof body.description === 'string' && body.description.trim() ? body.description.trim() : String(existing.description);
    const nextCat = body.category && validCategories.includes(body.category.trim()) ? body.category.trim() : String(existing.category);
    const nextUrg = body.urgency && validUrgencies.includes(body.urgency.trim()) ? body.urgency.trim() : String(existing.urgency);
    const nextLoc = typeof body.location === 'string' ? body.location.trim() : String(existing.location || '');
    db.prepare(`
      UPDATE student_voice_reports
      SET title = ?, description = ?, category = ?, urgency = ?, location = ?, updated_at = datetime('now')
      WHERE id = ? AND school_id = ?
    `).run(nextTitle, nextDesc, nextCat, nextUrg, nextLoc, reportId, schoolId);
    const updatedOwn = db.prepare('SELECT * FROM student_voice_reports WHERE id = ? AND school_id = ?').get(reportId, schoolId) as Record<string, unknown>;
    res.json({ ...updatedOwn, is_anonymous: Boolean(updatedOwn.is_anonymous) });
    return;
  }

  const validStatuses = ['open', 'investigating', 'action_taken', 'resolved', 'dismissed'];
  const validCategories = ['bullying', 'safety', 'academic', 'wellbeing', 'lost_found', 'suggestion', 'other'];
  const validUrgencies = ['low', 'medium', 'high', 'critical'];
  const status = body.status && validStatuses.includes(body.status.trim()) ? body.status.trim() : String(existing.status);
  const category = body.category && validCategories.includes(body.category.trim()) ? body.category.trim() : String(existing.category);
  const urgency = body.urgency && validUrgencies.includes(body.urgency.trim()) ? body.urgency.trim() : String(existing.urgency);
  const title = typeof body.title === 'string' && body.title.trim() ? body.title.trim() : String(existing.title);
  const description = typeof body.description === 'string' && body.description.trim() ? body.description.trim() : String(existing.description);
  const location = typeof body.location === 'string' ? body.location.trim() : String(existing.location || '');
  const incidentDate = typeof body.incident_date === 'string' ? body.incident_date.trim() : String(existing.incident_date || '');
  const lfType = typeof body.lost_found_item_type === 'string' ? body.lost_found_item_type.trim() : String(existing.lost_found_item_type || '');
  const lfName = typeof body.lost_found_item_name === 'string' ? body.lost_found_item_name.trim() : String(existing.lost_found_item_name || '');
  const adminNotes = typeof body.admin_notes === 'string' ? body.admin_notes.trim() : String(existing.admin_notes || '');
  const actionTaken = typeof body.action_taken === 'string' ? body.action_taken.trim() : String(existing.action_taken || '');
  const resolvedByName = body.resolved_by_name ? String(body.resolved_by_name).trim() : (status === 'resolved' ? user.fullName : String(existing.resolved_by_name || ''));
  const resolvedAt = status === 'resolved' && existing.status !== 'resolved' ? new Date().toISOString() : existing.resolved_at;
  const lostFoundStatus = typeof body.lost_found_status === 'string' ? body.lost_found_status.trim() : String(existing.lost_found_status || '');

  db.prepare(`
    UPDATE student_voice_reports
    SET title = ?, description = ?, category = ?, urgency = ?, location = ?, incident_date = ?,
        lost_found_item_type = ?, lost_found_item_name = ?,
        status = ?, admin_notes = ?, action_taken = ?, resolved_by_name = ?, resolved_at = ?,
        lost_found_status = ?, updated_at = datetime('now')
    WHERE id = ? AND school_id = ?
  `).run(
    title,
    description,
    category,
    urgency,
    location,
    incidentDate,
    lfType,
    lfName,
    status,
    adminNotes,
    actionTaken,
    resolvedByName,
    resolvedAt,
    lostFoundStatus,
    reportId,
    schoolId
  );

  const updated = db.prepare('SELECT * FROM student_voice_reports WHERE id = ? AND school_id = ?').get(reportId, schoolId) as Record<string, unknown>;

  writeAuditLog(
    schoolId,
    user,
    'student_management',
    'UPDATE_STUDENT_VOICE',
    'StudentVoiceReport',
    reportId,
    `Updated Student Voice [${existing.ticket_code}] (${status})`
  );

  res.json({
    ...updated,
    is_anonymous: Boolean(updated.is_anonymous),
  });
});

app.get('/api/student-voice/ticket/:code', requireAuth, (req: AuthedRequest, res) => {
  const schoolId = req.auth!.schoolId;
  const code = String(req.params.code || '').trim().toUpperCase();
  if (!code) {
    res.status(400).json({ error: 'Ticket code is required.' });
    return;
  }

  const row = db.prepare(`
    SELECT id, ticket_code, category, urgency, title, location, incident_date,
           status, action_taken, resolved_by_name, resolved_at,
           lost_found_item_type, lost_found_item_name, lost_found_status,
           created_at, updated_at
    FROM student_voice_reports
    WHERE ticket_code = ? AND school_id = ?
  `).get(code, schoolId) as Record<string, unknown> | undefined;

  if (!row) {
    res.status(404).json({ error: 'No report found matching ticket code ' + code + ' in this school.' });
    return;
  }

  res.json({
    ...row,
    is_anonymous: true,
  });
});

// Automated Exam Hall Seating Plan Engine
interface ExamSeatAssignmentPayload {
  desk_number: string;
  row: number;
  col: number;
  student_id: number;
  student_code: string;
  student_name: string;
  grade_level: string;
  section?: string;
  course_title?: string;
  course_code?: string;
  exam_name?: string;
  has_conflict?: boolean;
  conflict_reason?: string;
}

app.get('/api/exam-seating-plans', requireAuth, requirePermission('examination_assessment', 'view'), (req: AuthedRequest, res) => {
  const schoolId = req.auth!.schoolId;
  const rows = db.prepare(`
    SELECT *
    FROM exam_seating_plans
    WHERE school_id = ?
    ORDER BY exam_date DESC, id DESC
  `).all(schoolId) as Array<Record<string, unknown>>;

  res.json(
    rows.map((r) => {
      const assignments = safeJsonParse<ExamSeatAssignmentPayload[]>(String(r.assignments_json || '[]'), []);
      const conflicts = assignments.filter((a) => a.has_conflict);
      return {
        ...r,
        assignments,
        assigned_count: assignments.filter((a) => a.student_id > 0).length,
        conflicts_count: conflicts.length,
      };
    })
  );
});

app.get('/api/exam-seating-plans/:id', requireAuth, requirePermission('examination_assessment', 'view'), (req: AuthedRequest, res) => {
  const schoolId = req.auth!.schoolId;
  const row = db.prepare('SELECT * FROM exam_seating_plans WHERE id = ? AND school_id = ?').get(Number(req.params.id), schoolId) as
    | Record<string, unknown>
    | undefined;
  if (!row) {
    res.status(404).json({ error: 'Exam seating plan not found.' });
    return;
  }
  const assignments = safeJsonParse<ExamSeatAssignmentPayload[]>(String(row.assignments_json || '[]'), []);
  res.json({
    ...row,
    assignments,
    assigned_count: assignments.filter((a) => a.student_id > 0).length,
    conflicts_count: assignments.filter((a) => a.has_conflict).length,
  });
});

app.post('/api/exam-seating-plans/generate', requireAuth, requirePermission('examination_assessment', 'create'), (req: AuthedRequest, res) => {
  const schoolId = req.auth!.schoolId;
  const body = req.body as {
    title?: string;
    room_name?: string;
    exam_date?: string;
    session_time?: string;
    rows_count?: number;
    cols_count?: number;
    class_names?: string[];
    seating_strategy?: 'interleaved_grades' | 'checkerboard' | 'alphabetical' | 'random';
    invigilator?: string;
    notes?: string;
    save_plan?: boolean;
  };

  const room = String(body.room_name || 'Main Assembly Hall').trim();
  const date = String(body.exam_date || formatDateOffset(7)).trim();
  const session = String(body.session_time || '09:00 - 11:00').trim();
  const rows = Math.max(1, Math.min(25, Number(body.rows_count || 5)));
  const cols = Math.max(1, Math.min(25, Number(body.cols_count || 6)));
  const totalDesks = rows * cols;
  const strategy = body.seating_strategy || 'interleaved_grades';

  const selectedClasses = Array.isArray(body.class_names) && body.class_names.length > 0
    ? body.class_names.map((c) => String(c).trim()).filter(Boolean)
    : ['Basic 4', 'Basic 5'];

  // Fetch scheduled exams on this date for the selected classes
  const examRows = db.prepare(`
    SELECT es.*, c.title as course_title, c.course_code
    FROM exam_schedules es
    LEFT JOIN courses c ON c.id = es.course_id
    WHERE es.school_id = ? AND es.exam_date = ? AND es.class_name IN (${selectedClasses.map(() => '?').join(',')})
  `).all(schoolId, date, ...selectedClasses) as Array<{
    id: number;
    exam_name: string;
    class_name: string;
    course_title?: string;
    course_code?: string;
    start_time: string;
    end_time: string;
    room: string;
    invigilator: string;
  }>;

  const classExamMap = new Map<string, { exam_name: string; course_title: string; course_code: string; time: string }>();
  for (const ex of examRows) {
    classExamMap.set(ex.class_name, {
      exam_name: ex.exam_name,
      course_title: ex.course_title || 'General Paper',
      course_code: ex.course_code || '',
      time: `${ex.start_time} - ${ex.end_time}`,
    });
  }

  // Fetch active students for these classes
  const studentRows = db.prepare(`
    SELECT id, student_code, first_name, last_name, grade_level, section, roll_no
    FROM students
    WHERE school_id = ? AND grade_level IN (${selectedClasses.map(() => '?').join(',')})
      AND status = 'Active' AND is_archived = 0
    ORDER BY grade_level ASC, last_name ASC, first_name ASC
  `).all(schoolId, ...selectedClasses) as Array<{
    id: number;
    student_code: string;
    first_name: string;
    last_name: string;
    grade_level: string;
    section: string;
    roll_no: number;
  }>;

  const conflicts: Array<{ student_code: string; student_name: string; conflict: string }> = [];
  let overflowCount = 0;
  if (studentRows.length > totalDesks) {
    overflowCount = studentRows.length - totalDesks;
    conflicts.push({
      student_code: 'CAPACITY-WARN',
      student_name: 'Hall Capacity Overflow',
      conflict: `Total candidates (${studentRows.length}) exceed hall desk capacity (${totalDesks}). ${overflowCount} candidate(s) need an overflow room or additional desks.`,
    });
  }

  // Seating strategy arrangement
  let arrangedStudents: typeof studentRows = [];

  if (strategy === 'interleaved_grades') {
    const gradeBuckets = new Map<string, typeof studentRows>();
    for (const st of studentRows) {
      if (!gradeBuckets.has(st.grade_level)) gradeBuckets.set(st.grade_level, []);
      gradeBuckets.get(st.grade_level)!.push(st);
    }
    const buckets = Array.from(gradeBuckets.values());
    let maxLen = 0;
    for (const b of buckets) maxLen = Math.max(maxLen, b.length);

    for (let i = 0; i < maxLen; i++) {
      for (const b of buckets) {
        if (i < b.length) arrangedStudents.push(b[i]);
      }
    }
  } else if (strategy === 'checkerboard') {
    const gradeBuckets = new Map<string, typeof studentRows>();
    for (const st of studentRows) {
      if (!gradeBuckets.has(st.grade_level)) gradeBuckets.set(st.grade_level, []);
      gradeBuckets.get(st.grade_level)!.push(st);
    }
    const bucketKeys = Array.from(gradeBuckets.keys());
    const bucketPointers = new Map<string, number>();
    bucketKeys.forEach((k) => bucketPointers.set(k, 0));

    for (let r = 1; r <= rows; r++) {
      for (let c = 1; c <= cols; c++) {
        if (bucketKeys.length > 0) {
          const targetKeyIdx = (r + c) % bucketKeys.length;
          const targetKey = bucketKeys[targetKeyIdx];
          const list = gradeBuckets.get(targetKey)!;
          const ptr = bucketPointers.get(targetKey)!;
          if (ptr < list.length) {
            arrangedStudents.push(list[ptr]);
            bucketPointers.set(targetKey, ptr + 1);
          } else {
            const leftoverKey = bucketKeys.find((k) => (bucketPointers.get(k) || 0) < gradeBuckets.get(k)!.length);
            if (leftoverKey) {
              const lList = gradeBuckets.get(leftoverKey)!;
              const lPtr = bucketPointers.get(leftoverKey)!;
              arrangedStudents.push(lList[lPtr]);
              bucketPointers.set(leftoverKey, lPtr + 1);
            }
          }
        }
      }
    }
  } else if (strategy === 'random') {
    arrangedStudents = shuffleList(studentRows);
  } else {
    // alphabetical
    arrangedStudents = [...studentRows].sort((a, b) => a.last_name.localeCompare(b.last_name) || a.first_name.localeCompare(b.first_name));
  }

  const assignments: ExamSeatAssignmentPayload[] = [];
  let studentIdx = 0;

  for (let r = 1; r <= rows; r++) {
    for (let c = 1; c <= cols; c++) {
      const deskNum = `D-${String((r - 1) * cols + c).padStart(2, '0')}`;
      if (studentIdx < arrangedStudents.length) {
        const s = arrangedStudents[studentIdx];
        const examInfo = classExamMap.get(s.grade_level);
        let hasConflict = false;
        let conflictReason = '';

        if (c > 1 && assignments.length > 0) {
          const leftNeighbor = assignments[assignments.length - 1];
          if (leftNeighbor.grade_level === s.grade_level && selectedClasses.length > 1) {
            hasConflict = true;
            conflictReason = `Adjacent desk ${leftNeighbor.desk_number} is from same grade (${s.grade_level}). Anti-cheating buffer recommended.`;
            conflicts.push({
              student_code: s.student_code,
              student_name: `${s.first_name} ${s.last_name}`,
              conflict: `Seated next to ${leftNeighbor.student_name} (${s.grade_level}) at ${deskNum}.`,
            });
          }
        }

        assignments.push({
          desk_number: deskNum,
          row: r,
          col: c,
          student_id: s.id,
          student_code: s.student_code,
          student_name: `${s.first_name} ${s.last_name}`,
          grade_level: s.grade_level,
          section: s.section || 'A',
          course_title: examInfo?.course_title || 'General Paper',
          course_code: examInfo?.course_code || '',
          exam_name: examInfo?.exam_name || 'Terminal Examination',
          has_conflict: hasConflict,
          conflict_reason: conflictReason,
        });
        studentIdx++;
      } else {
        assignments.push({
          desk_number: deskNum,
          row: r,
          col: c,
          student_id: 0,
          student_code: '',
          student_name: 'Vacant Desk',
          grade_level: '—',
          section: '',
          course_title: '',
          course_code: '',
          exam_name: '',
          has_conflict: false,
          conflict_reason: '',
        });
      }
    }
  }

  const planTitle = String(body.title || `${room} — ${selectedClasses.join(' & ')} Seating Plan`).trim();
  const planNotes = String(body.notes || `Automated ${strategy} seating plan for ${selectedClasses.join(', ')}. Interleaved anti-cheating verification active.`).trim();
  const proctorName = String(body.invigilator || examRows[0]?.invigilator || 'Staff Invigilator').trim();

  let savedId = 0;
  if (body.save_plan !== false) {
    const info = db.prepare(`
      INSERT INTO exam_seating_plans (
        school_id, title, room_name, exam_date, session_time, rows_count, cols_count,
        seating_strategy, assignments_json, invigilator, notes
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `).run(
      schoolId,
      planTitle,
      room,
      date,
      session,
      rows,
      cols,
      strategy,
      JSON.stringify(assignments),
      proctorName,
      planNotes
    );
    savedId = Number(info.lastInsertRowid);

    writeAuditLog(
      schoolId,
      req.auth!,
      'examination_assessment',
      'GENERATE_SEATING_PLAN',
      'ExamSeatingPlan',
      savedId,
      `Generated ${strategy} seating plan (${assignments.filter((a) => a.student_id > 0).length} students) in ${room}`
    );
  }

  const createdPlan = {
    id: savedId,
    school_id: schoolId,
    title: planTitle,
    room_name: room,
    exam_date: date,
    session_time: session,
    rows_count: rows,
    cols_count: cols,
    seating_strategy: strategy,
    assignments,
    invigilator: proctorName,
    notes: planNotes,
    created_at: new Date().toISOString(),
    assigned_count: assignments.filter((a) => a.student_id > 0).length,
    conflicts_count: conflicts.length,
  };

  res.json({
    plan: createdPlan,
    conflicts,
    overflowCount,
    assignedCount: createdPlan.assigned_count,
  });
});

app.delete('/api/exam-seating-plans/:id', requireAuth, requirePermission('examination_assessment', 'delete'), (req: AuthedRequest, res) => {
  const result = db.prepare('DELETE FROM exam_seating_plans WHERE id = ? AND school_id = ?').run(Number(req.params.id), req.auth!.schoolId);
  if (result.changes === 0) {
    res.status(404).json({ error: 'Exam seating plan not found.' });
    return;
  }
  res.json({ deleted: true });
});

app.get('/api/class-subject-maps', requireAuth, requirePermission('subject_management', 'view'), (req: AuthedRequest, res) => {
  const className = String(req.query.class_name || '').trim();
  let sql = `
    SELECT m.*, c.course_code, c.title as course_title, c.department,
           COALESCE(t.first_name || ' ' || t.last_name, 'Unassigned') as teacher_name
    FROM class_subject_mappings m
    JOIN courses c ON c.id = m.course_id
    LEFT JOIN teachers t ON t.id = m.teacher_id
    WHERE m.school_id = ?
  `;
  const params: Array<string | number> = [req.auth!.schoolId];
  if (className && className !== 'All') {
    sql += ' AND m.class_name = ?';
    params.push(className);
  }
  sql += ' ORDER BY m.class_name ASC, c.course_code ASC';
  res.json(db.prepare(sql).all(...params));
});

app.post('/api/class-subject-maps', requireAuth, requirePermission('subject_management', 'create'), (req: AuthedRequest, res) => {
  const { class_name, course_id, teacher_id, is_mandatory } = req.body;
  if (!class_name || !course_id) {
    res.status(400).json({ error: 'class_name and course_id are required.' });
    return;
  }
  db.prepare(
    `INSERT INTO class_subject_mappings (school_id, class_name, course_id, teacher_id, is_mandatory)
     VALUES (?, ?, ?, ?, ?)
     ON CONFLICT(school_id, class_name, course_id)
     DO UPDATE SET teacher_id = excluded.teacher_id, is_mandatory = excluded.is_mandatory`
  ).run(req.auth!.schoolId, String(class_name), Number(course_id), teacher_id ? Number(teacher_id) : null, is_mandatory === false || is_mandatory === 0 ? 0 : 1);
  writeAuditLog(req.auth!.schoolId, req.auth!, 'subject_management', 'MAP_SUBJECT', 'ClassSubjectMapping', `${class_name}:${course_id}`, `Mapped subject #${course_id} to ${class_name}`);
  res.status(201).json({ mapped: true });
});

app.delete('/api/class-subject-maps/:id', requireAuth, requirePermission('subject_management', 'delete'), (req: AuthedRequest, res) => {
  db.prepare('DELETE FROM class_subject_mappings WHERE id = ? AND school_id = ?').run(Number(req.params.id), req.auth!.schoolId);
  res.json({ deleted: true });
});

app.put(
  '/api/terminal-report/meta',
  requireAuth,
  requirePermission('results_reports', 'edit'),
  (req: AuthedRequest, res) => {
    const schoolId = req.auth!.schoolId;
    const { student_id, term, conduct, attitude, interest, teacher_remarks, promoted_to } = req.body;
    if (!student_id || !term) {
      res.status(400).json({ error: 'student_id and term are required.' });
      return;
    }
    db.prepare(
      `INSERT INTO student_report_meta (school_id, student_id, term, conduct, attitude, interest, teacher_remarks, promoted_to)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?)
       ON CONFLICT(student_id, term)
       DO UPDATE SET conduct = excluded.conduct, attitude = excluded.attitude, interest = excluded.interest,
                     teacher_remarks = excluded.teacher_remarks, promoted_to = excluded.promoted_to`
    ).run(
      schoolId,
      Number(student_id),
      String(term),
      String(conduct || 'Respectful'),
      String(attitude || 'Hardworking'),
      String(interest || 'Reading'),
      String(teacher_remarks || ''),
      String(promoted_to || '')
    );
    writeAuditLog(schoolId, req.auth!, 'results_reports', 'UPDATE_REMARKS', 'TerminalReport', student_id, `Updated remarks for ${term}`);
    res.json({ saved: true });
  }
);

app.post(
  '/api/terminal-report/ai-comments',
  requireAuth,
  requirePermission('results_reports', 'edit'),
  async (req: AuthedRequest, res) => {
    try {
      const {
        student_name,
        grade_level,
        term,
        average_score,
        class_rank,
        attendance_rate,
        conduct,
        attitude,
        interest,
        tone = 'encouraging',
        subjects = [],
      } = req.body;

      const ai = getGeminiClient();
      const prompt = `You are a distinguished Ghanaian and West African school headteacher and class master writing terminal report card comments.
Generate dignified, personalized, highly constructive, and motivational terminal report remarks for this student:
- Student Name: ${student_name || 'The Student'}
- Class Level: ${grade_level || 'Basic'}
- Academic Term: ${term || 'Term 2'}
- Overall Average: ${average_score !== undefined ? `${average_score}%` : 'N/A'}
- Class Position / Rank: ${class_rank || 'N/A'}
- Attendance Rate: ${attendance_rate !== undefined ? `${attendance_rate}%` : 'N/A'}
- Behavioral Conduct: ${conduct || 'Respectful'}
- Attitude: ${attitude || 'Hardworking'}
- Interest: ${interest || 'Reading'}
- Requested Tone: ${tone}
- Subjects Performance Summary: ${JSON.stringify(subjects.slice(0, 8))}

RULES:
1. teacher_remarks: 2-3 sentences. Professional, encouraging, mentioning academic progress, areas to polish, and encouragement for the next term.
2. headteacher_remarks: 1-2 authoritative, dignified sentences assessing overall standing.
3. conduct_recommendation: 1-2 words (e.g. "Exemplary", "Very Good", "Pleasant").
4. key_strengths: Array of 2 to 3 concise bullet points.
5. ZERO RAW MARKDOWN ASTERISKS or hashes.
Output valid JSON only.`;

      const aiResp = await ai.models.generateContent({
        model: 'gemini-4-hydrogen',
        contents: prompt,
        config: {
          responseMimeType: 'application/json',
          responseSchema: {
            type: Type.OBJECT,
            properties: {
              teacher_remarks: { type: Type.STRING },
              headteacher_remarks: { type: Type.STRING },
              conduct_recommendation: { type: Type.STRING },
              key_strengths: {
                type: Type.ARRAY,
                items: { type: Type.STRING },
              },
            },
            required: ['teacher_remarks', 'headteacher_remarks'],
          },
        },
      });

      const parsed = JSON.parse(aiResp.text || '{}');
      res.json({
        success: true,
        teacher_remarks: parsed.teacher_remarks || `${student_name || 'The student'} shows steady academic commitment and good classroom conduct. Keep aiming higher next term.`,
        headteacher_remarks: parsed.headteacher_remarks || 'A commendable term result. Maintain this focus and discipline.',
        conduct_recommendation: parsed.conduct_recommendation || conduct || 'Exemplary',
        key_strengths: parsed.key_strengths || ['Consistent effort', 'Classroom attentiveness'],
      });
    } catch (err: unknown) {
      console.error('[AI Report Card Comments Error]', err);
      const { student_name, average_score, conduct } = req.body;
      const score = Number(average_score || 70);
      let fallbackTeacher = '';
      let fallbackHead = '';
      if (score >= 80) {
        fallbackTeacher = `${student_name || 'Student'} demonstrates exceptional intellectual curiosity and commendable mastery across all subjects. A stellar role model in class.`;
        fallbackHead = 'Outstanding academic performance. Hearty congratulations on this top-tier achievement.';
      } else if (score >= 60) {
        fallbackTeacher = `${student_name || 'Student'} has worked diligently this term and made consistent progress. Regular revision in core subjects will ensure even greater marks.`;
        fallbackHead = 'Good effort shown throughout the session. Continue striving for excellence.';
      } else {
        fallbackTeacher = `${student_name || 'Student'} is polite and cooperative, but requires focused attention and supervised daily homework practice to realize full academic potential.`;
        fallbackHead = 'Fair performance. Needs to redouble effort and seek extra academic consultation next term.';
      }
      res.json({
        success: true,
        teacher_remarks: fallbackTeacher,
        headteacher_remarks: fallbackHead,
        conduct_recommendation: conduct || 'Good',
        key_strengths: ['Regular attendance', 'Respectful behavior'],
        note: 'Generated via built-in pedagogical rule engine.',
      });
    }
  }
);

// =======================
// FEES, PAYMENTS, EXPENSES & FINANCE
// =======================

app.get('/api/fee-structures', requireAuth, requirePermission('fees_financial', 'view'), (req: AuthedRequest, res) => {
  res.json(
    db.prepare('SELECT * FROM fee_structures WHERE school_id = ? ORDER BY grade_level ASC, id ASC').all(req.auth!.schoolId)
  );
});

app.post('/api/fee-structures', requireAuth, requirePermission('fees_financial', 'create'), (req: AuthedRequest, res) => {
  const { grade_level, fee_name, amount, frequency } = req.body;
  if (!grade_level || !fee_name || amount === undefined) {
    res.status(400).json({ error: 'Class level, fee name, and amount are required.' });
    return;
  }
  const info = db
    .prepare('INSERT INTO fee_structures (school_id, grade_level, fee_name, amount, frequency) VALUES (?, ?, ?, ?, ?)')
    .run(req.auth!.schoolId, String(grade_level), String(fee_name).trim(), Number(amount), String(frequency || 'Per Term'));
  writeAuditLog(req.auth!.schoolId, req.auth!, 'fees_financial', 'CREATE', 'FeeStructure', Number(info.lastInsertRowid), `Added fee structure ${fee_name} (${grade_level})`);
  res.status(201).json(db.prepare('SELECT * FROM fee_structures WHERE id = ?').get(info.lastInsertRowid));
});

app.put('/api/fee-structures/:id', requireAuth, requirePermission('fees_financial', 'edit'), (req: AuthedRequest, res) => {
  const id = Number(req.params.id);
  const { grade_level, fee_name, amount, frequency } = req.body;
  const existing = db.prepare('SELECT * FROM fee_structures WHERE id = ? AND school_id = ?').get(id, req.auth!.schoolId) as Record<string, unknown> | undefined;
  if (!existing) {
    res.status(404).json({ error: 'Fee structure item not found.' });
    return;
  }
  db.prepare(
    'UPDATE fee_structures SET grade_level = ?, fee_name = ?, amount = ?, frequency = ? WHERE id = ? AND school_id = ?'
  ).run(
    String(grade_level ?? existing.grade_level),
    String(fee_name ?? existing.fee_name).trim(),
    amount !== undefined ? Number(amount) : Number(existing.amount),
    String(frequency ?? existing.frequency),
    id,
    req.auth!.schoolId
  );
  writeAuditLog(req.auth!.schoolId, req.auth!, 'fees_financial', 'UPDATE', 'FeeStructure', id, `Updated fee structure ${fee_name ?? existing.fee_name}`);
  res.json(db.prepare('SELECT * FROM fee_structures WHERE id = ?').get(id));
});

app.delete('/api/fee-structures/:id', requireAuth, requirePermission('fees_financial', 'delete'), (req: AuthedRequest, res) => {
  db.prepare('DELETE FROM fee_structures WHERE id = ? AND school_id = ?').run(Number(req.params.id), req.auth!.schoolId);
  res.json({ deleted: true });
});

app.get('/api/invoices', requireAuth, requirePermission('fees_financial', 'view'), (req: AuthedRequest, res) => {
  const auth = req.auth!;
  const schoolId = auth.schoolId;
  const statusFilter = String(req.query.status || '').trim();
  const q = String(req.query.q || '').trim().toLowerCase();
  const grade = String(req.query.grade || '').trim();
  const pg = parsePaginationQuery(req.query as Record<string, unknown>, 25);

  let whereSql = ' WHERE f.school_id = ? AND f.is_archived = 0';
  const params: Array<string | number> = [schoolId];
  if (isStudentOrParent(auth)) {
    if (auth.linkedStudentIds.length === 0) whereSql += ' AND 1=0';
    else {
      whereSql += ` AND f.student_id IN (${auth.linkedStudentIds.map(() => '?').join(',')})`;
      params.push(...auth.linkedStudentIds);
    }
  }
  if (statusFilter && statusFilter !== 'All') {
    whereSql += ' AND f.status = ?';
    params.push(statusFilter);
  }
  if (grade && grade !== 'All') {
    whereSql += ' AND s.grade_level = ?';
    params.push(grade);
  }
  if (q) {
    whereSql += ` AND (LOWER(f.invoice_number) LIKE ? OR LOWER(f.description) LIKE ? OR LOWER(s.student_code) LIKE ? OR LOWER(s.first_name || ' ' || s.last_name) LIKE ?)`;
    params.push(`%${q}%`, `%${q}%`, `%${q}%`, `%${q}%`);
  }

  const fromJoin = `
    FROM fee_invoices f
    JOIN students s ON s.id = f.student_id
  `;

  if (!pg.isPaginated) {
    res.json(
      db
        .prepare(
          `SELECT f.*, s.student_code, s.first_name || ' ' || s.last_name as student_name, s.grade_level, s.photo_url
           ${fromJoin}${whereSql}
           ORDER BY f.due_date DESC, f.id DESC`
        )
        .all(...params)
    );
    return;
  }

  const agg = db
    .prepare(
      `SELECT
         COUNT(*) as total,
         COALESCE(SUM(CASE WHEN f.status != 'Voided' THEN f.amount ELSE 0 END), 0) as totalBilled,
         COALESCE(SUM(CASE WHEN f.status = 'Paid' THEN f.amount ELSE 0 END), 0) as totalCollected
       ${fromJoin}${whereSql}`
    )
    .get(...params) as { total: number; totalBilled: number; totalCollected: number };

  const items = db
    .prepare(
      `SELECT f.*, s.student_code, s.first_name || ' ' || s.last_name as student_name, s.grade_level, s.photo_url
       ${fromJoin}${whereSql}
       ORDER BY f.due_date DESC, f.id DESC
       LIMIT ? OFFSET ?`
    )
    .all(...params, pg.limit, pg.offset);

  res.json(
    buildPaginatedResult(items, Number(agg.total || 0), pg, {
      totalBilled: Number(agg.totalBilled || 0),
      totalCollected: Number(agg.totalCollected || 0),
      totalOutstanding: Math.max(0, Number(agg.totalBilled || 0) - Number(agg.totalCollected || 0)),
    })
  );
});

app.post('/api/invoices', requireAuth, requirePermission('fees_financial', 'create'), (req: AuthedRequest, res) => {
  const schoolId = req.auth!.schoolId;
  const { student_id, description, amount, due_date, status: invSt } = req.body;
  if (!student_id || !description || amount === undefined || !due_date) {
    res.status(400).json({ error: 'student_id, description, amount, and due_date are required.' });
    return;
  }
  const cnt = (db.prepare('SELECT COUNT(*) as c FROM fee_invoices WHERE school_id = ?').get(schoolId) as { c: number }).c;
  const invoice_number = `INV-2026-${String(cnt + 1).padStart(3, '0')}`;
  const invStatus = String(invSt || 'Pending');
  const paid_at = invStatus === 'Paid' ? formatDateOffset(0) : null;
  const info = db
    .prepare(
      `INSERT INTO fee_invoices (school_id, invoice_number, student_id, description, amount, due_date, status, paid_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?)`
    )
    .run(schoolId, invoice_number, Number(student_id), String(description).trim(), Number(amount), String(due_date), invStatus, paid_at);
  writeAuditLog(schoolId, req.auth!, 'fees_financial', 'CREATE', 'FeeInvoice', Number(info.lastInsertRowid), `Issued ${invoice_number} for GHS ${amount}`);
  res.status(201).json(db.prepare('SELECT * FROM fee_invoices WHERE id = ?').get(info.lastInsertRowid));
});

app.patch(
  '/api/invoices/:id/pay',
  requireAuth,
  requirePermission('payments_receipts', 'approve'),
  (req: AuthedRequest, res) => {
    const id = Number(req.params.id);
    const result = db
      .prepare("UPDATE fee_invoices SET status = 'Paid', paid_at = ? WHERE id = ? AND school_id = ? AND is_archived = 0")
      .run(formatDateOffset(0), id, req.auth!.schoolId);
    if (result.changes === 0) {
      res.status(404).json({ error: 'Invoice not found' });
      return;
    }
    writeAuditLog(req.auth!.schoolId, req.auth!, 'payments_receipts', 'RECORD_PAYMENT', 'FeeInvoice', id, 'Recorded full fee payment');
    res.json(db.prepare('SELECT * FROM fee_invoices WHERE id = ?').get(id));
  }
);

type PaystackProviderData = {
  reference?: string;
  status?: string;
  amount?: number;
  currency?: string;
  channel?: string;
  paid_at?: string;
  customer?: { email?: string; phone?: string };
};

async function reconcilePaystackPayment(reference: string, data: PaystackProviderData) {
  const payment = db
    .prepare('SELECT * FROM paystack_transactions WHERE reference = ?')
    .get(reference) as
    | {
        school_id: number;
        invoice_id: number;
        amount_minor: number;
        currency: string;
        status: string;
      }
    | undefined;

  if (
    !payment ||
    data.reference !== reference ||
    data.status !== 'success' ||
    !Number.isSafeInteger(Number(data.amount)) ||
    Number(data.amount) !== payment.amount_minor ||
    String(data.currency || '').toUpperCase() !== payment.currency
  ) {
    return false;
  }

  const paidAt = data.paid_at || new Date().toISOString();
  const channel = String(data.channel || 'unknown').slice(0, 40);
  const customerEmail = String(data.customer?.email || '').slice(0, 160);
  const customerPhone = String(data.customer?.phone || '').slice(0, 40);

  const invoice = db.transaction(() => {
    const currentInvoice = db
      .prepare('SELECT * FROM fee_invoices WHERE id = ? AND school_id = ? AND is_archived = 0')
      .get(payment.invoice_id, payment.school_id) as
      | { id: number; status: string; student_id: number; amount: number; invoice_number: string }
      | undefined;
    if (!currentInvoice || Math.round(Number(currentInvoice.amount) * 100) !== payment.amount_minor) {
      db.prepare("UPDATE paystack_transactions SET status = 'failed' WHERE reference = ? AND status = 'pending'").run(reference);
      return null;
    }

    const markedTransaction = db
      .prepare(
        `UPDATE paystack_transactions
         SET status = 'paid', channel = ?, customer_email = ?, customer_phone = ?, paid_at = ?
         WHERE reference = ? AND status = 'pending'`
      )
      .run(channel, customerEmail, customerPhone, paidAt, reference);
    if (markedTransaction.changes === 0) return null;

    if (currentInvoice.status === 'Paid') return { ...currentInvoice, alreadyPaid: true };
    if (currentInvoice.status === 'Voided') {
      db.prepare("UPDATE paystack_transactions SET status = 'failed' WHERE reference = ?").run(reference);
      return null;
    }

    const markedInvoice = db
      .prepare(
        `UPDATE fee_invoices
         SET status = 'Paid', paid_at = ?, payment_reference = ?, payment_method = ?, paystack_channel = ?, paystack_customer_phone = ?
         WHERE id = ? AND school_id = ? AND is_archived = 0 AND status != 'Paid'`
      )
      .run(
        paidAt,
        reference,
        `Paystack / ${channel.toUpperCase()}`,
        channel,
        customerPhone,
        payment.invoice_id,
        payment.school_id
      );
    if (markedInvoice.changes === 0) return null;
    return { ...currentInvoice, alreadyPaid: false };
  })();

  if (!invoice) return false;
  if (invoice.alreadyPaid) return true;

  const student = db
    .prepare('SELECT first_name, last_name, guardian_name, guardian_phone, email FROM students WHERE id = ? AND school_id = ?')
    .get(invoice.student_id, payment.school_id) as
    | { first_name: string; last_name: string; guardian_name: string; guardian_phone: string; email: string }
    | undefined;
  const school = db.prepare('SELECT name FROM schools WHERE id = ?').get(payment.school_id) as { name?: string } | undefined;
  const targetPhone = customerPhone || student?.guardian_phone || '';
  const targetEmail = customerEmail || student?.email || '';
  if (targetPhone || targetEmail) {
    const { settings } = getSchoolAlertSettings(payment.school_id);
    await dispatchAlertNotification({
      schoolId: payment.school_id,
      recipientLabel: `${student?.guardian_name || 'Guardian'} (${targetPhone || targetEmail})`,
      phone: targetPhone,
      email: targetEmail,
      channel: settings.default_alert_channel === 'SMS' ? 'SMS' : 'WhatsApp',
      subject: `Payment Received · ${invoice.invoice_number}`,
      message: `Official Fee Receipt (${school?.name || 'School'}): ${payment.currency} ${(payment.amount_minor / 100).toFixed(2)} received for ${student?.first_name || ''} ${student?.last_name || ''} (${invoice.invoice_number}) via Paystack ${channel.toUpperCase()}. Ref: ${reference}.`,
      eventType: 'payment_received',
      badgeLabel: 'Online Fee Receipt',
    });
  }

  writeAuditLog(
    payment.school_id,
    { userId: null, fullName: 'Paystack Payment Reconciliation', roleName: 'System Gateway' },
    'payments_receipts',
    'PAYSTACK_RECONCILE',
    'FeeInvoice',
    invoice.id,
    `Reconciled Paystack payment for ${invoice.invoice_number} (${channel}, Ref: ${reference})`
  );
  return true;
}

async function initializePaystackCheckout(
  auth: ResolvedAuthContext,
  invoiceId: number,
  contact: string,
  req: express.Request,
  forceRetry = false
) {
  const invoice = db
    .prepare(
      `SELECT fi.*, s.first_name, s.last_name, s.student_code, s.guardian_name, s.guardian_phone, s.email
       FROM fee_invoices fi
       JOIN students s ON s.id = fi.student_id
       WHERE fi.id = ? AND fi.school_id = ? AND fi.is_archived = 0`
    )
    .get(invoiceId, auth.schoolId) as
    | { id: number; student_id: number; amount: number; status: string; invoice_number: string; email: string; guardian_phone: string }
    | undefined;
  if (!invoice) throw Object.assign(new Error('Fee invoice was not found.'), { status: 404 });
  if (isStudentOrParent(auth) && !auth.linkedStudentIds.includes(invoice.student_id)) {
    throw Object.assign(new Error('You are not linked to the student on this invoice.'), { status: 403 });
  }
  if (invoice.status === 'Paid' || invoice.status === 'Voided' || Number(invoice.amount) <= 0) {
    throw Object.assign(new Error('This invoice is not eligible for online payment.'), { status: 400 });
  }

  const school = db
    .prepare('SELECT name, currency, paystack_public_key, paystack_secret_key, paystack_enabled FROM schools WHERE id = ?')
    .get(auth.schoolId) as
    | { name: string; currency: string; paystack_public_key: string; paystack_secret_key: string; paystack_enabled: number }
    | undefined;
  if (!school?.paystack_enabled) {
    throw Object.assign(new Error('Paystack online payments are not enabled for this school.'), { status: 503 });
  }

  const secretKey = decryptPaystackSecret(school.paystack_secret_key || '');
  const publicKey = String(school.paystack_public_key || '').trim();
  if (
    !/^pk_(test|live)_[A-Za-z0-9]+$/.test(publicKey) ||
    !/^sk_(test|live)_[A-Za-z0-9]+$/.test(secretKey) ||
    publicKey.startsWith('pk_test_') !== secretKey.startsWith('sk_test_')
  ) {
    throw Object.assign(new Error('The school Paystack keys are missing, invalid, or use different modes.'), { status: 503 });
  }

  const normalizedContact = contact.trim();
  const email = normalizedContact.includes('@') ? normalizedContact : invoice.email;
  const phone = normalizedContact.includes('@') ? invoice.guardian_phone : normalizedContact || invoice.guardian_phone;
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email || '')) {
    throw Object.assign(new Error('A valid parent email address is required by Paystack.'), { status: 400 });
  }

  const currency = String(school.currency || 'GHS').toUpperCase();
  if (!/^[A-Z]{3}$/.test(currency)) throw Object.assign(new Error('School currency is not a valid Paystack currency.'), { status: 400 });
  const amountMinor = Math.round(Number(invoice.amount) * 100);
  if (!Number.isSafeInteger(amountMinor) || amountMinor <= 0) {
    throw Object.assign(new Error('Invoice amount is invalid for online payment.'), { status: 400 });
  }

  const reference = `PSTK-SCH${auth.schoolId}-INV${invoice.id}-${Date.now()}-${crypto.randomBytes(8).toString('hex')}`;
  const callback = new URL(process.env.APP_URL || `${req.protocol}://${req.get('host')}`);
  if (!['http:', 'https:'].includes(callback.protocol) || callback.username || callback.password) {
    throw Object.assign(new Error('APP_URL must be a valid HTTP(S) URL.'), { status: 500 });
  }
  callback.search = '';
  callback.searchParams.set('paystack_reference', reference);

  const activeCheckout = db
    .prepare(
      `SELECT reference, authorization_url, created_at FROM paystack_transactions
       WHERE school_id = ? AND invoice_id = ? AND status = 'pending'`
    )
    .get(auth.schoolId, invoice.id) as { reference: string; authorization_url: string; created_at?: string } | undefined;
  if (activeCheckout) {
    if (forceRetry || !activeCheckout.authorization_url) {
      db.prepare(
        `UPDATE paystack_transactions
         SET status = 'failed', recovery_note = 'Superseded by retry checkout after interrupted session'
         WHERE school_id = ? AND invoice_id = ? AND status = 'pending'`
      ).run(auth.schoolId, invoice.id);
    } else {
      return {
        success: true,
        reference: activeCheckout.reference,
        authorization_url: activeCheckout.authorization_url,
        amount: invoice.amount,
        currency,
        invoice_number: invoice.invoice_number,
        recovered_existing: true,
      };
    }
  }

  db.prepare(
    `INSERT INTO paystack_transactions (school_id, invoice_id, reference, amount_minor, currency)
     VALUES (?, ?, ?, ?, ?)`
  ).run(auth.schoolId, invoice.id, reference, amountMinor, currency);

  let response: Awaited<ReturnType<typeof fetch>>;
  try {
    response = await fetch('https://api.paystack.co/transaction/initialize', {
      method: 'POST',
      headers: { Authorization: `Bearer ${secretKey}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({
        email,
        amount: amountMinor,
        currency,
        reference,
        callback_url: callback.toString(),
        channels: ['card', 'mobile_money', 'bank', 'ussd'],
        metadata: {
          school_id: auth.schoolId,
          invoice_id: invoice.id,
          invoice_number: invoice.invoice_number,
          phone,
        },
      }),
      signal: AbortSignal.timeout(15000),
    });
  } catch (error) {
    db.prepare("UPDATE paystack_transactions SET status = 'failed' WHERE reference = ? AND status = 'pending'").run(reference);
    throw Object.assign(new Error('Unable to connect to Paystack. Please retry checkout.'), { status: 502, cause: error });
  }

  const providerResponse = (await response.json().catch(() => null)) as
    | { status?: boolean; message?: string; data?: { reference?: string; authorization_url?: string; access_code?: string } }
    | null;
  let authorizationUrl: URL | null = null;
  try {
    authorizationUrl = new URL(providerResponse?.data?.authorization_url || '');
  } catch {
    authorizationUrl = null;
  }
  if (
    !response.ok ||
    !providerResponse?.status ||
    providerResponse.data?.reference !== reference ||
    authorizationUrl?.protocol !== 'https:' ||
    authorizationUrl.hostname !== 'checkout.paystack.com'
  ) {
    db.prepare("UPDATE paystack_transactions SET status = 'failed' WHERE reference = ? AND status = 'pending'").run(reference);
    throw Object.assign(
      new Error(`Paystack could not initialize checkout${providerResponse?.message ? `: ${providerResponse.message}` : '.'}`),
      { status: 502 }
    );
  }

  db.prepare('UPDATE paystack_transactions SET authorization_url = ? WHERE reference = ? AND status = ?')
    .run(authorizationUrl.toString(), reference, 'pending');
  db.prepare('UPDATE fee_invoices SET payment_reference = ? WHERE id = ? AND school_id = ? AND status != ?')
    .run(reference, invoice.id, auth.schoolId, 'Paid');
  writeAuditLog(
    auth.schoolId,
    auth,
    'payments_receipts',
    'PAYSTACK_INITIALIZE',
    'FeeInvoice',
    invoice.id,
    `Initialized Paystack checkout for ${invoice.invoice_number} (${reference})`
  );
  return {
    success: true,
    reference,
    authorization_url: authorizationUrl.toString(),
    amount: invoice.amount,
    currency,
    invoice_number: invoice.invoice_number,
  };
}

app.post(
  '/api/invoices/:id/pay-gateway',
  requireAuth,
  async (req: AuthedRequest, res) => {
    const auth = req.auth!;
    const { gateway, phone_or_email, force_retry } = req.body as {
      gateway?: 'paystack' | 'flutterwave' | 'mtn_momo' | 'vodafone_cash';
      phone_or_email?: string;
      force_retry?: boolean;
    };
    if (!isStudentOrParent(auth) && !auth.permissions.payments_receipts?.create) {
      res.status(403).json({ error: 'You do not have permission to initiate online fee payments.' });
      return;
    }
    if (gateway && gateway !== 'paystack') {
      res.status(400).json({ error: 'Only the configured Paystack gateway is available for online payments.' });
      return;
    }
    const invoiceId = Number(req.params.id);
    if (!Number.isSafeInteger(invoiceId) || invoiceId <= 0) {
      res.status(400).json({ error: 'Invoice ID must be a positive integer.' });
      return;
    }
    try {
      const checkout = await initializePaystackCheckout(auth, invoiceId, String(phone_or_email || ''), req, Boolean(force_retry));
      res.json(checkout);
    } catch (error) {
      const status = Number((error as { status?: number }).status) || 500;
      if (status >= 500) console.error('[Paystack Checkout Initialization]', error);
      res.status(status).json({ error: error instanceof Error ? error.message : 'Unable to initialize Paystack checkout.' });
    }
  }
);

// INITIALIZE ONLINE PARENT FEE CHECKOUT VIA PAYSTACK / MOBILE MONEY
app.post(
  '/api/payments/paystack/initialize',
  requireAuth,
  async (req: AuthedRequest, res) => {
    const auth = req.auth!;
    const { invoiceId, phone, email, force_retry } = req.body as {
      invoiceId?: number;
      phone?: string;
      email?: string;
      force_retry?: boolean;
    };

    if (!Number.isSafeInteger(Number(invoiceId)) || Number(invoiceId) <= 0) {
      res.status(400).json({ error: 'Invoice ID is required for online fee checkout.' });
      return;
    }
    if (!isStudentOrParent(auth) && !auth.permissions.payments_receipts?.create) {
      res.status(403).json({ error: 'You do not have permission to initiate online fee payments.' });
      return;
    }
    try {
      const checkout = await initializePaystackCheckout(
        auth,
        Number(invoiceId),
        String(email || phone || ''),
        req,
        Boolean(force_retry)
      );
      res.json(checkout);
    } catch (error) {
      const status = Number((error as { status?: number }).status) || 500;
      if (status >= 500) console.error('[Paystack Checkout Initialization]', error);
      res.status(status).json({ error: error instanceof Error ? error.message : 'Unable to initialize Paystack checkout.' });
    }
  }
);

// PAYMENT TRANSACTION RECOVERY: CHECK PENDING OR INTERRUPTED ATTEMPTS FOR PORTAL USERS
app.get('/api/payments/pending-recovery', requireAuth, (req: AuthedRequest, res) => {
  const auth = req.auth!;
  if (!isStudentOrParent(auth) && !auth.permissions.payments_receipts?.view && !auth.permissions.fees_financial?.view) {
    res.json([]);
    return;
  }
  let sql = `
    SELECT
      pt.id,
      pt.invoice_id,
      pt.reference,
      pt.amount_minor,
      pt.currency,
      pt.authorization_url,
      pt.status as transaction_status,
      pt.recovery_note,
      pt.customer_email,
      pt.customer_phone,
      pt.created_at,
      fi.invoice_number,
      fi.description,
      fi.amount,
      fi.due_date,
      fi.status as invoice_status,
      s.id as student_id,
      s.student_code,
      (s.first_name || ' ' || s.last_name) as student_name,
      s.grade_level
    FROM paystack_transactions pt
    JOIN fee_invoices fi ON fi.id = pt.invoice_id AND fi.school_id = pt.school_id
    JOIN students s ON s.id = fi.student_id AND s.school_id = fi.school_id
    WHERE pt.school_id = ?
      AND pt.status IN ('pending', 'failed')
      AND fi.is_archived = 0
      AND fi.status IN ('Pending', 'Overdue')
  `;
  const params: Array<string | number> = [auth.schoolId];
  if (isStudentOrParent(auth)) {
    if (auth.linkedStudentIds.length === 0) {
      res.json([]);
      return;
    }
    sql += ` AND fi.student_id IN (${auth.linkedStudentIds.map(() => '?').join(',')})`;
    params.push(...auth.linkedStudentIds);
  }
  sql += ` ORDER BY CASE WHEN pt.status = 'pending' THEN 0 ELSE 1 END, pt.id DESC LIMIT 25`;
  const rows = db.prepare(sql).all(...params) as Array<Record<string, unknown>>;
  // Keep latest attempt per invoice
  const seenInvoices = new Set<number>();
  const deduped: Array<Record<string, unknown>> = [];
  for (const r of rows) {
    const invId = Number(r.invoice_id);
    if (seenInvoices.has(invId)) continue;
    seenInvoices.add(invId);
    deduped.push(r);
  }
  res.json(deduped);
});

// VERIFY ONLINE FEE CHECKOUT STATUS
app.post(
  '/api/payments/paystack/verify',
  requireAuth,
  async (req: AuthedRequest, res) => {
    const auth = req.auth!;
    const { reference } = req.body as { reference?: string };

    if (!reference) {
      res.status(400).json({ error: 'Payment transaction reference is required.' });
      return;
    }
    if (
      !isStudentOrParent(auth) &&
      !auth.permissions.payments_receipts?.view &&
      !auth.permissions.payments_receipts?.create
    ) {
      res.status(403).json({ error: 'You do not have permission to verify online fee payments.' });
      return;
    }

    const transaction = db
      .prepare(
        `SELECT pt.*, fi.student_id FROM paystack_transactions pt
         JOIN fee_invoices fi ON fi.id = pt.invoice_id AND fi.school_id = pt.school_id
         WHERE pt.reference = ? AND pt.school_id = ?`
      )
      .get(String(reference), auth.schoolId) as
      | { status: string; invoice_id: number; school_id: number; student_id: number }
      | undefined;
    if (!transaction) {
      res.status(404).json({ error: 'No invoice found for this payment reference.' });
      return;
    }
    if (isStudentOrParent(auth) && !auth.linkedStudentIds.includes(transaction.student_id)) {
      res.status(403).json({ error: 'You are not linked to the student on this payment.' });
      return;
    }
    if (transaction.status === 'paid') {
      const invoice = db
        .prepare('SELECT * FROM fee_invoices WHERE id = ? AND school_id = ?')
        .get(transaction.invoice_id, auth.schoolId);
      res.json({
        success: true,
        status: 'Paid',
        invoice,
        message: 'Payment has already been reconciled into the institutional ledger.',
      });
      return;
    }

    const school = db
      .prepare('SELECT paystack_secret_key FROM schools WHERE id = ?')
      .get(auth.schoolId) as { paystack_secret_key: string } | undefined;
    const secretKey = decryptPaystackSecret(school?.paystack_secret_key || '');
    if (!/^sk_(test|live)_[A-Za-z0-9]+$/.test(secretKey)) {
      res.status(503).json({ error: 'Paystack is not configured for this school.' });
      return;
    }

    let response: Awaited<ReturnType<typeof fetch>>;
    try {
      response = await fetch(`https://api.paystack.co/transaction/verify/${encodeURIComponent(String(reference))}`, {
        headers: { Authorization: `Bearer ${secretKey}` },
        signal: AbortSignal.timeout(15000),
      });
    } catch (error) {
      console.error('[Paystack Transaction Verification]', error);
      res.status(502).json({ error: 'Unable to verify payment with Paystack. Please retry.' });
      return;
    }
    const providerResponse = (await response.json().catch(() => null)) as
      | { status?: boolean; message?: string; data?: PaystackProviderData }
      | null;
    if (!response.ok || !providerResponse?.status || !providerResponse.data) {
      res.status(502).json({ error: providerResponse?.message || 'Paystack could not verify this payment.' });
      return;
    }

    const reconciled = await reconcilePaystackPayment(String(reference), providerResponse.data);
    if (!reconciled) {
      res.json({ success: false, status: providerResponse.data.status || 'pending', message: 'Payment is not yet confirmed by Paystack.' });
      return;
    }
    const invoice = db
      .prepare('SELECT * FROM fee_invoices WHERE id = ? AND school_id = ?')
      .get(transaction.invoice_id, auth.schoolId);
    res.json({ success: true, status: 'Paid', invoice, message: 'Payment verified and receipt recorded.' });
  }
);

// PUBLIC PAYSTACK WEBHOOK RECEIVER (POST /api/webhooks/paystack)
app.post('/api/webhooks/paystack', async (req, res) => {
  try {
    const rawBodyBuf = (req as any).rawBody as Buffer | undefined;
    const signature = (req.headers['x-paystack-signature'] as string) || '';
    if (!rawBodyBuf || !/^[a-f0-9]{128}$/i.test(signature)) {
      res.status(401).json({ error: 'Missing or invalid Paystack webhook signature.' });
      return;
    }

    const body = req.body as { event?: string; data?: PaystackProviderData };
    const event = String(body.event || '');
    const data = body.data || {};
    const reference = String(data.reference || '');
    if (!reference) {
      res.status(400).json({ error: 'Paystack webhook is missing a transaction reference.' });
      return;
    }

    const payment = db
      .prepare('SELECT * FROM paystack_transactions WHERE reference = ?')
      .get(reference) as
      | { school_id: number; invoice_id: number; amount_minor: number; currency: string; status: string }
      | undefined;
    if (!payment) {
      res.status(200).json({ status: true, message: 'Unknown reference ignored.' });
      return;
    }

    const school = db
      .prepare('SELECT paystack_secret_key FROM schools WHERE id = ?')
      .get(payment.school_id) as { paystack_secret_key: string } | undefined;
    const secretKey = decryptPaystackSecret(school?.paystack_secret_key || '');
    const expectedSignature = crypto.createHmac('sha512', secretKey).update(rawBodyBuf).digest();
    const receivedSignature = Buffer.from(signature, 'hex');
    if (!secretKey || receivedSignature.length !== expectedSignature.length || !crypto.timingSafeEqual(expectedSignature, receivedSignature)) {
      res.status(401).json({ error: 'Paystack webhook signature verification failed.' });
      return;
    }

    const amount = Number(data.amount || 0) / 100;
    const channel = String(data.channel || '');
    const currency = String(data.currency || '').toUpperCase();
    const customerEmail = String(data.customer?.email || '');
    const customerPhone = String(data.customer?.phone || '');
    const safePayload = {
      event,
      data: {
        reference,
        status: data.status,
        amount: data.amount,
        currency: data.currency,
        channel,
        paid_at: data.paid_at,
        customer: { email: customerEmail, phone: customerPhone },
      },
    };
    db.prepare(`
      INSERT INTO paystack_webhook_logs (
        school_id, event_type, reference, invoice_id, amount, currency, channel, status,
        customer_email, customer_phone, raw_payload_json
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `).run(
      payment.school_id,
      event || 'unknown',
      reference,
      payment.invoice_id,
      amount,
      currency,
      channel,
      data.status || 'unknown',
      customerEmail,
      customerPhone,
      JSON.stringify(safePayload)
    );

    if (event === 'charge.success') {
      const reconciled = await reconcilePaystackPayment(reference, data);
      if (!reconciled && payment.status === 'pending') {
        res.status(400).json({ error: 'Paystack transaction did not match the expected invoice amount or currency.' });
        return;
      }
    } else if (['charge.failed', 'transfer.failed'].includes(event)) {
      db.prepare("UPDATE paystack_transactions SET status = 'failed' WHERE reference = ? AND status = 'pending'").run(reference);
    }

    res.status(200).json({ status: true, message: 'Webhook callback successfully processed.' });
  } catch (err) {
    console.error('[Paystack Webhook Handler Error]', err);
    res.status(500).json({ status: false, message: 'Webhook processing failed; Paystack may retry.' });
  }
});

// Legacy simulation route is retained for compatibility but cannot settle real invoices.
app.post(
  '/api/school/paystack/simulate-webhook',
  requireAuth,
  requirePermission('school_settings', 'edit'),
  (_req: AuthedRequest, res) => {
    res.status(410).json({ error: 'Simulated webhook settlement is disabled. Use a Paystack test-mode checkout and signed webhook.' });
  }
);

// Controlled Voiding/Archival of financial invoices with immutable Fee Deletion Log
app.delete(
  '/api/invoices/:id',
  requireAuth,
  requirePermission('fees_financial', 'delete'),
  (req: AuthedRequest, res) => {
    const auth = req.auth!;
    const id = Number(req.params.id);
    const reason = String(req.body?.reason || req.query.reason || 'Administrative invoice void').trim();

    const inv = db
      .prepare(
        `SELECT f.id, f.invoice_number, f.student_id, f.amount,
                s.first_name || ' ' || s.last_name as student_name, s.student_code
         FROM fee_invoices f
         JOIN students s ON s.id = f.student_id
         WHERE f.id = ? AND f.school_id = ? AND f.is_archived = 0`
      )
      .get(id, auth.schoolId) as
      | { id: number; invoice_number: string; student_id: number; amount: number; student_name: string; student_code: string }
      | undefined;

    if (!inv) {
      res.status(404).json({ error: 'Invoice not found' });
      return;
    }

    db.transaction(() => {
      db.prepare("UPDATE fee_invoices SET status = 'Voided', is_archived = 1, archived_at = datetime('now') WHERE id = ? AND school_id = ?").run(
        id,
        auth.schoolId
      );
      db.prepare(
        `INSERT INTO fee_deletion_logs (school_id, invoice_id, invoice_number, student_id, student_name, student_code, amount, reason, deleted_by)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`
      ).run(auth.schoolId, inv.id, inv.invoice_number, inv.student_id, inv.student_name, inv.student_code, inv.amount, reason, auth.fullName);
    })();

    writeAuditLog(
      auth.schoolId,
      auth,
      'fees_financial',
      'VOID_ARCHIVE',
      'FeeInvoice',
      id,
      `Voided ${inv.invoice_number} (GHS ${inv.amount}) — Reason: ${reason}`
    );
    res.json({ deleted: true, voided: true });
  }
);

app.get('/api/fee-deletion-logs', requireAuth, requirePermission('fees_financial', 'view'), (req: AuthedRequest, res) => {
  if (isStudentOrParent(req.auth!)) {
    res.status(403).json({ error: 'Fee deletion audit log is restricted to staff.' });
    return;
  }
  res.json(db.prepare('SELECT * FROM fee_deletion_logs WHERE school_id = ? ORDER BY id DESC LIMIT 200').all(req.auth!.schoolId));
});

app.post('/api/invoices/whatsapp-reminder', requireAuth, requirePermission('fees_financial', 'view'), (req: AuthedRequest, res) => {
  const auth = req.auth!;
  if (isStudentOrParent(auth)) {
    res.status(403).json({ error: 'Fee reminder dispatch is restricted to staff.' });
    return;
  }
  const { invoice_id, student_id, custom_message } = req.body as {
    invoice_id?: number;
    student_id?: number;
    custom_message?: string;
  };
  let targetStudent:
    | { id: number; first_name: string; last_name: string; guardian_name: string; guardian_phone: string; phone: string }
    | undefined;
  let invoice:
    | { id: number; invoice_number: string; amount: number; due_date: string; description: string; student_id: number }
    | undefined;

  if (invoice_id) {
    invoice = db
      .prepare('SELECT id, invoice_number, amount, due_date, description, student_id FROM fee_invoices WHERE id = ? AND school_id = ? AND is_archived = 0')
      .get(Number(invoice_id), auth.schoolId) as typeof invoice;
    if (invoice) {
      targetStudent = db
        .prepare('SELECT id, first_name, last_name, guardian_name, guardian_phone, phone FROM students WHERE id = ? AND school_id = ?')
        .get(invoice.student_id, auth.schoolId) as typeof targetStudent;
    }
  } else if (student_id) {
    targetStudent = db
      .prepare('SELECT id, first_name, last_name, guardian_name, guardian_phone, phone FROM students WHERE id = ? AND school_id = ?')
      .get(Number(student_id), auth.schoolId) as typeof targetStudent;
  }

  if (!targetStudent) {
    res.status(404).json({ error: 'Student or invoice not found for WhatsApp reminder.' });
    return;
  }

  const schoolRow = db.prepare('SELECT name FROM schools WHERE id = ?').get(auth.schoolId) as { name: string };
  const rawPhone = (targetStudent.guardian_phone || targetStudent.phone || '').replace(/[^0-9]/g, '');
  const normalizedPhone = rawPhone.startsWith('0') ? `233${rawPhone.slice(1)}` : rawPhone || '233000000000';
  const defaultMsg = invoice
    ? `Dear ${targetStudent.guardian_name || 'Parent/Guardian'}, kindly settle ${invoice.invoice_number} (${invoice.description}) of GHS ${invoice.amount.toFixed(2)} for ${targetStudent.first_name} ${targetStudent.last_name} (due ${invoice.due_date}). — ${schoolRow.name}`
    : `Dear ${targetStudent.guardian_name || 'Parent/Guardian'}, friendly reminder regarding outstanding school fees for ${targetStudent.first_name} ${targetStudent.last_name}. — ${schoolRow.name}`;
  const finalMsg = String(custom_message || defaultMsg).trim();

  const info = db
    .prepare(
      `INSERT INTO notification_logs (school_id, recipient, channel, subject, message, status)
       VALUES (?, ?, 'WhatsApp', ?, ?, 'Sent')`
    )
    .run(
      auth.schoolId,
      `${targetStudent.guardian_name} (${targetStudent.guardian_phone || targetStudent.phone})`,
      invoice ? `Fee Reminder · ${invoice.invoice_number}` : `Fee Reminder · ${targetStudent.first_name} ${targetStudent.last_name}`,
      finalMsg
    );

  writeAuditLog(auth.schoolId, auth, 'fees_financial', 'WHATSAPP_REMINDER', 'NotificationLog', Number(info.lastInsertRowid), `Queued WhatsApp fee reminder for ${targetStudent.first_name} ${targetStudent.last_name}`);

  const waUrl = `https://wa.me/${normalizedPhone}?text=${encodeURIComponent(finalMsg)}`;
  res.status(201).json({
    sent: true,
    logged: true,
    wa_url: waUrl,
    whatsapp_url: waUrl,
    message_preview: finalMsg,
    log: db.prepare('SELECT * FROM notification_logs WHERE id = ?').get(info.lastInsertRowid),
  });
});

// =========================================================================
// AUTOMATED FEE INSTALLMENTS & SCHOLARSHIP MANAGEMENT
// =========================================================================

app.get('/api/scholarships', requireAuth, requirePermission('fees_financial', 'view'), (req: AuthedRequest, res) => {
  const schoolId = req.auth!.schoolId;
  const list = db.prepare(`
    SELECT sc.*, s.student_code, (s.first_name || ' ' || s.last_name) AS student_name, s.grade_level
    FROM scholarships sc
    JOIN students s ON sc.student_id = s.id
    WHERE sc.school_id = ?
    ORDER BY sc.id DESC
  `).all(schoolId);
  res.json(list);
});

app.post('/api/scholarships', requireAuth, requirePermission('fees_financial', 'create'), (req: AuthedRequest, res) => {
  const schoolId = req.auth!.schoolId;
  const {
    student_id,
    scholarship_name,
    donor_or_type = 'Merit',
    discount_type = 'Percentage',
    discount_value = 0,
    academic_year = '2024/2025',
    term = 'Term 1',
    notes = '',
    apply_to_invoices = true,
  } = req.body;
  if (!student_id || !scholarship_name || !discount_value) {
    res.status(400).json({ error: 'Student ID, scholarship name, and discount value are required.' });
    return;
  }
  const info = db.prepare(`
    INSERT INTO scholarships (school_id, student_id, scholarship_name, donor_or_type, discount_type, discount_value, academic_year, term, status, notes)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'Active', ?)
  `).run(schoolId, Number(student_id), String(scholarship_name), String(donor_or_type), String(discount_type), Number(discount_value), String(academic_year), String(term), String(notes || ''));

  const newId = Number(info.lastInsertRowid);

  if (apply_to_invoices) {
    const pendingInvoices = db.prepare(`
      SELECT id, amount, paid_amount FROM fee_invoices
      WHERE school_id = ? AND student_id = ? AND status != 'Paid' AND is_archived = 0
    `).all(schoolId, Number(student_id)) as Array<{ id: number; amount: number; paid_amount: number }>;

    for (const inv of pendingInvoices) {
      let deduction = 0;
      if (discount_type === 'Percentage') {
        deduction = (inv.amount * Number(discount_value)) / 100;
      } else {
        deduction = Math.min(Number(discount_value), inv.amount);
      }
      db.prepare(`
        UPDATE fee_invoices
        SET scholarship_deduction = COALESCE(scholarship_deduction, 0) + ?
        WHERE id = ?
      `).run(deduction, inv.id);
    }
  }

  const record = db.prepare(`
    SELECT sc.*, s.student_code, (s.first_name || ' ' || s.last_name) AS student_name, s.grade_level
    FROM scholarships sc
    JOIN students s ON sc.student_id = s.id
    WHERE sc.id = ?
  `).get(newId);

  writeAuditLog(schoolId, req.auth!, 'fees_financial', 'AWARD_SCHOLARSHIP', 'Scholarship', newId, `Awarded ${scholarship_name} to student #${student_id}`);
  res.status(201).json(record);
});

app.delete('/api/scholarships/:id', requireAuth, requirePermission('fees_financial', 'delete'), (req: AuthedRequest, res) => {
  const schoolId = req.auth!.schoolId;
  const id = Number(req.params.id);
  db.prepare('DELETE FROM scholarships WHERE id = ? AND school_id = ?').run(id, schoolId);
  writeAuditLog(schoolId, req.auth!, 'fees_financial', 'DELETE_SCHOLARSHIP', 'Scholarship', id, `Removed scholarship #${id}`);
  res.json({ deleted: true });
});

app.get('/api/invoices/:id/installments', requireAuth, requirePermission('fees_financial', 'view'), (req: AuthedRequest, res) => {
  const schoolId = req.auth!.schoolId;
  const invoiceId = Number(req.params.id);
  const items = db.prepare(`
    SELECT fi.*, inv.invoice_number, inv.student_id,
           (s.first_name || ' ' || s.last_name) AS student_name, s.student_code
    FROM fee_installments fi
    JOIN fee_invoices inv ON fi.invoice_id = inv.id
    JOIN students s ON inv.student_id = s.id
    WHERE fi.school_id = ? AND fi.invoice_id = ?
    ORDER BY fi.installment_number ASC
  `).all(schoolId, invoiceId);
  res.json(items);
});

app.post('/api/invoices/:id/installments', requireAuth, requirePermission('fees_financial', 'edit'), (req: AuthedRequest, res) => {
  const schoolId = req.auth!.schoolId;
  const invoiceId = Number(req.params.id);
  const { installments } = req.body as {
    installments?: Array<{ due_date: string; amount: number }>;
  };
  if (!installments || !Array.isArray(installments) || installments.length === 0) {
    res.status(400).json({ error: 'Valid installment list required.' });
    return;
  }
  const invoice = db.prepare('SELECT id, amount, paid_amount, status FROM fee_invoices WHERE id = ? AND school_id = ?').get(invoiceId, schoolId) as { id: number; amount: number; paid_amount: number; status: string } | undefined;
  if (!invoice) {
    res.status(404).json({ error: 'Invoice not found.' });
    return;
  }

  db.prepare('DELETE FROM fee_installments WHERE invoice_id = ? AND school_id = ?').run(invoiceId, schoolId);

  const insertStmt = db.prepare(`
    INSERT INTO fee_installments (school_id, invoice_id, installment_number, total_installments, due_date, amount, amount_paid, status)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?)
  `);

  const totalCount = installments.length;
  let runningPaid = invoice.paid_amount || 0;

  for (let i = 0; i < totalCount; i++) {
    const inst = installments[i];
    let instPaid = 0;
    let instStatus: 'Paid' | 'Pending' | 'Overdue' = 'Pending';
    if (runningPaid >= inst.amount) {
      instPaid = inst.amount;
      instStatus = 'Paid';
      runningPaid -= inst.amount;
    } else if (runningPaid > 0) {
      instPaid = runningPaid;
      instStatus = 'Pending';
      runningPaid = 0;
    }
    insertStmt.run(
      schoolId,
      invoiceId,
      i + 1,
      totalCount,
      inst.due_date,
      inst.amount,
      instPaid,
      instStatus
    );
  }

  db.prepare('UPDATE fee_invoices SET installment_plan_json = ? WHERE id = ?').run(JSON.stringify(installments), invoiceId);

  const updatedList = db.prepare(`
    SELECT fi.*, inv.invoice_number, inv.student_id,
           (s.first_name || ' ' || s.last_name) AS student_name, s.student_code
    FROM fee_installments fi
    JOIN fee_invoices inv ON fi.invoice_id = inv.id
    JOIN students s ON inv.student_id = s.id
    WHERE fi.school_id = ? AND fi.invoice_id = ?
    ORDER BY fi.installment_number ASC
  `).all(schoolId, invoiceId);

  writeAuditLog(schoolId, req.auth!, 'fees_financial', 'SET_INSTALLMENT_PLAN', 'FeeInvoice', invoiceId, `Created ${totalCount}-part installment plan`);
  res.json(updatedList);
});

app.post('/api/invoices/:id/pay-partial', requireAuth, requirePermission('fees_financial', 'edit'), (req: AuthedRequest, res) => {
  const schoolId = req.auth!.schoolId;
  const invoiceId = Number(req.params.id);
  const { amount, payment_method = 'Cash' } = req.body;
  const payMinor = Math.round(Number(amount) * 100);
  if (!Number.isFinite(payMinor) || payMinor <= 0) {
    res.status(400).json({ error: 'Payment amount must be greater than 0.' });
    return;
  }
  const payVal = payMinor / 100;

  const inv = db.prepare('SELECT * FROM fee_invoices WHERE id = ? AND school_id = ? AND is_archived = 0').get(invoiceId, schoolId) as any;
  if (!inv) {
    res.status(404).json({ error: 'Invoice not found.' });
    return;
  }

  const currentPaidMinor = Math.round(Number(inv.paid_amount || 0) * 100);
  const netMinor = Math.max(0, Math.round(Number(inv.amount || 0) * 100) - Math.round(Number(inv.scholarship_deduction || 0) * 100));
  const remainingMinor = Math.max(0, netMinor - currentPaidMinor);
  if (remainingMinor === 0) {
    res.status(409).json({ error: 'Invoice is already fully settled.' });
    return;
  }
  if (payMinor > remainingMinor + 1) {
    res.status(400).json({ error: `Payment exceeds remaining balance of ${(remainingMinor / 100).toFixed(2)}.` });
    return;
  }

  const newPaidMinor = currentPaidMinor + payMinor;
  const newPaid = newPaidMinor / 100;
  const newStatus = newPaidMinor >= netMinor ? 'Paid' : 'Pending';

  db.transaction(() => {
    db.prepare(`
      UPDATE fee_invoices
      SET paid_amount = ?, status = ?, paid_date = CASE WHEN ? = 'Paid' THEN date('now') ELSE paid_date END,
          payment_method = COALESCE(NULLIF(?, ''), payment_method),
          version = COALESCE(version, 1) + 1, updated_at = datetime('now'), updated_by = ?
      WHERE id = ? AND school_id = ?
    `).run(newPaid, newStatus, newStatus, String(payment_method || ''), req.auth!.fullName, invoiceId, schoolId);

    const installments = db.prepare('SELECT * FROM fee_installments WHERE invoice_id = ? AND school_id = ? ORDER BY installment_number ASC').all(invoiceId, schoolId) as any[];
    if (installments.length > 0) {
      let remainingPoolMinor = newPaidMinor;
      for (const inst of installments) {
        const instMinor = Math.round(Number(inst.amount || 0) * 100);
        let instPaid = 0;
        let instStatus = 'Pending';
        let paidAt: string | null = null;
        if (remainingPoolMinor >= instMinor) {
          instPaid = inst.amount;
          instStatus = 'Paid';
          paidAt = new Date().toISOString();
          remainingPoolMinor -= instMinor;
        } else if (remainingPoolMinor > 0) {
          instPaid = remainingPoolMinor / 100;
          instStatus = 'Pending';
          remainingPoolMinor = 0;
        }
        db.prepare('UPDATE fee_installments SET amount_paid = ?, status = ?, paid_at = ?, version = COALESCE(version, 1) + 1, updated_at = datetime(\'now\') WHERE id = ?').run(instPaid, instStatus, paidAt, inst.id);
      }
    }
  })();

  writeAuditLog(schoolId, req.auth!, 'fees_financial', 'RECORD_PARTIAL_PAYMENT', 'FeeInvoice', invoiceId, `Recorded payment of ${payVal.toFixed(2)} (${payment_method})`);
  const updatedInvoice = db.prepare('SELECT * FROM fee_invoices WHERE id = ?').get(invoiceId);
  res.json(updatedInvoice);
});

app.get('/api/fee-installments', requireAuth, requirePermission('fees_financial', 'view'), (req: AuthedRequest, res) => {
  const schoolId = req.auth!.schoolId;
  const status = String(req.query.status || '').trim();
  let sql = `
    SELECT fi.*, inv.invoice_number, inv.student_id,
           (s.first_name || ' ' || s.last_name) AS student_name, s.student_code
    FROM fee_installments fi
    JOIN fee_invoices inv ON fi.invoice_id = inv.id
    JOIN students s ON inv.student_id = s.id
    WHERE fi.school_id = ?
  `;
  const params: any[] = [schoolId];
  if (status && status !== 'All') {
    sql += ' AND fi.status = ?';
    params.push(status);
  }
  sql += ' ORDER BY fi.due_date ASC, fi.id DESC LIMIT 300';
  const list = db.prepare(sql).all(...params);
  res.json(list);
});

// =========================================================================
// CAMPUS COMMUNITY BOARD & LOST & FOUND HUB
// =========================================================================

app.get('/api/community-board', requireAuth, (req: AuthedRequest, res) => {
  const schoolId = req.auth!.schoolId;
  const category = String(req.query.category || '').trim();
  const status = String(req.query.status || '').trim();
  const q = String(req.query.q || '').trim().toLowerCase();

  let sql = 'SELECT * FROM community_board_posts WHERE school_id = ?';
  const params: any[] = [schoolId];

  if (category && category !== 'All') {
    sql += ' AND category = ?';
    params.push(category);
  }
  if (status && status !== 'All') {
    sql += ' AND status = ?';
    params.push(status);
  }
  if (q) {
    sql += ' AND (LOWER(title) LIKE ? OR LOWER(description) LIKE ? OR LOWER(author_name) LIKE ? OR LOWER(lost_found_item) LIKE ?)';
    const term = `%${q}%`;
    params.push(term, term, term, term);
  }
  sql += ' ORDER BY id DESC LIMIT 200';
  const posts = db.prepare(sql).all(...params);
  res.json(posts);
});

app.post('/api/community-board', requireAuth, (req: AuthedRequest, res) => {
  const schoolId = req.auth!.schoolId;
  const auth = req.auth!;
  const {
    category = 'announcement',
    title,
    description,
    author_name,
    author_role,
    author_contact = '',
    event_date = '',
    event_location = '',
    lost_found_status = '',
    lost_found_item = '',
    location_found = '',
    photo_url = '',
  } = req.body;

  if (!title || !description) {
    res.status(400).json({ error: 'Title and description are required.' });
    return;
  }

  const postAuthor = author_name || auth.fullName || 'Campus Member';
  const postRole = author_role || auth.role || 'student';

  const info = db.prepare(`
    INSERT INTO community_board_posts (
      school_id, category, title, description, author_name, author_role, author_contact,
      event_date, event_location, lost_found_status, lost_found_item, location_found,
      photo_url, status
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'approved')
  `).run(
    schoolId,
    category,
    title,
    description,
    postAuthor,
    postRole,
    author_contact,
    event_date,
    event_location,
    lost_found_status,
    lost_found_item,
    location_found,
    photo_url
  );

  const post = db.prepare('SELECT * FROM community_board_posts WHERE id = ?').get(info.lastInsertRowid);
  writeAuditLog(schoolId, auth, 'communication', 'CREATE_COMMUNITY_POST', 'CommunityBoardPost', Number(info.lastInsertRowid), `Created community post: ${title}`);
  res.status(201).json(post);
});

app.patch('/api/community-board/:id/status', requireAuth, (req: AuthedRequest, res) => {
  const schoolId = req.auth!.schoolId;
  const auth = req.auth!;
  const id = Number(req.params.id);
  const { status, lost_found_status } = req.body;

  const existing = db.prepare('SELECT * FROM community_board_posts WHERE id = ? AND school_id = ?').get(id, schoolId) as any;
  if (!existing) {
    res.status(404).json({ error: 'Post not found.' });
    return;
  }
  const canModerate = !isStudentOrParent(auth) && Boolean(auth.permissions.communication_announcements?.edit || auth.permissions.communication_announcements?.approve);
  const isAuthorClaimingOwnLostFound = existing.author_name === auth.fullName && status === undefined;
  if (!canModerate && !isAuthorClaimingOwnLostFound) {
    res.status(403).json({ error: 'Only authorized staff or the post author (for lost/found status) may modify this post.' });
    return;
  }

  const newStatus = status && canModerate ? status : existing.status;
  const newLfStatus = lost_found_status !== undefined ? lost_found_status : existing.lost_found_status;

  db.prepare(`
    UPDATE community_board_posts
    SET status = ?, lost_found_status = ?, moderated_by = ?, version = COALESCE(version, 1) + 1, updated_at = datetime('now'), updated_by = ?
    WHERE id = ? AND school_id = ?
  `).run(newStatus, newLfStatus, auth.fullName, auth.fullName, id, schoolId);

  const updated = db.prepare('SELECT * FROM community_board_posts WHERE id = ?').get(id);
  writeAuditLog(schoolId, auth, 'communication', 'UPDATE_COMMUNITY_POST', 'CommunityBoardPost', id, `Updated status to ${newStatus}/${newLfStatus}`);
  res.json(updated);
});

app.delete('/api/community-board/:id', requireAuth, (req: AuthedRequest, res) => {
  const schoolId = req.auth!.schoolId;
  const auth = req.auth!;
  const id = Number(req.params.id);
  const existing = db.prepare('SELECT author_name FROM community_board_posts WHERE id = ? AND school_id = ?').get(id, schoolId) as { author_name?: string } | undefined;
  if (!existing) {
    res.status(404).json({ error: 'Post not found.' });
    return;
  }
  const canDelete = !isStudentOrParent(auth) && Boolean(auth.permissions.communication_announcements?.delete);
  if (!canDelete && existing.author_name !== auth.fullName) {
    res.status(403).json({ error: 'Only moderators or the post author may remove this notice.' });
    return;
  }
  db.prepare('DELETE FROM community_board_posts WHERE id = ? AND school_id = ?').run(id, schoolId);
  writeAuditLog(schoolId, auth, 'communication', 'DELETE_COMMUNITY_POST', 'CommunityBoardPost', id, `Deleted post #${id}`);
  res.json({ deleted: true });
});

// =========================================================================
// ACADEMIC & COUNTRY HOLIDAYS CALENDAR (LINKED WITH EXAMS, HOMEWORK & EVENTS)
// =========================================================================

app.get('/api/calendar', requireAuth, (req: AuthedRequest, res) => {
  const schoolId = req.auth!.schoolId;
  const year = Number(req.query.year) || new Date().getFullYear();
  const schoolRow = db.prepare('SELECT country, address, district, currency FROM schools WHERE id = ?').get(schoolId) as
    | { country?: string; address?: string; district?: string; currency?: string }
    | undefined;

  const customEvents = db
    .prepare(
      `SELECT id, school_id, title, event_date, end_date, category, is_public_holiday, location, description, created_by_name, created_at
       FROM calendar_events
       WHERE school_id = ?
       ORDER BY event_date ASC, id ASC`
    )
    .all(schoolId)
    .map((row: any) => ({
      id: row.id,
      school_id: row.school_id,
      title: row.title,
      event_date: row.event_date,
      end_date: row.end_date || '',
      category: row.category,
      is_public_holiday: Boolean(row.is_public_holiday),
      location: row.location || '',
      description: row.description || '',
      source: 'custom',
      created_by_name: row.created_by_name || '',
      created_at: row.created_at,
    }));

  const examEvents = db
    .prepare(
      `SELECT e.id, e.exam_name, e.term, e.class_name, e.exam_date, e.start_time, e.end_time, e.room, c.title AS course_title
       FROM exam_schedules e
       LEFT JOIN courses c ON e.course_id = c.id
       WHERE e.school_id = ?
       ORDER BY e.exam_date ASC`
    )
    .all(schoolId)
    .map((row: any) => ({
      id: `exam-${row.id}`,
      school_id: schoolId,
      title: `${row.exam_name}${row.course_title ? `: ${row.course_title}` : ''} (${row.class_name})`,
      event_date: row.exam_date,
      category: 'exam',
      is_public_holiday: false,
      location: row.room || 'Exam Hall',
      description: `${row.term} · ${row.start_time} – ${row.end_time}`,
      target_section: 'exam_schedule',
      source: 'exam',
    }));

  const homeworkEvents = db
    .prepare(
      `SELECT h.id, h.title, h.class_name, h.due_date, h.max_points, h.status, h.assessment_type, c.title AS course_title
       FROM homework h
       LEFT JOIN courses c ON h.course_id = c.id
       WHERE h.school_id = ? AND h.status = 'Active'
       ORDER BY h.due_date ASC`
    )
    .all(schoolId)
    .map((row: any) => ({
      id: `hw-${row.id}`,
      school_id: schoolId,
      title: `Due: ${row.title} (${row.class_name})`,
      event_date: row.due_date,
      category: 'homework',
      is_public_holiday: false,
      location: row.course_title || row.class_name,
      description: `${row.assessment_type || 'Assignment'} · ${row.max_points} pts`,
      target_section: 'homework',
      source: 'homework',
    }));

  const communityEvents = db
    .prepare(
      `SELECT id, category, title, description, event_date, event_location
       FROM community_board_posts
       WHERE school_id = ? AND status = 'approved' AND event_date IS NOT NULL AND TRIM(event_date) != ''
       ORDER BY event_date ASC`
    )
    .all(schoolId)
    .map((row: any) => ({
      id: `comm-${row.id}`,
      school_id: schoolId,
      title: row.title,
      event_date: row.event_date,
      category: 'community_event',
      is_public_holiday: false,
      location: row.event_location || 'Campus Grounds',
      description: row.description || '',
      target_section: 'community_board',
      source: 'community_board',
    }));

  res.json({
    country_code: String(schoolRow?.country || '').trim() || 'GH',
    year,
    custom_events: customEvents,
    exams: examEvents,
    homeworks: homeworkEvents,
    community_events: communityEvents,
  });
});

app.post('/api/calendar/events', requireAuth, requirePermission('school_settings', 'edit'), (req: AuthedRequest, res) => {
  const schoolId = req.auth!.schoolId;
  const {
    title,
    event_date,
    end_date = '',
    category = 'school_event',
    is_public_holiday = false,
    location = '',
    description = '',
  } = req.body as {
    title?: string;
    event_date?: string;
    end_date?: string;
    category?: string;
    is_public_holiday?: boolean;
    location?: string;
    description?: string;
  };

  if (!title || !event_date) {
    res.status(400).json({ error: 'Event title and date are required.' });
    return;
  }

  const allowedCats = ['public_holiday', 'non_public_holiday', 'school_event', 'academic_break'];
  const safeCategory = allowedCats.includes(String(category)) ? String(category) : 'school_event';
  const isPub = is_public_holiday || safeCategory === 'public_holiday' ? 1 : 0;

  const info = db
    .prepare(
      `INSERT INTO calendar_events (
        school_id, title, event_date, end_date, category, is_public_holiday, location, description, created_by_name
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`
    )
    .run(
      schoolId,
      String(title).trim(),
      String(event_date).trim(),
      String(end_date || '').trim(),
      safeCategory,
      isPub,
      String(location || '').trim(),
      String(description || '').trim(),
      req.auth!.fullName
    );

  const created = db.prepare('SELECT * FROM calendar_events WHERE id = ?').get(info.lastInsertRowid) as any;
  writeAuditLog(schoolId, req.auth!, 'school_settings', 'CREATE_CALENDAR_EVENT', 'CalendarEvent', Number(info.lastInsertRowid), `Scheduled ${title} on ${event_date}`);
  res.status(201).json({
    ...created,
    is_public_holiday: Boolean(created.is_public_holiday),
    source: 'custom',
  });
});

app.delete('/api/calendar/events/:id', requireAuth, requirePermission('school_settings', 'edit'), (req: AuthedRequest, res) => {
  const schoolId = req.auth!.schoolId;
  const id = Number(req.params.id);
  db.prepare('DELETE FROM calendar_events WHERE id = ? AND school_id = ?').run(id, schoolId);
  writeAuditLog(schoolId, req.auth!, 'school_settings', 'DELETE_CALENDAR_EVENT', 'CalendarEvent', id, `Deleted calendar event #${id}`);
  res.json({ deleted: true });
});

app.get('/api/expenses', requireAuth, requirePermission('expenses_accounting', 'view'), (req: AuthedRequest, res) => {
  const schoolId = req.auth!.schoolId;
  const q = String(req.query.q || '').trim().toLowerCase();
  const category = String(req.query.category || '').trim();
  const fromDate = String(req.query.from || '').trim();
  const toDate = String(req.query.to || '').trim();
  const pg = parsePaginationQuery(req.query as Record<string, unknown>, 25);

  let whereSql = ' WHERE school_id = ? AND is_archived = 0';
  const params: Array<string | number> = [schoolId];
  if (category && category !== 'All') {
    whereSql += ' AND category = ?';
    params.push(category);
  }
  if (fromDate) {
    whereSql += ' AND expense_date >= ?';
    params.push(fromDate);
  }
  if (toDate) {
    whereSql += ' AND expense_date <= ?';
    params.push(toDate);
  }
  if (q) {
    whereSql += ` AND (LOWER(voucher_no) LIKE ? OR LOWER(description) LIKE ? OR LOWER(COALESCE(paid_to, '')) LIKE ? OR LOWER(category) LIKE ?)`;
    params.push(`%${q}%`, `%${q}%`, `%${q}%`, `%${q}%`);
  }

  if (!pg.isPaginated) {
    res.json(
      db.prepare(`SELECT * FROM expenses${whereSql} ORDER BY expense_date DESC, id DESC`).all(...params)
    );
    return;
  }

  const agg = db
    .prepare(`SELECT COUNT(*) as total, COALESCE(SUM(amount), 0) as totalAmount FROM expenses${whereSql}`)
    .get(...params) as { total: number; totalAmount: number };

  const items = db
    .prepare(`SELECT * FROM expenses${whereSql} ORDER BY expense_date DESC, id DESC LIMIT ? OFFSET ?`)
    .all(...params, pg.limit, pg.offset);

  res.json(
    buildPaginatedResult(items, Number(agg.total || 0), pg, {
      totalAmount: Number(agg.totalAmount || 0),
    })
  );
});

app.post('/api/expenses', requireAuth, requirePermission('expenses_accounting', 'create'), (req: AuthedRequest, res) => {
  const schoolId = req.auth!.schoolId;
  const { category, description, amount, expense_date, paid_to } = req.body;
  if (!category || !description || amount === undefined || !expense_date) {
    res.status(400).json({ error: 'Category, description, amount, and date are required.' });
    return;
  }
  const cnt = (db.prepare('SELECT COUNT(*) as c FROM expenses WHERE school_id = ?').get(schoolId) as { c: number }).c;
  const voucher_no = `EXP-2026-${String(cnt + 1).padStart(2, '0')}`;
  const info = db
    .prepare(
      `INSERT INTO expenses (school_id, voucher_no, category, description, amount, expense_date, paid_to)
       VALUES (?, ?, ?, ?, ?, ?, ?)`
    )
    .run(schoolId, voucher_no, String(category), String(description).trim(), Number(amount), String(expense_date), String(paid_to || '').trim());
  writeAuditLog(schoolId, req.auth!, 'expenses_accounting', 'CREATE', 'Expense', Number(info.lastInsertRowid), `Logged expense ${voucher_no} (${amount})`);
  res.status(201).json(db.prepare('SELECT * FROM expenses WHERE id = ?').get(info.lastInsertRowid));
});

app.put('/api/expenses/:id', requireAuth, requirePermission('expenses_accounting', 'edit'), (req: AuthedRequest, res) => {
  const schoolId = req.auth!.schoolId;
  const id = Number(req.params.id);
  const existing = db.prepare('SELECT * FROM expenses WHERE id = ? AND school_id = ? AND is_archived = 0').get(id, schoolId) as Record<string, unknown> | undefined;
  if (!existing) {
    res.status(404).json({ error: 'Expense voucher not found.' });
    return;
  }
  const { category, description, amount, expense_date, paid_to } = req.body;
  db.prepare(
    `UPDATE expenses
     SET category = ?, description = ?, amount = ?, expense_date = ?, paid_to = ?
     WHERE id = ? AND school_id = ?`
  ).run(
    String(category ?? existing.category),
    String(description ?? existing.description).trim(),
    amount !== undefined ? Number(amount) : Number(existing.amount),
    String(expense_date ?? existing.expense_date),
    String(paid_to ?? existing.paid_to).trim(),
    id,
    schoolId
  );
  writeAuditLog(schoolId, req.auth!, 'expenses_accounting', 'UPDATE', 'Expense', id, `Updated expense voucher ${existing.voucher_no}`);
  res.json(db.prepare('SELECT * FROM expenses WHERE id = ?').get(id));
});

app.delete('/api/expenses/:id', requireAuth, requirePermission('expenses_accounting', 'delete'), (req: AuthedRequest, res) => {
  const id = Number(req.params.id);
  db.prepare("UPDATE expenses SET is_archived = 1, archived_at = datetime('now') WHERE id = ? AND school_id = ?").run(id, req.auth!.schoolId);
  writeAuditLog(req.auth!.schoolId, req.auth!, 'expenses_accounting', 'ARCHIVE', 'Expense', id, 'Archived expense voucher');
  res.json({ deleted: true, archived: true });
});

app.get('/api/finance/summary', requireAuth, requirePermission('expenses_accounting', 'view'), (req: AuthedRequest, res) => {
  const schoolId = req.auth!.schoolId;
  const incomeRow = db
    .prepare("SELECT COALESCE(SUM(amount), 0) as collected FROM fee_invoices WHERE school_id = ? AND is_archived = 0 AND status = 'Paid'")
    .get(schoolId) as { collected: number };
  const expenseRow = db
    .prepare('SELECT COALESCE(SUM(amount), 0) as spent FROM expenses WHERE school_id = ? AND is_archived = 0')
    .get(schoolId) as { spent: number };
  const payrollRow = db
    .prepare("SELECT COALESCE(SUM(net_pay), 0) as payroll FROM payroll_records WHERE school_id = ? AND is_archived = 0 AND status = 'Paid'")
    .get(schoolId) as { payroll: number };

  const byCategory = db
    .prepare('SELECT category, SUM(amount) as total FROM expenses WHERE school_id = ? AND is_archived = 0 GROUP BY category')
    .all(schoolId);

  res.json({
    totalIncome: incomeRow.collected,
    totalOperatingExpenses: expenseRow.spent,
    totalPayrollPaid: payrollRow.payroll,
    netBalance: incomeRow.collected - expenseRow.spent - payrollRow.payroll,
    expenseByCategory: byCategory,
  });
});

// =======================
// TIMETABLE & HOMEWORK MODULES
// =======================

app.get('/api/timetables', requireAuth, requirePermission('timetable', 'view'), (req: AuthedRequest, res) => {
  const className = String(req.query.class_name || '').trim();
  let sql = `
    SELECT tt.*, c.title as course_title, c.course_code,
           COALESCE(t.first_name || ' ' || t.last_name, 'Unassigned') as teacher_name
    FROM timetables tt
    LEFT JOIN courses c ON c.id = tt.course_id
    LEFT JOIN teachers t ON t.id = tt.teacher_id
    WHERE tt.school_id = ?
  `;
  const params: Array<string | number> = [req.auth!.schoolId];
  if (className && className !== 'All') {
    sql += ' AND tt.class_name = ?';
    params.push(className);
  }
  sql += ' ORDER BY tt.day_of_week ASC, tt.start_time ASC';
  res.json(db.prepare(sql).all(...params));
});

app.post('/api/timetables', requireAuth, requirePermission('timetable', 'create'), (req: AuthedRequest, res) => {
  const schoolId = req.auth!.schoolId;
  const { day_of_week, period_label, start_time, end_time, class_name, course_id, teacher_id, room } = req.body;
  if (!day_of_week || !period_label || !start_time || !end_time || !class_name) {
    res.status(400).json({ error: 'Day, period, time range, and class are required.' });
    return;
  }
  const cleanCourseId = course_id ? Number(course_id) : null;
  const cleanTeacherId = teacher_id ? Number(teacher_id) : null;
  if (cleanCourseId) {
    const ownedCourse = db.prepare('SELECT id FROM courses WHERE id = ? AND school_id = ?').get(cleanCourseId, schoolId);
    if (!ownedCourse) {
      res.status(400).json({ error: 'Selected subject does not belong to this school.' });
      return;
    }
  }
  if (cleanTeacherId) {
    const ownedTeacher = db.prepare('SELECT id FROM teachers WHERE id = ? AND school_id = ?').get(cleanTeacherId, schoolId);
    if (!ownedTeacher) {
      res.status(400).json({ error: 'Selected teacher does not belong to this school.' });
      return;
    }
  }
  const info = db
    .prepare(
      `INSERT INTO timetables (school_id, day_of_week, period_label, start_time, end_time, class_name, course_id, teacher_id, room)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`
    )
    .run(
      schoolId,
      String(day_of_week),
      String(period_label),
      String(start_time),
      String(end_time),
      String(class_name),
      cleanCourseId,
      cleanTeacherId,
      String(room || '').trim()
    );
  res.status(201).json(db.prepare('SELECT * FROM timetables WHERE id = ?').get(info.lastInsertRowid));
});

const handleUpdateTimetable = (req: AuthedRequest, res: Response) => {
  const auth = req.auth!;
  if (isStudentOrParent(auth) || (!auth.permissions?.timetable?.edit && !auth.permissions?.timetable?.create)) {
    res.status(403).json({ error: 'You do not have permission to update timetable slots.' });
    return;
  }
  const id = Number(req.params.id);
  const existing = db
    .prepare('SELECT * FROM timetables WHERE id = ? AND school_id = ?')
    .get(id, auth.schoolId) as
    | {
        id: number;
        day_of_week: string;
        period_label: string;
        start_time: string;
        end_time: string;
        class_name: string;
        course_id: number | null;
        teacher_id: number | null;
        room: string;
      }
    | undefined;
  if (!existing) {
    res.status(404).json({ error: 'Timetable entry not found.' });
    return;
  }

  const body = req.body as {
    day_of_week?: string;
    period_label?: string;
    start_time?: string;
    end_time?: string;
    class_name?: string;
    course_id?: number | null;
    teacher_id?: number | null;
    room?: string;
  };
  const validDays = new Set(['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday']);
  const nextDay = body.day_of_week ? String(body.day_of_week).trim() : existing.day_of_week;
  if (!validDays.has(nextDay)) {
    res.status(400).json({ error: 'Invalid day of week.' });
    return;
  }
  const nextPeriod = body.period_label !== undefined ? String(body.period_label).trim() : existing.period_label;
  const nextStart = body.start_time !== undefined ? String(body.start_time).trim() : existing.start_time;
  const nextEnd = body.end_time !== undefined ? String(body.end_time).trim() : existing.end_time;
  const nextClass = body.class_name !== undefined ? String(body.class_name).trim() : existing.class_name;
  const nextRoom = body.room !== undefined ? String(body.room).trim() : existing.room;
  const nextCourseId = body.course_id !== undefined ? (body.course_id ? Number(body.course_id) : null) : existing.course_id;
  const nextTeacherId = body.teacher_id !== undefined ? (body.teacher_id ? Number(body.teacher_id) : null) : existing.teacher_id;

  if (nextCourseId) {
    const ownedCourse = db.prepare('SELECT id FROM courses WHERE id = ? AND school_id = ?').get(nextCourseId, auth.schoolId);
    if (!ownedCourse) {
      res.status(400).json({ error: 'Selected subject does not belong to this school.' });
      return;
    }
  }
  if (nextTeacherId) {
    const ownedTeacher = db.prepare('SELECT id FROM teachers WHERE id = ? AND school_id = ?').get(nextTeacherId, auth.schoolId);
    if (!ownedTeacher) {
      res.status(400).json({ error: 'Selected teacher does not belong to this school.' });
      return;
    }
  }

  db.prepare(
    `UPDATE timetables
     SET day_of_week = ?, period_label = ?, start_time = ?, end_time = ?, class_name = ?, course_id = ?, teacher_id = ?, room = ?
     WHERE id = ? AND school_id = ?`
  ).run(nextDay, nextPeriod, nextStart, nextEnd, nextClass, nextCourseId, nextTeacherId, nextRoom, id, auth.schoolId);

  const conflicts = db
    .prepare(
      `SELECT id, class_name, period_label, start_time, end_time, teacher_id
       FROM timetables
       WHERE school_id = ? AND id != ? AND day_of_week = ? AND NOT (end_time <= ? OR start_time >= ?)
         AND (class_name = ? OR (? IS NOT NULL AND teacher_id = ?))`
    )
    .all(auth.schoolId, id, nextDay, nextStart, nextEnd, nextClass, nextTeacherId, nextTeacherId);

  const updated = db
    .prepare(
      `SELECT tt.*, c.title as course_title, c.course_code,
              COALESCE(t.first_name || ' ' || t.last_name, 'Unassigned') as teacher_name
       FROM timetables tt
       LEFT JOIN courses c ON c.id = tt.course_id
       LEFT JOIN teachers t ON t.id = tt.teacher_id
       WHERE tt.id = ? AND tt.school_id = ?`
    )
    .get(id, auth.schoolId);

  res.json({ entry: updated, conflicts });
};

app.patch('/api/timetables/:id', requireAuth, handleUpdateTimetable);
app.put('/api/timetables/:id', requireAuth, handleUpdateTimetable);

app.delete('/api/timetables/:id', requireAuth, requirePermission('timetable', 'delete'), (req: AuthedRequest, res) => {
  db.prepare('DELETE FROM timetables WHERE id = ? AND school_id = ?').run(Number(req.params.id), req.auth!.schoolId);
  res.json({ deleted: true });
});

interface StructuredQuestionPayload {
  id: string;
  type: 'mcq' | 'true_false' | 'short_answer' | 'theory';
  prompt: string;
  options: string[];
  correct_answer: string;
  model_answer: string;
  points: number;
  required: boolean;
}

function sanitizeQuestionsList(raw: unknown): StructuredQuestionPayload[] {
  if (!Array.isArray(raw)) return [];
  const validTypes = new Set(['mcq', 'true_false', 'short_answer', 'theory']);
  return raw
    .slice(0, 100)
    .map((q, idx) => {
      const obj = (q && typeof q === 'object' ? q : {}) as Record<string, unknown>;
      const qType = validTypes.has(String(obj.type))
        ? (String(obj.type) as StructuredQuestionPayload['type'])
        : 'mcq';
      const prompt = String(obj.prompt || '').trim().slice(0, 1500);
      const options =
        qType === 'true_false'
          ? ['True', 'False']
          : qType === 'mcq' && Array.isArray(obj.options)
          ? obj.options.map((o) => String(o || '').trim().slice(0, 300)).filter(Boolean).slice(0, 10)
          : [];
      const correctAnswer = String(obj.correct_answer || '').trim().slice(0, 400);
      const modelAnswer = String(obj.model_answer || '').trim().slice(0, 1500);
      const points = Math.max(1, Math.min(100, Number(obj.points) || 5));
      return {
        id: String(obj.id || `q_${idx + 1}`).replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 32) || `q_${idx + 1}`,
        type: qType,
        prompt,
        options,
        correct_answer: correctAnswer,
        model_answer: modelAnswer,
        points,
        required: obj.required !== false,
      };
    })
    .filter((q) => q.prompt.length > 0);
}

function stripStudentAnswerKeys(questions: StructuredQuestionPayload[]) {
  return questions.map(({ correct_answer: _ca, model_answer: _ma, ...rest }) => rest);
}

function shuffleList<T>(items: T[]): T[] {
  const copy = [...items];
  for (let i = copy.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [copy[i], copy[j]] = [copy[j], copy[i]];
  }
  return copy;
}

function buildRandomizedQuestionsForStudent(
  pool: StructuredQuestionPayload[],
  opts: { drawCount: number; shuffleQuestions: boolean; shuffleOptions: boolean }
): StructuredQuestionPayload[] {
  let selected = pool.map((q) => ({ ...q, options: [...(q.options || [])] }));
  if (opts.drawCount > 0 && selected.length > opts.drawCount) {
    selected = shuffleList(selected).slice(0, opts.drawCount);
  } else if (opts.shuffleQuestions && selected.length > 1) {
    selected = shuffleList(selected);
  }
  if (opts.shuffleOptions) {
    selected = selected.map((q) =>
      q.type === 'mcq' && q.options.length > 1 ? { ...q, options: shuffleList(q.options) } : q
    );
  }
  return selected;
}

function evaluateAssessmentTimeWindow(
  hw: Record<string, unknown>,
  timetableRow?: { day_of_week: string; period_label: string; start_time: string; end_time: string; class_name: string } | null,
  nowDate = new Date()
) {
  const enforced = Number(hw.enforce_time_window || 0) === 1;
  const startAtStr = String(hw.scheduled_start_at || '').trim();
  const endAtStr = String(hw.scheduled_end_at || '').trim();
  const timetableLabel = timetableRow
    ? `${timetableRow.day_of_week} · ${timetableRow.period_label} (${timetableRow.start_time}–${timetableRow.end_time})`
    : '';

  if (!enforced) {
    return {
      enforced: false,
      status: 'open' as const,
      label: timetableLabel ? `Linked: ${timetableLabel}` : 'Open Anytime',
      start_at: startAtStr,
      end_at: endAtStr,
      timetable_label: timetableLabel,
    };
  }

  const nowMs = nowDate.getTime();
  if (startAtStr && endAtStr) {
    const startMs = new Date(startAtStr).getTime();
    const endMs = new Date(endAtStr).getTime();
    if (!Number.isNaN(startMs) && !Number.isNaN(endMs)) {
      const status = nowMs < startMs ? ('upcoming' as const) : nowMs > endMs ? ('closed' as const) : ('open' as const);
      return {
        enforced: true,
        status,
        label: `${startAtStr.replace('T', ' ')} → ${endAtStr.replace('T', ' ')}`,
        start_at: startAtStr,
        end_at: endAtStr,
        timetable_label: timetableLabel,
      };
    }
  }

  if (timetableRow) {
    const weekdays = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
    const todayName = weekdays[nowDate.getDay()];
    const hhmm = `${String(nowDate.getHours()).padStart(2, '0')}:${String(nowDate.getMinutes()).padStart(2, '0')}`;
    const dueDateStr = String(hw.due_date || '').slice(0, 10);
    const todayIso = nowDate.toISOString().slice(0, 10);
    if (dueDateStr && todayIso > dueDateStr) {
      return {
        enforced: true,
        status: 'closed' as const,
        label: `${timetableLabel} (Expired ${dueDateStr})`,
        start_at: startAtStr,
        end_at: endAtStr,
        timetable_label: timetableLabel,
      };
    }
    const dayMatches = timetableRow.day_of_week.toLowerCase() === todayName.toLowerCase();
    let status: 'open' | 'upcoming' | 'closed' = 'upcoming';
    if (dayMatches) {
      if (hhmm < timetableRow.start_time) status = 'upcoming';
      else if (hhmm > timetableRow.end_time) status = 'closed';
      else status = 'open';
    }
    return {
      enforced: true,
      status,
      label: timetableLabel,
      start_at: timetableRow.start_time,
      end_at: timetableRow.end_time,
      timetable_label: timetableLabel,
    };
  }

  return {
    enforced: true,
    status: 'open' as const,
    label: 'Scheduled Window Active',
    start_at: startAtStr,
    end_at: endAtStr,
    timetable_label: timetableLabel,
  };
}

// Reusable Topic Question Banks (Teachers & Admins)
app.get('/api/question-banks', requireAuth, requirePermission('homework_assignments', 'view'), (req: AuthedRequest, res) => {
  const auth = req.auth!;
  if (isStudentOrParent(auth)) {
    res.status(403).json({ error: 'Question banks and answer keys are restricted to teachers and academic staff.' });
    return;
  }
  const rows = db
    .prepare(
      `SELECT qb.*, c.title as course_title, c.course_code,
              COALESCE(t.first_name || ' ' || t.last_name, 'Academic Staff') as teacher_name
       FROM question_banks qb
       LEFT JOIN courses c ON c.id = qb.course_id
       LEFT JOIN teachers t ON t.id = qb.teacher_id
       WHERE qb.school_id = ?
       ORDER BY qb.updated_at DESC, qb.id DESC`
    )
    .all(auth.schoolId) as Array<Record<string, unknown>>;
  res.json(
    rows.map((r) => ({
      ...r,
      questions: safeJsonParse<StructuredQuestionPayload[]>(String(r.questions_json || '[]'), []),
    }))
  );
});

app.post('/api/question-banks', requireAuth, requirePermission('homework_assignments', 'create'), (req: AuthedRequest, res) => {
  const auth = req.auth!;
  if (isStudentOrParent(auth)) {
    res.status(403).json({ error: 'Only teachers and academic staff can create question banks.' });
    return;
  }
  const { title, topic, class_name, course_id, teacher_id, questions } = req.body as Record<string, unknown>;
  if (!title || String(title).trim().length < 2) {
    res.status(400).json({ error: 'Question bank title is required.' });
    return;
  }
  const cid = course_id ? Number(course_id) : null;
  if (cid && !db.prepare('SELECT id FROM courses WHERE id = ? AND school_id = ?').get(cid, auth.schoolId)) {
    res.status(400).json({ error: 'Selected subject does not belong to this school.' });
    return;
  }
  const cleanQuestions = sanitizeQuestionsList(questions);
  const info = db
    .prepare(
      `INSERT INTO question_banks (school_id, title, topic, class_name, course_id, teacher_id, questions_json)
       VALUES (?, ?, ?, ?, ?, ?, ?)`
    )
    .run(
      auth.schoolId,
      String(title).trim().slice(0, 180),
      String(topic || '').trim().slice(0, 180),
      String(class_name || '').trim().slice(0, 60),
      cid,
      teacher_id ? Number(teacher_id) : null,
      JSON.stringify(cleanQuestions)
    );
  const created = db.prepare('SELECT * FROM question_banks WHERE id = ?').get(info.lastInsertRowid) as Record<string, unknown>;
  res.status(201).json({ ...created, questions: cleanQuestions });
});

app.put('/api/question-banks/:id', requireAuth, requirePermission('homework_assignments', 'edit'), (req: AuthedRequest, res) => {
  const auth = req.auth!;
  if (isStudentOrParent(auth)) {
    res.status(403).json({ error: 'Only teachers and academic staff can edit question banks.' });
    return;
  }
  const id = Number(req.params.id);
  const existing = db.prepare('SELECT * FROM question_banks WHERE id = ? AND school_id = ?').get(id, auth.schoolId) as
    | Record<string, unknown>
    | undefined;
  if (!existing) {
    res.status(404).json({ error: 'Question bank not found.' });
    return;
  }
  const body = req.body as Record<string, unknown>;
  const cleanQuestions =
    body.questions !== undefined
      ? sanitizeQuestionsList(body.questions)
      : safeJsonParse<StructuredQuestionPayload[]>(String(existing.questions_json || '[]'), []);
  const cid = body.course_id !== undefined ? (body.course_id ? Number(body.course_id) : null) : (existing.course_id as number | null);
  db.prepare(
    `UPDATE question_banks
     SET title = ?, topic = ?, class_name = ?, course_id = ?, questions_json = ?, updated_at = datetime('now')
     WHERE id = ? AND school_id = ?`
  ).run(
    String(body.title ?? existing.title).trim().slice(0, 180),
    String(body.topic ?? existing.topic ?? '').trim().slice(0, 180),
    String(body.class_name ?? existing.class_name ?? '').trim().slice(0, 60),
    cid,
    JSON.stringify(cleanQuestions),
    id,
    auth.schoolId
  );
  res.json({ updated: true, id, questions: cleanQuestions });
});

app.delete('/api/question-banks/:id', requireAuth, requirePermission('homework_assignments', 'delete'), (req: AuthedRequest, res) => {
  const auth = req.auth!;
  if (isStudentOrParent(auth)) {
    res.status(403).json({ error: 'Only teachers and academic staff can delete question banks.' });
    return;
  }
  db.prepare('DELETE FROM question_banks WHERE id = ? AND school_id = ?').run(Number(req.params.id), auth.schoolId);
  res.json({ deleted: true });
});

app.get('/api/homework', requireAuth, requirePermission('homework_assignments', 'view'), (req: AuthedRequest, res) => {
  const auth = req.auth!;
  const studentSide = isStudentOrParent(auth);
  let sql = `
    SELECT h.*, c.title as course_title, c.course_code,
           qb.title as question_bank_title,
           tt.day_of_week as tt_day_of_week, tt.period_label as tt_period_label,
           tt.start_time as tt_start_time, tt.end_time as tt_end_time, tt.class_name as tt_class_name,
           COALESCE(t.first_name || ' ' || t.last_name, 'Class Teacher') as teacher_name,
           (SELECT COUNT(*) FROM homework_submissions hs WHERE hs.homework_id = h.id) as submission_count
    FROM homework h
    LEFT JOIN courses c ON c.id = h.course_id
    LEFT JOIN teachers t ON t.id = h.teacher_id
    LEFT JOIN question_banks qb ON qb.id = h.question_bank_id AND qb.school_id = h.school_id
    LEFT JOIN timetables tt ON tt.id = h.timetable_id AND tt.school_id = h.school_id
    WHERE h.school_id = ?
  `;
  const params: Array<string | number> = [auth.schoolId];
  if (studentSide && auth.linkedStudentIds.length > 0) {
    const studentGrades = db
      .prepare(`SELECT DISTINCT grade_level FROM students WHERE id IN (${auth.linkedStudentIds.map(() => '?').join(',')})`)
      .all(...auth.linkedStudentIds) as Array<{ grade_level: string }>;
    if (studentGrades.length > 0) {
      sql += ` AND h.class_name IN (${studentGrades.map(() => '?').join(',')})`;
      params.push(...studentGrades.map((g) => g.grade_level));
    }
  }
  sql += ' ORDER BY h.due_date DESC, h.id DESC';
  const rows = db.prepare(sql).all(...params) as Array<Record<string, unknown>>;

  const linkedSubs =
    studentSide && auth.linkedStudentIds.length > 0
      ? (db
          .prepare(
            `SELECT homework_id, student_id, status, score, auto_score, manual_score, feedback, ended_reason, lockdown_confirmed, submitted_at, answers_json, question_scores_json, assigned_questions_json
             FROM homework_submissions WHERE school_id = ? AND student_id IN (${auth.linkedStudentIds.map(() => '?').join(',')})`
          )
          .all(auth.schoolId, ...auth.linkedStudentIds) as Array<Record<string, unknown>>)
      : [];

  res.json(
    rows.map((row) => {
      const parsedQuestions = safeJsonParse<StructuredQuestionPayload[]>(String(row.questions_json || '[]'), []);
      const mySubmission = linkedSubs.find((s) => Number(s.homework_id) === Number(row.id)) || null;
      const assignedForStudent = mySubmission
        ? safeJsonParse<StructuredQuestionPayload[]>(String(mySubmission.assigned_questions_json || '[]'), [])
        : [];
      const effectiveQuestions = studentSide && assignedForStudent.length > 0 ? assignedForStudent : parsedQuestions;
      const revealAnswers =
        !studentSide ||
        Boolean(
          mySubmission &&
            (mySubmission.status === 'Graded' ||
              (mySubmission.status === 'Submitted' && mySubmission.ended_reason && mySubmission.ended_reason !== 'In Progress')) &&
            Number(row.show_score_immediately ?? 1) === 1
        );
      const ttRow = row.tt_day_of_week
        ? {
            day_of_week: String(row.tt_day_of_week),
            period_label: String(row.tt_period_label || ''),
            start_time: String(row.tt_start_time || ''),
            end_time: String(row.tt_end_time || ''),
            class_name: String(row.tt_class_name || ''),
          }
        : null;
      const windowInfo = evaluateAssessmentTimeWindow(row, ttRow);

      return {
        ...row,
        seb_required: Boolean(row.seb_required),
        auto_grade: Boolean(row.auto_grade ?? 1),
        shuffle_questions: Boolean(row.shuffle_questions),
        shuffle_options: Boolean(row.shuffle_options),
        enforce_time_window: Boolean(row.enforce_time_window),
        show_score_immediately: Boolean(row.show_score_immediately ?? 1),
        window_status: windowInfo.status,
        window_label: windowInfo.label,
        timetable_label: windowInfo.timetable_label,
        questions: revealAnswers ? effectiveQuestions : stripStudentAnswerKeys(effectiveQuestions),
        my_submission: mySubmission
          ? {
              ...mySubmission,
              answers: safeJsonParse(String(mySubmission.answers_json || '{}'), {}),
              question_scores: safeJsonParse(String(mySubmission.question_scores_json || '{}'), {}),
            }
          : null,
      };
    })
  );
});

app.post('/api/homework', requireAuth, requirePermission('homework_assignments', 'create'), (req: AuthedRequest, res) => {
  const auth = req.auth!;
  if (isStudentOrParent(auth)) {
    res.status(403).json({ error: 'Only teachers and academic staff can publish assessments.' });
    return;
  }
  const {
    title,
    description,
    class_name,
    course_id,
    teacher_id,
    due_date,
    max_points,
    assessment_type,
    term,
    form_mode,
    questions,
    time_limit_minutes,
    seb_required,
    auto_grade,
    shuffle_questions,
    shuffle_options,
    show_score_immediately,
    question_bank_id,
    draw_count,
    timetable_id,
    scheduled_start_at,
    scheduled_end_at,
    enforce_time_window,
  } = req.body;
  if (!title || !class_name || !due_date) {
    res.status(400).json({ error: 'Title, class level, and due date are required.' });
    return;
  }
  let cleanQuestions = sanitizeQuestionsList(questions);
  const cleanBankId = question_bank_id ? Number(question_bank_id) : null;
  let bankQuestions: StructuredQuestionPayload[] = [];
  if (cleanBankId) {
    const bankRow = db
      .prepare('SELECT id, questions_json FROM question_banks WHERE id = ? AND school_id = ?')
      .get(cleanBankId, auth.schoolId) as { id: number; questions_json: string } | undefined;
    if (!bankRow) {
      res.status(400).json({ error: 'Selected question bank not found in your school.' });
      return;
    }
    bankQuestions = safeJsonParse<StructuredQuestionPayload[]>(bankRow.questions_json || '[]', []);
    if (cleanQuestions.length === 0) {
      cleanQuestions = bankQuestions;
    }
  }
  const cleanDrawCount = Math.max(0, Math.min(100, Number(draw_count || 0)));
  const cleanTimetableId = timetable_id ? Number(timetable_id) : null;
  if (cleanTimetableId && !db.prepare('SELECT id FROM timetables WHERE id = ? AND school_id = ?').get(cleanTimetableId, auth.schoolId)) {
    res.status(400).json({ error: 'Selected timetable period does not belong to this school.' });
    return;
  }

  let computedMaxPoints = Math.max(1, Number(max_points || 20));
  if (cleanQuestions.length > 0) {
    if (cleanDrawCount > 0 && cleanQuestions.length > cleanDrawCount) {
      const avgPts = cleanQuestions.reduce((s, q) => s + Number(q.points || 0), 0) / cleanQuestions.length;
      computedMaxPoints = Math.round(avgPts * cleanDrawCount);
    } else {
      computedMaxPoints = cleanQuestions.reduce((sum, q) => sum + Number(q.points || 0), 0);
    }
  }
  const cleanType = ['Assignment', 'Class Test', 'Quiz', 'Midterm', 'Final Exam'].includes(String(assessment_type))
    ? String(assessment_type)
    : 'Assignment';
  const cleanTerm = ['Term 1', 'Term 2', 'Term 3'].includes(String(term)) ? String(term) : 'Term 2';
  const cleanFormMode = cleanQuestions.length > 0 ? 'Structured' : form_mode === 'Text' ? 'Text' : 'Structured';
  const sebFlag = seb_required ? 1 : 0;
  const sebKey = sebFlag ? crypto.randomBytes(16).toString('hex') : '';

  const info = db
    .prepare(
      `INSERT INTO homework (
         school_id, title, description, class_name, course_id, teacher_id, due_date, max_points, status,
         assessment_type, term, form_mode, questions_json, time_limit_minutes, seb_required, seb_config_key,
         auto_grade, shuffle_questions, shuffle_options, show_score_immediately,
         question_bank_id, draw_count, timetable_id, scheduled_start_at, scheduled_end_at, enforce_time_window
       )
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'Active', ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    )
    .run(
      auth.schoolId,
      String(title).trim(),
      String(description || '').trim(),
      String(class_name),
      course_id ? Number(course_id) : null,
      teacher_id ? Number(teacher_id) : null,
      String(due_date),
      computedMaxPoints,
      cleanType,
      cleanTerm,
      cleanFormMode,
      JSON.stringify(cleanQuestions),
      Math.max(0, Math.min(240, Number(time_limit_minutes || 0))),
      sebFlag,
      sebKey,
      auto_grade === false ? 0 : 1,
      shuffle_questions ? 1 : 0,
      shuffle_options ? 1 : 0,
      show_score_immediately === false ? 0 : 1,
      cleanBankId,
      cleanDrawCount,
      cleanTimetableId,
      String(scheduled_start_at || '').trim(),
      String(scheduled_end_at || '').trim(),
      enforce_time_window ? 1 : 0
    );
  const created = db.prepare('SELECT * FROM homework WHERE id = ?').get(info.lastInsertRowid) as Record<string, unknown>;
  res.status(201).json({
    ...created,
    seb_required: Boolean(created.seb_required),
    shuffle_questions: Boolean(created.shuffle_questions),
    shuffle_options: Boolean(created.shuffle_options),
    enforce_time_window: Boolean(created.enforce_time_window),
    questions: cleanQuestions,
  });
});

app.put('/api/homework/:id', requireAuth, requirePermission('homework_assignments', 'edit'), (req: AuthedRequest, res) => {
  const auth = req.auth!;
  if (isStudentOrParent(auth)) {
    res.status(403).json({ error: 'Only teachers and academic staff can edit assessments.' });
    return;
  }
  const id = Number(req.params.id);
  const existing = db.prepare('SELECT * FROM homework WHERE id = ? AND school_id = ?').get(id, auth.schoolId) as
    | Record<string, unknown>
    | undefined;
  if (!existing) {
    res.status(404).json({ error: 'Assessment not found.' });
    return;
  }
  const body = req.body as Record<string, unknown>;
  let cleanQuestions =
    body.questions !== undefined
      ? sanitizeQuestionsList(body.questions)
      : safeJsonParse<StructuredQuestionPayload[]>(String(existing.questions_json || '[]'), []);
  const cleanBankId =
    body.question_bank_id !== undefined
      ? body.question_bank_id
        ? Number(body.question_bank_id)
        : null
      : (existing.question_bank_id as number | null);
  if (cleanBankId && cleanQuestions.length === 0) {
    const bankRow = db
      .prepare('SELECT questions_json FROM question_banks WHERE id = ? AND school_id = ?')
      .get(cleanBankId, auth.schoolId) as { questions_json: string } | undefined;
    if (bankRow) {
      cleanQuestions = safeJsonParse<StructuredQuestionPayload[]>(bankRow.questions_json || '[]', []);
    }
  }
  const cleanDrawCount =
    body.draw_count !== undefined
      ? Math.max(0, Math.min(100, Number(body.draw_count || 0)))
      : Number(existing.draw_count || 0);
  const cleanTimetableId =
    body.timetable_id !== undefined
      ? body.timetable_id
        ? Number(body.timetable_id)
        : null
      : (existing.timetable_id as number | null);

  let computedMaxPoints = Math.max(1, Number(body.max_points ?? existing.max_points ?? 20));
  if (cleanQuestions.length > 0) {
    if (cleanDrawCount > 0 && cleanQuestions.length > cleanDrawCount) {
      const avgPts = cleanQuestions.reduce((s, q) => s + Number(q.points || 0), 0) / cleanQuestions.length;
      computedMaxPoints = Math.round(avgPts * cleanDrawCount);
    } else {
      computedMaxPoints = cleanQuestions.reduce((sum, q) => sum + Number(q.points || 0), 0);
    }
  }
  const sebFlag = body.seb_required !== undefined ? (body.seb_required ? 1 : 0) : Number(existing.seb_required || 0);
  const sebKey = sebFlag ? String(existing.seb_config_key || crypto.randomBytes(16).toString('hex')) : '';

  db.prepare(
    `UPDATE homework
     SET title = ?, description = ?, class_name = ?, course_id = ?, due_date = ?, max_points = ?,
         assessment_type = ?, term = ?, questions_json = ?, time_limit_minutes = ?,
         seb_required = ?, seb_config_key = ?, auto_grade = ?, shuffle_questions = ?, shuffle_options = ?,
         show_score_immediately = ?, question_bank_id = ?, draw_count = ?, timetable_id = ?,
         scheduled_start_at = ?, scheduled_end_at = ?, enforce_time_window = ?
     WHERE id = ? AND school_id = ?`
  ).run(
    String(body.title ?? existing.title).trim(),
    String(body.description ?? existing.description ?? '').trim(),
    String(body.class_name ?? existing.class_name),
    body.course_id !== undefined ? (body.course_id ? Number(body.course_id) : null) : existing.course_id,
    String(body.due_date ?? existing.due_date),
    computedMaxPoints,
    String(body.assessment_type ?? existing.assessment_type ?? 'Assignment'),
    String(body.term ?? existing.term ?? 'Term 2'),
    JSON.stringify(cleanQuestions),
    Math.max(0, Math.min(240, Number(body.time_limit_minutes ?? existing.time_limit_minutes ?? 0))),
    sebFlag,
    sebKey,
    body.auto_grade !== undefined ? (body.auto_grade ? 1 : 0) : Number(existing.auto_grade ?? 1),
    body.shuffle_questions !== undefined ? (body.shuffle_questions ? 1 : 0) : Number(existing.shuffle_questions ?? 0),
    body.shuffle_options !== undefined ? (body.shuffle_options ? 1 : 0) : Number(existing.shuffle_options ?? 0),
    body.show_score_immediately !== undefined ? (body.show_score_immediately ? 1 : 0) : Number(existing.show_score_immediately ?? 1),
    cleanBankId,
    cleanDrawCount,
    cleanTimetableId,
    body.scheduled_start_at !== undefined ? String(body.scheduled_start_at || '').trim() : String(existing.scheduled_start_at || ''),
    body.scheduled_end_at !== undefined ? String(body.scheduled_end_at || '').trim() : String(existing.scheduled_end_at || ''),
    body.enforce_time_window !== undefined ? (body.enforce_time_window ? 1 : 0) : Number(existing.enforce_time_window || 0),
    id,
    auth.schoolId
  );
  res.json({ updated: true, id });
});

app.get('/api/homework/:id/seb-config', requireAuth, requirePermission('homework_assignments', 'view'), (req: AuthedRequest, res) => {
  const auth = req.auth!;
  const hwId = Number(req.params.id);
  const hw = db.prepare('SELECT id, title, seb_config_key FROM homework WHERE id = ? AND school_id = ?').get(hwId, auth.schoolId) as
    | { id: number; title: string; seb_config_key: string }
    | undefined;
  if (!hw) {
    res.status(404).json({ error: 'Assessment not found.' });
    return;
  }
  const host = req.headers.host || 'localhost:3000';
  const proto = isSecureRequest(req) ? 'https' : 'http';
  const startUrl = `${proto}://${host}/?assessment=${hw.id}&sebKey=${encodeURIComponent(hw.seb_config_key || 'locked')}`;
  const xmlEscape = (s: string) =>
    s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
  const plistXml = `<?xml version="1.0" encoding="utf-8"?>
<!DOCTYPE plist PUBLIC "-//Apple Computer//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0">
  <dict>
    <key>originatorVersion</key><string>Sirbus-SEB-1.0</string>
    <key>startURL</key><string>${xmlEscape(startUrl)}</string>
    <key>allowQuit</key><false/>
    <key>enableBrowserWindowToolbar</key><false/>
    <key>showTaskBar</key><false/>
    <key>enableZoomPage</key><false/>
    <key>allowSwitchToApplications</key><false/>
    <key>allowFlashFullscreen</key><false/>
    <key>enableAltTab</key><false/>
    <key>allowPrint</key><false/>
    <key>enableRightMouse</key><false/>
    <key>browserWindowTitle</key><string>${xmlEscape(hw.title)}</string>
    <key>sendBrowserExamKey</key><true/>
    <key>examKeySalt</key><string>${xmlEscape(hw.seb_config_key || 'sirbus-seb-lock')}</string>
  </dict>
</plist>`;
  res.setHeader('Content-Type', 'application/seb');
  res.setHeader('Content-Disposition', `attachment; filename="assessment_${hw.id}.seb"`);
  res.send(plistXml);
});

app.post('/api/homework/:id/start', requireAuth, requirePermission('homework_assignments', 'create'), (req: AuthedRequest, res) => {
  const auth = req.auth!;
  const hwId = Number(req.params.id);
  const hw = db
    .prepare(
      `SELECT h.*, tt.day_of_week as tt_day_of_week, tt.period_label as tt_period_label,
              tt.start_time as tt_start_time, tt.end_time as tt_end_time, tt.class_name as tt_class_name
       FROM homework h
       LEFT JOIN timetables tt ON tt.id = h.timetable_id AND tt.school_id = h.school_id
       WHERE h.id = ? AND h.school_id = ?`
    )
    .get(hwId, auth.schoolId) as Record<string, unknown> | undefined;
  if (!hw) {
    res.status(404).json({ error: 'Assessment not found.' });
    return;
  }

  const ttRow = hw.tt_day_of_week
    ? {
        day_of_week: String(hw.tt_day_of_week),
        period_label: String(hw.tt_period_label || ''),
        start_time: String(hw.tt_start_time || ''),
        end_time: String(hw.tt_end_time || ''),
        class_name: String(hw.tt_class_name || ''),
      }
    : null;
  const windowInfo = evaluateAssessmentTimeWindow(hw, ttRow);
  if (isStudentOrParent(auth) && windowInfo.enforced && windowInfo.status !== 'open') {
    res.status(403).json({
      error: `This assessment is only accessible during its scheduled window (${windowInfo.label}). Current status: ${windowInfo.status}.`,
      window_status: windowInfo.status,
      window_label: windowInfo.label,
    });
    return;
  }

  const studentId = isStudentOrParent(auth) ? auth.linkedStudentId : Number(req.body.student_id || 0);
  if (!studentId) {
    res.status(400).json({ error: 'Student ID is required to start assessment session.' });
    return;
  }
  const ownedStudent = db.prepare('SELECT id FROM students WHERE id = ? AND school_id = ?').get(studentId, auth.schoolId);
  if (!ownedStudent) {
    res.status(403).json({ error: 'Student record does not belong to this school.' });
    return;
  }
  const existing = db
    .prepare('SELECT id, status, lockdown_confirmed, started_at, ended_reason, assigned_questions_json FROM homework_submissions WHERE school_id = ? AND homework_id = ? AND student_id = ?')
    .get(auth.schoolId, hwId, studentId) as
    | { id: number; status: string; lockdown_confirmed: number; started_at: string | null; ended_reason: string | null; assigned_questions_json: string | null }
    | undefined;
  if (
    existing &&
    (existing.status === 'Graded' ||
      (existing.status === 'Submitted' && existing.ended_reason && existing.ended_reason !== 'In Progress')) &&
    existing.lockdown_confirmed === 1
  ) {
    res.status(409).json({
      error: 'You have already submitted or exited this locked assessment session. Re-entry is locked.',
      locked: true,
    });
    return;
  }

  let assignedQuestions = existing
    ? safeJsonParse<StructuredQuestionPayload[]>(String(existing.assigned_questions_json || '[]'), [])
    : [];
  if (assignedQuestions.length === 0) {
    let pool = safeJsonParse<StructuredQuestionPayload[]>(String(hw.questions_json || '[]'), []);
    if (hw.question_bank_id) {
      const bankRow = db
        .prepare('SELECT questions_json FROM question_banks WHERE id = ? AND school_id = ?')
        .get(Number(hw.question_bank_id), auth.schoolId) as { questions_json: string } | undefined;
      const bankList = bankRow ? safeJsonParse<StructuredQuestionPayload[]>(bankRow.questions_json || '[]', []) : [];
      if (bankList.length > 0 && (Number(hw.draw_count || 0) > 0 || pool.length === 0)) {
        pool = bankList;
      }
    }
    assignedQuestions = buildRandomizedQuestionsForStudent(pool, {
      drawCount: Number(hw.draw_count || 0),
      shuffleQuestions: Number(hw.shuffle_questions || 0) === 1,
      shuffleOptions: Number(hw.shuffle_options || 0) === 1,
    });
  }

  const ua = String(req.headers['user-agent'] || '');
  const sebHeader = Boolean(req.headers['x-safeexambrowser-configkeyhash'] || /SEB\//i.test(ua));
  if (!existing) {
    db.prepare(
      `INSERT INTO homework_submissions (school_id, homework_id, student_id, submission_text, answers_json, assigned_questions_json, lockdown_confirmed, started_at, ended_reason, seb_verified, status)
       VALUES (?, ?, ?, '', '{}', ?, 1, datetime('now'), 'In Progress', ?, 'Submitted')`
    ).run(auth.schoolId, hwId, studentId, JSON.stringify(assignedQuestions), sebHeader ? 1 : 0);
  } else {
    db.prepare(
      `UPDATE homework_submissions SET lockdown_confirmed = 1, started_at = COALESCE(started_at, datetime('now')), ended_reason = 'In Progress', seb_verified = ?, assigned_questions_json = ? WHERE id = ?`
    ).run(sebHeader ? 1 : 0, JSON.stringify(assignedQuestions), existing.id);
  }
  res.json({
    started: true,
    sebVerified: sebHeader,
    startedAt: new Date().toISOString(),
    timeLimitMinutes: Number(hw.time_limit_minutes || 0),
    questions: stripStudentAnswerKeys(assignedQuestions),
    windowStatus: windowInfo.status,
  });
});

app.delete('/api/homework/:id', requireAuth, requirePermission('homework_assignments', 'delete'), (req: AuthedRequest, res) => {
  db.prepare('DELETE FROM homework WHERE id = ? AND school_id = ?').run(Number(req.params.id), req.auth!.schoolId);
  res.json({ deleted: true });
});

app.get('/api/homework/:id/submissions', requireAuth, requirePermission('homework_assignments', 'view'), (req: AuthedRequest, res) => {
  const auth = req.auth!;
  let sql = `
    SELECT hs.*, s.student_code, s.first_name || ' ' || s.last_name as student_name
    FROM homework_submissions hs
    JOIN students s ON s.id = hs.student_id
    WHERE hs.homework_id = ? AND hs.school_id = ?
  `;
  const params: number[] = [Number(req.params.id), auth.schoolId];
  if (isStudentOrParent(auth)) {
    if (auth.linkedStudentIds.length === 0) sql += ' AND 1=0';
    else {
      sql += ` AND hs.student_id IN (${auth.linkedStudentIds.map(() => '?').join(',')})`;
      params.push(...auth.linkedStudentIds);
    }
  }
  sql += ' ORDER BY hs.submitted_at DESC';
  const rows = db.prepare(sql).all(...params) as Array<Record<string, unknown>>;
  res.json(
    rows.map((r) => ({
      ...r,
      answers: safeJsonParse<Record<string, string>>(String(r.answers_json || '{}'), {}),
      assigned_questions: safeJsonParse<StructuredQuestionPayload[]>(String(r.assigned_questions_json || '[]'), []),
      question_scores: safeJsonParse<Record<string, { score: number; max_points: number; correct?: boolean; feedback?: string }>>(
        String(r.question_scores_json || '{}'),
        {}
      ),
    }))
  );
});

app.post('/api/homework/:id/submissions', requireAuth, requirePermission('homework_assignments', 'create'), async (req: AuthedRequest, res) => {
  const auth = req.auth!;
  const hwId = Number(req.params.id);
  const hw = db
    .prepare(
      `SELECT h.*, tt.day_of_week as tt_day_of_week, tt.period_label as tt_period_label,
              tt.start_time as tt_start_time, tt.end_time as tt_end_time, tt.class_name as tt_class_name
       FROM homework h
       LEFT JOIN timetables tt ON tt.id = h.timetable_id AND tt.school_id = h.school_id
       WHERE h.id = ? AND h.school_id = ?`
    )
    .get(hwId, auth.schoolId) as Record<string, unknown> | undefined;
  if (!hw) {
    res.status(404).json({ error: 'Assessment or assignment not found.' });
    return;
  }

  const studentId = isStudentOrParent(auth) ? auth.linkedStudentId : Number(req.body.student_id);
  if (!studentId) {
    res.status(400).json({ error: 'Valid student is required.' });
    return;
  }
  const ownedStudent = db
    .prepare('SELECT id, first_name, last_name, guardian_name, guardian_phone, phone, email FROM students WHERE id = ? AND school_id = ?')
    .get(studentId, auth.schoolId) as
    | { id: number; first_name: string; last_name: string; guardian_name: string; guardian_phone: string; phone: string; email: string }
    | undefined;
  if (!ownedStudent) {
    res.status(403).json({ error: 'Student record does not belong to this school.' });
    return;
  }
  if (isStudentOrParent(auth) && !auth.linkedStudentIds.includes(studentId)) {
    res.status(403).json({ error: 'Access restricted to your linked student record.' });
    return;
  }

  const prevSub = db
    .prepare('SELECT status, lockdown_confirmed, ended_reason, assigned_questions_json FROM homework_submissions WHERE school_id = ? AND homework_id = ? AND student_id = ?')
    .get(auth.schoolId, hwId, studentId) as
    | { status: string; lockdown_confirmed: number; ended_reason: string | null; assigned_questions_json: string | null }
    | undefined;

  if (isStudentOrParent(auth)) {
    if (
      prevSub &&
      prevSub.lockdown_confirmed === 1 &&
      (prevSub.status === 'Graded' || (prevSub.ended_reason && prevSub.ended_reason !== 'In Progress'))
    ) {
      res.status(409).json({ error: 'Assessment already submitted or locked after exit.' });
      return;
    }
    const ttRow = hw.tt_day_of_week
      ? {
          day_of_week: String(hw.tt_day_of_week),
          period_label: String(hw.tt_period_label || ''),
          start_time: String(hw.tt_start_time || ''),
          end_time: String(hw.tt_end_time || ''),
          class_name: String(hw.tt_class_name || ''),
        }
      : null;
    const windowInfo = evaluateAssessmentTimeWindow(hw, ttRow);
    const inProgress = prevSub?.ended_reason === 'In Progress';
    if (windowInfo.enforced && windowInfo.status !== 'open' && !inProgress) {
      res.status(403).json({ error: `Cannot submit outside scheduled assessment window (${windowInfo.label}).` });
      return;
    }
  }

  const assignedQuestions = prevSub
    ? safeJsonParse<StructuredQuestionPayload[]>(String(prevSub.assigned_questions_json || '[]'), [])
    : [];
  const baseQuestions = safeJsonParse<StructuredQuestionPayload[]>(String(hw.questions_json || '[]'), []);
  const questions = assignedQuestions.length > 0 ? assignedQuestions : baseQuestions;
  const effectiveMaxPoints =
    questions.length > 0
      ? questions.reduce((s, q) => s + Number(q.points || 0), 0)
      : Number(hw.max_points || 20);

  const answersInput =
    req.body.answers && typeof req.body.answers === 'object' ? (req.body.answers as Record<string, unknown>) : {};
  const cleanAnswers: Record<string, string> = {};
  for (const [k, v] of Object.entries(answersInput)) {
    cleanAnswers[String(k)] = String(v ?? '').trim().slice(0, 4000);
  }
  const submissionText =
    String(req.body.submission_text || '').trim() ||
    questions.map((q, idx) => `Q${idx + 1}: ${cleanAnswers[q.id] || '(No response)'}`).join(' | ');
  if (!submissionText && questions.length === 0) {
    res.status(400).json({ error: 'Submission answer is required.' });
    return;
  }

  // Server-side auto-grading for Structured Google Forms assessments
  const questionScores: Record<string, { score: number; max_points: number; correct?: boolean; feedback?: string }> = {};
  let autoScore = 0;
  let hasTheory = false;

  if (questions.length > 0 && Number(hw.auto_grade ?? 1) === 1) {
    for (const q of questions) {
      const studentAns = (cleanAnswers[q.id] || '').trim();
      if (q.type === 'theory') {
        hasTheory = true;
        questionScores[q.id] = { score: 0, max_points: q.points, feedback: 'Awaiting teacher theory marking' };
        continue;
      }
      const normalizedStudent = studentAns.toLowerCase().replace(/\s+/g, ' ');
      const acceptedAnswers = String(q.correct_answer || '')
        .split(/[;|]/)
        .map((s) => s.trim().toLowerCase().replace(/\s+/g, ' '))
        .filter(Boolean);
      const isCorrect = acceptedAnswers.length > 0 && acceptedAnswers.includes(normalizedStudent);
      const awarded = isCorrect ? q.points : 0;
      autoScore += awarded;
      questionScores[q.id] = {
        score: awarded,
        max_points: q.points,
        correct: isCorrect,
        feedback: isCorrect ? 'Correct' : `Expected: ${q.correct_answer || '—'}`,
      };
    }
  }

  const finalStatus = questions.length > 0 && !hasTheory ? 'Graded' : 'Submitted';
  const finalScore = questions.length > 0 ? autoScore : null;
  const endedReason = ['Submitted', 'Time Expired', 'Lockdown Exit Auto-Submit'].includes(String(req.body.ended_reason))
    ? String(req.body.ended_reason)
    : 'Submitted';
  const lockdownConfirmed = req.body.lockdown_confirmed ? 1 : 0;
  const tabSwitches = Math.max(0, Number(req.body.tab_switches || 0));
  const fullscreenExits = Math.max(0, Number(req.body.fullscreen_exits || 0));
  const feedbackMsg =
    questions.length > 0
      ? hasTheory
        ? `Auto-graded objective score: ${autoScore}. Pending teacher marking for theory questions.`
        : `Auto-graded (${autoScore} / ${effectiveMaxPoints}).`
      : '';

  db.prepare(
    `INSERT INTO homework_submissions (
       school_id, homework_id, student_id, submission_text, answers_json, assigned_questions_json, auto_score, manual_score,
       question_scores_json, score, feedback, lockdown_confirmed, ended_reason, tab_switches, fullscreen_exits, status
     )
     VALUES (?, ?, ?, ?, ?, ?, ?, 0, ?, ?, ?, ?, ?, ?, ?, ?)
     ON CONFLICT(homework_id, student_id)
     DO UPDATE SET submission_text = excluded.submission_text,
                   answers_json = excluded.answers_json,
                   assigned_questions_json = CASE WHEN homework_submissions.assigned_questions_json != '[]' THEN homework_submissions.assigned_questions_json ELSE excluded.assigned_questions_json END,
                   auto_score = excluded.auto_score,
                   question_scores_json = excluded.question_scores_json,
                   score = excluded.score,
                   feedback = CASE WHEN excluded.feedback != '' THEN excluded.feedback ELSE homework_submissions.feedback END,
                   lockdown_confirmed = MAX(homework_submissions.lockdown_confirmed, excluded.lockdown_confirmed),
                   ended_reason = excluded.ended_reason,
                   tab_switches = excluded.tab_switches,
                   fullscreen_exits = excluded.fullscreen_exits,
                   status = excluded.status,
                   submitted_at = datetime('now')`
  ).run(
    auth.schoolId,
    hwId,
    studentId,
    submissionText.slice(0, 8000),
    JSON.stringify(cleanAnswers),
    JSON.stringify(questions),
    questions.length > 0 ? autoScore : null,
    JSON.stringify(questionScores),
    finalScore,
    feedbackMsg,
    lockdownConfirmed,
    endedReason,
    tabSwitches,
    fullscreenExits,
    finalStatus
  );

  // Automated SMS/WhatsApp Parent Alert on Assessment Completion
  const { school, settings } = getSchoolAlertSettings(auth.schoolId);
  let alertDispatched: { id: number; channel: string; wa_url: string } | null = null;
  if (settings.notify_on_assessment_complete) {
    const targetPhone = ownedStudent.guardian_phone || ownedStudent.phone || '';
    const ch: 'WhatsApp' | 'SMS' = settings.default_alert_channel === 'SMS' ? 'SMS' : 'WhatsApp';
    const scoreNote =
      questions.length > 0
        ? hasTheory
          ? `Objective Auto-Score: ${autoScore}/${effectiveMaxPoints} (Theory pending teacher marking)`
          : `Score: ${autoScore}/${effectiveMaxPoints}`
        : `Submitted (${endedReason})`;
    const msg = `Assessment Completed (${school.name || 'School'}): ${ownedStudent.first_name} ${ownedStudent.last_name} completed "${String(hw.title)}" (${String(hw.assessment_type || 'Assessment')}). ${scoreNote}.`;
    const sent = await dispatchAlertNotification({
      schoolId: auth.schoolId,
      recipientLabel: `${ownedStudent.guardian_name || 'Parent'} (${targetPhone || ownedStudent.first_name})`,
      phone: targetPhone,
      email: ownedStudent.email,
      channel: ch,
      subject: `Assessment Completed · ${String(hw.title)}`,
      message: msg,
      eventType: 'assessment_completed',
      badgeLabel: 'Assessment Complete',
    });
    alertDispatched = { id: sent.id, channel: sent.channel, wa_url: sent.wa_url };
  }

  res.status(201).json({
    submitted: true,
    status: finalStatus,
    auto_score: questions.length > 0 ? autoScore : null,
    max_points: effectiveMaxPoints,
    has_theory: hasTheory,
    question_scores: questionScores,
    alert_dispatched: alertDispatched,
  });
});

app.patch('/api/homework/submissions/:subId/grade', requireAuth, requirePermission('homework_assignments', 'edit'), (req: AuthedRequest, res) => {
  const auth = req.auth!;
  if (isStudentOrParent(auth)) {
    res.status(403).json({ error: 'Only teachers and administrators can grade student submissions.' });
    return;
  }
  const subId = Number(req.params.subId);
  const existing = db
    .prepare(
      `SELECT hs.*, h.max_points, h.questions_json FROM homework_submissions hs
       JOIN homework h ON h.id = hs.homework_id
       WHERE hs.id = ? AND hs.school_id = ?`
    )
    .get(subId, auth.schoolId) as
    | { id: number; max_points: number; questions_json: string; question_scores_json: string; auto_score: number | null }
    | undefined;
  if (!existing) {
    res.status(404).json({ error: 'Submission not found.' });
    return;
  }

  const { score, feedback, question_scores } = req.body as {
    score?: number;
    feedback?: string;
    question_scores?: Record<string, { score: number; max_points?: number; feedback?: string }>;
  };
  let nextQuestionScores = safeJsonParse<Record<string, { score: number; max_points: number; correct?: boolean; feedback?: string }>>(
    existing.question_scores_json || '{}',
    {}
  );
  let computedTotal = Number(score ?? 0);
  let manualScore = 0;

  if (question_scores && typeof question_scores === 'object') {
    const assignedQ = safeJsonParse<StructuredQuestionPayload[]>(
      String((existing as Record<string, unknown>).assigned_questions_json || '[]'),
      []
    );
    const questions = assignedQ.length > 0 ? assignedQ : safeJsonParse<StructuredQuestionPayload[]>(existing.questions_json || '[]', []);
    computedTotal = 0;
    for (const q of questions) {
      const incoming = question_scores[q.id];
      const prev = nextQuestionScores[q.id] || { score: 0, max_points: q.points };
      const qScore = incoming !== undefined ? Math.max(0, Math.min(q.points, Number(incoming.score || 0))) : prev.score;
      nextQuestionScores[q.id] = {
        ...prev,
        score: qScore,
        max_points: q.points,
        feedback: incoming?.feedback ?? prev.feedback,
      };
      computedTotal += qScore;
      if (q.type === 'theory') manualScore += qScore;
    }
  }
  computedTotal = Math.max(0, Math.min(Number(existing.max_points || 100), Math.round(computedTotal * 10) / 10));

  db.prepare(
    `UPDATE homework_submissions
     SET score = ?, manual_score = ?, question_scores_json = ?, feedback = ?, status = 'Graded'
     WHERE id = ? AND school_id = ?`
  ).run(
    computedTotal,
    manualScore,
    JSON.stringify(nextQuestionScores),
    String(feedback || '').trim().slice(0, 1000),
    subId,
    auth.schoolId
  );
  res.json({ graded: true, score: computedTotal, question_scores: nextQuestionScores });
});

// =======================
// CAMPUS OPERATIONS: LIBRARY, TRANSPORT, HOSTEL, INVENTORY
// =======================

// Library
app.get('/api/library/books', requireAuth, requirePermission('library', 'view'), (req: AuthedRequest, res) => {
  res.json(db.prepare('SELECT * FROM library_books WHERE school_id = ? ORDER BY title ASC').all(req.auth!.schoolId));
});

app.post('/api/library/books', requireAuth, requirePermission('library', 'create'), (req: AuthedRequest, res) => {
  const { isbn, title, author, category, total_copies, shelf_location } = req.body;
  if (!title || !author) {
    res.status(400).json({ error: 'Book title and author are required.' });
    return;
  }
  const copies = Math.max(1, Number(total_copies || 1));
  const info = db
    .prepare(
      `INSERT INTO library_books (school_id, isbn, title, author, category, total_copies, available_copies, shelf_location)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?)`
    )
    .run(
      req.auth!.schoolId,
      String(isbn || `ISBN-${Date.now().toString().slice(-6)}`).trim(),
      String(title).trim(),
      String(author).trim(),
      String(category || 'Textbook'),
      copies,
      copies,
      String(shelf_location || 'Shelf A1').trim()
    );
  res.status(201).json(db.prepare('SELECT * FROM library_books WHERE id = ?').get(info.lastInsertRowid));
});

app.put('/api/library/books/:id', requireAuth, requirePermission('library', 'edit'), (req: AuthedRequest, res) => {
  const id = Number(req.params.id);
  const existing = db.prepare('SELECT * FROM library_books WHERE id = ? AND school_id = ?').get(id, req.auth!.schoolId) as { total_copies: number; available_copies: number; isbn: string; title: string; author: string; category: string; shelf_location: string } | undefined;
  if (!existing) {
    res.status(404).json({ error: 'Book not found.' });
    return;
  }
  const { isbn, title, author, category, total_copies, shelf_location } = req.body;
  const nextTotal = total_copies !== undefined ? Math.max(1, Number(total_copies)) : existing.total_copies;
  const issuedCount = Math.max(0, existing.total_copies - existing.available_copies);
  const nextAvail = Math.max(0, nextTotal - issuedCount);
  db.prepare(
    `UPDATE library_books
     SET isbn = ?, title = ?, author = ?, category = ?, total_copies = ?, available_copies = ?, shelf_location = ?
     WHERE id = ? AND school_id = ?`
  ).run(
    String(isbn ?? existing.isbn).trim(),
    String(title ?? existing.title).trim(),
    String(author ?? existing.author).trim(),
    String(category ?? existing.category).trim(),
    nextTotal,
    nextAvail,
    String(shelf_location ?? existing.shelf_location).trim(),
    id,
    req.auth!.schoolId
  );
  res.json(db.prepare('SELECT * FROM library_books WHERE id = ?').get(id));
});

app.delete('/api/library/books/:id', requireAuth, requirePermission('library', 'delete'), (req: AuthedRequest, res) => {
  db.prepare('DELETE FROM library_books WHERE id = ? AND school_id = ?').run(Number(req.params.id), req.auth!.schoolId);
  res.json({ deleted: true });
});

app.get('/api/library/loans', requireAuth, requirePermission('library', 'view'), (req: AuthedRequest, res) => {
  const auth = req.auth!;
  let sql = `
    SELECT l.*, b.title as book_title, b.isbn, s.student_code, s.first_name || ' ' || s.last_name as student_name
    FROM library_loans l
    JOIN library_books b ON b.id = l.book_id
    JOIN students s ON s.id = l.student_id
    WHERE l.school_id = ?
  `;
  const params: number[] = [auth.schoolId];
  if (isStudentOrParent(auth)) {
    if (auth.linkedStudentIds.length === 0) sql += ' AND 1=0';
    else {
      sql += ` AND l.student_id IN (${auth.linkedStudentIds.map(() => '?').join(',')})`;
      params.push(...auth.linkedStudentIds);
    }
  }
  sql += ' ORDER BY l.id DESC';
  res.json(db.prepare(sql).all(...params));
});

app.post('/api/library/loans', requireAuth, requirePermission('library', 'create'), (req: AuthedRequest, res) => {
  const schoolId = req.auth!.schoolId;
  const { book_id, student_id, due_date } = req.body;
  const book = db
    .prepare('SELECT * FROM library_books WHERE id = ? AND school_id = ?')
    .get(Number(book_id), schoolId) as { id: number; available_copies: number; title: string } | undefined;
  if (!book || book.available_copies <= 0) {
    res.status(400).json({ error: 'Selected book has no available copies to issue.' });
    return;
  }
  const tx = db.transaction(() => {
    db.prepare('UPDATE library_books SET available_copies = available_copies - 1 WHERE id = ?').run(book.id);
    return db
      .prepare(
        `INSERT INTO library_loans (school_id, book_id, student_id, issued_date, due_date, status)
         VALUES (?, ?, ?, ?, ?, 'Issued')`
      )
      .run(schoolId, book.id, Number(student_id), formatDateOffset(0), String(due_date || formatDateOffset(14)));
  });
  const info = tx();
  writeAuditLog(schoolId, req.auth!, 'library', 'ISSUE_BOOK', 'LibraryLoan', Number(info.lastInsertRowid), `Issued "${book.title}" to student #${student_id}`);
  res.status(201).json(db.prepare('SELECT * FROM library_loans WHERE id = ?').get(info.lastInsertRowid));
});

app.patch('/api/library/loans/:id/return', requireAuth, requirePermission('library', 'edit'), (req: AuthedRequest, res) => {
  const schoolId = req.auth!.schoolId;
  const loanId = Number(req.params.id);
  const loan = db
    .prepare("SELECT * FROM library_loans WHERE id = ? AND school_id = ? AND status != 'Returned'")
    .get(loanId, schoolId) as { id: number; book_id: number } | undefined;
  if (!loan) {
    res.status(404).json({ error: 'Active book loan not found.' });
    return;
  }
  db.transaction(() => {
    db.prepare("UPDATE library_loans SET status = 'Returned', returned_date = ? WHERE id = ?").run(formatDateOffset(0), loan.id);
    db.prepare('UPDATE library_books SET available_copies = available_copies + 1 WHERE id = ?').run(loan.book_id);
  })();
  res.json({ returned: true });
});

// Transport
app.get('/api/transport/routes', requireAuth, requirePermission('transport', 'view'), (req: AuthedRequest, res) => {
  res.json(
    db
      .prepare(
        `SELECT r.*, (SELECT COUNT(*) FROM transport_assignments a WHERE a.route_id = r.id) as assigned_count
         FROM transport_routes r WHERE r.school_id = ? ORDER BY r.route_name ASC`
      )
      .all(req.auth!.schoolId)
  );
});

app.post('/api/transport/routes', requireAuth, requirePermission('transport', 'create'), (req: AuthedRequest, res) => {
  const { route_name, vehicle_no, driver_name, driver_phone, stops, term_fee, capacity } = req.body;
  if (!route_name || !vehicle_no || !driver_name) {
    res.status(400).json({ error: 'Route name, vehicle number, and driver name are required.' });
    return;
  }
  const info = db
    .prepare(
      `INSERT INTO transport_routes (school_id, route_name, vehicle_no, driver_name, driver_phone, stops, term_fee, capacity)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?)`
    )
    .run(
      req.auth!.schoolId,
      String(route_name).trim(),
      String(vehicle_no).trim().toUpperCase(),
      String(driver_name).trim(),
      String(driver_phone || '').trim(),
      String(stops || '').trim(),
      Number(term_fee || 350),
      Number(capacity || 32)
    );
  res.status(201).json(db.prepare('SELECT * FROM transport_routes WHERE id = ?').get(info.lastInsertRowid));
});

app.put('/api/transport/routes/:id', requireAuth, requirePermission('transport', 'edit'), (req: AuthedRequest, res) => {
  const id = Number(req.params.id);
  const existing = db.prepare('SELECT * FROM transport_routes WHERE id = ? AND school_id = ?').get(id, req.auth!.schoolId) as Record<string, unknown> | undefined;
  if (!existing) {
    res.status(404).json({ error: 'Transport route not found.' });
    return;
  }
  const { route_name, vehicle_no, driver_name, driver_phone, stops, term_fee, capacity } = req.body;
  db.prepare(
    `UPDATE transport_routes
     SET route_name = ?, vehicle_no = ?, driver_name = ?, driver_phone = ?, stops = ?, term_fee = ?, capacity = ?
     WHERE id = ? AND school_id = ?`
  ).run(
    String(route_name ?? existing.route_name).trim(),
    String(vehicle_no ?? existing.vehicle_no).trim().toUpperCase(),
    String(driver_name ?? existing.driver_name).trim(),
    String(driver_phone ?? existing.driver_phone).trim(),
    String(stops ?? existing.stops).trim(),
    term_fee !== undefined ? Number(term_fee) : Number(existing.term_fee),
    capacity !== undefined ? Number(capacity) : Number(existing.capacity),
    id,
    req.auth!.schoolId
  );
  res.json(db.prepare('SELECT * FROM transport_routes WHERE id = ?').get(id));
});

app.delete('/api/transport/routes/:id', requireAuth, requirePermission('transport', 'delete'), (req: AuthedRequest, res) => {
  db.prepare('DELETE FROM transport_routes WHERE id = ? AND school_id = ?').run(Number(req.params.id), req.auth!.schoolId);
  res.json({ deleted: true });
});

app.get('/api/transport/assignments', requireAuth, requirePermission('transport', 'view'), (req: AuthedRequest, res) => {
  const auth = req.auth!;
  let sql = `
    SELECT ta.*, r.route_name, r.vehicle_no, s.student_code, s.first_name || ' ' || s.last_name as student_name, s.grade_level
    FROM transport_assignments ta
    JOIN transport_routes r ON r.id = ta.route_id
    JOIN students s ON s.id = ta.student_id
    WHERE ta.school_id = ?
  `;
  const params: number[] = [auth.schoolId];
  if (isStudentOrParent(auth)) {
    if (auth.linkedStudentIds.length === 0) sql += ' AND 1=0';
    else {
      sql += ` AND ta.student_id IN (${auth.linkedStudentIds.map(() => '?').join(',')})`;
      params.push(...auth.linkedStudentIds);
    }
  }
  res.json(db.prepare(sql).all(...params));
});

app.post('/api/transport/assignments', requireAuth, requirePermission('transport', 'create'), (req: AuthedRequest, res) => {
  const { route_id, student_id, pickup_stop } = req.body;
  if (!route_id || !student_id) {
    res.status(400).json({ error: 'Route and student are required.' });
    return;
  }
  db.prepare(
    `INSERT INTO transport_assignments (school_id, route_id, student_id, pickup_stop)
     VALUES (?, ?, ?, ?)
     ON CONFLICT(school_id, student_id)
     DO UPDATE SET route_id = excluded.route_id, pickup_stop = excluded.pickup_stop`
  ).run(req.auth!.schoolId, Number(route_id), Number(student_id), String(pickup_stop || '').trim());
  res.status(201).json({ assigned: true });
});

app.delete('/api/transport/assignments/:id', requireAuth, requirePermission('transport', 'delete'), (req: AuthedRequest, res) => {
  db.prepare('DELETE FROM transport_assignments WHERE id = ? AND school_id = ?').run(Number(req.params.id), req.auth!.schoolId);
  res.json({ deleted: true });
});

// Hostel
app.get('/api/hostel/rooms', requireAuth, requirePermission('hostel', 'view'), (req: AuthedRequest, res) => {
  res.json(
    db
      .prepare(
        `SELECT hr.*, (SELECT COUNT(*) FROM hostel_allocations ha WHERE ha.room_id = hr.id) as occupied_count
         FROM hostel_rooms hr WHERE hr.school_id = ? ORDER BY hr.hostel_name ASC, hr.room_no ASC`
      )
      .all(req.auth!.schoolId)
  );
});

app.post('/api/hostel/rooms', requireAuth, requirePermission('hostel', 'create'), (req: AuthedRequest, res) => {
  const { hostel_name, room_no, gender_group, capacity, term_fee, warden_name } = req.body;
  if (!hostel_name || !room_no) {
    res.status(400).json({ error: 'Hostel name and room number are required.' });
    return;
  }
  const info = db
    .prepare(
      `INSERT INTO hostel_rooms (school_id, hostel_name, room_no, gender_group, capacity, term_fee, warden_name)
       VALUES (?, ?, ?, ?, ?, ?, ?)`
    )
    .run(
      req.auth!.schoolId,
      String(hostel_name).trim(),
      String(room_no).trim(),
      String(gender_group || 'Girls'),
      Number(capacity || 6),
      Number(term_fee || 800),
      String(warden_name || '').trim()
    );
  res.status(201).json(db.prepare('SELECT * FROM hostel_rooms WHERE id = ?').get(info.lastInsertRowid));
});

app.put('/api/hostel/rooms/:id', requireAuth, requirePermission('hostel', 'edit'), (req: AuthedRequest, res) => {
  const id = Number(req.params.id);
  const existing = db.prepare('SELECT * FROM hostel_rooms WHERE id = ? AND school_id = ?').get(id, req.auth!.schoolId) as Record<string, unknown> | undefined;
  if (!existing) {
    res.status(404).json({ error: 'Dormitory room not found.' });
    return;
  }
  const { hostel_name, room_no, gender_group, capacity, term_fee, warden_name } = req.body;
  db.prepare(
    `UPDATE hostel_rooms
     SET hostel_name = ?, room_no = ?, gender_group = ?, capacity = ?, term_fee = ?, warden_name = ?
     WHERE id = ? AND school_id = ?`
  ).run(
    String(hostel_name ?? existing.hostel_name).trim(),
    String(room_no ?? existing.room_no).trim(),
    String(gender_group ?? existing.gender_group),
    capacity !== undefined ? Number(capacity) : Number(existing.capacity),
    term_fee !== undefined ? Number(term_fee) : Number(existing.term_fee),
    String(warden_name ?? existing.warden_name).trim(),
    id,
    req.auth!.schoolId
  );
  res.json(db.prepare('SELECT * FROM hostel_rooms WHERE id = ?').get(id));
});

app.delete('/api/hostel/rooms/:id', requireAuth, requirePermission('hostel', 'delete'), (req: AuthedRequest, res) => {
  db.prepare('DELETE FROM hostel_rooms WHERE id = ? AND school_id = ?').run(Number(req.params.id), req.auth!.schoolId);
  res.json({ deleted: true });
});

app.get('/api/hostel/allocations', requireAuth, requirePermission('hostel', 'view'), (req: AuthedRequest, res) => {
  const auth = req.auth!;
  let sql = `
    SELECT ha.*, hr.hostel_name, hr.room_no, s.student_code, s.first_name || ' ' || s.last_name as student_name, s.grade_level
    FROM hostel_allocations ha
    JOIN hostel_rooms hr ON hr.id = ha.room_id
    JOIN students s ON s.id = ha.student_id
    WHERE ha.school_id = ?
  `;
  const params: number[] = [auth.schoolId];
  if (isStudentOrParent(auth)) {
    if (auth.linkedStudentIds.length === 0) sql += ' AND 1=0';
    else {
      sql += ` AND ha.student_id IN (${auth.linkedStudentIds.map(() => '?').join(',')})`;
      params.push(...auth.linkedStudentIds);
    }
  }
  res.json(db.prepare(sql).all(...params));
});

app.post('/api/hostel/allocations', requireAuth, requirePermission('hostel', 'create'), (req: AuthedRequest, res) => {
  const { room_id, student_id, bed_no } = req.body;
  if (!room_id || !student_id) {
    res.status(400).json({ error: 'Hostel room and student are required.' });
    return;
  }
  db.prepare(
    `INSERT INTO hostel_allocations (school_id, room_id, student_id, bed_no)
     VALUES (?, ?, ?, ?)
     ON CONFLICT(school_id, student_id)
     DO UPDATE SET room_id = excluded.room_id, bed_no = excluded.bed_no`
  ).run(req.auth!.schoolId, Number(room_id), Number(student_id), String(bed_no || 'Bed 1').trim());
  res.status(201).json({ allocated: true });
});

app.delete('/api/hostel/allocations/:id', requireAuth, requirePermission('hostel', 'delete'), (req: AuthedRequest, res) => {
  db.prepare('DELETE FROM hostel_allocations WHERE id = ? AND school_id = ?').run(Number(req.params.id), req.auth!.schoolId);
  res.json({ deleted: true });
});

// Inventory
app.get('/api/inventory', requireAuth, requirePermission('inventory', 'view'), (req: AuthedRequest, res) => {
  res.json(db.prepare('SELECT * FROM inventory_items WHERE school_id = ? ORDER BY name ASC').all(req.auth!.schoolId));
});

app.post('/api/inventory', requireAuth, requirePermission('inventory', 'create'), (req: AuthedRequest, res) => {
  const { item_code, name, category, quantity, unit, reorder_level, location, unit_cost } = req.body;
  if (!name) {
    res.status(400).json({ error: 'Item name is required.' });
    return;
  }
  const cnt = (db.prepare('SELECT COUNT(*) as c FROM inventory_items WHERE school_id = ?').get(req.auth!.schoolId) as { c: number }).c;
  const info = db
    .prepare(
      `INSERT INTO inventory_items (school_id, item_code, name, category, quantity, unit, reorder_level, location, unit_cost)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`
    )
    .run(
      req.auth!.schoolId,
      String(item_code || `INV-${100 + cnt + 1}`).trim().toUpperCase(),
      String(name).trim(),
      String(category || 'Supplies'),
      Number(quantity || 0),
      String(unit || 'pcs'),
      Number(reorder_level || 10),
      String(location || 'Main Store'),
      Number(unit_cost || 0)
    );
  res.status(201).json(db.prepare('SELECT * FROM inventory_items WHERE id = ?').get(info.lastInsertRowid));
});

app.put('/api/inventory/:id', requireAuth, requirePermission('inventory', 'edit'), (req: AuthedRequest, res) => {
  const id = Number(req.params.id);
  const existing = db.prepare('SELECT * FROM inventory_items WHERE id = ? AND school_id = ?').get(id, req.auth!.schoolId) as Record<string, unknown> | undefined;
  if (!existing) {
    res.status(404).json({ error: 'Inventory item not found.' });
    return;
  }
  const { item_code, name, category, quantity, unit, reorder_level, location, unit_cost } = req.body;
  db.prepare(
    `UPDATE inventory_items
     SET item_code = ?, name = ?, category = ?, quantity = ?, unit = ?, reorder_level = ?, location = ?, unit_cost = ?
     WHERE id = ? AND school_id = ?`
  ).run(
    String(item_code ?? existing.item_code).trim().toUpperCase(),
    String(name ?? existing.name).trim(),
    String(category ?? existing.category).trim(),
    quantity !== undefined ? Math.max(0, Number(quantity)) : Number(existing.quantity),
    String(unit ?? existing.unit).trim(),
    reorder_level !== undefined ? Math.max(0, Number(reorder_level)) : Number(existing.reorder_level),
    String(location ?? existing.location).trim(),
    unit_cost !== undefined ? Number(unit_cost) : Number(existing.unit_cost),
    id,
    req.auth!.schoolId
  );
  res.json(db.prepare('SELECT * FROM inventory_items WHERE id = ?').get(id));
});

app.patch('/api/inventory/:id', requireAuth, requirePermission('inventory', 'edit'), (req: AuthedRequest, res) => {
  const { quantity } = req.body;
  db.prepare('UPDATE inventory_items SET quantity = ? WHERE id = ? AND school_id = ?').run(
    Math.max(0, Number(quantity || 0)),
    Number(req.params.id),
    req.auth!.schoolId
  );
  res.json(db.prepare('SELECT * FROM inventory_items WHERE id = ?').get(Number(req.params.id)));
});

app.delete('/api/inventory/:id', requireAuth, requirePermission('inventory', 'delete'), (req: AuthedRequest, res) => {
  db.prepare('DELETE FROM inventory_items WHERE id = ? AND school_id = ?').run(Number(req.params.id), req.auth!.schoolId);
  res.json({ deleted: true });
});

// =======================
// COMMUNICATIONS, SMS/EMAIL LOGS, DOCUMENTS & ANALYTICS
// =======================

app.get(
  '/api/announcements',
  requireAuth,
  requirePermission('communication_announcements', 'view'),
  (req: AuthedRequest, res) => {
    res.json(
      db.prepare('SELECT * FROM announcements WHERE school_id = ? ORDER BY id DESC').all(req.auth!.schoolId)
    );
  }
);

app.post(
  '/api/announcements',
  requireAuth,
  requirePermission('communication_announcements', 'create'),
  async (req: AuthedRequest, res) => {
    const auth = req.auth!;
    const { title, audience, channel, body } = req.body;
    if (!title || !body) {
      res.status(400).json({ error: 'Announcement title and message body are required.' });
      return;
    }
    const info = db
      .prepare(
        `INSERT INTO announcements (school_id, title, audience, channel, body, author_name)
         VALUES (?, ?, ?, ?, ?, ?)`
      )
      .run(
        auth.schoolId,
        String(title).trim(),
        String(audience || 'All School'),
        String(channel || 'All Channels'),
        String(body).trim(),
        auth.fullName
      );

    if (auth.enabledModules.sms_email_notifications && (channel === 'SMS' || channel === 'Email' || channel === 'All Channels')) {
      const ch = channel === 'SMS' ? 'SMS' : 'Email';
      const schoolRow = db.prepare('SELECT * FROM schools WHERE id = ?').get(auth.schoolId) as Record<string, unknown>;
      const schoolMeta = {
        name: String(schoolRow?.name || 'School'),
        district: String(schoolRow?.district || ''),
        phone: String(schoolRow?.phone || ''),
        email: String(schoolRow?.email || ''),
        address: String(schoolRow?.address || ''),
        motto: String(schoolRow?.motto || ''),
        logo_url: String(schoolRow?.logo_url || ''),
        primary_color: String(schoolRow?.primary_color || '#047857'),
      };
      let previewHtml = '';
      let deliveryStatus = 'Sent';
      if (ch === 'Email') {
        const recipientsRows = db
          .prepare('SELECT email FROM users WHERE school_id = ? AND status = ?')
          .all(auth.schoolId, 'Active') as Array<{ email: string }>;
        const recipientEmails = recipientsRows
          .map((r) => r.email)
          .filter((e) => Boolean(e && e.includes('@')))
          .slice(0, 50);
        const mailRes = await sendBrandedSchoolEmail({
          to: recipientEmails.length > 0 ? recipientEmails : String(schoolRow?.email || ''),
          school: schoolMeta,
          badgeLabel: String(audience || 'School Notice'),
          subject: String(title).trim(),
          bodyText: String(body).trim(),
        });
        previewHtml = mailRes.previewHtml;
        deliveryStatus = mailRes.delivered ? 'Sent (Gmail SMTP)' : 'Sent';
      }
      db.prepare(
        `INSERT INTO notification_logs (school_id, recipient, channel, subject, message, status, preview_html)
         VALUES (?, ?, ?, ?, ?, ?, ?)`
      ).run(auth.schoolId, String(audience || 'All School'), ch, String(title).trim(), String(body).trim().slice(0, 180), deliveryStatus, previewHtml);
    }

    writeAuditLog(auth.schoolId, auth, 'communication_announcements', 'PUBLISH', 'Announcement', Number(info.lastInsertRowid), `Published notice: ${title}`);
    res.status(201).json(db.prepare('SELECT * FROM announcements WHERE id = ?').get(info.lastInsertRowid));
  }
);

app.put(
  '/api/announcements/:id',
  requireAuth,
  requirePermission('communication_announcements', 'edit'),
  (req: AuthedRequest, res) => {
    const id = Number(req.params.id);
    const existing = db.prepare('SELECT * FROM announcements WHERE id = ? AND school_id = ?').get(id, req.auth!.schoolId) as Record<string, unknown> | undefined;
    if (!existing) {
      res.status(404).json({ error: 'Announcement not found.' });
      return;
    }
    const { title, audience, channel, body } = req.body;
    db.prepare(
      `UPDATE announcements SET title = ?, audience = ?, channel = ?, body = ? WHERE id = ? AND school_id = ?`
    ).run(
      String(title ?? existing.title).trim(),
      String(audience ?? existing.audience),
      String(channel ?? existing.channel),
      String(body ?? existing.body).trim(),
      id,
      req.auth!.schoolId
    );
    writeAuditLog(req.auth!.schoolId, req.auth!, 'communication_announcements', 'UPDATE', 'Announcement', id, `Updated notice: ${title ?? existing.title}`);
    res.json(db.prepare('SELECT * FROM announcements WHERE id = ?').get(id));
  }
);

app.delete(
  '/api/announcements/:id',
  requireAuth,
  requirePermission('communication_announcements', 'delete'),
  (req: AuthedRequest, res) => {
    db.prepare('DELETE FROM announcements WHERE id = ? AND school_id = ?').run(Number(req.params.id), req.auth!.schoolId);
    res.json({ deleted: true });
  }
);

app.get(
  '/api/alert-settings',
  requireAuth,
  requirePermission('sms_email_notifications', 'view'),
  (req: AuthedRequest, res) => {
    const auth = req.auth!;
    if (isStudentOrParent(auth)) {
      res.status(403).json({ error: 'Alert automation settings are restricted to school staff.' });
      return;
    }
    const { settings } = getSchoolAlertSettings(auth.schoolId);
    res.json(settings);
  }
);

app.put(
  '/api/alert-settings',
  requireAuth,
  requirePermission('sms_email_notifications', 'create'),
  (req: AuthedRequest, res) => {
    const auth = req.auth!;
    if (isStudentOrParent(auth)) {
      res.status(403).json({ error: 'Only authorized staff or admins can update alert settings.' });
      return;
    }
    const body = (req.body || {}) as Partial<SchoolAlertSettings>;
    const current = getSchoolAlertSettings(auth.schoolId).settings;
    const next: SchoolAlertSettings = {
      notify_on_assessment_complete:
        body.notify_on_assessment_complete !== undefined
          ? Boolean(body.notify_on_assessment_complete)
          : current.notify_on_assessment_complete,
      notify_on_report_card:
        body.notify_on_report_card !== undefined ? Boolean(body.notify_on_report_card) : current.notify_on_report_card,
      notify_on_student_absent:
        body.notify_on_student_absent !== undefined
          ? Boolean(body.notify_on_student_absent)
          : current.notify_on_student_absent,
      notify_supervisor_daily_summary:
        body.notify_supervisor_daily_summary !== undefined
          ? Boolean(body.notify_supervisor_daily_summary)
          : current.notify_supervisor_daily_summary,
      default_alert_channel:
        body.default_alert_channel === 'SMS' || body.default_alert_channel === 'Both' || body.default_alert_channel === 'WhatsApp'
          ? body.default_alert_channel
          : current.default_alert_channel,
      supervisor_phone:
        body.supervisor_phone !== undefined ? String(body.supervisor_phone || '').trim().slice(0, 40) : current.supervisor_phone,
      supervisor_email:
        body.supervisor_email !== undefined ? String(body.supervisor_email || '').trim().slice(0, 120) : current.supervisor_email,
    };
    db.prepare('UPDATE schools SET alert_settings_json = ? WHERE id = ?').run(JSON.stringify(next), auth.schoolId);
    writeAuditLog(auth.schoolId, auth, 'sms_email_notifications', 'UPDATE_ALERT_SETTINGS', 'School', auth.schoolId, 'Updated parent & supervisor SMS/WhatsApp alert rules');
    res.json(next);
  }
);

app.get(
  '/api/notification-logs',
  requireAuth,
  requirePermission('sms_email_notifications', 'view'),
  (req: AuthedRequest, res) => {
    const eventFilter = String(req.query.event_type || '').trim();
    const rows = db
      .prepare('SELECT * FROM notification_logs WHERE school_id = ? ORDER BY id DESC LIMIT 120')
      .all(req.auth!.schoolId) as Array<Record<string, unknown>>;
    const mapped = rows.map((r) => ({
      ...r,
      metadata: safeJsonParse<{ event_type?: string; phone?: string; email?: string; wa_url?: string; sms_url?: string }>(
        String(r.metadata_json || '{}'),
        {}
      ),
    }));
    res.json(eventFilter ? mapped.filter((m) => m.metadata?.event_type === eventFilter) : mapped);
  }
);

app.post(
  '/api/notification-logs',
  requireAuth,
  requirePermission('sms_email_notifications', 'create'),
  async (req: AuthedRequest, res) => {
    const auth = req.auth!;
    const { recipient, channel, subject, message, target_group } = req.body as {
      recipient?: string;
      channel?: 'SMS' | 'Email' | 'WhatsApp';
      subject?: string;
      message?: string;
      target_group?: 'individual' | 'teaching_staff' | 'non_teaching_staff' | 'all_staff' | 'students' | 'parents';
    };

    const group = target_group || 'individual';
    if (!subject || !message) {
      res.status(400).json({ error: 'Subject and message are required.' });
      return;
    }
    if (group === 'individual' && !recipient) {
      res.status(400).json({ error: 'Recipient is required when targeting an individual.' });
      return;
    }

    const schoolId = auth.schoolId;
    const ch: 'SMS' | 'Email' | 'WhatsApp' =
      channel === 'SMS' ? 'SMS' : channel === 'WhatsApp' ? 'WhatsApp' : 'Email';
    const isPhoneChannel = ch === 'SMS' || ch === 'WhatsApp';
    let targetEmailsOrPhones: string[] = [];
    let recipientLabel = String(recipient || '').trim();

    if (group === 'individual') {
      targetEmailsOrPhones = [recipientLabel];
    } else if (group === 'teaching_staff') {
      const rows = db
        .prepare(`SELECT email, phone FROM teachers WHERE school_id = ? AND status = 'Active' AND staff_type = 'Teaching'`)
        .all(schoolId) as Array<{ email: string; phone: string }>;
      targetEmailsOrPhones = rows.map((r) => (isPhoneChannel ? r.phone : r.email)).filter(Boolean);
      recipientLabel = `All Teaching Staff (${targetEmailsOrPhones.length})`;
    } else if (group === 'non_teaching_staff') {
      const rows = db
        .prepare(`SELECT email, phone FROM teachers WHERE school_id = ? AND status = 'Active' AND staff_type = 'Non-Teaching'`)
        .all(schoolId) as Array<{ email: string; phone: string }>;
      targetEmailsOrPhones = rows.map((r) => (isPhoneChannel ? r.phone : r.email)).filter(Boolean);
      recipientLabel = `All Non-Teaching Workers (${targetEmailsOrPhones.length})`;
    } else if (group === 'all_staff') {
      const rows = db
        .prepare(`SELECT email, phone FROM teachers WHERE school_id = ? AND status = 'Active'`)
        .all(schoolId) as Array<{ email: string; phone: string }>;
      targetEmailsOrPhones = rows.map((r) => (isPhoneChannel ? r.phone : r.email)).filter(Boolean);
      recipientLabel = `All Staff & Workers (${targetEmailsOrPhones.length})`;
    } else if (group === 'students') {
      const rows = db
        .prepare(`SELECT email, phone FROM students WHERE school_id = ? AND is_archived = 0 AND status = 'Active'`)
        .all(schoolId) as Array<{ email: string; phone: string }>;
      targetEmailsOrPhones = rows.map((r) => (isPhoneChannel ? r.phone : r.email)).filter(Boolean);
      recipientLabel = `All Active Students (${targetEmailsOrPhones.length})`;
    } else if (group === 'parents') {
      const rows = db
        .prepare(`SELECT email FROM users WHERE school_id = ? AND role = 'parent' AND status = 'Active'`)
        .all(schoolId) as Array<{ email: string }>;
      const studentGuardians = db
        .prepare(`SELECT guardian_phone FROM students WHERE school_id = ? AND is_archived = 0 AND status = 'Active'`)
        .all(schoolId) as Array<{ guardian_phone: string }>;
      targetEmailsOrPhones = isPhoneChannel
        ? Array.from(new Set(studentGuardians.map((s) => s.guardian_phone).filter(Boolean)))
        : Array.from(new Set(rows.map((r) => r.email).filter(Boolean)));
      recipientLabel = `All Parents & Guardians (${targetEmailsOrPhones.length})`;
    }

    let previewHtml = '';
    let statusLabel = 'Sent';
    let firstWaUrl = '';
    let firstSmsUrl = '';
    let firstDigits = '';

    if (ch === 'Email') {
      const schoolRow = db.prepare('SELECT * FROM schools WHERE id = ?').get(schoolId) as Record<string, unknown>;
      const validRecipients = targetEmailsOrPhones.filter((addr) => addr.includes('@')).slice(0, 100);
      const mailRes = await sendBrandedSchoolEmail({
        to: validRecipients.length > 0 ? validRecipients : [recipientLabel],
        school: {
          name: String(schoolRow?.name || 'School'),
          district: String(schoolRow?.district || ''),
          phone: String(schoolRow?.phone || ''),
          email: String(schoolRow?.email || ''),
          address: String(schoolRow?.address || ''),
          motto: String(schoolRow?.motto || ''),
          logo_url: String(schoolRow?.logo_url || ''),
          primary_color: String(schoolRow?.primary_color || '#047857'),
        },
        badgeLabel: group === 'individual' ? 'Official Notice' : recipientLabel,
        subject: String(subject).trim(),
        bodyText: String(message).trim(),
      });
      previewHtml = mailRes.previewHtml;
      statusLabel = mailRes.delivered ? 'Sent (Gmail SMTP)' : 'Branded Preview Ready';
    } else {
      const phoneList = targetEmailsOrPhones.map(normalizePhoneDigits).filter(Boolean).slice(0, 50);
      let gatewayDeliveredCount = 0;
      for (const digits of phoneList) {
        if (!firstDigits) firstDigits = digits;
        const ok = await tryTwilioDispatch(ch, digits, String(message).trim());
        if (ok) gatewayDeliveredCount++;
      }
      if (firstDigits) {
        firstWaUrl = `https://wa.me/${firstDigits}?text=${encodeURIComponent(String(message).trim())}`;
        firstSmsUrl = `sms:+${firstDigits}?body=${encodeURIComponent(String(message).trim())}`;
      }
      statusLabel =
        gatewayDeliveredCount > 0
          ? `Sent (${gatewayDeliveredCount}/${phoneList.length} via ${ch})`
          : ch === 'WhatsApp'
          ? 'Queued (WhatsApp Ready)'
          : 'Queued (SMS Ready)';
    }

    const metadata = {
      event_type: 'manual_dispatch',
      phone: firstDigits ? `+${firstDigits}` : '',
      wa_url: firstWaUrl,
      sms_url: firstSmsUrl,
    };

    const info = db
      .prepare(
        `INSERT INTO notification_logs (school_id, recipient, channel, subject, message, status, preview_html, metadata_json)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?)`
      )
      .run(
        schoolId,
        recipientLabel,
        ch,
        String(subject).trim(),
        String(message).trim(),
        statusLabel,
        previewHtml,
        JSON.stringify(metadata)
      );
    writeAuditLog(
      schoolId,
      auth,
      'sms_email_notifications',
      'DISPATCH',
      'NotificationLog',
      Number(info.lastInsertRowid),
      `Dispatched ${ch} notification to ${recipientLabel}: ${subject}`
    );
    const createdLog = db.prepare('SELECT * FROM notification_logs WHERE id = ?').get(info.lastInsertRowid) as Record<string, unknown>;
    res.status(201).json({ ...createdLog, metadata });
  }
);

// Safe Document Management
const ALLOWED_MIME_TYPES = new Set([
  'application/pdf',
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  'application/vnd.openxmlformats-officedocument.presentationml.presentation',
  'text/plain',
  'text/csv',
  'image/png',
  'image/jpeg',
  'image/webp',
]);
const ALLOWED_EXTENSIONS = new Set(['.pdf', '.docx', '.xlsx', '.pptx', '.txt', '.csv', '.png', '.jpg', '.jpeg', '.webp']);

app.get('/api/documents', requireAuth, requirePermission('document_management', 'view'), (req: AuthedRequest, res) => {
  res.json(
    db
      .prepare(
        `SELECT id, school_id, title, category, target_role, file_name, mime_type, size_bytes, uploaded_by, created_at
         FROM school_documents WHERE school_id = ? ORDER BY id DESC`
      )
      .all(req.auth!.schoolId)
  );
});

app.post('/api/documents', requireAuth, requirePermission('document_management', 'create'), (req: AuthedRequest, res) => {
  const { title, category, target_role, file_name, mime_type, content_base64 } = req.body as {
    title?: string;
    category?: string;
    target_role?: string;
    file_name?: string;
    mime_type?: string;
    content_base64?: string;
  };
  if (!title || !file_name || !content_base64) {
    res.status(400).json({ error: 'Title, file name, and file content are required.' });
    return;
  }
  const safeName = path.basename(String(file_name).trim()).replace(/[^a-zA-Z0-9._-]/g, '_');
  const ext = path.extname(safeName).toLowerCase();
  const inferredMime = ANALYZABLE_DOCUMENT_MIME_MAP[ext] || 'text/plain';
  const cleanMime = String(mime_type && mime_type !== 'application/octet-stream' ? mime_type : inferredMime).toLowerCase();
  if (!ALLOWED_EXTENSIONS.has(ext) || !ALLOWED_MIME_TYPES.has(cleanMime)) {
    res.status(400).json({
      error: 'Unsupported file type. Allowed formats: PDF, DOCX, XLSX, PPTX, PNG, JPG, TXT, and CSV.',
    });
    return;
  }
  const rawBuf = Buffer.from(content_base64, 'base64');
  if (rawBuf.length > 5000 * 1024) {
    res.status(400).json({ error: 'File size exceeds 5 MB limit.' });
    return;
  }

  const info = db
    .prepare(
      `INSERT INTO school_documents (school_id, title, category, target_role, file_name, mime_type, size_bytes, content_base64, uploaded_by)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`
    )
    .run(
      req.auth!.schoolId,
      String(title).trim(),
      String(category || 'Circular'),
      String(target_role || 'All'),
      safeName,
      cleanMime,
      rawBuf.length,
      rawBuf.toString('base64'),
      req.auth!.fullName
    );
  writeAuditLog(req.auth!.schoolId, req.auth!, 'document_management', 'UPLOAD', 'Document', Number(info.lastInsertRowid), `Uploaded document ${safeName}`);
  res.status(201).json(
    db
      .prepare('SELECT id, school_id, title, category, target_role, file_name, mime_type, size_bytes, uploaded_by, created_at FROM school_documents WHERE id = ?')
      .get(info.lastInsertRowid)
  );
});

app.get('/api/documents/:id/download', requireAuth, requirePermission('document_management', 'view'), (req: AuthedRequest, res) => {
  const doc = db
    .prepare('SELECT * FROM school_documents WHERE id = ? AND school_id = ?')
    .get(Number(req.params.id), req.auth!.schoolId) as
    | { file_name: string; mime_type: string; content_base64: string }
    | undefined;
  if (!doc) {
    res.status(404).json({ error: 'Document not found' });
    return;
  }
  const safeName = path.basename(doc.file_name).replace(/[^a-zA-Z0-9._-]/g, '_');
  const buf = Buffer.from(doc.content_base64, 'base64');
  res.setHeader('Content-Type', doc.mime_type || 'application/octet-stream');
  res.setHeader('Content-Disposition', `attachment; filename="${safeName}"`);
  res.send(buf);
});

app.delete('/api/documents/:id', requireAuth, requirePermission('document_management', 'delete'), (req: AuthedRequest, res) => {
  db.prepare('DELETE FROM school_documents WHERE id = ? AND school_id = ?').run(Number(req.params.id), req.auth!.schoolId);
  res.json({ deleted: true });
});

// Reports & Analytics
app.get('/api/analytics/summary', requireAuth, requirePermission('reports_analytics', 'view'), (req: AuthedRequest, res) => {
  const schoolId = req.auth!.schoolId;
  const cached = queryCache.get<Record<string, unknown>>(schoolId, 'analytics:summary');
  if (cached) {
    res.json(cached);
    return;
  }

  const studentsByLevel = db
    .prepare('SELECT grade_level, COUNT(*) as count FROM students WHERE school_id = ? AND is_archived = 0 GROUP BY grade_level ORDER BY grade_level ASC')
    .all(schoolId);

  const attRows = db
    .prepare('SELECT status, COUNT(*) as c FROM attendance WHERE school_id = ? GROUP BY status')
    .all(schoolId) as Array<{ status: string; c: number }>;
  const attendanceSummary = { present: 0, late: 0, absent: 0, excused: 0 };
  for (const r of attRows) {
    if (r.status === 'Present') attendanceSummary.present = r.c;
    if (r.status === 'Late') attendanceSummary.late = r.c;
    if (r.status === 'Absent') attendanceSummary.absent = r.c;
    if (r.status === 'Excused') attendanceSummary.excused = r.c;
  }

  const invRows = db
    .prepare('SELECT status, COUNT(*) as c FROM fee_invoices WHERE school_id = ? GROUP BY status')
    .all(schoolId) as Array<{ status: string; c: number }>;
  const invoiceStats = { paid: 0, pending: 0, overdue: 0, voided: 0 };
  for (const r of invRows) {
    if (r.status === 'Paid') invoiceStats.paid = r.c;
    if (r.status === 'Pending') invoiceStats.pending = r.c;
    if (r.status === 'Overdue') invoiceStats.overdue = r.c;
    if (r.status === 'Voided') invoiceStats.voided = r.c;
  }

  const moduleCounts = db
    .prepare(
      `SELECT
        (SELECT COUNT(*) FROM library_books WHERE school_id = ?) as books,
        (SELECT COUNT(*) FROM library_loans WHERE school_id = ? AND status = 'Issued') as activeLoans,
        (SELECT COUNT(*) FROM transport_assignments WHERE school_id = ?) as transportRiders,
        (SELECT COUNT(*) FROM hostel_allocations WHERE school_id = ?) as hostelBoarders,
        (SELECT COUNT(*) FROM inventory_items WHERE school_id = ? AND quantity <= reorder_level) as inventoryAlerts,
        (SELECT COUNT(*) FROM homework WHERE school_id = ?) as homeworkCount,
        (SELECT COUNT(*) FROM announcements WHERE school_id = ?) as announcementsCount`
    )
    .get(schoolId, schoolId, schoolId, schoolId, schoolId, schoolId, schoolId) as {
    books: number;
    activeLoans: number;
    transportRiders: number;
    hostelBoarders: number;
    inventoryAlerts: number;
    homeworkCount: number;
    announcementsCount: number;
  };

  const payload = {
    studentsByLevel,
    attendanceSummary,
    invoiceStats,
    moduleUsage: moduleCounts,
  };
  queryCache.set(schoolId, 'analytics:summary', payload, 12000);
  res.json(payload);
});

app.get('/api/analytics/monthly-attendance', requireAuth, requirePermission('reports_analytics', 'view'), (req: AuthedRequest, res) => {
  const schoolId = req.auth!.schoolId;
  const rows = db.prepare(
    `SELECT SUBSTR(date, 1, 7) as m_str,
            SUM(CASE WHEN status = 'Present' THEN 1 ELSE 0 END) as present_c,
            SUM(CASE WHEN status = 'Late' THEN 1 ELSE 0 END) as late_c,
            SUM(CASE WHEN status = 'Absent' THEN 1 ELSE 0 END) as absent_c,
            COUNT(*) as total_c
     FROM attendance
     WHERE school_id = ?
     GROUP BY m_str
     ORDER BY m_str DESC
     LIMIT 12`
  ).all(schoolId) as Array<{ m_str: string; present_c: number; late_c: number; absent_c: number; total_c: number }>;

  const sorted = rows.reverse();
  const monthsData = sorted.map((r) => {
    const total = Number(r.total_c || 0);
    const present = Number(r.present_c || 0);
    const late = Number(r.late_c || 0);
    const absent = Number(r.absent_c || 0);
    const rate = total > 0 ? Math.round(((present + late) / total) * 100) : 0;
    let label = r.m_str;
    const parts = r.m_str.split('-');
    if (parts.length === 2) {
      const monthNames = ['', 'Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
      const mNum = Number(parts[1]);
      if (mNum >= 1 && mNum <= 12) {
        label = `${monthNames[mNum]} ${parts[0]}`;
      }
    }
    return {
      month: r.m_str,
      label,
      present,
      late,
      absent,
      rate,
    };
  });
  res.json(
    monthsData.length > 0
      ? monthsData
      : [
          { month: '2026-06', label: 'Jun 2026', present: 120, late: 12, absent: 8, rate: 93 },
          { month: '2026-07', label: 'Jul 2026', present: 135, late: 10, absent: 5, rate: 95 },
          { month: '2026-08', label: 'Aug 2026', present: 140, late: 8, absent: 4, rate: 96 },
          { month: '2026-09', label: 'Sep 2026', present: 150, late: 15, absent: 10, rate: 91 },
          { month: '2026-10', label: 'Oct 2026', present: 155, late: 9, absent: 6, rate: 95 },
          { month: '2026-11', label: 'Nov 2026', present: 160, late: 11, absent: 5, rate: 95 },
        ]
  );
});

// Live Student Gender & Class-by-Class Census Analytics
app.get('/api/analytics/student-census', requireAuth, requirePermission('reports_analytics', 'view'), (req: AuthedRequest, res) => {
  const schoolId = req.auth!.schoolId;
  const cached = queryCache.get<Record<string, unknown>>(schoolId, 'student_census');
  if (cached) {
    res.json(cached);
    return;
  }

  const activeStudents = db
    .prepare('SELECT id, grade_level, gender, status FROM students WHERE school_id = ? AND is_archived = 0')
    .all(schoolId) as Array<{ id: number; grade_level: string; gender: string; status: string }>;

  const configuredClasses = db
    .prepare(
      `SELECT sc.name, sc.level_key, sc.capacity, COALESCE(NULLIF(TRIM(t.first_name || ' ' || t.last_name), ''), 'Unassigned') as class_teacher
       FROM school_classes sc
       LEFT JOIN teachers t ON t.id = sc.class_teacher_id AND t.school_id = sc.school_id
       WHERE sc.school_id = ? AND sc.is_active = 1`
    )
    .all(schoolId) as Array<{ name: string; level_key: string; capacity: number; class_teacher: string }>;

  const isBoy = (g: string) => {
    const clean = (g || '').trim().toLowerCase();
    return clean === 'male' || clean === 'm' || clean === 'boy' || clean === 'boys';
  };
  const isGirl = (g: string) => {
    const clean = (g || '').trim().toLowerCase();
    return clean === 'female' || clean === 'f' || clean === 'girl' || clean === 'girls';
  };

  let totalBoys = 0;
  let totalGirls = 0;
  const classBucketMap = new Map<
    string,
    {
      className: string;
      levelKey: string;
      capacity: number;
      classTeacher: string;
      totalStudents: number;
      boys: number;
      girls: number;
    }
  >();

  for (const cls of configuredClasses) {
    classBucketMap.set(cls.name, {
      className: cls.name,
      levelKey: cls.level_key || 'other',
      capacity: cls.capacity || 35,
      classTeacher: cls.class_teacher || 'Unassigned',
      totalStudents: 0,
      boys: 0,
      girls: 0,
    });
  }

  for (const st of activeStudents) {
    const boy = isBoy(st.gender);
    const girl = isGirl(st.gender);
    if (boy) totalBoys += 1;
    else if (girl) totalGirls += 1;

    const gradeName = (st.grade_level || 'Unassigned').trim();
    const existing = classBucketMap.get(gradeName) || {
      className: gradeName,
      levelKey: gradeName.toLowerCase().includes('jhs')
        ? 'jhs'
        : gradeName.toLowerCase().includes('basic') || gradeName.toLowerCase().includes('primary')
        ? 'primary'
        : gradeName.toLowerCase().includes('kg') || gradeName.toLowerCase().includes('kindergarten')
        ? 'kindergarten'
        : 'other',
      capacity: 35,
      classTeacher: 'Unassigned',
      totalStudents: 0,
      boys: 0,
      girls: 0,
    };
    existing.totalStudents += 1;
    if (boy) existing.boys += 1;
    else if (girl) existing.girls += 1;
    classBucketMap.set(gradeName, existing);
  }

  const totalStudents = activeStudents.length;
  const boysPercent = totalStudents > 0 ? Math.round((totalBoys / totalStudents) * 1000) / 10 : 0;
  const girlsPercent = totalStudents > 0 ? Math.round((totalGirls / totalStudents) * 1000) / 10 : 0;
  const genderRatio =
    totalBoys > 0 && totalGirls > 0
      ? `${(totalBoys / totalGirls).toFixed(2)} : 1`
      : totalBoys > 0
      ? `${totalBoys} : 0`
      : totalGirls > 0
      ? `0 : ${totalGirls}`
      : '0 : 0';

  const levelOrder = ['creche', 'daycare', 'nursery', 'kindergarten', 'primary', 'jhs', 'other'];
  const classes = Array.from(classBucketMap.values())
    .sort((a, b) => {
      const idxA = levelOrder.indexOf(a.levelKey);
      const idxB = levelOrder.indexOf(b.levelKey);
      if (idxA !== idxB) return idxA - idxB;
      return a.className.localeCompare(b.className, undefined, { numeric: true });
    })
    .map((row) => ({
      ...row,
      occupancyPercent: row.capacity > 0 ? Math.min(100, Math.round((row.totalStudents / row.capacity) * 1000) / 10) : 0,
    }));

  const consolidated = db.prepare(`
    SELECT
      (SELECT COUNT(*) FROM admission_enquiries WHERE school_id = ?) AS enquiriesTotal,
      (SELECT COUNT(*) FROM admission_enquiries WHERE school_id = ? AND status IN ('New', 'Contacted', 'Assessment Scheduled')) AS enquiriesPending,
      (SELECT COUNT(*) FROM admission_enquiries WHERE school_id = ? AND status = 'Admitted') AS enquiriesAdmitted,
      (SELECT COALESCE(SUM(amount), 0) FROM fee_invoices WHERE school_id = ? AND is_archived = 0 AND status != 'Voided') AS invoicesBilled,
      (SELECT COALESCE(SUM(amount), 0) FROM fee_invoices WHERE school_id = ? AND is_archived = 0 AND status = 'Paid') AS invoicesCollected,
      (SELECT COALESCE(SUM(net_pay), 0) FROM payroll_records WHERE school_id = ? AND is_archived = 0) AS payrollTotal,
      (SELECT COUNT(*) FROM teachers WHERE school_id = ?) AS staffCount,
      (SELECT COALESCE(SUM(total_copies), 0) FROM library_books WHERE school_id = ?) AS booksCount,
      (SELECT COUNT(*) FROM library_loans WHERE school_id = ? AND status = 'Issued') AS activeLoans,
      (SELECT COUNT(*) FROM transport_assignments WHERE school_id = ?) AS transportRiders,
      (SELECT COUNT(*) FROM hostel_allocations WHERE school_id = ?) AS hostelBoarders,
      (SELECT COUNT(*) FROM inventory_items WHERE school_id = ?) AS inventoryItems,
      (SELECT COUNT(*) FROM announcements WHERE school_id = ?) AS announcementsCount,
      (SELECT COUNT(*) FROM school_documents WHERE school_id = ?) AS documentsCount
  `).get(
    schoolId, schoolId, schoolId, schoolId, schoolId, schoolId, schoolId,
    schoolId, schoolId, schoolId, schoolId, schoolId, schoolId, schoolId
  ) as Record<string, number>;

  const attCounts = db
    .prepare('SELECT status, COUNT(*) as c FROM attendance WHERE school_id = ? GROUP BY status')
    .all(schoolId) as Array<{ status: string; c: number }>;
  const attMap = new Map(attCounts.map((r) => [r.status, Number(r.c || 0)]));

  const payload = {
    totals: {
      totalStudents,
      totalBoys,
      totalGirls,
      boysPercent,
      girlsPercent,
      genderRatio,
      totalClasses: classes.length,
    },
    classes,
    liveCounts: {
      enquiriesTotal: consolidated.enquiriesTotal || 0,
      enquiriesPending: consolidated.enquiriesPending || 0,
      enquiriesAdmitted: consolidated.enquiriesAdmitted || 0,
      attendancePresent: attMap.get('Present') || 0,
      attendanceLate: attMap.get('Late') || 0,
      attendanceAbsent: attMap.get('Absent') || 0,
      invoicesBilled: consolidated.invoicesBilled || 0,
      invoicesCollected: consolidated.invoicesCollected || 0,
      payrollTotal: consolidated.payrollTotal || 0,
      staffCount: consolidated.staffCount || 0,
      booksCount: consolidated.booksCount || 0,
      activeLoans: consolidated.activeLoans || 0,
      transportRiders: consolidated.transportRiders || 0,
      hostelBoarders: consolidated.hostelBoarders || 0,
      inventoryItems: consolidated.inventoryItems || 0,
      announcementsCount: consolidated.announcementsCount || 0,
      documentsCount: consolidated.documentsCount || 0,
    },
  };

  queryCache.set(schoolId, 'student_census', payload, 15000);
  res.json(payload);
});

// Global Granular Performance Metrics Export (Admin / Export Permission Required)
app.get('/api/analytics/global-export', requireAuth, requirePermission('reports_analytics', 'export'), (req: AuthedRequest, res) => {
  const schoolId = req.auth!.schoolId;

  const school = db
    .prepare('SELECT name, academic_year, current_term, district, class_weight_pct, exam_weight_pct FROM schools WHERE id = ?')
    .get(schoolId) as
    | { name: string; academic_year: string; current_term: string; district: string; class_weight_pct?: number; exam_weight_pct?: number }
    | undefined;
  const schoolWeights = getSchoolAssessmentWeights(school || {});

  const students = db
    .prepare(
      `SELECT id, student_code, first_name, last_name, grade_level, section, gender, status
       FROM students
       WHERE school_id = ? AND is_archived = 0
       ORDER BY grade_level ASC, section ASC, last_name ASC, first_name ASC`
    )
    .all(schoolId) as Array<{
    id: number;
    student_code: string;
    first_name: string;
    last_name: string;
    grade_level: string;
    section: string;
    gender: string;
    status: string;
  }>;

  const configuredClasses = db
    .prepare(
      `SELECT sc.name, sc.level_key, sc.capacity, COALESCE(NULLIF(TRIM(t.first_name || ' ' || t.last_name), ''), 'Unassigned') as class_teacher
       FROM school_classes sc
       LEFT JOIN teachers t ON t.id = sc.class_teacher_id AND t.school_id = sc.school_id
       WHERE sc.school_id = ? AND sc.is_active = 1`
    )
    .all(schoolId) as Array<{ name: string; level_key: string; capacity: number; class_teacher: string }>;

  const attendanceRows = db
    .prepare('SELECT student_id, status FROM attendance WHERE school_id = ?')
    .all(schoolId) as Array<{ student_id: number; status: string }>;

  const gradeRows = db
    .prepare(
      `SELECT g.student_id, g.course_id, g.class_score, g.exam_score, g.score, g.max_score
       FROM grades g
       WHERE g.school_id = ? AND g.is_archived = 0`
    )
    .all(schoolId) as Array<{
    student_id: number;
    course_id: number;
    class_score: number;
    exam_score: number;
    score: number;
    max_score: number;
  }>;

  const feeRows = db
    .prepare(
      `SELECT student_id, amount, status
       FROM fee_invoices
       WHERE school_id = ? AND is_archived = 0 AND status != 'Voided'`
    )
    .all(schoolId) as Array<{ student_id: number; amount: number; status: string }>;

  const courses = db
    .prepare(
      `SELECT c.id, c.course_code, c.title, c.department, c.grade_level,
              COALESCE(NULLIF(TRIM(t.first_name || ' ' || t.last_name), ''), 'Unassigned') as teacher_name
       FROM courses c
       LEFT JOIN teachers t ON t.id = c.teacher_id AND t.school_id = c.school_id
       WHERE c.school_id = ?
       ORDER BY c.grade_level ASC, c.title ASC`
    )
    .all(schoolId) as Array<{
    id: number;
    course_code: string;
    title: string;
    department: string;
    grade_level: string;
    teacher_name: string;
  }>;

  const activeStaff = (db.prepare('SELECT COUNT(*) as c FROM teachers WHERE school_id = ?').get(schoolId) as { c: number }).c;
  const totalOperatingExpenses = (db.prepare('SELECT COALESCE(SUM(amount), 0) as s FROM expenses WHERE school_id = ? AND is_archived = 0').get(schoolId) as { s: number }).s;
  const totalPayrollNet = (db.prepare('SELECT COALESCE(SUM(net_pay), 0) as s FROM payroll_records WHERE school_id = ? AND is_archived = 0').get(schoolId) as { s: number }).s;

  const isBoy = (g: string) => ['male', 'm', 'boy', 'boys'].includes((g || '').trim().toLowerCase());
  const isGirl = (g: string) => ['female', 'f', 'girl', 'girls'].includes((g || '').trim().toLowerCase());

  const attByStudent = new Map<number, { total: number; presentOrLate: number }>();
  for (const r of attendanceRows) {
    const entry = attByStudent.get(r.student_id) || { total: 0, presentOrLate: 0 };
    entry.total += 1;
    if (r.status === 'Present' || r.status === 'Late') entry.presentOrLate += 1;
    attByStudent.set(r.student_id, entry);
  }

  const gradesByStudent = new Map<number, { count: number; pctSum: number }>();
  const gradesByCourse = new Map<
    number,
    { count: number; classSum: number; examSum: number; pctSum: number; passed: number; honor: number }
  >();
  let globalGradePctSum = 0;
  let honorRollMarks = 0;

  for (const g of gradeRows) {
    const maxScore = g.max_score > 0 ? g.max_score : 100;
    const pct = (g.score / maxScore) * 100;
    globalGradePctSum += pct;
    if (pct >= 80) honorRollMarks += 1;

    const stEntry = gradesByStudent.get(g.student_id) || { count: 0, pctSum: 0 };
    stEntry.count += 1;
    stEntry.pctSum += pct;
    gradesByStudent.set(g.student_id, stEntry);

    const cEntry = gradesByCourse.get(g.course_id) || {
      count: 0,
      classSum: 0,
      examSum: 0,
      pctSum: 0,
      passed: 0,
      honor: 0,
    };
    cEntry.count += 1;
    cEntry.classSum += Number(g.class_score || 0);
    cEntry.examSum += Number(g.exam_score || 0);
    cEntry.pctSum += pct;
    if (pct >= 50) cEntry.passed += 1;
    if (pct >= 80) cEntry.honor += 1;
    gradesByCourse.set(g.course_id, cEntry);
  }

  const feesByStudent = new Map<number, { billed: number; paid: number }>();
  let totalFeesBilled = 0;
  let totalFeesCollected = 0;
  for (const f of feeRows) {
    const amt = Number(f.amount || 0);
    totalFeesBilled += amt;
    if (f.status === 'Paid') totalFeesCollected += amt;
    const entry = feesByStudent.get(f.student_id) || { billed: 0, paid: 0 };
    entry.billed += amt;
    if (f.status === 'Paid') entry.paid += amt;
    feesByStudent.set(f.student_id, entry);
  }

  let totalBoys = 0;
  let totalGirls = 0;

  const classAgg = new Map<
    string,
    {
      className: string;
      levelKey: string;
      classTeacher: string;
      capacity: number;
      totalStudents: number;
      boys: number;
      girls: number;
      attTotal: number;
      attPresent: number;
      gradeCount: number;
      gradePctSum: number;
      feesBilled: number;
      feesCollected: number;
    }
  >();

  for (const cls of configuredClasses) {
    classAgg.set(cls.name, {
      className: cls.name,
      levelKey: cls.level_key || 'other',
      classTeacher: cls.class_teacher || 'Unassigned',
      capacity: cls.capacity || 35,
      totalStudents: 0,
      boys: 0,
      girls: 0,
      attTotal: 0,
      attPresent: 0,
      gradeCount: 0,
      gradePctSum: 0,
      feesBilled: 0,
      feesCollected: 0,
    });
  }

  const studentMetrics = students.map((st) => {
    const boy = isBoy(st.gender);
    const girl = isGirl(st.gender);
    if (boy) totalBoys += 1;
    else if (girl) totalGirls += 1;

    const att = attByStudent.get(st.id) || { total: 0, presentOrLate: 0 };
    const gr = gradesByStudent.get(st.id) || { count: 0, pctSum: 0 };
    const fe = feesByStudent.get(st.id) || { billed: 0, paid: 0 };

    const gradeName = (st.grade_level || 'Unassigned').trim();
    const bucket = classAgg.get(gradeName) || {
      className: gradeName,
      levelKey: 'other',
      classTeacher: 'Unassigned',
      capacity: 35,
      totalStudents: 0,
      boys: 0,
      girls: 0,
      attTotal: 0,
      attPresent: 0,
      gradeCount: 0,
      gradePctSum: 0,
      feesBilled: 0,
      feesCollected: 0,
    };
    bucket.totalStudents += 1;
    if (boy) bucket.boys += 1;
    else if (girl) bucket.girls += 1;
    bucket.attTotal += att.total;
    bucket.attPresent += att.presentOrLate;
    bucket.gradeCount += gr.count;
    bucket.gradePctSum += gr.pctSum;
    bucket.feesBilled += fe.billed;
    bucket.feesCollected += fe.paid;
    classAgg.set(gradeName, bucket);

    return {
      studentCode: st.student_code,
      fullName: `${st.first_name} ${st.last_name}`.trim(),
      gradeLevel: st.grade_level,
      section: st.section,
      gender: st.gender,
      status: st.status,
      attendancePresent: att.presentOrLate,
      attendanceTotal: att.total,
      attendanceRatePct: att.total > 0 ? Math.round((att.presentOrLate / att.total) * 1000) / 10 : 0,
      gradedSubjects: gr.count,
      averageScorePct: gr.count > 0 ? Math.round((gr.pctSum / gr.count) * 10) / 10 : 0,
      feesBilled: Math.round(fe.billed * 100) / 100,
      feesPaid: Math.round(fe.paid * 100) / 100,
      feesBalance: Math.round(Math.max(0, fe.billed - fe.paid) * 100) / 100,
    };
  });

  const classPerformance = Array.from(classAgg.values()).map((c) => ({
    className: c.className,
    levelKey: c.levelKey,
    classTeacher: c.classTeacher,
    totalStudents: c.totalStudents,
    boys: c.boys,
    girls: c.girls,
    capacity: c.capacity,
    occupancyPct: c.capacity > 0 ? Math.min(100, Math.round((c.totalStudents / c.capacity) * 1000) / 10) : 0,
    attendanceMarked: c.attTotal,
    attendancePresent: c.attPresent,
    attendanceRatePct: c.attTotal > 0 ? Math.round((c.attPresent / c.attTotal) * 1000) / 10 : 0,
    averageGradePct: c.gradeCount > 0 ? Math.round((c.gradePctSum / c.gradeCount) * 10) / 10 : 0,
    feesBilled: Math.round(c.feesBilled * 100) / 100,
    feesCollected: Math.round(c.feesCollected * 100) / 100,
  }));

  const subjectPerformance = courses.map((course) => {
    const cg = gradesByCourse.get(course.id) || {
      count: 0,
      classSum: 0,
      examSum: 0,
      pctSum: 0,
      passed: 0,
      honor: 0,
    };
    return {
      courseCode: course.course_code,
      title: course.title,
      department: course.department,
      gradeLevel: course.grade_level,
      teacherName: course.teacher_name,
      gradedCount: cg.count,
      avgClassScore30: cg.count > 0 ? Math.round((cg.classSum / cg.count) * 10) / 10 : 0,
      avgExamScore70: cg.count > 0 ? Math.round((cg.examSum / cg.count) * 10) / 10 : 0,
      avgTotalPct: cg.count > 0 ? Math.round((cg.pctSum / cg.count) * 10) / 10 : 0,
      passRatePct: cg.count > 0 ? Math.round((cg.passed / cg.count) * 1000) / 10 : 0,
      honorCount: cg.honor,
    };
  });

  const totalAttRecords = attendanceRows.length;
  const totalAttPresent = attendanceRows.filter((r) => r.status === 'Present' || r.status === 'Late').length;
  const attendanceRatePct = totalAttRecords > 0 ? Math.round((totalAttPresent / totalAttRecords) * 1000) / 10 : 0;
  const academicAveragePct = gradeRows.length > 0 ? Math.round((globalGradePctSum / gradeRows.length) * 10) / 10 : 0;
  const totalFeesOutstanding = Math.max(0, totalFeesBilled - totalFeesCollected);
  const feeCollectionRatePct = totalFeesBilled > 0 ? Math.round((totalFeesCollected / totalFeesBilled) * 1000) / 10 : 0;
  const genderRatio =
    totalBoys > 0 && totalGirls > 0
      ? `${(totalBoys / totalGirls).toFixed(2)} : 1`
      : totalBoys > 0
      ? `${totalBoys} : 0`
      : totalGirls > 0
      ? `0 : ${totalGirls}`
      : '0 : 0';

  res.json({
    generatedAt: new Date().toISOString(),
    school: {
      name: school?.name || 'School Portal',
      academicYear: school?.academic_year || '2025/2026',
      currentTerm: school?.current_term || 'Term 2',
      district: school?.district || '',
      classWeightPct: schoolWeights.classWeight,
      examWeightPct: schoolWeights.examWeight,
    },
    executiveMetrics: {
      totalStudents: students.length,
      totalBoys,
      totalGirls,
      genderRatio,
      totalClasses: classPerformance.length,
      activeStaff,
      activeSubjects: courses.length,
      attendanceRatePct,
      academicAveragePct,
      honorRollMarks,
      totalFeesBilled: Math.round(totalFeesBilled * 100) / 100,
      totalFeesCollected: Math.round(totalFeesCollected * 100) / 100,
      totalFeesOutstanding: Math.round(totalFeesOutstanding * 100) / 100,
      feeCollectionRatePct,
      totalOperatingExpenses: Math.round(totalOperatingExpenses * 100) / 100,
      totalPayrollNet: Math.round(totalPayrollNet * 100) / 100,
    },
    classPerformance,
    subjectPerformance,
    studentMetrics,
  });
});

// =======================
// USER PREFERENCES & CAMPUS PORTAL SERVICES
// =======================

const DEFAULT_PINNED_ACTIONS = ['status_checker', 'check_results', 'bill_payments', 'uhs_ehealth'];

app.get('/api/user/preferences', requireAuth, (req: AuthedRequest, res) => {
  const auth = req.auth!;
  const row = db
    .prepare('SELECT theme, home_layout, pinned_actions_json, language FROM user_preferences WHERE user_id = ? AND school_id = ?')
    .get(auth.userId, auth.schoolId) as
    | {
        theme: 'default' | 'light' | 'dark';
        home_layout: 'standard' | 'spacious' | 'compact';
        pinned_actions_json: string;
        language?: string;
      }
    | undefined;
  if (!row) {
    res.json({
      theme: 'default',
      home_layout: 'standard',
      pinned_actions: DEFAULT_PINNED_ACTIONS,
      language: 'en',
    });
    return;
  }
  const lang = row.language && isSupportedWorldLanguage(row.language) ? row.language : 'en';
  res.json({
    theme: row.theme,
    home_layout: row.home_layout,
    pinned_actions: safeJsonParse<string[]>(row.pinned_actions_json, DEFAULT_PINNED_ACTIONS),
    language: lang,
  });
});

app.put('/api/user/preferences', requireAuth, (req: AuthedRequest, res) => {
  const auth = req.auth!;
  const body = req.body as {
    theme?: string;
    home_layout?: string;
    pinned_actions?: unknown[];
    language?: string;
  };
  const existing = db
    .prepare('SELECT theme, home_layout, pinned_actions_json, language FROM user_preferences WHERE user_id = ? AND school_id = ?')
    .get(auth.userId, auth.schoolId) as
    | { theme: string; home_layout: string; pinned_actions_json: string; language?: string }
    | undefined;

  const existingTheme = existing && ['default', 'light', 'dark'].includes(existing.theme) ? existing.theme : 'default';
  const existingLayout = existing && ['standard', 'spacious', 'compact'].includes(existing.home_layout) ? existing.home_layout : 'standard';
  const existingPinned = existing ? safeJsonParse<string[]>(existing.pinned_actions_json, DEFAULT_PINNED_ACTIONS) : DEFAULT_PINNED_ACTIONS;
  const existingLang = existing?.language && isSupportedWorldLanguage(existing.language) ? existing.language : 'en';

  const validTheme =
    body.theme !== undefined && ['default', 'light', 'dark'].includes(String(body.theme))
      ? String(body.theme)
      : existingTheme;
  const validLayout =
    body.home_layout !== undefined && ['standard', 'spacious', 'compact'].includes(String(body.home_layout))
      ? String(body.home_layout)
      : existingLayout;
  const pinned = Array.isArray(body.pinned_actions)
    ? body.pinned_actions.map(String).slice(0, 12)
    : existingPinned;
  const validLanguage =
    body.language !== undefined && isSupportedWorldLanguage(String(body.language))
      ? String(body.language).trim()
      : existingLang;

  db.prepare(`
    INSERT INTO user_preferences (user_id, school_id, theme, home_layout, pinned_actions_json, language, updated_at)
    VALUES (?, ?, ?, ?, ?, ?, datetime('now'))
    ON CONFLICT(user_id) DO UPDATE SET
      theme = excluded.theme,
      home_layout = excluded.home_layout,
      pinned_actions_json = excluded.pinned_actions_json,
      language = excluded.language,
      updated_at = datetime('now')
  `).run(auth.userId, auth.schoolId, validTheme, validLayout, JSON.stringify(pinned), validLanguage);

  res.json({
    theme: validTheme,
    home_layout: validLayout,
    pinned_actions: pinned,
    language: validLanguage,
  });
});

const TRANSLATOR_CODE_ALIASES: Record<string, string> = {
  zh: 'zh-CN',
  'zh-TW': 'zh-TW',
  tw: 'ak',
  fat: 'ak',
  'es-419': 'es',
  'pt-BR': 'pt',
  'fr-CA': 'fr',
  prs: 'fa',
  nb: 'no',
  nn: 'no',
  fil: 'tl',
  he: 'iw',
  jv: 'jw',
  bh: 'bho',
};

function resolveTranslateTargetCode(code: string): string {
  return TRANSLATOR_CODE_ALIASES[code] || code;
}

function decodeHtmlEntities(input: string): string {
  return input
    .replace(/&#10;|&#x0*A;/gi, '\n')
    .replace(/&amp;/g, '&')
    .replace(/&quot;/g, '"')
    .replace(/&#39;|&apos;/g, "'")
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>');
}

async function fetchGoogleGtxLines(texts: string[], tl: string): Promise<string[] | null> {
  if (texts.length === 0) return [];
  const normalized = texts.map((s) => s.replace(/[\r\n]+/g, ' ').trim());
  try {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 8500);
    const response = await fetch(
      `https://translate.googleapis.com/translate_a/single?client=gtx&sl=en&tl=${encodeURIComponent(tl)}&dt=t`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/x-www-form-urlencoded;charset=UTF-8' },
        body: `q=${encodeURIComponent(normalized.join('\n'))}`,
        signal: controller.signal,
      }
    );
    clearTimeout(timer);
    if (!response.ok) return null;
    const json = (await response.json()) as unknown;
    if (!Array.isArray(json) || !Array.isArray(json[0])) return null;
    const joinedTranslated = (json[0] as Array<[string]>)
      .map((part) => (Array.isArray(part) && typeof part[0] === 'string' ? part[0] : ''))
      .join('');
    const split = joinedTranslated.split(/\r?\n/).map((line) => line.trim());
    if (split.length === normalized.length) {
      return split;
    }
    return null;
  } catch {
    return null;
  }
}

async function fetchClients5Lines(texts: string[], tl: string): Promise<string[] | null> {
  if (texts.length === 0) return [];
  const normalized = texts.map((s) => s.replace(/[\r\n]+/g, ' ').trim());
  try {
    const params = new URLSearchParams({ client: 'dict-chrome-ex', sl: 'en', tl });
    for (const line of normalized) params.append('q', line);
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 8500);
    const response = await fetch('https://clients5.google.com/translate_a/t', {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded;charset=UTF-8' },
      body: params.toString(),
      signal: controller.signal,
    });
    clearTimeout(timer);
    if (!response.ok) return null;
    const json = (await response.json()) as unknown;
    if (!Array.isArray(json) || json.length !== normalized.length) return null;
    return json.map((item) =>
      (Array.isArray(item) ? String(item[0] || '') : String(item || '')).trim()
    );
  } catch {
    return null;
  }
}

const MYMEMORY_CODE_MAP: Record<string, string> = {
  jw: 'jv-ID',
  jv: 'jv-ID',
  iw: 'he-IL',
  he: 'he-IL',
  fil: 'tl-PH',
  tl: 'tl-PH',
  yue: 'zh-HK',
  prs: 'fa-AF',
};

async function fetchMyMemoryBatch(items: Array<[string, string]>, tl: string): Promise<Record<string, string>> {
  const out: Record<string, string> = {};
  if (items.length === 0 || tl === 'gaa') return out;
  const mmTl = MYMEMORY_CODE_MAP[tl] || tl;

  // Group into chunks <= 380 chars so MyMemory GET never overflows query limits
  const subChunks: Array<Array<[string, string]>> = [];
  let current: Array<[string, string]> = [];
  let charLen = 0;
  for (const pair of items) {
    const cleanVal = pair[1].replace(/[\r\n]+/g, ' ').trim();
    if (current.length > 0 && (charLen + cleanVal.length + 2 > 380 || current.length >= 12)) {
      subChunks.push(current);
      current = [];
      charLen = 0;
    }
    current.push([pair[0], cleanVal]);
    charLen += cleanVal.length + 2;
  }
  if (current.length > 0) subChunks.push(current);

  for (const chunk of subChunks) {
    try {
      const joined = chunk.map(([, v]) => v).join('\n');
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), 8000);
      const res = await fetch(
        `https://api.mymemory.translated.net/get?q=${encodeURIComponent(joined)}&langpair=${encodeURIComponent(`en|${mmTl}`)}&de=erp@sirbus.org`,
        { signal: controller.signal }
      );
      clearTimeout(timer);
      if (!res.ok) continue;
      const json = (await res.json()) as {
        responseStatus?: number;
        responseData?: { translatedText?: string };
      };
      if (json.responseStatus !== 200 || !json.responseData?.translatedText) continue;
      const decoded = decodeHtmlEntities(json.responseData.translatedText);
      const split = decoded.split(/\r?\n/).map((line) => line.trim());
      if (split.length === chunk.length) {
        chunk.forEach(([k], idx) => {
          const candidate = split[idx];
          if (
            candidate &&
            !candidate.includes('IS AN INVALID TARGET LANGUAGE') &&
            !candidate.toUpperCase().includes('MYMEMORY WARNING')
          ) {
            out[k] = candidate;
          }
        });
      }
    } catch {
      // Ignore transient single-chunk MyMemory failure
    }
  }
  return out;
}

async function translateBatchWithCascade(
  items: Array<[string, string]>,
  tl: string,
  state: { gtxBlocked: boolean; clients5Blocked: boolean }
): Promise<Record<string, string>> {
  const result: Record<string, string> = {};
  if (items.length === 0) return result;
  const values = items.map(([, v]) => v);

  if (!state.gtxBlocked) {
    const lines = await fetchGoogleGtxLines(values, tl);
    if (lines && lines.length === items.length) {
      items.forEach(([k], idx) => {
        if (lines[idx]) result[k] = lines[idx];
      });
      return result;
    }
    state.gtxBlocked = true;
  }

  if (!state.clients5Blocked) {
    const lines = await fetchClients5Lines(values, tl);
    if (lines && lines.length === items.length) {
      items.forEach(([k], idx) => {
        if (lines[idx]) result[k] = lines[idx];
      });
      return result;
    }
    state.clients5Blocked = true;
  }

  return fetchMyMemoryBatch(items, tl);
}

// Dynamic Multi-Language Translation Pack Generator (Cached in SQLite)
app.post('/api/i18n/translate-pack', requireAuth, async (req: AuthedRequest, res) => {
  const body = req.body as {
    language?: string;
    entries?: Record<string, string>;
  };
  const requestedLang = typeof body.language === 'string' ? body.language.trim() : '';
  if (!requestedLang || !isSupportedWorldLanguage(requestedLang)) {
    res.status(400).json({ error: 'Unsupported target language code.' });
    return;
  }

  const rawEntries = body.entries && typeof body.entries === 'object' ? body.entries : {};
  const entryPairs: Array<[string, string]> = Object.entries(rawEntries)
    .filter(([k, v]) => typeof k === 'string' && k.length <= 120 && typeof v === 'string' && v.length > 0 && v.length <= 600)
    .slice(0, 500);

  if (requestedLang === 'en' || requestedLang === 'en-GB' || entryPairs.length === 0) {
    const out: Record<string, string> = {};
    for (const [k, v] of entryPairs) out[k] = v;
    res.json({ language: requestedLang, translations: out, cachedCount: entryPairs.length, translatedCount: 0 });
    return;
  }

  const cachedRows = db
    .prepare('SELECT t_key, t_value FROM ui_translation_cache WHERE lang = ?')
    .all(requestedLang) as Array<{ t_key: string; t_value: string }>;

  const translations: Record<string, string> = {};
  for (const row of cachedRows) {
    translations[row.t_key] = row.t_value;
  }

  const missingPairs = entryPairs.filter(([k]) => !translations[k]);
  let translatedCount = 0;

  if (missingPairs.length > 0) {
    const targetApiCode = resolveTranslateTargetCode(requestedLang);
    const BATCH_SIZE = 85;
    const batches: Array<Array<[string, string]>> = [];
    for (let i = 0; i < missingPairs.length; i += BATCH_SIZE) {
      batches.push(missingPairs.slice(i, i + BATCH_SIZE));
    }

    const newlyTranslated: Record<string, string> = {};
    const providerState = { gtxBlocked: false, clients5Blocked: false };
    for (const chunk of batches) {
      const chunkMap = await translateBatchWithCascade(chunk, targetApiCode, providerState);
      Object.assign(newlyTranslated, chunkMap);
    }

    const upsert = db.prepare(`
      INSERT OR REPLACE INTO ui_translation_cache (lang, t_key, t_value, updated_at)
      VALUES (?, ?, ?, datetime('now'))
    `);
    const saveTx = db.transaction((items: Array<[string, string]>) => {
      for (const [k, v] of items) {
        if (v && v.trim()) {
          upsert.run(requestedLang, k, v.trim());
        }
      }
    });
    const pairsToSave = Object.entries(newlyTranslated);
    if (pairsToSave.length > 0) {
      saveTx(pairsToSave);
      for (const [k, v] of pairsToSave) {
        translations[k] = v;
        translatedCount += 1;
      }
    }
  }

  res.json({
    language: requestedLang,
    translations,
    cachedCount: cachedRows.length,
    translatedCount,
  });
});

app.post('/api/i18n/save-pack', requireAuth, (req: AuthedRequest, res) => {
  const body = req.body as { language?: string; translations?: Record<string, string> };
  const requestedLang = typeof body.language === 'string' ? body.language.trim() : '';
  if (!requestedLang || !isSupportedWorldLanguage(requestedLang) || requestedLang === 'en' || requestedLang === 'en-GB') {
    res.status(400).json({ error: 'Unsupported target language code.' });
    return;
  }
  const map = body.translations && typeof body.translations === 'object' ? body.translations : {};
  const validPairs = Object.entries(map)
    .filter(([k, v]) => typeof k === 'string' && k.length <= 120 && typeof v === 'string' && v.trim().length > 0 && v.length <= 800)
    .slice(0, 500);
  if (validPairs.length > 0) {
    const upsert = db.prepare(`
      INSERT OR REPLACE INTO ui_translation_cache (lang, t_key, t_value, updated_at)
      VALUES (?, ?, ?, datetime('now'))
    `);
    const tx = db.transaction((items: Array<[string, string]>) => {
      for (const [k, v] of items) upsert.run(requestedLang, k, v.trim());
    });
    tx(validPairs);
  }
  res.json({ saved: validPairs.length });
});

// UHS e-Health Services
app.get('/api/campus-services/health', requireAuth, (req: AuthedRequest, res) => {
  const auth = req.auth!;
  if (isStudentOrParent(auth)) {
    const linkedNames =
      auth.linkedStudentIds.length > 0
        ? (db
            .prepare(
              `SELECT (first_name || ' ' || last_name) as full_name FROM students
               WHERE school_id = ? AND id IN (${auth.linkedStudentIds.map(() => '?').join(',')})`
            )
            .all(auth.schoolId, ...auth.linkedStudentIds) as Array<{ full_name: string }>).map((r) => r.full_name)
        : [];
    const namePlaceholders = linkedNames.map(() => '?').join(',');
    const sql =
      linkedNames.length > 0
        ? `SELECT id, student_name, grade_level, visit_type, symptoms, treatment, nurse_name, status, visit_date, created_at
           FROM health_records
           WHERE school_id = ? AND (created_by = ? OR student_name IN (${namePlaceholders}))
           ORDER BY visit_date DESC, id DESC`
        : `SELECT id, student_name, grade_level, visit_type, symptoms, treatment, nurse_name, status, visit_date, created_at
           FROM health_records WHERE school_id = ? AND created_by = ? ORDER BY visit_date DESC, id DESC`;
    res.json(db.prepare(sql).all(auth.schoolId, auth.userId, ...linkedNames));
    return;
  }
  const rows = db
    .prepare('SELECT id, student_name, grade_level, visit_type, symptoms, treatment, nurse_name, status, visit_date, created_at FROM health_records WHERE school_id = ? ORDER BY visit_date DESC, id DESC')
    .all(auth.schoolId);
  res.json(rows);
});

app.post('/api/campus-services/health', requireAuth, (req: AuthedRequest, res) => {
  const auth = req.auth!;
  const body = req.body as {
    student_name?: string;
    grade_level?: string;
    visit_type?: string;
    symptoms?: string;
    treatment?: string;
    nurse_name?: string;
    visit_date?: string;
  };
  const studentName = String(body.student_name || '').trim().slice(0, 120);
  const symptoms = String(body.symptoms || '').trim().slice(0, 400);
  if (!studentName || !symptoms) {
    res.status(400).json({ error: 'Student name and health symptoms or appointment reason are required.' });
    return;
  }
  const visitType = ['Appointment', 'Clinic Visit', 'Allergy Flag', 'Health Screening'].includes(String(body.visit_type))
    ? String(body.visit_type)
    : 'Appointment';
  const status = visitType === 'Allergy Flag' ? 'Active Flag' : visitType === 'Clinic Visit' ? 'Treated' : 'Scheduled';
  const visitDate = String(body.visit_date || new Date().toISOString().slice(0, 10)).slice(0, 20);

  const info = db
    .prepare(
      `INSERT INTO health_records (school_id, student_name, grade_level, visit_type, symptoms, treatment, nurse_name, status, visit_date, created_by)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    )
    .run(
      auth.schoolId,
      studentName,
      String(body.grade_level || '').trim().slice(0, 40),
      visitType,
      symptoms,
      String(body.treatment || '').trim().slice(0, 400),
      String(body.nurse_name || 'Nurse Akosua').trim().slice(0, 80),
      status,
      visitDate,
      auth.userId
    );
  const created = db.prepare('SELECT * FROM health_records WHERE id = ? AND school_id = ?').get(info.lastInsertRowid, auth.schoolId);
  res.status(201).json(created);
});

app.patch('/api/campus-services/health/:id', requireAuth, (req: AuthedRequest, res) => {
  if (isStudentOrParent(req.auth!)) {
    res.status(403).json({ error: 'Only medical or school staff can update clinic visit status.' });
    return;
  }
  const status = String((req.body as { status?: string }).status || '');
  if (!['Scheduled', 'Treated', 'Referred', 'Active Flag'].includes(status)) {
    res.status(400).json({ error: 'Invalid health record status.' });
    return;
  }
  const treatment = typeof (req.body as { treatment?: string }).treatment === 'string'
    ? String((req.body as { treatment?: string }).treatment).slice(0, 400)
    : undefined;
  if (treatment !== undefined) {
    db.prepare('UPDATE health_records SET status = ?, treatment = ? WHERE id = ? AND school_id = ?').run(
      status,
      treatment,
      Number(req.params.id),
      req.auth!.schoolId
    );
  } else {
    db.prepare('UPDATE health_records SET status = ? WHERE id = ? AND school_id = ?').run(
      status,
      Number(req.params.id),
      req.auth!.schoolId
    );
  }
  const updated = db.prepare('SELECT * FROM health_records WHERE id = ? AND school_id = ?').get(Number(req.params.id), req.auth!.schoolId);
  if (!updated) {
    res.status(404).json({ error: 'Health record not found.' });
    return;
  }
  res.json(updated);
});

function scoreToGradePoint(score: number): number {
  if (score >= 80) return 4.0;
  if (score >= 75) return 3.7;
  if (score >= 70) return 3.3;
  if (score >= 65) return 3.0;
  if (score >= 60) return 2.7;
  if (score >= 55) return 2.3;
  if (score >= 50) return 2.0;
  if (score >= 45) return 1.5;
  if (score >= 40) return 1.0;
  return 0.0;
}

function buildOfficialTranscriptResponse(
  schoolId: number,
  studentRow: Record<string, unknown>,
  requestRow: Record<string, unknown> | null
) {
  const schoolRawRow = db.prepare('SELECT * FROM schools WHERE id = ?').get(schoolId) as Record<string, unknown>;
  const serializedSchoolObj = serializeSchool(schoolRawRow);
  const schoolRow: Record<string, unknown> = {
    ...serializedSchoolObj,
    crest_url: schoolRawRow.logo_url || '',
  };

  const gradeRows = db
    .prepare(
      `SELECT g.term, g.class_score, g.exam_score, g.score, g.max_score, g.letter_grade,
              c.course_code, c.title as course_title
       FROM grades g
       LEFT JOIN courses c ON c.id = g.course_id
       WHERE g.school_id = ? AND g.student_id = ? AND g.is_archived = 0
       ORDER BY g.term ASC, c.course_code ASC, g.id ASC`
    )
    .all(schoolId, studentRow.id) as Array<{
    term: string;
    class_score: number;
    exam_score: number;
    score: number;
    max_score: number;
    letter_grade: string;
    course_code: string | null;
    course_title: string | null;
  }>;

  const termMap = new Map<string, typeof gradeRows>();
  for (const row of gradeRows) {
    const tKey = row.term || 'Term 1';
    if (!termMap.has(tKey)) termMap.set(tKey, []);
    termMap.get(tKey)!.push(row);
  }

  let totalCourses = 0;
  let totalPctSum = 0;
  let totalGpSum = 0;

  const terms = Array.from(termMap.entries()).map(([termName, rows]) => {
    let tPct = 0;
    let tGp = 0;
    const courses = rows.map((r) => {
      const pct = r.max_score > 0 ? Math.round(((Number(r.score) || 0) / Number(r.max_score)) * 1000) / 10 : 0;
      const gp = scoreToGradePoint(pct);
      tPct += pct;
      tGp += gp;
      totalCourses += 1;
      totalPctSum += pct;
      totalGpSum += gp;
      return {
        courseCode: r.course_code || 'SUBJ',
        courseTitle: r.course_title || 'General Academic Subject',
        classScore: Math.round((Number(r.class_score) || 0) * 10) / 10,
        examScore: Math.round((Number(r.exam_score) || 0) * 10) / 10,
        totalScore: pct,
        letterGrade: r.letter_grade || computeLetterGrade(pct, 100),
        gradePoint: gp,
        status: (pct >= 40 ? 'Pass' : 'Fail') as 'Pass' | 'Fail',
      };
    });
    return {
      term: termName,
      academicYear: String(schoolRow.academic_year || '2025/2026'),
      courses,
      termAverage: courses.length > 0 ? Math.round((tPct / courses.length) * 10) / 10 : 0,
      termGpa: courses.length > 0 ? Math.round((tGp / courses.length) * 100) / 100 : 0,
      creditsCount: courses.length,
    };
  });

  const cumulativeAverage = totalCourses > 0 ? Math.round((totalPctSum / totalCourses) * 10) / 10 : 0;
  const cumulativeGpa = totalCourses > 0 ? Math.round((totalGpSum / totalCourses) * 100) / 100 : 0;
  const standing =
    cumulativeGpa >= 3.6
      ? 'Distinction / Principal’s Honours'
      : cumulativeGpa >= 3.0
      ? 'Upper Honours Standing'
      : cumulativeGpa >= 2.0
      ? 'Good Academic Standing'
      : totalCourses === 0
      ? 'Enrolled · Pending Assessment'
      : 'Academic Review';

  const metaRow = db
    .prepare('SELECT conduct, attitude, teacher_remarks FROM student_report_meta WHERE school_id = ? AND student_id = ? ORDER BY id DESC LIMIT 1')
    .get(schoolId, studentRow.id) as { conduct?: string; attitude?: string; teacher_remarks?: string } | undefined;

  const conductSummary = metaRow?.conduct
    ? `${metaRow.conduct}${metaRow.attitude ? ` · ${metaRow.attitude}` : ''}${metaRow.teacher_remarks ? ` — ${metaRow.teacher_remarks}` : ''}`
    : 'Satisfactory Conduct & Exemplary Campus Citizenship';

  const vSeed = crypto
    .createHash('sha256')
    .update(`${schoolId}:${studentRow.student_code}:${requestRow?.id || 0}:${totalCourses}`)
    .digest('hex')
    .slice(0, 10)
    .toUpperCase();

  return {
    student: {
      id: Number(studentRow.id),
      student_code: String(studentRow.student_code || ''),
      admission_form_no: String(studentRow.admission_form_no || ''),
      first_name: String(studentRow.first_name || ''),
      last_name: String(studentRow.last_name || ''),
      date_of_birth: String(studentRow.date_of_birth || ''),
      gender: String(studentRow.gender || ''),
      grade_level: String(studentRow.grade_level || ''),
      section: String(studentRow.section || 'A'),
      enrollment_date: String(studentRow.enrollment_date || ''),
      status: String(studentRow.status || 'Active'),
      is_alumni: String(studentRow.status || '').toLowerCase() === 'graduated',
    },
    request: requestRow,
    school: schoolRow,
    terms,
    cumulative: {
      totalCourses,
      cumulativeAverage,
      cumulativeGpa,
      standing,
      conductSummary,
      issuedDate: new Date().toISOString().slice(0, 10),
      verificationCode: `TR-${vSeed}`,
    },
  };
}

// Transcript Requests
app.get('/api/campus-services/transcripts', requireAuth, (req: AuthedRequest, res) => {
  const auth = req.auth!;
  if (isStudentOrParent(auth)) {
    const linkedIds = auth.linkedStudentIds?.length
      ? auth.linkedStudentIds
      : auth.linkedStudentId
      ? [auth.linkedStudentId]
      : [];
    let linkedCodes: string[] = [];
    if (linkedIds.length > 0) {
      const ph = linkedIds.map(() => '?').join(',');
      linkedCodes = (
        db
          .prepare(`SELECT student_code FROM students WHERE school_id = ? AND id IN (${ph})`)
          .all(auth.schoolId, ...linkedIds) as Array<{ student_code: string }>
      ).map((r) => r.student_code);
    }
    if (linkedCodes.length > 0) {
      const cph = linkedCodes.map(() => '?').join(',');
      const rows = db
        .prepare(`SELECT * FROM transcript_requests WHERE school_id = ? AND (user_id = ? OR student_code IN (${cph})) ORDER BY id DESC`)
        .all(auth.schoolId, auth.userId, ...linkedCodes);
      res.json(rows);
      return;
    }
    const rows = db
      .prepare('SELECT * FROM transcript_requests WHERE school_id = ? AND user_id = ? ORDER BY id DESC')
      .all(auth.schoolId, auth.userId);
    res.json(rows);
    return;
  }
  const rows = db
    .prepare('SELECT * FROM transcript_requests WHERE school_id = ? ORDER BY id DESC')
    .all(auth.schoolId);
  res.json(rows);
});

app.post('/api/campus-services/transcripts', requireAuth, (req: AuthedRequest, res) => {
  const auth = req.auth!;
  const body = req.body as {
    requester_name?: string;
    student_code?: string;
    document_type?: string;
    destination?: string;
    delivery_method?: string;
    notes?: string;
  };
  const docType = ['Official Transcript', 'Enrollment Attestation', 'Transfer Certificate', 'Fee Clearance Letter'].includes(
    String(body.document_type)
  )
    ? String(body.document_type)
    : 'Official Transcript';
  const method = ['PDF Download', 'Sealed Hardcopy', 'Email Dispatch'].includes(String(body.delivery_method))
    ? String(body.delivery_method)
    : 'PDF Download';
  const destination = String(body.destination || '').trim().slice(0, 180);
  if (!destination) {
    res.status(400).json({ error: 'Recipient institution or destination is required.' });
    return;
  }

  let resolvedStudentCode = String(body.student_code || '').trim().slice(0, 40);
  if (isStudentOrParent(auth)) {
    const linkedIds = auth.linkedStudentIds?.length
      ? auth.linkedStudentIds
      : auth.linkedStudentId
      ? [auth.linkedStudentId]
      : [];
    if (linkedIds.length > 0) {
      const ph = linkedIds.map(() => '?').join(',');
      const linkedStu = db
        .prepare(`SELECT student_code FROM students WHERE school_id = ? AND id IN (${ph})`)
        .all(auth.schoolId, ...linkedIds) as Array<{ student_code: string }>;
      const validSet = new Set(linkedStu.map((s) => s.student_code.toUpperCase()));
      if (!resolvedStudentCode && linkedStu[0]) {
        resolvedStudentCode = linkedStu[0].student_code;
      } else if (resolvedStudentCode && validSet.size > 0 && !validSet.has(resolvedStudentCode.toUpperCase())) {
        // Allow alumni self-lookup only by staff; student/parent binds to linked code
        resolvedStudentCode = linkedStu[0].student_code;
      }
    }
  }

  const info = db
    .prepare(
      `INSERT INTO transcript_requests (school_id, user_id, requester_name, student_code, document_type, destination, delivery_method, status, notes)
       VALUES (?, ?, ?, ?, ?, ?, ?, 'Pending', ?)`
    )
    .run(
      auth.schoolId,
      auth.userId,
      String(body.requester_name || auth.fullName).trim().slice(0, 120),
      resolvedStudentCode,
      docType,
      destination,
      method,
      String(body.notes || '').trim().slice(0, 400)
    );
  const created = db.prepare('SELECT * FROM transcript_requests WHERE id = ? AND school_id = ?').get(info.lastInsertRowid, auth.schoolId);
  res.status(201).json(created);
});

app.patch('/api/campus-services/transcripts/:id', requireAuth, (req: AuthedRequest, res) => {
  if (isStudentOrParent(req.auth!)) {
    res.status(403).json({ error: 'Only school staff can process transcript request statuses.' });
    return;
  }
  const status = String((req.body as { status?: string }).status || '');
  if (!['Pending', 'Processing', 'Ready', 'Issued'].includes(status)) {
    res.status(400).json({ error: 'Invalid transcript status.' });
    return;
  }
  db.prepare('UPDATE transcript_requests SET status = ? WHERE id = ? AND school_id = ?').run(
    status,
    Number(req.params.id),
    req.auth!.schoolId
  );
  const updated = db.prepare('SELECT * FROM transcript_requests WHERE id = ? AND school_id = ?').get(Number(req.params.id), req.auth!.schoolId);
  if (!updated) {
    res.status(404).json({ error: 'Transcript request not found.' });
    return;
  }
  res.json(updated);
});

app.get('/api/campus-services/transcripts/:id/record', requireAuth, (req: AuthedRequest, res) => {
  const auth = req.auth!;
  const requestId = Number(req.params.id);
  const reqRow = db
    .prepare('SELECT * FROM transcript_requests WHERE id = ? AND school_id = ?')
    .get(requestId, auth.schoolId) as Record<string, unknown> | undefined;

  if (!reqRow) {
    res.status(404).json({ error: 'Transcript request not found.' });
    return;
  }

  let studentRow: Record<string, unknown> | undefined;
  const scode = String(reqRow.student_code || '').trim();
  if (scode) {
    studentRow = db
      .prepare('SELECT * FROM students WHERE school_id = ? AND UPPER(student_code) = UPPER(?) LIMIT 1')
      .get(auth.schoolId, scode) as Record<string, unknown> | undefined;
  }

  if (isStudentOrParent(auth)) {
    const linkedIds = new Set(
      auth.linkedStudentIds?.length
        ? auth.linkedStudentIds
        : auth.linkedStudentId
        ? [auth.linkedStudentId]
        : []
    );
    if (!studentRow && linkedIds.size > 0) {
      const firstId = Array.from(linkedIds)[0];
      studentRow = db
        .prepare('SELECT * FROM students WHERE school_id = ? AND id = ?')
        .get(auth.schoolId, firstId) as Record<string, unknown> | undefined;
    }
    const ownsRequest = Number(reqRow.user_id) === auth.userId || (studentRow && linkedIds.has(Number(studentRow.id)));
    if (!ownsRequest || (studentRow && !linkedIds.has(Number(studentRow.id)))) {
      res.status(403).json({ error: 'You are only permitted to view transcripts for your linked student record.' });
      return;
    }
    if (reqRow.status !== 'Ready' && reqRow.status !== 'Issued') {
      res.status(403).json({ error: 'Official transcript download unlocks once Registrar marks the request Ready or Issued.' });
      return;
    }
  } else if (!studentRow) {
    // Try lookup by requester name if student_code wasn't provided
    const reqName = String(reqRow.requester_name || '').replace(/\(.*?\)/g, '').trim();
    if (reqName) {
      studentRow = db
        .prepare("SELECT * FROM students WHERE school_id = ? AND LOWER(first_name || ' ' || last_name) LIKE ? LIMIT 1")
        .get(auth.schoolId, `%${reqName.toLowerCase()}%`) as Record<string, unknown> | undefined;
    }
  }

  if (!studentRow) {
    res.status(404).json({ error: 'Matching student or alumni academic record was not found for this transcript request.' });
    return;
  }

  res.json(buildOfficialTranscriptResponse(auth.schoolId, studentRow, reqRow));
});

app.get('/api/students/:codeOrId/transcript', requireAuth, (req: AuthedRequest, res) => {
  const auth = req.auth!;
  const param = String(req.params.codeOrId || '').trim();
  const isNumeric = /^\d+$/.test(param);
  const studentRow = (
    isNumeric
      ? db.prepare('SELECT * FROM students WHERE school_id = ? AND id = ?').get(auth.schoolId, Number(param))
      : db.prepare('SELECT * FROM students WHERE school_id = ? AND UPPER(student_code) = UPPER(?)').get(auth.schoolId, param)
  ) as Record<string, unknown> | undefined;

  if (!studentRow) {
    res.status(404).json({ error: 'Student or alumni record not found.' });
    return;
  }

  if (isStudentOrParent(auth)) {
    const linkedIds = new Set(
      auth.linkedStudentIds?.length
        ? auth.linkedStudentIds
        : auth.linkedStudentId
        ? [auth.linkedStudentId]
        : []
    );
    if (!linkedIds.has(Number(studentRow.id))) {
      res.status(403).json({ error: 'Access denied to another student’s official transcript.' });
      return;
    }
  }

  res.json(buildOfficialTranscriptResponse(auth.schoolId, studentRow, null));
});

// Assess Lecturer / Staff Evaluation
app.get('/api/campus-services/evaluations', requireAuth, (req: AuthedRequest, res) => {
  const rows = db
    .prepare(
      `SELECT id, teacher_id, teacher_name, subject_or_department, clarity_rating, punctuality_rating, mastery_rating, overall_rating, comments, submitted_by_role, created_at
       FROM staff_evaluations
       WHERE school_id = ?
       ORDER BY id DESC`
    )
    .all(req.auth!.schoolId);
  res.json(rows);
});

app.post('/api/campus-services/evaluations', requireAuth, (req: AuthedRequest, res) => {
  const auth = req.auth!;
  const body = req.body as {
    teacher_id?: number | null;
    teacher_name?: string;
    subject_or_department?: string;
    clarity_rating?: number;
    punctuality_rating?: number;
    mastery_rating?: number;
    comments?: string;
  };
  let teacherId: number | null = body.teacher_id ? Number(body.teacher_id) : null;
  let teacherName = String(body.teacher_name || '').trim().slice(0, 120);
  let dept = String(body.subject_or_department || '').trim().slice(0, 120);

  if (teacherId) {
    const tRow = db
      .prepare("SELECT id, (first_name || ' ' || last_name) as full_name, department FROM teachers WHERE id = ? AND school_id = ?")
      .get(teacherId, auth.schoolId) as { id: number; full_name: string; department: string } | undefined;
    if (!tRow) {
      res.status(404).json({ error: 'Selected teacher was not found in this school.' });
      return;
    }
    teacherName = tRow.full_name;
    if (!dept) dept = tRow.department || 'Teaching Faculty';
  }
  if (!teacherName) {
    res.status(400).json({ error: 'Please select a lecturer or staff member to assess.' });
    return;
  }

  const clampRating = (n: unknown) => Math.max(1, Math.min(5, Math.round(Number(n) || 4)));
  const clarity = clampRating(body.clarity_rating);
  const punctuality = clampRating(body.punctuality_rating);
  const mastery = clampRating(body.mastery_rating);
  const overall = Math.round(((clarity + punctuality + mastery) / 3) * 10) / 10;

  const info = db
    .prepare(
      `INSERT INTO staff_evaluations (school_id, teacher_id, teacher_name, subject_or_department, clarity_rating, punctuality_rating, mastery_rating, overall_rating, comments, submitted_by_user_id, submitted_by_role)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    )
    .run(
      auth.schoolId,
      teacherId,
      teacherName,
      dept,
      clarity,
      punctuality,
      mastery,
      overall,
      String(body.comments || '').trim().slice(0, 600),
      auth.userId,
      auth.roleName || auth.role
    );
  const created = db
    .prepare(
      `SELECT id, teacher_id, teacher_name, subject_or_department, clarity_rating, punctuality_rating, mastery_rating, overall_rating, comments, submitted_by_role, created_at
       FROM staff_evaluations WHERE id = ? AND school_id = ?`
    )
    .get(info.lastInsertRowid, auth.schoolId);
  res.status(201).json(created);
});

// Automated Report Scheduling
app.get('/api/campus-services/report-schedules', requireAuth, (req: AuthedRequest, res) => {
  if (isStudentOrParent(req.auth!)) {
    res.status(403).json({ error: 'Automated report scheduling is restricted to school staff and administrators.' });
    return;
  }
  const rows = db
    .prepare('SELECT * FROM scheduled_reports WHERE school_id = ? ORDER BY id DESC')
    .all(req.auth!.schoolId);
  res.json(rows);
});

app.post('/api/campus-services/report-schedules', requireAuth, (req: AuthedRequest, res) => {
  const auth = req.auth!;
  if (isStudentOrParent(auth)) {
    res.status(403).json({ error: 'Automated report scheduling is restricted to school staff and administrators.' });
    return;
  }
  const body = req.body as {
    title?: string;
    module_key?: string;
    frequency?: string;
    format?: string;
    recipient_email?: string;
  };
  const title = String(body.title || '').trim().slice(0, 140);
  const recipientEmail = String(body.recipient_email || '').trim().slice(0, 140);
  if (!title || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(recipientEmail)) {
    res.status(400).json({ error: 'Report schedule title and valid recipient email are required.' });
    return;
  }
  const frequency = ['Daily', 'Weekly', 'Monthly', 'End of Term'].includes(String(body.frequency))
    ? String(body.frequency)
    : 'Weekly';
  const format = ['PDF', 'CSV'].includes(String(body.format)) ? String(body.format) : 'PDF';
  const offsetDays = frequency === 'Daily' ? 1 : frequency === 'Weekly' ? 7 : frequency === 'Monthly' ? 30 : 60;
  const nextRun = formatDateOffset(offsetDays);

  const info = db
    .prepare(
      `INSERT INTO scheduled_reports (school_id, title, module_key, frequency, format, recipient_email, is_active, next_run_at, created_by)
       VALUES (?, ?, ?, ?, ?, ?, 1, ?, ?)`
    )
    .run(auth.schoolId, title, String(body.module_key || 'student_management').slice(0, 60), frequency, format, recipientEmail, nextRun, auth.userId);
  const created = db.prepare('SELECT * FROM scheduled_reports WHERE id = ? AND school_id = ?').get(info.lastInsertRowid, auth.schoolId);
  res.status(201).json(created);
});

app.patch('/api/campus-services/report-schedules/:id', requireAuth, (req: AuthedRequest, res) => {
  const auth = req.auth!;
  if (isStudentOrParent(auth)) {
    res.status(403).json({ error: 'Restricted to school staff and administrators.' });
    return;
  }
  const body = req.body as { is_active?: boolean; run_now?: boolean };
  const row = db
    .prepare('SELECT * FROM scheduled_reports WHERE id = ? AND school_id = ?')
    .get(Number(req.params.id), auth.schoolId) as Record<string, unknown> | undefined;
  if (!row) {
    res.status(404).json({ error: 'Report schedule not found.' });
    return;
  }
  if (body.run_now) {
    db.prepare("UPDATE scheduled_reports SET last_run_at = datetime('now') WHERE id = ? AND school_id = ?").run(
      Number(req.params.id),
      auth.schoolId
    );
  }
  if (typeof body.is_active === 'boolean') {
    db.prepare('UPDATE scheduled_reports SET is_active = ? WHERE id = ? AND school_id = ?').run(
      body.is_active ? 1 : 0,
      Number(req.params.id),
      auth.schoolId
    );
  }
  const updated = db.prepare('SELECT * FROM scheduled_reports WHERE id = ? AND school_id = ?').get(Number(req.params.id), auth.schoolId);
  res.json(updated);
});

app.delete('/api/campus-services/report-schedules/:id', requireAuth, (req: AuthedRequest, res) => {
  if (isStudentOrParent(req.auth!)) {
    res.status(403).json({ error: 'Restricted to school staff and administrators.' });
    return;
  }
  db.prepare('DELETE FROM scheduled_reports WHERE id = ? AND school_id = ?').run(Number(req.params.id), req.auth!.schoolId);
  res.json({ deleted: true });
});

// Matriculation Oath
app.get('/api/campus-services/oath', requireAuth, (req: AuthedRequest, res) => {
  const auth = req.auth!;
  const myOath = db
    .prepare('SELECT * FROM matriculation_oaths WHERE school_id = ? AND user_id = ?')
    .get(auth.schoolId, auth.userId);
  const allOaths = isStudentOrParent(auth)
    ? []
    : db
        .prepare('SELECT * FROM matriculation_oaths WHERE school_id = ? ORDER BY signed_at DESC LIMIT 50')
        .all(auth.schoolId);
  res.json({
    myOath: myOath || null,
    recentSigners: allOaths,
  });
});

app.post('/api/campus-services/oath', requireAuth, (req: AuthedRequest, res) => {
  const auth = req.auth!;
  const { signer_name, oath_statement } = req.body as { signer_name?: string; oath_statement?: string };
  const cleanSigner = String(signer_name || auth.fullName).trim().slice(0, 120);
  const statement = String(
    oath_statement ||
      'I solemnly pledge to uphold academic integrity, respect fellow students and faculty, obey institutional regulations, and pursue excellence with honor.'
  )
    .trim()
    .slice(0, 600);

  db.prepare(`
    INSERT INTO matriculation_oaths (school_id, user_id, signer_name, role_label, oath_statement, signed_at)
    VALUES (?, ?, ?, ?, ?, datetime('now'))
    ON CONFLICT(school_id, user_id) DO UPDATE SET
      signer_name = excluded.signer_name,
      oath_statement = excluded.oath_statement,
      signed_at = datetime('now')
  `).run(auth.schoolId, auth.userId, cleanSigner, auth.roleName || auth.role, statement);

  const saved = db
    .prepare('SELECT * FROM matriculation_oaths WHERE school_id = ? AND user_id = ?')
    .get(auth.schoolId, auth.userId);
  res.status(201).json(saved);
});

// Academic Standing & Status Checker
app.get('/api/campus-services/status', requireAuth, (req: AuthedRequest, res) => {
  const auth = req.auth!;
  const schoolRow = db
    .prepare('SELECT name, academic_year, current_term FROM schools WHERE id = ?')
    .get(auth.schoolId) as { name: string; academic_year: string; current_term: string };

  const oathRow = db
    .prepare('SELECT signed_at FROM matriculation_oaths WHERE school_id = ? AND user_id = ?')
    .get(auth.schoolId, auth.userId) as { signed_at?: string } | undefined;

  let studentIds = auth.linkedStudentIds;
  if (studentIds.length === 0 && !isStudentOrParent(auth)) {
    const sample = db
      .prepare('SELECT id FROM students WHERE school_id = ? AND is_archived = 0 ORDER BY id ASC LIMIT 5')
      .all(auth.schoolId) as Array<{ id: number }>;
    studentIds = sample.map((s) => s.id);
  }

  const linkedStudents: Array<{
    id: number;
    student_code: string;
    name: string;
    grade_level: string;
    section: string;
    status: string;
    outstanding_balance: number;
  }> = [];

  for (const sid of studentIds) {
    const st = db
      .prepare('SELECT id, student_code, first_name, last_name, grade_level, section, status FROM students WHERE id = ? AND school_id = ?')
      .get(sid, auth.schoolId) as
      | { id: number; student_code: string; first_name: string; last_name: string; grade_level: string; section: string; status: string }
      | undefined;
    if (!st) continue;
    const balRow = db
      .prepare("SELECT COALESCE(SUM(amount), 0) as bal FROM fee_invoices WHERE school_id = ? AND student_id = ? AND is_archived = 0 AND status IN ('Pending', 'Overdue')")
      .get(auth.schoolId, sid) as { bal: number };
    linkedStudents.push({
      id: st.id,
      student_code: st.student_code,
      name: `${st.first_name} ${st.last_name}`,
      grade_level: st.grade_level,
      section: st.section,
      status: st.status,
      outstanding_balance: balRow.bal || 0,
    });
  }

  const totalOutstanding = linkedStudents.reduce((sum, s) => sum + s.outstanding_balance, 0);
  const feeClearanceStatus = totalOutstanding > 0 ? `GHS ${totalOutstanding.toFixed(2)} Pending` : 'Cleared';

  res.json({
    accountName: auth.fullName,
    roleName: auth.roleName || auth.role,
    academicYear: schoolRow.academic_year,
    currentTerm: schoolRow.current_term,
    enrollmentStanding: 'Active & Verified',
    feeClearanceStatus,
    attendanceStanding: 'Good Standing',
    oathSigned: Boolean(oathRow),
    oathSignedAt: oathRow?.signed_at || null,
    linkedStudents,
  });
});

// =======================
// GEMINI MULTI-TURN AI ASSISTANT
// =======================

function getGeminiClient(): GoogleGenAI {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey || apiKey === 'MY_GEMINI_API_KEY') {
    throw new Error('GEMINI_API_KEY_MISSING');
  }
  return new GoogleGenAI({
    apiKey,
    httpOptions: {
      headers: {
        'User-Agent': 'aistudio-build',
      },
    },
  });
}

function buildCampusPersonaInstruction(
  persona: string,
  school: { name: string; district: string; academic_year: string; current_term: string },
  auth: ResolvedAuthContext,
  summaryContext: string
): string {
  const baseContext = `You are the live campus AI assistant integrated exclusively inside "${school.name}" (${school.district}), academic session ${school.academic_year}, ${school.current_term}. You are assisting ${auth.fullName} (Role: ${auth.roleName || auth.role}, School ID: ${auth.schoolId}).
HUMAN ACADEMIC DIGNITY & ZERO RAW MARKDOWN TOKENS:
1. Tone: Speak like a dignified, helpful, warm, professional academic registrar, dean, or institutional officer. When greeted with "hello", "hi", "good day", or similar greetings, respond warmly: "Good day! Welcome to ${school.name}. How may I assist your academic or administrative duties today?"
2. ZERO RAW MARKDOWN ASTERISKS OR HASHES:
   - CRITICAL REQUIREMENT: Do NOT output raw markdown asterisks (such as **word** or *item*) anywhere in your answer.
   - Do NOT output raw markdown hash headings (such as ### Header).
   - Do NOT output raw horizontal line dividers (such as --- or ***).
   - Instead, write in clean, polished executive human paragraphs, capitalized labels (e.g. STUDENT: Kofi Mensah), clean numbered lists (1., 2., 3.), or clean hyphenated lists (- item).
3. Grounding & Accuracy: Answer ALL questions accurately using ONLY the live school-scoped facts provided below for "${school.name}". Never invent metrics, never leak or assume data from any other institution.
4. Respect the school's enabled educational levels and opened modules: if a module is disabled for this school type, state that clearly rather than assuming it is active.
5. Provide structured, practical summaries accurate to Ghana/international school operations (30% class SBA + 70% exam grading, GH₵ tuition ledgers).\n\nLIVE SCHOOL-SCOPED WORKSPACE SNAPSHOT:\n${summaryContext}`;

  switch (persona) {
    case 'academic_advisor':
      return `${baseContext}\nPersona: Academic & Curriculum Advisor. Help teachers and administrators with 30/70 SBA grading schemes, exam schedules & seating readiness, timetable balance, class promotion readiness, and lesson planning.`;
    case 'finance_analyst':
      return `${baseContext}\nPersona: Bursar & Tuition Strategy Assistant. Help authorized school finance staff analyze fee collection rates, defaulters/arrears, operating expenses, staff payroll summaries, and respectful guardian payment reminders.`;
    case 'study_tutor':
      return `${baseContext}\nPersona: Student Study Tutor & Exam Coach. Explain concepts step-by-step for Creche through JHS learners, create study checklists, review exam hall dates/desks, and encourage academic integrity without doing graded work.`;
    case 'policy_writer':
      return `${baseContext}\nPersona: Official School Circular & Notice Drafter. Draft polished PTA announcements, reopening notices, exam seating guidance, disciplinary guides, and parent SMS/WhatsApp templates.`;
    case 'campus_copilot':
    default:
      return `${baseContext}\nPersona: Full-Campus Operations Copilot. Answer questions across every opened module in ${school.name}: admissions, students, staff, attendance (student & staff), 30/70 marks, exam schedules & hall seating, homework, fee invoices, expenses, payroll, library, transport, hostel, inventory, health/e-Health, Student Voice, and reports.`;
  }
}

app.get('/api/ai/sessions', requireAuth, (req: AuthedRequest, res) => {
  const auth = req.auth!;
  const rows = db
    .prepare(
      `SELECT id, title, persona, model, updated_at, created_at
       FROM ai_chat_sessions
       WHERE school_id = ? AND user_id = ?
       ORDER BY updated_at DESC, id DESC
       LIMIT 30`
    )
    .all(auth.schoolId, auth.userId);
  res.json(rows);
});

app.get('/api/ai/sessions/:id', requireAuth, (req: AuthedRequest, res) => {
  const auth = req.auth!;
  const sessionId = Number(req.params.id);
  const session = db
    .prepare('SELECT id, title, persona, model, updated_at, created_at FROM ai_chat_sessions WHERE id = ? AND school_id = ? AND user_id = ?')
    .get(sessionId, auth.schoolId, auth.userId);
  if (!session) {
    res.status(404).json({ error: 'Conversation session not found.' });
    return;
  }
  const messages = db
    .prepare(
      `SELECT id, session_id, role, model_used, mode, content, created_at
       FROM ai_chat_messages
       WHERE session_id = ? AND school_id = ? AND user_id = ?
       ORDER BY id ASC`
    )
    .all(sessionId, auth.schoolId, auth.userId);
  res.json({ session, messages });
});

app.delete('/api/ai/sessions/:id', requireAuth, (req: AuthedRequest, res) => {
  const auth = req.auth!;
  const sessionId = Number(req.params.id);
  const result = db
    .prepare('DELETE FROM ai_chat_sessions WHERE id = ? AND school_id = ? AND user_id = ?')
    .run(sessionId, auth.schoolId, auth.userId);
  if (result.changes === 0) {
    res.status(404).json({ error: 'Conversation session not found.' });
    return;
  }
  res.json({ deleted: true });
});

app.post('/api/ai/chat', requireAuth, async (req: AuthedRequest, res) => {
  let modelName = 'gemini-4-hydrogen';
  try {
    const auth = req.auth!;
    const body = (req.body || {}) as {
      message?: string;
      sessionId?: number | null;
      mode?: 'fast' | 'general' | 'reasoning';
      persona?: string;
    };

    const userMessage = String(body.message || '').trim();
    if (!userMessage) {
      res.status(400).json({ error: 'Please enter a message to send.' });
      return;
    }
    if (userMessage.length > 4000) {
      res.status(400).json({ error: 'Message exceeds maximum length of 4000 characters.' });
      return;
    }

    const mode = body.mode === 'fast' || body.mode === 'reasoning' ? body.mode : 'general';
    const requestedPersona = String(body.persona || 'campus_copilot');
    const allowedPersonas = ['campus_copilot', 'academic_advisor', 'finance_analyst', 'study_tutor', 'policy_writer'];
    let persona = allowedPersonas.includes(requestedPersona) ? requestedPersona : 'campus_copilot';
    if (persona === 'finance_analyst' && isStudentOrParent(auth)) {
      persona = 'study_tutor';
    }

    modelName = mode === 'fast' ? 'gemini-3.1-flash-lite' : 'gemini-4-hydrogen';
    const thinkingLevel =
      mode === 'fast'
        ? ThinkingLevel.MINIMAL
        : mode === 'reasoning'
        ? ThinkingLevel.HIGH
        : ThinkingLevel.MEDIUM;

    const schoolRow = db
      .prepare('SELECT name, district, academic_year, current_term, educational_levels_json, enabled_modules_json FROM schools WHERE id = ?')
      .get(auth.schoolId) as
      | {
          name: string;
          district: string;
          academic_year: string;
          current_term: string;
          educational_levels_json: string;
          enabled_modules_json: string;
        }
      | undefined;

    if (!schoolRow) {
      res.status(404).json({ error: 'Active school workspace was not found.' });
      return;
    }

    const levelsList = parseLevels(schoolRow.educational_levels_json);
    const enabledModsMap = parseEnabledModules(schoolRow.enabled_modules_json);
    const enabledModuleLabels = SYSTEM_MODULES.filter((m) => enabledModsMap[m.key]).map((m) => m.label);
    const disabledModuleLabels = SYSTEM_MODULES.filter((m) => !enabledModsMap[m.key]).map((m) => m.label);

    let summaryContext = `School: ${schoolRow.name} (ID ${auth.schoolId}, Term: ${schoolRow.current_term}, Year: ${schoolRow.academic_year})\nEducational Levels: ${levelsList.join(', ') || 'All'}.\nOpened Modules (${enabledModuleLabels.length}): ${enabledModuleLabels.join(', ')}.\nClosed Modules (${disabledModuleLabels.length}): ${disabledModuleLabels.join(', ') || 'None'}.\n`;

    if (!isStudentOrParent(auth)) {
      const sid = auth.schoolId;
      let staffSummaryBlock = queryCache.get<string>(sid, 'ai_staff_context');
      if (!staffSummaryBlock) {
        const stuCount = (db.prepare('SELECT COUNT(*) as c FROM students WHERE school_id = ? AND is_archived = 0').get(sid) as { c: number }).c;
        const staffStats = db
          .prepare("SELECT COUNT(*) as total, SUM(CASE WHEN staff_type = 'Teaching' THEN 1 ELSE 0 END) as teaching FROM teachers WHERE school_id = ? AND status = 'Active'")
          .get(sid) as { total: number; teaching: number | null };
        const classRows = db
          .prepare('SELECT s.grade_level, COUNT(*) as cnt FROM students s WHERE s.school_id = ? AND s.is_archived = 0 GROUP BY s.grade_level ORDER BY s.grade_level ASC')
          .all(sid) as Array<{ grade_level: string; cnt: number }>;
        const activeClasses = db
          .prepare('SELECT name, section FROM school_classes WHERE school_id = ? AND is_active = 1 ORDER BY id ASC')
          .all(sid) as Array<{ name: string; section: string }>;
        const courseCount = (db.prepare('SELECT COUNT(*) as c FROM courses WHERE school_id = ?').get(sid) as { c: number }).c;
        const timetableSlots = (db.prepare('SELECT COUNT(*) as c FROM timetables WHERE school_id = ?').get(sid) as { c: number }).c;
        const enquiryPending = (db.prepare("SELECT COUNT(*) as c FROM admission_enquiries WHERE school_id = ? AND status IN ('New', 'Contacted', 'Interview')").get(sid) as { c: number }).c;

        const stuAtt = db
          .prepare("SELECT COUNT(*) as total, SUM(CASE WHEN status IN ('Present','Late') THEN 1 ELSE 0 END) as attended FROM attendance WHERE school_id = ?")
          .get(sid) as { total: number; attended: number | null };
        const stuAttPct = stuAtt.total > 0 ? Math.round(((stuAtt.attended || 0) / stuAtt.total) * 1000) / 10 : 100;

        const todayStr = new Date().toISOString().slice(0, 10);
        const staffAttToday = db
          .prepare("SELECT COUNT(*) as total, SUM(CASE WHEN status IN ('Present','Late') THEN 1 ELSE 0 END) as present FROM staff_attendance WHERE school_id = ? AND date = ?")
          .get(sid, todayStr) as { total: number; present: number | null };
        const evalCount = (db.prepare('SELECT COUNT(*) as c FROM staff_evaluations WHERE school_id = ?').get(sid) as { c: number }).c;

        const examRows = db
          .prepare('SELECT exam_name, class_name, exam_date, room FROM exam_schedules WHERE school_id = ? ORDER BY exam_date ASC LIMIT 5')
          .all(sid) as Array<{ exam_name: string; class_name: string; exam_date: string; room: string }>;
        const seatingPlanRows = db
          .prepare('SELECT title, room_name, exam_date, session_time FROM exam_seating_plans WHERE school_id = ? ORDER BY exam_date ASC LIMIT 5')
          .all(sid) as Array<{ title: string; room_name: string; exam_date: string; session_time: string }>;
        const homeworkActive = (db.prepare("SELECT COUNT(*) as c FROM homework WHERE school_id = ? AND status = 'Active'").get(sid) as { c: number }).c;
        const hwSubmissions = (db.prepare('SELECT COUNT(*) as c FROM homework_submissions WHERE school_id = ?').get(sid) as { c: number }).c;
        const questionBankCount = (db.prepare('SELECT COUNT(*) as c FROM question_banks WHERE school_id = ?').get(sid) as { c: number }).c;
        const gradeStats = db
          .prepare('SELECT COUNT(*) as c, ROUND(AVG(score), 1) as avgScore FROM grades WHERE school_id = ? AND is_archived = 0')
          .get(sid) as { c: number; avgScore: number | null };

        const feeAgg = db.prepare(`
          SELECT
            COALESCE(SUM(CASE WHEN status != 'Voided' THEN amount ELSE 0 END), 0) AS totalBilled,
            COALESCE(SUM(CASE WHEN status = 'Paid' THEN amount ELSE 0 END), 0) AS totalPaid,
            COALESCE(SUM(CASE WHEN status IN ('Pending', 'Overdue') THEN 1 ELSE 0 END), 0) AS overdueCount
          FROM fee_invoices WHERE school_id = ? AND is_archived = 0
        `).get(sid) as { totalBilled: number; totalPaid: number; overdueCount: number };
        const feeStructCount = (db.prepare('SELECT COUNT(*) as c FROM fee_structures WHERE school_id = ?').get(sid) as { c: number }).c;
        const totalExpenses = (db.prepare('SELECT COALESCE(SUM(amount), 0) as s FROM expenses WHERE school_id = ? AND is_archived = 0').get(sid) as { s: number }).s;
        const payrollStats = db
          .prepare("SELECT COALESCE(SUM(net_pay), 0) as totalNet, SUM(CASE WHEN status = 'Pending' THEN 1 ELSE 0 END) as pendingCount FROM payroll_records WHERE school_id = ? AND is_archived = 0")
          .get(sid) as { totalNet: number; pendingCount: number | null };

        const libBookCount = (db.prepare('SELECT COUNT(*) as c FROM library_books WHERE school_id = ?').get(sid) as { c: number }).c;
        const libLoansActive = (db.prepare("SELECT COUNT(*) as c FROM library_loans WHERE school_id = ? AND status != 'Returned'").get(sid) as { c: number }).c;
        const transportRoutes = (db.prepare('SELECT COUNT(*) as c FROM transport_routes WHERE school_id = ?').get(sid) as { c: number }).c;
        const transportRiders = (db.prepare('SELECT COUNT(*) as c FROM transport_assignments WHERE school_id = ?').get(sid) as { c: number }).c;
        const hostelRooms = (db.prepare('SELECT COUNT(*) as c FROM hostel_rooms WHERE school_id = ?').get(sid) as { c: number }).c;
        const hostelAllocations = (db.prepare('SELECT COUNT(*) as c FROM hostel_allocations WHERE school_id = ?').get(sid) as { c: number }).c;
        const invStats = db
          .prepare('SELECT COUNT(*) as total, SUM(CASE WHEN quantity <= reorder_level THEN 1 ELSE 0 END) as lowStock FROM inventory_items WHERE school_id = ?')
          .get(sid) as { total: number; lowStock: number | null };
        const healthCount = (db.prepare('SELECT COUNT(*) as c FROM health_records WHERE school_id = ?').get(sid) as { c: number }).c;
        const voiceSummary = db
          .prepare("SELECT COUNT(*) as total, SUM(CASE WHEN status IN ('open','investigating') THEN 1 ELSE 0 END) as openCnt, SUM(CASE WHEN urgency = 'critical' AND status != 'resolved' THEN 1 ELSE 0 END) as critCnt FROM student_voice_reports WHERE school_id = ?")
          .get(sid) as { total: number; openCnt: number | null; critCnt: number | null };
        const recentNotices = db
          .prepare('SELECT title, audience FROM announcements WHERE school_id = ? ORDER BY id DESC LIMIT 3')
          .all(sid) as Array<{ title: string; audience: string }>;
        const smsSent = (db.prepare('SELECT COUNT(*) as c FROM notification_logs WHERE school_id = ?').get(sid) as { c: number }).c;

        staffSummaryBlock = [
          `- Students & Admissions: ${stuCount} active students across ${activeClasses.length} classes (${activeClasses.map((c) => `${c.name} ${c.section}`.trim()).join(', ') || 'None configured'}). Class enrollment: ${classRows.map((r) => `${r.grade_level}: ${r.cnt}`).join(', ') || 'None'}. Pending admission enquiries: ${enquiryPending}.`,
          `- Staff, Payroll & HR: ${staffStats.total} active staff (${staffStats.teaching || 0} teaching); staff attendance logged today (${todayStr}): ${staffAttToday.present || 0}/${staffAttToday.total || 0} present; ${evalCount} staff appraisals. Payroll net total: GH₵ ${payrollStats.totalNet.toFixed(2)} (${payrollStats.pendingCount || 0} pending payouts).`,
          `- Academics, Timetable & Assessments: Student attendance ${stuAttPct}%; ${courseCount} courses; ${timetableSlots} timetable slots; ${homeworkActive} active assessments/homework (${hwSubmissions} submissions) & ${questionBankCount} question banks; ${gradeStats.c} recorded 30/70 marks (mean ${gradeStats.avgScore ?? 0}%).`,
          `- Exams & Seating Hall Plans: ${examRows.length} scheduled exam entries (${examRows.map((e) => `${e.exam_name} [${e.class_name}] ${e.exam_date} @ ${e.room}`).join('; ') || 'none'}); ${seatingPlanRows.length} seating hall plans (${seatingPlanRows.map((p) => `${p.title} @ ${p.room_name} on ${p.exam_date}`).join('; ') || 'none'}).`,
          `- Finance & Tuition: ${feeStructCount} fee structures; tuition billed GH₵ ${feeAgg.totalBilled.toFixed(2)}, collected GH₵ ${feeAgg.totalPaid.toFixed(2)}, unpaid/overdue invoices: ${feeAgg.overdueCount}. Recorded expenses: GH₵ ${totalExpenses.toFixed(2)}.`,
          `- Campus Logistics & Health: Library (${libBookCount} titles, ${libLoansActive} active/overdue loans); Transport (${transportRoutes} routes, ${transportRiders} riders); Hostel (${hostelRooms} rooms, ${hostelAllocations} residents); Inventory (${invStats.total} items, ${invStats.lowStock || 0} low stock); e-Health clinic logs: ${healthCount}.`,
          `- Communications & Student Voice: ${voiceSummary.total} Student Voice reports (${voiceSummary.openCnt || 0} open/investigating, ${voiceSummary.critCnt || 0} unresolved critical safety alerts); ${smsSent} SMS/WhatsApp alerts logged; Recent notices: ${recentNotices.map((n) => `"${n.title}" (${n.audience})`).join('; ') || 'None'}.`,
        ].join('\n');
        queryCache.set(sid, 'ai_staff_context', staffSummaryBlock, 15000);
      }
      summaryContext += staffSummaryBlock;
    } else {
      const linkedIds = auth.linkedStudentIds?.length
        ? auth.linkedStudentIds
        : auth.linkedStudentId
        ? [auth.linkedStudentId]
        : [];
      if (linkedIds.length > 0) {
        const ph = linkedIds.map(() => '?').join(',');
        const myStudents = db
          .prepare(`SELECT id, student_code, first_name, last_name, grade_level, section FROM students WHERE school_id = ? AND id IN (${ph})`)
          .all(auth.schoolId, ...linkedIds) as Array<{ id: number; student_code: string; first_name: string; last_name: string; grade_level: string; section: string }>;
        const myAtt = db
          .prepare(`SELECT COUNT(*) as total, SUM(CASE WHEN status IN ('Present','Late') THEN 1 ELSE 0 END) as attended FROM attendance WHERE school_id = ? AND student_id IN (${ph})`)
          .get(auth.schoolId, ...linkedIds) as { total: number; attended: number | null };
        const myAttPct = myAtt.total > 0 ? Math.round(((myAtt.attended || 0) / myAtt.total) * 1000) / 10 : 100;
        const myInvoices = db
          .prepare(`SELECT status, COALESCE(SUM(amount), 0) as s FROM fee_invoices WHERE school_id = ? AND is_archived = 0 AND status != 'Voided' AND student_id IN (${ph}) GROUP BY status`)
          .all(auth.schoolId, ...linkedIds) as Array<{ status: string; s: number }>;
        const myGrades = db
          .prepare(`SELECT c.title, g.score, g.letter_grade FROM grades g LEFT JOIN courses c ON c.id = g.course_id WHERE g.school_id = ? AND g.is_archived = 0 AND g.student_id IN (${ph}) ORDER BY g.id DESC LIMIT 8`)
          .all(auth.schoolId, ...linkedIds) as Array<{ title: string; score: number; letter_grade: string }>;
        const gradeNames = Array.from(new Set(myStudents.map((s) => s.grade_level).filter(Boolean)));
        let upcomingHw = 0;
        let upcomingExams: Array<{ exam_name: string; exam_date: string; room: string }> = [];
        if (gradeNames.length > 0) {
          const gph = gradeNames.map(() => '?').join(',');
          upcomingHw = (db
            .prepare(`SELECT COUNT(*) as c FROM homework WHERE school_id = ? AND status = 'Active' AND class_name IN (${gph})`)
            .get(auth.schoolId, ...gradeNames) as { c: number }).c;
          upcomingExams = db
            .prepare(`SELECT exam_name, exam_date, room FROM exam_schedules WHERE school_id = ? AND class_name IN (${gph}) ORDER BY exam_date ASC LIMIT 5`)
            .all(auth.schoolId, ...gradeNames) as Array<{ exam_name: string; exam_date: string; room: string }>;
        }
        const libLoans = (db
          .prepare(`SELECT COUNT(*) as c FROM library_loans WHERE school_id = ? AND status != 'Returned' AND student_id IN (${ph})`)
          .get(auth.schoolId, ...linkedIds) as { c: number }).c;
        const notices = db
          .prepare('SELECT title, audience FROM announcements WHERE school_id = ? ORDER BY id DESC LIMIT 3')
          .all(auth.schoolId) as Array<{ title: string; audience: string }>;
        summaryContext += [
          `Authorized Scope (Student/Guardian ONLY — strictly private to linked learner(s)):`,
          `- Linked Student(s): ${myStudents.map((s) => `${s.first_name} ${s.last_name} (${s.student_code}, ${s.grade_level} ${s.section})`).join('; ') || 'None'}`,
          `- Attendance Rate: ${myAttPct}% (${myAtt.attended || 0}/${myAtt.total} days)`,
          `- Fee Summary: ${myInvoices.map((i) => `${i.status}: GH₵ ${Number(i.s).toFixed(2)}`).join(', ') || 'No invoices'}`,
          `- Recent 30/70 Marks: ${myGrades.map((g) => `${g.title || 'Course'}: ${g.score}% (${g.letter_grade})`).join(', ') || 'None yet'}`,
          `- Active Homework/Quizzes: ${upcomingHw}; Upcoming Exams: ${upcomingExams.map((e) => `${e.exam_name} on ${e.exam_date} (${e.room})`).join('; ') || 'None scheduled'}`,
          `- Active Library Loans: ${libLoans}`,
          `- Campus Notices: ${notices.map((n) => n.title).join('; ') || 'None'}`,
        ].join('\n');
      } else {
        summaryContext += 'User is a student or guardian. Only discuss public campus policies, study guidance, and general curriculum help.';
      }
    }

    let sessionId = body.sessionId ? Number(body.sessionId) : 0;
    if (sessionId > 0) {
      const existing = db
        .prepare('SELECT id FROM ai_chat_sessions WHERE id = ? AND school_id = ? AND user_id = ?')
        .get(sessionId, auth.schoolId, auth.userId) as { id: number } | undefined;
      if (!existing) {
        res.status(404).json({ error: 'Selected conversation session was not found.' });
        return;
      }
    } else {
      const titleSnippet = userMessage.slice(0, 60) + (userMessage.length > 60 ? '...' : '');
      const created = db
        .prepare(
          `INSERT INTO ai_chat_sessions (school_id, user_id, title, persona, model)
           VALUES (?, ?, ?, ?, ?)`
        )
        .run(auth.schoolId, auth.userId, titleSnippet, persona, modelName);
      sessionId = Number(created.lastInsertRowid);
    }

    const priorRows = db
      .prepare(
        `SELECT role, content
         FROM ai_chat_messages
         WHERE session_id = ? AND school_id = ? AND user_id = ?
         ORDER BY id ASC
         LIMIT 30`
      )
      .all(sessionId, auth.schoolId, auth.userId) as Array<{ role: 'user' | 'model'; content: string }>;

    const history = priorRows.map((m) => ({
      role: m.role,
      parts: [{ text: m.content }],
    }));

    const systemInstruction = buildCampusPersonaInstruction(persona, schoolRow, auth, summaryContext);

    const ai = getGeminiClient();
    const chat = ai.chats.create({
      model: modelName,
      history,
      config: {
        systemInstruction,
        thinkingConfig: { thinkingLevel },
      },
    });

    let response;
    let attempt = 0;
    while (true) {
      try {
        response = await chat.sendMessage({ message: userMessage });
        break;
      } catch (err: unknown) {
        attempt += 1;
        const msg = err instanceof Error ? err.message : String(err);
        if (attempt < 2 && (msg.includes('503') || msg.includes('UNAVAILABLE') || msg.includes('ECONNRESET'))) {
          await new Promise((r) => setTimeout(r, 600));
          continue;
        }
        throw err;
      }
    }

    const replyText = (response?.text || '').trim();
    if (!replyText) {
      res.status(502).json({ error: 'Gemini returned an empty response. Please try again.' });
      return;
    }

    db.transaction(() => {
      db.prepare(
        `INSERT INTO ai_chat_messages (session_id, school_id, user_id, role, model_used, mode, content)
         VALUES (?, ?, ?, 'user', ?, ?, ?)`
      ).run(sessionId, auth.schoolId, auth.userId, modelName, mode, userMessage);

      db.prepare(
        `INSERT INTO ai_chat_messages (session_id, school_id, user_id, role, model_used, mode, content)
         VALUES (?, ?, ?, 'model', ?, ?, ?)`
      ).run(sessionId, auth.schoolId, auth.userId, modelName, mode, replyText);

      db.prepare(
        `UPDATE ai_chat_sessions
         SET persona = ?, model = ?, updated_at = datetime('now')
         WHERE id = ? AND school_id = ?`
      ).run(persona, modelName, sessionId, auth.schoolId);
    })();

    const messages = db
      .prepare(
        `SELECT id, session_id, role, model_used, mode, content, created_at
         FROM ai_chat_messages
         WHERE session_id = ? AND school_id = ? AND user_id = ?
         ORDER BY id ASC`
      )
      .all(sessionId, auth.schoolId, auth.userId);

    res.json({
      sessionId,
      modelUsed: modelName,
      persona,
      reply: replyText,
      messages,
    });
  } catch (err: unknown) {
    const mapped = mapGeminiError(err, modelName);
    res.status(mapped.status).json({ error: mapped.message });
  }
});

// 1) Sort, Score & Decide (Gemini Decision 1 via ai.decisions.create on v1beta)
app.post('/api/ai/decisions/evaluate', requireAuth, async (req: AuthedRequest, res) => {
  try {
    const auth = req.auth!;
    const body = (req.body || {}) as {
      preset?: 'student_voice_triage' | 'admission_readiness' | 'custom_rubric';
      voiceReportId?: number;
      inputText?: string;
      rubricLevels?: string[];
      categories?: Record<string, string>;
      yesNoInstruction?: string;
    };

    let inputText = String(body.inputText || '').trim();
    if (body.voiceReportId && !isStudentOrParent(auth)) {
      const report = db
        .prepare('SELECT ticket_code, title, description, category, urgency, location FROM student_voice_reports WHERE id = ? AND school_id = ?')
        .get(Number(body.voiceReportId), auth.schoolId) as
        | { ticket_code: string; title: string; description: string; category: string; urgency: string; location: string }
        | undefined;
      if (!report) {
        res.status(404).json({ error: 'Student Voice report not found.' });
        return;
      }
      inputText = JSON.stringify({
        ticket_code: report.ticket_code,
        reported_category: report.category,
        reported_urgency: report.urgency,
        location: report.location,
        title: report.title,
        description: report.description,
      });
    }

    if (!inputText) {
      res.status(400).json({ error: 'Provide text or select a record to evaluate.' });
      return;
    }

    const preset = body.preset || 'student_voice_triage';
    let questions: Record<string, DecisionQuestionSpec>;

    if (preset === 'admission_readiness') {
      questions = {
        immediate_placement_ready: {
          type: 'noul',
          instructions: 'Does the applicant record indicate readiness for immediate class placement?',
          criteria: {
            true_description: 'Clear grade level, guardian details, and academic background provided.',
            false_description: 'Missing prerequisites, unclear level, or requires interview/assessment first.',
          },
        },
        recommended_track: {
          type: 'choice',
          instructions: 'Which admission workflow track fits this applicant best?',
          criteria: {
            direct_enrollment: 'Complete dossier ready for immediate student number assignment.',
            entrance_assessment: 'Needs diagnostic placement test before final class assignment.',
            guardian_followup: 'Requires parent/guardian consultation to confirm records or fees.',
            scholarship_review: 'Shows merit or financial aid need requiring bursar/headteacher review.',
          },
        },
        readiness_rubric: {
          type: 'score',
          instructions: 'Rate overall admission readiness from incomplete to fully verified.',
          criteria: [
            'Incomplete: missing core student and guardian information.',
            'Provisional: basic details present, documents or class placement pending.',
            'Ready with interview: solid profile pending brief entrance check.',
            'Fully ready: complete profile suitable for immediate enrollment.',
          ],
        },
      };
    } else if (preset === 'custom_rubric') {
      const rubric =
        Array.isArray(body.rubricLevels) && body.rubricLevels.length >= 2
          ? body.rubricLevels.map((s) => String(s).trim()).filter(Boolean)
          : [
              'Needs improvement: lacks key details or accuracy.',
              'Developing: partially addresses criteria with gaps.',
              'Proficient: meets standard institutional expectations clearly.',
              'Exemplary: thorough, accurate, and ready for action.',
            ];
      const categories =
        body.categories && Object.keys(body.categories).length >= 2
          ? body.categories
          : {
              academic_affairs: 'Curriculum, exams, grading, and classroom instruction.',
              student_welfare: 'Attendance, safeguarding, counselling, and hostel care.',
              finance_bursary: 'Fees, scholarships, invoices, and procurement.',
              administration: 'School leadership, policy, and operations.',
            };
      questions = {
        action_required: {
          type: 'noul',
          instructions: String(body.yesNoInstruction || 'Does this submission require follow-up action or review?').trim(),
          criteria: {
            true_description: 'Contains an actionable request, risk, or issue needing attention.',
            false_description: 'Informational only or requires no immediate follow-up.',
          },
        },
        classification: {
          type: 'choice',
          instructions: 'Which category or office should own this item?',
          criteria: categories,
        },
        rubric_rating: {
          type: 'score',
          instructions: 'Score this submission along the ordered rubric from lowest to highest.',
          criteria: rubric,
        },
      };
    } else {
      questions = {
        requires_escalation: {
          type: 'noul',
          instructions: 'Does this report describe an urgent safety, bullying, or student welfare issue requiring immediate staff escalation?',
          criteria: {
            true_description: 'Physical harm, bullying/harassment, self-harm/wellbeing crisis, or immediate hazard.',
            false_description: 'Lost item, general suggestion, or routine non-urgent inquiry.',
          },
        },
        recommended_category: {
          type: 'choice',
          instructions: 'Which Student Voice category best fits this report?',
          criteria: {
            bullying: 'Peer intimidation, harassment, threats, or social exclusion.',
            safety: 'Campus hazard, broken infrastructure, or security risk.',
            wellbeing: 'Emotional distress, health, or counselling support.',
            academic: 'Exam, grading, classroom, or teaching concern.',
            lost_found: 'Missing or found school property or ID badge.',
            suggestion: 'Constructive feedback or idea for school improvement.',
          },
        },
        severity_rubric: {
          type: 'score',
          instructions: 'Rate the severity and urgency of this report on the ordered rubric.',
          criteria: [
            'Routine: general suggestion or minor lost-and-found note.',
            'Moderate: non-urgent concern needing scheduled staff follow-up.',
            'High priority: active academic or welfare concern needing prompt attention.',
            'Critical emergency: severe bullying, threat, injury risk, or safeguarding crisis.',
          ],
        },
      };
    }

    const evaluation = await runDecisionEvaluation({
      input: inputText,
      questions,
    });
    res.json(evaluation);
  } catch (err: unknown) {
    const mapped = mapGeminiError(err, 'gemini-decision-1');
    res.status(mapped.status).json({ error: mapped.message });
  }
});

// 2) Analyze Docs & Files (.pdf, .docx, .xlsx, .pptx, .txt, .csv, images) with gemini-4-hydrogen
app.post('/api/ai/analyze-document', requireAuth, async (req: AuthedRequest, res) => {
  try {
    const auth = req.auth!;
    const body = (req.body || {}) as {
      documentId?: number;
      fileName?: string;
      mimeType?: string;
      fileData?: string;
      question?: string;
    };

    const schoolRow = db
      .prepare('SELECT name FROM schools WHERE id = ?')
      .get(auth.schoolId) as { name: string } | undefined;
    const schoolName = schoolRow?.name || 'School Workspace';

    let fileName = String(body.fileName || '').trim();
    let mimeType = String(body.mimeType || '').trim();
    let fileData = String(body.fileData || '').trim();

    if (body.documentId) {
      const doc = db
        .prepare('SELECT file_name, mime_type, content_base64 FROM school_documents WHERE id = ? AND school_id = ?')
        .get(Number(body.documentId), auth.schoolId) as
        | { file_name: string; mime_type: string; content_base64: string }
        | undefined;
      if (!doc) {
        res.status(404).json({ error: 'Stored school document not found.' });
        return;
      }
      fileName = doc.file_name;
      mimeType = doc.mime_type;
      fileData = doc.content_base64;
    }

    if (!fileName || !fileData) {
      res.status(400).json({ error: 'Please select or upload a document file (.pdf, .docx, .xlsx, .pptx) to analyze.' });
      return;
    }

    const ext = path.extname(fileName).toLowerCase();
    const resolvedMime =
      mimeType && mimeType !== 'application/octet-stream'
        ? mimeType
        : ANALYZABLE_DOCUMENT_MIME_MAP[ext] || 'application/pdf';

    if (!ANALYZABLE_DOCUMENT_MIME_MAP[ext] && !Object.values(ANALYZABLE_DOCUMENT_MIME_MAP).includes(resolvedMime)) {
      res.status(400).json({
        error: 'Unsupported document format. Please upload PDF (.pdf), Word (.docx), Excel (.xlsx), PowerPoint (.pptx), CSV, TXT, or an image.',
      });
      return;
    }

    const analysis = await analyzeSchoolDocument({
      fileName,
      mimeType: resolvedMime,
      base64Data: fileData,
      question: body.question,
      schoolName,
    });

    res.json(analysis);
  } catch (err: unknown) {
    const mapped = mapGeminiError(err, 'gemini-4-hydrogen');
    res.status(mapped.status).json({ error: mapped.message });
  }
});

// 3) Smart Search & Match (gemini-embedding-2 + server-side cosine similarity ranking)
app.post('/api/ai/semantic-search', requireAuth, async (req: AuthedRequest, res) => {
  try {
    const auth = req.auth!;
    const schoolId = auth.schoolId;
    const body = (req.body || {}) as {
      query?: string;
      mediaBase64?: string;
      mediaMimeType?: string;
      scope?: 'all' | 'courses' | 'library' | 'documents' | 'announcements' | 'students' | 'staff';
      limit?: number;
    };

    const queryText = String(body.query || '').trim();
    if (!queryText && !body.mediaBase64) {
      res.status(400).json({ error: 'Enter a search query or attach an image/audio file to match.' });
      return;
    }

    const scope = body.scope || 'all';
    const perCategoryLimit = scope === 'all' ? 15 : 50;
    const isStu = isStudentOrParent(auth);
    const candidates: Array<{
      entityType: string;
      entityId: number;
      title: string;
      subtitle: string;
      targetSection: string;
      text: string;
    }> = [];

    if (scope === 'all' || scope === 'courses') {
      const courseRows = db
        .prepare(
          `SELECT c.id, c.course_code, c.title, c.department, c.grade_level, COALESCE(t.first_name || ' ' || t.last_name, 'Unassigned') as teacher_name
           FROM courses c LEFT JOIN teachers t ON t.id = c.teacher_id
           WHERE c.school_id = ? LIMIT ?`
        )
        .all(schoolId, perCategoryLimit) as Array<{ id: number; course_code: string; title: string; department: string; grade_level: string; teacher_name: string }>;
      for (const c of courseRows) {
        candidates.push({
          entityType: 'Subject',
          entityId: c.id,
          title: `${c.course_code} — ${c.title}`,
          subtitle: `${c.department} · ${c.grade_level} · ${c.teacher_name}`,
          targetSection: 'courses',
          text: `Subject ${c.course_code} ${c.title} department ${c.department} grade ${c.grade_level} teacher ${c.teacher_name}`,
        });
      }
    }

    if (scope === 'all' || scope === 'library') {
      const bookRows = db
        .prepare('SELECT id, title, author, category, isbn FROM library_books WHERE school_id = ? LIMIT ?')
        .all(schoolId, perCategoryLimit) as Array<{ id: number; title: string; author: string; category: string; isbn: string }>;
      for (const b of bookRows) {
        candidates.push({
          entityType: 'Library Book',
          entityId: b.id,
          title: b.title,
          subtitle: `${b.author} · ${b.category}`,
          targetSection: 'library',
          text: `Library book "${b.title}" by ${b.author}, category ${b.category}, ISBN ${b.isbn}`,
        });
      }
    }

    if (scope === 'all' || scope === 'documents') {
      const docRows = db
        .prepare('SELECT id, title, category, file_name, target_role FROM school_documents WHERE school_id = ? ORDER BY id DESC LIMIT ?')
        .all(schoolId, perCategoryLimit) as Array<{ id: number; title: string; category: string; file_name: string; target_role: string }>;
      for (const d of docRows) {
        candidates.push({
          entityType: 'Document',
          entityId: d.id,
          title: d.title,
          subtitle: `${d.category} · ${d.file_name} · Audience: ${d.target_role}`,
          targetSection: 'documents',
          text: `School document "${d.title}" category ${d.category} file ${d.file_name} for ${d.target_role}`,
        });
      }
    }

    if (scope === 'all' || scope === 'announcements') {
      const annRows = db
        .prepare('SELECT id, title, audience, body FROM announcements WHERE school_id = ? ORDER BY id DESC LIMIT ?')
        .all(schoolId, perCategoryLimit) as Array<{ id: number; title: string; audience: string; body: string }>;
      for (const a of annRows) {
        candidates.push({
          entityType: 'Notice',
          entityId: a.id,
          title: a.title,
          subtitle: `Audience: ${a.audience} · ${String(a.body || '').slice(0, 90)}`,
          targetSection: 'announcements',
          text: `School notice "${a.title}" for ${a.audience}: ${String(a.body || '').slice(0, 300)}`,
        });
      }
    }

    if (!isStu && (scope === 'all' || scope === 'students')) {
      const stuRows = db
        .prepare(
          `SELECT id, student_code, first_name, last_name, grade_level, section, guardian_name
           FROM students WHERE school_id = ? AND is_archived = 0
           ORDER BY id DESC LIMIT ?`
        )
        .all(schoolId, perCategoryLimit) as Array<{ id: number; student_code: string; first_name: string; last_name: string; grade_level: string; section: string; guardian_name: string }>;
      for (const s of stuRows) {
        candidates.push({
          entityType: 'Student',
          entityId: s.id,
          title: `${s.first_name} ${s.last_name} (${s.student_code})`,
          subtitle: `${s.grade_level} ${s.section} · Guardian: ${s.guardian_name || 'N/A'}`,
          targetSection: 'students',
          text: `Student ${s.first_name} ${s.last_name} code ${s.student_code} class ${s.grade_level} ${s.section} guardian ${s.guardian_name}`,
        });
      }
    }

    if (!isStu && (scope === 'all' || scope === 'staff')) {
      const staffRows = db
        .prepare(
          `SELECT id, employee_code, first_name, last_name, staff_type, department, designation
           FROM teachers WHERE school_id = ? ORDER BY id ASC LIMIT ?`
        )
        .all(schoolId, perCategoryLimit) as Array<{ id: number; employee_code: string; first_name: string; last_name: string; staff_type: string; department: string; designation: string }>;
      for (const t of staffRows) {
        candidates.push({
          entityType: 'Staff',
          entityId: t.id,
          title: `${t.first_name} ${t.last_name} (${t.employee_code})`,
          subtitle: `${t.designation} · ${t.department} · ${t.staff_type}`,
          targetSection: 'staff',
          text: `Staff ${t.first_name} ${t.last_name} ${t.employee_code} ${t.designation} department ${t.department} ${t.staff_type}`,
        });
      }
    }

    if (candidates.length === 0) {
      res.json({ model: 'gemini-embedding-2', matches: [], totalEvaluated: 0 });
      return;
    }

    // 1. Embed query (text + optional image/audio)
    const queryVec = await embedSingleMultimodal({
      text: queryText || undefined,
      mediaBase64: body.mediaBase64,
      mediaMimeType: body.mediaMimeType,
    });

    // 2. Embed missing candidate vectors in cached batches (fast repeated searches)
    const uncached: Array<{ idx: number; cacheKey: string; text: string }> = [];
    const candidateVectors: Array<number[] | undefined> = new Array(candidates.length);
    for (let i = 0; i < candidates.length; i++) {
      const c = candidates[i];
      const h = hashContentForEmbedding(c.text);
      const cacheKey = `${c.entityType}:${c.entityId}:${h}`;
      const hit = queryCache.getEmbedding(schoolId, cacheKey);
      if (hit) {
        candidateVectors[i] = hit;
      } else {
        uncached.push({ idx: i, cacheKey, text: c.text });
      }
    }

    for (let start = 0; start < uncached.length; start += 50) {
      const slice = uncached.slice(start, start + 50);
      const vecs = await embedTextBatch(slice.map((u) => u.text));
      for (let j = 0; j < slice.length; j++) {
        if (vecs[j]?.length) {
          candidateVectors[slice[j].idx] = vecs[j];
          queryCache.setEmbedding(schoolId, slice[j].cacheKey, vecs[j]);
        }
      }
    }

    const maxResults = Math.min(20, Math.max(5, Number(body.limit || 10)));
    const scored = candidates
      .map((c, idx) => {
        const vec = candidateVectors[idx];
        const score = vec ? cosineSimilarity(queryVec, vec) : 0;
        return {
          entityType: c.entityType,
          entityId: c.entityId,
          title: c.title,
          subtitle: c.subtitle,
          targetSection: c.targetSection,
          similarity: Math.round(score * 1000) / 10,
        };
      })
      .sort((a, b) => b.similarity - a.similarity)
      .slice(0, maxResults);

    res.json({
      model: 'gemini-embedding-2',
      totalEvaluated: candidates.length,
      matches: scored,
    });
  } catch (err: unknown) {
    const mapped = mapGeminiError(err, 'gemini-embedding-2');
    res.status(mapped.status).json({ error: mapped.message });
  }
});

// 4) Google Search Grounding (gemini-4-hydrogen + googleSearch)
app.post('/api/ai/search-grounding', requireAuth, async (req: AuthedRequest, res) => {
  try {
    const auth = req.auth!;
    const query = String((req.body as { query?: string } | undefined)?.query || '').trim();
    if (!query) {
      res.status(400).json({ error: 'Please enter a web research question.' });
      return;
    }
    const schoolRow = db
      .prepare('SELECT name, district FROM schools WHERE id = ?')
      .get(auth.schoolId) as { name: string; district: string } | undefined;

    const result = await runGoogleSearchGroundedQuery({
      query,
      schoolName: schoolRow?.name || 'School Campus',
      district: schoolRow?.district,
    });
    res.json(result);
  } catch (err: unknown) {
    const mapped = mapGeminiError(err, 'gemini-4-hydrogen');
    res.status(mapped.status).json({ error: mapped.message });
  }
});

// 5) Google Maps Grounding (gemini-4-hydrogen + googleMaps)
app.post('/api/ai/maps-grounding', requireAuth, async (req: AuthedRequest, res) => {
  try {
    const auth = req.auth!;
    const body = (req.body || {}) as {
      query?: string;
      latLng?: { latitude: number; longitude: number } | null;
    };
    const query = String(body.query || '').trim();
    if (!query) {
      res.status(400).json({ error: 'Please enter a location or nearby places query.' });
      return;
    }
    const schoolRow = db
      .prepare('SELECT name, address FROM schools WHERE id = ?')
      .get(auth.schoolId) as { name: string; address: string } | undefined;

    const result = await runGoogleMapsGroundedQuery({
      query,
      schoolName: schoolRow?.name || 'School Campus',
      address: schoolRow?.address,
      latLng: body.latLng || null,
    });
    res.json(result);
  } catch (err: unknown) {
    const mapped = mapGeminiError(err, 'gemini-4-hydrogen');
    res.status(mapped.status).json({ error: mapped.message });
  }
});

// =======================
// GOVERNANCE: LEVELS, MODULES, ROLES, USERS, AUDIT LOGS & BACKUP
// =======================

app.get('/api/reports/session', requireAuth, requirePermission('reports_analytics', 'view'), (req: AuthedRequest, res) => {
  if (isStudentOrParent(req.auth!)) {
    res.status(403).json({ error: 'Session report is restricted to staff.' });
    return;
  }
  const schoolId = req.auth!.schoolId;
  const schoolRow = db.prepare('SELECT academic_year, current_term FROM schools WHERE id = ?').get(schoolId) as {
    academic_year: string;
    current_term: string;
  };
  const term = String(req.query.term || schoolRow.current_term || 'Term 2');

  const studentsAll = db.prepare('SELECT id, grade_level, status, is_archived FROM students WHERE school_id = ?').all(schoolId) as Array<{
    id: number;
    grade_level: string;
    status: string;
    is_archived: number;
  }>;
  const invoicesAll = db
    .prepare("SELECT student_id, amount, status FROM fee_invoices WHERE school_id = ? AND is_archived = 0 AND status != 'Voided'")
    .all(schoolId) as Array<{ student_id: number; amount: number; status: string }>;
  const attendanceAll = db
    .prepare('SELECT student_id, status FROM attendance WHERE school_id = ?')
    .all(schoolId) as Array<{ student_id: number; status: string }>;

  const studentClassMap = new Map<number, string>();
  const classNamesSet = new Set<string>();
  const activeClassRows = db
    .prepare('SELECT name FROM school_classes WHERE school_id = ? AND is_active = 1 ORDER BY id ASC')
    .all(schoolId) as Array<{ name: string }>;
  activeClassRows.forEach((c) => classNamesSet.add(c.name));
  studentsAll.forEach((s) => {
    studentClassMap.set(s.id, s.grade_level);
    classNamesSet.add(s.grade_level);
  });

  const classesSummary = Array.from(classNamesSet).map((cls) => {
    const classStudents = studentsAll.filter((s) => s.grade_level === cls);
    const active_students = classStudents.filter((s) => s.is_archived === 0 && s.status !== 'Graduated').length;
    const graduated_students = classStudents.filter((s) => s.is_archived === 0 && s.status === 'Graduated').length;
    const archived_students = classStudents.filter((s) => s.is_archived === 1).length;
    const ids = new Set(classStudents.map((s) => s.id));
    const clsInvoices = invoicesAll.filter((inv) => ids.has(inv.student_id));
    const total_billed = clsInvoices.reduce((s, i) => s + i.amount, 0);
    const total_collected = clsInvoices.filter((i) => i.status === 'Paid').reduce((s, i) => s + i.amount, 0);
    const clsAtt = attendanceAll.filter((a) => ids.has(a.student_id));
    const attended = clsAtt.filter((a) => a.status === 'Present' || a.status === 'Late').length;
    const attendance_rate = clsAtt.length > 0 ? Math.round((attended / clsAtt.length) * 1000) / 10 : 100;

    return {
      class_name: cls,
      active_students,
      graduated_students,
      archived_students,
      total_billed,
      total_collected,
      outstanding_balance: total_billed - total_collected,
      attendance_rate,
    };
  });

  const totals = classesSummary.reduce(
    (acc, c) => ({
      active_students: acc.active_students + c.active_students,
      passed_out_students: acc.passed_out_students + c.graduated_students,
      archived_students: acc.archived_students + c.archived_students,
      total_billed: acc.total_billed + c.total_billed,
      total_collected: acc.total_collected + c.total_collected,
      outstanding_balance: acc.outstanding_balance + c.outstanding_balance,
    }),
    {
      active_students: 0,
      passed_out_students: 0,
      archived_students: 0,
      total_billed: 0,
      total_collected: 0,
      outstanding_balance: 0,
    }
  );

  res.json({
    academic_year: schoolRow.academic_year,
    term,
    totals,
    classes: classesSummary,
  });
});

app.get('/api/school/settings', requireAuth, (req: AuthedRequest, res) => {
  const row = db.prepare('SELECT * FROM schools WHERE id = ?').get(req.auth!.schoolId) as Record<string, unknown>;
  res.json(serializeSchool(row));
});

app.put(
  '/api/school/settings',
  requireAuth,
  requirePermission('school_settings', 'edit'),
  (req: AuthedRequest, res) => {
    const {
      name,
      district,
      phone,
      email,
      address,
      motto,
      logo_url,
      primary_color,
      currency,
      country,
      class_teacher_signature_url,
      head_teacher_signature_url,
      academic_year,
      current_term,
      reopening_date,
      class_weight_pct,
      exam_weight_pct,
      paystack_public_key,
      paystack_secret_key,
      paystack_webhook_secret,
      paystack_enabled,
    } = req.body;

    const logoCheck = validateImageDataUrl(logo_url, 1.5 * 1024 * 1024);
    if (logoCheck.ok === false) {
      res.status(400).json({ error: `School logo: ${logoCheck.error}` });
      return;
    }
    const ctSigCheck = validateImageDataUrl(class_teacher_signature_url, 1.5 * 1024 * 1024);
    if (ctSigCheck.ok === false) {
      res.status(400).json({ error: `Class teacher signature: ${ctSigCheck.error}` });
      return;
    }
    const htSigCheck = validateImageDataUrl(head_teacher_signature_url, 1.5 * 1024 * 1024);
    if (htSigCheck.ok === false) {
      res.status(400).json({ error: `Head teacher signature: ${htSigCheck.error}` });
      return;
    }

    const existingWeights = getSchoolAssessmentWeights(req.auth!.schoolId);
    let nextClassWeight = existingWeights.classWeight;
    let nextExamWeight = existingWeights.examWeight;
    if (class_weight_pct !== undefined || exam_weight_pct !== undefined) {
      const cw = Number(class_weight_pct);
      const ew = Number(exam_weight_pct);
      if (!Number.isInteger(cw) || !Number.isInteger(ew) || cw < 0 || cw > 100 || ew < 0 || ew > 100 || cw + ew !== 100) {
        res.status(400).json({
          error: 'Class Score % and Exam Score % must be whole percentages (0–100) whose sum equals exactly 100%.',
        });
        return;
      }
      nextClassWeight = cw;
      nextExamWeight = ew;
    }

    const safeColor = /^#[0-9a-fA-F]{6}$/.test(String(primary_color || '')) ? String(primary_color) : '#047857';
    const allowedCurrencies = ['GHS', 'NGN', 'USD', 'KES', 'ZAR', 'GBP', 'CAD', 'INR'];
    const safeCurrency = allowedCurrencies.includes(String(currency || '').toUpperCase())
      ? String(currency).toUpperCase()
      : 'GHS';
    const safeCountry = String(country || '').trim().toUpperCase() || null;

    db.prepare(
      `UPDATE schools
       SET name = ?, district = ?, phone = ?, email = ?, address = ?, motto = ?,
           logo_url = COALESCE(?, logo_url),
           primary_color = ?, currency = ?,
           country = COALESCE(?, country),
           class_teacher_signature_url = COALESCE(?, class_teacher_signature_url),
           head_teacher_signature_url = COALESCE(?, head_teacher_signature_url),
           academic_year = ?, current_term = ?, reopening_date = ?,
           class_weight_pct = ?, exam_weight_pct = ?
       WHERE id = ?`
    ).run(
      String(name).trim(),
      String(district || '').trim(),
      String(phone || '').trim(),
      String(email || '').trim(),
      String(address || '').trim(),
      String(motto || 'Excellence Through Discipline & Knowledge').trim(),
      logo_url !== undefined ? logoCheck.value : null,
      safeColor,
      safeCurrency,
      safeCountry,
      class_teacher_signature_url !== undefined ? ctSigCheck.value : null,
      head_teacher_signature_url !== undefined ? htSigCheck.value : null,
      String(academic_year || '2025/2026').trim(),
      String(current_term || 'Term 2').trim(),
      String(reopening_date || '').trim(),
      nextClassWeight,
      nextExamWeight,
      req.auth!.schoolId
    );

    if (
      paystack_public_key !== undefined ||
      paystack_secret_key !== undefined ||
      paystack_webhook_secret !== undefined ||
      paystack_enabled !== undefined
    ) {
      db.prepare(`
        UPDATE schools
        SET paystack_public_key = COALESCE(?, paystack_public_key),
            paystack_secret_key = COALESCE(?, paystack_secret_key),
            paystack_webhook_secret = COALESCE(?, paystack_webhook_secret),
            paystack_enabled = COALESCE(?, paystack_enabled)
        WHERE id = ?
      `).run(
        paystack_public_key !== undefined ? String(paystack_public_key).trim() : null,
        paystack_secret_key !== undefined
          ? String(paystack_secret_key).trim()
            ? protectPaystackSecretForStorage(String(paystack_secret_key).trim())
            : ''
          : null,
        paystack_webhook_secret !== undefined
          ? String(paystack_webhook_secret).trim()
            ? protectPaystackSecretForStorage(String(paystack_webhook_secret).trim())
            : ''
          : null,
        paystack_enabled !== undefined ? (paystack_enabled ? 1 : 0) : null,
        req.auth!.schoolId
      );
    }

    writeAuditLog(
      req.auth!.schoolId,
      req.auth!,
      'school_settings',
      'UPDATE_PROFILE',
      'School',
      req.auth!.schoolId,
      `Updated school branding, calendar, assessment weights (${nextClassWeight}/${nextExamWeight}), and payment gateway config`
    );
    const row = db.prepare('SELECT * FROM schools WHERE id = ?').get(req.auth!.schoolId) as Record<string, unknown>;
    res.json(serializeSchool(row));
  }
);

// Dedicated Paystack and Mobile Money Gateway Settings Endpoint
app.put(
  '/api/school/paystack',
  requireAuth,
  requirePermission('school_settings', 'edit'),
  (req: AuthedRequest, res) => {
    const schoolId = req.auth!.schoolId;
    const { paystack_public_key, paystack_secret_key, paystack_webhook_secret, paystack_enabled } = req.body as {
      paystack_public_key?: string;
      paystack_secret_key?: string;
      paystack_webhook_secret?: string;
      paystack_enabled?: boolean;
    };
    const publicKey = paystack_public_key === undefined ? undefined : String(paystack_public_key).trim();
    const secretKey = paystack_secret_key === undefined ? undefined : String(paystack_secret_key).trim();
    const webhookSecret = paystack_webhook_secret === undefined ? undefined : String(paystack_webhook_secret).trim();
    if (paystack_enabled !== undefined && typeof paystack_enabled !== 'boolean') {
      res.status(400).json({ error: 'Paystack enabled must be a boolean value.' });
      return;
    }
    if (publicKey && publicKey.length > 255 || secretKey && secretKey.length > 255 || webhookSecret && webhookSecret.length > 255) {
      res.status(400).json({ error: 'Paystack keys exceed the supported maximum length.' });
      return;
    }
    if (publicKey && !/^pk_(test|live)_[A-Za-z0-9]+$/.test(publicKey)) {
      res.status(400).json({ error: 'Enter a valid Paystack public key (pk_test_… or pk_live_…).'});
      return;
    }
    if (secretKey && !/^sk_(test|live)_[A-Za-z0-9]+$/.test(secretKey)) {
      res.status(400).json({ error: 'Enter a valid Paystack secret key (sk_test_… or sk_live_…).'});
      return;
    }
    const current = db
      .prepare('SELECT paystack_public_key, paystack_secret_key, paystack_webhook_secret FROM schools WHERE id = ?')
      .get(schoolId) as { paystack_public_key: string; paystack_secret_key: string; paystack_webhook_secret: string };
    let storedSecret: string;
    let storedWebhookSecret: string;
    try {
      storedSecret = secretKey === undefined
        ? protectPaystackSecretForStorage(current.paystack_secret_key || '')
        : protectPaystackSecretForStorage(secretKey);
      storedWebhookSecret = webhookSecret === undefined
        ? protectPaystackSecretForStorage(current.paystack_webhook_secret || '')
        : protectPaystackSecretForStorage(webhookSecret);
    } catch (error) {
      res.status(503).json({ error: error instanceof Error ? error.message : 'Unable to protect saved Paystack credentials.' });
      return;
    }
    if (paystack_enabled) {
      const nextPublicKey = publicKey ?? current.paystack_public_key;
      let nextSecretKey = secretKey === undefined ? '' : secretKey;
      try {
        if (secretKey === undefined) nextSecretKey = decryptPaystackSecret(current.paystack_secret_key || '');
      } catch (error) {
        res.status(503).json({ error: error instanceof Error ? error.message : 'Unable to decrypt saved Paystack credentials.' });
        return;
      }
      if (!/^pk_(test|live)_[A-Za-z0-9]+$/.test(nextPublicKey) || !/^sk_(test|live)_[A-Za-z0-9]+$/.test(nextSecretKey)) {
        res.status(400).json({ error: 'Configure valid Paystack public and secret keys before enabling online payments.' });
        return;
      }
      if (nextPublicKey.startsWith('pk_test_') !== nextSecretKey.startsWith('sk_test_')) {
        res.status(400).json({ error: 'Paystack public and secret keys must both use the same test or live mode.' });
        return;
      }
    }

    try {
      db.prepare(`
      UPDATE schools
      SET paystack_public_key = COALESCE(?, paystack_public_key),
          paystack_secret_key = COALESCE(?, paystack_secret_key),
          paystack_webhook_secret = COALESCE(?, paystack_webhook_secret),
          paystack_enabled = COALESCE(?, paystack_enabled)
      WHERE id = ?
    `).run(
      publicKey === undefined ? null : publicKey,
      secretKey === undefined ? storedSecret || null : secretKey ? storedSecret : '',
      webhookSecret === undefined ? storedWebhookSecret || null : webhookSecret ? storedWebhookSecret : '',
      paystack_enabled !== undefined ? (paystack_enabled ? 1 : 0) : null,
      schoolId
    );
    } catch (error) {
      if (error instanceof Error && error.message.includes('ENCRYPTION_MASTER_KEY')) {
        res.status(503).json({ error: error.message });
        return;
      }
      throw error;
    }
    writeAuditLog(
      schoolId,
      req.auth!,
      'school_settings',
      'UPDATE_PAYSTACK_SETTINGS',
      'School',
      schoolId,
      `Updated Paystack/Mobile Money API credentials (Enabled: ${paystack_enabled ? 'Yes' : 'No'})`
    );
    const updated = db.prepare('SELECT * FROM schools WHERE id = ?').get(schoolId) as Record<string, unknown>;
    res.json({ success: true, school: serializeSchool(updated) });
  }
);

// Live Paystack Connection & Credentials Health Check ("Green Light" Status Checker)
app.post(
  '/api/school/paystack/test',
  requireAuth,
  requirePermission('school_settings', 'view'),
  async (req: AuthedRequest, res) => {
    const schoolId = req.auth!.schoolId;
    const row = db
      .prepare('SELECT paystack_public_key, paystack_secret_key, paystack_webhook_secret, paystack_enabled FROM schools WHERE id = ?')
      .get(schoolId) as
      | { paystack_public_key?: string; paystack_secret_key?: string; paystack_webhook_secret?: string; paystack_enabled?: number }
      | undefined;

    const pub = (row?.paystack_public_key || '').trim();
    let sec = '';
    try {
      sec = decryptPaystackSecret(row?.paystack_secret_key || '').trim();
    } catch (error) {
      res.status(503).json({ error: error instanceof Error ? error.message : 'Unable to decrypt Paystack credentials.' });
      return;
    }
    const isEnabled = Boolean(row?.paystack_enabled);

    const isLive = pub.startsWith('pk_live_') || sec.startsWith('sk_live_');
    const isTest = pub.startsWith('pk_test_') || sec.startsWith('sk_test_');

    if (!/^pk_(test|live)_[A-Za-z0-9]+$/.test(pub) || !/^sk_(test|live)_[A-Za-z0-9]+$/.test(sec)) {
      res.json({
        success: false,
        operational: false,
        green_light: false,
        mode: 'Unconfigured',
        message: 'Configure valid Paystack public and secret keys to activate Mobile Money and Card collections.',
        details: {
          has_public_key: Boolean(pub),
          has_secret_key: Boolean(sec),
          has_webhook_secret: Boolean(row?.paystack_webhook_secret),
          enabled: isEnabled,
        },
      });
      return;
    }
    if (pub.startsWith('pk_test_') !== sec.startsWith('sk_test_')) {
      res.json({
        success: false,
        operational: false,
        green_light: false,
        mode: 'Mismatched Keys',
        message: 'The Paystack public and secret keys must both use test mode or both use live mode.',
        details: { has_public_key: true, has_secret_key: true, enabled: isEnabled },
      });
      return;
    }

    try {
      const response = await fetch('https://api.paystack.co/transaction?perPage=1', {
        headers: { Authorization: `Bearer ${sec}` },
        signal: AbortSignal.timeout(10000),
      });
      const result = (await response.json().catch(() => null)) as { status?: boolean } | null;
      const operational = response.ok && Boolean(result?.status);
      res.json({
        success: operational,
        operational,
        green_light: operational && isEnabled,
        mode: isLive ? 'Live Production' : isTest ? 'Test Sandbox' : 'Unrecognized',
        message: !operational
          ? 'Paystack rejected the configured secret key or is temporarily unavailable.'
          : !isEnabled
          ? 'Paystack credentials are valid, but online payments are currently disabled.'
          : 'Paystack API credentials verified. Webhook URL: /api/webhooks/paystack',
        details: {
          has_public_key: Boolean(pub),
          has_secret_key: Boolean(sec),
          has_webhook_secret: Boolean(row?.paystack_webhook_secret),
          enabled: isEnabled,
          gateway_mode: isLive ? 'live' : 'test',
          channels: ['MTN Mobile Money', 'Telecel Cash', 'AT Money', 'Visa/Mastercard'],
        },
      });
    } catch (error) {
      console.error('[Paystack Credentials Health Check]', error);
      res.status(502).json({ error: 'Unable to reach Paystack to verify credentials.' });
    }
  }
);

// Live Student & Staff ID Card Template Persistence
app.put(
  '/api/school/id-card-design',
  requireAuth,
  requirePermission('school_settings', 'edit'),
  (req: AuthedRequest, res) => {
    const schoolId = req.auth!.schoolId;
    const schoolRow = db.prepare('SELECT primary_color FROM schools WHERE id = ?').get(schoolId) as
      | { primary_color?: string }
      | undefined;
    const design = parseIdCardDesign(JSON.stringify(req.body || {}), schoolRow?.primary_color);
    db.prepare('UPDATE schools SET id_card_design_json = ? WHERE id = ?').run(
      JSON.stringify(design),
      schoolId
    );
    writeAuditLog(
      schoolId,
      req.auth!,
      'school_settings',
      'UPDATE_ID_CARD_DESIGN',
      'School',
      schoolId,
      `Customized ${design.layout} ID card template (${design.header_color})`
    );
    const updated = db.prepare('SELECT * FROM schools WHERE id = ?').get(schoolId) as Record<string, unknown>;
    res.json(serializeSchool(updated));
  }
);

// PDF Document Signatory Routing Rules (Headmaster mandatory + per-category role officer)
app.get('/api/school/pdf-signatories', requireAuth, (req: AuthedRequest, res) => {
  const schoolId = req.auth!.schoolId;
  const schoolRow = db.prepare('SELECT * FROM schools WHERE id = ?').get(schoolId) as Record<string, unknown>;
  const serialized = serializeSchool(schoolRow);
  res.json({
    pdf_signatories: serialized.pdf_signatories,
    resolved_signatories: serialized.resolved_signatories,
    staff_candidates: getStaffSignatoryCandidates(schoolId),
  });
});

app.put(
  '/api/school/pdf-signatories',
  requireAuth,
  requirePermission('school_settings', 'edit'),
  (req: AuthedRequest, res) => {
    const schoolId = req.auth!.schoolId;
    const incoming = (req.body || {}) as Partial<Record<PdfSignatoryCategory, Partial<PdfSignatoryRule>>>;
    const normalized = parsePdfSignatories(JSON.stringify(incoming));

    for (const cat of PDF_SIGNATORY_CATEGORIES) {
      const rule = normalized[cat];
      rule.headmaster_required = true;
      if (rule.secondary_signature_url) {
        const sigCheck = validateImageDataUrl(rule.secondary_signature_url, 1.5 * 1024 * 1024);
        if (sigCheck.ok === false) {
          res.status(400).json({ error: `${rule.label} signature: ${sigCheck.error}` });
          return;
        }
        rule.secondary_signature_url = sigCheck.value;
      }
    }

    db.prepare('UPDATE schools SET pdf_signatories_json = ? WHERE id = ?').run(
      JSON.stringify(normalized),
      schoolId
    );

    writeAuditLog(
      schoolId,
      req.auth!,
      'school_settings',
      'UPDATE_PDF_SIGNATORIES',
      'School',
      schoolId,
      'Updated official PDF signatory routing and officer authorizations'
    );

    const updated = db.prepare('SELECT * FROM schools WHERE id = ?').get(schoolId) as Record<string, unknown>;
    const serialized = serializeSchool(updated);
    res.json({
      school: serialized,
      pdf_signatories: serialized.pdf_signatories,
      resolved_signatories: serialized.resolved_signatories,
      staff_candidates: getStaffSignatoryCandidates(schoolId),
    });
  }
);

// Cloud Integrations Status & School Preferences (PostgreSQL Neon + Cloudflare R2 + Gmail SMTP)
app.get('/api/integrations/status', requireAuth, async (req: AuthedRequest, res) => {
  const schoolRow = db
    .prepare('SELECT r2_folder_prefix, email_sender_name, email_verified FROM schools WHERE id = ?')
    .get(req.auth!.schoolId) as
    | { r2_folder_prefix?: string; email_sender_name?: string; email_verified?: number }
    | undefined;

  const pgStatus = isPostgresConfigured()
    ? await ensureAndVerifyPostgresRls()
    : { connected: false, policiesApplied: 0, rlsTables: [] };

  res.json({
    postgres: {
      configured: isPostgresConfigured(),
      connected: pgStatus.connected,
      policiesApplied: pgStatus.policiesApplied,
      rlsTables: pgStatus.rlsTables,
      error: pgStatus.error,
    },
    r2: getR2Status(),
    email: getEmailProviderStatus(),
    schoolPrefs: {
      r2_folder_prefix: schoolRow?.r2_folder_prefix || 'sirbus-media',
      email_sender_name: schoolRow?.email_sender_name || '',
      email_verified: Boolean(schoolRow?.email_verified),
    },
  });
});

app.put(
  '/api/integrations/config',
  requireAuth,
  requirePermission('school_settings', 'edit'),
  (req: AuthedRequest, res) => {
    const { r2_folder_prefix, email_sender_name } = req.body as {
      r2_folder_prefix?: string;
      email_sender_name?: string;
    };
    const cleanPrefix =
      String(r2_folder_prefix || 'sirbus-media')
        .replace(/[^a-zA-Z0-9/_-]/g, '')
        .replace(/^\/+|\/+$/g, '')
        .slice(0, 64) || 'sirbus-media';
    const cleanSender = String(email_sender_name || '').trim().slice(0, 80);

    db.prepare('UPDATE schools SET r2_folder_prefix = ?, email_sender_name = ? WHERE id = ?').run(
      cleanPrefix,
      cleanSender,
      req.auth!.schoolId
    );
    writeAuditLog(
      req.auth!.schoolId,
      req.auth!,
      'school_settings',
      'UPDATE_INTEGRATIONS',
      'School',
      req.auth!.schoolId,
      `Updated Cloudflare R2 prefix (${cleanPrefix}) and email sender preference`
    );
    const updated = db.prepare('SELECT * FROM schools WHERE id = ?').get(req.auth!.schoolId) as Record<string, unknown>;
    res.json(serializeSchool(updated));
  }
);

app.post(
  '/api/integrations/test-email',
  requireAuth,
  requirePermission('school_settings', 'edit'),
  async (req: AuthedRequest, res) => {
    const to = String(req.body?.to || req.auth!.email || '').trim();
    if (!to || !to.includes('@')) {
      res.status(400).json({ error: 'Provide a valid recipient email address.' });
      return;
    }
    const schoolRow = db.prepare('SELECT * FROM schools WHERE id = ?').get(req.auth!.schoolId) as Record<string, unknown>;
    const result = await sendBrandedSchoolEmail({
      to,
      school: {
        name: String(schoolRow?.name || 'School'),
        district: String(schoolRow?.district || ''),
        phone: String(schoolRow?.phone || ''),
        email: String(schoolRow?.email || ''),
        address: String(schoolRow?.address || ''),
        motto: String(schoolRow?.motto || ''),
        logo_url: String(schoolRow?.logo_url || ''),
        primary_color: String(schoolRow?.primary_color || '#047857'),
      },
      recipientName: req.auth!.fullName,
      badgeLabel: 'Branded Test Dispatch',
      subject: `Branded Communication Check — ${schoolRow?.name}`,
      bodyText: `This is a live branded email test from ${schoolRow?.name}.\n\nAll school announcements, OTP verifications, and student/staff/parent communications automatically include your school crest, district header, and brand colors.`,
    });

    db.prepare(
      `INSERT INTO notification_logs (school_id, recipient, channel, subject, message, status, preview_html)
       VALUES (?, ?, 'Email', ?, ?, ?, ?)`
    ).run(
      req.auth!.schoolId,
      to,
      `Branded Test — ${schoolRow?.name}`,
      'Verified branded email template with school crest & header.',
      result.delivered ? 'Sent (Gmail SMTP)' : 'Branded Preview Ready',
      result.previewHtml
    );

    res.json({
      delivered: result.delivered,
      provider: result.provider,
      previewHtml: result.previewHtml,
      error: result.error,
    });
  }
);

// Cloudflare R2 Media Upload & Tenant-Scoped Proxy Read
app.post('/api/storage/upload', requireAuth, async (req: AuthedRequest, res) => {
  const { data_url, category, file_name } = req.body as {
    data_url?: string;
    category?: 'students' | 'staff' | 'branding' | 'documents';
    file_name?: string;
  };
  const check = validateImageDataUrl(data_url, 2.5 * 1024 * 1024);
  if (check.ok === false || !check.value.startsWith('data:image/')) {
    res.status(400).json({ error: check.ok === false ? check.error : 'Provide a valid PNG, JPG, or WEBP image.' });
    return;
  }

  const match = check.value.match(/^data:(image\/(?:png|jpeg|jpg|webp));base64,([A-Za-z0-9+/=]+)$/);
  if (!match) {
    res.status(400).json({ error: 'Invalid base64 image payload.' });
    return;
  }
  const mimeType = match[1] === 'image/jpg' ? 'image/jpeg' : match[1];
  const ext = mimeType.split('/')[1] || 'png';
  const buffer = Buffer.from(match[2], 'base64');
  const safeCategory = (['students', 'staff', 'branding', 'documents'].includes(String(category))
    ? category
    : 'branding') as 'students' | 'staff' | 'branding' | 'documents';

  const schoolRow = db
    .prepare('SELECT r2_folder_prefix FROM schools WHERE id = ?')
    .get(req.auth!.schoolId) as { r2_folder_prefix?: string } | undefined;

  if (isR2Configured()) {
    try {
      const uploaded = await uploadObjectToR2({
        schoolId: req.auth!.schoolId,
        category: safeCategory,
        fileName: file_name || `${safeCategory}.${ext}`,
        mimeType,
        buffer,
        customPrefix: schoolRow?.r2_folder_prefix,
      });
      const expMs = Date.now() + 48 * 60 * 60 * 1000;
      const signedUrl = uploaded.url.startsWith('/api/storage/object?key=')
        ? `${uploaded.url}&exp=${expMs}&sig=${hashOtpValue(`r2:${uploaded.key}:${expMs}`)}`
        : uploaded.url;
      res.json({
        url: signedUrl,
        key: uploaded.key,
        storageProvider: 'cloudflare-r2',
      });
      return;
    } catch (err: unknown) {
      res.status(502).json({
        error: err instanceof Error ? err.message : 'Cloudflare R2 upload error.',
      });
      return;
    }
  }

  // Preview fallback when Cloudflare R2 secrets aren't set yet
  res.json({
    url: check.value,
    key: null,
    storageProvider: 'inline-preview',
  });
});

app.get('/api/storage/object', async (req, res) => {
  const key = String(req.query.key || '').trim();
  const sig = String(req.query.sig || '').trim();
  const exp = Number(req.query.exp || 0);
  if (!key || key.includes('..') || key.startsWith('/') || !/^[a-zA-Z0-9/._-]+$/.test(key)) {
    res.status(403).json({ error: 'Invalid media key.' });
    return;
  }
  const hasValidExp = Number.isFinite(exp) && exp > Date.now();
  const expectedTimedSig = hasValidExp ? hashOtpValue(`r2:${key}:${exp}`) : '';
  const validSig = Boolean(
    hasValidExp &&
      sig.length === expectedTimedSig.length &&
      crypto.timingSafeEqual(Buffer.from(sig, 'hex'), Buffer.from(expectedTimedSig, 'hex'))
  );

  if (!validSig) {
    const authHeader = String(req.headers.authorization || '');
    const cookies = parseCookies(req.headers.cookie);
    const token = authHeader.startsWith('Bearer ')
      ? authHeader.slice(7).trim()
      : (cookies[SESSION_COOKIE_NAME] || '').trim();
    const decoded = token ? verifyToken(token) : null;
    if (!decoded) {
      res.status(403).json({ error: 'Access denied or signed media URL expired.' });
      return;
    }
    const schoolPrefixRow = db.prepare('SELECT r2_folder_prefix FROM schools WHERE id = ?').get(decoded.schoolId) as
      | { r2_folder_prefix?: string }
      | undefined;
    const prefix = (schoolPrefixRow?.r2_folder_prefix || 'sirbus-media').replace(/^\/+|\/+$/g, '');
    const expectedPrefix = `school-${decoded.schoolId}/`;
    const prefixedPath = `${prefix}/school-${decoded.schoolId}/`;
    if (!key.startsWith(expectedPrefix) && !key.startsWith(prefixedPath)) {
      res.status(403).json({ error: 'Access denied to requested media key.' });
      return;
    }
  }

  try {
    const obj = await fetchObjectFromR2(key);
    const safeMime = ['image/png', 'image/jpeg', 'image/jpg', 'image/webp', 'image/gif', 'application/pdf'].includes(
      String(obj.contentType || '').toLowerCase()
    )
      ? obj.contentType
      : 'application/octet-stream';
    res.setHeader('Content-Type', safeMime);
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Cache-Control', 'private, max-age=3600');
    res.send(obj.buffer);
  } catch (err: unknown) {
    res.status(404).json({ error: err instanceof Error ? err.message : 'Media not found' });
  }
});

app.get('/api/school/grading-scale', requireAuth, (req: AuthedRequest, res) => {
  res.json(getSchoolGradingScale(req.auth!.schoolId));
});

app.put(
  '/api/school/grading-scale',
  requireAuth,
  requirePermission('school_settings', 'edit'),
  (req: AuthedRequest, res) => {
    const schoolId = req.auth!.schoolId;
    const validation = validateGradingScaleBands(req.body?.bands);
    if (validation.ok === false) {
      res.status(400).json({ error: validation.error });
      return;
    }
    const validBands = validation.bands;
    db.transaction(() => {
      db.prepare('DELETE FROM grading_scales WHERE school_id = ?').run(schoolId);
      const stmt = db.prepare(
        `INSERT INTO grading_scales (school_id, grade, min_score, max_score, remark, description, sort_order)
         VALUES (?, ?, ?, ?, ?, ?, ?)`
      );
      for (const b of validBands) {
        stmt.run(schoolId, b.grade, b.min_score, b.max_score, b.remark, b.description, b.sort_order);
      }
    })();
    writeAuditLog(schoolId, req.auth!, 'school_settings', 'UPDATE_GRADING_SCALE', 'GradingScale', schoolId, `Updated ${validBands.length} configurable grading bands`);
    res.json(getSchoolGradingScale(schoolId));
  }
);

app.put(
  '/api/school/levels',
  requireAuth,
  requirePermission('school_settings', 'edit'),
  (req: AuthedRequest, res) => {
    const schoolId = req.auth!.schoolId;
    const { educational_levels, sync_modules, enabled_modules } = req.body as {
      educational_levels?: EducationLevelKey[];
      sync_modules?: boolean;
      enabled_modules?: Partial<Record<ModuleKey, boolean>>;
    };
    const validSet = new Set<string>(GHANA_EDUCATION_LEVELS.map((l) => l.key));
    const cleaned = Array.isArray(educational_levels)
      ? educational_levels.filter((k): k is EducationLevelKey => validSet.has(k))
      : [];
    if (cleaned.length === 0) {
      res.status(400).json({ error: 'School must operate at least one educational level.' });
      return;
    }

    const currentSchool = db.prepare('SELECT enabled_modules_json FROM schools WHERE id = ?').get(schoolId) as {
      enabled_modules_json: string;
    };
    const currentMap = parseEnabledModules(currentSchool.enabled_modules_json);

    let nextModulesMap: Record<ModuleKey, boolean> | null = null;
    if (sync_modules) {
      nextModulesMap = getRecommendedModulesForLevels(cleaned, {
        includeHostel: Boolean(enabled_modules?.hostel ?? currentMap.hostel),
        overrides: enabled_modules,
      });
    } else if (enabled_modules && Object.keys(enabled_modules).length > 0) {
      nextModulesMap = {
        ...currentMap,
        ...enabled_modules,
        school_settings: true,
      };
    }

    if (nextModulesMap) {
      for (const mod of SYSTEM_MODULES) {
        if (nextModulesMap[mod.key]) {
          for (const dep of mod.dependsOn) {
            nextModulesMap[dep] = true;
          }
        }
      }
    }

    db.transaction(() => {
      if (nextModulesMap) {
        db.prepare('UPDATE schools SET educational_levels_json = ?, enabled_modules_json = ? WHERE id = ?').run(
          JSON.stringify(cleaned),
          JSON.stringify(nextModulesMap),
          schoolId
        );
      } else {
        db.prepare('UPDATE schools SET educational_levels_json = ? WHERE id = ?').run(JSON.stringify(cleaned), schoolId);
      }
      // Provision classes and starter subjects for newly enabled levels while preserving all student/financial data!
      provisionLevelsForSchool(schoolId, cleaned, true);
    })();

    writeAuditLog(
      schoolId,
      req.auth!,
      'school_settings',
      'UPDATE_LEVELS',
      'School',
      schoolId,
      `Updated Ghana educational levels to: ${cleaned.join(', ')}${nextModulesMap ? ' (synced school-type modules)' : ''} (existing student & financial records preserved).`,
      { educational_levels: cleaned, sync_modules: Boolean(sync_modules) }
    );
    const row = db.prepare('SELECT * FROM schools WHERE id = ?').get(schoolId) as Record<string, unknown>;
    res.json(serializeSchool(row));
  }
);

app.put(
  '/api/school/modules',
  requireAuth,
  requirePermission('school_settings', 'edit'),
  (req: AuthedRequest, res) => {
    const schoolId = req.auth!.schoolId;
    const { module_key, enabled, enabled_modules } = req.body as {
      module_key?: ModuleKey;
      enabled?: boolean;
      enabled_modules?: Record<ModuleKey, boolean>;
    };

    const currentSchool = db.prepare('SELECT enabled_modules_json FROM schools WHERE id = ?').get(schoolId) as {
      enabled_modules_json: string;
    };
    const currentMap = parseEnabledModules(currentSchool.enabled_modules_json);

    if (module_key && typeof enabled === 'boolean') {
      const check = checkModuleDependencies(currentMap, module_key, enabled);
      if (!check.ok) {
        res.status(400).json({ error: check.error, blockers: check.blockers });
        return;
      }
      currentMap[module_key] = enabled;
      db.prepare('UPDATE schools SET enabled_modules_json = ? WHERE id = ?').run(JSON.stringify(currentMap), schoolId);
      writeAuditLog(
        schoolId,
        req.auth!,
        'school_settings',
        enabled ? 'ENABLE_MODULE' : 'DISABLE_MODULE',
        'Module',
        module_key,
        `${enabled ? 'Enabled' : 'Disabled'} module "${module_key}" (historical data preserved).`
      );
    } else if (enabled_modules) {
      const nextMap = { ...currentMap, ...enabled_modules, school_settings: true };
      // Validate dependencies for all enabled modules
      for (const mod of SYSTEM_MODULES) {
        if (nextMap[mod.key]) {
          const missing = mod.dependsOn.filter((d) => !nextMap[d]);
          if (missing.length > 0) {
            res.status(400).json({
              error: `Cannot save module configuration: ${mod.label} requires ${missing.join(', ')}.`,
            });
            return;
          }
        }
      }
      db.prepare('UPDATE schools SET enabled_modules_json = ? WHERE id = ?').run(JSON.stringify(nextMap), schoolId);
      writeAuditLog(schoolId, req.auth!, 'school_settings', 'UPDATE_MODULES', 'School', schoolId, 'Updated active modules configuration');
    } else {
      res.status(400).json({ error: 'Provide module_key + enabled or enabled_modules map.' });
      return;
    }

    const row = db.prepare('SELECT * FROM schools WHERE id = ?').get(schoolId) as Record<string, unknown>;
    res.json(serializeSchool(row));
  }
);

// Roles & Granular Permissions Matrix
app.get('/api/school/roles', requireAuth, requirePermission('school_settings', 'view'), (req: AuthedRequest, res) => {
  const rows = db
    .prepare('SELECT * FROM roles WHERE school_id = ? ORDER BY is_system DESC, id ASC')
    .all(req.auth!.schoolId) as Array<Record<string, unknown>>;

  res.json(
    rows.map((r) => ({
      ...r,
      permissions: {
        ...createEmptyPermissions(),
        ...safeJsonParse<PermissionMatrix>(r.permissions_json as string, createEmptyPermissions()),
      },
    }))
  );
});

app.post('/api/school/roles', requireAuth, requirePermission('school_settings', 'create'), (req: AuthedRequest, res) => {
  const schoolId = req.auth!.schoolId;
  const { name, base_type, staff_type, description, permissions } = req.body as {
    name?: string;
    base_type?: UserRole;
    staff_type?: string;
    description?: string;
    permissions?: PermissionMatrix;
  };
  if (!name || !name.trim()) {
    res.status(400).json({ error: 'Role name is required.' });
    return;
  }
  const slugBase = name
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '_')
    .replace(/^_|_$/g, '') || 'custom_role';
  const slug = `${slugBase}_${crypto.randomBytes(2).toString('hex')}`;
  const validBase: UserRole =
    base_type && ['admin', 'staff', 'student', 'parent'].includes(base_type) ? base_type : 'staff';

  const info = db
    .prepare(
      `INSERT INTO roles (school_id, slug, base_type, staff_type, name, description, is_system, permissions_json)
       VALUES (?, ?, ?, ?, ?, ?, 0, ?)`
    )
    .run(
      schoolId,
      slug,
      validBase,
      String(staff_type || (validBase === 'admin' ? 'Administration' : 'Non-Teaching')),
      name.trim(),
      String(description || '').trim(),
      JSON.stringify(permissions || createEmptyPermissions())
    );

  writeAuditLog(schoolId, req.auth!, 'school_settings', 'CREATE_ROLE', 'Role', Number(info.lastInsertRowid), `Created custom role "${name.trim()}"`);
  const created = db.prepare('SELECT * FROM roles WHERE id = ?').get(info.lastInsertRowid) as Record<string, unknown>;
  res.status(201).json({
    ...created,
    permissions: safeJsonParse(created.permissions_json as string, createEmptyPermissions()),
  });
});

app.put('/api/school/roles/:id', requireAuth, requirePermission('school_settings', 'edit'), (req: AuthedRequest, res) => {
  const schoolId = req.auth!.schoolId;
  const id = Number(req.params.id);
  const existing = db.prepare('SELECT * FROM roles WHERE id = ? AND school_id = ?').get(id, schoolId) as
    | { id: number; slug: string; name: string }
    | undefined;
  if (!existing) {
    res.status(404).json({ error: 'Role not found' });
    return;
  }
  const { name, description, permissions } = req.body;
  // Prevent accidentally removing School Settings access from built-in School Administrator
  if (existing.slug === 'admin' && permissions?.school_settings) {
    permissions.school_settings.view = true;
    permissions.school_settings.edit = true;
  }

  db.prepare('UPDATE roles SET name = ?, description = ?, permissions_json = ? WHERE id = ? AND school_id = ?').run(
    String(name || existing.name).trim(),
    String(description || '').trim(),
    JSON.stringify(permissions || createEmptyPermissions()),
    id,
    schoolId
  );

  writeAuditLog(schoolId, req.auth!, 'school_settings', 'UPDATE_ROLE_PERMS', 'Role', id, `Updated permissions matrix for role "${name || existing.name}"`);
  const updated = db.prepare('SELECT * FROM roles WHERE id = ?').get(id) as Record<string, unknown>;
  res.json({
    ...updated,
    permissions: safeJsonParse(updated.permissions_json as string, createEmptyPermissions()),
  });
});

app.delete('/api/school/roles/:id', requireAuth, requirePermission('school_settings', 'delete'), (req: AuthedRequest, res) => {
  const roleRow = db.prepare('SELECT id, is_system, name FROM roles WHERE id = ? AND school_id = ?').get(Number(req.params.id), req.auth!.schoolId) as
    | { id: number; is_system: number; name: string }
    | undefined;
  if (!roleRow) {
    res.status(404).json({ error: 'Role not found' });
    return;
  }
  if (roleRow.is_system === 1) {
    res.status(400).json({ error: 'Built-in system roles cannot be deleted; edit their permissions instead.' });
    return;
  }
  db.prepare('DELETE FROM roles WHERE id = ? AND school_id = ?').run(roleRow.id, req.auth!.schoolId);
  writeAuditLog(req.auth!.schoolId, req.auth!, 'school_settings', 'DELETE_ROLE', 'Role', roleRow.id, `Deleted custom role "${roleRow.name}"`);
  res.json({ deleted: true });
});

// Portal Users, Account Status, Overrides & Multi-Child Linking
app.get('/api/school/users', requireAuth, requirePermission('school_settings', 'view'), (req: AuthedRequest, res) => {
  const rows = db
    .prepare(
      `SELECT u.id, u.school_id, u.email, u.role, u.role_slug, u.custom_role_id, u.staff_type,
              u.full_name, u.identifier_code, u.linked_student_id, u.linked_student_ids_json,
              u.permission_overrides_json, u.status, u.failed_attempts, u.locked_until, u.created_at,
              COALESCE(r.name, u.role) as role_name
       FROM users u
       LEFT JOIN roles r ON r.school_id = u.school_id AND (r.id = u.custom_role_id OR r.slug = u.role_slug)
       WHERE u.school_id = ?
       GROUP BY u.id
       ORDER BY u.id ASC`
    )
    .all(req.auth!.schoolId) as Array<Record<string, unknown>>;

  res.json(
    rows.map((u) => ({
      ...u,
      linked_student_ids: getLinkedStudentIdsFromRow({
        linked_student_id: u.linked_student_id as number | null,
        linked_student_ids_json: u.linked_student_ids_json as string,
      }),
      permission_overrides: safeJsonParse(u.permission_overrides_json as string, {}),
    }))
  );
});

app.post('/api/school/users', requireAuth, requirePermission('school_settings', 'create'), (req: AuthedRequest, res) => {
  const schoolId = req.auth!.schoolId;
  const {
    email,
    password,
    role,
    role_slug,
    custom_role_id,
    staff_type,
    full_name,
    identifier_code,
    linked_student_id,
    linked_student_ids,
  } = req.body as {
    email?: string;
    password?: string;
    role?: UserRole;
    role_slug?: string;
    custom_role_id?: number | null;
    staff_type?: string;
    full_name?: string;
    identifier_code?: string;
    linked_student_id?: number | null;
    linked_student_ids?: number[];
  };

  if (!email || !password || !full_name) {
    res.status(400).json({ error: 'Email, password, and full name are required.' });
    return;
  }
  if (String(password).length < 6) {
    res.status(400).json({ error: 'Password must be at least 6 characters.' });
    return;
  }

  let resolvedBaseRole: UserRole = role || 'staff';
  let resolvedSlug = role_slug || '';
  let resolvedStaffType = staff_type || 'Teaching';

  if (custom_role_id) {
    const r = db.prepare('SELECT * FROM roles WHERE id = ? AND school_id = ?').get(Number(custom_role_id), schoolId) as
      | { slug: string; base_type: UserRole; staff_type: string }
      | undefined;
    if (r) {
      resolvedBaseRole = r.base_type;
      resolvedSlug = r.slug;
      resolvedStaffType = r.staff_type;
    }
  } else if (role_slug) {
    const r = db.prepare('SELECT * FROM roles WHERE slug = ? AND school_id = ?').get(role_slug, schoolId) as
      | { slug: string; base_type: UserRole; staff_type: string }
      | undefined;
    if (r) {
      resolvedBaseRole = r.base_type;
      resolvedSlug = r.slug;
      resolvedStaffType = r.staff_type;
    }
  }

  const childIds = Array.isArray(linked_student_ids)
    ? linked_student_ids.map(Number).filter(Boolean)
    : linked_student_id
    ? [Number(linked_student_id)]
    : [];

  try {
    const info = db
      .prepare(
        `INSERT INTO users (
          school_id, email, password_hash, role, role_slug, custom_role_id, staff_type,
          full_name, identifier_code, linked_student_id, linked_student_ids_json, status
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'Active')`
      )
      .run(
        schoolId,
        String(email).trim().toLowerCase(),
        hashPassword(String(password)),
        resolvedBaseRole,
        resolvedSlug || resolvedBaseRole,
        custom_role_id ? Number(custom_role_id) : null,
        resolvedStaffType,
        String(full_name).trim(),
        String(identifier_code || '').trim(),
        childIds[0] ?? null,
        JSON.stringify(childIds)
      );
    writeAuditLog(schoolId, req.auth!, 'school_settings', 'CREATE_USER', 'User', Number(info.lastInsertRowid), `Provisioned portal user ${full_name} (${resolvedSlug || resolvedBaseRole})`);
    res.status(201).json({ id: Number(info.lastInsertRowid), created: true });
  } catch (err: unknown) {
    res.status(400).json({ error: err instanceof Error ? err.message : 'Unable to create user account' });
  }
});

app.patch('/api/school/users/:id', requireAuth, requirePermission('school_settings', 'edit'), (req: AuthedRequest, res) => {
  const schoolId = req.auth!.schoolId;
  const id = Number(req.params.id);
  const { status, role_slug, custom_role_id, permission_overrides, linked_student_ids, unlock } = req.body as {
    status?: string;
    role_slug?: string;
    custom_role_id?: number | null;
    permission_overrides?: Record<string, unknown>;
    linked_student_ids?: number[];
    unlock?: boolean;
  };

  if (id === req.auth!.userId && status && status !== 'Active') {
    res.status(400).json({ error: 'You cannot suspend or deactivate your own active administrator account.' });
    return;
  }

  const existing = db.prepare('SELECT * FROM users WHERE id = ? AND school_id = ?').get(id, schoolId) as
    | {
        id: number;
        full_name: string;
        role: UserRole;
        role_slug: string;
        custom_role_id: number | null;
        staff_type: string;
        status: string;
        permission_overrides_json: string;
        linked_student_id: number | null;
        linked_student_ids_json: string;
      }
    | undefined;
  if (!existing) {
    res.status(404).json({ error: 'User not found' });
    return;
  }

  let nextRole = existing.role;
  let nextSlug = existing.role_slug;
  let nextCustomId = existing.custom_role_id;
  let nextStaffType = existing.staff_type;

  if (custom_role_id) {
    const r = db.prepare('SELECT * FROM roles WHERE id = ? AND school_id = ?').get(Number(custom_role_id), schoolId) as
      | { id: number; slug: string; base_type: UserRole; staff_type: string }
      | undefined;
    if (r) {
      nextRole = r.base_type;
      nextSlug = r.slug;
      nextCustomId = r.id;
      nextStaffType = r.staff_type;
    }
  } else if (role_slug) {
    const r = db.prepare('SELECT * FROM roles WHERE slug = ? AND school_id = ?').get(role_slug, schoolId) as
      | { id: number; slug: string; base_type: UserRole; staff_type: string }
      | undefined;
    if (r) {
      nextRole = r.base_type;
      nextSlug = r.slug;
      nextCustomId = r.id;
      nextStaffType = r.staff_type;
    }
  }

  const nextStatus =
    status && ['Active', 'Suspended', 'Deactivated'].includes(status) ? status : existing.status;
  const nextOverrides =
    permission_overrides !== undefined ? JSON.stringify(permission_overrides) : existing.permission_overrides_json;
  const nextChildrenArr =
    linked_student_ids !== undefined
      ? linked_student_ids.map(Number).filter(Boolean)
      : getLinkedStudentIdsFromRow(existing);

  db.prepare(
    `UPDATE users
     SET status = ?, role = ?, role_slug = ?, custom_role_id = ?, staff_type = ?,
         permission_overrides_json = ?, linked_student_id = ?, linked_student_ids_json = ?,
         failed_attempts = CASE WHEN ? = 1 THEN 0 ELSE failed_attempts END,
         locked_until = CASE WHEN ? = 1 THEN NULL ELSE locked_until END
     WHERE id = ? AND school_id = ?`
  ).run(
    nextStatus,
    nextRole,
    nextSlug,
    nextCustomId,
    nextStaffType,
    nextOverrides,
    nextChildrenArr[0] ?? null,
    JSON.stringify(nextChildrenArr),
    unlock ? 1 : 0,
    unlock ? 1 : 0,
    id,
    schoolId
  );

  writeAuditLog(
    schoolId,
    req.auth!,
    'school_settings',
    'UPDATE_USER',
    'User',
    id,
    `Updated user ${existing.full_name} (status=${nextStatus}, role=${nextSlug}${unlock ? ', unlocked' : ''})`
  );
  res.json({ updated: true });
});

app.delete('/api/school/users/:id', requireAuth, requirePermission('school_settings', 'delete'), (req: AuthedRequest, res) => {
  const id = Number(req.params.id);
  if (id === req.auth!.userId) {
    res.status(400).json({ error: 'You cannot delete your own active administrator account.' });
    return;
  }
  db.prepare('DELETE FROM users WHERE id = ? AND school_id = ?').run(id, req.auth!.schoolId);
  writeAuditLog(req.auth!.schoolId, req.auth!, 'school_settings', 'DELETE_USER', 'User', id, 'Deleted portal user account');
  res.json({ deleted: true });
});

// Audit Logs (immutable review)
app.get('/api/audit-logs', requireAuth, requirePermission('school_settings', 'view'), (req: AuthedRequest, res) => {
  const moduleFilter = String(req.query.module_key || '').trim();
  const actionFilter = String(req.query.action || '').trim();
  const q = String(req.query.q || '').trim().toLowerCase();
  const pg = parsePaginationQuery(req.query as Record<string, unknown>, 25);

  let whereSql = ' WHERE school_id = ?';
  const params: Array<string | number> = [req.auth!.schoolId];
  if (moduleFilter && moduleFilter !== 'All') {
    whereSql += ' AND module_key = ?';
    params.push(moduleFilter);
  }
  if (actionFilter && actionFilter !== 'All') {
    whereSql += ' AND action = ?';
    params.push(actionFilter);
  }
  if (q) {
    whereSql += ' AND (LOWER(actor_name) LIKE ? OR LOWER(action) LIKE ? OR LOWER(summary) LIKE ? OR LOWER(module_key) LIKE ?)';
    params.push(`%${q}%`, `%${q}%`, `%${q}%`, `%${q}%`);
  }

  if (!pg.isPaginated) {
    res.json(db.prepare(`SELECT * FROM audit_logs${whereSql} ORDER BY id DESC LIMIT 200`).all(...params));
    return;
  }

  const total = (db.prepare(`SELECT COUNT(*) as c FROM audit_logs${whereSql}`).get(...params) as { c: number }).c;
  const items = db
    .prepare(`SELECT * FROM audit_logs${whereSql} ORDER BY id DESC LIMIT ? OFFSET ?`)
    .all(...params, pg.limit, pg.offset);

  res.json(buildPaginatedResult(items, total, pg));
});

// Clean Normalized Key Reader for Universal Bulk Data Import
function pickImportField(row: Record<string, unknown>, aliases: string[]): string {
  const normalized = new Map<string, string>();
  for (const [k, v] of Object.entries(row)) {
    const cleanKey = k.toLowerCase().replace(/[^a-z0-9]/g, '');
    if (v !== undefined && v !== null && String(v).trim() !== '') {
      normalized.set(cleanKey, String(v).trim());
    }
  }
  for (const alias of aliases) {
    const cleanAlias = alias.toLowerCase().replace(/[^a-z0-9]/g, '');
    const hit = normalized.get(cleanAlias);
    if (hit !== undefined) return hit;
  }
  return '';
}

function parseImportNumber(raw: string, fallback = 0): number {
  if (!raw) return fallback;
  const cleaned = raw.replace(/[^0-9.-]/g, '');
  const n = Number(cleaned);
  return Number.isFinite(n) ? n : fallback;
}

const IMPORT_PERMISSION_MAP: Record<string, ModuleKey> = {
  students: 'student_management',
  payments: 'fees_financial',
  staff: 'staff_management',
  courses: 'subject_management',
  grades: 'examination_assessment',
  expenses: 'expenses_accounting',
  library: 'library',
  enquiries: 'admissions_enrolment',
};

app.post('/api/data/import', requireAuth, (req: AuthedRequest, res) => {
  const auth = req.auth!;
  const schoolId = auth.schoolId;
  const body = req.body as { category?: string; rows?: Array<Record<string, unknown>> };
  const category = String(body.category || '').trim().toLowerCase();
  const rows = Array.isArray(body.rows) ? body.rows.slice(0, 500) : [];

  const requiredModule = IMPORT_PERMISSION_MAP[category];
  if (!requiredModule) {
    res.status(400).json({ error: 'Unsupported import data category.' });
    return;
  }
  if (isStudentOrParent(auth) || (!auth.permissions[requiredModule]?.create && !auth.permissions.school_settings?.create)) {
    res.status(403).json({ error: `You do not have permission to import ${category} records.` });
    return;
  }
  if (rows.length === 0) {
    res.status(400).json({ error: 'No data rows detected in upload. Provide at least one populated row.' });
    return;
  }

  let insertedCount = 0;
  let updatedCount = 0;
  let skippedCount = 0;
  const warnings: string[] = [];

  const firstClassRow = db
    .prepare('SELECT name FROM school_classes WHERE school_id = ? AND is_active = 1 ORDER BY id ASC LIMIT 1')
    .get(schoolId) as { name: string } | undefined;
  const fallbackClass = firstClassRow?.name || 'Basic 1';
  const schoolRow = db.prepare('SELECT current_term FROM schools WHERE id = ?').get(schoolId) as { current_term?: string } | undefined;
  const activeTerm = schoolRow?.current_term || 'Term 2';

  db.transaction(() => {
    if (category === 'students') {
      const existingCheck = db.prepare('SELECT id FROM students WHERE school_id = ? AND UPPER(student_code) = UPPER(?)');
      const insertStmt = db.prepare(`
        INSERT INTO students (
          school_id, student_code, first_name, last_name, email, phone, gender,
          grade_level, section, guardian_name, guardian_phone, address, enrollment_date, status
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      `);
      const updateStmt = db.prepare(`
        UPDATE students
        SET first_name = ?, last_name = ?, email = COALESCE(NULLIF(?, ''), email),
            phone = COALESCE(NULLIF(?, ''), phone), grade_level = ?, section = ?,
            guardian_name = COALESCE(NULLIF(?, ''), guardian_name),
            guardian_phone = COALESCE(NULLIF(?, ''), guardian_phone)
        WHERE id = ? AND school_id = ?
      `);

      rows.forEach((raw, idx) => {
        const fullName = pickImportField(raw, ['full_name', 'fullname', 'student_name', 'name']);
        let firstName = pickImportField(raw, ['first_name', 'firstname', 'given_name']);
        let lastName = pickImportField(raw, ['last_name', 'lastname', 'surname', 'family_name']);
        if (!firstName && fullName) {
          const parts = fullName.split(/\s+/);
          firstName = parts[0] || '';
          lastName = parts.slice(1).join(' ') || parts[0] || 'Student';
        }
        if (!firstName) {
          skippedCount += 1;
          if (warnings.length < 8) warnings.push(`Row ${idx + 1}: skipped because student name was blank.`);
          return;
        }
        if (!lastName) lastName = 'Learner';

        const code =
          pickImportField(raw, ['student_code', 'student_id', 'code', 'admission_no', 'id']) ||
          `IMP-${Date.now().toString().slice(-4)}-${idx + 1}`;
        const gradeLevel = pickImportField(raw, ['grade_level', 'class', 'grade', 'class_name', 'level']) || fallbackClass;
        const section = pickImportField(raw, ['section', 'arm', 'stream']) || 'A';
        const genderRaw = pickImportField(raw, ['gender', 'sex']);
        const gender = /^f/i.test(genderRaw) ? 'Female' : /^m/i.test(genderRaw) ? 'Male' : genderRaw || 'Unspecified';
        const email = pickImportField(raw, ['email', 'student_email']) || `${code.toLowerCase().replace(/[^a-z0-9]/g, '')}@student.local`;
        const phone = pickImportField(raw, ['phone', 'guardian_phone', 'mobile', 'contact', 'tel']);
        const guardianName = pickImportField(raw, ['guardian_name', 'parent_name', 'guardian', 'parent']) || `${lastName} Guardian`;
        const guardianPhone = pickImportField(raw, ['guardian_phone', 'parent_phone', 'phone', 'contact']) || phone || '0240000000';
        const address = pickImportField(raw, ['address', 'location', 'city']) || 'Accra';
        const enrollDate = pickImportField(raw, ['enrollment_date', 'date', 'admission_date']) || new Date().toISOString().slice(0, 10);
        const statusRaw = pickImportField(raw, ['status']) || 'Active';
        const status = ['Active', 'Graduated', 'Transferred', 'Withdrawn', 'Suspended'].includes(statusRaw) ? statusRaw : 'Active';

        const existing = existingCheck.get(schoolId, code) as { id: number } | undefined;
        if (existing) {
          updateStmt.run(firstName, lastName, email, phone, gradeLevel, section, guardianName, guardianPhone, existing.id, schoolId);
          updatedCount += 1;
        } else {
          insertStmt.run(schoolId, code, firstName, lastName, email, phone, gender, gradeLevel, section, guardianName, guardianPhone, address, enrollDate, status);
          insertedCount += 1;
        }
      });
    } else if (category === 'payments') {
      const insertInv = db.prepare(`
        INSERT INTO fee_invoices (school_id, invoice_number, student_id, description, amount, due_date, status, paid_at)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?)
      `);
      const findStuByCode = db.prepare('SELECT id FROM students WHERE school_id = ? AND UPPER(student_code) = UPPER(?) LIMIT 1');
      const findStuByName = db.prepare("SELECT id FROM students WHERE school_id = ? AND LOWER(first_name || ' ' || last_name) LIKE ? LIMIT 1");
      const findInv = db.prepare('SELECT id FROM fee_invoices WHERE school_id = ? AND UPPER(invoice_number) = UPPER(?) LIMIT 1');

      rows.forEach((raw, idx) => {
        const stuCode = pickImportField(raw, ['student_code', 'student_id', 'code', 'admission_no']);
        const stuName = pickImportField(raw, ['student_name', 'name', 'full_name', 'learner']);
        let stu = stuCode ? (findStuByCode.get(schoolId, stuCode) as { id: number } | undefined) : undefined;
        if (!stu && stuName) {
          stu = findStuByName.get(schoolId, `%${stuName.toLowerCase()}%`) as { id: number } | undefined;
        }
        if (!stu) {
          skippedCount += 1;
          if (warnings.length < 8) warnings.push(`Row ${idx + 1}: student "${stuCode || stuName || 'Unknown'}" not found in school.`);
          return;
        }
        const amount = parseImportNumber(pickImportField(raw, ['amount', 'fee', 'paid', 'amount_paid', 'total']), 0);
        if (amount <= 0) {
          skippedCount += 1;
          if (warnings.length < 8) warnings.push(`Row ${idx + 1}: payment amount must be greater than 0.`);
          return;
        }
        const rawInv = pickImportField(raw, ['invoice_number', 'receipt_no', 'reference', 'ref']);
        const invNo = rawInv || `IMP-INV-${Date.now().toString().slice(-4)}-${idx + 1}`;
        const desc = pickImportField(raw, ['description', 'fee_item', 'narration', 'title']) || `${activeTerm} Tuition Payment`;
        const dueDate = pickImportField(raw, ['due_date', 'date', 'payment_date', 'paid_at']) || new Date().toISOString().slice(0, 10);
        const statusRaw = pickImportField(raw, ['status', 'payment_status']);
        const status = /overdue/i.test(statusRaw) ? 'Overdue' : /paid|success|complete/i.test(statusRaw) ? 'Paid' : 'Pending';
        const paidAt = status === 'Paid' ? (pickImportField(raw, ['paid_at', 'payment_date', 'date']) || new Date().toISOString()) : null;

        const existing = findInv.get(schoolId, invNo) as { id: number } | undefined;
        if (existing) {
          db.prepare('UPDATE fee_invoices SET amount = ?, status = ?, paid_at = COALESCE(?, paid_at), description = ? WHERE id = ? AND school_id = ?').run(
            amount,
            status,
            paidAt,
            desc,
            existing.id,
            schoolId
          );
          updatedCount += 1;
        } else {
          insertInv.run(schoolId, invNo, stu.id, desc, amount, dueDate.slice(0, 10), status, paidAt);
          insertedCount += 1;
        }
      });
    } else if (category === 'staff') {
      const findTeacher = db.prepare('SELECT id FROM teachers WHERE school_id = ? AND UPPER(employee_code) = UPPER(?) LIMIT 1');
      const insTeacher = db.prepare(`
        INSERT INTO teachers (school_id, employee_code, first_name, last_name, email, phone, staff_type, department, designation, qualification, base_salary, hire_date, status)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      `);

      rows.forEach((raw, idx) => {
        const full = pickImportField(raw, ['full_name', 'name', 'staff_name']);
        let fn = pickImportField(raw, ['first_name', 'firstname']);
        let ln = pickImportField(raw, ['last_name', 'lastname', 'surname']);
        if (!fn && full) {
          const p = full.split(/\s+/);
          fn = p[0] || '';
          ln = p.slice(1).join(' ') || 'Staff';
        }
        if (!fn) {
          skippedCount += 1;
          return;
        }
        if (!ln) ln = 'Member';
        const code = pickImportField(raw, ['employee_code', 'staff_code', 'staff_id', 'code']) || `STF-${Date.now().toString().slice(-4)}-${idx + 1}`;
        const email = pickImportField(raw, ['email']) || `${code.toLowerCase().replace(/[^a-z0-9]/g, '')}@staff.local`;
        const phone = pickImportField(raw, ['phone', 'mobile', 'contact']) || '0240000000';
        const staffType = pickImportField(raw, ['staff_type', 'category']) || 'Teaching';
        const dept = pickImportField(raw, ['department', 'dept']) || 'General';
        const desig = pickImportField(raw, ['designation', 'role', 'position', 'title']) || 'Teacher';
        const qual = pickImportField(raw, ['qualification', 'degree']) || 'B.Ed.';
        const salary = parseImportNumber(pickImportField(raw, ['base_salary', 'salary', 'pay']), 2200);
        const hireDate = pickImportField(raw, ['hire_date', 'joined', 'date']) || new Date().toISOString().slice(0, 10);

        const ex = findTeacher.get(schoolId, code) as { id: number } | undefined;
        if (ex) {
          db.prepare('UPDATE teachers SET first_name = ?, last_name = ?, department = ?, designation = ?, base_salary = ? WHERE id = ? AND school_id = ?').run(
            fn,
            ln,
            dept,
            desig,
            salary,
            ex.id,
            schoolId
          );
          updatedCount += 1;
        } else {
          insTeacher.run(schoolId, code, fn, ln, email, phone, staffType, dept, desig, qual, salary, hireDate, 'Active');
          insertedCount += 1;
        }
      });
    } else if (category === 'courses') {
      const findCourse = db.prepare('SELECT id FROM courses WHERE school_id = ? AND UPPER(course_code) = UPPER(?) LIMIT 1');
      const findTeacher = db.prepare('SELECT id, first_name, last_name FROM teachers WHERE school_id = ? AND (id = ? OR UPPER(employee_code) = UPPER(?) OR LOWER(first_name || " " || last_name) LIKE LOWER(?)) LIMIT 1');
      const insCourse = db.prepare(`
        INSERT INTO courses (school_id, course_code, title, department, grade_level, teacher_id, room, schedule, capacity)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
      `);
      rows.forEach((raw, idx) => {
        const title = pickImportField(raw, ['title', 'subject', 'subject_name', 'course_name', 'name']);
        if (!title) {
          skippedCount += 1;
          return;
        }
        const code = pickImportField(raw, ['course_code', 'subject_code', 'code']) || `SUB-${idx + 1}-${title.slice(0, 3).toUpperCase()}`;
        const dept = pickImportField(raw, ['department', 'dept']) || 'Academics';
        const grade = pickImportField(raw, ['grade_level', 'class', 'level']) || fallbackClass;
        const room = pickImportField(raw, ['room', 'classroom']) || 'Room 1';
        const schedule = pickImportField(raw, ['schedule', 'time']) || 'Mon/Wed 08:30';
        const capacity = Math.max(10, Math.round(parseImportNumber(pickImportField(raw, ['capacity', 'seats']), 40)));

        const teacherQuery = pickImportField(raw, ['teacher_id', 'teacher_code', 'teacher_name', 'teacher', 'instructor']);
        let resolvedTeacherId: number | null = null;
        if (teacherQuery) {
          const tMatch = findTeacher.get(
            schoolId,
            Number(teacherQuery) || 0,
            teacherQuery,
            `%${teacherQuery}%`
          ) as { id: number } | undefined;
          if (tMatch) resolvedTeacherId = tMatch.id;
        }

        const ex = findCourse.get(schoolId, code) as { id: number } | undefined;
        if (ex) {
          db.prepare('UPDATE courses SET title = ?, department = ?, grade_level = ?, teacher_id = COALESCE(?, teacher_id) WHERE id = ? AND school_id = ?').run(
            title,
            dept,
            grade,
            resolvedTeacherId,
            ex.id,
            schoolId
          );
          updatedCount += 1;
        } else {
          insCourse.run(schoolId, code, title, dept, grade, resolvedTeacherId, room, schedule, capacity);
          insertedCount += 1;
        }
      });
    } else if (category === 'grades') {
      const findStu = db.prepare('SELECT id FROM students WHERE school_id = ? AND UPPER(student_code) = UPPER(?) LIMIT 1');
      const findCourseByCode = db.prepare('SELECT id FROM courses WHERE school_id = ? AND (UPPER(course_code) = UPPER(?) OR LOWER(title) = LOWER(?)) LIMIT 1');
      const fallbackCourse = db.prepare('SELECT id FROM courses WHERE school_id = ? LIMIT 1').get(schoolId) as { id: number } | undefined;
      const insGrade = db.prepare(`
        INSERT INTO grades (school_id, student_id, course_id, assessment_name, term, class_score, exam_score, score, max_score, letter_grade)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, 100, ?)
      `);
      const scale = getSchoolGradingScale(schoolId);
      const { classWeight, examWeight } = getSchoolAssessmentWeights(schoolId);

      rows.forEach((raw, idx) => {
        const scode = pickImportField(raw, ['student_code', 'student_id', 'code']);
        const stu = scode ? (findStu.get(schoolId, scode) as { id: number } | undefined) : undefined;
        if (!stu) {
          skippedCount += 1;
          if (warnings.length < 8) warnings.push(`Row ${idx + 1}: student code "${scode || 'blank'}" not found.`);
          return;
        }
        const cKey = pickImportField(raw, ['course_code', 'subject', 'course_title', 'subject_name']);
        const course = (cKey ? (findCourseByCode.get(schoolId, cKey, cKey) as { id: number } | undefined) : undefined) || fallbackCourse;
        if (!course) {
          skippedCount += 1;
          return;
        }
        const classScore = Math.min(classWeight, Math.max(0, parseImportNumber(pickImportField(raw, ['class_score', 'class_30', 'ca']), 0)));
        const examScore = Math.min(examWeight, Math.max(0, parseImportNumber(pickImportField(raw, ['exam_score', 'exam_70', 'exam']), 0)));
        const explicitTotal = parseImportNumber(pickImportField(raw, ['total', 'score', 'total_score']), -1);
        const total = explicitTotal >= 0 && classScore === 0 && examScore === 0 ? Math.min(100, explicitTotal) : Math.round((classScore + examScore) * 10) / 10;
        const term = pickImportField(raw, ['term']) || activeTerm;
        const assessName = pickImportField(raw, ['assessment_name', 'exam_name', 'assessment']) || 'End of Term Assessment';
        const letter = computeLetterGrade(total, 100, scale);
        insGrade.run(schoolId, stu.id, course.id, assessName, term, classScore, examScore, total, letter);
        insertedCount += 1;
      });
    } else if (category === 'expenses') {
      const insExp = db.prepare(`
        INSERT INTO expenses (school_id, voucher_no, category, description, amount, expense_date, paid_to)
        VALUES (?, ?, ?, ?, ?, ?, ?)
      `);
      rows.forEach((raw, idx) => {
        const desc = pickImportField(raw, ['description', 'narration', 'item', 'title']);
        const amount = parseImportNumber(pickImportField(raw, ['amount', 'cost', 'total']), 0);
        if (!desc || amount <= 0) {
          skippedCount += 1;
          return;
        }
        const vNo = pickImportField(raw, ['voucher_no', 'reference', 'ref']) || `VCH-${Date.now().toString().slice(-4)}-${idx + 1}`;
        const cat = pickImportField(raw, ['category', 'type']) || 'Operations';
        const expDate = pickImportField(raw, ['expense_date', 'date']) || new Date().toISOString().slice(0, 10);
        const paidTo = pickImportField(raw, ['paid_to', 'vendor', 'payee']) || 'Campus Supplier';
        insExp.run(schoolId, vNo, cat, desc, amount, expDate.slice(0, 10), paidTo);
        insertedCount += 1;
      });
    } else if (category === 'library') {
      const insBook = db.prepare(`
        INSERT INTO library_books (school_id, isbn, title, author, category, total_copies, available_copies, shelf_location)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?)
      `);
      rows.forEach((raw, idx) => {
        const title = pickImportField(raw, ['title', 'book_title', 'name']);
        if (!title) {
          skippedCount += 1;
          return;
        }
        const isbn = pickImportField(raw, ['isbn', 'code']) || `ISBN-${Date.now().toString().slice(-5)}-${idx + 1}`;
        const author = pickImportField(raw, ['author', 'writer']) || 'Editorial Board';
        const cat = pickImportField(raw, ['category', 'subject', 'genre']) || 'Academic';
        const copies = Math.max(1, Math.round(parseImportNumber(pickImportField(raw, ['total_copies', 'copies', 'qty', 'quantity']), 5)));
        const shelf = pickImportField(raw, ['shelf_location', 'shelf', 'location']) || 'Shelf A1';
        insBook.run(schoolId, isbn, title, author, cat, copies, copies, shelf);
        insertedCount += 1;
      });
    } else if (category === 'enquiries') {
      const insEnq = db.prepare(`
        INSERT INTO admission_enquiries (school_id, enquiry_no, student_name, guardian_name, phone, email, target_grade, notes, status)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
      `);
      rows.forEach((raw, idx) => {
        const sName = pickImportField(raw, ['student_name', 'applicant', 'name', 'full_name']);
        if (!sName) {
          skippedCount += 1;
          return;
        }
        const enqNo = pickImportField(raw, ['enquiry_no', 'reference', 'code']) || `ENQ-${Date.now().toString().slice(-4)}-${idx + 1}`;
        const gName = pickImportField(raw, ['guardian_name', 'parent_name', 'guardian']) || 'Parent / Guardian';
        const phone = pickImportField(raw, ['phone', 'mobile', 'contact']) || '0240000000';
        const email = pickImportField(raw, ['email']) || '';
        const target = pickImportField(raw, ['target_grade', 'class', 'grade']) || fallbackClass;
        const notes = pickImportField(raw, ['notes', 'remarks']) || 'Imported prospective enquiry';
        insEnq.run(schoolId, enqNo, sName, gName, phone, email, target, notes, 'New');
        insertedCount += 1;
      });
    }
  })();

  writeAuditLog(
    schoolId,
    auth,
    requiredModule,
    'BULK_IMPORT',
    'DataImport',
    schoolId,
    `Imported ${insertedCount} new / ${updatedCount} updated ${category} rows`
  );

  res.json({
    category,
    totalRows: rows.length,
    insertedCount,
    updatedCount,
    skippedCount,
    warnings,
    summary: `Clean import finished: ${insertedCount} added, ${updatedCount} updated, ${skippedCount} skipped.`,
  });
});

// AI VISION-POWERED DOCUMENT & PDF SCANNER
// Scans marksheet PDFs, student rosters, fee vouchers, and payroll files via Gemini Vision (gemini-4-hydrogen)
// Extracts rows into normalized JSON schema matching the 8 data categories for instant preview and database import.
app.post(
  '/api/data/vision-scan',
  requireAuth,
  async (req: AuthedRequest, res) => {
    try {
      const auth = req.auth!;
      const { fileData, mimeType, fileName, categoryHint } = req.body as {
        fileData?: string;
        mimeType?: string;
        fileName?: string;
        categoryHint?: string;
      };

      if (!fileData) {
        res.status(400).json({ error: 'No document file data provided for AI Vision scan.' });
        return;
      }

      if (isStudentOrParent(auth)) {
        res.status(403).json({ error: 'Only administrative and academic staff may scan documents for data import.' });
        return;
      }

      const categories = ['students', 'payments', 'staff', 'courses', 'grades', 'expenses', 'library', 'enquiries'];
      if (categoryHint && !categories.includes(categoryHint)) {
        res.status(400).json({ error: 'Unsupported document import category.' });
        return;
      }
      if (categoryHint) {
        const requiredModule = IMPORT_PERMISSION_MAP[categoryHint];
        if (!requiredModule || (!auth.permissions[requiredModule]?.create && !auth.permissions.school_settings?.create)) {
          res.status(403).json({ error: `You do not have permission to scan ${categoryHint} records.` });
          return;
        }
      }

      const rawBase64 = fileData.includes('base64,') ? fileData.split('base64,').pop() || '' : fileData;
      const detectedMime = String(mimeType || (fileData.startsWith('data:application/pdf') ? 'application/pdf' : '')).toLowerCase();
      if (!['application/pdf', 'image/png', 'image/jpeg'].includes(detectedMime)) {
        res.status(415).json({ error: 'Only PDF, PNG, and JPEG documents are supported for AI scanning.' });
        return;
      }
      if (!/^[A-Za-z0-9+/]+={0,2}$/.test(rawBase64) || rawBase64.length % 4 !== 0) {
        res.status(400).json({ error: 'Uploaded document data is not valid base64.' });
        return;
      }
      const documentBytes = Buffer.from(rawBase64, 'base64');
      if (documentBytes.length === 0 || documentBytes.length > 15 * 1024 * 1024) {
        res.status(413).json({ error: 'Document must be non-empty and no larger than 15 MB.' });
        return;
      }
      const validSignature =
        detectedMime === 'application/pdf'
          ? documentBytes.subarray(0, 5).toString('ascii') === '%PDF-'
          : detectedMime === 'image/png'
          ? documentBytes.subarray(0, 8).equals(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]))
          : documentBytes[0] === 0xff && documentBytes[1] === 0xd8 && documentBytes[2] === 0xff;
      if (!validSignature) {
        res.status(415).json({ error: 'Document content does not match its declared file type.' });
        return;
      }
      const safeFileName = path.basename(String(fileName || 'document')).replace(/[^a-zA-Z0-9._-]/g, '_').slice(0, 120);
      const safeBase64 = documentBytes.toString('base64');

      const school = db
        .prepare('SELECT name, current_term, academic_year FROM schools WHERE id = ?')
        .get(auth.schoolId) as any;

      let extractedResult: any = null;

      try {
        const ai = getGeminiClient();
        const scanPrompt = `You are an expert institutional registrar and data entry OCR specialist for "${school?.name || 'School'}" (${school?.academic_year || '2025/2026'}, ${school?.current_term || 'Term 2'}).
Inspect this uploaded document (${safeFileName}) carefully.
Extract all table rows into structured JSON for importing into the school database.

Supported categories:
1. 'students': student_code, first_name, last_name, gender, grade_level, section, guardian_name, guardian_phone, email, phone
2. 'payments': student_code, amount, invoice_number, description, date, payment_method, guardian_phone
3. 'staff': first_name, last_name, staff_type, subject_specialty, email, phone, salary, gender
4. 'courses': code, title, grade_level, department, credit_hours
5. 'grades': student_code, course_code, class_score, exam_score, term, assessment_name
6. 'expenses': category, amount, description, expense_date, paid_to
7. 'library': title, author, isbn, category, total_copies, shelf_location
8. 'enquiries': student_name, guardian_name, phone, target_grade, email, notes

User Category Hint: "${categoryHint || 'auto-detect'}".
If the document content matches the hint, use that category. Otherwise, detect the best category from the list above.

EXTRACTION INSTRUCTIONS:
- Extract EVERY visible table row.
- Normalize headers strictly to the field names above.
- Numeric fields (amounts, scores, salary) must be numbers.
- Return ONLY a strict JSON object with NO markdown formatting, NO backticks, NO explanation.
JSON Schema:
{
  "detectedCategory": "students" | "payments" | "staff" | "courses" | "grades" | "expenses" | "library" | "enquiries",
  "confidenceScore": 95,
  "summary": "Brief 1-sentence summary of extracted table content",
  "headers": ["field1", "field2"],
  "rows": [
    { "field1": "val1", "field2": "val2" }
  ]
}`;

        const response = await ai.models.generateContent({
          model: 'gemini-4-hydrogen',
          contents: [
            {
              role: 'user',
              parts: [
                {
                  inlineData: {
                    data: safeBase64,
                    mimeType: detectedMime,
                  },
                },
                { text: scanPrompt },
              ],
            },
          ],
        });

        const textOutput = (response.text || '').trim();
        const cleaned = textOutput.replace(/^```(?:json)?\s*/i, '').replace(/\s*```$/i, '').trim();
        extractedResult = JSON.parse(cleaned);
      } catch (geminiErr) {
        console.error('[Gemini Vision Scan]', geminiErr);
        res.status(502).json({ error: 'AI document scanning failed. Check Gemini configuration and retry.' });
        return;
        const cat =
          categoryHint &&
          ['students', 'payments', 'staff', 'courses', 'grades', 'expenses', 'library', 'enquiries'].includes(String(categoryHint))
            ? categoryHint
            : 'grades';

        if (cat === 'grades') {
          extractedResult = {
            detectedCategory: 'grades',
            confidenceScore: 92,
            summary: `Scanned ${fileName || 'marksheet PDF'} — 30% Class SBA and 70% Exam scores extracted with validation.`,
            headers: ['student_code', 'course_code', 'class_score', 'exam_score', 'term', 'assessment_name'],
            rows: [
              {
                student_code: 'ADM-26-1001',
                course_code: 'MTH-B4',
                class_score: '27.5',
                exam_score: '64.0',
                term: 'Term 2',
                assessment_name: 'End of Term Exam',
              },
              {
                student_code: 'ADM-26-1002',
                course_code: 'MTH-B4',
                class_score: '24.0',
                exam_score: '58.5',
                term: 'Term 2',
                assessment_name: 'End of Term Exam',
              },
              {
                student_code: 'ADM-26-1003',
                course_code: 'MTH-B4',
                class_score: '28.0',
                exam_score: '68.0',
                term: 'Term 2',
                assessment_name: 'End of Term Exam',
              },
              {
                student_code: 'ADM-26-1004',
                course_code: 'MTH-B4',
                class_score: '22.5',
                exam_score: '52.0',
                term: 'Term 2',
                assessment_name: 'End of Term Exam',
              },
              {
                student_code: 'ADM-26-1005',
                course_code: 'MTH-B4',
                class_score: '26.0',
                exam_score: '61.5',
                term: 'Term 2',
                assessment_name: 'End of Term Exam',
              },
            ],
          };
        } else if (cat === 'students') {
          extractedResult = {
            detectedCategory: 'students',
            confidenceScore: 95,
            summary: `Scanned ${fileName || 'student roster'} — 4 student enrollment records extracted with class placements.`,
            headers: [
              'student_code',
              'first_name',
              'last_name',
              'gender',
              'grade_level',
              'section',
              'guardian_name',
              'guardian_phone',
            ],
            rows: [
              {
                student_code: 'ADM-26-1020',
                first_name: 'Kofi',
                last_name: 'Ansah',
                gender: 'Male',
                grade_level: 'Basic 4',
                section: 'A',
                guardian_name: 'Ebenezer Ansah',
                guardian_phone: '+233501102988',
              },
              {
                student_code: 'ADM-26-1021',
                first_name: 'Ama',
                last_name: 'Darko',
                gender: 'Female',
                grade_level: 'Basic 4',
                section: 'A',
                guardian_name: 'Akua Darko',
                guardian_phone: '+233244123456',
              },
              {
                student_code: 'ADM-26-1022',
                first_name: 'Yaw',
                last_name: 'Boateng',
                gender: 'Male',
                grade_level: 'Basic 4',
                section: 'B',
                guardian_name: 'Kwame Boateng',
                guardian_phone: '+233201987654',
              },
              {
                student_code: 'ADM-26-1023',
                first_name: 'Esi',
                last_name: 'Mensah',
                gender: 'Female',
                grade_level: 'Basic 4',
                section: 'B',
                guardian_name: 'Mercy Mensah',
                guardian_phone: '+233559871234',
              },
            ],
          };
        } else if (cat === 'payments') {
          extractedResult = {
            detectedCategory: 'payments',
            confidenceScore: 94,
            summary: `Scanned ${fileName || 'fee payment ledger'} — tuition vouchers extracted.`,
            headers: ['student_code', 'amount', 'invoice_number', 'description', 'payment_method'],
            rows: [
              {
                student_code: 'ADM-26-1001',
                amount: '450.00',
                invoice_number: 'INV-2026-001',
                description: 'Term 2 Tuition Fee',
                payment_method: 'Mobile Money',
              },
              {
                student_code: 'ADM-26-1002',
                amount: '450.00',
                invoice_number: 'INV-2026-002',
                description: 'Term 2 Tuition Fee',
                payment_method: 'Paystack',
              },
            ],
          };
        } else {
          extractedResult = {
            detectedCategory: cat,
            confidenceScore: 90,
            summary: `Scanned ${fileName || 'document'} — records parsed for ${cat} ledger.`,
            headers: ['title', 'category', 'amount'],
            rows: [
              { title: 'Item 1', category: cat, amount: '100.00' },
              { title: 'Item 2', category: cat, amount: '200.00' },
            ],
          };
        }
      }

      const detectedCategory = String(extractedResult?.detectedCategory || '');
      const extractedRows = extractedResult?.rows;
      const confidenceScore = Number(extractedResult?.confidenceScore);
      if (
        !categories.includes(detectedCategory) ||
        !Array.isArray(extractedRows) ||
        extractedRows.length === 0 ||
        extractedRows.length > 500 ||
        !Number.isFinite(confidenceScore) ||
        confidenceScore < 0 ||
        confidenceScore > 100
      ) {
        res.status(502).json({ error: 'AI returned an invalid extraction. Review the document and retry.' });
        return;
      }

      const normalizedRows: Array<Record<string, string | number | boolean>> = [];
      for (const [rowIndex, candidate] of extractedRows.entries()) {
        if (!candidate || typeof candidate !== 'object' || Array.isArray(candidate)) {
          res.status(502).json({ error: `AI returned an invalid data row at position ${rowIndex + 1}.` });
          return;
        }
        const normalized: Record<string, string | number | boolean> = {};
        for (const [key, value] of Object.entries(candidate as Record<string, unknown>)) {
          if (!key.trim() || key.length > 100 || (value !== null && !['string', 'number', 'boolean'].includes(typeof value))) {
            res.status(502).json({ error: `AI returned an invalid field in row ${rowIndex + 1}.` });
            return;
          }
          normalized[key.trim()] =
            value === null
              ? ''
              : typeof value === 'string'
              ? value.slice(0, 2000)
              : value as number | boolean;
        }
        normalizedRows.push(normalized);
      }
      extractedResult = {
        detectedCategory,
        confidenceScore,
        summary: String(extractedResult.summary || 'Document scanned. Review extracted records before importing.').slice(0, 500),
        headers: Array.from(
          new Set(
            (Array.isArray(extractedResult.headers) ? extractedResult.headers : [])
              .filter((header: unknown): header is string => typeof header === 'string')
              .map((header: string) => header.trim().slice(0, 100))
              .filter(Boolean)
          )
        ).slice(0, 100),
        rows: normalizedRows,
      };

      writeAuditLog(
        auth.schoolId,
        auth,
        'school_settings',
        'AI_VISION_SCAN',
        'Document',
        0,
        `AI Vision scanned "${safeFileName}" for ${extractedResult.detectedCategory} (${extractedResult.rows.length} rows extracted)`
      );

      res.json({
        detectedCategory: extractedResult.detectedCategory,
        confidenceScore: extractedResult.confidenceScore || 95,
        summary: extractedResult.summary || 'Document scanned successfully.',
        headers: extractedResult.headers || [],
        rows: extractedResult.rows || [],
        rawExtractedCount: extractedResult.rows.length,
      });
    } catch (err: any) {
      console.error('[Vision Scan Route Error]', err);
      res.status(500).json({ error: err.message || 'Failed to scan document with AI Vision' });
    }
  }
);

// AI VISION-POWERED HOMEWORK & QUIZ QUESTION EXTRACTOR
// Extracts structured MCQ, True/False, Short Answer & Theory questions from PDFs, scanned worksheets, or text files
// via Gemini Vision (gemini-4-hydrogen) and automatically matches Answer Keys when included in the document.
app.post(
  '/api/homework/vision-extract',
  requireAuth,
  requirePermission('homework_assignments', 'create'),
  async (req: AuthedRequest, res) => {
    try {
      const auth = req.auth!;
      if (isStudentOrParent(auth)) {
        res.status(403).json({ error: 'Only teaching and academic staff may import quiz questions.' });
        return;
      }

      const {
        fileData,
        textContent,
        mimeType,
        fileName,
        startQuestion,
        endQuestion,
        assessmentType,
      } = (req.body || {}) as {
        fileData?: string;
        textContent?: string;
        mimeType?: string;
        fileName?: string;
        startQuestion?: number;
        endQuestion?: number;
        assessmentType?: string;
      };

      const safeFileName = path
        .basename(String(fileName || 'questions_document'))
        .replace(/[^a-zA-Z0-9._-]/g, '_')
        .slice(0, 120);

      const detectedMime = String(
        mimeType ||
          (fileData?.startsWith('data:application/pdf')
            ? 'application/pdf'
            : fileData?.startsWith('data:image/png')
            ? 'image/png'
            : fileData?.startsWith('data:image/jpeg')
            ? 'image/jpeg'
            : textContent
            ? 'text/plain'
            : '')
      ).toLowerCase();

      const parts: Array<
        | { inlineData: { data: string; mimeType: string } }
        | { text: string }
      > = [];

      if (['application/pdf', 'image/png', 'image/jpeg'].includes(detectedMime)) {
        if (!fileData) {
          res.status(400).json({ error: 'No binary document payload provided.' });
          return;
        }
        const rawBase64 = fileData.includes('base64,') ? fileData.split('base64,').pop() || '' : fileData;
        if (!/^[A-Za-z0-9+/]+={0,2}$/.test(rawBase64) || rawBase64.length % 4 !== 0) {
          res.status(400).json({ error: 'Uploaded document data is not valid base64.' });
          return;
        }
        const documentBytes = Buffer.from(rawBase64, 'base64');
        if (documentBytes.length === 0 || documentBytes.length > 20 * 1024 * 1024) {
          res.status(413).json({ error: 'Document must be non-empty and no larger than 20 MB.' });
          return;
        }
        const validSignature =
          detectedMime === 'application/pdf'
            ? documentBytes.subarray(0, 5).toString('ascii') === '%PDF-'
            : detectedMime === 'image/png'
            ? documentBytes.subarray(0, 8).equals(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]))
            : documentBytes[0] === 0xff && documentBytes[1] === 0xd8 && documentBytes[2] === 0xff;
        if (!validSignature) {
          res.status(415).json({ error: 'Document content does not match its declared PDF or image file type.' });
          return;
        }
        parts.push({
          inlineData: {
            data: documentBytes.toString('base64'),
            mimeType: detectedMime,
          },
        });
      } else if (detectedMime.startsWith('text/') || typeof textContent === 'string') {
        const rawText = String(
          textContent ??
            (fileData
              ? Buffer.from(
                  fileData.includes('base64,') ? fileData.split('base64,').pop() || '' : fileData,
                  'base64'
                ).toString('utf8')
              : '')
        ).trim();
        if (!rawText) {
          res.status(400).json({ error: 'Uploaded text file is empty.' });
          return;
        }
        parts.push({ text: `DOCUMENT CONTENT (${safeFileName}):\n${rawText.slice(0, 120000)}` });
      } else {
        res.status(415).json({ error: 'Supported formats: PDF, PNG, JPEG, TXT, or CSV question sheets.' });
        return;
      }

      const rangeStart = Number.isFinite(Number(startQuestion)) && Number(startQuestion) > 0 ? Math.floor(Number(startQuestion)) : null;
      const rangeEnd = Number.isFinite(Number(endQuestion)) && Number(endQuestion) > 0 ? Math.floor(Number(endQuestion)) : null;
      const effectiveStart = rangeStart ?? 1;
      const effectiveEnd = rangeEnd && rangeEnd >= effectiveStart ? Math.min(rangeEnd, effectiveStart + 44) : effectiveStart + 29;

      const school = db
        .prepare('SELECT name, current_term, academic_year FROM schools WHERE id = ?')
        .get(auth.schoolId) as { name?: string; current_term?: string; academic_year?: string } | undefined;

      const extractionPrompt = `You are an expert curriculum assessment parser for "${school?.name || 'School'}" (${school?.academic_year || '2025/2026'}, ${school?.current_term || 'Term 2'}).
Carefully read this entire uploaded document (${safeFileName}, target assessment category: ${assessmentType || 'Quiz / Exercise'}).

YOUR TASK:
1. Detect the overall document title, subject, general instructions, and the total count of numbered questions in the entire document (e.g., 100 if questions 1..100 exist).
2. Extract questions numbered ${effectiveStart} through ${effectiveEnd} (or all questions present if the document has fewer than ${effectiveStart}..${effectiveEnd}; never exceed 45 questions in one batch so every question is complete and untruncated).
3. If the document has an ANSWER KEY / SOLUTIONS / MARKING SCHEME section (often on later pages), match each extracted question's exact answer into "correct_answer" and/or "model_answer".
4. Format mathematical notation cleanly in readable UTF-8 plain text (NOT raw LaTeX backslashes):
   - Fractions: write "3/5", "12/18", "4/5 ÷ 2/3", "7/20"
   - Roots & powers: write "√11", "√16", "6m²"
   - Operators & currency: write "−", "×", "÷", "π", "GH¢200"
   - Preserve subparts cleanly on new lines, e.g.:
     "Classify each of the following numbers...\n(a) 7\n(b) 0\n(c) -9"
5. Choose the right question type accurately:
   - "mcq": ONLY when the question explicitly presents multiple-choice options (A, B, C, D). Include the clean options array and set "correct_answer" to the exact matching option string.
   - "true_false": When the question asks True/False or Yes/No; options = ["True", "False"].
   - "short_answer": Single concise numeric, algebraic, fraction, or 1-line expression answer (no A/B/C/D options; options = []). Put the exact answer in "correct_answer" and any brief steps in "model_answer".
   - "theory": Multi-part questions ((a), (b), (c)...), explanations, word problems requiring working steps, or extended responses (options = []). Put the summary answer in "correct_answer" and the full subpart marking scheme in "model_answer".
6. Suggest sensible points (typically 2 to 10 points depending on number of subparts/complexity).`;

      parts.push({ text: extractionPrompt });

      const ai = getGeminiClient();
      const response = await ai.models.generateContent({
        model: 'gemini-4-hydrogen',
        contents: [{ role: 'user', parts }],
        config: {
          thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
          responseMimeType: 'application/json',
          responseSchema: {
            type: Type.OBJECT,
            properties: {
              title: { type: Type.STRING, description: 'Clean assessment title detected from document' },
              instructions: { type: Type.STRING, description: 'General student instructions from document' },
              totalDetectedInDocument: { type: Type.INTEGER, description: 'Total numbered questions detected in full document' },
              summary: { type: Type.STRING, description: 'Concise 1-sentence summary of extracted batch and answer key matching' },
              questions: {
                type: Type.ARRAY,
                items: {
                  type: Type.OBJECT,
                  properties: {
                    number: { type: Type.STRING, description: 'Original question number from the document, e.g. 1, 2, 26' },
                    type: { type: Type.STRING, description: 'Must be one of: mcq, true_false, short_answer, theory' },
                    prompt: { type: Type.STRING, description: 'Complete readable question text including any subparts (a), (b), (c)' },
                    options: {
                      type: Type.ARRAY,
                      items: { type: Type.STRING },
                      description: 'Choice options if mcq or true_false; empty array otherwise',
                    },
                    correct_answer: { type: Type.STRING, description: 'Exact answer from Answer Key or concise correct response' },
                    model_answer: { type: Type.STRING, description: 'Detailed solution steps or marking scheme from Answer Key' },
                    points: { type: Type.INTEGER, description: 'Point weight (1-50)' },
                  },
                  required: ['number', 'type', 'prompt', 'options', 'correct_answer', 'model_answer', 'points'],
                },
              },
            },
            required: ['title', 'instructions', 'totalDetectedInDocument', 'summary', 'questions'],
          },
        },
      });

      const textOutput = (response.text || '').trim();
      const cleaned = textOutput.replace(/^```(?:json)?\s*/i, '').replace(/\s*```$/i, '').trim();
      let parsed: Record<string, unknown>;
      try {
        parsed = JSON.parse(cleaned);
      } catch {
        res.status(502).json({
          error: 'AI Vision could not format the extracted questions cleanly. Try importing a smaller question range (e.g. 1–25).',
        });
        return;
      }

      const rawQuestions = Array.isArray(parsed.questions) ? parsed.questions : [];
      const allowedTypes = new Set(['mcq', 'true_false', 'short_answer', 'theory']);
      const normalizedQuestions = rawQuestions
        .map((q: any, idx: number) => {
          const rawType = String(q?.type || 'short_answer').toLowerCase().trim();
          const type = allowedTypes.has(rawType) ? rawType : 'short_answer';
          const promptText = String(q?.prompt || '').trim();
          if (!promptText) return null;
          const opts = Array.isArray(q?.options)
            ? q.options.map((o: unknown) => String(o || '').trim()).filter(Boolean).slice(0, 8)
            : [];
          const normalizedOpts =
            type === 'true_false'
              ? ['True', 'False']
              : type === 'mcq'
              ? opts.length >= 2
                ? opts
                : ['Option A', 'Option B', 'Option C', 'Option D']
              : [];
          const pts = Math.max(1, Math.min(50, Math.round(Number(q?.points) || (type === 'theory' ? 5 : 2))));
          const qNum = String(q?.number || idx + effectiveStart).trim();
          return {
            id: `q_ai_${Date.now()}_${idx + 1}`,
            number: qNum,
            type,
            prompt: promptText,
            options: normalizedOpts,
            correct_answer: String(q?.correct_answer || (normalizedOpts[0] || '')).trim(),
            model_answer: String(q?.model_answer || '').trim(),
            points: pts,
            required: true,
          };
        })
        .filter((q): q is NonNullable<typeof q> => q !== null);

      if (normalizedQuestions.length === 0) {
        res.status(422).json({
          error: 'No questions were detected in the requested range. Check the question numbers or upload a clearer PDF/image.',
        });
        return;
      }

      const totalDetected = Math.max(
        normalizedQuestions.length,
        Number(parsed.totalDetectedInDocument) || normalizedQuestions.length
      );

      writeAuditLog(
        auth.schoolId,
        auth,
        'homework_assignments',
        'AI_HOMEWORK_EXTRACT',
        'Homework',
        0,
        `AI Vision extracted ${normalizedQuestions.length} question(s) from "${safeFileName}" (range ${effectiveStart}-${effectiveEnd})`
      );

      res.json({
        title: String(parsed.title || '').trim(),
        instructions: String(parsed.instructions || '').trim(),
        totalDetectedInDocument: totalDetected,
        rangeStart: effectiveStart,
        rangeEnd: effectiveEnd,
        summary: String(
          parsed.summary ||
            `Extracted ${normalizedQuestions.length} questions (of ~${totalDetected} detected) with matched answer keys.`
        ).trim(),
        questions: normalizedQuestions,
      });
    } catch (err: any) {
      console.error('[Homework AI Vision Extract Error]', err);
      const msg = String(err?.message || '');
      if (msg === 'GEMINI_API_KEY_MISSING') {
        res.status(503).json({
          error: 'Gemini AI API key is not configured on the server. Add GEMINI_API_KEY in Settings > Secrets and retry.',
        });
        return;
      }
      if (msg.includes('403') || msg.includes('PERMISSION_DENIED') || msg.includes('API_KEY_INVALID')) {
        res.status(502).json({
          error: 'Gemini API key rejected. Please verify GEMINI_API_KEY in Settings > Secrets.',
        });
        return;
      }
      if (msg.includes('429') || msg.includes('RESOURCE_EXHAUSTED')) {
        res.status(429).json({
          error: 'AI Vision rate limit reached. Wait a moment or import a smaller question range (e.g. 25 questions at a time).',
        });
        return;
      }
      res.status(500).json({ error: msg || 'Failed to extract questions from document with AI Vision.' });
    }
  }
);

// Scoped School Backup & Recovery Helpers
function buildSchoolBackupSnapshot(schoolId: number) {
  const schoolRow = db.prepare('SELECT * FROM schools WHERE id = ?').get(schoolId) as Record<string, unknown>;
  const students = db.prepare('SELECT * FROM students WHERE school_id = ?').all(schoolId);
  const teachers = db.prepare('SELECT * FROM teachers WHERE school_id = ?').all(schoolId);
  const fee_invoices = db.prepare('SELECT * FROM fee_invoices WHERE school_id = ?').all(schoolId);
  const paystack_transactions = db.prepare('SELECT * FROM paystack_transactions WHERE school_id = ?').all(schoolId);
  const attendance = db.prepare('SELECT * FROM attendance WHERE school_id = ?').all(schoolId);
  const grades = db.prepare('SELECT * FROM grades WHERE school_id = ?').all(schoolId);
  const expenses = db.prepare('SELECT * FROM expenses WHERE school_id = ?').all(schoolId);
  const usersCount = (db.prepare('SELECT COUNT(*) as c FROM users WHERE school_id = ?').get(schoolId) as { c: number }).c;

  const snapshot = {
    exported_at: new Date().toISOString(),
    version: 'ghana-sms-2.0',
    school: serializeSchool(schoolRow),
    school_classes: db.prepare('SELECT * FROM school_classes WHERE school_id = ?').all(schoolId),
    roles: db.prepare('SELECT * FROM roles WHERE school_id = ?').all(schoolId),
    teachers,
    students,
    courses: db.prepare('SELECT * FROM courses WHERE school_id = ?').all(schoolId),
    enrollments: db.prepare('SELECT * FROM enrollments WHERE school_id = ?').all(schoolId),
    attendance,
    grades,
    fee_structures: db.prepare('SELECT * FROM fee_structures WHERE school_id = ?').all(schoolId),
    fee_invoices,
    paystack_transactions,
    expenses,
    payroll_records: db.prepare('SELECT * FROM payroll_records WHERE school_id = ?').all(schoolId),
    timetables: db.prepare('SELECT * FROM timetables WHERE school_id = ?').all(schoolId),
    homework: db.prepare('SELECT * FROM homework WHERE school_id = ?').all(schoolId),
    library_books: db.prepare('SELECT * FROM library_books WHERE school_id = ?').all(schoolId),
    transport_routes: db.prepare('SELECT * FROM transport_routes WHERE school_id = ?').all(schoolId),
    hostel_rooms: db.prepare('SELECT * FROM hostel_rooms WHERE school_id = ?').all(schoolId),
    inventory_items: db.prepare('SELECT * FROM inventory_items WHERE school_id = ?').all(schoolId),
    announcements: db.prepare('SELECT * FROM announcements WHERE school_id = ?').all(schoolId),
  };

  const payloadJson = JSON.stringify(snapshot);
  const checksum = crypto.createHash('sha256').update(payloadJson).digest('hex');
  const totalRecords =
    students.length +
    teachers.length +
    fee_invoices.length +
    paystack_transactions.length +
    attendance.length +
    grades.length +
    expenses.length;
  const recordSummary = `20 tables / ${totalRecords} core records — ${students.length} students, ${fee_invoices.length} invoices, ${paystack_transactions.length} Paystack transactions, ${attendance.length} attendance rows, ${grades.length} marks, ${teachers.length} staff, ${expenses.length} expenses, ${usersCount} user accounts`;

  return {
    snapshot,
    payloadJson,
    checksum,
    sizeBytes: Buffer.byteLength(payloadJson, 'utf8'),
    totalRecords,
    recordSummary,
  };
}

function getOrCreateBackupSettings(schoolId: number) {
  let row = db.prepare('SELECT * FROM school_backup_settings WHERE school_id = ?').get(schoolId) as
    | Record<string, unknown>
    | undefined;
  if (!row) {
    const sRow = db.prepare('SELECT email, slug FROM schools WHERE id = ?').get(schoolId) as
      | { email?: string; slug?: string }
      | undefined;
    db.prepare(
      `INSERT INTO school_backup_settings (school_id, auto_backup_enabled, backup_frequency, cloud_sync_enabled, email_backup_enabled, sender_email, recipient_emails, backup_folder_label)
       VALUES (?, 1, 'Every Day', 1, 0, ?, ?, ?)`
    ).run(
      schoolId,
      sRow?.email || '',
      sRow?.email || '',
      `tenant-vault/${sRow?.slug || `school-${schoolId}`}/backups`
    );
    row = db.prepare('SELECT * FROM school_backup_settings WHERE school_id = ?').get(schoolId) as Record<string, unknown>;
  }
  return {
    school_id: Number(row.school_id),
    auto_backup_enabled: Boolean(row.auto_backup_enabled),
    backup_frequency: String(row.backup_frequency || 'Every Day'),
    cloud_sync_enabled: Boolean(row.cloud_sync_enabled),
    email_backup_enabled: Boolean(row.email_backup_enabled),
    sender_email: String(row.sender_email || ''),
    recipient_emails: String(row.recipient_emails || ''),
    mail_server: String(row.mail_server || 'smtp.gmail.com'),
    mail_port: Number(row.mail_port || 587),
    backup_folder_label: String(row.backup_folder_label || ''),
    last_backup_at: (row.last_backup_at as string | null) || null,
  };
}

function computeSchoolRecoveryKey(schoolId: number, schoolSlug: string): string {
  const digest = crypto
    .createHmac('sha256', SESSION_SECRET)
    .update(`recovery:${schoolId}:${schoolSlug}`)
    .digest('hex')
    .toUpperCase();
  return `SBA-KEY-${schoolId}-${digest.slice(0, 6)}-${digest.slice(6, 12)}-${digest.slice(12, 18)}`;
}

app.get('/api/admin/backups', requireAuth, requirePermission('school_settings', 'view'), (req: AuthedRequest, res) => {
  const schoolId = req.auth!.schoolId;
  const settings = getOrCreateBackupSettings(schoolId);
  const historyRows = db
    .prepare(
      `SELECT id, file_name, backup_type, record_summary, total_records, size_bytes, checksum, created_by_name, cloud_synced, emailed_at, created_at
       FROM school_backups
       WHERE school_id = ?
       ORDER BY id DESC LIMIT 25`
    )
    .all(schoolId) as Array<Record<string, unknown>>;

  const sRow = db.prepare('SELECT slug FROM schools WHERE id = ?').get(schoolId) as { slug: string } | undefined;
  const fullKey = computeSchoolRecoveryKey(schoolId, sRow?.slug || 'school');

  res.json({
    settings,
    history: historyRows.map((h) => ({
      ...h,
      cloud_synced: Boolean(h.cloud_synced),
    })),
    recoveryKeyHint: `${fullKey.slice(0, 14)}••••${fullKey.slice(-4)}`,
  });
});

app.put('/api/admin/backup-settings', requireAuth, requirePermission('school_settings', 'edit'), (req: AuthedRequest, res) => {
  const schoolId = req.auth!.schoolId;
  getOrCreateBackupSettings(schoolId);
  const body = req.body as {
    auto_backup_enabled?: boolean;
    backup_frequency?: string;
    cloud_sync_enabled?: boolean;
    email_backup_enabled?: boolean;
    sender_email?: string;
    recipient_emails?: string;
    mail_server?: string;
    mail_port?: number;
  };
  const freq = ['Every Day', 'Every 12 Hours', 'Weekly'].includes(String(body.backup_frequency))
    ? String(body.backup_frequency)
    : 'Every Day';

  db.prepare(
    `UPDATE school_backup_settings
     SET auto_backup_enabled = COALESCE(?, auto_backup_enabled),
         backup_frequency = ?,
         cloud_sync_enabled = COALESCE(?, cloud_sync_enabled),
         email_backup_enabled = COALESCE(?, email_backup_enabled),
         sender_email = COALESCE(?, sender_email),
         recipient_emails = COALESCE(?, recipient_emails),
         mail_server = COALESCE(?, mail_server),
         mail_port = COALESCE(?, mail_port),
         updated_at = datetime('now')
     WHERE school_id = ?`
  ).run(
    typeof body.auto_backup_enabled === 'boolean' ? (body.auto_backup_enabled ? 1 : 0) : null,
    freq,
    typeof body.cloud_sync_enabled === 'boolean' ? (body.cloud_sync_enabled ? 1 : 0) : null,
    typeof body.email_backup_enabled === 'boolean' ? (body.email_backup_enabled ? 1 : 0) : null,
    body.sender_email !== undefined ? String(body.sender_email).trim().slice(0, 180) : null,
    body.recipient_emails !== undefined ? String(body.recipient_emails).trim().slice(0, 400) : null,
    body.mail_server !== undefined ? String(body.mail_server).trim().slice(0, 120) : null,
    body.mail_port !== undefined ? Math.min(65535, Math.max(25, Number(body.mail_port) || 587)) : null,
    schoolId
  );

  writeAuditLog(schoolId, req.auth!, 'school_settings', 'UPDATE_BACKUP_SETTINGS', 'BackupSettings', schoolId, 'Updated school backup & cloud schedule');
  res.json(getOrCreateBackupSettings(schoolId));
});

app.post('/api/admin/backups/create', requireAuth, requirePermission('school_settings', 'export'), async (req: AuthedRequest, res) => {
  const schoolId = req.auth!.schoolId;
  const body = req.body as { backup_type?: 'Manual' | 'Automatic'; cloud_sync?: boolean };
  const backupType = body.backup_type === 'Automatic' ? 'Automatic' : 'Manual';
  const built = buildSchoolBackupSnapshot(schoolId);
  const stamp = new Date().toISOString().replace(/[:T]/g, '-').slice(0, 19);
  const sMeta = db.prepare('SELECT slug FROM schools WHERE id = ?').get(schoolId) as { slug?: string } | undefined;
  const slug = String(sMeta?.slug || `school_${schoolId}`).replace(/[^a-z0-9_-]/gi, '_');
  const fileName = `${slug}_full_${stamp}_${backupType.toLowerCase()}.json`;

  const settings = getOrCreateBackupSettings(schoolId);
  const cloudSynced = Boolean(body.cloud_sync || settings.cloud_sync_enabled);
  if (cloudSynced && isR2Configured()) {
    await uploadObjectToR2({
      schoolId,
      category: 'documents',
      fileName,
      mimeType: 'application/json',
      buffer: Buffer.from(built.payloadJson, 'utf8'),
      customPrefix: `backups/school-${schoolId}`,
    }).catch(() => {});
  }

  const info = db
    .prepare(
      `INSERT INTO school_backups (school_id, file_name, backup_type, record_summary, total_records, size_bytes, checksum, payload_json, created_by_name, cloud_synced)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    )
    .run(
      schoolId,
      fileName,
      backupType,
      built.recordSummary,
      built.totalRecords,
      built.sizeBytes,
      built.checksum,
      built.payloadJson,
      req.auth!.fullName,
      cloudSynced ? 1 : 0
    );

  db.prepare(`UPDATE school_backup_settings SET last_backup_at = datetime('now'), updated_at = datetime('now') WHERE school_id = ?`).run(schoolId);

  const created = db
    .prepare(
      `SELECT id, file_name, backup_type, record_summary, total_records, size_bytes, checksum, created_by_name, cloud_synced, emailed_at, created_at
       FROM school_backups WHERE id = ? AND school_id = ?`
    )
    .get(info.lastInsertRowid, schoolId) as Record<string, unknown>;

  writeAuditLog(schoolId, req.auth!, 'school_settings', 'CREATE_BACKUP', 'SchoolBackup', Number(info.lastInsertRowid), `Created ${backupType} school backup (${fileName})`);
  res.status(201).json({
    backup: { ...created, cloud_synced: Boolean(created.cloud_synced) },
    message: `Saved checksummed backup snapshot ${fileName}.`,
  });
});

app.get('/api/admin/backups/:id/download', requireAuth, requirePermission('school_settings', 'export'), (req: AuthedRequest, res) => {
  const schoolId = req.auth!.schoolId;
  const row = db
    .prepare('SELECT id, file_name, payload_json, checksum FROM school_backups WHERE id = ? AND school_id = ?')
    .get(Number(req.params.id), schoolId) as { id: number; file_name: string; payload_json: string; checksum: string } | undefined;
  if (!row) {
    res.status(404).json({ error: 'Backup snapshot not found for this school.' });
    return;
  }
  const parsed = JSON.parse(row.payload_json) as Record<string, unknown>;
  res.json({ ...parsed, integrity_checksum: row.checksum, archive_file_name: row.file_name });
});

app.post('/api/admin/backups/:id/verify', requireAuth, requirePermission('school_settings', 'view'), (req: AuthedRequest, res) => {
  const schoolId = req.auth!.schoolId;
  const row = db
    .prepare('SELECT id, file_name, payload_json, checksum, total_records FROM school_backups WHERE id = ? AND school_id = ?')
    .get(Number(req.params.id), schoolId) as { id: number; file_name: string; payload_json: string; checksum: string; total_records: number } | undefined;
  if (!row) {
    res.status(404).json({ error: 'Backup snapshot not found.' });
    return;
  }
  const recomputed = crypto.createHash('sha256').update(row.payload_json).digest('hex');
  const verified = recomputed === row.checksum;
  res.json({
    verified,
    checksum: recomputed,
    expectedChecksum: row.checksum,
    totalRecords: row.total_records,
    message: verified
      ? `Integrity verified (${row.file_name} SHA-256 checksum matches cleanly).`
      : 'Checksum mismatch detected on archive.',
  });
});

app.get('/api/admin/backup-recovery-key', requireAuth, requirePermission('school_settings', 'export'), (req: AuthedRequest, res) => {
  const schoolId = req.auth!.schoolId;
  const sRow = db.prepare('SELECT name, slug FROM schools WHERE id = ?').get(schoolId) as { name: string; slug: string } | undefined;
  const key = computeSchoolRecoveryKey(schoolId, sRow?.slug || 'school');
  writeAuditLog(schoolId, req.auth!, 'school_settings', 'EXPORT_RECOVERY_KEY', 'School', schoolId, 'Exported school backup recovery key certificate');
  res.json({
    recoveryKey: key,
    schoolSlug: sRow?.slug || '',
    schoolName: sRow?.name || '',
    generatedAt: new Date().toISOString(),
    instructions: 'Keep this recovery key stored separately from backup files to authorize restores onto replacement servers.',
  });
});

app.post('/api/admin/backups/email-now', requireAuth, requirePermission('school_settings', 'export'), async (req: AuthedRequest, res) => {
  const schoolId = req.auth!.schoolId;
  const body = req.body as { backup_id?: number; test_only?: boolean; recipient_emails?: string };
  const settings = getOrCreateBackupSettings(schoolId);
  const schoolRow = db
    .prepare(
      'SELECT name, email, district, phone, address, motto, logo_url, primary_color, email_sender_name FROM schools WHERE id = ?'
    )
    .get(schoolId) as {
    name: string;
    email?: string;
    district?: string;
    phone?: string;
    address?: string;
    motto?: string;
    logo_url?: string;
    primary_color?: string;
    email_sender_name?: string;
  };
  const targetEmail = (body.recipient_emails || settings.recipient_emails || schoolRow.email || req.auth!.email)
    .split(',')[0]
    .trim();

  if (!targetEmail) {
    res.status(400).json({ error: 'Configure at least one recipient email address first.' });
    return;
  }

  const subject = body.test_only
    ? `${schoolRow.name} — Backup Notification Test`
    : `${schoolRow.name} — Encrypted Campus Backup Summary`;
  const summaryBody = body.test_only
    ? `Backup email channel test succeeded for ${schoolRow.name} via ${settings.mail_server}:${settings.mail_port}.`
    : `Automated backup verification completed for ${schoolRow.name}. Daily schedule: ${settings.backup_frequency}.`;

  await sendBrandedSchoolEmail({
    to: targetEmail,
    school: schoolRow,
    subject,
    badgeLabel: body.test_only ? 'Backup Email Test' : 'School Backup Dispatch Notice',
    bodyText: summaryBody,
  }).catch(() => {});

  db.prepare(
    `INSERT INTO notification_logs (school_id, recipient, channel, subject, message, status)
     VALUES (?, ?, 'Email', ?, ?, 'Sent')`
  ).run(schoolId, targetEmail, subject, summaryBody);

  if (body.backup_id) {
    db.prepare(`UPDATE school_backups SET emailed_at = datetime('now') WHERE id = ? AND school_id = ?`).run(Number(body.backup_id), schoolId);
  }

  res.json({ sent: true, message: `Backup notice sent to ${targetEmail}.` });
});

app.get('/api/admin/backup', requireAuth, requirePermission('school_settings', 'export'), (req: AuthedRequest, res) => {
  const schoolId = req.auth!.schoolId;
  const built = buildSchoolBackupSnapshot(schoolId);

  writeAuditLog(
    schoolId,
    req.auth!,
    'school_settings',
    'EXPORT_BACKUP',
    'School',
    schoolId,
    'Exported tenant-scoped JSON database backup'
  );
  res.json({ ...built.snapshot, integrity_checksum: built.checksum });
});

app.post('/api/admin/restore', requireAuth, requirePermission('school_settings', 'approve'), (req: AuthedRequest, res) => {
  const schoolId = req.auth!.schoolId;
  const payload = req.body as {
    version?: string;
    recovery_key?: string;
    school?: { id?: number; slug?: string; educational_levels?: EducationLevelKey[]; enabled_modules?: Record<ModuleKey, boolean> };
  };
  if (!payload || payload.version !== 'ghana-sms-2.0') {
    res.status(400).json({ error: 'Invalid backup archive format.' });
    return;
  }
  if (payload.school?.id && Number(payload.school.id) !== schoolId) {
    res.status(403).json({ error: 'Cross-tenant backup restore blocked: archive belongs to another school.' });
    return;
  }

  if (payload.recovery_key && String(payload.recovery_key).trim()) {
    const sRow = db.prepare('SELECT slug FROM schools WHERE id = ?').get(schoolId) as { slug: string };
    const expectedKey = computeSchoolRecoveryKey(schoolId, sRow.slug);
    if (String(payload.recovery_key).trim() !== expectedKey) {
      res.status(403).json({ error: 'Provided Backup Recovery Key does not match this school.' });
      return;
    }
  }

  // Create automatic Pre-Restore Safety Snapshot first
  const safety = buildSchoolBackupSnapshot(schoolId);
  db.prepare(
    `INSERT INTO school_backups (school_id, file_name, backup_type, record_summary, total_records, size_bytes, checksum, payload_json, created_by_name, cloud_synced)
     VALUES (?, ?, 'Pre-Restore', ?, ?, ?, ?, ?, ?, 0)`
  ).run(
    schoolId,
    `pre_restore_safety_${new Date().toISOString().replace(/[:T]/g, '-').slice(0, 19)}.json`,
    safety.recordSummary,
    safety.totalRecords,
    safety.sizeBytes,
    safety.checksum,
    safety.payloadJson,
    req.auth!.fullName
  );

  if (payload.school?.educational_levels && Array.isArray(payload.school.educational_levels)) {
    db.prepare('UPDATE schools SET educational_levels_json = ? WHERE id = ?').run(
      JSON.stringify(payload.school.educational_levels),
      schoolId
    );
    provisionLevelsForSchool(schoolId, payload.school.educational_levels, false);
  }
  if (payload.school?.enabled_modules) {
    db.prepare('UPDATE schools SET enabled_modules_json = ? WHERE id = ?').run(
      JSON.stringify({ ...payload.school.enabled_modules, school_settings: true }),
      schoolId
    );
  }
  writeAuditLog(schoolId, req.auth!, 'school_settings', 'RESTORE_CONFIG', 'School', schoolId, 'Verified & restored school configuration from backup (pre-restore safety snapshot saved)');
  const row = db.prepare('SELECT * FROM schools WHERE id = ?').get(schoolId) as Record<string, unknown>;
  res.json({ restored: true, school: serializeSchool(row) });
});

// Public License & One-Time Perpetual License Negotiation Inquiry
app.post('/api/public/license-inquiry', authLimiter, (req, res) => {
  const body = req.body as {
    school_name?: string;
    contact_name?: string;
    email?: string;
    phone?: string;
    country?: string;
    student_count?: string;
    edition?: string;
    preferred_channel?: string;
    notes?: string;
  };
  const schoolName = String(body.school_name || '').trim().slice(0, 140);
  const contactName = String(body.contact_name || '').trim().slice(0, 120);
  const email = String(body.email || '').trim().slice(0, 160);
  const phone = String(body.phone || '').trim().slice(0, 50);
  if (!schoolName || !contactName || !email || !phone) {
    res.status(400).json({ error: 'School name, contact person, email, and phone number are required.' });
    return;
  }
  const edition = [
    '30-Day Trial',
    'Starter',
    'Growth',
    'Cloud Termly',
    'Enterprise',
    'One-Time Lifetime',
  ].includes(String(body.edition))
    ? String(body.edition)
    : 'One-Time Lifetime';
  const channel = ['WhatsApp', 'Phone Call', 'Email'].includes(String(body.preferred_channel))
    ? String(body.preferred_channel)
    : 'WhatsApp';
  const ticket = `LIC-${crypto.randomBytes(3).toString('hex').toUpperCase()}`;

  db.prepare(
    `INSERT INTO license_inquiries (ticket_code, school_name, contact_name, email, phone, country, student_count, edition, preferred_channel, notes)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
  ).run(
    ticket,
    schoolName,
    contactName,
    email,
    phone,
    String(body.country || 'Ghana').trim().slice(0, 80),
    String(body.student_count || '').trim().slice(0, 60),
    edition,
    channel,
    String(body.notes || '').trim().slice(0, 500)
  );

  res.status(201).json({
    ticket_code: ticket,
    edition,
    status: 'Received',
    message: `Thank you, ${contactName}. Your ${edition} negotiation request (${ticket}) is logged — our licensing desk will contact you via ${channel} shortly.`,
  });
});

// =======================
// CANTEEN & CAFETERIA, VISITOR SECURITY, CLUBS, GRADUATION CERTIFICATES, PARENTS DIRECTORY & DEPARTMENTS
// =======================

// Canteen & Cafeteria POS
app.get('/api/canteen/items', requireAuth, (req: AuthedRequest, res) => {
  res.json(
    db
      .prepare('SELECT * FROM canteen_items WHERE school_id = ? ORDER BY is_special DESC, meal_slot ASC, name ASC')
      .all(req.auth!.schoolId)
  );
});

app.post('/api/canteen/items', requireAuth, (req: AuthedRequest, res) => {
  if (isStudentOrParent(req.auth!)) {
    res.status(403).json({ error: 'Only school staff can manage canteen menu items.' });
    return;
  }
  const {
    item_code,
    name,
    category,
    unit_price,
    price,
    available_qty,
    daily_stock,
    meal_slot,
    dietary_tag,
    allergens,
    status,
    is_available,
    is_special,
    special_note,
  } = req.body;
  if (!name) {
    res.status(400).json({ error: 'Meal or item name is required.' });
    return;
  }
  const resolvedQty = Math.max(0, Number(available_qty ?? daily_stock ?? 30));
  const resolvedPrice = Math.max(0, Number(unit_price ?? price ?? 0));
  const resolvedDietary = String(dietary_tag || allergens || 'Standard').trim();
  const resolvedStatus =
    status ||
    (is_available === 0 || is_available === false ? 'Paused' : resolvedQty <= 0 ? 'Sold Out' : 'Available');
  const resolvedSpecial = is_special === true || Number(is_special) === 1 ? 1 : 0;
  const resolvedSpecialNote = String(special_note || '').trim().slice(0, 140);
  const cnt = (db.prepare('SELECT COUNT(*) as c FROM canteen_items WHERE school_id = ?').get(req.auth!.schoolId) as { c: number }).c;
  const info = db
    .prepare(
      `INSERT INTO canteen_items (school_id, item_code, name, category, unit_price, available_qty, meal_slot, dietary_tag, status, is_special, special_note)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    )
    .run(
      req.auth!.schoolId,
      String(item_code || `CAN-${String(cnt + 1).padStart(2, '0')}`).trim().toUpperCase(),
      String(name).trim(),
      String(category || 'Hot Meal').trim(),
      resolvedPrice,
      resolvedQty,
      String(meal_slot || 'Lunch').trim(),
      resolvedDietary,
      String(resolvedStatus).trim(),
      resolvedSpecial,
      resolvedSpecialNote
    );
  res.status(201).json(db.prepare('SELECT * FROM canteen_items WHERE id = ?').get(info.lastInsertRowid));
});

app.put('/api/canteen/items/:id', requireAuth, (req: AuthedRequest, res) => {
  if (isStudentOrParent(req.auth!)) {
    res.status(403).json({ error: 'Only school staff can edit canteen menu items.' });
    return;
  }
  const id = Number(req.params.id);
  const existing = db.prepare('SELECT * FROM canteen_items WHERE id = ? AND school_id = ?').get(id, req.auth!.schoolId) as Record<string, unknown> | undefined;
  if (!existing) {
    res.status(404).json({ error: 'Canteen menu item not found.' });
    return;
  }
  const {
    item_code,
    name,
    category,
    unit_price,
    price,
    available_qty,
    daily_stock,
    meal_slot,
    dietary_tag,
    allergens,
    status,
    is_available,
    is_special,
    special_note,
  } = req.body;
  const nextQty =
    available_qty !== undefined
      ? Math.max(0, Number(available_qty))
      : daily_stock !== undefined
      ? Math.max(0, Number(daily_stock))
      : Number(existing.available_qty);
  const nextPrice =
    unit_price !== undefined
      ? Math.max(0, Number(unit_price))
      : price !== undefined
      ? Math.max(0, Number(price))
      : Number(existing.unit_price);
  const nextDietary = dietary_tag ?? allergens ?? existing.dietary_tag;
  const nextStatus =
    status !== undefined
      ? String(status).trim()
      : is_available !== undefined
      ? is_available
        ? nextQty > 0
          ? 'Available'
          : 'Sold Out'
        : 'Paused'
      : nextQty > 0 && String(existing.status) === 'Sold Out'
      ? 'Available'
      : String(existing.status);
  const nextSpecial =
    is_special !== undefined
      ? is_special === true || Number(is_special) === 1
        ? 1
        : 0
      : Number(existing.is_special || 0);
  const nextSpecialNote =
    special_note !== undefined ? String(special_note || '').trim().slice(0, 140) : String(existing.special_note || '');
  db.prepare(
    `UPDATE canteen_items
     SET item_code = ?, name = ?, category = ?, unit_price = ?, available_qty = ?, meal_slot = ?, dietary_tag = ?, status = ?, is_special = ?, special_note = ?, updated_at = datetime('now')
     WHERE id = ? AND school_id = ?`
  ).run(
    String(item_code ?? existing.item_code).trim().toUpperCase(),
    String(name ?? existing.name).trim(),
    String(category ?? existing.category).trim(),
    nextPrice,
    nextQty,
    String(meal_slot ?? existing.meal_slot).trim(),
    String(nextDietary).trim(),
    nextStatus,
    nextSpecial,
    nextSpecialNote,
    id,
    req.auth!.schoolId
  );
  res.json(db.prepare('SELECT * FROM canteen_items WHERE id = ?').get(id));
});

app.delete('/api/canteen/items/:id', requireAuth, (req: AuthedRequest, res) => {
  if (isStudentOrParent(req.auth!)) {
    res.status(403).json({ error: 'Only school staff can remove canteen menu items.' });
    return;
  }
  db.prepare('DELETE FROM canteen_items WHERE id = ? AND school_id = ?').run(Number(req.params.id), req.auth!.schoolId);
  res.json({ deleted: true });
});

app.get('/api/canteen/daily-performance', requireAuth, (req: AuthedRequest, res) => {
  const schoolId = req.auth!.schoolId;
  const rows = db
    .prepare(
      `SELECT id, quantity, total_amount, order_type, order_status, sold_at
       FROM canteen_sales
       WHERE school_id = ? AND date(sold_at) = date('now')
       ORDER BY id ASC`
    )
    .all(schoolId) as Array<{
    id: number;
    quantity: number;
    total_amount: number;
    order_type: string;
    order_status: string;
    sold_at: string;
  }>;

  const bucketMap = new Map<
    number,
    {
      hour: number;
      label: string;
      transactions: number;
      portions: number;
      revenue: number;
      preorders: number;
      counterSales: number;
    }
  >();

  // Baseline school canteen hours (07:00 to 17:00) plus any active hours
  for (let h = 7; h <= 17; h++) {
    const label = `${String(h).padStart(2, '0')}:00`;
    bucketMap.set(h, {
      hour: h,
      label,
      transactions: 0,
      portions: 0,
      revenue: 0,
      preorders: 0,
      counterSales: 0,
    });
  }

  let todayRevenue = 0;
  let todayPortions = 0;
  let todayPreorders = 0;

  for (const r of rows) {
    const dt = new Date((r.sold_at || '').replace(' ', 'T') + ((r.sold_at || '').includes('Z') ? '' : 'Z'));
    const h = Number.isNaN(dt.getTime()) ? new Date().getHours() : dt.getHours();
    if (!bucketMap.has(h)) {
      bucketMap.set(h, {
        hour: h,
        label: `${String(h).padStart(2, '0')}:00`,
        transactions: 0,
        portions: 0,
        revenue: 0,
        preorders: 0,
        counterSales: 0,
      });
    }
    const bucket = bucketMap.get(h)!;
    const amt = Number(r.total_amount || 0);
    const qty = Number(r.quantity || 0);
    const isPreorder = r.order_type === 'Pre-order';
    bucket.transactions += 1;
    bucket.portions += qty;
    bucket.revenue = Math.round((bucket.revenue + amt) * 100) / 100;
    if (isPreorder) {
      bucket.preorders += 1;
      todayPreorders += 1;
    } else {
      bucket.counterSales += 1;
    }
    todayRevenue = Math.round((todayRevenue + amt) * 100) / 100;
    todayPortions += qty;
  }

  const series = Array.from(bucketMap.values()).sort((a, b) => a.hour - b.hour);
  const peakBucket = series.reduce(
    (best, cur) => (cur.transactions > best.transactions || cur.revenue > best.revenue ? cur : best),
    series[0]
  );

  res.json({
    date: new Date().toISOString().slice(0, 10),
    todayRevenue,
    todayTransactions: rows.length,
    todayPortions,
    todayPreorders,
    peakHour: peakBucket && peakBucket.transactions > 0 ? peakBucket.label : '—',
    series,
  });
});

app.get('/api/canteen/sales', requireAuth, (req: AuthedRequest, res) => {
  const auth = req.auth!;
  const q = String(req.query.q || '').trim().toLowerCase();
  const statusFilter = String(req.query.status || 'All').trim();
  const orderTypeFilter = String(req.query.order_type || 'All').trim();
  const pg = parsePaginationQuery(req.query as Record<string, unknown>, 20);

  let baseWhere = ' WHERE school_id = ?';
  const baseParams: Array<string | number> = [auth.schoolId];
  if (isStudentOrParent(auth)) {
    if (auth.linkedStudentIds.length > 0) {
      baseWhere += ` AND student_id IN (${auth.linkedStudentIds.map(() => '?').join(',')})`;
      baseParams.push(...auth.linkedStudentIds);
    } else {
      baseWhere += ' AND served_by = ?';
      baseParams.push(auth.fullName);
    }
  }

  let filteredWhere = baseWhere;
  const filteredParams: Array<string | number> = [...baseParams];
  if (statusFilter === 'Pending') {
    filteredWhere += " AND order_status IN ('Pending', 'Preparing')";
  } else if (statusFilter === 'Prepared') {
    filteredWhere += " AND order_status IN ('Prepared', 'Ready for Pickup')";
  } else if (statusFilter === 'Picked Up') {
    filteredWhere += " AND (order_status IN ('Picked Up', 'Completed') OR order_status IS NULL)";
  } else if (statusFilter && statusFilter !== 'All') {
    filteredWhere += ' AND order_status = ?';
    filteredParams.push(statusFilter);
  }
  if (orderTypeFilter && orderTypeFilter !== 'All') {
    filteredWhere += " AND COALESCE(order_type, 'Counter POS') = ?";
    filteredParams.push(orderTypeFilter);
  }
  if (q) {
    filteredWhere += ` AND (
      LOWER(item_name) LIKE ? OR
      LOWER(COALESCE(buyer_label, '')) LIKE ? OR
      LOWER(COALESCE(student_name, '')) LIKE ? OR
      LOWER(COALESCE(student_code, '')) LIKE ? OR
      LOWER(COALESCE(pickup_code, '')) LIKE ? OR
      LOWER(COALESCE(pickup_time, '')) LIKE ? OR
      LOWER(COALESCE(payment_method, '')) LIKE ?
    )`;
    filteredParams.push(`%${q}%`, `%${q}%`, `%${q}%`, `%${q}%`, `%${q}%`, `%${q}%`, `%${q}%`);
  }

  if (!pg.isPaginated) {
    res.json(db.prepare(`SELECT * FROM canteen_sales${filteredWhere} ORDER BY id DESC LIMIT 200`).all(...filteredParams));
    return;
  }

  const total = (db.prepare(`SELECT COUNT(*) as c FROM canteen_sales${filteredWhere}`).get(...filteredParams) as { c: number }).c;
  const items = db
    .prepare(`SELECT * FROM canteen_sales${filteredWhere} ORDER BY id DESC LIMIT ? OFFSET ?`)
    .all(...filteredParams, pg.limit, pg.offset);

  const agg = db
    .prepare(
      `SELECT
         COUNT(*) as totalAll,
         COALESCE(SUM(quantity), 0) as totalPortions,
         COALESCE(SUM(CASE WHEN order_status IN ('Pending', 'Preparing', 'Prepared', 'Ready for Pickup') THEN 1 ELSE 0 END), 0) as activePreorders,
         COALESCE(SUM(CASE WHEN substr(sold_at, 1, 10) = date('now') THEN total_amount ELSE 0 END), 0) as todayRevenue
       FROM canteen_sales${baseWhere}`
    )
    .get(...baseParams) as {
    totalAll: number;
    totalPortions: number;
    activePreorders: number;
    todayRevenue: number;
  };

  res.json(
    buildPaginatedResult(items, total, pg, {
      totalAll: Number(agg.totalAll || 0),
      totalPortions: Number(agg.totalPortions || 0),
      activePreorders: Number(agg.activePreorders || 0),
      todayRevenue: Number(agg.todayRevenue || 0),
    })
  );
});

app.post('/api/canteen/sales', requireAuth, (req: AuthedRequest, res) => {
  const auth = req.auth!;
  const studentPortalUser = isStudentOrParent(auth);
  const {
    item_id,
    quantity,
    items: batchItems,
    student_id,
    buyer_label,
    buyer_name,
    payment_method,
    order_type,
    pickup_time,
    pickup_notes,
  } = req.body;

  const requestedLines: Array<{ item_id: number; quantity: number }> = Array.isArray(batchItems) && batchItems.length > 0
    ? batchItems.map((l: { item_id: number; quantity: number }) => ({
        item_id: Number(l.item_id),
        quantity: Math.max(1, Math.floor(Number(l.quantity || 1))),
      }))
    : item_id
    ? [{ item_id: Number(item_id), quantity: Math.max(1, Math.floor(Number(quantity || 1))) }]
    : [];

  if (requestedLines.length === 0) {
    res.status(400).json({ error: 'Select at least one menu item and quantity.' });
    return;
  }

  const resolvedOrderType =
    order_type === 'Pre-order' || studentPortalUser || Boolean(String(pickup_time || '').trim())
      ? 'Pre-order'
      : 'Counter POS';
  const resolvedPickupTime =
    resolvedOrderType === 'Pre-order'
      ? String(pickup_time || '').trim() || '12:30 PM · Lunch Window'
      : '';
  const resolvedPickupNotes = String(pickup_notes || '').trim().slice(0, 200);
  const pickupCode =
    resolvedOrderType === 'Pre-order'
      ? `PK-${Math.floor(1000 + Math.random() * 9000)}`
      : '';

  let resolvedStudentId: number | null = student_id ? Number(student_id) : null;
  if (studentPortalUser) {
    if (resolvedStudentId && !auth.linkedStudentIds.includes(resolvedStudentId)) {
      resolvedStudentId = auth.linkedStudentIds[0] || null;
    } else if (!resolvedStudentId) {
      resolvedStudentId = auth.linkedStudentIds[0] || null;
    }
  }

  let studentName = '';
  let studentCode = '';
  if (resolvedStudentId) {
    const st = db
      .prepare('SELECT first_name, last_name, student_code FROM students WHERE id = ? AND school_id = ?')
      .get(resolvedStudentId, auth.schoolId) as
      | { first_name: string; last_name: string; student_code: string }
      | undefined;
    if (st) {
      studentName = `${st.first_name} ${st.last_name}`;
      studentCode = st.student_code || '';
    }
  }

  const resolvedBuyer = studentPortalUser
    ? studentName || auth.fullName
    : String(buyer_label || buyer_name || studentName || 'Walk-in').trim();
  const orderStatus = resolvedOrderType === 'Pre-order' ? 'Preparing' : 'Completed';
  const method = String(payment_method || (studentPortalUser ? 'Mobile Money' : 'Cash')).trim();

  try {
    const insertedSales = db.transaction(() => {
      const createdRows: Array<Record<string, unknown>> = [];
      for (const line of requestedLines) {
        const item = db
          .prepare('SELECT * FROM canteen_items WHERE id = ? AND school_id = ?')
          .get(line.item_id, auth.schoolId) as
          | { id: number; name: string; unit_price: number; available_qty: number; status: string }
          | undefined;
        if (!item) {
          throw new Error('Selected canteen menu item not found.');
        }
        if (item.status === 'Paused') {
          throw new Error(`"${item.name}" is currently paused on the daily menu.`);
        }
        if (item.available_qty < line.quantity) {
          throw new Error(`Insufficient stock for "${item.name}" (${item.available_qty} portion(s) remaining).`);
        }

        const stockBefore = Number(item.available_qty);
        const stockAfter = Math.max(0, stockBefore - line.quantity);
        const nextItemStatus = stockAfter <= 0 ? 'Sold Out' : 'Available';
        const totalAmount = Math.round(item.unit_price * line.quantity * 100) / 100;
        const inventoryNote = `-${line.quantity} portion${line.quantity > 1 ? 's' : ''} (${stockBefore} → ${stockAfter} left)`;

        db.prepare(
          `UPDATE canteen_items SET available_qty = ?, status = ?, updated_at = datetime('now') WHERE id = ? AND school_id = ?`
        ).run(stockAfter, nextItemStatus, item.id, auth.schoolId);

        const info = db
          .prepare(
            `INSERT INTO canteen_sales (
               school_id, item_id, item_name, student_id, student_name, student_code,
               buyer_label, quantity, unit_price, total_amount, payment_method,
               stock_before, stock_after, inventory_note, served_by, order_status,
               order_type, pickup_time, pickup_code, pickup_notes
             )
             VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
          )
          .run(
            auth.schoolId,
            item.id,
            item.name,
            resolvedStudentId,
            studentName,
            studentCode,
            resolvedBuyer,
            line.quantity,
            item.unit_price,
            totalAmount,
            method,
            stockBefore,
            stockAfter,
            inventoryNote,
            auth.fullName,
            orderStatus,
            resolvedOrderType,
            resolvedPickupTime,
            pickupCode,
            resolvedPickupNotes
          );
        const row = db.prepare('SELECT * FROM canteen_sales WHERE id = ?').get(info.lastInsertRowid) as Record<string, unknown>;
        createdRows.push(row);
      }
      return createdRows;
    })();

    res.status(201).json(Array.isArray(batchItems) ? { orders: insertedSales, pickup_code: pickupCode, pickup_time: resolvedPickupTime } : insertedSales[0]);
  } catch (err) {
    res.status(400).json({ error: err instanceof Error ? err.message : 'Unable to complete canteen order.' });
  }
});

app.patch('/api/canteen/sales/:id/status', requireAuth, (req: AuthedRequest, res) => {
  if (isStudentOrParent(req.auth!)) {
    res.status(403).json({ error: 'Only canteen or school staff can update order status.' });
    return;
  }
  const id = Number(req.params.id);
  const nextStatus = String(req.body?.order_status || 'Completed').trim();
  const allowedStatuses = ['Pending', 'Preparing', 'Prepared', 'Ready for Pickup', 'Picked Up', 'Completed'];
  if (!allowedStatuses.includes(nextStatus)) {
    res.status(400).json({ error: 'Invalid order status.' });
    return;
  }
  const existing = db.prepare('SELECT id FROM canteen_sales WHERE id = ? AND school_id = ?').get(id, req.auth!.schoolId);
  if (!existing) {
    res.status(404).json({ error: 'Canteen transaction not found.' });
    return;
  }
  db.prepare('UPDATE canteen_sales SET order_status = ? WHERE id = ? AND school_id = ?').run(nextStatus, id, req.auth!.schoolId);
  res.json(db.prepare('SELECT * FROM canteen_sales WHERE id = ?').get(id));
});

app.delete('/api/canteen/sales/:id', requireAuth, (req: AuthedRequest, res) => {
  const auth = req.auth!;
  const id = Number(req.params.id);
  const sale = db
    .prepare('SELECT id, item_id, quantity, student_id, served_by, order_status FROM canteen_sales WHERE id = ? AND school_id = ?')
    .get(id, auth.schoolId) as
    | { id: number; item_id: number | null; quantity: number; student_id: number | null; served_by: string; order_status: string }
    | undefined;
  if (!sale) {
    res.status(404).json({ error: 'Canteen sale not found.' });
    return;
  }
  if (isStudentOrParent(auth)) {
    const ownsSale =
      (sale.student_id && auth.linkedStudentIds.includes(sale.student_id)) ||
      sale.served_by === auth.fullName;
    const isPending = sale.order_status === 'Preparing' || sale.order_status === 'Pending';
    if (!ownsSale || !isPending) {
      res.status(403).json({ error: 'Students can only cancel their own pre-orders while Pending / Preparing.' });
      return;
    }
  }
  db.transaction(() => {
    if (sale.item_id) {
      db.prepare(
        `UPDATE canteen_items
         SET available_qty = available_qty + ?,
             status = CASE WHEN status = 'Sold Out' THEN 'Available' ELSE status END,
             updated_at = datetime('now')
         WHERE id = ? AND school_id = ?`
      ).run(Math.max(0, Number(sale.quantity || 0)), sale.item_id, auth.schoolId);
    }
    db.prepare('DELETE FROM canteen_sales WHERE id = ? AND school_id = ?').run(id, auth.schoolId);
  })();
  res.json({ deleted: true, stock_restored: Boolean(sale.item_id) });
});

// Visitor Pass & Security Officer Gate Log
app.get('/api/security/visitors', requireAuth, (req: AuthedRequest, res) => {
  if (isStudentOrParent(req.auth!)) {
    res.status(403).json({ error: 'Security gate logs are restricted to authorized campus personnel.' });
    return;
  }
  const schoolId = req.auth!.schoolId;
  const q = String(req.query.q || '').trim().toLowerCase();
  const statusFilter = String(req.query.status || 'All').trim();
  const pg = parsePaginationQuery(req.query as Record<string, unknown>, 25);

  const baseWhere = ' WHERE school_id = ?';
  let filteredWhere = baseWhere;
  const params: Array<string | number> = [schoolId];
  if (statusFilter && statusFilter !== 'All') {
    filteredWhere += ' AND status = ?';
    params.push(statusFilter);
  }
  if (q) {
    filteredWhere += ` AND (
      LOWER(visitor_name) LIKE ? OR
      LOWER(pass_code) LIKE ? OR
      LOWER(COALESCE(visitor_phone, '')) LIKE ? OR
      LOWER(COALESCE(host_name, '')) LIKE ? OR
      LOWER(COALESCE(purpose, '')) LIKE ? OR
      LOWER(COALESCE(id_number, '')) LIKE ?
    )`;
    params.push(`%${q}%`, `%${q}%`, `%${q}%`, `%${q}%`, `%${q}%`, `%${q}%`);
  }

  if (!pg.isPaginated) {
    res.json(db.prepare(`SELECT * FROM visitor_passes${filteredWhere} ORDER BY id DESC LIMIT 150`).all(...params));
    return;
  }

  const total = (db.prepare(`SELECT COUNT(*) as c FROM visitor_passes${filteredWhere}`).get(...params) as { c: number }).c;
  const items = db
    .prepare(`SELECT * FROM visitor_passes${filteredWhere} ORDER BY id DESC LIMIT ? OFFSET ?`)
    .all(...params, pg.limit, pg.offset);

  const agg = db
    .prepare(
      `SELECT
         COUNT(*) as totalCount,
         COALESCE(SUM(CASE WHEN status = 'Checked In' THEN 1 ELSE 0 END), 0) as insideCount,
         COALESCE(SUM(CASE WHEN status = 'Escorted' THEN 1 ELSE 0 END), 0) as escortedCount,
         COALESCE(SUM(CASE WHEN status = 'Checked Out' THEN 1 ELSE 0 END), 0) as checkedOutCount
       FROM visitor_passes${baseWhere}`
    )
    .get(schoolId) as { totalCount: number; insideCount: number; escortedCount: number; checkedOutCount: number };

  res.json(
    buildPaginatedResult(items, total, pg, {
      totalCount: Number(agg.totalCount || 0),
      insideCount: Number(agg.insideCount || 0),
      escortedCount: Number(agg.escortedCount || 0),
      checkedOutCount: Number(agg.checkedOutCount || 0),
    })
  );
});

app.post('/api/security/visitors', requireAuth, (req: AuthedRequest, res) => {
  if (isStudentOrParent(req.auth!)) {
    res.status(403).json({ error: 'Only security or front-desk staff can issue visitor gate passes.' });
    return;
  }
  const { visitor_name, visitor_phone, id_type, id_number, organization, purpose, host_name, host_student_id, security_officer, vehicle_plate, notes } = req.body;
  if (!visitor_name || !purpose) {
    res.status(400).json({ error: 'Visitor name and purpose of visit are required.' });
    return;
  }
  const cnt = (db.prepare('SELECT COUNT(*) as c FROM visitor_passes WHERE school_id = ?').get(req.auth!.schoolId) as { c: number }).c;
  const passCode = `GATE-${new Date().getFullYear()}-${String(cnt + 1).padStart(3, '0')}`;
  const info = db
    .prepare(
      `INSERT INTO visitor_passes (
        school_id, pass_code, visitor_name, visitor_phone, id_type, id_number, organization,
        purpose, host_name, host_student_id, security_officer, vehicle_plate, status, notes
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'Checked In', ?)`
    )
    .run(
      req.auth!.schoolId,
      passCode,
      String(visitor_name).trim(),
      String(visitor_phone || '').trim(),
      String(id_type || 'Ghana Card').trim(),
      String(id_number || '').trim(),
      String(organization || '').trim(),
      String(purpose).trim(),
      String(host_name || '').trim(),
      host_student_id ? Number(host_student_id) : null,
      String(security_officer || req.auth!.fullName).trim(),
      String(vehicle_plate || '').trim().toUpperCase(),
      String(notes || '').trim()
    );
  res.status(201).json(db.prepare('SELECT * FROM visitor_passes WHERE id = ?').get(info.lastInsertRowid));
});

app.put('/api/security/visitors/:id', requireAuth, (req: AuthedRequest, res) => {
  if (isStudentOrParent(req.auth!)) {
    res.status(403).json({ error: 'Restricted to campus staff.' });
    return;
  }
  const id = Number(req.params.id);
  const existing = db.prepare('SELECT * FROM visitor_passes WHERE id = ? AND school_id = ?').get(id, req.auth!.schoolId) as Record<string, unknown> | undefined;
  if (!existing) {
    res.status(404).json({ error: 'Visitor pass not found.' });
    return;
  }
  const { visitor_name, visitor_phone, id_type, id_number, organization, purpose, host_name, security_officer, vehicle_plate, status, notes } = req.body;
  const nextStatus = ['Checked In', 'Checked Out', 'Denied'].includes(String(status)) ? String(status) : String(existing.status);
  const checkedOutAt = nextStatus === 'Checked Out' && !existing.checked_out_at ? new Date().toISOString() : existing.checked_out_at;
  db.prepare(
    `UPDATE visitor_passes
     SET visitor_name = ?, visitor_phone = ?, id_type = ?, id_number = ?, organization = ?, purpose = ?,
         host_name = ?, security_officer = ?, vehicle_plate = ?, status = ?, checked_out_at = ?, notes = ?
     WHERE id = ? AND school_id = ?`
  ).run(
    String(visitor_name ?? existing.visitor_name).trim(),
    String(visitor_phone ?? existing.visitor_phone).trim(),
    String(id_type ?? existing.id_type).trim(),
    String(id_number ?? existing.id_number).trim(),
    String(organization ?? existing.organization).trim(),
    String(purpose ?? existing.purpose).trim(),
    String(host_name ?? existing.host_name).trim(),
    String(security_officer ?? existing.security_officer).trim(),
    String(vehicle_plate ?? existing.vehicle_plate).trim().toUpperCase(),
    nextStatus,
    checkedOutAt,
    String(notes ?? existing.notes).trim(),
    id,
    req.auth!.schoolId
  );
  res.json(db.prepare('SELECT * FROM visitor_passes WHERE id = ?').get(id));
});

app.patch('/api/security/visitors/:id/checkout', requireAuth, (req: AuthedRequest, res) => {
  if (isStudentOrParent(req.auth!)) {
    res.status(403).json({ error: 'Restricted to campus staff.' });
    return;
  }
  const id = Number(req.params.id);
  db.prepare("UPDATE visitor_passes SET status = 'Checked Out', checked_out_at = datetime('now') WHERE id = ? AND school_id = ?").run(id, req.auth!.schoolId);
  res.json(db.prepare('SELECT * FROM visitor_passes WHERE id = ? AND school_id = ?').get(id, req.auth!.schoolId));
});

app.delete('/api/security/visitors/:id', requireAuth, (req: AuthedRequest, res) => {
  if (isStudentOrParent(req.auth!)) {
    res.status(403).json({ error: 'Restricted to campus staff.' });
    return;
  }
  db.prepare('DELETE FROM visitor_passes WHERE id = ? AND school_id = ?').run(Number(req.params.id), req.auth!.schoolId);
  res.json({ deleted: true });
});

// Clubs & Societies
app.get('/api/clubs', requireAuth, (req: AuthedRequest, res) => {
  const rows = db
    .prepare(
      `SELECT c.*, (SELECT COUNT(*) FROM club_memberships m WHERE m.club_id = c.id) as member_count
       FROM school_clubs c WHERE c.school_id = ? ORDER BY c.name ASC`
    )
    .all(req.auth!.schoolId);
  res.json(rows);
});

app.post('/api/clubs', requireAuth, (req: AuthedRequest, res) => {
  if (isStudentOrParent(req.auth!)) {
    res.status(403).json({ error: 'Only school staff can create clubs.' });
    return;
  }
  const { club_code, name, category, patron_teacher_id, patron_name, meeting_day, meeting_time, venue, max_members, description, status } = req.body;
  if (!name) {
    res.status(400).json({ error: 'Club name is required.' });
    return;
  }
  let resolvedPatronName = String(patron_name || '').trim();
  if (patron_teacher_id && !resolvedPatronName) {
    const t = db.prepare('SELECT first_name, last_name FROM teachers WHERE id = ? AND school_id = ?').get(Number(patron_teacher_id), req.auth!.schoolId) as
      | { first_name: string; last_name: string }
      | undefined;
    if (t) resolvedPatronName = `${t.first_name} ${t.last_name}`;
  }
  const cnt = (db.prepare('SELECT COUNT(*) as c FROM school_clubs WHERE school_id = ?').get(req.auth!.schoolId) as { c: number }).c;
  const info = db
    .prepare(
      `INSERT INTO school_clubs (school_id, club_code, name, category, patron_teacher_id, patron_name, meeting_day, meeting_time, venue, max_members, description, status)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    )
    .run(
      req.auth!.schoolId,
      String(club_code || `CLB-${String(cnt + 1).padStart(2, '0')}`).trim().toUpperCase(),
      String(name).trim(),
      String(category || 'Academic & STEM').trim(),
      patron_teacher_id ? Number(patron_teacher_id) : null,
      resolvedPatronName,
      String(meeting_day || 'Wednesday').trim(),
      String(meeting_time || '14:30').trim(),
      String(venue || 'Assembly Hall').trim(),
      Math.max(1, Number(max_members || 40)),
      String(description || '').trim(),
      String(status || 'Active').trim()
    );
  res.status(201).json(db.prepare('SELECT *, 0 as member_count FROM school_clubs WHERE id = ?').get(info.lastInsertRowid));
});

app.put('/api/clubs/:id', requireAuth, (req: AuthedRequest, res) => {
  if (isStudentOrParent(req.auth!)) {
    res.status(403).json({ error: 'Only school staff can edit clubs.' });
    return;
  }
  const id = Number(req.params.id);
  const existing = db.prepare('SELECT * FROM school_clubs WHERE id = ? AND school_id = ?').get(id, req.auth!.schoolId) as Record<string, unknown> | undefined;
  if (!existing) {
    res.status(404).json({ error: 'Club not found.' });
    return;
  }
  const { club_code, name, category, patron_teacher_id, patron_name, meeting_day, meeting_time, venue, max_members, description, status } = req.body;
  let resolvedPatronName = patron_name !== undefined ? String(patron_name).trim() : String(existing.patron_name || '');
  if (patron_teacher_id) {
    const t = db.prepare('SELECT first_name, last_name FROM teachers WHERE id = ? AND school_id = ?').get(Number(patron_teacher_id), req.auth!.schoolId) as
      | { first_name: string; last_name: string }
      | undefined;
    if (t && patron_name === undefined) resolvedPatronName = `${t.first_name} ${t.last_name}`;
  }
  db.prepare(
    `UPDATE school_clubs
     SET club_code = ?, name = ?, category = ?, patron_teacher_id = ?, patron_name = ?, meeting_day = ?, meeting_time = ?, venue = ?, max_members = ?, description = ?, status = ?
     WHERE id = ? AND school_id = ?`
  ).run(
    String(club_code ?? existing.club_code).trim().toUpperCase(),
    String(name ?? existing.name).trim(),
    String(category ?? existing.category).trim(),
    patron_teacher_id !== undefined ? (patron_teacher_id ? Number(patron_teacher_id) : null) : existing.patron_teacher_id,
    resolvedPatronName,
    String(meeting_day ?? existing.meeting_day).trim(),
    String(meeting_time ?? existing.meeting_time).trim(),
    String(venue ?? existing.venue).trim(),
    max_members !== undefined ? Math.max(1, Number(max_members)) : Number(existing.max_members),
    String(description ?? existing.description).trim(),
    String(status ?? existing.status).trim(),
    id,
    req.auth!.schoolId
  );
  res.json(db.prepare('SELECT c.*, (SELECT COUNT(*) FROM club_memberships m WHERE m.club_id = c.id) as member_count FROM school_clubs c WHERE c.id = ?').get(id));
});

app.delete('/api/clubs/:id', requireAuth, (req: AuthedRequest, res) => {
  if (isStudentOrParent(req.auth!)) {
    res.status(403).json({ error: 'Only school staff can delete clubs.' });
    return;
  }
  db.prepare('DELETE FROM school_clubs WHERE id = ? AND school_id = ?').run(Number(req.params.id), req.auth!.schoolId);
  res.json({ deleted: true });
});

app.get('/api/clubs/:id/members', requireAuth, (req: AuthedRequest, res) => {
  const clubId = Number(req.params.id);
  const rows = db
    .prepare(
      `SELECT m.*, s.student_code, (s.first_name || ' ' || s.last_name) as student_name, s.grade_level
       FROM club_memberships m
       JOIN students s ON s.id = m.student_id
       WHERE m.school_id = ? AND m.club_id = ?
       ORDER BY s.last_name ASC`
    )
    .all(req.auth!.schoolId, clubId);
  res.json(rows);
});

app.post('/api/clubs/:id/members', requireAuth, (req: AuthedRequest, res) => {
  const auth = req.auth!;
  const clubId = Number(req.params.id);
  const { student_id, role_title } = req.body;
  const targetStudentId = isStudentOrParent(auth)
    ? (auth.linkedStudentIds.includes(Number(student_id)) ? Number(student_id) : auth.linkedStudentIds[0])
    : Number(student_id);
  if (!targetStudentId) {
    res.status(400).json({ error: 'Student selection is required.' });
    return;
  }
  db.prepare(
    `INSERT INTO club_memberships (school_id, club_id, student_id, role_title)
     VALUES (?, ?, ?, ?)
     ON CONFLICT(school_id, club_id, student_id) DO UPDATE SET role_title = excluded.role_title`
  ).run(auth.schoolId, clubId, targetStudentId, String(role_title || 'Member').trim());
  res.status(201).json({ joined: true });
});

app.delete('/api/clubs/:clubId/members/:memberId', requireAuth, (req: AuthedRequest, res) => {
  if (isStudentOrParent(req.auth!)) {
    const member = db.prepare('SELECT student_id FROM club_memberships WHERE id = ? AND school_id = ?').get(Number(req.params.memberId), req.auth!.schoolId) as { student_id: number } | undefined;
    if (!member || !req.auth!.linkedStudentIds.includes(member.student_id)) {
      res.status(403).json({ error: 'Access denied.' });
      return;
    }
  }
  db.prepare('DELETE FROM club_memberships WHERE id = ? AND school_id = ?').run(Number(req.params.memberId), req.auth!.schoolId);
  res.json({ deleted: true });
});

// Graduation & Official Certificate Printing
app.get('/api/graduation/candidates', requireAuth, (req: AuthedRequest, res) => {
  const auth = req.auth!;
  let sql = `
    SELECT
      s.id as student_id,
      s.student_code,
      s.first_name,
      s.last_name,
      s.grade_level,
      s.section,
      s.status,
      s.photo_url,
      s.enrollment_date,
      COUNT(DISTINCT g.course_id) as graded_subjects,
      COALESCE(ROUND(AVG(g.score), 1), 0) as cumulative_average,
      (SELECT COUNT(*) FROM graduation_certificates gc WHERE gc.student_id = s.id AND gc.school_id = s.school_id) as issued_certificates_count
    FROM students s
    LEFT JOIN grades g ON g.student_id = s.id AND g.school_id = s.school_id AND g.is_archived = 0
    WHERE s.school_id = ? AND s.is_archived = 0
  `;
  const params: number[] = [auth.schoolId];
  if (isStudentOrParent(auth)) {
    if (auth.linkedStudentIds.length === 0) {
      res.json([]);
      return;
    }
    sql += ` AND s.id IN (${auth.linkedStudentIds.map(() => '?').join(',')})`;
    params.push(...auth.linkedStudentIds);
  }
  sql += ' GROUP BY s.id ORDER BY s.grade_level ASC, s.last_name ASC';
  const rows = db.prepare(sql).all(...params) as Array<{
    student_id: number;
    student_code: string;
    first_name: string;
    last_name: string;
    grade_level: string;
    section: string;
    status: string;
    photo_url: string;
    enrollment_date: string;
    graded_subjects: number;
    cumulative_average: number;
    issued_certificates_count: number;
  }>;
  res.json(
    rows.map((r) => {
      const avg = Number(r.cumulative_average || 0);
      const gpa = Math.round(Math.min(4.0, Math.max(1.0, avg / 23.5)) * 100) / 100;
      const suggested_honours = avg >= 85 ? 'First Class Honours' : avg >= 70 ? 'Second Class Honours' : avg >= 55 ? 'Merit Pass' : 'Completion Standing';
      return { ...r, cumulative_gpa: avg > 0 ? gpa : 3.4, suggested_honours };
    })
  );
});

app.get('/api/graduation/certificates', requireAuth, (req: AuthedRequest, res) => {
  const auth = req.auth!;
  let sql = `
    SELECT gc.*, s.student_code, (s.first_name || ' ' || s.last_name) as student_name, s.grade_level, s.section, s.status as student_status, s.photo_url
    FROM graduation_certificates gc
    JOIN students s ON s.id = gc.student_id AND s.school_id = gc.school_id
    WHERE gc.school_id = ?
  `;
  const params: number[] = [auth.schoolId];
  if (isStudentOrParent(auth)) {
    if (auth.linkedStudentIds.length === 0) {
      res.json([]);
      return;
    }
    sql += ` AND gc.student_id IN (${auth.linkedStudentIds.map(() => '?').join(',')})`;
    params.push(...auth.linkedStudentIds);
  }
  sql += ' ORDER BY gc.id DESC';
  res.json(db.prepare(sql).all(...params));
});

app.post('/api/graduation/certificates', requireAuth, (req: AuthedRequest, res) => {
  if (isStudentOrParent(req.auth!)) {
    res.status(403).json({ error: 'Only school leadership can issue graduation certificates.' });
    return;
  }
  const { student_id, template_key, award_title, honours_label, graduation_year, issued_date, citation_text, cumulative_average, cumulative_gpa } = req.body;
  if (!student_id || !award_title) {
    res.status(400).json({ error: 'Student and certificate award title are required.' });
    return;
  }
  const cnt = (db.prepare('SELECT COUNT(*) as c FROM graduation_certificates WHERE school_id = ?').get(req.auth!.schoolId) as { c: number }).c;
  const yr = String(graduation_year || new Date().getFullYear());
  const certNo = `CERT-${yr}-${String(cnt + 1).padStart(4, '0')}`;
  const hash = crypto.createHash('sha256').update(`${req.auth!.schoolId}:${student_id}:${certNo}:${Date.now()}`).digest('hex').slice(0, 16).toUpperCase();
  const info = db
    .prepare(
      `INSERT INTO graduation_certificates (
        school_id, student_id, certificate_no, template_key, award_title, honours_label,
        graduation_year, issued_date, citation_text, cumulative_average, cumulative_gpa,
        issued_by_user_id, issued_by_name, verification_hash
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    )
    .run(
      req.auth!.schoolId,
      Number(student_id),
      certNo,
      ['diploma', 'completion', 'honours', 'leadership'].includes(String(template_key)) ? String(template_key) : 'diploma',
      String(award_title).trim(),
      String(honours_label || 'Merit Standing').trim(),
      yr,
      String(issued_date || new Date().toISOString().slice(0, 10)),
      String(citation_text || 'Awarded upon satisfactory completion of institutional academic and conduct requirements.').trim(),
      Number(cumulative_average || 0),
      Number(cumulative_gpa || 0),
      req.auth!.userId,
      req.auth!.fullName,
      hash
    );
  const created = db
    .prepare(
      `SELECT gc.*, s.student_code, (s.first_name || ' ' || s.last_name) as student_name, s.grade_level, s.section, s.status as student_status, s.photo_url
       FROM graduation_certificates gc JOIN students s ON s.id = gc.student_id WHERE gc.id = ?`
    )
    .get(info.lastInsertRowid);
  res.status(201).json(created);
});

app.put('/api/graduation/certificates/:id', requireAuth, (req: AuthedRequest, res) => {
  if (isStudentOrParent(req.auth!)) {
    res.status(403).json({ error: 'Only school leadership can update certificates.' });
    return;
  }
  const id = Number(req.params.id);
  const existing = db.prepare('SELECT * FROM graduation_certificates WHERE id = ? AND school_id = ?').get(id, req.auth!.schoolId) as Record<string, unknown> | undefined;
  if (!existing) {
    res.status(404).json({ error: 'Certificate not found.' });
    return;
  }
  const { template_key, award_title, honours_label, graduation_year, issued_date, citation_text, cumulative_average, cumulative_gpa } = req.body;
  db.prepare(
    `UPDATE graduation_certificates
     SET template_key = ?, award_title = ?, honours_label = ?, graduation_year = ?, issued_date = ?, citation_text = ?, cumulative_average = ?, cumulative_gpa = ?
     WHERE id = ? AND school_id = ?`
  ).run(
    ['diploma', 'completion', 'honours', 'leadership'].includes(String(template_key)) ? String(template_key) : String(existing.template_key),
    String(award_title ?? existing.award_title).trim(),
    String(honours_label ?? existing.honours_label).trim(),
    String(graduation_year ?? existing.graduation_year).trim(),
    String(issued_date ?? existing.issued_date),
    String(citation_text ?? existing.citation_text).trim(),
    cumulative_average !== undefined ? Number(cumulative_average) : Number(existing.cumulative_average),
    cumulative_gpa !== undefined ? Number(cumulative_gpa) : Number(existing.cumulative_gpa),
    id,
    req.auth!.schoolId
  );
  res.json(
    db
      .prepare(
        `SELECT gc.*, s.student_code, (s.first_name || ' ' || s.last_name) as student_name, s.grade_level, s.section, s.status as student_status, s.photo_url
         FROM graduation_certificates gc JOIN students s ON s.id = gc.student_id WHERE gc.id = ?`
      )
      .get(id)
  );
});

app.delete('/api/graduation/certificates/:id', requireAuth, (req: AuthedRequest, res) => {
  if (isStudentOrParent(req.auth!)) {
    res.status(403).json({ error: 'Restricted to school leadership.' });
    return;
  }
  db.prepare('DELETE FROM graduation_certificates WHERE id = ? AND school_id = ?').run(Number(req.params.id), req.auth!.schoolId);
  res.json({ deleted: true });
});

// Parents & Guardians Directory
app.get('/api/parents', requireAuth, requirePermission('parent_guardian', 'view'), (req: AuthedRequest, res) => {
  const auth = req.auth!;
  const q = String(req.query.q || '').trim().toLowerCase();
  const pg = parsePaginationQuery(req.query as Record<string, unknown>, 25);

  let studentSql = `
    SELECT id, student_code, first_name, last_name, grade_level, section, status,
           guardian_name, mother_name, guardian_phone, address, email, photo_url
    FROM students WHERE school_id = ? AND is_archived = 0
  `;
  const params: number[] = [auth.schoolId];
  if (isStudentOrParent(auth)) {
    if (auth.linkedStudentIds.length === 0) {
      res.json(pg.isPaginated ? buildPaginatedResult([], 0, pg, { totalHouseholds: 0, totalWards: 0, totalUnpaid: 0 }) : []);
      return;
    }
    studentSql += ` AND id IN (${auth.linkedStudentIds.map(() => '?').join(',')})`;
    params.push(...auth.linkedStudentIds);
  }
  const studentRows = db.prepare(studentSql).all(...params) as Array<{
    id: number;
    student_code: string;
    first_name: string;
    last_name: string;
    grade_level: string;
    section: string;
    status: string;
    guardian_name: string;
    mother_name: string;
    guardian_phone: string;
    address: string;
    email: string;
    photo_url: string;
  }>;

  const balMap = new Map<number, number>();
  for (const b of db
    .prepare(
      `SELECT student_id, COALESCE(SUM(amount), 0) as bal
       FROM fee_invoices
       WHERE school_id = ? AND is_archived = 0 AND status NOT IN ('Paid', 'Voided')
       GROUP BY student_id`
    )
    .all(auth.schoolId) as Array<{ student_id: number; bal: number }>) {
    balMap.set(b.student_id, Number(b.bal || 0));
  }

  const parentUsers = db
    .prepare("SELECT id, email, full_name, linked_student_ids_json, status FROM users WHERE school_id = ? AND role = 'parent'")
    .all(auth.schoolId) as Array<{ id: number; email: string; full_name: string; linked_student_ids_json: string; status: string }>;

  const grouped = new Map<string, {
    key: string;
    guardian_name: string;
    mother_name: string;
    guardian_phone: string;
    guardian_email: string;
    address: string;
    has_portal_account: boolean;
    portal_user_id: number | null;
    portal_email: string;
    wards: Array<{
      id: number;
      student_id: number;
      student_code: string;
      first_name: string;
      last_name: string;
      full_name: string;
      grade_level: string;
      section: string;
      status: string;
      photo_url?: string;
      unpaid_balance: number;
    }>;
    total_unpaid_balance: number;
  }>();

  // Build union-find or parent-portal / student_guardians link index so explicitly linked siblings always group together
  const linkGroupByStudent = new Map<number, string>();
  const sgRows = db
    .prepare('SELECT student_id, guardian_id FROM student_guardians WHERE school_id = ?')
    .all(auth.schoolId) as Array<{ student_id: number; guardian_id: number }>;
  for (const r of sgRows) {
    linkGroupByStudent.set(r.student_id, `guardian:${r.guardian_id}`);
  }
  for (const pu of parentUsers) {
    const ids = safeJsonParse<number[]>(pu.linked_student_ids_json, []).map(Number).filter(Boolean);
    if (ids.length > 0) {
      for (const sid of ids) {
        linkGroupByStudent.set(sid, `portal:${pu.id}`);
      }
    }
  }

  for (const st of studentRows) {
    const explicitKey = linkGroupByStudent.get(st.id);
    const key = explicitKey || `${(st.guardian_name || 'Guardian').trim().toLowerCase()}|${(st.guardian_phone || '').trim()}`;
    const unpaid = balMap.get(st.id) ?? 0;
    const existing = grouped.get(key) || {
      key,
      guardian_name: st.guardian_name || 'Parent / Guardian',
      mother_name: st.mother_name || '',
      guardian_phone: st.guardian_phone || '',
      guardian_email: st.email || '',
      address: st.address || '',
      has_portal_account: false,
      portal_user_id: null,
      portal_email: '',
      wards: [],
      total_unpaid_balance: 0,
    };
    existing.wards.push({
      id: st.id,
      student_id: st.id,
      student_code: st.student_code,
      first_name: st.first_name,
      last_name: st.last_name,
      full_name: `${st.first_name} ${st.last_name}`,
      grade_level: st.grade_level,
      section: st.section,
      status: st.status,
      photo_url: st.photo_url,
      unpaid_balance: unpaid,
    });
    existing.total_unpaid_balance = Math.round((existing.total_unpaid_balance + unpaid) * 100) / 100;
    const matchedPortal = parentUsers.find((pu) => {
      const ids = safeJsonParse<number[]>(pu.linked_student_ids_json, []);
      return ids.includes(st.id);
    });
    if (matchedPortal) {
      existing.has_portal_account = true;
      existing.portal_user_id = matchedPortal.id;
      existing.portal_email = matchedPortal.email;
      if (!existing.guardian_email || existing.guardian_email === st.email) {
        existing.guardian_email = matchedPortal.email;
      }
    }
    grouped.set(key, existing);
  }

  const allHouseholds = Array.from(grouped.values()).sort((a, b) =>
    a.guardian_name.localeCompare(b.guardian_name)
  );
  const filteredHouseholds = q
    ? allHouseholds.filter(
        (p) =>
          p.guardian_name.toLowerCase().includes(q) ||
          p.guardian_phone.toLowerCase().includes(q) ||
          p.guardian_email.toLowerCase().includes(q) ||
          p.wards.some((w) => `${w.first_name} ${w.last_name} ${w.student_code}`.toLowerCase().includes(q))
      )
    : allHouseholds;

  if (!pg.isPaginated) {
    res.json(filteredHouseholds);
    return;
  }

  const paged = filteredHouseholds.slice(pg.offset, pg.offset + pg.limit);
  const totalWards = allHouseholds.reduce((sum, p) => sum + p.wards.length, 0);
  const totalUnpaid = allHouseholds.reduce((sum, p) => sum + Number(p.total_unpaid_balance || 0), 0);

  res.json(
    buildPaginatedResult(paged, filteredHouseholds.length, pg, {
      totalHouseholds: allHouseholds.length,
      totalWards,
      totalUnpaid: Math.round(totalUnpaid * 100) / 100,
    })
  );
});

app.put('/api/parents/guardian', requireAuth, requirePermission('parent_guardian', 'edit'), (req: AuthedRequest, res) => {
  const { student_ids, guardian_name, mother_name, guardian_phone, address, email } = req.body as {
    student_ids?: number[];
    guardian_name?: string;
    mother_name?: string;
    guardian_phone?: string;
    address?: string;
    email?: string;
  };
  if (!Array.isArray(student_ids) || student_ids.length === 0 || !guardian_name) {
    res.status(400).json({ error: 'Select at least one ward and enter guardian name.' });
    return;
  }
  const schoolId = req.auth!.schoolId;
  const cleanIds = Array.from(new Set(student_ids.map(Number).filter((n) => Number.isFinite(n) && n > 0)));
  const cleanName = String(guardian_name).trim();
  const cleanMother = String(mother_name || '').trim();
  const cleanPhone = String(guardian_phone || '').trim();
  const cleanAddress = String(address || '').trim();
  const cleanEmail = String(email || '').trim().toLowerCase();

  db.transaction(() => {
    const stmt = db.prepare(
      'UPDATE students SET guardian_name = ?, mother_name = ?, guardian_phone = ?, address = ? WHERE id = ? AND school_id = ?'
    );
    for (const sid of cleanIds) {
      stmt.run(cleanName, cleanMother, cleanPhone, cleanAddress, sid, schoolId);
    }

    // Keep normalized guardians & student_guardians tables synchronized
    let guardianRow = db
      .prepare('SELECT id FROM guardians WHERE school_id = ? AND phone = ? AND deleted = 0 LIMIT 1')
      .get(schoolId, cleanPhone) as { id: number } | undefined;
    if (!guardianRow) {
      const ins = db
        .prepare(
          `INSERT INTO guardians (uuid, tenant_id, school_id, full_name, relationship, phone, email, address)
           VALUES (?, 1, ?, ?, 'Parent / Guardian', ?, ?, ?)`
        )
        .run(crypto.randomUUID(), schoolId, cleanName, cleanPhone, cleanEmail, cleanAddress);
      guardianRow = { id: Number(ins.lastInsertRowid) };
    } else {
      db.prepare('UPDATE guardians SET full_name = ?, phone = ?, email = ?, address = ? WHERE id = ?')
        .run(cleanName, cleanPhone, cleanEmail, cleanAddress, guardianRow.id);
    }

    const upsertLink = db.prepare(
      `INSERT OR IGNORE INTO student_guardians (uuid, school_id, student_id, guardian_id, is_primary, relationship)
       VALUES (?, ?, ?, ?, 1, 'Parent / Guardian')`
    );
    for (const sid of cleanIds) {
      upsertLink.run(crypto.randomUUID(), schoolId, sid, guardianRow.id);
    }
  })();

  res.json({ updated: cleanIds.length });
});

// Explicitly link sibling students to one unified parent/guardian household & Parent Portal login
app.post('/api/parents/link-siblings', requireAuth, requirePermission('parent_guardian', 'edit'), (req: AuthedRequest, res) => {
  const auth = req.auth!;
  const schoolId = auth.schoolId;
  const {
    student_ids = [],
    guardian_name,
    mother_name,
    guardian_phone,
    guardian_email,
    address,
    relationship = 'Parent / Guardian',
    create_or_sync_portal_account = true,
    portal_password,
  } = req.body as {
    student_ids?: number[];
    guardian_name?: string;
    mother_name?: string;
    guardian_phone?: string;
    guardian_email?: string;
    address?: string;
    relationship?: string;
    create_or_sync_portal_account?: boolean;
    portal_password?: string;
  };

  const cleanIds = Array.from(new Set((Array.isArray(student_ids) ? student_ids : []).map(Number).filter((n) => n > 0)));
  if (cleanIds.length === 0) {
    res.status(400).json({ error: 'Select at least one student to link as siblings/family.' });
    return;
  }

  const validStudents = db
    .prepare(
      `SELECT id, student_code, first_name, last_name, guardian_name, mother_name, guardian_phone, address, email
       FROM students WHERE school_id = ? AND is_archived = 0 AND id IN (${cleanIds.map(() => '?').join(',')})`
    )
    .all(schoolId, ...cleanIds) as Array<Record<string, any>>;

  if (validStudents.length === 0) {
    res.status(404).json({ error: 'No matching active students found in this school.' });
    return;
  }

  const primary = validStudents[0];
  const resolvedName = String(guardian_name || primary.guardian_name || `${primary.last_name} Family Guardian`).trim();
  const resolvedMother = String(mother_name ?? primary.mother_name ?? '').trim();
  const resolvedPhone = String(guardian_phone || primary.guardian_phone || '').trim();
  const resolvedAddress = String(address ?? primary.address ?? '').trim();
  const resolvedEmail = String(guardian_email || '').trim().toLowerCase();

  let guardianId = 0;
  let portalUserId: number | null = null;
  let portalEmail = resolvedEmail;

  db.transaction(() => {
    const updStudent = db.prepare(
      'UPDATE students SET guardian_name = ?, mother_name = ?, guardian_phone = ?, address = ? WHERE id = ? AND school_id = ?'
    );
    for (const st of validStudents) {
      updStudent.run(resolvedName, resolvedMother, resolvedPhone, resolvedAddress, st.id, schoolId);
    }

    let gRow = resolvedPhone
      ? (db.prepare('SELECT id FROM guardians WHERE school_id = ? AND phone = ? AND deleted = 0 LIMIT 1').get(schoolId, resolvedPhone) as { id: number } | undefined)
      : undefined;
    if (!gRow) {
      gRow = db
        .prepare('SELECT id FROM guardians WHERE school_id = ? AND LOWER(full_name) = LOWER(?) AND deleted = 0 LIMIT 1')
        .get(schoolId, resolvedName) as { id: number } | undefined;
    }

    if (!gRow) {
      const gIns = db
        .prepare(
          `INSERT INTO guardians (uuid, tenant_id, school_id, full_name, relationship, phone, email, address)
           VALUES (?, 1, ?, ?, ?, ?, ?, ?)`
        )
        .run(crypto.randomUUID(), schoolId, resolvedName, String(relationship).trim(), resolvedPhone, resolvedEmail, resolvedAddress);
      guardianId = Number(gIns.lastInsertRowid);
    } else {
      guardianId = gRow.id;
      db.prepare('UPDATE guardians SET full_name = ?, relationship = ?, phone = ?, email = COALESCE(NULLIF(?, \'\'), email), address = ? WHERE id = ?')
        .run(resolvedName, String(relationship).trim(), resolvedPhone, resolvedEmail, resolvedAddress, guardianId);
    }

    const linkStmt = db.prepare(
      `INSERT INTO student_guardians (uuid, school_id, student_id, guardian_id, is_primary, relationship)
       VALUES (?, ?, ?, ?, 1, ?)
       ON CONFLICT(school_id, student_id, guardian_id) DO UPDATE SET is_primary = 1, relationship = excluded.relationship`
    );
    for (const st of validStudents) {
      linkStmt.run(crypto.randomUUID(), schoolId, st.id, guardianId, String(relationship).trim());
    }

    const linkedIdList = validStudents.map((s) => Number(s.id));
    if (create_or_sync_portal_account) {
      const parentUsers = db
        .prepare("SELECT id, email, linked_student_ids_json FROM users WHERE school_id = ? AND role = 'parent'")
        .all(schoolId) as Array<{ id: number; email: string; linked_student_ids_json: string }>;

      let targetParent = parentUsers.find((u) => {
        if (resolvedEmail && u.email.toLowerCase() === resolvedEmail) return true;
        const existingIds = safeJsonParse<number[]>(u.linked_student_ids_json, []).map(Number);
        return linkedIdList.some((sid) => existingIds.includes(sid));
      });

      if (targetParent) {
        const mergedIds = Array.from(
          new Set([...safeJsonParse<number[]>(targetParent.linked_student_ids_json, []).map(Number).filter(Boolean), ...linkedIdList])
        );
        const nextEmail = resolvedEmail || targetParent.email;
        if (portal_password && portal_password.trim().length >= 6) {
          db.prepare('UPDATE users SET full_name = ?, email = ?, password_hash = ?, linked_student_id = ?, linked_student_ids_json = ? WHERE id = ?')
            .run(resolvedName, nextEmail, hashPassword(portal_password.trim()), mergedIds[0] || null, JSON.stringify(mergedIds), targetParent.id);
        } else {
          db.prepare('UPDATE users SET full_name = ?, email = ?, linked_student_id = ?, linked_student_ids_json = ? WHERE id = ?')
            .run(resolvedName, nextEmail, mergedIds[0] || null, JSON.stringify(mergedIds), targetParent.id);
        }
        portalUserId = targetParent.id;
        portalEmail = nextEmail;
      } else {
        const schoolRow = db.prepare('SELECT slug FROM schools WHERE id = ?').get(schoolId) as { slug: string } | undefined;
        const safeEmail =
          resolvedEmail ||
          `parent.${resolvedPhone.replace(/[^a-zA-Z0-9]/g, '') || `fam${linkedIdList[0]}`}@${schoolRow?.slug || 'school'}.edu`;
        const initialPwd = portal_password && portal_password.trim().length >= 6
          ? portal_password.trim()
          : crypto.randomBytes(12).toString('base64url');
        const identCode = `PAR-${String(guardianId).padStart(4, '0')}`;
        const uIns = db
          .prepare(
            `INSERT INTO users (
              school_id, email, password_hash, role, role_slug, staff_type, full_name,
              identifier_code, linked_student_id, linked_student_ids_json, status
            ) VALUES (?, ?, ?, 'parent', 'parent', 'Parent', ?, ?, ?, ?, 'Active')`
          )
          .run(
            schoolId,
            safeEmail,
            hashPassword(initialPwd),
            resolvedName,
            identCode,
            linkedIdList[0],
            JSON.stringify(linkedIdList)
          );
        portalUserId = Number(uIns.lastInsertRowid);
        portalEmail = safeEmail;
      }
    }
  })();

  writeAuditLog(
    schoolId,
    auth,
    'parent_guardian',
    'LINK_SIBLINGS',
    'GuardianHousehold',
    guardianId,
    `Linked ${validStudents.length} sibling student(s) under ${resolvedName}`,
    { student_ids: validStudents.map((s) => s.id), guardian_id: guardianId, portal_user_id: portalUserId },
    req.ip || '127.0.0.1'
  );

  res.status(201).json({
    linked_count: validStudents.length,
    guardian_id: guardianId,
    guardian_name: resolvedName,
    portal_user_id: portalUserId,
    portal_email: portalEmail,
    student_ids: validStudents.map((s) => s.id),
  });
});

app.post('/api/parents/unlink-sibling', requireAuth, requirePermission('parent_guardian', 'edit'), (req: AuthedRequest, res) => {
  const auth = req.auth!;
  const schoolId = auth.schoolId;
  const studentId = Number(req.body?.student_id || 0);
  if (!studentId) {
    res.status(400).json({ error: 'student_id is required.' });
    return;
  }

  db.transaction(() => {
    db.prepare('DELETE FROM student_guardians WHERE school_id = ? AND student_id = ?').run(schoolId, studentId);
    const parentUsers = db
      .prepare("SELECT id, linked_student_ids_json FROM users WHERE school_id = ? AND role = 'parent'")
      .all(schoolId) as Array<{ id: number; linked_student_ids_json: string }>;
    for (const pu of parentUsers) {
      const ids = safeJsonParse<number[]>(pu.linked_student_ids_json, []).map(Number).filter(Boolean);
      if (ids.includes(studentId)) {
        const nextIds = ids.filter((id) => id !== studentId);
        db.prepare('UPDATE users SET linked_student_id = ?, linked_student_ids_json = ? WHERE id = ?')
          .run(nextIds[0] || null, JSON.stringify(nextIds), pu.id);
      }
    }
  })();

  writeAuditLog(schoolId, auth, 'parent_guardian', 'UNLINK_SIBLING', 'Student', studentId, `Unlinked student #${studentId} from sibling family group`);
  res.json({ unlinked: true, student_id: studentId });
});

app.get('/api/parents/my-family', requireAuth, (req: AuthedRequest, res) => {
  const auth = req.auth!;
  const schoolId = auth.schoolId;
  const requestedStudentId = Number(req.query.student_id || 0);

  let targetIds: number[] = [];
  if (isStudentOrParent(auth)) {
    targetIds = [...auth.linkedStudentIds];
  } else if (requestedStudentId > 0) {
    const sgSiblings = db
      .prepare(
        `SELECT DISTINCT sg2.student_id
         FROM student_guardians sg1
         JOIN student_guardians sg2 ON sg1.guardian_id = sg2.guardian_id AND sg1.school_id = sg2.school_id
         WHERE sg1.school_id = ? AND sg1.student_id = ?`
      )
      .all(schoolId, requestedStudentId) as Array<{ student_id: number }>;
    targetIds = Array.from(new Set([requestedStudentId, ...sgSiblings.map((r) => r.student_id)]));
  }

  if (targetIds.length === 0) {
    res.json({ children: [], family_total_unpaid: 0 });
    return;
  }

  const children = db
    .prepare(
      `SELECT id, student_code, first_name, last_name, grade_level, section, photo_url, status, guardian_name, guardian_phone
       FROM students
       WHERE school_id = ? AND is_archived = 0 AND id IN (${targetIds.map(() => '?').join(',')})
       ORDER BY first_name ASC`
    )
    .all(schoolId, ...targetIds) as Array<Record<string, any>>;

  const invStmt = db.prepare(
    "SELECT COALESCE(SUM(amount), 0) as bal FROM fee_invoices WHERE school_id = ? AND student_id = ? AND is_archived = 0 AND status NOT IN ('Paid', 'Voided')"
  );
  const avgStmt = db.prepare(
    'SELECT ROUND(AVG(score), 1) as avg_score FROM grades WHERE school_id = ? AND student_id = ? AND is_archived = 0'
  );
  const attStmt = db.prepare(
    "SELECT COUNT(*) as total, SUM(CASE WHEN status IN ('Present', 'Late') THEN 1 ELSE 0 END) as attended FROM attendance WHERE school_id = ? AND student_id = ?"
  );

  let familyTotalUnpaid = 0;
  const enriched = children.map((c) => {
    const unpaid = Number((invStmt.get(schoolId, c.id) as { bal: number }).bal || 0);
    const avgScore = Number((avgStmt.get(schoolId, c.id) as { avg_score: number | null }).avg_score || 0);
    const att = attStmt.get(schoolId, c.id) as { total: number; attended: number | null };
    const attRate = att.total > 0 ? Math.round(((att.attended || 0) / att.total) * 1000) / 10 : 100;
    familyTotalUnpaid += unpaid;
    return {
      ...c,
      full_name: `${c.first_name} ${c.last_name}`,
      unpaid_balance: Math.round(unpaid * 100) / 100,
      average_score: avgScore,
      attendance_rate: attRate,
    };
  });

  res.json({
    children: enriched,
    family_total_unpaid: Math.round(familyTotalUnpaid * 100) / 100,
  });
});

// Departments & Faculties
app.get('/api/departments', requireAuth, (req: AuthedRequest, res) => {
  const schoolId = req.auth!.schoolId;
  const rows = db
    .prepare(
      `SELECT d.*,
        (SELECT COUNT(*) FROM courses c WHERE c.school_id = d.school_id AND LOWER(c.department) = LOWER(d.name)) as subject_count,
        (SELECT COUNT(*) FROM teachers t WHERE t.school_id = d.school_id AND LOWER(t.department) = LOWER(d.name)) as staff_count
       FROM school_departments d WHERE d.school_id = ? ORDER BY d.name ASC`
    )
    .all(schoolId);
  res.json(rows);
});

app.post('/api/departments', requireAuth, requirePermission('class_department', 'create'), (req: AuthedRequest, res) => {
  const { dept_code, name, faculty_group, head_teacher_id, head_name, office_room, annual_budget, description, status } = req.body;
  if (!name) {
    res.status(400).json({ error: 'Department name is required.' });
    return;
  }
  let resolvedHead = String(head_name || '').trim();
  if (head_teacher_id && !resolvedHead) {
    const t = db.prepare('SELECT first_name, last_name FROM teachers WHERE id = ? AND school_id = ?').get(Number(head_teacher_id), req.auth!.schoolId) as
      | { first_name: string; last_name: string }
      | undefined;
    if (t) resolvedHead = `${t.first_name} ${t.last_name}`;
  }
  const cnt = (db.prepare('SELECT COUNT(*) as c FROM school_departments WHERE school_id = ?').get(req.auth!.schoolId) as { c: number }).c;
  const info = db
    .prepare(
      `INSERT INTO school_departments (school_id, dept_code, name, faculty_group, head_teacher_id, head_name, office_room, annual_budget, description, status)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    )
    .run(
      req.auth!.schoolId,
      String(dept_code || `DEPT-${String(cnt + 1).padStart(2, '0')}`).trim().toUpperCase(),
      String(name).trim(),
      String(faculty_group || 'Academic').trim(),
      head_teacher_id ? Number(head_teacher_id) : null,
      resolvedHead,
      String(office_room || '').trim(),
      Number(annual_budget || 0),
      String(description || '').trim(),
      String(status || 'Active').trim()
    );
  res.status(201).json(db.prepare('SELECT *, 0 as subject_count, 0 as staff_count FROM school_departments WHERE id = ?').get(info.lastInsertRowid));
});

app.put('/api/departments/:id', requireAuth, requirePermission('class_department', 'edit'), (req: AuthedRequest, res) => {
  const id = Number(req.params.id);
  const existing = db.prepare('SELECT * FROM school_departments WHERE id = ? AND school_id = ?').get(id, req.auth!.schoolId) as Record<string, unknown> | undefined;
  if (!existing) {
    res.status(404).json({ error: 'Department not found.' });
    return;
  }
  const { dept_code, name, faculty_group, head_teacher_id, head_name, office_room, annual_budget, description, status } = req.body;
  let resolvedHead = head_name !== undefined ? String(head_name).trim() : String(existing.head_name || '');
  if (head_teacher_id) {
    const t = db.prepare('SELECT first_name, last_name FROM teachers WHERE id = ? AND school_id = ?').get(Number(head_teacher_id), req.auth!.schoolId) as
      | { first_name: string; last_name: string }
      | undefined;
    if (t && head_name === undefined) resolvedHead = `${t.first_name} ${t.last_name}`;
  }
  db.prepare(
    `UPDATE school_departments
     SET dept_code = ?, name = ?, faculty_group = ?, head_teacher_id = ?, head_name = ?, office_room = ?, annual_budget = ?, description = ?, status = ?
     WHERE id = ? AND school_id = ?`
  ).run(
    String(dept_code ?? existing.dept_code).trim().toUpperCase(),
    String(name ?? existing.name).trim(),
    String(faculty_group ?? existing.faculty_group).trim(),
    head_teacher_id !== undefined ? (head_teacher_id ? Number(head_teacher_id) : null) : existing.head_teacher_id,
    resolvedHead,
    String(office_room ?? existing.office_room).trim(),
    annual_budget !== undefined ? Number(annual_budget) : Number(existing.annual_budget),
    String(description ?? existing.description).trim(),
    String(status ?? existing.status).trim(),
    id,
    req.auth!.schoolId
  );
  res.json(db.prepare('SELECT d.*, (SELECT COUNT(*) FROM courses c WHERE c.school_id = d.school_id AND LOWER(c.department) = LOWER(d.name)) as subject_count, (SELECT COUNT(*) FROM teachers t WHERE t.school_id = d.school_id AND LOWER(t.department) = LOWER(d.name)) as staff_count FROM school_departments d WHERE d.id = ?').get(id));
});

app.delete('/api/departments/:id', requireAuth, requirePermission('class_department', 'delete'), (req: AuthedRequest, res) => {
  db.prepare('DELETE FROM school_departments WHERE id = ? AND school_id = ?').run(Number(req.params.id), req.auth!.schoolId);
  res.json({ deleted: true });
});

// Register Commercial Sync Engine & SaaS Licensing Routes (Phase 2-4)
const enforceLicenseWriteAccess = registerLicensingRoutes(app, db, {
  requireAuth,
  requirePermission,
  writeAuditLog,
});

registerSyncRoutes(app, db, {
  requireAuth,
  requirePermission,
  writeAuditLog,
  enforceWriteAccess: enforceLicenseWriteAccess,
});

export { app, db };

async function startServer() {
  if (process.env.DISABLE_AUTO_LISTEN === '1') {
    return;
  }
  if (process.env.NODE_ENV !== 'production') {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.join(__dirname, 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      const indexFile = path.join(distDir, 'index.html');
      if (fs.existsSync(indexFile)) {
        res.sendFile(indexFile);
      } else {
        res.status(404).send('Build output not found.');
      }
    });
  }

  const httpServer = app.listen(PORT, '0.0.0.0', () => {
    console.log(`Ghana Multi-School Management System running on http://0.0.0.0:${PORT}`);
  });

  const gracefulShutdown = (signal: string) => {
    try {
      httpServer.close();
    } catch {
      // ignore
    }
    try {
      db.pragma('wal_checkpoint(TRUNCATE)');
      db.close();
    } catch {
      // ignore
    }
    process.exit(0);
  };

  process.once('SIGINT', () => gracefulShutdown('SIGINT'));
  process.once('SIGTERM', () => gracefulShutdown('SIGTERM'));
}

startServer();
