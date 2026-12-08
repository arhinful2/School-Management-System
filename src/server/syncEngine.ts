import crypto from 'crypto';
import type { Express, NextFunction, Request, Response } from 'express';
import type Database from 'better-sqlite3';
import { SERVER_WINS_TABLES, SYNCABLE_TABLES, type SyncTableName } from './syncSchema.ts';

export interface SyncAuthContext {
  userId: number;
  schoolId: number;
  role: string;
  roleSlug: string;
  roleName: string;
  fullName: string;
  isSuperAdmin?: boolean;
}

export interface AuthedSyncRequest extends Request {
  auth?: SyncAuthContext;
}

type RequireAuthMiddleware = (req: Request, res: Response, next: NextFunction) => void;
type RequirePermMiddleware = (moduleKey: any, action: any) => (req: Request, res: Response, next: NextFunction) => void;
type WriteAuditFn = (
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

const SYNC_TABLE_SET = new Set<string>(SYNCABLE_TABLES);

// Strict column allowlists for delta sync push mutations so protected fields (id, school_id, tenant_id) cannot be spoofed
const WRITABLE_COLUMNS_BY_TABLE: Partial<Record<SyncTableName, string[]>> = {
  students: ['first_name', 'last_name', 'gender', 'date_of_birth', 'grade_level', 'section', 'guardian_name', 'guardian_phone', 'address', 'status', 'phone', 'email'],
  attendance: ['student_id', 'course_id', 'date', 'status', 'remarks'],
  staff_attendance: ['teacher_id', 'date', 'check_in_time', 'check_out_time', 'status', 'notes'],
  grades: ['student_id', 'course_id', 'assessment_name', 'term', 'class_score', 'exam_score', 'score', 'max_score', 'letter_grade', 'recorded_at'],
  fee_invoices: ['student_id', 'invoice_number', 'title', 'term', 'amount', 'paid_amount', 'scholarship_deduction', 'due_date', 'status', 'paid_date', 'payment_method'],
  fee_installments: ['invoice_id', 'installment_number', 'total_installments', 'due_date', 'amount', 'amount_paid', 'status', 'paid_at'],
  scholarships: ['student_id', 'scholarship_name', 'donor_or_type', 'discount_type', 'discount_value', 'academic_year', 'term', 'status', 'notes'],
  expenses: ['category', 'description', 'amount', 'expense_date', 'vendor', 'status', 'receipt_number'],
  announcements: ['title', 'body', 'audience', 'priority', 'posted_by', 'expires_at'],
  calendar_events: ['title', 'event_date', 'end_date', 'category', 'is_public_holiday', 'location', 'description', 'created_by_name'],
  community_board_posts: ['category', 'title', 'description', 'author_name', 'author_role', 'author_contact', 'event_date', 'event_location', 'lost_found_status', 'lost_found_item', 'location_found', 'status'],
  canteen_items: ['item_code', 'name', 'category', 'unit_price', 'available_qty', 'meal_slot', 'dietary_tag', 'status'],
  visitor_passes: ['pass_code', 'visitor_name', 'visitor_phone', 'id_type', 'id_number', 'organization', 'purpose', 'host_name', 'status', 'checked_in_at', 'checked_out_at', 'notes'],
};

export function isTermGradesLocked(db: Database.Database, schoolId: number, term: string, gradeLevel?: string): { locked: boolean; reason: string } {
  const cleanTerm = String(term || '').trim();
  if (!cleanTerm) return { locked: false, reason: '' };
  const row = db
    .prepare(
      `SELECT is_locked, lock_reason, grade_level FROM grade_locks
       WHERE school_id = ? AND LOWER(term) = LOWER(?) AND is_locked = 1
         AND (grade_level = 'ALL' OR LOWER(grade_level) = LOWER(?))
       ORDER BY CASE WHEN grade_level = 'ALL' THEN 0 ELSE 1 END
       LIMIT 1`
    )
    .get(schoolId, cleanTerm, String(gradeLevel || '')) as { is_locked: number; lock_reason: string; grade_level: string } | undefined;

  if (row && row.is_locked === 1) {
    return { locked: true, reason: row.lock_reason || `Grades for ${cleanTerm} (${row.grade_level}) are locked after approval.` };
  }
  return { locked: false, reason: '' };
}

export function resolveTeacherAssignedCourseIds(db: Database.Database, schoolId: number, email: string): number[] | null {
  const teacher = db
    .prepare("SELECT id FROM teachers WHERE school_id = ? AND LOWER(email) = LOWER(?) LIMIT 1")
    .get(schoolId, email || '') as { id: number } | undefined;
  if (!teacher) return null;
  const rows = db
    .prepare('SELECT id FROM courses WHERE school_id = ? AND teacher_id = ?')
    .all(schoolId, teacher.id) as Array<{ id: number }>;
  return rows.map((r) => r.id);
}

export function enqueueLocalOutboxMutation(
  db: Database.Database,
  params: {
    idempotencyKey?: string;
    schoolId: number;
    tableName: SyncTableName;
    recordUuid: string;
    operation: 'INSERT' | 'UPDATE' | 'DELETE';
    payload: Record<string, unknown>;
    baseVersion?: number;
  }
): void {
  const key = params.idempotencyKey || crypto.randomUUID();
  db.prepare(
    `INSERT OR IGNORE INTO sync_outbox (idempotency_key, school_id, table_name, record_uuid, operation, payload_json, base_version, status)
     VALUES (?, ?, ?, ?, ?, ?, ?, 'pending')`
  ).run(
    key,
    params.schoolId,
    params.tableName,
    params.recordUuid,
    params.operation,
    JSON.stringify(params.payload || {}),
    params.baseVersion || 0
  );
}

export function registerSyncRoutes(
  app: Express,
  db: Database.Database,
  deps: {
    requireAuth: RequireAuthMiddleware;
    requirePermission: RequirePermMiddleware;
    writeAuditLog: WriteAuditFn;
    enforceWriteAccess?: (req: Request, res: Response, next: NextFunction) => void;
  }
): void {
  const { requireAuth, requirePermission, writeAuditLog } = deps;

  // Register a Desktop (.exe) or Mobile (.apk/.ipa) sync device
  app.post('/api/sync/devices/register', requireAuth, (req: AuthedSyncRequest, res: Response) => {
    const auth = req.auth!;
    const {
      device_id,
      device_name = 'School Workstation',
      platform = 'windows-desktop',
      app_version = '1.0.0',
      fingerprint_hash = '',
    } = req.body as {
      device_id?: string;
      device_name?: string;
      platform?: string;
      app_version?: string;
      fingerprint_hash?: string;
    };

    const school = db.prepare('SELECT tenant_id FROM schools WHERE id = ?').get(auth.schoolId) as { tenant_id?: number } | undefined;
    const cleanDeviceId = String(device_id || `dev-${crypto.randomUUID().slice(0, 12)}`).trim();
    const fpHash = fingerprint_hash || crypto.createHash('sha256').update(`${auth.schoolId}:${cleanDeviceId}:${platform}`).digest('hex').slice(0, 32);

    db.prepare(
      `INSERT INTO sync_devices (device_id, school_id, tenant_id, user_id, device_name, platform, app_version, fingerprint_hash, last_seen_utc)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, datetime('now'))
       ON CONFLICT(device_id) DO UPDATE SET
         device_name = excluded.device_name,
         app_version = excluded.app_version,
         last_seen_utc = datetime('now')`
    ).run(
      cleanDeviceId,
      auth.schoolId,
      school?.tenant_id || 1,
      auth.userId,
      String(device_name).trim().slice(0, 120),
      String(platform).trim().slice(0, 40),
      String(app_version).trim().slice(0, 32),
      fpHash
    );

    db.prepare(
      `INSERT OR IGNORE INTO sync_cursors (school_id, device_id, last_pulled_seq) VALUES (?, ?, 0)`
    ).run(auth.schoolId, cleanDeviceId);

    const device = db.prepare('SELECT * FROM sync_devices WHERE device_id = ? AND school_id = ?').get(cleanDeviceId, auth.schoolId);
    writeAuditLog(auth.schoolId, auth, 'school_settings', 'SYNC_DEVICE_REGISTER', 'SyncDevice', cleanDeviceId, `Registered ${platform} sync device (${device_name})`);
    res.status(201).json(device);
  });

  // Fetch Sync Health, Devices, Pending Outbox & Conflict Counts
  app.get('/api/sync/status', requireAuth, (req: AuthedSyncRequest, res: Response) => {
    const auth = req.auth!;
    const schoolId = auth.schoolId;

    const latestSeqRow = db
      .prepare('SELECT COALESCE(MAX(seq), 0) as max_seq FROM sync_change_log WHERE school_id = ?')
      .get(schoolId) as { max_seq: number };
    const openConflictsRow = db
      .prepare("SELECT COUNT(*) as c FROM sync_conflicts WHERE school_id = ? AND status = 'open'")
      .get(schoolId) as { c: number };
    const pendingOutboxRow = db
      .prepare("SELECT COUNT(*) as c FROM sync_outbox WHERE school_id = ? AND status = 'pending'")
      .get(schoolId) as { c: number };
    const devices = db
      .prepare(
        `SELECT d.*, c.last_pulled_seq, c.last_pulled_at, c.last_pushed_at
         FROM sync_devices d
         LEFT JOIN sync_cursors c ON c.device_id = d.device_id AND c.school_id = d.school_id
         WHERE d.school_id = ?
         ORDER BY d.last_seen_utc DESC`
      )
      .all(schoolId);

    res.json({
      server_utc: new Date().toISOString(),
      latest_seq: latestSeqRow.max_seq,
      open_conflicts: openConflictsRow.c,
      pending_outbox: pendingOutboxRow.c,
      devices,
    });
  });

  // Incremental Cursor-Based Delta Pull
  app.get('/api/sync/pull', requireAuth, (req: AuthedSyncRequest, res: Response) => {
    const auth = req.auth!;
    const schoolId = auth.schoolId;
    const sinceSeq = Math.max(0, Number(req.query.since_seq || 0));
    const limit = Math.min(500, Math.max(1, Number(req.query.limit || 200)));
    const deviceId = String(req.query.device_id || '').trim();

    const logRows = db
      .prepare(
        `SELECT seq, table_name, record_id, record_uuid, operation, version, changed_by, changed_at
         FROM sync_change_log
         WHERE school_id = ? AND seq > ?
         ORDER BY seq ASC
         LIMIT ?`
      )
      .all(schoolId, sinceSeq, limit) as Array<{
      seq: number;
      table_name: string;
      record_id: number;
      record_uuid: string;
      operation: string;
      version: number;
      changed_by: string;
      changed_at: string;
    }>;

    // Deduplicate latest operation per (table_name, record_id) while keeping the highest seq cursor
    const changes: Array<Record<string, unknown>> = [];
    for (const row of logRows) {
      if (!SYNC_TABLE_SET.has(row.table_name)) continue;
      let record: Record<string, unknown> | null = null;
      if (row.operation !== 'DELETE') {
        record = db
          .prepare(`SELECT * FROM ${row.table_name} WHERE id = ? AND school_id = ?`)
          .get(row.record_id, schoolId) as Record<string, unknown> | null;
      }
      changes.push({
        seq: row.seq,
        table_name: row.table_name,
        record_id: row.record_id,
        record_uuid: row.record_uuid,
        operation: !record || Number(record.deleted || 0) === 1 ? 'DELETE' : row.operation,
        version: row.version,
        changed_by: row.changed_by,
        changed_at: row.changed_at,
        record,
      });
    }

    const nextCursor = logRows.length > 0 ? logRows[logRows.length - 1].seq : sinceSeq;
    const hasMore =
      logRows.length === limit &&
      Boolean(
        db
          .prepare('SELECT 1 FROM sync_change_log WHERE school_id = ? AND seq > ? LIMIT 1')
          .get(schoolId, nextCursor)
      );

    if (deviceId) {
      db.prepare(
        `INSERT INTO sync_cursors (school_id, device_id, last_pulled_seq, last_pulled_at)
         VALUES (?, ?, ?, datetime('now'))
         ON CONFLICT(school_id, device_id) DO UPDATE SET
           last_pulled_seq = MAX(sync_cursors.last_pulled_seq, excluded.last_pulled_seq),
           last_pulled_at = datetime('now')`
      ).run(schoolId, deviceId, nextCursor);
      db.prepare("UPDATE sync_devices SET last_cursor = MAX(last_cursor, ?), last_seen_utc = datetime('now') WHERE device_id = ? AND school_id = ?").run(
        nextCursor,
        deviceId,
        schoolId
      );
    }

    res.json({
      server_utc: new Date().toISOString(),
      since_seq: sinceSeq,
      cursor: nextCursor,
      has_more: hasMore,
      count: changes.length,
      changes,
    });
  });

  // Idempotent Transactional Delta Push with Server-Wins Conflict Protection
  app.post('/api/sync/push', requireAuth, (req: AuthedSyncRequest, res: Response) => {
    const auth = req.auth!;
    const schoolId = auth.schoolId;

    if (auth.role === 'student' || auth.role === 'parent') {
      res.status(403).json({ error: 'Offline device push sync is restricted to school staff and administrators.' });
      return;
    }

    const { device_id = 'desktop-client', mutations } = req.body as {
      device_id?: string;
      mutations?: Array<{
        idempotency_key: string;
        table_name: SyncTableName;
        record_uuid: string;
        operation: 'INSERT' | 'UPDATE' | 'DELETE';
        base_version?: number;
        client_updated_at?: string;
        payload?: Record<string, unknown>;
      }>;
    };

    if (!Array.isArray(mutations)) {
      res.status(400).json({ error: 'mutations array is required.' });
      return;
    }
    if (mutations.length > 250) {
      res.status(400).json({ error: 'Maximum 250 mutations per sync batch.' });
      return;
    }

    const schoolRow = db.prepare('SELECT tenant_id FROM schools WHERE id = ?').get(schoolId) as { tenant_id?: number } | undefined;
    const tenantId = schoolRow?.tenant_id || 1;

    const applied: Array<Record<string, unknown>> = [];
    const conflicts: Array<Record<string, unknown>> = [];
    const deduplicated: Array<Record<string, unknown>> = [];

    const checkIdemp = db.prepare('SELECT result_json FROM sync_idempotency_keys WHERE idempotency_key = ? AND school_id = ?');
    const saveIdemp = db.prepare(
      `INSERT OR IGNORE INTO sync_idempotency_keys (idempotency_key, school_id, device_id, result_json) VALUES (?, ?, ?, ?)`
    );

    const processBatch = db.transaction(() => {
      for (const mut of mutations) {
        const idempKey = String(mut.idempotency_key || '').trim();
        if (!idempKey) continue;

        const already = checkIdemp.get(idempKey, schoolId) as { result_json: string } | undefined;
        if (already) {
          deduplicated.push({ idempotency_key: idempKey, cached: JSON.parse(already.result_json) });
          continue;
        }

        const table = String(mut.table_name || '') as SyncTableName;
        if (!SYNC_TABLE_SET.has(table) || !WRITABLE_COLUMNS_BY_TABLE[table]) {
          const outcome = { idempotency_key: idempKey, status: 'rejected', reason: `Unsupported sync table: ${table}` };
          saveIdemp.run(idempKey, schoolId, device_id, JSON.stringify(outcome));
          conflicts.push(outcome);
          continue;
        }

        const allowCols = WRITABLE_COLUMNS_BY_TABLE[table]!;
        const recUuid = String(mut.record_uuid || crypto.randomUUID()).trim();
        const baseVer = Number(mut.base_version || 0);
        const payload = mut.payload && typeof mut.payload === 'object' ? mut.payload : {};
        const existing = db
          .prepare(`SELECT * FROM ${table} WHERE school_id = ? AND (uuid = ? OR ('${table}-' || id) = ?) LIMIT 1`)
          .get(schoolId, recUuid, recUuid) as Record<string, unknown> | undefined;

        try {
          // Protect locked terms from offline grade modifications
          if (table === 'grades') {
            const targetTerm = String(payload.term || existing?.term || '');
            const lockCheck = isTermGradesLocked(db, schoolId, targetTerm);
            if (lockCheck.locked) {
              const conflictUuid = crypto.randomUUID();
              db.prepare(
                `INSERT INTO sync_conflicts (conflict_uuid, school_id, device_id, table_name, record_uuid, record_id, resolution_policy, client_version, server_version, client_payload_json, server_payload_json)
                 VALUES (?, ?, ?, ?, ?, ?, 'server_wins_locked_term', ?, ?, ?, ?)`
              ).run(
                conflictUuid,
                schoolId,
                device_id,
                table,
                recUuid,
                existing ? Number(existing.id) : null,
                baseVer,
                existing ? Number(existing.version || 1) : 1,
                JSON.stringify(payload),
                JSON.stringify({ ...(existing || {}), lock_reason: lockCheck.reason })
              );
              const outcome = { idempotency_key: idempKey, status: 'conflict', conflict_uuid: conflictUuid, reason: lockCheck.reason };
              saveIdemp.run(idempKey, schoolId, device_id, JSON.stringify(outcome));
              conflicts.push(outcome);
              continue;
            }
          }

          if (mut.operation === 'DELETE') {
            if (existing) {
              const serverVer = Number(existing.version || 1);
              if (baseVer > 0 && baseVer < serverVer && SERVER_WINS_TABLES.has(table)) {
                const conflictUuid = crypto.randomUUID();
                db.prepare(
                  `INSERT INTO sync_conflicts (conflict_uuid, school_id, device_id, table_name, record_uuid, record_id, resolution_policy, client_version, server_version, client_payload_json, server_payload_json)
                   VALUES (?, ?, ?, ?, ?, ?, 'server_wins', ?, ?, ?, ?)`
                ).run(conflictUuid, schoolId, device_id, table, recUuid, Number(existing.id), baseVer, serverVer, JSON.stringify(mut), JSON.stringify(existing));
                const outcome = { idempotency_key: idempKey, status: 'conflict', conflict_uuid: conflictUuid, reason: 'Version mismatch on protected record' };
                saveIdemp.run(idempKey, schoolId, device_id, JSON.stringify(outcome));
                conflicts.push(outcome);
                continue;
              }
              const nextVer = serverVer + 1;
              const hasIsArchived = 'is_archived' in existing;
              if (hasIsArchived) {
                db.prepare(
                  `UPDATE ${table} SET deleted = 1, deleted_at = datetime('now'), is_archived = 1, version = ?, updated_at = datetime('now'), updated_by = ? WHERE id = ? AND school_id = ?`
                ).run(nextVer, auth.fullName, Number(existing.id), schoolId);
              } else {
                db.prepare(
                  `UPDATE ${table} SET deleted = 1, deleted_at = datetime('now'), version = ?, updated_at = datetime('now'), updated_by = ? WHERE id = ? AND school_id = ?`
                ).run(nextVer, auth.fullName, Number(existing.id), schoolId);
              }
              const outcome = { idempotency_key: idempKey, status: 'applied', operation: 'DELETE', record_uuid: recUuid, version: nextVer };
              saveIdemp.run(idempKey, schoolId, device_id, JSON.stringify(outcome));
              applied.push(outcome);
            } else {
              const outcome = { idempotency_key: idempKey, status: 'applied', operation: 'DELETE', record_uuid: recUuid, noop: true };
              saveIdemp.run(idempKey, schoolId, device_id, JSON.stringify(outcome));
              applied.push(outcome);
            }
            continue;
          }

          // Handle INSERT or UPDATE
          const filteredEntries = Object.entries(payload).filter(([k]) => allowCols.includes(k));
          if (existing) {
            const serverVer = Number(existing.version || 1);
            const isVersionStale = baseVer > 0 && baseVer < serverVer;
            if (isVersionStale && SERVER_WINS_TABLES.has(table)) {
              const conflictUuid = crypto.randomUUID();
              db.prepare(
                `INSERT INTO sync_conflicts (conflict_uuid, school_id, device_id, table_name, record_uuid, record_id, resolution_policy, client_version, server_version, client_payload_json, server_payload_json)
                 VALUES (?, ?, ?, ?, ?, ?, 'server_wins', ?, ?, ?, ?)`
              ).run(conflictUuid, schoolId, device_id, table, recUuid, Number(existing.id), baseVer, serverVer, JSON.stringify(payload), JSON.stringify(existing));
              const outcome = { idempotency_key: idempKey, status: 'conflict', conflict_uuid: conflictUuid, server_version: serverVer, reason: 'Server-wins protection triggered on financial/grade record' };
              saveIdemp.run(idempKey, schoolId, device_id, JSON.stringify(outcome));
              conflicts.push(outcome);
              continue;
            }

            if (filteredEntries.length > 0) {
              const nextVer = serverVer + 1;
              const setSql = filteredEntries.map(([col]) => `${col} = ?`).join(', ');
              const vals = filteredEntries.map(([, val]) => (typeof val === 'boolean' ? (val ? 1 : 0) : val));
              db.prepare(
                `UPDATE ${table} SET ${setSql}, version = ?, updated_at = datetime('now'), updated_by = ? WHERE id = ? AND school_id = ?`
              ).run(...vals, nextVer, auth.fullName, Number(existing.id), schoolId);

              const outcome = { idempotency_key: idempKey, status: 'applied', operation: 'UPDATE', record_uuid: recUuid, id: Number(existing.id), version: nextVer };
              saveIdemp.run(idempKey, schoolId, device_id, JSON.stringify(outcome));
              applied.push(outcome);
            }
          } else if (filteredEntries.length > 0) {
            const cols = ['school_id', 'tenant_id', 'uuid', 'version', 'updated_at', 'updated_by', ...filteredEntries.map(([c]) => c)];
            const placeholders = ['?', '?', '?', '1', "datetime('now')", '?', ...filteredEntries.map(() => '?')];
            const vals = [
              schoolId,
              tenantId,
              recUuid,
              auth.fullName,
              ...filteredEntries.map(([, v]) => (typeof v === 'boolean' ? (v ? 1 : 0) : v)),
            ];
            const info = db
              .prepare(`INSERT INTO ${table} (${cols.join(', ')}) VALUES (${placeholders.join(', ')})`)
              .run(...vals);

            const outcome = { idempotency_key: idempKey, status: 'applied', operation: 'INSERT', record_uuid: recUuid, id: Number(info.lastInsertRowid), version: 1 };
            saveIdemp.run(idempKey, schoolId, device_id, JSON.stringify(outcome));
            applied.push(outcome);
          }
        } catch (err) {
          const outcome = {
            idempotency_key: idempKey,
            status: 'rejected',
            reason: err instanceof Error ? err.message : 'Mutation rejected by database constraint',
          };
          conflicts.push(outcome);
        }
      }
    });

    processBatch();

    if (device_id) {
      db.prepare(
        `INSERT INTO sync_cursors (school_id, device_id, last_pulled_seq, last_pushed_at)
         VALUES (?, ?, 0, datetime('now'))
         ON CONFLICT(school_id, device_id) DO UPDATE SET last_pushed_at = datetime('now')`
      ).run(schoolId, device_id);
      db.prepare("UPDATE sync_devices SET last_seen_utc = datetime('now') WHERE device_id = ? AND school_id = ?").run(device_id, schoolId);
    }

    const latestSeqRow = db
      .prepare('SELECT COALESCE(MAX(seq), 0) as max_seq FROM sync_change_log WHERE school_id = ?')
      .get(schoolId) as { max_seq: number };

    res.json({
      server_utc: new Date().toISOString(),
      next_cursor: latestSeqRow.max_seq,
      applied,
      deduplicated,
      conflicts,
    });
  });

  // View & Resolve Sync Conflicts
  app.get('/api/sync/conflicts', requireAuth, requirePermission('school_settings', 'view'), (req: AuthedSyncRequest, res: Response) => {
    const status = String(req.query.status || 'open').trim();
    const sql =
      status === 'all'
        ? 'SELECT * FROM sync_conflicts WHERE school_id = ? ORDER BY id DESC LIMIT 200'
        : 'SELECT * FROM sync_conflicts WHERE school_id = ? AND status = ? ORDER BY id DESC LIMIT 200';
    const rows = status === 'all' ? db.prepare(sql).all(req.auth!.schoolId) : db.prepare(sql).all(req.auth!.schoolId, status);
    res.json(rows);
  });

  app.post('/api/sync/conflicts/:id/resolve', requireAuth, requirePermission('school_settings', 'edit'), (req: AuthedSyncRequest, res: Response) => {
    const auth = req.auth!;
    const id = Number(req.params.id);
    const { decision } = req.body as { decision?: 'keep_server' | 'apply_client' | 'dismiss' };
    const conflict = db.prepare('SELECT * FROM sync_conflicts WHERE id = ? AND school_id = ?').get(id, auth.schoolId) as
      | Record<string, any>
      | undefined;
    if (!conflict) {
      res.status(404).json({ error: 'Sync conflict not found.' });
      return;
    }

    if (decision === 'apply_client') {
      const table = String(conflict.table_name) as SyncTableName;
      const allowCols = WRITABLE_COLUMNS_BY_TABLE[table] || [];
      let payload: Record<string, unknown> = {};
      try {
        payload = JSON.parse(String(conflict.client_payload_json || '{}'));
      } catch {
        payload = {};
      }
      const entries = Object.entries(payload).filter(([k]) => allowCols.includes(k));
      if (conflict.record_id && entries.length > 0) {
        const setSql = entries.map(([c]) => `${c} = ?`).join(', ');
        const vals = entries.map(([, v]) => (typeof v === 'boolean' ? (v ? 1 : 0) : v));
        db.prepare(
          `UPDATE ${table} SET ${setSql}, version = version + 1, updated_at = datetime('now'), updated_by = ? WHERE id = ? AND school_id = ?`
        ).run(...vals, auth.fullName, Number(conflict.record_id), auth.schoolId);
      }
      db.prepare("UPDATE sync_conflicts SET status = 'resolved_client', resolved_by = ?, resolved_at = datetime('now') WHERE id = ?").run(
        auth.fullName,
        id
      );
    } else {
      const nextStatus = decision === 'dismiss' ? 'dismissed' : 'resolved_server';
      db.prepare('UPDATE sync_conflicts SET status = ?, resolved_by = ?, resolved_at = datetime(\'now\') WHERE id = ?').run(
        nextStatus,
        auth.fullName,
        id
      );
    }

    writeAuditLog(auth.schoolId, auth, 'school_settings', 'RESOLVE_SYNC_CONFLICT', 'SyncConflict', id, `Resolved conflict #${id} via ${decision || 'keep_server'}`);
    res.json(db.prepare('SELECT * FROM sync_conflicts WHERE id = ?').get(id));
  });

  // Grade Term Lock & Unlock Endpoints (Protect Published Terminal Reports)
  app.get('/api/grades/locks', requireAuth, (req: AuthedSyncRequest, res: Response) => {
    const rows = db
      .prepare('SELECT * FROM grade_locks WHERE school_id = ? ORDER BY term ASC, grade_level ASC')
      .all(req.auth!.schoolId);
    res.json(rows);
  });

  app.post('/api/grades/lock-term', requireAuth, requirePermission('examination_assessment', 'approve'), (req: AuthedSyncRequest, res: Response) => {
    const auth = req.auth!;
    const { term, grade_level = 'ALL', locked = true, lock_reason = 'Terminal reports approved & published' } = req.body as {
      term?: string;
      grade_level?: string;
      locked?: boolean;
      lock_reason?: string;
    };
    if (!term || !term.trim()) {
      res.status(400).json({ error: 'term is required.' });
      return;
    }
    const cleanTerm = term.trim();
    const cleanLevel = String(grade_level || 'ALL').trim() || 'ALL';
    if (locked) {
      db.prepare(
        `INSERT INTO grade_locks (uuid, school_id, term, grade_level, is_locked, locked_by_user_id, locked_by_name, lock_reason, locked_at, unlocked_by_user_id, unlocked_at)
         VALUES (?, ?, ?, ?, 1, ?, ?, ?, datetime('now'), NULL, NULL)
         ON CONFLICT(school_id, term, grade_level) DO UPDATE SET
           is_locked = 1,
           locked_by_user_id = excluded.locked_by_user_id,
           locked_by_name = excluded.locked_by_name,
           lock_reason = excluded.lock_reason,
           locked_at = datetime('now'),
           unlocked_at = NULL`
      ).run(crypto.randomUUID(), auth.schoolId, cleanTerm, cleanLevel, auth.userId, auth.fullName, String(lock_reason).trim());
    } else {
      db.prepare(
        `UPDATE grade_locks SET is_locked = 0, unlocked_by_user_id = ?, unlocked_at = datetime('now')
         WHERE school_id = ? AND LOWER(term) = LOWER(?) AND LOWER(grade_level) = LOWER(?)`
      ).run(auth.userId, auth.schoolId, cleanTerm, cleanLevel);
    }

    writeAuditLog(
      auth.schoolId,
      auth,
      'examination_assessment',
      locked ? 'LOCK_TERM_GRADES' : 'UNLOCK_TERM_GRADES',
      'GradeLock',
      `${cleanTerm}:${cleanLevel}`,
      `${locked ? 'Locked' : 'Unlocked'} grades for ${cleanTerm} (${cleanLevel})`
    );

    const record = db
      .prepare('SELECT * FROM grade_locks WHERE school_id = ? AND LOWER(term) = LOWER(?) AND LOWER(grade_level) = LOWER(?)')
      .get(auth.schoolId, cleanTerm, cleanLevel);
    res.json(record || { term: cleanTerm, grade_level: cleanLevel, is_locked: 0 });
  });

  // Local Desktop Outbox Export (used by Electron syncWorker to push local offline mutations to Cloud)
  app.get('/api/sync/outbox', requireAuth, (req: AuthedSyncRequest, res: Response) => {
    const auth = req.auth!;
    const sinceSeq = Math.max(0, Number(req.query.since_seq || 0));
    const deviceId = String(req.query.device_id || 'desktop-local').trim();
    const limit = Math.min(200, Math.max(1, Number(req.query.limit || 100)));

    const logs = db
      .prepare(
        `SELECT seq, table_name, record_id, record_uuid, operation, version, changed_at
         FROM sync_change_log
         WHERE school_id = ? AND seq > ?
         ORDER BY seq ASC
         LIMIT ?`
      )
      .all(auth.schoolId, sinceSeq, limit) as Array<{
      seq: number;
      table_name: string;
      record_id: number;
      record_uuid: string;
      operation: 'INSERT' | 'UPDATE' | 'DELETE';
      version: number;
      changed_at: string;
    }>;

    const mutations = logs
      .filter((l) => SYNC_TABLE_SET.has(l.table_name as SyncTableName) && WRITABLE_COLUMNS_BY_TABLE[l.table_name as SyncTableName])
      .map((l) => {
        const allowCols = WRITABLE_COLUMNS_BY_TABLE[l.table_name as SyncTableName]!;
        let payload: Record<string, unknown> = {};
        if (l.operation !== 'DELETE') {
          const row = db
            .prepare(`SELECT * FROM ${l.table_name} WHERE id = ? AND school_id = ?`)
            .get(l.record_id, auth.schoolId) as Record<string, unknown> | undefined;
          if (row) {
            for (const col of allowCols) {
              if (col in row) payload[col] = row[col];
            }
          }
        }
        return {
          seq: l.seq,
          idempotency_key: `outbox-${deviceId}-${l.seq}`,
          table_name: l.table_name,
          record_uuid: l.record_uuid,
          operation: l.operation,
          base_version: Math.max(1, Number(l.version || 1)),
          payload,
        };
      });

    const maxSeq = logs.length > 0 ? logs[logs.length - 1].seq : sinceSeq;
    res.json({ since_seq: sinceSeq, next_seq: maxSeq, mutations });
  });

  // Apply Cloud-Pulled Deltas locally inside Desktop SQLite DB
  app.post('/api/sync/apply-remote', requireAuth, (req: AuthedSyncRequest, res: Response) => {
    const auth = req.auth!;
    const { device_id = 'desktop-local', changes = [], cursor = 0 } = req.body as {
      device_id?: string;
      cursor?: number;
      changes?: Array<{
        table_name: string;
        record_uuid: string;
        operation: 'INSERT' | 'UPDATE' | 'DELETE';
        version?: number;
        row?: Record<string, unknown> | null;
      }>;
    };
    const schoolId = auth.schoolId;
    let appliedCount = 0;

    const tx = db.transaction(() => {
      for (const ch of changes) {
        const table = String(ch.table_name || '') as SyncTableName;
        if (!SYNC_TABLE_SET.has(table) || !WRITABLE_COLUMNS_BY_TABLE[table]) continue;
        const allowCols = WRITABLE_COLUMNS_BY_TABLE[table]!;
        const recUuid = String(ch.record_uuid || '').trim();
        if (!recUuid) continue;

        const existing = db
          .prepare(`SELECT id, version FROM ${table} WHERE school_id = ? AND (uuid = ? OR ('${table}-' || id) = ?) LIMIT 1`)
          .get(schoolId, recUuid, recUuid) as { id: number; version: number } | undefined;

        if (ch.operation === 'DELETE') {
          if (existing) {
            db.prepare(`UPDATE ${table} SET deleted = 1, deleted_at = datetime('now'), version = ?, updated_at = datetime('now') WHERE id = ? AND school_id = ?`)
              .run(Number(ch.version || existing.version + 1), existing.id, schoolId);
            appliedCount += 1;
          }
          continue;
        }

        if (!ch.row || typeof ch.row !== 'object') continue;
        const filteredEntries = Object.entries(ch.row).filter(([k]) => allowCols.includes(k));
        if (filteredEntries.length === 0) continue;

        if (existing) {
          const setSql = filteredEntries.map(([c]) => `${c} = ?`).join(', ');
          const vals = filteredEntries.map(([, v]) => (typeof v === 'boolean' ? (v ? 1 : 0) : v));
          db.prepare(`UPDATE ${table} SET ${setSql}, version = ?, sync_status = 'synced', updated_at = datetime('now') WHERE id = ? AND school_id = ?`)
            .run(...vals, Number(ch.version || existing.version + 1), existing.id, schoolId);
          appliedCount += 1;
        } else {
          const cols = ['school_id', 'tenant_id', 'uuid', 'version', 'sync_status', 'updated_at', ...filteredEntries.map(([c]) => c)];
          const placeholders = ['?', '?', '?', '?', "'synced'", "datetime('now')", ...filteredEntries.map(() => '?')];
          const vals = [schoolId, Number(ch.row.tenant_id || 1), recUuid, Number(ch.version || 1), ...filteredEntries.map(([, v]) => (typeof v === 'boolean' ? (v ? 1 : 0) : v))];
          db.prepare(`INSERT OR IGNORE INTO ${table} (${cols.join(', ')}) VALUES (${placeholders.join(', ')})`).run(...vals);
          appliedCount += 1;
        }
      }

      if (device_id && cursor > 0) {
        db.prepare(
          `INSERT INTO sync_cursors (school_id, device_id, last_pulled_seq, last_pulled_at)
           VALUES (?, ?, ?, datetime('now'))
           ON CONFLICT(school_id, device_id) DO UPDATE SET last_pulled_seq = MAX(last_pulled_seq, excluded.last_pulled_seq), last_pulled_at = datetime('now')`
        ).run(schoolId, device_id, cursor);
      }
    });

    tx();
    res.json({ applied: appliedCount, cursor });
  });
}
