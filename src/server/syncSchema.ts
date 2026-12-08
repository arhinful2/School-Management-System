import crypto from 'crypto';
import type Database from 'better-sqlite3';

export type SyncTableName =
  | 'students'
  | 'teachers'
  | 'courses'
  | 'enrollments'
  | 'attendance'
  | 'staff_attendance'
  | 'grades'
  | 'fee_structures'
  | 'fee_invoices'
  | 'fee_installments'
  | 'scholarships'
  | 'expenses'
  | 'payroll_records'
  | 'timetables'
  | 'exam_schedules'
  | 'homework'
  | 'homework_submissions'
  | 'library_books'
  | 'library_loans'
  | 'announcements'
  | 'calendar_events'
  | 'community_board_posts'
  | 'canteen_items'
  | 'canteen_sales'
  | 'visitor_passes'
  | 'school_clubs'
  | 'club_memberships'
  | 'school_departments'
  | 'graduation_certificates';

export const SYNCABLE_TABLES: SyncTableName[] = [
  'students',
  'teachers',
  'courses',
  'enrollments',
  'attendance',
  'staff_attendance',
  'grades',
  'fee_structures',
  'fee_invoices',
  'fee_installments',
  'scholarships',
  'expenses',
  'payroll_records',
  'timetables',
  'exam_schedules',
  'homework',
  'homework_submissions',
  'library_books',
  'library_loans',
  'announcements',
  'calendar_events',
  'community_board_posts',
  'canteen_items',
  'canteen_sales',
  'visitor_passes',
  'school_clubs',
  'club_memberships',
  'school_departments',
  'graduation_certificates',
];

export const SERVER_WINS_TABLES = new Set<string>([
  'grades',
  'fee_structures',
  'fee_invoices',
  'fee_installments',
  'scholarships',
  'payroll_records',
  'graduation_certificates',
]);

export function ensureSyncAndSecuritySchema(
  db: Database.Database,
  ensureColumn: (table: string, column: string, definition: string) => void
): void {
  db.exec(`
    CREATE TABLE IF NOT EXISTS tenants (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      tenant_uuid TEXT NOT NULL UNIQUE,
      name TEXT NOT NULL,
      slug TEXT NOT NULL UNIQUE,
      country TEXT NOT NULL DEFAULT 'GH',
      owner_email TEXT NOT NULL DEFAULT '',
      is_group_org INTEGER NOT NULL DEFAULT 0,
      status TEXT NOT NULL DEFAULT 'Active' CHECK(status IN ('Active', 'Suspended', 'Archived')),
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      updated_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS guardians (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      uuid TEXT NOT NULL UNIQUE,
      tenant_id INTEGER NOT NULL DEFAULT 1,
      school_id INTEGER NOT NULL REFERENCES schools(id) ON DELETE CASCADE,
      full_name TEXT NOT NULL,
      relationship TEXT NOT NULL DEFAULT 'Guardian',
      phone TEXT NOT NULL DEFAULT '',
      email TEXT NOT NULL DEFAULT '',
      address TEXT NOT NULL DEFAULT '',
      occupation TEXT NOT NULL DEFAULT '',
      updated_at TEXT NOT NULL DEFAULT (datetime('now')),
      version INTEGER NOT NULL DEFAULT 1,
      deleted INTEGER NOT NULL DEFAULT 0,
      deleted_at TEXT,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );
    CREATE INDEX IF NOT EXISTS idx_guardians_school_phone ON guardians(school_id, phone, deleted);

    CREATE TABLE IF NOT EXISTS student_guardians (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      uuid TEXT NOT NULL UNIQUE,
      school_id INTEGER NOT NULL REFERENCES schools(id) ON DELETE CASCADE,
      student_id INTEGER NOT NULL REFERENCES students(id) ON DELETE CASCADE,
      guardian_id INTEGER NOT NULL REFERENCES guardians(id) ON DELETE CASCADE,
      is_primary INTEGER NOT NULL DEFAULT 1,
      relationship TEXT NOT NULL DEFAULT 'Guardian',
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      UNIQUE(school_id, student_id, guardian_id)
    );

    CREATE TABLE IF NOT EXISTS refresh_tokens (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      token_hash TEXT NOT NULL UNIQUE,
      family_id TEXT NOT NULL,
      user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      school_id INTEGER NOT NULL REFERENCES schools(id) ON DELETE CASCADE,
      device_id TEXT NOT NULL DEFAULT 'web',
      expires_at TEXT NOT NULL,
      revoked_at TEXT,
      replaced_by_hash TEXT,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );
    CREATE INDEX IF NOT EXISTS idx_refresh_tokens_user ON refresh_tokens(user_id, revoked_at, expires_at);

    CREATE TABLE IF NOT EXISTS grade_locks (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      uuid TEXT NOT NULL UNIQUE,
      school_id INTEGER NOT NULL REFERENCES schools(id) ON DELETE CASCADE,
      term TEXT NOT NULL,
      grade_level TEXT NOT NULL DEFAULT 'ALL',
      is_locked INTEGER NOT NULL DEFAULT 1,
      locked_by_user_id INTEGER,
      locked_by_name TEXT NOT NULL DEFAULT '',
      lock_reason TEXT NOT NULL DEFAULT 'Terminal reports approved & published',
      locked_at TEXT NOT NULL DEFAULT (datetime('now')),
      unlocked_by_user_id INTEGER,
      unlocked_at TEXT,
      UNIQUE(school_id, term, grade_level)
    );

    CREATE TABLE IF NOT EXISTS sync_devices (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      device_id TEXT NOT NULL UNIQUE,
      school_id INTEGER NOT NULL REFERENCES schools(id) ON DELETE CASCADE,
      tenant_id INTEGER NOT NULL DEFAULT 1,
      user_id INTEGER REFERENCES users(id) ON DELETE SET NULL,
      device_name TEXT NOT NULL,
      platform TEXT NOT NULL DEFAULT 'windows-desktop',
      app_version TEXT NOT NULL DEFAULT '1.0.0',
      fingerprint_hash TEXT NOT NULL DEFAULT '',
      last_cursor INTEGER NOT NULL DEFAULT 0,
      last_seen_utc TEXT NOT NULL DEFAULT (datetime('now')),
      status TEXT NOT NULL DEFAULT 'Active' CHECK(status IN ('Active', 'Revoked')),
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );
    CREATE INDEX IF NOT EXISTS idx_sync_devices_school ON sync_devices(school_id, status);

    CREATE TABLE IF NOT EXISTS sync_cursors (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      school_id INTEGER NOT NULL REFERENCES schools(id) ON DELETE CASCADE,
      device_id TEXT NOT NULL,
      last_pulled_seq INTEGER NOT NULL DEFAULT 0,
      last_pushed_at TEXT,
      last_pulled_at TEXT,
      UNIQUE(school_id, device_id)
    );

    CREATE TABLE IF NOT EXISTS sync_outbox (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      idempotency_key TEXT NOT NULL UNIQUE,
      school_id INTEGER NOT NULL REFERENCES schools(id) ON DELETE CASCADE,
      table_name TEXT NOT NULL,
      record_uuid TEXT NOT NULL,
      operation TEXT NOT NULL CHECK(operation IN ('INSERT', 'UPDATE', 'DELETE')),
      payload_json TEXT NOT NULL,
      base_version INTEGER NOT NULL DEFAULT 0,
      status TEXT NOT NULL DEFAULT 'pending' CHECK(status IN ('pending', 'synced', 'conflict', 'failed')),
      error_message TEXT NOT NULL DEFAULT '',
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      synced_at TEXT
    );
    CREATE INDEX IF NOT EXISTS idx_sync_outbox_status ON sync_outbox(school_id, status, id);

    CREATE TABLE IF NOT EXISTS sync_idempotency_keys (
      idempotency_key TEXT PRIMARY KEY,
      school_id INTEGER NOT NULL,
      device_id TEXT NOT NULL,
      result_json TEXT NOT NULL,
      processed_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS sync_conflicts (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      conflict_uuid TEXT NOT NULL UNIQUE,
      school_id INTEGER NOT NULL REFERENCES schools(id) ON DELETE CASCADE,
      device_id TEXT NOT NULL DEFAULT '',
      table_name TEXT NOT NULL,
      record_uuid TEXT NOT NULL,
      record_id INTEGER,
      resolution_policy TEXT NOT NULL DEFAULT 'server_wins',
      client_version INTEGER NOT NULL DEFAULT 0,
      server_version INTEGER NOT NULL DEFAULT 0,
      client_payload_json TEXT NOT NULL,
      server_payload_json TEXT NOT NULL,
      status TEXT NOT NULL DEFAULT 'open' CHECK(status IN ('open', 'resolved_server', 'resolved_client', 'dismissed')),
      resolved_by TEXT NOT NULL DEFAULT '',
      resolved_at TEXT,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );
    CREATE INDEX IF NOT EXISTS idx_sync_conflicts_school_status ON sync_conflicts(school_id, status, id DESC);

    CREATE TABLE IF NOT EXISTS sync_change_log (
      seq INTEGER PRIMARY KEY AUTOINCREMENT,
      school_id INTEGER NOT NULL,
      tenant_id INTEGER NOT NULL DEFAULT 1,
      table_name TEXT NOT NULL,
      record_id INTEGER NOT NULL,
      record_uuid TEXT NOT NULL,
      operation TEXT NOT NULL CHECK(operation IN ('INSERT', 'UPDATE', 'DELETE')),
      version INTEGER NOT NULL DEFAULT 1,
      payload_json TEXT NOT NULL DEFAULT '{}',
      changed_by TEXT NOT NULL DEFAULT 'system',
      changed_at TEXT NOT NULL DEFAULT (datetime('now'))
    );
    CREATE INDEX IF NOT EXISTS idx_sync_change_log_school_seq ON sync_change_log(school_id, seq);

    CREATE TABLE IF NOT EXISTS subscription_plans (
      plan_key TEXT PRIMARY KEY,
      name TEXT NOT NULL,
      description TEXT NOT NULL,
      price_ghs_monthly REAL NOT NULL DEFAULT 0,
      price_ghs_yearly REAL NOT NULL DEFAULT 0,
      price_usd_monthly REAL NOT NULL DEFAULT 0,
      max_students INTEGER NOT NULL DEFAULT 50,
      max_staff INTEGER NOT NULL DEFAULT 15,
      max_campuses INTEGER NOT NULL DEFAULT 1,
      offline_desktop_enabled INTEGER NOT NULL DEFAULT 0,
      mobile_sync_enabled INTEGER NOT NULL DEFAULT 1,
      ai_features_enabled INTEGER NOT NULL DEFAULT 0,
      multi_branch_enabled INTEGER NOT NULL DEFAULT 0,
      offline_grace_days INTEGER NOT NULL DEFAULT 14,
      features_json TEXT NOT NULL DEFAULT '[]',
      is_active INTEGER NOT NULL DEFAULT 1
    );

    CREATE TABLE IF NOT EXISTS tenant_subscriptions (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      subscription_uuid TEXT NOT NULL UNIQUE,
      tenant_id INTEGER NOT NULL DEFAULT 1,
      school_id INTEGER NOT NULL REFERENCES schools(id) ON DELETE CASCADE,
      plan_key TEXT NOT NULL REFERENCES subscription_plans(plan_key),
      billing_cycle TEXT NOT NULL DEFAULT 'monthly' CHECK(billing_cycle IN ('monthly', 'yearly', 'lifetime')),
      provider TEXT NOT NULL DEFAULT 'system' CHECK(provider IN ('system', 'paystack', 'stripe', 'manual')),
      provider_customer_id TEXT NOT NULL DEFAULT '',
      provider_subscription_ref TEXT NOT NULL DEFAULT '',
      status TEXT NOT NULL DEFAULT 'active' CHECK(status IN ('trialing', 'active', 'past_due', 'grace', 'expired', 'cancelled')),
      current_period_start TEXT NOT NULL DEFAULT (datetime('now')),
      current_period_end TEXT NOT NULL DEFAULT (datetime('now', '+30 days')),
      grace_until TEXT NOT NULL DEFAULT (datetime('now', '+44 days')),
      cancel_at_period_end INTEGER NOT NULL DEFAULT 0,
      updated_at TEXT NOT NULL DEFAULT (datetime('now')),
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );
    CREATE INDEX IF NOT EXISTS idx_tenant_subs_school ON tenant_subscriptions(school_id, status, id DESC);

    CREATE TABLE IF NOT EXISTS billing_transactions (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      tx_uuid TEXT NOT NULL UNIQUE,
      school_id INTEGER NOT NULL REFERENCES schools(id) ON DELETE CASCADE,
      tenant_id INTEGER NOT NULL DEFAULT 1,
      plan_key TEXT NOT NULL,
      billing_cycle TEXT NOT NULL DEFAULT 'monthly',
      provider TEXT NOT NULL CHECK(provider IN ('paystack', 'stripe', 'manual')),
      reference TEXT NOT NULL UNIQUE,
      amount_minor INTEGER NOT NULL,
      currency TEXT NOT NULL DEFAULT 'GHS',
      status TEXT NOT NULL DEFAULT 'pending' CHECK(status IN ('pending', 'paid', 'failed', 'refunded')),
      checkout_url TEXT NOT NULL DEFAULT '',
      metadata_json TEXT NOT NULL DEFAULT '{}',
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      paid_at TEXT
    );

    CREATE TABLE IF NOT EXISTS signed_licenses (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      license_id TEXT NOT NULL UNIQUE,
      school_id INTEGER NOT NULL REFERENCES schools(id) ON DELETE CASCADE,
      tenant_id INTEGER NOT NULL DEFAULT 1,
      device_fingerprint TEXT NOT NULL DEFAULT 'ANY_SCHOOL_DEVICE',
      plan_key TEXT NOT NULL,
      issued_at TEXT NOT NULL,
      expires_at TEXT NOT NULL,
      offline_grace_days INTEGER NOT NULL DEFAULT 14,
      max_offline_days INTEGER NOT NULL DEFAULT 30,
      key_version INTEGER NOT NULL DEFAULT 1,
      token_string TEXT NOT NULL,
      payload_json TEXT NOT NULL,
      revoked INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );
    CREATE INDEX IF NOT EXISTS idx_signed_licenses_school ON signed_licenses(school_id, revoked, id DESC);

    CREATE TABLE IF NOT EXISTS license_revocations (
      license_id TEXT PRIMARY KEY,
      school_id INTEGER NOT NULL,
      reason TEXT NOT NULL DEFAULT 'Revoked by administrator',
      revoked_by TEXT NOT NULL DEFAULT 'Super Admin',
      revoked_at TEXT NOT NULL DEFAULT (datetime('now'))
    );
  `);

  // Additive columns for multi-branch tenancy & Super Admin
  ensureColumn('schools', 'tenant_id', 'INTEGER NOT NULL DEFAULT 1');
  ensureColumn('schools', 'uuid', `TEXT NOT NULL DEFAULT ''`);
  ensureColumn('users', 'is_super_admin', 'INTEGER NOT NULL DEFAULT 0');
  ensureColumn('users', 'token_version', 'INTEGER NOT NULL DEFAULT 1');

  // Add sync metadata columns across all syncable domain tables
  for (const table of SYNCABLE_TABLES) {
    ensureColumn(table, 'uuid', `TEXT NOT NULL DEFAULT ''`);
    ensureColumn(table, 'tenant_id', 'INTEGER NOT NULL DEFAULT 1');
    ensureColumn(table, 'updated_at', `TEXT NOT NULL DEFAULT ''`);
    ensureColumn(table, 'updated_by', `TEXT NOT NULL DEFAULT 'system'`);
    ensureColumn(table, 'version', 'INTEGER NOT NULL DEFAULT 1');
    ensureColumn(table, 'sync_status', `TEXT NOT NULL DEFAULT 'synced'`);
    ensureColumn(table, 'deleted', 'INTEGER NOT NULL DEFAULT 0');
    ensureColumn(table, 'deleted_at', 'TEXT');
  }

  // Ensure default tenant exists and link existing schools
  const defaultTenant = db.prepare('SELECT id FROM tenants WHERE id = 1').get() as { id: number } | undefined;
  if (!defaultTenant) {
    db.prepare(
      `INSERT INTO tenants (id, tenant_uuid, name, slug, country, owner_email, is_group_org)
       VALUES (1, ?, 'Primary Campus Organization', 'primary-org', 'GH', '', 1)`
    ).run(crypto.randomUUID());
  }

  const schoolsWithoutUuid = db
    .prepare("SELECT id, name, slug, country, email, tenant_id, uuid FROM schools")
    .all() as Array<{
    id: number;
    name: string;
    slug: string;
    country?: string;
    email?: string;
    tenant_id?: number;
    uuid?: string;
  }>;

  for (const s of schoolsWithoutUuid) {
    if (!s.uuid) {
      db.prepare('UPDATE schools SET uuid = ? WHERE id = ?').run(crypto.randomUUID(), s.id);
    }
    if (!s.tenant_id) {
      db.prepare('UPDATE schools SET tenant_id = 1 WHERE id = ?').run(s.id);
    }
  }

  // Backfill UUIDs & tenant_id on existing rows and create sync_change_log triggers
  for (const table of SYNCABLE_TABLES) {
    const missingRows = db
      .prepare(`SELECT id, school_id FROM ${table} WHERE uuid IS NULL OR uuid = '' LIMIT 5000`)
      .all() as Array<{ id: number; school_id: number }>;
    if (missingRows.length > 0) {
      const updateStmt = db.prepare(
        `UPDATE ${table} SET uuid = ?, updated_at = CASE WHEN updated_at = '' THEN datetime('now') ELSE updated_at END WHERE id = ?`
      );
      const tx = db.transaction(() => {
        for (const r of missingRows) {
          updateStmt.run(crypto.randomUUID(), r.id);
        }
      });
      tx();
    }

    db.pragma('recursive_triggers = OFF');

    // Create lightweight SQLite triggers so any existing route automatically populates uuid/version and logs to sync_change_log
    db.exec(`
      DROP TRIGGER IF EXISTS trg_sync_${table}_ins;
      DROP TRIGGER IF EXISTS trg_sync_${table}_upd;
      DROP TRIGGER IF EXISTS trg_sync_${table}_del;

      CREATE TRIGGER trg_sync_${table}_ins
      AFTER INSERT ON ${table}
      BEGIN
        UPDATE ${table}
        SET uuid = CASE WHEN COALESCE(uuid, '') = '' THEN ('${table}-' || NEW.id) ELSE uuid END,
            updated_at = CASE WHEN COALESCE(updated_at, '') = '' THEN datetime('now') ELSE updated_at END
        WHERE id = NEW.id;

        INSERT INTO sync_change_log (school_id, tenant_id, table_name, record_id, record_uuid, operation, version, payload_json, changed_by)
        VALUES (
          NEW.school_id,
          COALESCE(NEW.tenant_id, 1),
          '${table}',
          NEW.id,
          CASE WHEN COALESCE(NEW.uuid, '') = '' THEN ('${table}-' || NEW.id) ELSE NEW.uuid END,
          'INSERT',
          COALESCE(NEW.version, 1),
          '{}',
          COALESCE(NEW.updated_by, 'app')
        );
      END;

      CREATE TRIGGER trg_sync_${table}_upd
      AFTER UPDATE ON ${table}
      BEGIN
        UPDATE ${table}
        SET version = COALESCE(OLD.version, 1) + 1,
            updated_at = datetime('now')
        WHERE id = NEW.id
          AND COALESCE(NEW.version, 1) = COALESCE(OLD.version, 1);

        INSERT INTO sync_change_log (school_id, tenant_id, table_name, record_id, record_uuid, operation, version, payload_json, changed_by)
        VALUES (
          NEW.school_id,
          COALESCE(NEW.tenant_id, 1),
          '${table}',
          NEW.id,
          CASE WHEN COALESCE(NEW.uuid, '') = '' THEN ('${table}-' || NEW.id) ELSE NEW.uuid END,
          CASE WHEN COALESCE(NEW.deleted, 0) = 1 THEN 'DELETE' ELSE 'UPDATE' END,
          CASE WHEN COALESCE(NEW.version, 1) = COALESCE(OLD.version, 1) THEN COALESCE(OLD.version, 1) + 1 ELSE COALESCE(NEW.version, 1) END,
          '{}',
          COALESCE(NEW.updated_by, 'app')
        );
      END;

      CREATE TRIGGER trg_sync_${table}_del
      AFTER DELETE ON ${table}
      BEGIN
        INSERT INTO sync_change_log (school_id, tenant_id, table_name, record_id, record_uuid, operation, version, payload_json, changed_by)
        VALUES (
          OLD.school_id,
          COALESCE(OLD.tenant_id, 1),
          '${table}',
          OLD.id,
          CASE WHEN COALESCE(OLD.uuid, '') = '' THEN ('${table}-' || OLD.id) ELSE OLD.uuid END,
          'DELETE',
          COALESCE(OLD.version, 1) + 1,
          '{}',
          'app'
        );
      END;
    `);
  }

  // Normalize existing guardian strings into guardians + student_guardians idempotently
  const studentsNeedingGuardians = db
    .prepare(
      `SELECT s.id, s.school_id, s.tenant_id, s.guardian_name, s.guardian_phone, s.address
       FROM students s
       WHERE s.is_archived = 0
         AND TRIM(COALESCE(s.guardian_name, '')) != ''
         AND NOT EXISTS (
           SELECT 1 FROM student_guardians sg WHERE sg.student_id = s.id AND sg.school_id = s.school_id
         )
       LIMIT 1000`
    )
    .all() as Array<{
    id: number;
    school_id: number;
    tenant_id: number;
    guardian_name: string;
    guardian_phone: string;
    address: string;
  }>;

  if (studentsNeedingGuardians.length > 0) {
    const findGuardian = db.prepare(
      'SELECT id FROM guardians WHERE school_id = ? AND LOWER(full_name) = LOWER(?) AND phone = ? AND deleted = 0 LIMIT 1'
    );
    const insertGuardian = db.prepare(
      `INSERT INTO guardians (uuid, tenant_id, school_id, full_name, relationship, phone, address)
       VALUES (?, ?, ?, ?, 'Guardian', ?, ?)`
    );
    const linkGuardian = db.prepare(
      `INSERT OR IGNORE INTO student_guardians (uuid, school_id, student_id, guardian_id, is_primary, relationship)
       VALUES (?, ?, ?, ?, 1, 'Guardian')`
    );
    db.transaction(() => {
      for (const st of studentsNeedingGuardians) {
        const cleanName = st.guardian_name.trim();
        const cleanPhone = (st.guardian_phone || '').trim();
        let existing = findGuardian.get(st.school_id, cleanName, cleanPhone) as { id: number } | undefined;
        if (!existing) {
          const gRes = insertGuardian.run(
            crypto.randomUUID(),
            st.tenant_id || 1,
            st.school_id,
            cleanName,
            cleanPhone,
            (st.address || '').trim()
          );
          existing = { id: Number(gRes.lastInsertRowid) };
        }
        linkGuardian.run(crypto.randomUUID(), st.school_id, st.id, existing.id);
      }
    })();
  }
}
