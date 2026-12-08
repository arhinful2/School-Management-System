import fs from 'fs';
import path from 'path';

export interface SyncWorkerOptions {
  localApiBase: string;
  cloudApiBase: string;
  dataDir: string;
  intervalMs?: number;
}

interface CursorState {
  last_pulled_seq: number;
  last_pushed_seq: number;
  device_id: string;
  cloud_token?: string;
  local_token?: string;
  last_sync_utc?: string;
  consecutive_failures?: number;
}

export function startOfflineDesktopSyncWorker(opts: SyncWorkerOptions) {
  const cursorFile = path.join(opts.dataDir, 'sync-cursor.json');
  const readCursor = (): CursorState => {
    try {
      return JSON.parse(fs.readFileSync(cursorFile, 'utf8')) as CursorState;
    } catch {
      return {
        last_pulled_seq: 0,
        last_pushed_seq: 0,
        device_id: `win-${process.env.COMPUTERNAME || 'desktop'}`,
        consecutive_failures: 0,
      };
    }
  };
  const writeCursor = (state: CursorState) => {
    fs.writeFileSync(cursorFile, JSON.stringify(state, null, 2));
  };

  let inFlight = false;
  let timerHandle: NodeJS.Timeout | null = null;
  let stopped = false;

  const scheduleNext = (failures: number) => {
    if (stopped) return;
    const baseMs = opts.intervalMs || 60_000;
    const expMs = Math.min(300_000, baseMs * Math.pow(2, Math.min(4, failures)));
    const jitter = Math.floor(Math.random() * 4000);
    if (timerHandle) clearTimeout(timerHandle);
    timerHandle = setTimeout(() => {
      void runSyncCycle();
    }, expMs + jitter);
  };

  const setSessionTokens = (tokens: { cloud_token?: string; local_token?: string; device_id?: string }) => {
    const prev = readCursor();
    writeCursor({
      ...prev,
      cloud_token: tokens.cloud_token ?? prev.cloud_token,
      local_token: tokens.local_token ?? prev.local_token,
      device_id: tokens.device_id ?? prev.device_id,
    });
  };

  const runSyncCycle = async () => {
    if (inFlight) return { skipped: true };
    const state = readCursor();
    if (!state.cloud_token) {
      scheduleNext(0);
      return { skipped: true, reason: 'Awaiting initial online sign-in token' };
    }
    inFlight = true;
    try {
      let nextPushedSeq = state.last_pushed_seq || 0;
      let pushedCount = 0;

      // 1. Export pending local outbox changes and push to Cloud Backend
      const localToken = state.local_token || state.cloud_token;
      const outboxRes = await fetch(
        `${opts.localApiBase}/api/sync/outbox?since_seq=${nextPushedSeq}&device_id=${encodeURIComponent(state.device_id)}`,
        {
          headers: { Authorization: `Bearer ${localToken}`, 'X-Requested-With': 'XMLHttpRequest' },
        }
      );
      if (outboxRes.ok) {
        const outboxData = (await outboxRes.json()) as {
          next_seq: number;
          mutations: Array<Record<string, unknown>>;
        };
        if (Array.isArray(outboxData.mutations) && outboxData.mutations.length > 0) {
          const pushRes = await fetch(`${opts.cloudApiBase}/api/sync/push`, {
            method: 'POST',
            headers: {
              'Content-Type': 'application/json',
              Authorization: `Bearer ${state.cloud_token}`,
              'X-Requested-With': 'XMLHttpRequest',
            },
            body: JSON.stringify({
              device_id: state.device_id,
              mutations: outboxData.mutations,
            }),
          });
          if (!pushRes.ok) throw new Error(`Cloud push HTTP ${pushRes.status}`);
          pushedCount = outboxData.mutations.length;
        }
        nextPushedSeq = outboxData.next_seq ?? nextPushedSeq;
      }

      // 2. Pull pending delta changes from Cloud Backend since watermark
      const pullUrl = `${opts.cloudApiBase}/api/sync/pull?since_seq=${state.last_pulled_seq}&device_id=${encodeURIComponent(state.device_id)}`;
      const pullRes = await fetch(pullUrl, {
        headers: { Authorization: `Bearer ${state.cloud_token}`, 'X-Requested-With': 'XMLHttpRequest' },
      });
      if (!pullRes.ok) throw new Error(`Cloud pull HTTP ${pullRes.status}`);
      const pullData = (await pullRes.json()) as { cursor: number; count: number; changes: Array<Record<string, unknown>> };

      // 3. Apply cloud changes cleanly into local SQLite database
      if (Array.isArray(pullData.changes) && pullData.changes.length > 0) {
        await fetch(`${opts.localApiBase}/api/sync/apply-remote`, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${localToken}`,
            'X-Requested-With': 'XMLHttpRequest',
          },
          body: JSON.stringify({
            device_id: state.device_id,
            cursor: pullData.cursor,
            changes: pullData.changes,
          }),
        });
      }

      writeCursor({
        ...state,
        last_pushed_seq: nextPushedSeq,
        last_pulled_seq: pullData.cursor ?? state.last_pulled_seq,
        last_sync_utc: new Date().toISOString(),
        consecutive_failures: 0,
      });
      scheduleNext(0);
      return { ok: true, pushed: pushedCount, pulled: pullData.count, cursor: pullData.cursor };
    } catch (err) {
      const nextFailures = (state.consecutive_failures || 0) + 1;
      writeCursor({ ...state, consecutive_failures: nextFailures });
      scheduleNext(nextFailures);
      return { ok: false, offline: true, backoffFailures: nextFailures, error: err instanceof Error ? err.message : 'Offline' };
    } finally {
      inFlight = false;
    }
  };

  scheduleNext(0);

  return {
    runSyncCycle,
    setSessionTokens,
    stop: () => {
      stopped = true;
      if (timerHandle) clearTimeout(timerHandle);
    },
  };
}
