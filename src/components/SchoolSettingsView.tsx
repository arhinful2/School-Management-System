import React, { useEffect, useState } from 'react';
import {
  ArrowRight,
  Award,
  Building2,
  Check,
  Cloud,
  CreditCard,
  Database,
  Layers,
  Mail,
  Plus,
  Send,
  ShieldCheck,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import { api } from '../api';
import { GHANA_EDUCATION_LEVELS } from '../ghanaConfig';
import type { GradingScaleBand, IntegrationsStatus, School } from '../types';
import { readImageFileAsDataUrl } from '../utils/format';

interface SchoolSettingsViewProps {
  school: School;
  canEdit?: boolean;
  onSchoolUpdated: (school: School) => void;
  onOpenGovernance?: () => void;
  onOpenIdDesigner?: () => void;
}

export function SchoolSettingsView({
  school,
  canEdit = true,
  onSchoolUpdated,
  onOpenGovernance,
  onOpenIdDesigner,
}: SchoolSettingsViewProps) {
  const [form, setForm] = useState({
    name: school.name,
    district: school.district,
    phone: school.phone,
    email: school.email,
    address: school.address,
    motto: school.motto || 'Excellence Through Discipline & Knowledge',
    logo_url: school.logo_url || '',
    primary_color: school.primary_color || '#047857',
    currency: school.currency || 'GHS',
    class_teacher_signature_url: school.class_teacher_signature_url || '',
    head_teacher_signature_url: school.head_teacher_signature_url || '',
    academic_year: school.academic_year,
    current_term: school.current_term,
    reopening_date: school.reopening_date,
  });
  const [saving, setSaving] = useState(false);
  const [savedToast, setSavedToast] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const [bands, setBands] = useState<GradingScaleBand[]>([]);
  const [scaleLoading, setScaleLoading] = useState(true);
  const [scaleSaving, setScaleSaving] = useState(false);
  const [scaleSaved, setScaleSaved] = useState(false);
  const [scaleError, setScaleError] = useState<string | null>(null);

  const [integrations, setIntegrations] = useState<IntegrationsStatus | null>(null);
  const [r2Prefix, setR2Prefix] = useState(school.r2_folder_prefix || `schools/school-${school.id}`);
  const [emailSenderName, setEmailSenderName] = useState(school.email_sender_name || school.name);
  const [savingIntegrations, setSavingIntegrations] = useState(false);
  const [integrationsNotice, setIntegrationsNotice] = useState<string | null>(null);
  const [testEmailTo, setTestEmailTo] = useState(school.email || '');
  const [sendingTestEmail, setSendingTestEmail] = useState(false);
  const [testEmailPreviewHtml, setTestEmailPreviewHtml] = useState<string | null>(null);

  useEffect(() => {
    setForm({
      name: school.name,
      district: school.district,
      phone: school.phone,
      email: school.email,
      address: school.address,
      motto: school.motto || 'Excellence Through Discipline & Knowledge',
      logo_url: school.logo_url || '',
      primary_color: school.primary_color || '#047857',
      currency: school.currency || 'GHS',
      class_teacher_signature_url: school.class_teacher_signature_url || '',
      head_teacher_signature_url: school.head_teacher_signature_url || '',
      academic_year: school.academic_year,
      current_term: school.current_term,
      reopening_date: school.reopening_date,
    });
    setR2Prefix(school.r2_folder_prefix || `schools/school-${school.id}`);
    setEmailSenderName(school.email_sender_name || school.name);
  }, [school]);

  useEffect(() => {
    setScaleLoading(true);
    api
      .getGradingScale()
      .then((data) => setBands(data))
      .catch(() => setBands([]))
      .finally(() => setScaleLoading(false));
    api
      .getIntegrationsStatus()
      .then((status) => setIntegrations(status))
      .catch(() => setIntegrations(null));
  }, [school.id]);

  async function handleImagePick(
    field: 'logo_url' | 'class_teacher_signature_url' | 'head_teacher_signature_url',
    e: React.ChangeEvent<HTMLInputElement>
  ) {
    const file = e.target.files?.[0];
    if (!file) return;
    setError(null);
    try {
      const dataUrl = await readImageFileAsDataUrl(file, 1.5 * 1024 * 1024);
      const uploaded = await api
        .uploadStorageAsset({
          category: 'branding',
          data_url: dataUrl,
          file_name: `${field}-${file.name}`,
        })
        .catch(() => ({ url: dataUrl }));
      setForm((prev) => ({ ...prev, [field]: uploaded.url }));
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Unable to load image file.');
    }
  }

  async function handleSaveIntegrations(e: React.FormEvent) {
    e.preventDefault();
    setSavingIntegrations(true);
    setIntegrationsNotice(null);
    setError(null);
    try {
      const updated = await api.updateIntegrationsConfig({
        r2_folder_prefix: r2Prefix,
        email_sender_name: emailSenderName,
      });
      onSchoolUpdated(updated);
      const refreshed = await api.getIntegrationsStatus();
      setIntegrations(refreshed);
      setIntegrationsNotice('Cloud storage prefix and branded sender name saved.');
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Unable to save integration preferences.');
    } finally {
      setSavingIntegrations(false);
    }
  }

  async function handleSendTestEmail() {
    if (!testEmailTo.trim()) return;
    setSendingTestEmail(true);
    setIntegrationsNotice(null);
    setError(null);
    try {
      const res = await api.sendTestBrandedEmail(testEmailTo.trim());
      setTestEmailPreviewHtml(res.previewHtml);
      setIntegrationsNotice(
        res.delivered
          ? `Branded school email delivered via Gmail SMTP (${res.provider}).`
          : `Branded preview generated (${res.error || 'Gmail SMTP secrets not yet configured — showing rendered HTML below'}).`
      );
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Unable to send branded test email.');
    } finally {
      setSendingTestEmail(false);
    }
  }

  async function handleSaveSchool(e: React.FormEvent) {
    e.preventDefault();
    setSaving(true);
    setError(null);
    try {
      const updated = await api.updateSchoolSettings(form);
      onSchoolUpdated(updated);
      setSavedToast(true);
      setTimeout(() => setSavedToast(false), 2500);
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Unable to save school settings');
    } finally {
      setSaving(false);
    }
  }

  function updateBand(index: number, patch: Partial<GradingScaleBand>) {
    setBands((prev) => prev.map((b, i) => (i === index ? { ...b, ...patch } : b)));
  }

  function addBand() {
    setBands((prev) => [
      ...prev,
      {
        grade: String(prev.length + 1),
        min_score: 0,
        max_score: 39,
        remark: 'Weak',
        description: 'Needs improvement',
        sort_order: prev.length + 1,
      },
    ]);
  }

  function removeBand(index: number) {
    setBands((prev) => prev.filter((_, i) => i !== index));
  }

  async function handleSaveScale(e: React.FormEvent) {
    e.preventDefault();
    setScaleSaving(true);
    setScaleError(null);
    try {
      const saved = await api.updateGradingScale(
        bands.map((b, idx) => ({
          ...b,
          min_score: Number(b.min_score),
          max_score: Number(b.max_score),
          sort_order: idx + 1,
        }))
      );
      setBands(saved);
      setScaleSaved(true);
      setTimeout(() => setScaleSaved(false), 2500);
    } catch (err: unknown) {
      setScaleError(err instanceof Error ? err.message : 'Unable to save grading scale');
    } finally {
      setScaleSaving(false);
    }
  }

  const activeLevelLabels = (school.educational_levels || []).map(
    (k) => GHANA_EDUCATION_LEVELS.find((lvl) => lvl.key === k)?.label || k
  );
  const enabledCount = Object.values(school.enabled_modules || {}).filter(Boolean).length;

  return (
    <div className="space-y-6">
      {error && (
        <div className="bg-red-50 border border-red-200 text-red-800 text-xs px-4 py-3 rounded-lg">
          {error}
        </div>
      )}

      {/* School Profile, Branding & Report Sheet Header */}
      <form onSubmit={handleSaveSchool} className="bg-white border border-slate-200 rounded-lg p-6 space-y-6">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 border-b border-slate-200 pb-3">
          <div className="flex items-center gap-2">
            <Building2 className="w-4 h-4 text-[#047857]" />
            <h2 className="font-display text-sm font-semibold text-slate-900">
              School Profile, Branding &amp; Report Sheet Signatures
            </h2>
          </div>
          <span className="font-mono text-xs text-slate-500">
            Tenant Slug: {school.slug} · Plan: {school.plan}
          </span>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">School Name</label>
            <input
              required
              disabled={!canEdit}
              type="text"
              value={form.name}
              onChange={(e) => setForm({ ...form, name: e.target.value })}
              className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg disabled:bg-slate-50"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">Metro / District</label>
            <input
              disabled={!canEdit}
              type="text"
              value={form.district}
              onChange={(e) => setForm({ ...form, district: e.target.value })}
              className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg disabled:bg-slate-50"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">School Motto</label>
            <input
              disabled={!canEdit}
              type="text"
              value={form.motto}
              onChange={(e) => setForm({ ...form, motto: e.target.value })}
              placeholder="Excellence Through Discipline & Knowledge"
              className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg disabled:bg-slate-50"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">Official Phone</label>
            <input
              disabled={!canEdit}
              type="text"
              value={form.phone}
              onChange={(e) => setForm({ ...form, phone: e.target.value })}
              className="w-full px-3 py-2 text-sm font-mono border border-slate-200 rounded-lg disabled:bg-slate-50"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">School Email</label>
            <input
              disabled={!canEdit}
              type="email"
              value={form.email}
              onChange={(e) => setForm({ ...form, email: e.target.value })}
              className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg disabled:bg-slate-50"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">Currency &amp; Accent</label>
            <div className="flex items-center gap-2">
              <select
                disabled={!canEdit}
                value={form.currency}
                onChange={(e) => setForm({ ...form, currency: e.target.value })}
                className="flex-1 px-3 py-2 text-sm bg-white border border-slate-200 rounded-lg disabled:bg-slate-50"
              >
                <option value="GHS">GHS (GH₵)</option>
                <option value="USD">USD ($)</option>
              </select>
              <input
                disabled={!canEdit}
                type="color"
                aria-label="Primary report accent color"
                value={form.primary_color}
                onChange={(e) => setForm({ ...form, primary_color: e.target.value })}
                className="h-9 w-12 p-1 bg-white border border-slate-200 rounded-lg cursor-pointer disabled:opacity-60"
              />
            </div>
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">Academic Year</label>
            <input
              disabled={!canEdit}
              type="text"
              value={form.academic_year}
              onChange={(e) => setForm({ ...form, academic_year: e.target.value })}
              className="w-full px-3 py-2 text-sm font-mono border border-slate-200 rounded-lg disabled:bg-slate-50"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">Current Term</label>
            <select
              disabled={!canEdit}
              value={form.current_term}
              onChange={(e) => setForm({ ...form, current_term: e.target.value })}
              className="w-full px-3 py-2 text-sm bg-white border border-slate-200 rounded-lg disabled:bg-slate-50"
            >
              <option value="Term 1">Term 1</option>
              <option value="Term 2">Term 2</option>
              <option value="Term 3">Term 3</option>
            </select>
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">Next Reopening Date</label>
            <input
              disabled={!canEdit}
              type="text"
              value={form.reopening_date}
              onChange={(e) => setForm({ ...form, reopening_date: e.target.value })}
              placeholder="Tuesday, 21st April, 2026"
              className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg disabled:bg-slate-50"
            />
          </div>
          <div className="sm:col-span-2 lg:col-span-3">
            <label className="block text-xs font-medium text-slate-700 mb-1">School Address</label>
            <input
              disabled={!canEdit}
              type="text"
              value={form.address}
              onChange={(e) => setForm({ ...form, address: e.target.value })}
              className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg disabled:bg-slate-50"
            />
          </div>
        </div>

        {/* School Logo & Report Sheet Signatures */}
        <div className="grid grid-cols-1 md:grid-cols-3 gap-4 pt-2 border-t border-slate-200">
          {(
            [
              {
                key: 'logo_url' as const,
                title: 'School Crest / Logo',
                hint: 'PNG/JPG max 1.5MB · printed on report header',
              },
              {
                key: 'class_teacher_signature_url' as const,
                title: 'Class Teacher Signature',
                hint: 'PNG/JPG max 1.5MB · printed in teacher signature box',
              },
              {
                key: 'head_teacher_signature_url' as const,
                title: 'Head Teacher Signature',
                hint: 'PNG/JPG max 1.5MB · printed in head teacher box',
              },
            ] as const
          ).map((asset) => {
            const val = form[asset.key];
            return (
              <div key={asset.key} className="border border-slate-200 rounded-lg p-3.5 space-y-2.5 bg-slate-50/40">
                <div>
                  <p className="text-xs font-semibold text-slate-800">{asset.title}</p>
                  <p className="text-[11px] text-slate-500">{asset.hint}</p>
                </div>
                <div className="h-16 bg-white border border-slate-200 rounded flex items-center justify-center overflow-hidden p-1">
                  {val ? (
                    <img src={val} alt={asset.title} className="max-h-full max-w-full object-contain" />
                  ) : (
                    <span className="text-[11px] text-slate-400">No image uploaded</span>
                  )}
                </div>
                {canEdit && (
                  <div className="flex items-center justify-between gap-2">
                    <label className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-200 hover:bg-slate-50 rounded cursor-pointer">
                      <Upload className="w-3.5 h-3.5 text-[#047857]" />
                      <span>Upload</span>
                      <input
                        type="file"
                        accept="image/png,image/jpeg,image/webp"
                        onChange={(e) => handleImagePick(asset.key, e)}
                        className="sr-only"
                      />
                    </label>
                    {val && (
                      <button
                        type="button"
                        onClick={() => setForm((prev) => ({ ...prev, [asset.key]: '' }))}
                        className="inline-flex items-center gap-1 px-2 py-1 text-xs text-red-700 hover:bg-red-50 rounded"
                      >
                        <X className="w-3.5 h-3.5" />
                        <span>Clear</span>
                      </button>
                    )}
                  </div>
                )}
              </div>
            );
          })}
        </div>

        {canEdit && (
          <div className="flex items-center justify-end gap-3 pt-2 border-t border-slate-200">
            {savedToast && (
              <span className="inline-flex items-center gap-1 text-xs font-medium text-[#047857]">
                <Check className="w-4 h-4" />
                <span>School settings saved</span>
              </span>
            )}
            <button
              type="submit"
              disabled={saving}
              className="px-4 py-2 text-xs font-semibold text-white bg-[#047857] hover:bg-[#065f46] rounded-lg whitespace-nowrap shrink-0"
            >
              {saving ? 'Saving...' : 'Save School Settings'}
            </button>
          </div>
        )}
      </form>

      {/* Configurable Grading Scale */}
      <form onSubmit={handleSaveScale} className="bg-white border border-slate-200 rounded-lg p-6 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-slate-200 pb-3">
          <div className="flex items-center gap-2">
            <Award className="w-4 h-4 text-[#047857]" />
            <div>
              <h2 className="font-display text-sm font-semibold text-slate-900">
                Configurable Grading Scale (0–100)
              </h2>
              <p className="text-xs text-slate-500">
                Drives letter/WAEC grades, remarks, and the grading legend on Terminal Report Sheets.
              </p>
            </div>
          </div>
          {canEdit && (
            <button
              type="button"
              onClick={addBand}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-200 hover:bg-slate-50 rounded-lg whitespace-nowrap shrink-0"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>Add Band</span>
            </button>
          )}
        </div>

        {scaleError && (
          <div className="bg-red-50 border border-red-200 text-red-800 text-xs px-4 py-2.5 rounded-lg">
            {scaleError}
          </div>
        )}

        {scaleLoading ? (
          <p className="text-xs text-slate-500">Loading grading scale...</p>
        ) : (
          <div className="overflow-x-auto border border-slate-200 rounded-lg">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="bg-slate-50/70 border-b border-slate-200 font-medium text-slate-500">
                  <th className="py-2 px-3">Grade / Code</th>
                  <th className="py-2 px-3">Min Score</th>
                  <th className="py-2 px-3">Max Score</th>
                  <th className="py-2 px-3">Remark</th>
                  <th className="py-2 px-3">Description</th>
                  {canEdit && <th className="py-2 px-3 text-right">Remove</th>}
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200">
                {bands.map((b, idx) => (
                  <tr key={idx}>
                    <td className="py-2 px-3">
                      <input
                        required
                        disabled={!canEdit}
                        type="text"
                        value={b.grade}
                        onChange={(e) => updateBand(idx, { grade: e.target.value })}
                        className="w-20 px-2 py-1 font-mono border border-slate-200 rounded disabled:bg-slate-50"
                      />
                    </td>
                    <td className="py-2 px-3">
                      <input
                        required
                        disabled={!canEdit}
                        type="number"
                        min={0}
                        max={100}
                        value={b.min_score}
                        onChange={(e) => updateBand(idx, { min_score: Number(e.target.value) })}
                        className="w-20 px-2 py-1 font-mono border border-slate-200 rounded disabled:bg-slate-50"
                      />
                    </td>
                    <td className="py-2 px-3">
                      <input
                        required
                        disabled={!canEdit}
                        type="number"
                        min={0}
                        max={100}
                        value={b.max_score}
                        onChange={(e) => updateBand(idx, { max_score: Number(e.target.value) })}
                        className="w-20 px-2 py-1 font-mono border border-slate-200 rounded disabled:bg-slate-50"
                      />
                    </td>
                    <td className="py-2 px-3">
                      <input
                        required
                        disabled={!canEdit}
                        type="text"
                        value={b.remark}
                        onChange={(e) => updateBand(idx, { remark: e.target.value })}
                        className="w-32 px-2 py-1 border border-slate-200 rounded disabled:bg-slate-50"
                      />
                    </td>
                    <td className="py-2 px-3">
                      <input
                        disabled={!canEdit}
                        type="text"
                        value={b.description || ''}
                        onChange={(e) => updateBand(idx, { description: e.target.value })}
                        className="w-full min-w-[160px] px-2 py-1 border border-slate-200 rounded disabled:bg-slate-50"
                      />
                    </td>
                    {canEdit && (
                      <td className="py-2 px-3 text-right">
                        <button
                          type="button"
                          onClick={() => removeBand(idx)}
                          disabled={bands.length <= 1}
                          className="p-1 text-slate-400 hover:text-red-700 rounded disabled:opacity-30"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      </td>
                    )}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}

        {canEdit && (
          <div className="flex items-center justify-end gap-3">
            {scaleSaved && (
              <span className="inline-flex items-center gap-1 text-xs font-medium text-[#047857]">
                <Check className="w-4 h-4" />
                <span>Grading scale saved</span>
              </span>
            )}
            <button
              type="submit"
              disabled={scaleSaving || bands.length === 0}
              className="px-4 py-2 text-xs font-semibold text-white bg-[#047857] hover:bg-[#065f46] rounded-lg whitespace-nowrap shrink-0 disabled:opacity-50"
            >
              {scaleSaving ? 'Saving Scale...' : 'Save Grading Scale'}
            </button>
          </div>
        )}
      </form>

      {/* Live Student & Staff ID Card Studio Card */}
      <section className="bg-white border border-slate-200 rounded-lg p-6 flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div className="space-y-1.5">
          <div className="flex items-center gap-2">
            <CreditCard className="w-4 h-4 text-[#047857]" />
            <h2 className="font-display text-sm font-semibold text-slate-900">
              Live Student &amp; Staff ID Card Designer Studio
            </h2>
          </div>
          <p className="text-xs text-slate-600">
            Customize ID card layout (Executive, Sidebar, Vertical Portrait), colors, validity text, passport photo display, school crest, authorized signature, PNG download, and bulk A4 sheet printing.
          </p>
        </div>
        {onOpenIdDesigner && (
          <button
            type="button"
            onClick={onOpenIdDesigner}
            className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-[#047857] hover:bg-[#065f46] rounded-lg whitespace-nowrap shrink-0"
          >
            <span>Open ID Card Studio</span>
            <ArrowRight className="w-3.5 h-3.5" />
          </button>
        )}
      </section>

      {/* Neon PostgreSQL, Cloudflare R2 Storage & Gmail SMTP Integration Status */}
      <section className="bg-white border border-slate-200 rounded-lg p-6 space-y-5">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 border-b border-slate-200 pb-3">
          <div className="flex items-center gap-2">
            <Cloud className="w-4 h-4 text-[#047857]" />
            <div>
              <h2 className="font-display text-sm font-semibold text-slate-900">
                Neon PostgreSQL, Cloudflare R2 Storage &amp; Gmail SMTP
              </h2>
              <p className="text-xs text-slate-500">
                Server secrets live securely in environment variables (<code className="font-mono">.env</code> / Secrets); tenant branding &amp; routing preferences save below.
              </p>
            </div>
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-4 text-xs">
          <div className="border border-slate-200 rounded-lg p-4 space-y-1.5 bg-slate-50/50">
            <div className="flex items-center justify-between">
              <span className="font-semibold text-slate-800 inline-flex items-center gap-1.5">
                <Database className="w-3.5 h-3.5 text-[#047857]" />
                Neon PostgreSQL + RLS
              </span>
              <span
                className={`font-mono font-semibold ${
                  integrations?.postgres.connected
                    ? 'text-emerald-700'
                    : integrations?.postgres.configured
                    ? 'text-amber-700'
                    : 'text-slate-500'
                }`}
              >
                {integrations?.postgres.connected
                  ? 'Connected'
                  : integrations?.postgres.configured
                  ? 'Configured'
                  : 'Local SQLite'}
              </span>
            </div>
            <p className="text-slate-600">
              {integrations?.postgres.connected
                ? `Active TLS pool · ${integrations.postgres.policiesApplied} RLS policies enforced`
                : 'Set DATABASE_URL & DATABASE_URL_UNPOOLED in Secrets to activate Neon PostgreSQL.'}
            </p>
            {integrations?.postgres.error && (
              <p className="text-[11px] text-amber-700 font-mono">{integrations.postgres.error}</p>
            )}
          </div>

          <div className="border border-slate-200 rounded-lg p-4 space-y-1.5 bg-slate-50/50">
            <div className="flex items-center justify-between">
              <span className="font-semibold text-slate-800 inline-flex items-center gap-1.5">
                <Cloud className="w-3.5 h-3.5 text-[#047857]" />
                Cloudflare R2 Storage
              </span>
              <span
                className={`font-mono font-semibold ${
                  integrations?.r2.configured ? 'text-emerald-700' : 'text-slate-500'
                }`}
              >
                {integrations?.r2.configured ? 'Active' : 'Inline Fallback'}
              </span>
            </div>
            <p className="text-slate-600">
              {integrations?.r2.configured
                ? `Bucket: ${integrations.r2.bucketName} · Account ${integrations.r2.accountIdMasked}`
                : 'Set CLOUDFLARE_R2_ACCOUNT_ID, ACCESS_KEY_ID, SECRET_ACCESS_KEY & BUCKET_NAME in Secrets.'}
            </p>
          </div>

          <div className="border border-slate-200 rounded-lg p-4 space-y-1.5 bg-slate-50/50">
            <div className="flex items-center justify-between">
              <span className="font-semibold text-slate-800 inline-flex items-center gap-1.5">
                <Mail className="w-3.5 h-3.5 text-[#047857]" />
                Gmail SMTP &amp; OTP
              </span>
              <span
                className={`font-mono font-semibold ${
                  integrations?.email.configured ? 'text-emerald-700' : 'text-slate-500'
                }`}
              >
                {integrations?.email.configured ? 'SMTP Ready' : 'Preview Mode'}
              </span>
            </div>
            <p className="text-slate-600">
              {integrations?.email.configured
                ? `Sending as ${integrations.email.fromName} (${integrations.email.smtpUserMasked})`
                : 'Set GMAIL_SMTP_USER & GMAIL_SMTP_APP_PASSWORD in Secrets for live inbox delivery.'}
            </p>
          </div>
        </div>

        <form onSubmit={handleSaveIntegrations} className="grid grid-cols-1 md:grid-cols-2 gap-4 pt-2">
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">
              R2 School Storage Folder Prefix
            </label>
            <input
              disabled={!canEdit}
              type="text"
              value={r2Prefix}
              onChange={(e) => setR2Prefix(e.target.value)}
              placeholder={`schools/school-${school.id}`}
              className="w-full px-3 py-2 text-sm font-mono border border-slate-200 rounded-lg disabled:bg-slate-50"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">
              Branded Email Sender Name
            </label>
            <div className="flex gap-2">
              <input
                disabled={!canEdit}
                type="text"
                value={emailSenderName}
                onChange={(e) => setEmailSenderName(e.target.value)}
                placeholder={school.name}
                className="flex-1 min-w-0 px-3 py-2 text-sm border border-slate-200 rounded-lg disabled:bg-slate-50"
              />
              {canEdit && (
                <button
                  type="submit"
                  disabled={savingIntegrations}
                  className="px-4 py-2 text-xs font-semibold text-white bg-[#047857] hover:bg-[#065f46] rounded-lg whitespace-nowrap shrink-0 disabled:opacity-50"
                >
                  {savingIntegrations ? 'Saving...' : 'Save Prefs'}
                </button>
              )}
            </div>
          </div>
        </form>

        <div className="border-t border-slate-200 pt-4 space-y-3">
          <div className="flex flex-col sm:flex-row sm:items-center gap-2">
            <input
              type="email"
              value={testEmailTo}
              onChange={(e) => setTestEmailTo(e.target.value)}
              placeholder="recipient@school.edu.gh"
              className="sm:w-72 px-3 py-2 text-xs font-mono border border-slate-200 rounded-lg"
            />
            <button
              type="button"
              onClick={handleSendTestEmail}
              disabled={sendingTestEmail || !testEmailTo.trim()}
              className="inline-flex items-center justify-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-[#047857] bg-emerald-50 border border-emerald-200 hover:bg-emerald-100 rounded-lg whitespace-nowrap shrink-0 disabled:opacity-50"
            >
              <Send className="w-3.5 h-3.5" />
              <span>{sendingTestEmail ? 'Rendering / Sending...' : 'Send & Preview Branded School Email'}</span>
            </button>
          </div>

          {integrationsNotice && (
            <div className="bg-emerald-50 border border-emerald-200 text-emerald-900 text-xs px-3.5 py-2.5 rounded-lg">
              {integrationsNotice}
            </div>
          )}

          {testEmailPreviewHtml && (
            <div className="space-y-1.5">
              <p className="text-[11px] font-semibold uppercase tracking-wider text-slate-500">
                Branded School Email Output Preview ({school.name})
              </p>
              <iframe
                title="Branded School Test Email Preview"
                sandbox=""
                srcDoc={testEmailPreviewHtml}
                className="w-full h-96 border border-slate-200 rounded-lg bg-slate-50"
              />
            </div>
          )}
        </div>
      </section>

      {/* Governance Summary Card linking directly to Levels, 26 Modules, RBAC & Backups */}
      <section className="bg-white border border-slate-200 rounded-lg p-6 flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div className="space-y-1.5">
          <div className="flex items-center gap-2">
            <ShieldCheck className="w-4 h-4 text-[#047857]" />
            <h2 className="font-display text-sm font-semibold text-slate-900">
              Ghana Levels, 26 System Modules, RBAC Roles &amp; Backups
            </h2>
          </div>
          <p className="text-xs text-slate-600 flex items-center gap-2 flex-wrap">
            <span className="inline-flex items-center gap-1 font-medium text-slate-800">
              <Layers className="w-3.5 h-3.5 text-[#047857]" />
              Levels: {activeLevelLabels.join(', ') || 'None configured'}
            </span>
            <span className="text-slate-300" aria-hidden="true">·</span>
            <span className="font-mono text-slate-700">{enabledCount}/26 modules active</span>
          </p>
          <p className="text-xs text-slate-500">
            Configure educational levels safely without deleting records, toggle modules with dependency checks, customize role permissions &amp; per-user overrides, manage multi-child parent links, inspect audit logs, or download tenant backups.
          </p>
        </div>
        {onOpenGovernance && (
          <button
            type="button"
            onClick={onOpenGovernance}
            className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-[#047857] hover:bg-[#065f46] rounded-lg whitespace-nowrap shrink-0"
          >
            <span>Open Governance Console</span>
            <ArrowRight className="w-3.5 h-3.5" />
          </button>
        )}
      </section>
    </div>
  );
}
