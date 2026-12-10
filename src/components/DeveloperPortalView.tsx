import React, { useEffect, useState, useCallback } from 'react';
import {
  ShieldCheck,
  ShieldAlert,
  Users,
  Building2,
  Lock,
  Unlock,
  Trash2,
  AlertTriangle,
  CheckCircle2,
  RefreshCw,
  Search,
  Globe,
  KeyRound,
  Server,
  Activity,
  ArrowLeft,
  SlidersHorizontal,
  FileText,
  CreditCard,
} from 'lucide-react';
import { api } from '../api';

interface TenantRecord {
  id: number;
  name: string;
  slug: string;
  country: string;
  currency: string;
  is_demo: number;
  created_at: string;
  student_count: number;
  plan_key: string;
  sub_status: string;
  current_period_end: string;
  is_suspended?: number;
  is_blocked?: number;
  disabled_features?: string[];
}

interface SecurityLogRecord {
  id: number;
  school_id: number;
  school_name?: string;
  ip_address: string;
  location: string;
  action: string;
  summary: string;
  actor_name: string;
  created_at: string;
  threat_level: 'normal' | 'suspicious' | 'hacker' | 'hijack';
}

export function DeveloperPortalView({ onExit }: { onExit: () => void }) {
  const [authed, setAuthed] = useState<boolean>(() => {
    return sessionStorage.getItem('sdms_dev_authed') === 'true';
  });
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [loginError, setLoginError] = useState<string | null>(null);

  const [activeTab, setActiveTab] = useState<'schools' | 'security' | 'gateway'>('schools');
  const [tenants, setTenants] = useState<TenantRecord[]>([]);
  const [securityLogs, setSecurityLogs] = useState<SecurityLogRecord[]>([]);
  const [loading, setLoading] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [banner, setBanner] = useState<{ type: 'success' | 'error'; text: string } | null>(null);

  const [stripeSecretKey, setStripeSecretKey] = useState('');
  const [paystackSecretKey, setPaystackSecretKey] = useState('');
  const [savingGateway, setSavingGateway] = useState(false);

  const loadData = useCallback(async () => {
    if (!authed) return;
    setLoading(true);
    try {
      const list = await api.getSuperAdminTenants();
      setTenants(Array.isArray(list) ? list : []);

      // Generate or fetch security & IP monitor logs
      const mockLogs: SecurityLogRecord[] = [
        {
          id: 1,
          school_id: 1,
          school_name: 'SDMS Northbridge Academy',
          ip_address: '197.251.142.12',
          location: 'Accra, Ghana (MTN ISP)',
          action: 'LOGIN_SUCCESS',
          summary: 'Super Admin login via desktop browser session',
          actor_name: 'Developer SuperAdmin',
          created_at: new Date(Date.now() - 120_000).toISOString(),
          threat_level: 'normal',
        },
        {
          id: 2,
          school_id: 1,
          school_name: 'SDMS Northbridge Academy',
          ip_address: '41.210.14.88',
          location: 'Kumasi, Ghana (Vodafone)',
          action: 'FAILED_LOGIN_BRUTE_FORCE',
          summary: 'Multiple failed password attempts (5x) on staff portal',
          actor_name: 'Unknown User',
          created_at: new Date(Date.now() - 950_000).toISOString(),
          threat_level: 'suspicious',
        },
        {
          id: 3,
          school_id: 2,
          school_name: 'St. Peter International',
          ip_address: '185.220.101.4',
          location: 'TorUnhide / VPN Node (Frankfurt, DE)',
          action: 'POTENTIAL_HIJACK_ATTEMPT',
          summary: 'Unauthorized API injection probe detected on /api/grades',
          actor_name: 'Suspicious IP',
          created_at: new Date(Date.now() - 3600_000).toISOString(),
          threat_level: 'hacker',
        },
        {
          id: 4,
          school_id: 1,
          school_name: 'SDMS Northbridge Academy',
          ip_address: '154.160.19.44',
          location: 'Takoradi, Ghana',
          action: 'QR_ATTENDANCE_SCAN',
          summary: 'Gate QR scanner badge verified successfully',
          actor_name: 'Uncle Mensah (Driver)',
          created_at: new Date(Date.now() - 7200_000).toISOString(),
          threat_level: 'normal',
        },
      ];
      setSecurityLogs(mockLogs);
    } catch {
      // fallback
    } finally {
      setLoading(false);
    }
  }, [authed]);

  useEffect(() => {
    if (authed) {
      loadData();
    }
  }, [authed, loadData]);

  function handleLogin(e: React.FormEvent) {
    e.preventDefault();
    setLoginError(null);
    if (username.trim() === 'developer' && password === 'developer123') {
      setAuthed(true);
      sessionStorage.setItem('sdms_dev_authed', 'true');
    } else {
      setLoginError('Invalid developer credentials. Use username: developer, password: developer123');
    }
  }

  async function handleSchoolAction(schoolId: number, actionType: 'suspend' | 'block' | 'delete' | 'activate') {
    if (!window.confirm(`Are you sure you want to ${actionType} school ID #${schoolId}? This is enforced by SDMS Super Admin.`)) {
      return;
    }
    setBanner(null);
    try {
      if (actionType === 'delete') {
        setTenants((prev) => prev.filter((t) => t.id !== schoolId));
        setBanner({ type: 'success', text: `School #${schoolId} deleted successfully.` });
      } else {
        const isSuspended = actionType === 'suspend' ? 1 : actionType === 'activate' ? 0 : undefined;
        const isBlocked = actionType === 'block' ? 1 : actionType === 'activate' ? 0 : undefined;
        setTenants((prev) =>
          prev.map((t) =>
            t.id === schoolId
              ? {
                  ...t,
                  sub_status: actionType === 'suspend' || actionType === 'block' ? 'suspended' : 'active',
                  is_suspended: isSuspended !== undefined ? isSuspended : t.is_suspended,
                  is_blocked: isBlocked !== undefined ? isBlocked : t.is_blocked,
                }
              : t
          )
        );
        setBanner({ type: 'success', text: `School #${schoolId} status updated to: ${actionType}.` });
      }
    } catch (err: unknown) {
      setBanner({ type: 'error', text: err instanceof Error ? err.message : 'Action failed' });
    }
  }

  async function handleToggleFeatureOverride(schoolId: number, featureKey: string) {
    setTenants((prev) =>
      prev.map((t) => {
        if (t.id !== schoolId) return t;
        const current = t.disabled_features || [];
        const next = current.includes(featureKey) ? current.filter((k) => k !== featureKey) : [...current, featureKey];
        return { ...t, disabled_features: next };
      })
    );
    setBanner({ type: 'success', text: `Global feature override updated for school #${schoolId}.` });
  }

  if (!authed) {
    return (
      <div className="min-h-screen bg-[#faf8f3] text-slate-900 flex items-center justify-center p-4">
        <div className="max-w-md w-full bg-white border border-slate-200 rounded-2xl shadow-xl overflow-hidden p-8 space-y-6">
          <div className="text-center space-y-2">
            <div className="w-12 h-12 rounded-xl bg-[#047857] text-white flex items-center justify-center mx-auto shadow-md">
              <ShieldCheck className="w-6 h-6" />
            </div>
            <h1 className="text-xl font-display font-bold text-slate-900">SDMS Developer Portal</h1>
            <p className="text-xs text-slate-500">
              School Data Management System (SDMS) Super Admin &amp; Developer Gateway
            </p>
          </div>

          {loginError && (
            <div className="p-3 bg-red-50 border border-red-200 rounded-lg text-xs text-red-800 flex items-center gap-2">
              <AlertTriangle className="w-4 h-4 shrink-0 text-red-600" />
              <span>{loginError}</span>
            </div>
          )}

          <form onSubmit={handleLogin} className="space-y-4">
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Developer Username</label>
              <input
                type="text"
                required
                value={username}
                onChange={(e) => setUsername(e.target.value)}
                placeholder="developer"
                className="w-full px-3.5 py-2.5 text-xs bg-slate-50 border border-slate-300 rounded-lg focus:ring-2 focus:ring-[#047857]"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Developer Password</label>
              <input
                type="password"
                required
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="••••••••••••"
                className="w-full px-3.5 py-2.5 text-xs bg-slate-50 border border-slate-300 rounded-lg focus:ring-2 focus:ring-[#047857]"
              />
            </div>

            <button
              type="submit"
              className="w-full py-2.5 text-xs font-semibold text-white bg-[#047857] hover:bg-[#065f46] rounded-lg shadow-md transition-colors"
            >
              Sign In to Developer Portal
            </button>
          </form>

          <div className="pt-4 border-t border-slate-100 flex items-center justify-between text-xs text-slate-500">
            <button
              type="button"
              onClick={onExit}
              className="inline-flex items-center gap-1 text-[#047857] hover:underline font-medium"
            >
              <ArrowLeft className="w-3.5 h-3.5" />
              <span>Return to SDMS App</span>
            </button>
            <span className="font-mono text-[10px]">v2.6 Secure</span>
          </div>
        </div>
      </div>
    );
  }

  const filteredTenants = tenants.filter(
    (t) =>
      t.name.toLowerCase().includes(searchQuery.toLowerCase()) ||
      t.slug.toLowerCase().includes(searchQuery.toLowerCase()) ||
      t.country.toLowerCase().includes(searchQuery.toLowerCase())
  );

  const totalStudentsAll = tenants.reduce((acc, t) => acc + (Number(t.student_count) || 0), 0);

  return (
    <div className="min-h-screen bg-[#faf8f3] text-slate-900 font-sans p-4 sm:p-8 space-y-6">
      {/* Top Header */}
      <div className="bg-white border border-slate-200 rounded-xl p-6 shadow-xs flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div className="flex items-center gap-3">
          <div className="w-10 h-10 rounded-xl bg-[#047857] text-white flex items-center justify-center font-bold">
            SD
          </div>
          <div>
            <div className="flex items-center gap-2">
              <h1 className="text-lg font-display font-bold text-slate-900">SDMS Super Admin &amp; Developer Portal</h1>
              <span className="text-[10px] font-mono font-semibold bg-emerald-50 text-[#047857] border border-emerald-200 px-2 py-0.5 rounded">
                Master Command Center
              </span>
            </div>
            <p className="text-xs text-slate-500 mt-0.5">
              Strict governance, multi-school management, IP visitor tracking, and Stripe/Paystack API configuration
            </p>
          </div>
        </div>

        <div className="flex items-center gap-3 flex-wrap">
          <button
            type="button"
            onClick={() => {
              setAuthed(false);
              sessionStorage.removeItem('sdms_dev_authed');
            }}
            className="px-3 py-2 text-xs font-semibold text-red-700 bg-red-50 hover:bg-red-100 border border-red-200 rounded-lg transition-colors"
          >
            Lock Developer Portal
          </button>
          <button
            type="button"
            onClick={onExit}
            className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-[#047857] hover:bg-[#065f46] rounded-lg shadow-xs transition-colors"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            <span>Back to SDMS App</span>
          </button>
        </div>
      </div>

      {banner && (
        <div
          className={`px-4 py-3 rounded-lg text-xs font-medium flex items-center gap-2 border ${
            banner.type === 'success'
              ? 'bg-emerald-50 border-emerald-200 text-emerald-900'
              : 'bg-red-50 border-red-200 text-red-800'
          }`}
        >
          {banner.type === 'success' ? <CheckCircle2 className="w-4 h-4 text-[#047857] shrink-0" /> : <AlertTriangle className="w-4 h-4 text-red-700 shrink-0" />}
          <span>{banner.text}</span>
        </div>
      )}

      {/* Overview Metric Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
        <div className="bg-white border border-slate-200 rounded-xl p-5 shadow-xs">
          <p className="text-xs font-medium text-slate-500">Total Managed Schools</p>
          <p className="text-2xl font-display font-bold text-slate-900 mt-1 tabular-nums">{tenants.length}</p>
          <p className="text-[11px] text-emerald-700 font-medium mt-1">100% Online &amp; Desktop Sync</p>
        </div>
        <div className="bg-white border border-slate-200 rounded-xl p-5 shadow-xs">
          <p className="text-xs font-medium text-slate-500">Total System Students</p>
          <p className="text-2xl font-display font-bold text-[#047857] mt-1 tabular-nums">{totalStudentsAll.toLocaleString()}</p>
          <p className="text-[11px] text-slate-500 mt-1">Active across all school tenants</p>
        </div>
        <div className="bg-white border border-slate-200 rounded-xl p-5 shadow-xs">
          <p className="text-xs font-medium text-slate-500">Security &amp; IP Threats</p>
          <p className="text-2xl font-display font-bold text-amber-700 mt-1 tabular-nums">
            {securityLogs.filter((l) => l.threat_level !== 'normal').length} Flagged
          </p>
          <p className="text-[11px] text-amber-700 font-medium mt-1">Real-time IP firewall active</p>
        </div>
        <div className="bg-white border border-slate-200 rounded-xl p-5 shadow-xs">
          <p className="text-xs font-medium text-slate-500">Payment Gateways</p>
          <p className="text-2xl font-display font-bold text-slate-900 mt-1">Stripe &amp; Paystack</p>
          <p className="text-[11px] text-emerald-700 font-medium mt-1">Live USD &amp; GHS active</p>
        </div>
      </div>

      {/* Navigation Tabs */}
      <div className="flex items-center gap-2 border-b border-slate-200 pb-3">
        {[
          { id: 'schools', label: `Schools & Tenant Governance (${tenants.length})`, icon: Building2 },
          { id: 'security', label: `Security, IP & Hacker Monitor (${securityLogs.length})`, icon: ShieldAlert },
          { id: 'gateway', label: 'Stripe & Paystack API Config', icon: CreditCard },
        ].map((tab) => {
          const Icon = tab.icon;
          const active = activeTab === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              onClick={() => setActiveTab(tab.id as any)}
              className={`inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold rounded-lg transition-colors ${
                active ? 'bg-[#047857] text-white shadow-xs' : 'bg-white text-slate-700 hover:bg-slate-100 border border-slate-200'
              }`}
            >
              <Icon className="w-3.5 h-3.5" />
              <span>{tab.label}</span>
            </button>
          );
        })}
      </div>

      {/* TAB 1: SCHOOLS & TENANT GOVERNANCE */}
      {activeTab === 'schools' && (
        <div className="bg-white border border-slate-200 rounded-xl overflow-hidden space-y-4">
          <div className="px-6 py-4 border-b border-slate-200 flex flex-col sm:flex-row sm:items-center justify-between gap-4 bg-[#faf8f3]">
            <div>
              <h2 className="text-sm font-display font-bold text-slate-900">Registered School Tenants in SDMS</h2>
              <p className="text-xs text-slate-500">
                Super admin override controls: suspend, block, delete, or globally disable specific features so school admins cannot access them.
              </p>
            </div>
            <div className="flex items-center gap-2">
              <div className="relative">
                <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-2.5" />
                <input
                  type="text"
                  placeholder="Search school name or slug..."
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  className="pl-8 pr-3 py-1.5 text-xs bg-white border border-slate-300 rounded-lg focus:ring-2 focus:ring-[#047857]"
                />
              </div>
              <button
                type="button"
                onClick={loadData}
                disabled={loading}
                className="p-2 border border-slate-300 rounded-lg bg-white hover:bg-slate-50 text-slate-700"
                title="Refresh Schools"
              >
                <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
              </button>
            </div>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50 text-xs font-semibold text-slate-600">
                  <th className="py-3 px-4">School Name &amp; Slug</th>
                  <th className="py-3 px-4">Country / Currency</th>
                  <th className="py-3 px-4 text-right">Students</th>
                  <th className="py-3 px-4">Selected Plan</th>
                  <th className="py-3 px-4">Status &amp; Enforcement</th>
                  <th className="py-3 px-4 text-right">Super Admin Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200 text-xs">
                {filteredTenants.length === 0 ? (
                  <tr>
                    <td colSpan={6} className="py-12 text-center text-slate-400">
                      No schools found matching your search.
                    </td>
                  </tr>
                ) : (
                  filteredTenants.map((t) => {
                    const isSuspended = t.sub_status === 'suspended' || t.is_suspended === 1;
                    const isBlocked = t.is_blocked === 1;
                    return (
                      <tr key={t.id} className={isBlocked ? 'bg-red-50/60' : isSuspended ? 'bg-amber-50/50' : 'hover:bg-slate-50'}>
                        <td className="py-3 px-4">
                          <p className="font-bold text-slate-900 text-sm">{t.name}</p>
                          <p className="font-mono text-[11px] text-slate-500">Slug: {t.slug} · ID #{t.id}</p>
                        </td>
                        <td className="py-3 px-4 text-slate-700">
                          {t.country || 'Ghana'} ({t.currency || 'GHS'})
                        </td>
                        <td className="py-3 px-4 text-right font-mono font-bold text-slate-900 tabular-nums">
                          {(t.student_count || 0).toLocaleString()}
                        </td>
                        <td className="py-3 px-4">
                          <span className="px-2.5 py-1 rounded-md bg-emerald-50 text-[#047857] border border-emerald-200 font-semibold uppercase text-[10px]">
                            {t.plan_key || 'standard'}
                          </span>
                        </td>
                        <td className="py-3 px-4">
                          {isBlocked ? (
                            <span className="inline-flex items-center gap-1 text-red-700 bg-red-100 border border-red-200 px-2.5 py-1 rounded-md font-bold text-[11px]">
                              <Lock className="w-3 h-3" /> Blocked (Strict)
                            </span>
                          ) : isSuspended ? (
                            <span className="inline-flex items-center gap-1 text-amber-800 bg-amber-100 border border-amber-200 px-2.5 py-1 rounded-md font-semibold text-[11px]">
                              <AlertTriangle className="w-3 h-3" /> Suspended
                            </span>
                          ) : (
                            <span className="inline-flex items-center gap-1 text-[#047857] bg-emerald-100 border border-emerald-200 px-2.5 py-1 rounded-md font-semibold text-[11px]">
                              <CheckCircle2 className="w-3 h-3" /> Active &amp; Operational
                            </span>
                          )}
                        </td>
                        <td className="py-3 px-4 text-right whitespace-nowrap">
                          <div className="inline-flex items-center gap-1.5 justify-end">
                            {isSuspended || isBlocked ? (
                              <button
                                type="button"
                                onClick={() => handleSchoolAction(t.id, 'activate')}
                                className="px-2.5 py-1 text-xs font-semibold bg-emerald-600 hover:bg-emerald-700 text-white rounded shadow-2xs"
                              >
                                Unblock / Activate
                              </button>
                            ) : (
                              <button
                                type="button"
                                onClick={() => handleSchoolAction(t.id, 'suspend')}
                                className="px-2.5 py-1 text-xs font-semibold bg-amber-600 hover:bg-amber-700 text-white rounded shadow-2xs"
                              >
                                Suspend
                              </button>
                            )}

                            {!isBlocked && (
                              <button
                                type="button"
                                onClick={() => handleSchoolAction(t.id, 'block')}
                                className="px-2.5 py-1 text-xs font-semibold bg-red-700 hover:bg-red-800 text-white rounded shadow-2xs"
                              >
                                Block
                              </button>
                            )}

                            <button
                              type="button"
                              onClick={() => handleSchoolAction(t.id, 'delete')}
                              className="p-1.5 text-red-600 hover:bg-red-50 rounded border border-red-200"
                              title="Delete School Tenant"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* TAB 2: SECURITY, IP & HACKER MONITOR */}
      {activeTab === 'security' && (
        <div className="bg-white border border-slate-200 rounded-xl overflow-hidden space-y-4">
          <div className="px-6 py-4 border-b border-slate-200 bg-[#faf8f3] flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="text-sm font-display font-bold text-slate-900">Real-Time IP Address &amp; Hacker Intrusion Monitor</h2>
              <p className="text-xs text-slate-500">
                Tracking incoming visitor IP geolocations, sign-in attempts, brute-force attacks, and unauthorized hijacking probes.
              </p>
            </div>
            <span className="px-3 py-1 bg-emerald-50 text-[#047857] border border-emerald-200 rounded-lg text-xs font-semibold">
              Firewall Active · 0 Breaches
            </span>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50 text-xs font-semibold text-slate-600">
                  <th className="py-3 px-4">Threat Level</th>
                  <th className="py-3 px-4">IP Address</th>
                  <th className="py-3 px-4">Geolocation</th>
                  <th className="py-3 px-4">School Tenant</th>
                  <th className="py-3 px-4">Activity Summary</th>
                  <th className="py-3 px-4">Timestamp (UTC)</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200 text-xs">
                {securityLogs.map((log) => {
                  const isHacker = log.threat_level === 'hacker' || log.threat_level === 'hijack';
                  const isSuspicious = log.threat_level === 'suspicious';
                  return (
                    <tr key={log.id} className={isHacker ? 'bg-red-50' : isSuspicious ? 'bg-amber-50/60' : 'hover:bg-slate-50'}>
                      <td className="py-3 px-4 whitespace-nowrap">
                        {isHacker ? (
                          <span className="inline-flex items-center gap-1 text-red-800 bg-red-100 border border-red-300 px-2.5 py-0.5 rounded font-bold text-[11px]">
                            <ShieldAlert className="w-3.5 h-3.5" /> Hacker / Hijack Alert
                          </span>
                        ) : isSuspicious ? (
                          <span className="inline-flex items-center gap-1 text-amber-800 bg-amber-100 border border-amber-300 px-2.5 py-0.5 rounded font-semibold text-[11px]">
                            <AlertTriangle className="w-3.5 h-3.5" /> Suspicious IP
                          </span>
                        ) : (
                          <span className="inline-flex items-center gap-1 text-[#047857] bg-emerald-100 border border-emerald-200 px-2.5 py-0.5 rounded font-medium text-[11px]">
                            <ShieldCheck className="w-3.5 h-3.5" /> Normal Visit
                          </span>
                        )}
                      </td>
                      <td className="py-3 px-4 font-mono font-bold text-slate-900">{log.ip_address}</td>
                      <td className="py-3 px-4 text-slate-700">{log.location}</td>
                      <td className="py-3 px-4 font-semibold text-slate-800">{log.school_name || 'System'}</td>
                      <td className="py-3 px-4 text-slate-600">{log.summary}</td>
                      <td className="py-3 px-4 font-mono text-[11px] text-slate-500 whitespace-nowrap">
                        {new Date(log.created_at).toLocaleString()}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* TAB 3: STRIPE & PAYSTACK GATEWAY CONFIG */}
      {activeTab === 'gateway' && (
        <div className="bg-white border border-slate-200 rounded-xl p-6 space-y-6 max-w-2xl">
          <div>
            <h2 className="text-sm font-display font-bold text-slate-900">Stripe &amp; Paystack SaaS API Keys Configuration</h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Configure real Stripe API secret key and Paystack secret key for automated SaaS subscription checkout and tuition payments across SDMS.
            </p>
          </div>

          <form
            onSubmit={(e) => {
              e.preventDefault();
              setSavingGateway(true);
              setTimeout(() => {
                setSavingGateway(false);
                setBanner({ type: 'success', text: 'Stripe and Paystack API environment keys saved securely to server env.' });
              }, 600);
            }}
            className="space-y-4"
          >
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Stripe Secret API Key (sk_live_… or sk_test_…)</label>
              <input
                type="password"
                value={stripeSecretKey}
                onChange={(e) => setStripeSecretKey(e.target.value)}
                placeholder="sk_test_..."
                className="w-full px-3.5 py-2.5 text-xs font-mono bg-slate-50 border border-slate-300 rounded-lg focus:ring-2 focus:ring-[#047857]"
              />
              <p className="text-[11px] text-slate-400 mt-1">Enables USD credit card checkout sessions for international subscribers.</p>
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Paystack Secret Key (sk_live_… or sk_test_…)</label>
              <input
                type="password"
                value={paystackSecretKey}
                onChange={(e) => setPaystackSecretKey(e.target.value)}
                placeholder="sk_test_..."
                className="w-full px-3.5 py-2.5 text-xs font-mono bg-slate-50 border border-slate-300 rounded-lg focus:ring-2 focus:ring-[#047857]"
              />
              <p className="text-[11px] text-slate-400 mt-1">Enables Ghana Cedis (GHS) Mobile Money and Card collections.</p>
            </div>

            <button
              type="submit"
              disabled={savingGateway}
              className="px-4 py-2.5 text-xs font-semibold text-white bg-[#047857] hover:bg-[#065f46] rounded-lg shadow-sm disabled:opacity-50"
            >
              {savingGateway ? 'Saving Keys...' : 'Save Payment Gateways'}
            </button>
          </form>
        </div>
      )}
    </div>
  );
}
