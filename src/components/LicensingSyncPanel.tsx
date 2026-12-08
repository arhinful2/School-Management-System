import React, { useCallback, useEffect, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Cloud,
  CreditCard,
  Download,
  KeyRound,
  Laptop,
  Lock,
  RefreshCw,
  ShieldCheck,
  Smartphone,
  Unlock,
} from 'lucide-react';
import { api } from '../api';
import type {
  GradeLockRecord,
  LicensingStatusResponse,
  PlanKey,
  School,
  SubscriptionPlanInfo,
  SyncConflictItem,
  SyncStatusResponse,
} from '../types';

interface LicensingSyncPanelProps {
  school: School;
  canEdit: boolean;
  canApproveGrades: boolean;
}

export function LicensingSyncPanel({ school, canEdit, canApproveGrades }: LicensingSyncPanelProps) {
  const [plans, setPlans] = useState<SubscriptionPlanInfo[]>([]);
  const [status, setStatus] = useState<LicensingStatusResponse | null>(null);
  const [syncStatus, setSyncStatus] = useState<SyncStatusResponse | null>(null);
  const [conflicts, setConflicts] = useState<SyncConflictItem[]>([]);
  const [gradeLocks, setGradeLocks] = useState<GradeLockRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [banner, setBanner] = useState<{ type: 'success' | 'error'; text: string } | null>(null);

  const [billingCycle, setBillingCycle] = useState<'monthly' | 'yearly'>('monthly');
  const [provider, setProvider] = useState<'paystack' | 'stripe'>('paystack');
  const [subscribingPlan, setSubscribingPlan] = useState<PlanKey | null>(null);
  const [issuedToken, setIssuedToken] = useState<string>('');
  const [deviceFp, setDeviceFp] = useState<string>('ANY_SCHOOL_DEVICE');
  const [verifyResult, setVerifyResult] = useState<string>('');
  const [lockTerm, setLockTerm] = useState<string>(school.current_term || 'Term 2');
  const [lockGradeLevel, setLockGradeLevel] = useState<string>('ALL');

  const loadAll = useCallback(async () => {
    setLoading(true);
    try {
      const [pl, st, sy, cf, gl] = await Promise.all([
        api.getLicensingPlans(),
        api.getLicensingStatus(),
        api.getSyncStatus(),
        api.getSyncConflicts('open').catch(() => []),
        api.getGradeLocks().catch(() => []),
      ]);
      setPlans(pl);
      setStatus(st);
      setSyncStatus(sy);
      setConflicts(cf);
      setGradeLocks(gl);
    } catch (err) {
      setBanner({ type: 'error', text: err instanceof Error ? err.message : 'Unable to load licensing telemetry.' });
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadAll();
  }, [loadAll]);

  const handleSubscribe = async (planKey: PlanKey) => {
    setSubscribingPlan(planKey);
    setBanner(null);
    try {
      const res = await api.subscribePlan({
        plan_key: planKey,
        billing_cycle: billingCycle,
        provider,
        simulate_immediate_paid: Boolean(school.is_demo),
      });
      if (res.checkout_url) {
        window.location.assign(res.checkout_url);
        return;
      }
      if (res.pending_confirmation && res.reference) {
        await api.verifySubscription(res.reference, true);
      }
      setBanner({ type: 'success', text: `Plan switched to ${planKey.toUpperCase()} (${billingCycle}).` });
      await loadAll();
    } catch (err) {
      setBanner({ type: 'error', text: err instanceof Error ? err.message : 'Subscription update failed.' });
    } finally {
      setSubscribingPlan(null);
    }
  };

  const handleIssueOfflineToken = async () => {
    setBanner(null);
    try {
      const res = await api.issueOfflineLicense({
        device_fingerprint: deviceFp || 'ANY_SCHOOL_DEVICE',
        valid_days: 30,
        offline_grace_days: 14,
      });
      setIssuedToken(res.token_string);
      setBanner({ type: 'success', text: `Issued Ed25519 offline token ${res.license_id}.` });
      await loadAll();
    } catch (err) {
      setBanner({ type: 'error', text: err instanceof Error ? err.message : 'Unable to issue offline token.' });
    }
  };

  const handleVerifyOfflineToken = async () => {
    const tokenToTest = issuedToken || String((status?.active_license as Record<string, unknown> | null)?.token_string || '');
    if (!tokenToTest) return;
    try {
      const res = await api.verifyOfflineLicense({
        token_string: tokenToTest,
        device_fingerprint: deviceFp || 'ANY_SCHOOL_DEVICE',
      });
      setVerifyResult(
        `${res.valid ? 'VALID' : 'INVALID'} · Mode: ${res.mode.toUpperCase()} · Signature: ${res.signatureValid ? 'Verified Ed25519' : 'Failed'} · ${res.reason}`
      );
    } catch (err) {
      setVerifyResult(err instanceof Error ? err.message : 'Verification failed.');
    }
  };

  const handleDownloadLicenseFile = () => {
    const tokenToSave = issuedToken || String((status?.active_license as Record<string, unknown> | null)?.token_string || '');
    if (!tokenToSave || !status) return;
    const bundle = JSON.stringify(
      {
        school_id: school.id,
        school_name: school.name,
        plan_key: status.plan_key,
        token: tokenToSave,
        public_key_pem: status.public_key_pem,
      },
      null,
      2
    );
    const blob = new Blob([bundle], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${school.slug || 'school'}-offline-license.lic.json`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleResolveConflict = async (id: number, decision: 'keep_server' | 'apply_client' | 'dismiss') => {
    try {
      await api.resolveSyncConflict(id, decision);
      setBanner({ type: 'success', text: `Resolved sync conflict #${id} (${decision.replace('_', ' ')}).` });
      await loadAll();
    } catch (err) {
      setBanner({ type: 'error', text: err instanceof Error ? err.message : 'Failed to resolve conflict.' });
    }
  };

  const handleToggleGradeLock = async (locked: boolean) => {
    try {
      await api.setTermGradeLock({
        term: lockTerm,
        grade_level: lockGradeLevel,
        locked,
        lock_reason: locked ? 'Terminal reports verified & locked by leadership' : 'Reopened for authorized mark correction',
      });
      setBanner({
        type: 'success',
        text: `${locked ? 'Locked' : 'Unlocked'} grades for ${lockTerm} (${lockGradeLevel}).`,
      });
      await loadAll();
    } catch (err) {
      setBanner({ type: 'error', text: err instanceof Error ? err.message : 'Unable to update grade lock.' });
    }
  };

  return (
    <div className="space-y-6">
      {banner && (
        <div
          className={`px-4 py-3 rounded-xl border text-xs font-medium flex items-center justify-between gap-3 ${
            banner.type === 'success'
              ? 'bg-emerald-50 border-emerald-200 text-emerald-900'
              : 'bg-red-50 border-red-200 text-red-900'
          }`}
        >
          <span>{banner.text}</span>
          <button type="button" onClick={() => setBanner(null)} className="text-xs underline">
            Dismiss
          </button>
        </div>
      )}

      {/* Top Commercial Telemetry Strip */}
      <div className="grid grid-cols-1 md:grid-cols-4 gap-4">
        <div className="bg-white border border-slate-200 rounded-xl p-4 shadow-2xs">
          <div className="flex items-center justify-between text-xs text-slate-500">
            <span>Active Subscription</span>
            <ShieldCheck className="w-4 h-4 text-[#047857]" />
          </div>
          <p className="mt-1.5 font-display text-lg font-bold text-slate-900">
            {status?.plan_name || 'Standard Offline Pro'}
          </p>
          <p className="mt-1 text-[11px] text-slate-500">
            Mode: <span className="font-semibold uppercase text-emerald-700">{status?.mode || 'full'}</span> · Grace:{' '}
            {status?.grace_days_remaining ?? 14}d
          </p>
        </div>

        <div className="bg-white border border-slate-200 rounded-xl p-4 shadow-2xs">
          <div className="flex items-center justify-between text-xs text-slate-500">
            <span>Student Capacity</span>
            <CreditCard className="w-4 h-4 text-sky-600" />
          </div>
          <p className="mt-1.5 font-display text-lg font-bold text-slate-900">
            {status?.current_students ?? 0} / {status && status.max_students > 90000 ? 'Unlimited' : status?.max_students ?? 1200}
          </p>
          <p className="mt-1 text-[11px] text-slate-500">
            Desktop Offline: {status?.offline_desktop_enabled ? 'Enabled (30d)' : 'Upgrade Required'}
          </p>
        </div>

        <div className="bg-white border border-slate-200 rounded-xl p-4 shadow-2xs">
          <div className="flex items-center justify-between text-xs text-slate-500">
            <span>Delta Sync Watermark</span>
            <Cloud className="w-4 h-4 text-indigo-600" />
          </div>
          <p className="mt-1.5 font-display text-lg font-bold text-slate-900 font-mono">
            Seq #{syncStatus?.latest_seq ?? 0}
          </p>
          <p className="mt-1 text-[11px] text-slate-500">
            Registered Devices: {syncStatus?.devices.length ?? 0} · Outbox: {syncStatus?.pending_outbox ?? 0}
          </p>
        </div>

        <div className="bg-white border border-slate-200 rounded-xl p-4 shadow-2xs">
          <div className="flex items-center justify-between text-xs text-slate-500">
            <span>Conflicts & Grade Locks</span>
            <Lock className="w-4 h-4 text-amber-600" />
          </div>
          <p className="mt-1.5 font-display text-lg font-bold text-slate-900">
            {conflicts.length} Open / {gradeLocks.filter((g) => g.is_locked === 1).length} Locked
          </p>
          <p className="mt-1 text-[11px] text-slate-500">Server-wins ledger safety active</p>
        </div>
      </div>

      {/* Commercial Subscription Plans (Paystack Primary + Stripe Fallback) */}
      <section className="bg-white border border-slate-200 rounded-xl p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 pb-3">
          <div>
            <h2 className="font-display text-base font-bold text-slate-900">
              Subscription Plans &amp; Multi-Channel Licensing
            </h2>
            <p className="text-xs text-slate-500">
              Paystack (GHS Mobile Money &amp; Cards) primary, Stripe (USD) fallback. Separate from school tuition Paystack keys.
            </p>
          </div>
          <div className="flex items-center gap-2">
            <select
              value={provider}
              onChange={(e) => setProvider(e.target.value as 'paystack' | 'stripe')}
              className="px-2.5 py-1.5 text-xs border border-slate-300 rounded-lg bg-white"
            >
              <option value="paystack">Paystack (GHS)</option>
              <option value="stripe">Stripe (USD)</option>
            </select>
            <select
              value={billingCycle}
              onChange={(e) => setBillingCycle(e.target.value as 'monthly' | 'yearly')}
              className="px-2.5 py-1.5 text-xs border border-slate-300 rounded-lg bg-white"
            >
              <option value="monthly">Monthly Billing</option>
              <option value="yearly">Yearly Billing (2 Months Free)</option>
            </select>
            <button
              type="button"
              onClick={loadAll}
              disabled={loading}
              className="px-2.5 py-1.5 text-xs border border-slate-300 rounded-lg hover:bg-slate-50 flex items-center gap-1"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
              Refresh
            </button>
            <button
              type="button"
              onClick={async () => {
                try {
                  const data = await api.exportFullData();
                  const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' });
                  const url = URL.createObjectURL(blob);
                  const a = document.createElement('a');
                  a.href = url;
                  a.download = `school-data-export-${new Date().toISOString().slice(0, 10)}.json`;
                  a.click();
                  URL.revokeObjectURL(url);
                  setBanner({ type: 'success', text: 'Full institutional data backup downloaded.' });
                } catch (e) {
                  setBanner({ type: 'error', text: e instanceof Error ? e.message : 'Unable to export backup' });
                }
              }}
              className="px-2.5 py-1.5 text-xs font-semibold text-[#047857] border border-emerald-300 bg-emerald-50 hover:bg-emerald-100 rounded-lg flex items-center gap-1"
            >
              <Download className="w-3.5 h-3.5" />
              Export Backup
            </button>
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-4 gap-4">
          {plans.map((p) => {
            const isCurrent = status?.plan_key === p.plan_key;
            const priceLabel =
              provider === 'stripe'
                ? `$${billingCycle === 'yearly' ? p.price_usd_monthly * 10 : p.price_usd_monthly}`
                : `GH₵ ${billingCycle === 'yearly' ? p.price_ghs_yearly : p.price_ghs_monthly}`;
            return (
              <div
                key={p.plan_key}
                className={`rounded-xl border p-4 flex flex-col justify-between gap-4 ${
                  isCurrent ? 'border-[#047857] bg-emerald-50/40 ring-1 ring-[#047857]/30' : 'border-slate-200 bg-white'
                }`}
              >
                <div className="space-y-2">
                  <div className="flex items-center justify-between">
                    <span className="font-display text-sm font-bold text-slate-900">{p.name}</span>
                    {isCurrent && (
                      <span className="text-[10px] font-bold uppercase px-2 py-0.5 rounded bg-emerald-100 text-emerald-800">
                        Active
                      </span>
                    )}
                  </div>
                  <p className="font-display text-xl font-bold text-slate-900">
                    {priceLabel}
                    <span className="text-xs font-normal text-slate-500">/{billingCycle === 'yearly' ? 'yr' : 'mo'}</span>
                  </p>
                  <p className="text-xs text-slate-600 leading-relaxed">{p.description}</p>
                  <ul className="space-y-1.5 pt-2 border-t border-slate-100">
                    {p.features.map((feat) => (
                      <li key={feat} className="text-[11px] text-slate-700 flex items-start gap-1.5">
                        <CheckCircle2 className="w-3.5 h-3.5 text-[#047857] shrink-0 mt-0.5" />
                        <span>{feat}</span>
                      </li>
                    ))}
                  </ul>
                </div>

                <button
                  type="button"
                  disabled={!canEdit || isCurrent || subscribingPlan === p.plan_key}
                  onClick={() => handleSubscribe(p.plan_key)}
                  className={`w-full py-2 px-3 rounded-lg text-xs font-semibold transition-colors ${
                    isCurrent
                      ? 'bg-emerald-100 text-emerald-800 cursor-default'
                      : 'bg-[#047857] hover:bg-[#065f46] text-white disabled:opacity-50'
                  }`}
                >
                  {isCurrent ? 'Current Plan' : subscribingPlan === p.plan_key ? 'Processing...' : `Activate ${p.name}`}
                </button>
              </div>
            );
          })}
        </div>
      </section>

      {/* Ed25519 Asymmetric Offline Desktop License & Packaging Info */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <section className="bg-white border border-slate-200 rounded-xl p-5 space-y-4">
          <div className="flex items-center gap-2 border-b border-slate-100 pb-3">
            <KeyRound className="w-4 h-4 text-[#047857]" />
            <div>
              <h3 className="font-display text-sm font-bold text-slate-900">
                Ed25519 Signed Offline Desktop License (30-Day Offline / 14-Day Grace)
              </h3>
              <p className="text-xs text-slate-500">
                Cryptographically signed certificate verified locally by the Windows Desktop app without internet access.
              </p>
            </div>
          </div>

          <div className="space-y-3">
            <div className="flex flex-wrap gap-2 items-end">
              <label className="flex-1 min-w-[200px] space-y-1">
                <span className="text-[11px] font-semibold text-slate-600">Target Desktop Fingerprint</span>
                <input
                  type="text"
                  value={deviceFp}
                  onChange={(e) => setDeviceFp(e.target.value)}
                  className="w-full px-3 py-1.5 text-xs font-mono border border-slate-300 rounded-lg"
                  placeholder="ANY_SCHOOL_DEVICE or HWID"
                />
              </label>
              <button
                type="button"
                disabled={!canEdit}
                onClick={handleIssueOfflineToken}
                className="px-3.5 py-2 text-xs font-semibold text-white bg-[#047857] hover:bg-[#065f46] rounded-lg disabled:opacity-50"
              >
                Issue Signed License
              </button>
              <button
                type="button"
                onClick={handleVerifyOfflineToken}
                className="px-3 py-2 text-xs font-semibold text-slate-700 border border-slate-300 hover:bg-slate-50 rounded-lg"
              >
                Verify Signature
              </button>
              <button
                type="button"
                onClick={handleDownloadLicenseFile}
                disabled={!issuedToken && !status?.active_license}
                className="px-3 py-2 text-xs font-semibold text-slate-700 border border-slate-300 hover:bg-slate-50 rounded-lg flex items-center gap-1 disabled:opacity-50"
              >
                <Download className="w-3.5 h-3.5" />
                Export .lic.json
              </button>
            </div>

            {(issuedToken || Boolean((status?.active_license as Record<string, unknown> | null)?.token_string)) && (
              <div className="space-y-1">
                <span className="text-[11px] font-semibold text-slate-600">Active Ed25519 Signed License Token</span>
                <textarea
                  readOnly
                  rows={3}
                  value={issuedToken || String((status?.active_license as Record<string, unknown> | null)?.token_string || '')}
                  className="w-full p-2.5 text-[11px] font-mono bg-slate-50 border border-slate-200 rounded-lg text-slate-700"
                />
              </div>
            )}

            {verifyResult && (
              <div className="p-2.5 rounded-lg bg-emerald-50 border border-emerald-200 text-[11px] font-mono text-emerald-900">
                {verifyResult}
              </div>
            )}
          </div>
        </section>

        {/* Grade Term Lock Protection & Desktop/Mobile Package Targets */}
        <section className="bg-white border border-slate-200 rounded-xl p-5 space-y-4">
          <div className="flex items-center gap-2 border-b border-slate-100 pb-3">
            <Lock className="w-4 h-4 text-amber-600" />
            <div>
              <h3 className="font-display text-sm font-bold text-slate-900">
                Published Terminal Report Grade Locks &amp; Client Apps
              </h3>
              <p className="text-xs text-slate-500">
                Prevent unauthorized post-publication grade changes across Web, Desktop Sync, and Mobile.
              </p>
            </div>
          </div>

          <div className="flex flex-wrap gap-2 items-end">
            <label className="space-y-1 flex-1 min-w-[120px]">
              <span className="text-[11px] font-semibold text-slate-600">Academic Term</span>
              <select
                value={lockTerm}
                onChange={(e) => setLockTerm(e.target.value)}
                className="w-full px-2.5 py-1.5 text-xs border border-slate-300 rounded-lg bg-white"
              >
                <option value="Term 1">Term 1</option>
                <option value="Term 2">Term 2</option>
                <option value="Term 3">Term 3</option>
              </select>
            </label>
            <label className="space-y-1 flex-1 min-w-[120px]">
              <span className="text-[11px] font-semibold text-slate-600">Class Scope</span>
              <input
                type="text"
                value={lockGradeLevel}
                onChange={(e) => setLockGradeLevel(e.target.value)}
                className="w-full px-2.5 py-1.5 text-xs border border-slate-300 rounded-lg"
                placeholder="ALL or Basic 4"
              />
            </label>
            <button
              type="button"
              disabled={!canApproveGrades}
              onClick={() => handleToggleGradeLock(true)}
              className="px-3 py-1.5 text-xs font-semibold text-white bg-amber-600 hover:bg-amber-700 rounded-lg flex items-center gap-1 disabled:opacity-50"
            >
              <Lock className="w-3.5 h-3.5" />
              Lock Term
            </button>
            <button
              type="button"
              disabled={!canApproveGrades}
              onClick={() => handleToggleGradeLock(false)}
              className="px-3 py-1.5 text-xs font-semibold text-slate-700 border border-slate-300 hover:bg-slate-50 rounded-lg flex items-center gap-1 disabled:opacity-50"
            >
              <Unlock className="w-3.5 h-3.5" />
              Unlock
            </button>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-2 border-t border-slate-100">
            <div className="p-3 rounded-lg bg-slate-50 border border-slate-200 space-y-1">
              <div className="flex items-center gap-1.5 text-xs font-bold text-slate-900">
                <Laptop className="w-4 h-4 text-[#047857]" />
                <span>Windows Desktop (.exe)</span>
              </div>
              <p className="text-[11px] text-slate-600">
                Electron + NSIS installer in <code className="font-mono">/desktop</code>. Launches directly to login, stores encrypted local data via DPAPI, works 30 days offline.
              </p>
            </div>
            <div className="p-3 rounded-lg bg-slate-50 border border-slate-200 space-y-1">
              <div className="flex items-center gap-1.5 text-xs font-bold text-slate-900">
                <Smartphone className="w-4 h-4 text-sky-600" />
                <span>Mobile Companion (.apk / .ipa)</span>
              </div>
              <p className="text-[11px] text-slate-600">
                React Native / Expo online HTTPS client in <code className="font-mono">/mobile</code> with rotating refresh tokens for attendance, grades, and tuition.
              </p>
            </div>
          </div>
        </section>
      </div>

      {/* Sync Conflict Audit & Resolution Table */}
      <section className="bg-white border border-slate-200 rounded-xl p-5 space-y-3">
        <div className="flex items-center justify-between border-b border-slate-100 pb-3">
          <div className="flex items-center gap-2">
            <AlertTriangle className="w-4 h-4 text-amber-600" />
            <div>
              <h3 className="font-display text-sm font-bold text-slate-900">
                Offline Sync Conflict Review Queue ({conflicts.length})
              </h3>
              <p className="text-xs text-slate-500">
                Protected grades and financial ledgers use Server-Wins on version mismatch; conflicts are preserved here for audit review.
              </p>
            </div>
          </div>
        </div>

        {conflicts.length === 0 ? (
          <p className="text-xs text-slate-500 py-4 text-center">
            No open sync conflicts. All offline desktop devices and cloud records are clean.
          </p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs border-collapse">
              <thead>
                <tr className="border-b border-slate-200 text-slate-500">
                  <th className="py-2 px-3">Table</th>
                  <th className="py-2 px-3">Device</th>
                  <th className="py-2 px-3">Policy</th>
                  <th className="py-2 px-3">Versions (Client / Server)</th>
                  <th className="py-2 px-3 text-right">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {conflicts.map((c) => (
                  <tr key={c.id} className="hover:bg-slate-50">
                    <td className="py-2 px-3 font-mono font-semibold">{c.table_name}</td>
                    <td className="py-2 px-3">{c.device_id}</td>
                    <td className="py-2 px-3">{c.resolution_policy}</td>
                    <td className="py-2 px-3 font-mono">
                      v{c.client_version} vs v{c.server_version}
                    </td>
                    <td className="py-2 px-3 text-right space-x-2">
                      <button
                        type="button"
                        onClick={() => handleResolveConflict(c.id, 'keep_server')}
                        className="px-2 py-1 rounded bg-slate-100 hover:bg-slate-200 text-slate-800 font-semibold"
                      >
                        Keep Server
                      </button>
                      <button
                        type="button"
                        onClick={() => handleResolveConflict(c.id, 'apply_client')}
                        className="px-2 py-1 rounded bg-emerald-600 hover:bg-emerald-700 text-white font-semibold"
                      >
                        Apply Client
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
}
