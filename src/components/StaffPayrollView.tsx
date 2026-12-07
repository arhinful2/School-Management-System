import React, { useCallback, useEffect, useState } from 'react';
import QRCode from 'qrcode';
import {
  BookOpen,
  CheckCircle2,
  Clock,
  Download,
  Eye,
  GraduationCap,
  Layers,
  Palette,
  Pencil,
  Plus,
  Printer,
  QrCode,
  Search,
  Trash2,
  Upload,
  Wallet,
} from 'lucide-react';
import { api } from '../api';
import type { PayrollRecord, School, StaffType, Teacher, TeacherProfile, TeacherStatus } from '../types';
import { Avatar } from './Avatar';
import {
  downloadIdCardPng,
  IdCardPreviewCard,
  printIdCardsHtml,
  resolveCardDesign,
  teacherToCardSubject,
} from './IdCardStudio';
import { Drawer, ImageZoomModal, Modal } from './Modal';
import { TablePagination } from './TablePagination';
import { formatCurrency, readImageFileAsDataUrl } from '../utils/format';
import { downloadStaffPayslipPdf } from '../utils/schoolPdf';

function formatMoney(v: number): string {
  return formatCurrency(v, 'GHS', 2);
}

export function StaffManagementView({
  initialSearchQuery = '',
  onClearInitialQuery,
  canEdit = true,
  canCreate,
  canDelete,
  school,
  schoolName = 'Ghana School ERP',
  onOpenIdDesigner,
}: {
  initialSearchQuery?: string;
  onClearInitialQuery?: () => void;
  canEdit?: boolean;
  canCreate?: boolean;
  canDelete?: boolean;
  school?: School | null;
  schoolName?: string;
  onOpenIdDesigner?: () => void;
}) {
  const allowCreate = canCreate ?? canEdit;
  const allowDelete = canDelete ?? canEdit;
  const showActions = canEdit || allowDelete;
  const [staff, setStaff] = useState<Teacher[]>([]);
  const [loading, setLoading] = useState(true);
  const [query, setQuery] = useState(initialSearchQuery);
  const [staffFilter, setStaffFilter] = useState<'All' | StaffType>('All');
  const [statusFilter, setStatusFilter] = useState('All');
  const [page, setPage] = useState(1);
  const [limit, setLimit] = useState(25);
  const [total, setTotal] = useState(0);
  const [totalPages, setTotalPages] = useState(1);
  const [error, setError] = useState<string | null>(null);

  const [formOpen, setFormOpen] = useState(false);
  const [editingId, setEditingId] = useState<number | null>(null);
  const [form, setForm] = useState({
    first_name: '',
    last_name: '',
    email: '',
    phone: '',
    staff_type: 'Teaching' as StaffType,
    department: 'Mathematics',
    designation: 'Subject Teacher',
    qualification: 'B.Ed.',
    hire_date: new Date().toISOString().slice(0, 10),
    base_salary: '3200',
    status: 'Active' as TeacherStatus,
    photo_url: '',
    signature_url: '',
  });
  const [submitting, setSubmitting] = useState(false);

  const [profileOpen, setProfileOpen] = useState(false);
  const [profileLoading, setProfileLoading] = useState(false);
  const [profileData, setProfileData] = useState<TeacherProfile | null>(null);

  const [qrStaff, setQrStaff] = useState<Teacher | null>(null);
  const [zoomImage, setZoomImage] = useState<{ url?: string | null; title: string; subtitle?: string } | null>(null);
  const [qrImageUrl, setQrImageUrl] = useState('');
  const [exportingCard, setExportingCard] = useState(false);

  const cardDesign = resolveCardDesign(school);
  const effectiveSchool = {
    name: school?.name || schoolName,
    district: school?.district,
    motto: school?.motto,
    phone: school?.phone,
    logo_url: school?.logo_url,
    head_teacher_signature_url: school?.head_teacher_signature_url,
  };

  useEffect(() => {
    if (initialSearchQuery) {
      setQuery(initialSearchQuery);
      onClearInitialQuery?.();
    }
  }, [initialSearchQuery, onClearInitialQuery]);

  useEffect(() => {
    if (!qrStaff) {
      setQrImageUrl('');
      return;
    }
    let cancelled = false;
    QRCode.toDataURL(qrStaff.employee_code, {
      width: 260,
      margin: 1,
      errorCorrectionLevel: 'M',
      color: { dark: cardDesign.accent_color || '#062e23', light: '#ffffff' },
    }).then((url) => {
      if (!cancelled) setQrImageUrl(url);
    });
    return () => {
      cancelled = true;
    };
  }, [qrStaff, cardDesign.accent_color]);

  const loadStaff = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await api.getTeachersPaginated({
        q: query,
        staff_type: staffFilter,
        status: statusFilter,
        page,
        limit,
      });
      setStaff(res.items || []);
      setTotal(res.total || 0);
      setTotalPages(res.totalPages || 1);
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Failed to load staff directory');
    } finally {
      setLoading(false);
    }
  }, [query, staffFilter, statusFilter, page, limit]);

  useEffect(() => {
    const t = setTimeout(loadStaff, 150);
    return () => clearTimeout(t);
  }, [loadStaff]);

  async function openProfile(t: Teacher) {
    setProfileOpen(true);
    setProfileLoading(true);
    setProfileData(null);
    try {
      const res = await api.getTeacherProfile(t.id);
      setProfileData(res);
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Failed to load worker profile');
      setProfileOpen(false);
    } finally {
      setProfileLoading(false);
    }
  }

  function openCreate() {
    setEditingId(null);
    setForm({
      first_name: '',
      last_name: '',
      email: '',
      phone: '',
      staff_type: 'Teaching',
      department: 'Mathematics',
      designation: 'Subject Teacher',
      qualification: 'B.Ed.',
      hire_date: new Date().toISOString().slice(0, 10),
      base_salary: '3200',
      status: 'Active',
      photo_url: '',
      signature_url: '',
    });
    setFormOpen(true);
  }

  function openEdit(t: Teacher) {
    setEditingId(t.id);
    setForm({
      first_name: t.first_name,
      last_name: t.last_name,
      email: t.email,
      phone: t.phone,
      staff_type: t.staff_type,
      department: t.department,
      designation: t.designation,
      qualification: t.qualification || 'B.Ed.',
      hire_date: t.hire_date || new Date().toISOString().slice(0, 10),
      base_salary: String(t.base_salary || 3000),
      status: t.status,
      photo_url: t.photo_url || '',
      signature_url: t.signature_url || '',
    });
    setFormOpen(true);
  }

  async function handlePhotoUpload(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    setError(null);
    try {
      const dataUrl = await readImageFileAsDataUrl(file, 2 * 1024 * 1024);
      const uploaded = await api
        .uploadStorageAsset({
          category: 'staff',
          data_url: dataUrl,
          file_name: file.name,
        })
        .catch(() => ({ url: dataUrl }));
      setForm((prev) => ({ ...prev, photo_url: uploaded.url }));
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Unable to upload staff photo.');
    }
  }

  async function handleSignatureUpload(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    setError(null);
    try {
      const dataUrl = await readImageFileAsDataUrl(file, 1.5 * 1024 * 1024);
      const uploaded = await api
        .uploadStorageAsset({
          category: 'staff',
          data_url: dataUrl,
          file_name: file.name,
        })
        .catch(() => ({ url: dataUrl }));
      setForm((prev) => ({ ...prev, signature_url: uploaded.url }));
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Unable to upload staff signature.');
    } finally {
      e.target.value = '';
    }
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setSubmitting(true);
    setError(null);
    try {
      const payload = { ...form, base_salary: Number(form.base_salary || 3000) };
      if (editingId) {
        await api.updateTeacher(editingId, payload);
      } else {
        await api.createTeacher(payload);
      }
      setFormOpen(false);
      await loadStaff();
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Unable to save staff member');
    } finally {
      setSubmitting(false);
    }
  }

  async function handleDelete(id: number) {
    try {
      await api.deleteTeacher(id);
      await loadStaff();
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Unable to remove staff record');
    }
  }

  return (
    <div className="space-y-5">
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div className="flex flex-wrap items-center gap-3">
          <div className="relative w-full sm:w-64">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              value={query}
              onChange={(e) => {
                setQuery(e.target.value);
                setPage(1);
              }}
              placeholder="Search name, code, department..."
              className="w-full pl-9 pr-3 py-2 text-sm bg-white border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#047857]"
            />
          </div>

          <select
            aria-label="Filter by staff status"
            value={statusFilter}
            onChange={(e) => {
              setStatusFilter(e.target.value);
              setPage(1);
            }}
            className="px-3 py-2 text-xs font-medium bg-white border border-slate-200 rounded-lg text-slate-700 focus:outline-none focus:ring-2 focus:ring-[#047857]"
          >
            <option value="All">All Statuses</option>
            <option value="Active">Active</option>
            <option value="On Leave">On Leave</option>
            <option value="Inactive">Inactive</option>
          </select>

          <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-lg overflow-x-auto max-w-full">
            {(['All', 'Teaching', 'Non-Teaching'] as const).map((type) => (
              <button
                key={type}
                type="button"
                onClick={() => {
                  setStaffFilter(type);
                  setPage(1);
                }}
                className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                  staffFilter === type ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                {type === 'All' ? 'All Staff & Workers' : `${type} Staff`}
              </button>
            ))}
          </div>
        </div>

        {allowCreate && (
          <button
            type="button"
            onClick={openCreate}
            className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-[#047857] hover:bg-[#065f46] rounded-lg whitespace-nowrap shrink-0"
          >
            <Plus className="w-4 h-4" />
            <span>Add Staff Member</span>
          </button>
        )}
      </div>

      {error && (
        <div className="bg-red-50 border border-red-200 text-red-800 text-sm px-4 py-3 rounded-lg">
          {error}
        </div>
      )}

      <div className="bg-white border border-slate-200 rounded-lg overflow-hidden">
        {loading ? (
          <div className="p-6 text-sm text-slate-500">Loading staff &amp; workers directory...</div>
        ) : staff.length === 0 ? (
          <div className="py-12 text-center">
            <GraduationCap className="w-8 h-8 text-slate-300 mx-auto" />
            <h3 className="mt-2.5 text-sm font-semibold text-slate-900">No staff members found</h3>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50/70 text-xs font-medium text-slate-500">
                  <th className="py-2.5 px-4">Code</th>
                  <th className="py-2.5 px-4">Staff / Worker</th>
                  <th className="py-2.5 px-4">Category &amp; Role</th>
                  <th className="py-2.5 px-4">Department</th>
                  <th className="py-2.5 px-4 text-right">Base Salary</th>
                  <th className="py-2.5 px-4">Status</th>
                  <th className="py-2.5 px-4 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200 text-sm">
                {staff.map((t) => (
                  <tr key={t.id} className="hover:bg-slate-50">
                    <td className="py-2.5 px-4 font-mono text-xs text-slate-600 whitespace-nowrap">
                      {t.employee_code}
                    </td>
                    <td className="py-2.5 px-4 whitespace-nowrap">
                      <div className="flex items-center gap-3">
                        <div
                          className="cursor-pointer hover:opacity-80 transition-opacity inline-block"
                          onClick={() => setZoomImage({ url: t.photo_url, title: `${t.first_name} ${t.last_name}`, subtitle: `Staff Code: ${t.employee_code} · ${t.designation}` })}
                          title="Click to view full photo"
                        >
                          <Avatar
                            name={`${t.first_name} ${t.last_name}`}
                            photoUrl={t.photo_url}
                            size="sm"
                          />
                        </div>
                        <div className="min-w-0">
                          <button
                            type="button"
                            onClick={() => openProfile(t)}
                            className="font-medium text-slate-900 hover:underline text-left"
                          >
                            {t.first_name} {t.last_name}
                          </button>
                          <span className="block text-xs text-slate-500">{t.email}</span>
                        </div>
                      </div>
                    </td>
                    <td className="py-2.5 px-4 whitespace-nowrap">
                      <span className="text-xs font-semibold text-slate-800">{t.staff_type}</span>
                      <span className="block text-xs text-slate-500">{t.designation}</span>
                    </td>
                    <td className="py-2.5 px-4 text-slate-700 whitespace-nowrap">{t.department}</td>
                    <td className="py-2.5 px-4 text-right font-mono text-xs font-semibold text-slate-900 tabular-nums whitespace-nowrap">
                      {formatMoney(t.base_salary || 0)}
                    </td>
                    <td className="py-2.5 px-4 text-xs font-medium text-emerald-700 whitespace-nowrap">
                      {t.status}
                    </td>
                    <td className="py-2.5 px-4 text-right whitespace-nowrap">
                      <div className="inline-flex items-center gap-1">
                        <button
                          type="button"
                          onClick={() => openProfile(t)}
                          title="View Worker Profile"
                          className="p-1.5 text-slate-500 hover:text-[#047857] hover:bg-emerald-50 rounded"
                        >
                          <Eye className="w-4 h-4" />
                        </button>
                        <button
                          type="button"
                          onClick={() => setQrStaff(t)}
                          title="Staff QR ID Badge"
                          className="p-1.5 text-slate-500 hover:text-slate-900 hover:bg-slate-100 rounded"
                        >
                          <QrCode className="w-4 h-4" />
                        </button>
                        {showActions && canEdit && (
                          <button
                            type="button"
                            onClick={() => openEdit(t)}
                            title="Edit Staff Member"
                            className="p-1.5 text-slate-500 hover:text-slate-900 hover:bg-slate-100 rounded"
                          >
                            <Pencil className="w-4 h-4" />
                          </button>
                        )}
                        {showActions && allowDelete && (
                          <button
                            type="button"
                            onClick={() => handleDelete(t.id)}
                            title="Remove Staff Member"
                            className="p-1.5 text-slate-400 hover:text-red-700 hover:bg-red-50 rounded"
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
                        )}
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
        <TablePagination
          page={page}
          limit={limit}
          total={total}
          totalPages={totalPages}
          onPageChange={setPage}
          onLimitChange={(nextLimit) => {
            setLimit(nextLimit);
            setPage(1);
          }}
          noun="staff members"
        />
      </div>

      {/* Add / Edit Staff Member Modal */}
      <Modal
        open={formOpen}
        onClose={() => setFormOpen(false)}
        title={editingId ? 'Edit Staff / Worker Profile' : 'Add Teaching or Non-Teaching Worker'}
      >
        <form onSubmit={handleSubmit} className="space-y-4">
          <div className="flex items-center gap-4 p-3 bg-slate-50 border border-slate-200 rounded-lg">
            <Avatar
              name={`${form.first_name} ${form.last_name}` || 'Worker'}
              photoUrl={form.photo_url}
              size="lg"
            />
            <div className="space-y-1.5">
              <p className="text-xs font-medium text-slate-800">Staff / Worker Profile Photo</p>
              <label className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-200 hover:bg-slate-100 rounded-md cursor-pointer">
                <Upload className="w-3.5 h-3.5" />
                <span>{form.photo_url ? 'Change Photo' : 'Choose Photo'}</span>
                <input
                  type="file"
                  accept="image/png,image/jpeg,image/webp"
                  className="hidden"
                  onChange={handlePhotoUpload}
                />
              </label>
              <p className="text-[11px] text-slate-500">JPG, PNG or WebP · Max 2 MB</p>
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3 p-3 bg-slate-50 border border-slate-200 rounded-lg">
            <div className="flex items-center gap-3 min-w-0">
              <div className="w-28 h-12 rounded-md border border-slate-200 bg-white flex items-center justify-center px-2 shrink-0">
                {form.signature_url ? (
                  <img
                    src={form.signature_url}
                    alt="Staff signature preview"
                    className="max-h-10 max-w-full object-contain"
                  />
                ) : (
                  <span className="text-[10px] text-slate-400">No signature</span>
                )}
              </div>
              <div className="min-w-0">
                <p className="text-xs font-medium text-slate-800">Official Digital Signature</p>
                <p className="text-[11px] text-slate-500">
                  Used on assigned receipts, payslips &amp; PDFs · PNG/JPG up to 1.5 MB
                </p>
              </div>
            </div>
            <div className="flex items-center gap-2">
              <label className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-200 hover:bg-slate-100 rounded-md cursor-pointer">
                <Upload className="w-3.5 h-3.5" />
                <span>{form.signature_url ? 'Change Signature' : 'Upload Signature'}</span>
                <input
                  type="file"
                  accept="image/png,image/jpeg,image/webp"
                  className="hidden"
                  onChange={handleSignatureUpload}
                />
              </label>
              {form.signature_url && (
                <button
                  type="button"
                  onClick={() => setForm((prev) => ({ ...prev, signature_url: '' }))}
                  className="px-2.5 py-1.5 text-xs font-medium text-red-700 bg-red-50 hover:bg-red-100 rounded-md"
                >
                  Clear
                </button>
              )}
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">First Name *</label>
              <input
                required
                type="text"
                value={form.first_name}
                onChange={(e) => setForm({ ...form, first_name: e.target.value })}
                className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Last Name *</label>
              <input
                required
                type="text"
                value={form.last_name}
                onChange={(e) => setForm({ ...form, last_name: e.target.value })}
                className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Email *</label>
              <input
                required
                type="email"
                value={form.email}
                onChange={(e) => setForm({ ...form, email: e.target.value })}
                className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Phone</label>
              <input
                type="text"
                value={form.phone}
                onChange={(e) => setForm({ ...form, phone: e.target.value })}
                className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Staff Category</label>
              <select
                value={form.staff_type}
                onChange={(e) => setForm({ ...form, staff_type: e.target.value as StaffType })}
                className="w-full px-3 py-2 text-sm bg-white border border-slate-200 rounded-lg"
              >
                <option value="Teaching">Teaching Staff</option>
                <option value="Non-Teaching">Non-Teaching Staff</option>
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Department</label>
              <input
                required
                type="text"
                value={form.department}
                onChange={(e) => setForm({ ...form, department: e.target.value })}
                className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Designation</label>
              <input
                type="text"
                value={form.designation}
                onChange={(e) => setForm({ ...form, designation: e.target.value })}
                placeholder="e.g. Bursar, Class Teacher, Security Officer"
                className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Qualification</label>
              <input
                type="text"
                value={form.qualification}
                onChange={(e) => setForm({ ...form, qualification: e.target.value })}
                placeholder="e.g. B.Ed., HND Accounting"
                className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Hire Date</label>
              <input
                type="date"
                value={form.hire_date}
                onChange={(e) => setForm({ ...form, hire_date: e.target.value })}
                className="w-full px-3 py-2 text-sm font-mono border border-slate-200 rounded-lg"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Monthly Base Salary (GH₵)</label>
              <input
                type="number"
                min={0}
                value={form.base_salary}
                onChange={(e) => setForm({ ...form, base_salary: e.target.value })}
                className="w-full px-3 py-2 text-sm font-mono border border-slate-200 rounded-lg"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Employment Status</label>
              <select
                value={form.status}
                onChange={(e) => setForm({ ...form, status: e.target.value as TeacherStatus })}
                className="w-full px-3 py-2 text-sm bg-white border border-slate-200 rounded-lg"
              >
                <option value="Active">Active</option>
                <option value="Sabbatical">Sabbatical / Leave</option>
              </select>
            </div>
          </div>
          <div className="flex justify-end gap-2 pt-3 border-t border-slate-200">
            <button type="button" onClick={() => setFormOpen(false)} className="px-4 py-2 text-xs text-slate-700">
              Cancel
            </button>
            <button
              type="submit"
              disabled={submitting}
              className="px-4 py-2 text-xs font-semibold text-white bg-[#047857] hover:bg-[#065f46] rounded-lg"
            >
              {submitting ? 'Saving...' : 'Save Staff Member'}
            </button>
          </div>
        </form>
      </Modal>

      {/* Complete Worker / Staff Profile Drawer */}
      <Drawer
        open={profileOpen}
        onClose={() => setProfileOpen(false)}
        title={
          profileData
            ? `${profileData.teacher.first_name} ${profileData.teacher.last_name}`
            : 'Staff & Worker Profile'
        }
        subtitle={
          profileData
            ? `${profileData.teacher.employee_code} · ${profileData.teacher.staff_type} · ${profileData.teacher.designation}`
            : 'Loading worker dossier...'
        }
      >
        {profileLoading || !profileData ? (
          <div className="space-y-4 animate-pulse">
            <div className="h-24 bg-slate-100 rounded-lg" />
            <div className="h-44 bg-slate-100 rounded-lg" />
          </div>
        ) : (
          <div className="space-y-6">
            <div className="flex items-center gap-4 p-4 bg-slate-50 border border-slate-200 rounded-lg">
              <div
                className="cursor-pointer hover:opacity-80 transition-opacity inline-block"
                onClick={() => setZoomImage({ url: profileData.teacher.photo_url, title: `${profileData.teacher.first_name} ${profileData.teacher.last_name}`, subtitle: `Staff Code: ${profileData.teacher.employee_code} · ${profileData.teacher.designation}` })}
                title="Click to zoom passport photo"
              >
                <Avatar
                  name={`${profileData.teacher.first_name} ${profileData.teacher.last_name}`}
                  photoUrl={profileData.teacher.photo_url}
                  size="lg"
                />
              </div>
              <div className="min-w-0 flex-1">
                <p className="font-display text-base font-bold text-slate-900 truncate">
                  {profileData.teacher.first_name} {profileData.teacher.last_name}
                </p>
                <p className="text-xs text-slate-600 mt-0.5">
                  {profileData.teacher.designation} · {profileData.teacher.department}
                </p>
                <div className="mt-1.5 flex flex-wrap items-center gap-2 text-xs">
                  <span className="font-mono font-semibold text-[#047857]">
                    {profileData.teacher.employee_code}
                  </span>
                  <span className="text-slate-300">·</span>
                  <span className="font-medium text-slate-700">{profileData.teacher.staff_type}</span>
                  <span className="text-slate-300">·</span>
                  <span className="font-medium text-emerald-700">{profileData.teacher.status}</span>
                </div>
              </div>
            </div>

            <div className="grid grid-cols-3 border border-slate-200 rounded-lg divide-x divide-slate-200">
              <div className="p-3.5">
                <p className="text-xs text-slate-500">Base Salary</p>
                <p className="mt-1 text-sm font-mono font-bold text-slate-900 tabular-nums">
                  {formatMoney(profileData.teacher.base_salary || 0)}
                </p>
              </div>
              <div className="p-3.5">
                <p className="text-xs text-slate-500">Subjects Taught</p>
                <p className="mt-1 text-sm font-mono font-bold text-slate-900 tabular-nums">
                  {profileData.assignedCourses.length}
                </p>
              </div>
              <div className="p-3.5">
                <p className="text-xs text-slate-500">Homeroom Classes</p>
                <p className="mt-1 text-sm font-mono font-bold text-slate-900 tabular-nums">
                  {profileData.homeroomClasses.length}
                </p>
              </div>
            </div>

            <div>
              <h3 className="text-xs font-semibold text-slate-900 uppercase tracking-wider mb-2">
                Contact &amp; Employment Details
              </h3>
              <dl className="grid grid-cols-2 gap-y-2.5 gap-x-4 text-sm border-t border-slate-200 pt-3">
                <div>
                  <dt className="text-xs text-slate-500">Work Email</dt>
                  <dd className="text-xs font-mono text-slate-900 break-all">{profileData.teacher.email}</dd>
                </div>
                <div>
                  <dt className="text-xs text-slate-500">Phone</dt>
                  <dd className="text-xs font-mono text-slate-900">{profileData.teacher.phone || '—'}</dd>
                </div>
                <div>
                  <dt className="text-xs text-slate-500">Qualification</dt>
                  <dd className="text-xs text-slate-900">{profileData.teacher.qualification || '—'}</dd>
                </div>
                <div>
                  <dt className="text-xs text-slate-500">Hire Date</dt>
                  <dd className="text-xs font-mono text-slate-900">{profileData.teacher.hire_date || '—'}</dd>
                </div>
              </dl>
              <div className="mt-3 p-3 rounded-lg bg-slate-50 border border-slate-200 flex items-center justify-between gap-3">
                <span className="text-xs font-medium text-slate-600">Official Digital Signature</span>
                {profileData.teacher.signature_url ? (
                  <img
                    src={profileData.teacher.signature_url}
                    alt={`${profileData.teacher.first_name} signature`}
                    className="h-10 max-w-[160px] object-contain bg-white border border-slate-200 rounded px-2 py-0.5"
                  />
                ) : (
                  <span className="text-[11px] text-slate-400">Not uploaded yet</span>
                )}
              </div>
            </div>

            {profileData.homeroomClasses.length > 0 && (
              <div>
                <h3 className="text-xs font-semibold text-slate-900 uppercase tracking-wider mb-2 flex items-center gap-1.5">
                  <Layers className="w-3.5 h-3.5 text-[#047857]" />
                  <span>Assigned Homeroom Classes</span>
                </h3>
                <div className="border border-slate-200 rounded-lg divide-y divide-slate-200">
                  {profileData.homeroomClasses.map((cls) => (
                    <div key={cls.id} className="px-4 py-2.5 flex items-center justify-between text-xs">
                      <span className="font-semibold text-slate-900">
                        {cls.name} · Section {cls.section}
                      </span>
                      <span className="font-mono text-slate-600">
                        {cls.student_count ?? 0} / {cls.capacity} students
                      </span>
                    </div>
                  ))}
                </div>
              </div>
            )}

            <div>
              <h3 className="text-xs font-semibold text-slate-900 uppercase tracking-wider mb-2 flex items-center gap-1.5">
                <BookOpen className="w-3.5 h-3.5 text-[#047857]" />
                <span>Assigned Subjects</span>
              </h3>
              {profileData.assignedCourses.length === 0 ? (
                <p className="text-xs text-slate-500 border-t border-slate-200 pt-2">
                  No teaching subjects assigned ({profileData.teacher.staff_type} role).
                </p>
              ) : (
                <div className="border border-slate-200 rounded-lg divide-y divide-slate-200">
                  {profileData.assignedCourses.map((c) => (
                    <div key={c.id} className="px-4 py-2.5 flex items-center justify-between text-xs">
                      <div>
                        <p className="font-semibold text-slate-900">{c.title}</p>
                        <p className="text-slate-500">
                          {c.course_code} · {c.grade_level} · {c.room}
                        </p>
                      </div>
                      <span className="font-mono text-slate-600">{c.enrolled_count ?? 0} learners</span>
                    </div>
                  ))}
                </div>
              )}
            </div>

            {profileData.payrollHistory.length > 0 && (
              <div>
                <h3 className="text-xs font-semibold text-slate-900 uppercase tracking-wider mb-2 flex items-center gap-1.5">
                  <Wallet className="w-3.5 h-3.5 text-[#047857]" />
                  <span>Recent Payroll History</span>
                </h3>
                <div className="border border-slate-200 rounded-lg divide-y divide-slate-200">
                  {profileData.payrollHistory.map((p) => (
                    <div key={p.id} className="px-4 py-2.5 flex items-center justify-between text-xs">
                      <div>
                        <span className="font-mono font-semibold text-slate-900">{p.pay_month}</span>
                        <span className="ml-2 text-slate-500">
                          Basic {formatMoney(p.basic_salary)}
                        </span>
                      </div>
                      <div className="text-right">
                        <span className="font-mono font-bold text-slate-900">{formatMoney(p.net_pay)}</span>
                        <span
                          className={`ml-2 font-medium ${
                            p.status === 'Paid' ? 'text-emerald-700' : 'text-amber-700'
                          }`}
                        >
                          {p.status}
                        </span>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            )}

            <div className="pt-2 border-t border-slate-200 flex flex-wrap justify-end gap-2">
              {canEdit && (
                <button
                  type="button"
                  onClick={() => {
                    const teacher = profileData.teacher;
                    setProfileOpen(false);
                    openEdit(teacher);
                  }}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-lg"
                >
                  <Pencil className="w-3.5 h-3.5" />
                  <span>Edit Profile</span>
                </button>
              )}
              <button
                type="button"
                onClick={() => setQrStaff(profileData.teacher)}
                className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-[#047857] hover:bg-[#065f46] rounded-lg"
              >
                <QrCode className="w-4 h-4" />
                <span>Staff QR ID Card</span>
              </button>
            </div>
          </div>
        )}
      </Drawer>

      {/* Staff QR ID Badge Modal */}
      <Modal
        open={Boolean(qrStaff)}
        onClose={() => setQrStaff(null)}
        title="Staff &amp; Worker ID Badge"
        subtitle="Live preview, PNG download, and print with staff photo, school crest, and QR code"
        maxWidth="max-w-xl"
      >
        {qrStaff && (
          <div className="space-y-4">
            <div className="p-4 bg-slate-50 border border-slate-200 rounded-xl">
              <IdCardPreviewCard
                subject={teacherToCardSubject(qrStaff)}
                school={effectiveSchool}
                design={cardDesign}
                qrDataUrl={qrImageUrl}
              />
            </div>
            <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-slate-200">
              <div>
                {onOpenIdDesigner && (
                  <button
                    type="button"
                    onClick={() => {
                      setQrStaff(null);
                      onOpenIdDesigner();
                    }}
                    className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-[#047857] bg-emerald-50 hover:bg-emerald-100 rounded-lg whitespace-nowrap"
                  >
                    <Palette className="w-4 h-4" />
                    <span>Customize ID Design</span>
                  </button>
                )}
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  disabled={!qrImageUrl || exportingCard}
                  onClick={async () => {
                    setExportingCard(true);
                    try {
                      await downloadIdCardPng(
                        teacherToCardSubject(qrStaff),
                        effectiveSchool,
                        cardDesign,
                        qrImageUrl
                      );
                    } finally {
                      setExportingCard(false);
                    }
                  }}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-200 hover:bg-slate-50 rounded-lg disabled:opacity-50"
                >
                  <Download className="w-4 h-4" />
                  <span>Download PNG</span>
                </button>
                <button
                  type="button"
                  disabled={!qrImageUrl || exportingCard}
                  onClick={async () => {
                    setExportingCard(true);
                    try {
                      await printIdCardsHtml([teacherToCardSubject(qrStaff)], effectiveSchool, cardDesign);
                    } finally {
                      setExportingCard(false);
                    }
                  }}
                  className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-[#047857] hover:bg-[#065f46] rounded-lg disabled:opacity-50"
                >
                  <Printer className="w-4 h-4" />
                  <span>Print ID Card</span>
                </button>
              </div>
            </div>
          </div>
        )}
      </Modal>

      <ImageZoomModal
        open={Boolean(zoomImage)}
        onClose={() => setZoomImage(null)}
        imageUrl={zoomImage?.url}
        title={zoomImage?.title || ''}
        subtitle={zoomImage?.subtitle}
      />
    </div>
  );
}

export function PayrollView({
  isAdmin = false,
  canCreate,
  canApprove,
  school,
}: {
  isAdmin?: boolean;
  canCreate?: boolean;
  canApprove?: boolean;
  school?: School | null;
}) {
  const allowGenerate = canCreate ?? isAdmin;
  const allowPay = canApprove ?? isAdmin;
  const [month, setMonth] = useState(new Date().toISOString().slice(0, 7));
  const [records, setRecords] = useState<PayrollRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [generating, setGenerating] = useState(false);

  const loadPayroll = useCallback(async () => {
    setLoading(true);
    try {
      setRecords(await api.getPayroll(month));
    } finally {
      setLoading(false);
    }
  }, [month]);

  useEffect(() => {
    loadPayroll();
  }, [loadPayroll]);

  async function handleGenerate() {
    setGenerating(true);
    try {
      await api.generatePayroll(month);
      await loadPayroll();
    } finally {
      setGenerating(false);
    }
  }

  async function handlePay(id: number) {
    await api.paySalary(id);
    await loadPayroll();
  }

  const totalPayroll = records.reduce((sum, r) => sum + r.net_pay, 0);
  const paidPayroll = records.filter((r) => r.status === 'Paid').reduce((sum, r) => sum + r.net_pay, 0);

  return (
    <div className="space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="flex items-center gap-3">
          <input
            type="month"
            value={month}
            onChange={(e) => setMonth(e.target.value)}
            className="px-3 py-2 text-sm font-mono bg-white border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#047857]"
          />
          <span className="text-xs text-slate-500">
            Paid: <strong className="font-mono text-[#047857]">{formatMoney(paidPayroll)}</strong> /{' '}
            <strong className="font-mono text-slate-900">{formatMoney(totalPayroll)}</strong>
          </span>
        </div>

        {allowGenerate && (
          <button
            type="button"
            onClick={handleGenerate}
            disabled={generating}
            className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-[#047857] hover:bg-[#065f46] rounded-lg whitespace-nowrap shrink-0 disabled:opacity-50"
          >
            <Wallet className="w-4 h-4" />
            <span>{generating ? 'Generating...' : 'Generate Monthly Payroll'}</span>
          </button>
        )}
      </div>

      <div className="bg-white border border-slate-200 rounded-lg overflow-hidden">
        {loading ? (
          <div className="p-6 text-sm text-slate-500">Loading payroll sheet...</div>
        ) : records.length === 0 ? (
          <div className="py-12 text-center text-xs text-slate-500">
            No payroll entries generated for {month}. Click Generate Monthly Payroll to compute staff salaries.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50/70 text-xs font-medium text-slate-500">
                  <th className="py-2.5 px-4">Staff Code</th>
                  <th className="py-2.5 px-4">Staff Member</th>
                  <th className="py-2.5 px-4">Category</th>
                  <th className="py-2.5 px-4 text-right">Basic</th>
                  <th className="py-2.5 px-4 text-right">Allowances</th>
                  <th className="py-2.5 px-4 text-right">Deductions</th>
                  <th className="py-2.5 px-4 text-right">Net Pay</th>
                  <th className="py-2.5 px-4">Status</th>
                  <th className="py-2.5 px-4 text-right">Payslip &amp; Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200 text-sm">
                {records.map((rec) => (
                  <tr key={rec.id} className="hover:bg-slate-50">
                    <td className="py-2.5 px-4 font-mono text-xs text-slate-600 whitespace-nowrap">
                      {rec.employee_code}
                    </td>
                    <td className="py-2.5 px-4 whitespace-nowrap">
                      <div className="flex items-center gap-3">
                        <Avatar name={rec.staff_name} photoUrl={rec.photo_url} size="sm" />
                        <div className="min-w-0">
                          <span className="font-medium text-slate-900">{rec.staff_name}</span>
                          <span className="block text-xs text-slate-500">{rec.designation}</span>
                        </div>
                      </div>
                    </td>
                    <td className="py-2.5 px-4 text-xs text-slate-700 whitespace-nowrap">{rec.staff_type}</td>
                    <td className="py-2.5 px-4 text-right font-mono text-xs tabular-nums">
                      {formatMoney(rec.basic_salary)}
                    </td>
                    <td className="py-2.5 px-4 text-right font-mono text-xs tabular-nums text-emerald-700">
                      +{formatMoney(rec.allowances)}
                    </td>
                    <td className="py-2.5 px-4 text-right font-mono text-xs tabular-nums text-slate-600">
                      -{formatMoney(rec.deductions)}
                    </td>
                    <td className="py-2.5 px-4 text-right font-mono text-xs font-bold tabular-nums text-slate-900">
                      {formatMoney(rec.net_pay)}
                    </td>
                    <td className="py-2.5 px-4 whitespace-nowrap">
                      {rec.status === 'Paid' ? (
                        <span className="inline-flex items-center gap-1 text-xs font-medium text-emerald-700">
                          <CheckCircle2 className="w-3.5 h-3.5" />
                          <span>Paid {rec.paid_at ? `· ${rec.paid_at}` : ''}</span>
                        </span>
                      ) : (
                        <span className="inline-flex items-center gap-1 text-xs font-medium text-amber-700">
                          <Clock className="w-3.5 h-3.5" />
                          <span>Pending</span>
                        </span>
                      )}
                    </td>
                    <td className="py-2.5 px-4 text-right whitespace-nowrap">
                      <div className="inline-flex items-center gap-1.5 justify-end">
                        <button
                          type="button"
                          onClick={() => downloadStaffPayslipPdf(school, rec)}
                          className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 rounded"
                          title="Export official staff payslip PDF with Headmaster & Payroll Officer signatures"
                        >
                          <Download className="w-3.5 h-3.5" />
                          <span>Payslip PDF</span>
                        </button>
                        {allowPay && rec.status !== 'Paid' && (
                          <button
                            type="button"
                            onClick={() => handlePay(rec.id)}
                            className="px-2.5 py-1 text-xs font-semibold text-[#047857] bg-emerald-50 hover:bg-emerald-100 rounded"
                          >
                            Mark Paid
                          </button>
                        )}
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}

