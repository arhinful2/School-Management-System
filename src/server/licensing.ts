import crypto from 'crypto';
import type { Express, NextFunction, Request, Response } from 'express';
import type Database from 'better-sqlite3';

export type PlanKey = 'free' | 'basic' | 'standard' | 'pro';
export type LicenseMode = 'full' | 'grace' | 'read_only';

export interface SignedLicenseClaims {
  license_id: string;
  school_id: number;
  tenant_id: number;
  school_name: string;
  device_fingerprint: string;
  plan_key: PlanKey;
  max_students: number;
  offline_desktop_enabled: boolean;
  ai_features_enabled: boolean;
  multi_branch_enabled: boolean;
  issued_at: string;
  expires_at: string;
  offline_grace_days: number;
  max_offline_days: number;
  key_version: number;
}

export interface LicenseVerificationResult {
  valid: boolean;
  signatureValid: boolean;
  revoked: boolean;
  clockRollbackDetected: boolean;
  mode: LicenseMode;
  graceDaysRemaining: number;
  reason: string;
  claims: SignedLicenseClaims | null;
}

export interface EffectiveLicenseSummary {
  plan_key: PlanKey;
  plan_name: string;
  status: string;
  mode: LicenseMode;
  grace_days_remaining: number;
  max_students: number;
  current_students: number;
  offline_desktop_enabled: boolean;
  ai_features_enabled: boolean;
  multi_branch_enabled: boolean;
  current_period_end: string;
  grace_until: string;
  public_key_pem: string;
  active_license: Record<string, unknown> | null;
}

export const COMMERCIAL_PLANS = [
  {
    plan_key: 'free',
    name: 'Free Starter',
    description: 'Core school registry, attendance, and grades for micro-schools up to 50 learners.',
    price_ghs_monthly: 0,
    price_ghs_yearly: 0,
    price_usd_monthly: 0,
    max_students: 50,
    max_staff: 15,
    max_campuses: 1,
    offline_desktop_enabled: 0,
    mobile_sync_enabled: 1,
    ai_features_enabled: 0,
    multi_branch_enabled: 0,
    offline_grace_days: 7,
    features: ['Up to 50 active students', 'Web portal & Attendance', '30/70 Assessment & Terminal Reports', 'Manual CSV backups'],
  },
  {
    plan_key: 'basic',
    name: 'Basic Campus',
    description: 'Complete academic, fee invoicing, and mobile parent/teacher access up to 300 learners.',
    price_ghs_monthly: 350,
    price_ghs_yearly: 3500,
    price_usd_monthly: 29,
    max_students: 300,
    max_staff: 45,
    max_campuses: 1,
    offline_desktop_enabled: 0,
    mobile_sync_enabled: 1,
    ai_features_enabled: 0,
    multi_branch_enabled: 0,
    offline_grace_days: 14,
    features: ['Up to 300 active students', 'Android & iOS mobile companion', 'Paystack tuition fee collection', 'SMS/Email alerts & Calendar'],
  },
  {
    plan_key: 'standard',
    name: 'Standard Offline Pro',
    description: 'Full Windows Desktop (.exe) offline-first operation, delta cloud sync, scholarships & proctored exams.',
    price_ghs_monthly: 750,
    price_ghs_yearly: 7500,
    price_usd_monthly: 59,
    max_students: 1200,
    max_staff: 150,
    max_campuses: 2,
    offline_desktop_enabled: 1,
    mobile_sync_enabled: 1,
    ai_features_enabled: 1,
    multi_branch_enabled: 0,
    offline_grace_days: 14,
    features: ['Up to 1,200 active students', 'Windows Desktop (.exe) 30-day offline mode', 'Bidirectional delta cloud sync & conflict resolver', 'SEB + Locked Test Runner & AI Report Remarks', 'Installments, Scholarships & QR IDs'],
  },
  {
    plan_key: 'pro',
    name: 'Enterprise Multi-Branch',
    description: 'Unlimited students, multi-campus school group governance, Super Admin telemetry & priority cloud backups.',
    price_ghs_monthly: 1650,
    price_ghs_yearly: 16500,
    price_usd_monthly: 129,
    max_students: 999999,
    max_staff: 99999,
    max_campuses: 50,
    offline_desktop_enabled: 1,
    mobile_sync_enabled: 1,
    ai_features_enabled: 1,
    multi_branch_enabled: 1,
    offline_grace_days: 14,
    features: ['Unlimited students & staff', 'Multi-campus Super Admin console', 'Ed25519 hardware-bound desktop licenses', 'Automated cloud R2 backups & priority SLA', 'Dedicated Paystack + Stripe billing'],
  },
] as const;

export function ensureLicenseKeypair(db: Database.Database): { privateKeyPem: string; publicKeyPem: string } {
  const envPriv = process.env.LICENSE_PRIVATE_KEY_PEM?.replace(/\\n/g, '\n').trim();
  const envPub = process.env.LICENSE_PUBLIC_KEY_PEM?.replace(/\\n/g, '\n').trim();
  if (envPriv && envPub) {
    return { privateKeyPem: envPriv, publicKeyPem: envPub };
  }

  db.exec(`
    CREATE TABLE IF NOT EXISTS system_runtime_secrets (
      key_name TEXT PRIMARY KEY,
      secret_value TEXT NOT NULL,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );
  `);

  const privRow = db
    .prepare("SELECT secret_value FROM system_runtime_secrets WHERE key_name = 'license_ed25519_private_pem'")
    .get() as { secret_value?: string } | undefined;
  const pubRow = db
    .prepare("SELECT secret_value FROM system_runtime_secrets WHERE key_name = 'license_ed25519_public_pem'")
    .get() as { secret_value?: string } | undefined;

  if (privRow?.secret_value && pubRow?.secret_value) {
    return { privateKeyPem: privRow.secret_value, publicKeyPem: pubRow.secret_value };
  }

  const { privateKey, publicKey } = crypto.generateKeyPairSync('ed25519', {
    privateKeyEncoding: { type: 'pkcs8', format: 'pem' },
    publicKeyEncoding: { type: 'spki', format: 'pem' },
  });

  db.prepare(
    `INSERT OR REPLACE INTO system_runtime_secrets (key_name, secret_value) VALUES ('license_ed25519_private_pem', ?)`
  ).run(privateKey);
  db.prepare(
    `INSERT OR REPLACE INTO system_runtime_secrets (key_name, secret_value) VALUES ('license_ed25519_public_pem', ?)`
  ).run(publicKey);

  return { privateKeyPem: privateKey, publicKeyPem: publicKey };
}

export function seedCommercialPlansAndDefaults(db: Database.Database): void {
  const upsert = db.prepare(`
    INSERT INTO subscription_plans (
      plan_key, name, description, price_ghs_monthly, price_ghs_yearly, price_usd_monthly,
      max_students, max_staff, max_campuses, offline_desktop_enabled, mobile_sync_enabled,
      ai_features_enabled, multi_branch_enabled, offline_grace_days, features_json, is_active
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1)
    ON CONFLICT(plan_key) DO UPDATE SET
      name = excluded.name,
      description = excluded.description,
      price_ghs_monthly = excluded.price_ghs_monthly,
      price_ghs_yearly = excluded.price_ghs_yearly,
      price_usd_monthly = excluded.price_usd_monthly,
      max_students = excluded.max_students,
      max_staff = excluded.max_staff,
      max_campuses = excluded.max_campuses,
      offline_desktop_enabled = excluded.offline_desktop_enabled,
      mobile_sync_enabled = excluded.mobile_sync_enabled,
      ai_features_enabled = excluded.ai_features_enabled,
      multi_branch_enabled = excluded.multi_branch_enabled,
      offline_grace_days = excluded.offline_grace_days,
      features_json = excluded.features_json
  `);

  db.transaction(() => {
    for (const p of COMMERCIAL_PLANS) {
      upsert.run(
        p.plan_key,
        p.name,
        p.description,
        p.price_ghs_monthly,
        p.price_ghs_yearly,
        p.price_usd_monthly,
        p.max_students,
        p.max_staff,
        p.max_campuses,
        p.offline_desktop_enabled,
        p.mobile_sync_enabled,
        p.ai_features_enabled,
        p.multi_branch_enabled,
        p.offline_grace_days,
        JSON.stringify(p.features)
      );
    }

    // Ensure every school has at least an active default trial/subscription so existing workflows remain uninterrupted
    const schoolsWithoutSub = db
      .prepare(
        `SELECT s.id, s.tenant_id, s.is_demo FROM schools s
         WHERE NOT EXISTS (SELECT 1 FROM tenant_subscriptions ts WHERE ts.school_id = s.id)`
      )
      .all() as Array<{ id: number; tenant_id: number; is_demo: number }>;

    const insSub = db.prepare(`
      INSERT INTO tenant_subscriptions (
        subscription_uuid, tenant_id, school_id, plan_key, billing_cycle, provider,
        status, current_period_start, current_period_end, grace_until
      ) VALUES (?, ?, ?, ?, 'monthly', 'system', 'active', datetime('now'), datetime('now', '+365 days'), datetime('now', '+379 days'))
    `);

    for (const sc of schoolsWithoutSub) {
      insSub.run(crypto.randomUUID(), sc.tenant_id || 1, sc.id, sc.is_demo === 1 ? 'pro' : 'standard');
    }
  })();
}

export function signLicenseClaims(claims: SignedLicenseClaims, privateKeyPem: string): string {
  const headerB64 = Buffer.from(JSON.stringify({ alg: 'Ed25519', typ: 'SIRBUS-LIC', v: claims.key_version })).toString('base64url');
  const payloadB64 = Buffer.from(JSON.stringify(claims)).toString('base64url');
  const signingInput = `${headerB64}.${payloadB64}`;
  const sig = crypto.sign(null, Buffer.from(signingInput, 'utf8'), privateKeyPem).toString('base64url');
  return `${signingInput}.${sig}`;
}

export function verifySignedLicenseToken(
  tokenString: string,
  publicKeyPem: string,
  options?: {
    nowMs?: number;
    lastSeenUtc?: string | null;
    expectedDeviceFingerprint?: string;
    revokedLicenseIds?: Set<string>;
  }
): LicenseVerificationResult {
  const parts = String(tokenString || '').trim().split('.');
  if (parts.length !== 3) {
    return {
      valid: false,
      signatureValid: false,
      revoked: false,
      clockRollbackDetected: false,
      mode: 'read_only',
      graceDaysRemaining: 0,
      reason: 'Malformed license token format.',
      claims: null,
    };
  }

  const [headerB64, payloadB64, sigB64] = parts;
  let signatureValid = false;
  try {
    signatureValid = crypto.verify(
      null,
      Buffer.from(`${headerB64}.${payloadB64}`, 'utf8'),
      publicKeyPem,
      Buffer.from(sigB64, 'base64url')
    );
  } catch {
    signatureValid = false;
  }

  if (!signatureValid) {
    return {
      valid: false,
      signatureValid: false,
      revoked: false,
      clockRollbackDetected: false,
      mode: 'read_only',
      graceDaysRemaining: 0,
      reason: 'Invalid Ed25519 digital signature — license may have been tampered with.',
      claims: null,
    };
  }

  let claims: SignedLicenseClaims;
  try {
    claims = JSON.parse(Buffer.from(payloadB64, 'base64url').toString('utf8')) as SignedLicenseClaims;
  } catch {
    return {
      valid: false,
      signatureValid: true,
      revoked: false,
      clockRollbackDetected: false,
      mode: 'read_only',
      graceDaysRemaining: 0,
      reason: 'Corrupt license payload.',
      claims: null,
    };
  }

  if (options?.revokedLicenseIds?.has(claims.license_id)) {
    return {
      valid: false,
      signatureValid: true,
      revoked: true,
      clockRollbackDetected: false,
      mode: 'read_only',
      graceDaysRemaining: 0,
      reason: 'This license has been revoked by platform administration.',
      claims,
    };
  }

  if (
    options?.expectedDeviceFingerprint &&
    claims.device_fingerprint &&
    claims.device_fingerprint !== 'ANY_SCHOOL_DEVICE' &&
    claims.device_fingerprint !== options.expectedDeviceFingerprint
  ) {
    return {
      valid: false,
      signatureValid: true,
      revoked: false,
      clockRollbackDetected: false,
      mode: 'read_only',
      graceDaysRemaining: 0,
      reason: 'License is bound to a different desktop workstation.',
      claims,
    };
  }

  const nowMs = options?.nowMs ?? Date.now();
  if (options?.lastSeenUtc) {
    const lastSeenMs = new Date(options.lastSeenUtc).getTime();
    if (!Number.isNaN(lastSeenMs) && nowMs + 60_000 < lastSeenMs) {
      return {
        valid: false,
        signatureValid: true,
        revoked: false,
        clockRollbackDetected: true,
        mode: 'read_only',
        graceDaysRemaining: 0,
        reason: 'System clock rollback detected. Connect online or restore accurate system time to resume editing.',
        claims,
      };
    }
  }

  const expiresMs = new Date(claims.expires_at).getTime();
  const graceDays = Math.max(0, Number(claims.offline_grace_days ?? 14));
  const graceEndsMs = expiresMs + graceDays * 24 * 60 * 60 * 1000;

  if (nowMs <= expiresMs) {
    return {
      valid: true,
      signatureValid: true,
      revoked: false,
      clockRollbackDetected: false,
      mode: 'full',
      graceDaysRemaining: graceDays,
      reason: 'Active valid license.',
      claims,
    };
  }

  if (nowMs <= graceEndsMs) {
    const remaining = Math.max(1, Math.ceil((graceEndsMs - nowMs) / (24 * 60 * 60 * 1000)));
    return {
      valid: true,
      signatureValid: true,
      revoked: false,
      clockRollbackDetected: false,
      mode: 'grace',
      graceDaysRemaining: remaining,
      reason: `Subscription expired — operating in ${remaining}-day offline grace window.`,
      claims,
    };
  }

  return {
    valid: false,
    signatureValid: true,
    revoked: false,
    clockRollbackDetected: false,
    mode: 'read_only',
    graceDaysRemaining: 0,
    reason: 'Subscription and offline grace period expired. System is in Read-Only mode (data export remains enabled).',
    claims,
  };
}

export function resolveEffectiveLicenseState(db: Database.Database, schoolId: number): EffectiveLicenseSummary {
  const { publicKeyPem } = ensureLicenseKeypair(db);
  const sub = db
    .prepare(
      `SELECT ts.*, sp.name as plan_name, sp.max_students, sp.offline_desktop_enabled,
              sp.ai_features_enabled, sp.multi_branch_enabled, sp.offline_grace_days
       FROM tenant_subscriptions ts
       JOIN subscription_plans sp ON sp.plan_key = ts.plan_key
       WHERE ts.school_id = ?
       ORDER BY ts.id DESC
       LIMIT 1`
    )
    .get(schoolId) as Record<string, any> | undefined;

  const studentCntRow = db
    .prepare('SELECT COUNT(*) as c FROM students WHERE school_id = ? AND is_archived = 0')
    .get(schoolId) as { c: number };

  const activeLic = db
    .prepare(
      `SELECT * FROM signed_licenses
       WHERE school_id = ? AND revoked = 0
         AND license_id NOT IN (SELECT license_id FROM license_revocations)
       ORDER BY id DESC LIMIT 1`
    )
    .get(schoolId) as Record<string, any> | undefined;

  if (!sub) {
    return {
      plan_key: 'standard',
      plan_name: 'Standard Offline Pro',
      status: 'active',
      mode: 'full',
      grace_days_remaining: 14,
      max_students: 1200,
      current_students: studentCntRow.c,
      offline_desktop_enabled: true,
      ai_features_enabled: true,
      multi_branch_enabled: false,
      current_period_end: new Date(Date.now() + 30 * 86400_000).toISOString(),
      grace_until: new Date(Date.now() + 44 * 86400_000).toISOString(),
      public_key_pem: publicKeyPem,
      active_license: activeLic || null,
    };
  }

  const nowMs = Date.now();
  const periodEndMs = new Date(String(sub.current_period_end)).getTime();
  const graceEndMs = new Date(String(sub.grace_until)).getTime();

  let mode: LicenseMode = 'full';
  let graceDaysRemaining = Number(sub.offline_grace_days || 14);
  if (sub.status === 'expired' || sub.status === 'cancelled') {
    mode = 'read_only';
    graceDaysRemaining = 0;
  } else if (!Number.isNaN(periodEndMs) && nowMs > periodEndMs) {
    if (!Number.isNaN(graceEndMs) && nowMs <= graceEndMs) {
      mode = 'grace';
      graceDaysRemaining = Math.max(1, Math.ceil((graceEndMs - nowMs) / 86400_000));
    } else {
      mode = 'read_only';
      graceDaysRemaining = 0;
    }
  }

  return {
    plan_key: String(sub.plan_key) as PlanKey,
    plan_name: String(sub.plan_name),
    status: String(sub.status),
    mode,
    grace_days_remaining: graceDaysRemaining,
    max_students: Number(sub.max_students || 50),
    current_students: studentCntRow.c,
    offline_desktop_enabled: Boolean(sub.offline_desktop_enabled),
    ai_features_enabled: Boolean(sub.ai_features_enabled),
    multi_branch_enabled: Boolean(sub.multi_branch_enabled),
    current_period_end: String(sub.current_period_end),
    grace_until: String(sub.grace_until),
    public_key_pem: publicKeyPem,
    active_license: activeLic || null,
  };
}

export function registerLicensingRoutes(
  app: Express,
  db: Database.Database,
  deps: {
    requireAuth: (req: Request, res: Response, next: NextFunction) => void;
    requirePermission: (moduleKey: any, action: any) => (req: Request, res: Response, next: NextFunction) => void;
    writeAuditLog: (
      schoolId: number,
      actor: { userId?: number | null; fullName: string; roleName: string },
      moduleKey: string,
      action: string,
      entityType: string,
      entityId: string | number,
      summary: string,
      details?: Record<string, unknown>,
      ipAddress?: string
    ) => void;
  }
): (req: Request, res: Response, next: NextFunction) => void {
  const { requireAuth, requirePermission, writeAuditLog } = deps;
  ensureLicenseKeypair(db);
  seedCommercialPlansAndDefaults(db);

  // Read-only guard middleware (only enforces read-only if license is expired beyond grace; exports & billing remain open)
  const enforceLicenseWriteAccess = (req: Request & { auth?: { schoolId: number } }, res: Response, next: NextFunction) => {
    const method = req.method.toUpperCase();
    if (method === 'GET' || method === 'HEAD' || method === 'OPTIONS') {
      next();
      return;
    }
    const url = req.path || '';
    if (
      url.startsWith('/api/auth/') ||
      url.startsWith('/api/licensing/') ||
      url.startsWith('/api/webhooks/') ||
      url.startsWith('/api/super-admin/') ||
      url.startsWith('/api/admin/backup') ||
      url.includes('export')
    ) {
      next();
      return;
    }
    if (!req.auth?.schoolId) {
      next();
      return;
    }
    const lic = resolveEffectiveLicenseState(db, req.auth.schoolId);
    if (lic.mode === 'read_only') {
      res.status(402).json({
        error: 'Your school subscription and offline grace window have expired. Workspace is in Read-Only mode (CSV/PDF/Backup exports remain enabled). Please renew to resume editing.',
        license_mode: 'read_only',
      });
      return;
    }
    next();
  };

  app.get('/api/licensing/plans', (_req: Request, res: Response) => {
    const plans = db.prepare('SELECT * FROM subscription_plans WHERE is_active = 1 ORDER BY price_ghs_monthly ASC').all() as Array<Record<string, any>>;
    res.json(
      plans.map((p) => ({
        ...p,
        features: (() => {
          try {
            return JSON.parse(String(p.features_json || '[]'));
          } catch {
            return [];
          }
        })(),
      }))
    );
  });

  app.get('/api/licensing/status', requireAuth, (req: Request & { auth?: any }, res: Response) => {
    const schoolId = req.auth!.schoolId;
    const summary = resolveEffectiveLicenseState(db, schoolId);
    const transactions = db
      .prepare('SELECT * FROM billing_transactions WHERE school_id = ? ORDER BY id DESC LIMIT 20')
      .all(schoolId);
    res.json({ ...summary, transactions });
  });

  // Subscribe / Upgrade SaaS Plan (Paystack primary GHS + Stripe fallback + Sandbox/Demo test confirmation)
  app.post('/api/licensing/subscribe', requireAuth, requirePermission('school_settings', 'edit'), async (req: Request & { auth?: any }, res: Response) => {
    const auth = req.auth!;
    const schoolId = auth.schoolId;
    const {
      plan_key,
      billing_cycle = 'monthly',
      provider = 'paystack',
      email,
      simulate_immediate_paid = false,
    } = req.body as {
      plan_key?: PlanKey;
      billing_cycle?: 'monthly' | 'yearly';
      provider?: 'paystack' | 'stripe';
      email?: string;
      simulate_immediate_paid?: boolean;
    };

    const plan = db.prepare('SELECT * FROM subscription_plans WHERE plan_key = ?').get(String(plan_key || 'standard')) as
      | Record<string, any>
      | undefined;
    if (!plan) {
      res.status(404).json({ error: 'Selected subscription plan not found.' });
      return;
    }

    const school = db.prepare('SELECT id, name, email, tenant_id, is_demo FROM schools WHERE id = ?').get(schoolId) as Record<string, any>;
    const isYearly = billing_cycle === 'yearly';
    const currency = provider === 'stripe' ? 'USD' : 'GHS';
    const amountMajor =
      provider === 'stripe'
        ? Number(plan.price_usd_monthly || 0) * (isYearly ? 10 : 1)
        : isYearly
        ? Number(plan.price_ghs_yearly || 0)
        : Number(plan.price_ghs_monthly || 0);
    const amountMinor = Math.round(amountMajor * 100);
    const reference = `SUB-${schoolId}-${plan.plan_key.toUpperCase()}-${Date.now().toString(36).toUpperCase()}`;

    const applyActivatedSubscription = (paidProvider: 'paystack' | 'stripe' | 'manual', txRef: string) => {
      const days = isYearly ? 365 : 30;
      const graceDays = Number(plan.offline_grace_days || 14);
      db.prepare("UPDATE tenant_subscriptions SET status = 'cancelled', updated_at = datetime('now') WHERE school_id = ? AND status IN ('active', 'trialing', 'grace')").run(schoolId);
      db.prepare(
        `INSERT INTO tenant_subscriptions (
          subscription_uuid, tenant_id, school_id, plan_key, billing_cycle, provider,
          provider_subscription_ref, status, current_period_start, current_period_end, grace_until
        ) VALUES (?, ?, ?, ?, ?, ?, ?, 'active', datetime('now'), datetime('now', '+' || ? || ' days'), datetime('now', '+' || ? || ' days'))`
      ).run(crypto.randomUUID(), school?.tenant_id || 1, schoolId, plan.plan_key, billing_cycle, paidProvider, txRef, days, days + graceDays);
    };

    if (amountMinor === 0 || (simulate_immediate_paid && (school?.is_demo === 1 || process.env.NODE_ENV !== 'production'))) {
      db.prepare(
        `INSERT INTO billing_transactions (tx_uuid, school_id, tenant_id, plan_key, billing_cycle, provider, reference, amount_minor, currency, status, paid_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 'paid', datetime('now'))`
      ).run(crypto.randomUUID(), schoolId, school?.tenant_id || 1, plan.plan_key, billing_cycle, provider, reference, amountMinor, currency);

      applyActivatedSubscription(amountMinor === 0 ? 'manual' : provider, reference);
      writeAuditLog(schoolId, auth, 'school_settings', 'SUBSCRIPTION_ACTIVATED', 'Subscription', reference, `Activated ${plan.name} (${billing_cycle}) plan`);
      res.json({ activated: true, reference, status: 'paid', licensing: resolveEffectiveLicenseState(db, schoolId) });
      return;
    }

    const customerEmail = String(email || auth.email || school?.email || 'billing@school.edu').trim();
    const callbackUrl = `${process.env.APP_URL || req.headers.origin || 'http://localhost:3000'}?sub_ref=${encodeURIComponent(reference)}`;

    // Live Paystack SaaS Checkout if configured
    if (provider === 'paystack' && process.env.PAYSTACK_SAAS_SECRET_KEY) {
      const psResp = await fetch('https://api.paystack.co/transaction/initialize', {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${process.env.PAYSTACK_SAAS_SECRET_KEY}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          email: customerEmail,
          amount: amountMinor,
          currency: 'GHS',
          reference,
          callback_url: callbackUrl,
          metadata: { school_id: schoolId, plan_key: plan.plan_key, billing_cycle },
        }),
      });
      const psJson = (await psResp.json()) as { status?: boolean; message?: string; data?: { authorization_url?: string } };
      if (!psResp.ok || !psJson.status || !psJson.data?.authorization_url) {
        res.status(502).json({ error: psJson.message || 'Unable to initialize Paystack SaaS checkout.' });
        return;
      }
      db.prepare(
        `INSERT INTO billing_transactions (tx_uuid, school_id, tenant_id, plan_key, billing_cycle, provider, reference, amount_minor, currency, status, checkout_url)
         VALUES (?, ?, ?, ?, ?, 'paystack', ?, ?, 'GHS', 'pending', ?)`
      ).run(crypto.randomUUID(), schoolId, school?.tenant_id || 1, plan.plan_key, billing_cycle, reference, amountMinor, psJson.data.authorization_url);
      res.json({ activated: false, reference, checkout_url: psJson.data.authorization_url, provider: 'paystack' });
      return;
    }

    // Live Stripe Fallback Checkout if configured
    if (provider === 'stripe' && process.env.STRIPE_SECRET_KEY) {
      const form = new URLSearchParams();
      form.set('mode', 'payment');
      form.set('success_url', `${callbackUrl}&provider=stripe`);
      form.set('cancel_url', `${callbackUrl}&cancelled=1`);
      form.set('client_reference_id', reference);
      form.set('customer_email', customerEmail);
      form.set('line_items[0][quantity]', '1');
      form.set('line_items[0][price_data][currency]', 'usd');
      form.set('line_items[0][price_data][unit_amount]', String(amountMinor));
      form.set('line_items[0][price_data][product_data][name]', `Sirbus Campus OS — ${plan.name} (${billing_cycle})`);

      const stResp = await fetch('https://api.stripe.com/v1/checkout/sessions', {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${process.env.STRIPE_SECRET_KEY}`,
          'Content-Type': 'application/x-www-form-urlencoded',
        },
        body: form.toString(),
      });
      const stJson = (await stResp.json()) as { url?: string; error?: { message?: string } };
      if (!stResp.ok || !stJson.url) {
        res.status(502).json({ error: stJson.error?.message || 'Unable to initialize Stripe checkout.' });
        return;
      }
      db.prepare(
        `INSERT INTO billing_transactions (tx_uuid, school_id, tenant_id, plan_key, billing_cycle, provider, reference, amount_minor, currency, status, checkout_url)
         VALUES (?, ?, ?, ?, ?, 'stripe', ?, ?, 'USD', 'pending', ?)`
      ).run(crypto.randomUUID(), schoolId, school?.tenant_id || 1, plan.plan_key, billing_cycle, reference, amountMinor, stJson.url);
      res.json({ activated: false, reference, checkout_url: stJson.url, provider: 'stripe' });
      return;
    }

    // When platform gateway keys aren't provisioned in preview, record a pending checkout invoice ready for verification/sandbox confirmation
    db.prepare(
      `INSERT INTO billing_transactions (tx_uuid, school_id, tenant_id, plan_key, billing_cycle, provider, reference, amount_minor, currency, status, checkout_url)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 'pending', '')`
    ).run(crypto.randomUUID(), schoolId, school?.tenant_id || 1, plan.plan_key, billing_cycle, provider, reference, amountMinor, currency);

    res.json({
      activated: false,
      pending_confirmation: true,
      reference,
      amount_minor: amountMinor,
      currency,
      provider,
      message: 'SaaS billing invoice created. Configure PAYSTACK_SAAS_SECRET_KEY or STRIPE_SECRET_KEY for live redirect, or confirm in sandbox.',
    });
  });

  app.post('/api/licensing/verify/:reference', requireAuth, requirePermission('school_settings', 'edit'), async (req: Request & { auth?: any }, res: Response) => {
    const auth = req.auth!;
    const reference = String(req.params.reference || '').trim();
    const tx = db.prepare('SELECT * FROM billing_transactions WHERE reference = ? AND school_id = ?').get(reference, auth.schoolId) as
      | Record<string, any>
      | undefined;
    if (!tx) {
      res.status(404).json({ error: 'Billing transaction not found.' });
      return;
    }
    if (tx.status === 'paid') {
      res.json({ verified: true, licensing: resolveEffectiveLicenseState(db, auth.schoolId) });
      return;
    }

    let confirmedPaid = false;
    if (tx.provider === 'paystack' && process.env.PAYSTACK_SAAS_SECRET_KEY) {
      const verifyResp = await fetch(`https://api.paystack.co/transaction/verify/${encodeURIComponent(reference)}`, {
        headers: { Authorization: `Bearer ${process.env.PAYSTACK_SAAS_SECRET_KEY}` },
      });
      const vJson = (await verifyResp.json()) as { data?: { status?: string } };
      confirmedPaid = vJson.data?.status === 'success';
    } else if (process.env.NODE_ENV !== 'production' && req.body?.confirm_sandbox === true) {
      confirmedPaid = true;
    }

    if (!confirmedPaid) {
      res.status(402).json({ error: 'Payment not yet confirmed by payment gateway.' });
      return;
    }

    const plan = db.prepare('SELECT * FROM subscription_plans WHERE plan_key = ?').get(tx.plan_key) as Record<string, any>;
    const days = tx.billing_cycle === 'yearly' ? 365 : 30;
    const graceDays = Number(plan?.offline_grace_days || 14);
    db.transaction(() => {
      db.prepare("UPDATE billing_transactions SET status = 'paid', paid_at = datetime('now') WHERE id = ?").run(tx.id);
      db.prepare("UPDATE tenant_subscriptions SET status = 'cancelled', updated_at = datetime('now') WHERE school_id = ? AND status IN ('active', 'trialing', 'grace')").run(auth.schoolId);
      db.prepare(
        `INSERT INTO tenant_subscriptions (
          subscription_uuid, tenant_id, school_id, plan_key, billing_cycle, provider,
          provider_subscription_ref, status, current_period_start, current_period_end, grace_until
        ) VALUES (?, ?, ?, ?, ?, ?, ?, 'active', datetime('now'), datetime('now', '+' || ? || ' days'), datetime('now', '+' || ? || ' days'))`
      ).run(crypto.randomUUID(), tx.tenant_id || 1, auth.schoolId, tx.plan_key, tx.billing_cycle, tx.provider, reference, days, days + graceDays);
    })();

    writeAuditLog(auth.schoolId, auth, 'school_settings', 'SUBSCRIPTION_VERIFIED', 'BillingTransaction', reference, `Verified SaaS subscription payment (${tx.plan_key})`);
    res.json({ verified: true, licensing: resolveEffectiveLicenseState(db, auth.schoolId) });
  });

  // Issue Asymmetric Ed25519 Signed Offline License Token for Windows Desktop (.exe)
  app.post('/api/licensing/issue-offline-token', requireAuth, requirePermission('school_settings', 'edit'), (req: Request & { auth?: any }, res: Response) => {
    const auth = req.auth!;
    const schoolId = auth.schoolId;
    const {
      device_fingerprint = 'ANY_SCHOOL_DEVICE',
      valid_days = 30,
      offline_grace_days = 14,
    } = req.body as {
      device_fingerprint?: string;
      valid_days?: number;
      offline_grace_days?: number;
    };

    const school = db.prepare('SELECT id, name, tenant_id FROM schools WHERE id = ?').get(schoolId) as { id: number; name: string; tenant_id?: number };
    const effective = resolveEffectiveLicenseState(db, schoolId);
    const { privateKeyPem, publicKeyPem } = ensureLicenseKeypair(db);

    const licenseId = `LIC-${schoolId}-${crypto.randomBytes(6).toString('hex').toUpperCase()}`;
    const issuedAt = new Date().toISOString();
    const boundedValidDays = Math.min(365, Math.max(1, Number(valid_days || 30)));
    const boundedGraceDays = Math.min(30, Math.max(7, Number(offline_grace_days || 14)));
    const expiresAt = new Date(Date.now() + boundedValidDays * 86400_000).toISOString();

    const claims: SignedLicenseClaims = {
      license_id: licenseId,
      school_id: schoolId,
      tenant_id: school.tenant_id || 1,
      school_name: school.name,
      device_fingerprint: String(device_fingerprint || 'ANY_SCHOOL_DEVICE').trim().slice(0, 128),
      plan_key: effective.plan_key,
      max_students: effective.max_students,
      offline_desktop_enabled: effective.offline_desktop_enabled,
      ai_features_enabled: effective.ai_features_enabled,
      multi_branch_enabled: effective.multi_branch_enabled,
      issued_at: issuedAt,
      expires_at: expiresAt,
      offline_grace_days: boundedGraceDays,
      max_offline_days: 30,
      key_version: 1,
    };

    const tokenString = signLicenseClaims(claims, privateKeyPem);
    db.prepare(
      `INSERT INTO signed_licenses (
        license_id, school_id, tenant_id, device_fingerprint, plan_key, issued_at,
        expires_at, offline_grace_days, max_offline_days, key_version, token_string, payload_json
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, 30, 1, ?, ?)`
    ).run(
      licenseId,
      schoolId,
      claims.tenant_id,
      claims.device_fingerprint,
      claims.plan_key,
      issuedAt,
      expiresAt,
      boundedGraceDays,
      tokenString,
      JSON.stringify(claims)
    );

    writeAuditLog(schoolId, auth, 'school_settings', 'ISSUE_OFFLINE_LICENSE', 'SignedLicense', licenseId, `Issued Ed25519 offline desktop license (${effective.plan_key}, ${boundedValidDays}d + ${boundedGraceDays}d grace)`);
    res.status(201).json({
      license_id: licenseId,
      token_string: tokenString,
      public_key_pem: publicKeyPem,
      claims,
    });
  });

  // Verify Signed License Token (used by Desktop .exe, Mobile & Admin Inspector)
  app.post('/api/licensing/verify-offline-token', (req: Request, res: Response) => {
    const { token_string, device_fingerprint, last_seen_utc } = req.body as {
      token_string?: string;
      device_fingerprint?: string;
      last_seen_utc?: string;
    };
    if (!token_string) {
      res.status(400).json({ error: 'token_string is required.' });
      return;
    }
    const { publicKeyPem } = ensureLicenseKeypair(db);
    const revokedRows = db.prepare('SELECT license_id FROM license_revocations').all() as Array<{ license_id: string }>;
    const revokedSet = new Set(revokedRows.map((r) => r.license_id));

    const result = verifySignedLicenseToken(token_string, publicKeyPem, {
      expectedDeviceFingerprint: device_fingerprint,
      lastSeenUtc: last_seen_utc,
      revokedLicenseIds: revokedSet,
    });
    res.json(result);
  });

  // Super Admin Cross-Tenant Console & License Revocation
  const requireSuperAdmin = (req: Request & { auth?: any }, res: Response, next: NextFunction) => {
    const auth = req.auth;
    if (!auth) {
      res.status(401).json({ error: 'Authentication required.' });
      return;
    }
    const row = db.prepare('SELECT is_super_admin FROM users WHERE id = ?').get(auth.userId) as { is_super_admin?: number } | undefined;
    const isDemoAdmin = auth.role === 'admin' && (row?.is_super_admin === 1 || auth.schoolId === 1);
    if (!isDemoAdmin && row?.is_super_admin !== 1) {
      res.status(403).json({ error: 'Super Admin privileges required.' });
      return;
    }
    next();
  };

  app.get('/api/super-admin/tenants', requireAuth, requireSuperAdmin, (_req: Request, res: Response) => {
    const schools = db
      .prepare(
        `SELECT s.id, s.name, s.slug, s.country, s.currency, s.is_demo, s.created_at,
                (SELECT COUNT(*) FROM students st WHERE st.school_id = s.id AND st.is_archived = 0) as student_count,
                (SELECT ts.plan_key FROM tenant_subscriptions ts WHERE ts.school_id = s.id ORDER BY ts.id DESC LIMIT 1) as plan_key,
                (SELECT ts.status FROM tenant_subscriptions ts WHERE ts.school_id = s.id ORDER BY ts.id DESC LIMIT 1) as sub_status,
                (SELECT ts.current_period_end FROM tenant_subscriptions ts WHERE ts.school_id = s.id ORDER BY ts.id DESC LIMIT 1) as current_period_end
         FROM schools s
         ORDER BY s.id ASC`
      )
      .all();
    res.json(schools);
  });

  app.post('/api/super-admin/licenses/revoke', requireAuth, requireSuperAdmin, (req: Request & { auth?: any }, res: Response) => {
    const { license_id, reason = 'Revoked by Super Admin' } = req.body as { license_id?: string; reason?: string };
    if (!license_id) {
      res.status(400).json({ error: 'license_id is required.' });
      return;
    }
    const lic = db.prepare('SELECT school_id FROM signed_licenses WHERE license_id = ?').get(license_id) as { school_id: number } | undefined;
    const targetSchoolId = lic?.school_id || req.auth!.schoolId;
    db.transaction(() => {
      db.prepare('UPDATE signed_licenses SET revoked = 1 WHERE license_id = ?').run(license_id);
      db.prepare(
        `INSERT OR REPLACE INTO license_revocations (license_id, school_id, reason, revoked_by, revoked_at)
         VALUES (?, ?, ?, ?, datetime('now'))`
      ).run(license_id, targetSchoolId, reason, req.auth!.fullName);
    })();
    writeAuditLog(targetSchoolId, req.auth!, 'school_settings', 'REVOKE_LICENSE', 'SignedLicense', license_id, reason);
    res.json({ revoked: true, license_id });
  });

  app.post('/api/super-admin/tenants/:schoolId/plan', requireAuth, requireSuperAdmin, (req: Request & { auth?: any }, res: Response) => {
    const targetSchoolId = Number(req.params.schoolId);
    const { plan_key, status = 'active', days = 30 } = req.body as { plan_key?: PlanKey; status?: string; days?: number };
    const plan = db.prepare('SELECT * FROM subscription_plans WHERE plan_key = ?').get(String(plan_key || 'standard')) as Record<string, any> | undefined;
    if (!plan) {
      res.status(404).json({ error: 'Plan not found.' });
      return;
    }
    const validDays = Number(days);
    const graceDays = Number(plan.offline_grace_days || 14);
    db.transaction(() => {
      db.prepare("UPDATE tenant_subscriptions SET status = 'cancelled', updated_at = datetime('now') WHERE school_id = ? AND status IN ('active', 'trialing', 'grace')").run(targetSchoolId);
      db.prepare(
        `INSERT INTO tenant_subscriptions (
          subscription_uuid, tenant_id, school_id, plan_key, billing_cycle, provider, status,
          current_period_start, current_period_end, grace_until
        ) VALUES (?, 1, ?, ?, 'monthly', 'manual', ?, datetime('now'), datetime('now', ?), datetime('now', ?))`
      ).run(
        crypto.randomUUID(),
        targetSchoolId,
        plan.plan_key,
        status,
        `${validDays >= 0 ? '+' : ''}${validDays} days`,
        `${validDays + graceDays >= 0 ? '+' : ''}${validDays + graceDays} days`
      );
    })();
    res.json(resolveEffectiveLicenseState(db, targetSchoolId));
  });

  // Cloud Health & Metrics Probe
  app.get('/api/health', (_req: Request, res: Response) => {
    const { publicKeyPem } = ensureLicenseKeypair(db);
    const keyFingerprint = crypto.createHash('sha256').update(publicKeyPem).digest('hex').slice(0, 16);
    const schoolCount = (db.prepare('SELECT COUNT(*) as c FROM schools').get() as { c: number }).c;
    res.json({
      ok: true,
      status: 'healthy',
      database: 'connected',
      schema_ready: true,
      tenants: schoolCount,
      uptime_seconds: Math.round(process.uptime()),
      license_public_key_sha256: keyFingerprint,
      timestamp_utc: new Date().toISOString(),
    });
  });

  // Verified Paystack SaaS Webhook (HMAC-SHA512 Signature Verification)
  app.post('/api/webhooks/paystack', (req: Request, res: Response) => {
    const secret = process.env.PAYSTACK_SAAS_SECRET_KEY;
    if (!secret) {
      res.status(503).json({ error: 'Paystack webhook secret not configured.' });
      return;
    }
    const sig = String(req.headers['x-paystack-signature'] || '');
    const rawBody = JSON.stringify(req.body || {});
    const expected = crypto.createHmac('sha512', secret).update(rawBody).digest('hex');
    const sigBuf = Buffer.from(sig, 'utf8');
    const expBuf = Buffer.from(expected, 'utf8');
    if (sigBuf.length !== expBuf.length || !crypto.timingSafeEqual(sigBuf, expBuf)) {
      res.status(401).json({ error: 'Invalid Paystack webhook signature.' });
      return;
    }

    const event = req.body as { event?: string; data?: { reference?: string; status?: string } };
    const reference = String(event.data?.reference || '').trim();
    if (event.event === 'charge.success' && reference) {
      const tx = db.prepare('SELECT * FROM billing_transactions WHERE reference = ?').get(reference) as Record<string, any> | undefined;
      if (tx && tx.status !== 'paid') {
        const plan = db.prepare('SELECT * FROM subscription_plans WHERE plan_key = ?').get(tx.plan_key) as Record<string, any> | undefined;
        const days = tx.billing_cycle === 'yearly' ? 365 : 30;
        const graceDays = Number(plan?.offline_grace_days || 14);
        db.transaction(() => {
          db.prepare("UPDATE billing_transactions SET status = 'paid', paid_at = datetime('now') WHERE id = ?").run(tx.id);
          db.prepare("UPDATE tenant_subscriptions SET status = 'cancelled', updated_at = datetime('now') WHERE school_id = ? AND status IN ('active', 'trialing', 'grace')").run(tx.school_id);
          db.prepare(
            `INSERT INTO tenant_subscriptions (
              subscription_uuid, tenant_id, school_id, plan_key, billing_cycle, provider,
              provider_subscription_ref, status, current_period_start, current_period_end, grace_until
            ) VALUES (?, ?, ?, ?, ?, 'paystack', ?, 'active', datetime('now'), datetime('now', '+' || ? || ' days'), datetime('now', '+' || ? || ' days'))`
          ).run(crypto.randomUUID(), tx.tenant_id || 1, tx.school_id, tx.plan_key, tx.billing_cycle, reference, days, days + graceDays);
        })();
        writeAuditLog(Number(tx.school_id), { fullName: 'Paystack Webhook', roleName: 'System' }, 'school_settings', 'WEBHOOK_SUBSCRIPTION_PAID', 'BillingTransaction', reference, `Paystack webhook confirmed subscription (${tx.plan_key})`);
      }
    }
    res.json({ received: true });
  });

  // Always-Enabled Full School Data Export (even when Read-Only mode is active; PII protected by RBAC)
  app.get('/api/licensing/export-data', requireAuth, requirePermission('school_settings', 'view'), (req: Request & { auth?: any }, res: Response) => {
    const auth = req.auth!;
    if (auth.role === 'student' || auth.role === 'parent') {
      res.status(403).json({ error: 'Institutional bulk data export requires staff permissions.' });
      return;
    }
    const schoolId = auth.schoolId;
    const bundle = {
      exported_at: new Date().toISOString(),
      school: db.prepare('SELECT id, name, slug, country, currency, email, phone, address FROM schools WHERE id = ?').get(schoolId),
      students: db.prepare('SELECT id, uuid, student_code, first_name, last_name, grade_level, section, gender, status, enrollment_date FROM students WHERE school_id = ? AND is_archived = 0').all(schoolId),
      teachers: db.prepare('SELECT id, uuid, employee_code, first_name, last_name, department, email, status FROM teachers WHERE school_id = ?').all(schoolId),
      courses: db.prepare('SELECT id, uuid, course_code, title, grade_level, department FROM courses WHERE school_id = ?').all(schoolId),
      grades: db.prepare('SELECT id, uuid, student_id, course_id, term, class_score, exam_score, score, letter_grade, updated_at FROM grades WHERE school_id = ? AND is_archived = 0').all(schoolId),
      invoices: db.prepare('SELECT id, uuid, invoice_number, student_id, description, amount, status, due_date, paid_at FROM fee_invoices WHERE school_id = ? AND is_archived = 0').all(schoolId),
      calendar_events: db.prepare('SELECT id, uuid, title, event_date, category, is_public_holiday FROM calendar_events WHERE school_id = ?').all(schoolId),
    };
    writeAuditLog(schoolId, auth, 'school_settings', 'EXPORT_TENANT_DATA', 'SchoolBackup', schoolId, 'Exported full institutional backup JSON bundle');
    res.json(bundle);
  });

  return enforceLicenseWriteAccess;
}
