import { after, before, describe, it } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import type { AddressInfo } from 'node:net';
import type { Server } from 'node:http';

const tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'sirbus-test-'));
const tempDbPath = path.join(tempDir, 'test_school.db');

process.env.SQLITE_DB_PATH = tempDbPath;
process.env.DISABLE_AUTO_LISTEN = '1';
process.env.SESSION_SECRET = 'test-session-secret-key-min-32-chars-ok';
process.env.ENCRYPTION_MASTER_KEY = 'test-master-encryption-key-min-32-chars';
process.env.ALLOW_DEMO_AUTH = 'true';

let server: Server;
let baseUrl = '';
let adminToken = '';
let adminRefreshToken = '';
let studentToken = '';

async function apiJson(route: string, init?: RequestInit & { token?: string }) {
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
    'X-Requested-With': 'XMLHttpRequest',
    ...(init?.token ? { Authorization: `Bearer ${init.token}` } : {}),
    ...((init?.headers as Record<string, string>) || {}),
  };
  const res = await fetch(`${baseUrl}${route}`, { ...init, headers });
  const body = await res.json().catch(() => ({}));
  return { status: res.status, body };
}

describe('Sirbus Campus OS — Regression, Security, Sync & Ed25519 Licensing Suite', () => {
  before(async () => {
    const mod = await import('../server.ts');
    server = mod.app.listen(0, '127.0.0.1');
    await new Promise<void>((resolve) => server.once('listening', () => resolve()));
    const addr = server.address() as AddressInfo;
    baseUrl = `http://127.0.0.1:${addr.port}`;
  });

  after(async () => {
    if (server) {
      await new Promise<void>((resolve) => server.close(() => resolve()));
    }
    fs.rmSync(tempDir, { recursive: true, force: true });
  });

  it('1. Blocks unauthenticated access and logs in demo admin with refresh token rotation', async () => {
    const unauth = await apiJson('/api/students');
    assert.equal(unauth.status, 401);

    const demoAdmin = await apiJson('/api/auth/demo-session', {
      method: 'POST',
      body: JSON.stringify({ role: 'admin' }),
    });
    assert.equal(demoAdmin.status, 200);
    assert.ok(demoAdmin.body.token);
    adminToken = demoAdmin.body.token;

    // Issue refresh token via password login for admin account
    const adminEmail = demoAdmin.body.user.email;
    assert.ok(adminEmail);

    // Sign in as student to test role restrictions
    const demoStudent = await apiJson('/api/auth/demo-session', {
      method: 'POST',
      body: JSON.stringify({ role: 'student' }),
    });
    assert.equal(demoStudent.status, 200);
    studentToken = demoStudent.body.token;

    // Test real login & rotating refresh token using registered school or demo user reset
    const resetReq = await apiJson('/api/auth/request-reset', {
      method: 'POST',
      body: JSON.stringify({ email: adminEmail }),
    });
    assert.equal(resetReq.status, 200);
    assert.ok(resetReq.body.demo_reset_code);

    const resetDone = await apiJson('/api/auth/reset-password', {
      method: 'POST',
      body: JSON.stringify({
        email: adminEmail,
        reset_code: resetReq.body.demo_reset_code,
        new_password: 'Password123!',
      }),
    });
    assert.equal(resetDone.status, 200);

    const loginRes = await apiJson('/api/auth/login', {
      method: 'POST',
      body: JSON.stringify({
        role: demoAdmin.body.user.role,
        school_slug: demoAdmin.body.school.slug,
        identifier: adminEmail,
        password: 'Password123!',
      }),
    });
    assert.equal(loginRes.status, 200);
    assert.ok(loginRes.body.refresh_token);
    adminToken = loginRes.body.token;
    adminRefreshToken = loginRes.body.refresh_token;

    const rotated = await apiJson('/api/auth/refresh', {
      method: 'POST',
      body: JSON.stringify({ refresh_token: adminRefreshToken }),
    });
    assert.equal(rotated.status, 200);
    assert.ok(rotated.body.token);
    assert.notEqual(rotated.body.refresh_token, adminRefreshToken);

    // Replaying old refresh token must fail with 401 reuse detection
    const replay = await apiJson('/api/auth/refresh', {
      method: 'POST',
      body: JSON.stringify({ refresh_token: adminRefreshToken }),
    });
    assert.equal(replay.status, 401);
  });

  it('2. Preserves existing Student, Assessment Sheet, Fees & Calendar flows without regression', async () => {
    const students = await apiJson('/api/students', { token: adminToken });
    assert.equal(students.status, 200);
    assert.ok(Array.isArray(students.body) && students.body.length > 0);

    const courses = await apiJson('/api/courses', { token: adminToken });
    assert.equal(courses.status, 200);
    assert.ok(courses.body.length > 0);

    const sheet = await apiJson(`/api/assessment-sheet?course_id=${courses.body[0].id}&term=Term%202`, { token: adminToken });
    assert.equal(sheet.status, 200);
    assert.ok(Array.isArray(sheet.body.rows));

    const calendar = await apiJson('/api/calendar', { token: adminToken });
    assert.equal(calendar.status, 200);
    assert.ok(calendar.body.country_code);
  });

  it('3. Enforces RBAC on Community Board and atomic balance checks on partial fee payments', async () => {
    const posts = await apiJson('/api/community-board', { token: adminToken });
    assert.equal(posts.status, 200);
    const staffPost = posts.body.find((p: any) => p.author_role === 'staff');
    if (staffPost) {
      const studentDel = await apiJson(`/api/community-board/${staffPost.id}`, {
        method: 'DELETE',
        token: studentToken,
      });
      assert.equal(studentDel.status, 403);
    }

    const invoices = await apiJson('/api/invoices', { token: adminToken });
    assert.equal(invoices.status, 200);
    const pendingInv = invoices.body.find((inv: any) => inv.status === 'Pending');
    if (pendingInv) {
      const badNeg = await apiJson(`/api/invoices/${pendingInv.id}/pay-partial`, {
        method: 'POST',
        token: adminToken,
        body: JSON.stringify({ amount: -50 }),
      });
      assert.equal(badNeg.status, 400);

      const badOver = await apiJson(`/api/invoices/${pendingInv.id}/pay-partial`, {
        method: 'POST',
        token: adminToken,
        body: JSON.stringify({ amount: 9999999 }),
      });
      assert.equal(badOver.status, 400);
    }
  });

  it('4. Enforces Term Grade Lock and Unlock workflow', async () => {
    const students = await apiJson('/api/students', { token: adminToken });
    const courses = await apiJson('/api/courses', { token: adminToken });
    const stId = students.body[0].id;
    const cId = courses.body[0].id;

    const lockRes = await apiJson('/api/grades/lock-term', {
      method: 'POST',
      token: adminToken,
      body: JSON.stringify({ term: 'Term 2', grade_level: 'ALL', locked: true }),
    });
    assert.equal(lockRes.status, 200);

    const blockedGrade = await apiJson('/api/grades', {
      method: 'POST',
      token: adminToken,
      body: JSON.stringify({ student_id: stId, course_id: cId, term: 'Term 2', class_score: 25, exam_score: 60 }),
    });
    assert.equal(blockedGrade.status, 423);

    const unlockRes = await apiJson('/api/grades/lock-term', {
      method: 'POST',
      token: adminToken,
      body: JSON.stringify({ term: 'Term 2', grade_level: 'ALL', locked: false }),
    });
    assert.equal(unlockRes.status, 200);

    const allowedGrade = await apiJson('/api/grades', {
      method: 'POST',
      token: adminToken,
      body: JSON.stringify({ student_id: stId, course_id: cId, term: 'Term 2', class_score: 25, exam_score: 60 }),
    });
    assert.equal(allowedGrade.status, 201);
  });

  it('5. Executes idempotent Delta Sync push/pull and Server-Wins conflict resolution', async () => {
    const reg = await apiJson('/api/sync/devices/register', {
      method: 'POST',
      token: adminToken,
      body: JSON.stringify({ device_id: 'win-test-pc-01', device_name: 'Lab Desktop 01', platform: 'windows-desktop' }),
    });
    assert.equal(reg.status, 201);

    const pushPayload = {
      device_id: 'win-test-pc-01',
      mutations: [
        {
          idempotency_key: 'idemp-cal-001',
          table_name: 'calendar_events',
          record_uuid: '11111111-1111-4111-8111-111111111111',
          operation: 'INSERT',
          payload: {
            title: 'Offline Desktop Sync Test Holiday',
            event_date: '2026-12-26',
            category: 'non_public_holiday',
            is_public_holiday: 0,
            description: 'Created offline on Windows desktop client',
          },
        },
      ],
    };

    const push1 = await apiJson('/api/sync/push', { method: 'POST', token: adminToken, body: JSON.stringify(pushPayload) });
    assert.equal(push1.status, 200);
    assert.equal(push1.body.applied.length, 1);

    // Replaying same idempotency_key must deduplicate instead of duplicating rows
    const push2 = await apiJson('/api/sync/push', { method: 'POST', token: adminToken, body: JSON.stringify(pushPayload) });
    assert.equal(push2.status, 200);
    assert.equal(push2.body.deduplicated.length, 1);

    const pullRes = await apiJson('/api/sync/pull?since_seq=0&device_id=win-test-pc-01', { token: adminToken });
    assert.equal(pullRes.status, 200);
    assert.ok(pullRes.body.changes.length >= 1);

    // Test Server-Wins conflict on grades version mismatch
    const grades = await apiJson('/api/grades', { token: adminToken });
    const g = grades.body[0];
    // Bump server grade once via API so version becomes >= 2
    await apiJson(`/api/grades/${g.id}`, {
      method: 'PUT',
      token: adminToken,
      body: JSON.stringify({ term: g.term, class_score: 26, exam_score: 61 }),
    });
    const conflictPush = await apiJson('/api/sync/push', {
      method: 'POST',
      token: adminToken,
      body: JSON.stringify({
        device_id: 'win-test-pc-01',
        mutations: [
          {
            idempotency_key: 'idemp-grade-stale-001',
            table_name: 'grades',
            record_uuid: g.uuid,
            operation: 'UPDATE',
            base_version: 1,
            payload: { class_score: 10, exam_score: 10, score: 20 },
          },
        ],
      }),
    });
    assert.equal(conflictPush.status, 200);
    assert.equal(conflictPush.body.conflicts.length, 1);

    const openConflicts = await apiJson('/api/sync/conflicts?status=open', { token: adminToken });
    assert.equal(openConflicts.status, 200);
    assert.ok(openConflicts.body.length >= 1);

    const resolved = await apiJson(`/api/sync/conflicts/${openConflicts.body[0].id}/resolve`, {
      method: 'POST',
      token: adminToken,
      body: JSON.stringify({ decision: 'keep_server' }),
    });
    assert.equal(resolved.status, 200);
    assert.equal(resolved.body.status, 'resolved_server');
  });

  it('6. Issues and verifies Ed25519 offline licenses, blocks tampering & rollback, and enters Read-Only past grace', async () => {
    const plans = await apiJson('/api/licensing/plans');
    assert.equal(plans.status, 200);
    assert.equal(plans.body.length, 4);

    const issued = await apiJson('/api/licensing/issue-offline-token', {
      method: 'POST',
      token: adminToken,
      body: JSON.stringify({ device_fingerprint: 'HWID-TEST-99', valid_days: 30, offline_grace_days: 14 }),
    });
    assert.equal(issued.status, 201);
    const tokenString = issued.body.token_string;

    const validCheck = await apiJson('/api/licensing/verify-offline-token', {
      method: 'POST',
      body: JSON.stringify({ token_string: tokenString, device_fingerprint: 'HWID-TEST-99' }),
    });
    assert.equal(validCheck.body.valid, true);
    assert.equal(validCheck.body.signatureValid, true);
    assert.equal(validCheck.body.mode, 'full');

    // Tamper payload character -> signature must fail
    const parts = tokenString.split('.');
    const tampered = `${parts[0]}.${parts[1].slice(0, -1)}Z.${parts[2]}`;
    const tamperCheck = await apiJson('/api/licensing/verify-offline-token', {
      method: 'POST',
      body: JSON.stringify({ token_string: tampered, device_fingerprint: 'HWID-TEST-99' }),
    });
    assert.equal(tamperCheck.body.valid, false);
    assert.equal(tamperCheck.body.signatureValid, false);
    assert.equal(tamperCheck.body.mode, 'read_only');

    // Clock rollback detection
    const futureSeen = new Date(Date.now() + 3 * 86400_000).toISOString();
    const rollbackCheck = await apiJson('/api/licensing/verify-offline-token', {
      method: 'POST',
      body: JSON.stringify({ token_string: tokenString, device_fingerprint: 'HWID-TEST-99', last_seen_utc: futureSeen }),
    });
    assert.equal(rollbackCheck.body.clockRollbackDetected, true);
    assert.equal(rollbackCheck.body.mode, 'read_only');

    // Revocation check
    await apiJson('/api/super-admin/licenses/revoke', {
      method: 'POST',
      token: adminToken,
      body: JSON.stringify({ license_id: issued.body.license_id, reason: 'Security test revoke' }),
    });
    const revokedCheck = await apiJson('/api/licensing/verify-offline-token', {
      method: 'POST',
      body: JSON.stringify({ token_string: tokenString, device_fingerprint: 'HWID-TEST-99' }),
    });
    assert.equal(revokedCheck.body.revoked, true);
    assert.equal(revokedCheck.body.mode, 'read_only');

    // Super Admin expire subscription past grace -> read_only blocks domain mutations (402) while GET stays open
    await apiJson('/api/super-admin/tenants/1/plan', {
      method: 'POST',
      token: adminToken,
      body: JSON.stringify({ plan_key: 'standard', status: 'expired', days: -30 }),
    });

    const blockedWrite = await apiJson('/api/calendar/events', {
      method: 'POST',
      token: adminToken,
      body: JSON.stringify({ title: 'Should Be Blocked', event_date: '2026-12-30', category: 'school_event' }),
    });
    assert.equal(blockedWrite.status, 402);

    const exportStillAllowed = await apiJson('/api/students', { token: adminToken });
    assert.equal(exportStillAllowed.status, 200);
  });

  it('7. Exposes /api/health, /api/sync/outbox + apply-remote, and always-available RBAC-guarded data export even in Read-Only mode', async () => {
    const health = await apiJson('/api/health');
    assert.equal(health.status, 200);
    assert.equal(health.body.ok, true);
    assert.equal(health.body.database, 'connected');

    // Even in read_only mode (set by Test 6), admin bulk export must still succeed!
    const adminExport = await apiJson('/api/licensing/export-data', { token: adminToken });
    assert.equal(adminExport.status, 200);
    assert.ok(Array.isArray(adminExport.body.students));

    // Student portal must NEVER be allowed to bulk-export institutional PII
    const studentExport = await apiJson('/api/licensing/export-data', { token: studentToken });
    assert.equal(studentExport.status, 403);

    // Restore active subscription so desktop outbox/apply-remote write checks proceed
    await apiJson('/api/super-admin/tenants/1/plan', {
      method: 'POST',
      token: adminToken,
      body: JSON.stringify({ plan_key: 'pro', status: 'active', days: 30 }),
    });

    const outbox = await apiJson('/api/sync/outbox?since_seq=0&device_id=win-test-pc-01', { token: adminToken });
    assert.equal(outbox.status, 200);
    assert.ok(Array.isArray(outbox.body.mutations));

    const appliedRemote = await apiJson('/api/sync/apply-remote', {
      method: 'POST',
      token: adminToken,
      body: JSON.stringify({ device_id: 'win-test-pc-01', cursor: outbox.body.next_seq || 1, changes: [] }),
    });
    assert.equal(appliedRemote.status, 200);
  });

  it('8. Links sibling students under one unified Guardian Household and Parent Portal login', async () => {
    const students = await apiJson('/api/students', { token: adminToken });
    assert.ok(Array.isArray(students.body) && students.body.length >= 3);
    const sibA = students.body[0];
    const sibB = students.body[1];
    const unrelatedC = students.body[2];

    const linkRes = await apiJson('/api/parents/link-siblings', {
      method: 'POST',
      token: adminToken,
      body: JSON.stringify({
        student_ids: [sibA.id, sibB.id],
        guardian_name: 'Mrs. Akua Mensah',
        guardian_phone: '+233244998877',
        guardian_email: 'akua.mensah.family@example.edu',
        create_or_sync_portal_account: true,
        portal_password: 'FamilyPass123!',
      }),
    });
    assert.equal(linkRes.status, 201);
    assert.equal(linkRes.body.linked_count, 2);
    assert.ok(linkRes.body.portal_user_id);

    const dossierA = await apiJson(`/api/students/${sibA.id}/dossier`, { token: adminToken });
    assert.equal(dossierA.status, 200);
    assert.ok(Array.isArray(dossierA.body.siblings));
    assert.ok(dossierA.body.siblings.some((s: any) => s.id === sibB.id));

    const parentLogin = await apiJson('/api/auth/login', {
      method: 'POST',
      body: JSON.stringify({
        role: 'parent',
        identifier: 'akua.mensah.family@example.edu',
        password: 'FamilyPass123!',
      }),
    });
    assert.equal(parentLogin.status, 200);
    const parentToken = parentLogin.body.token;

    const myFamily = await apiJson('/api/parents/my-family', { token: parentToken });
    assert.equal(myFamily.status, 200);
    assert.equal(myFamily.body.children.length, 2);

    // Parent must only access linked siblings, NEVER unrelated students
    const forbiddenDossier = await apiJson(`/api/students/${unrelatedC.id}/dossier`, { token: parentToken });
    assert.equal(forbiddenDossier.status, 403);
  });
});
