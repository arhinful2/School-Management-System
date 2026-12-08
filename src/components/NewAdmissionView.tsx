import React, { useEffect, useState } from 'react';
import {
  Bus,
  Camera,
  CheckCircle2,
  CreditCard,
  FileText,
  GraduationCap,
  Lock,
  MessageSquare,
  Phone,
  Search,
  Upload,
  UserPlus,
  X,
} from 'lucide-react';
import { api } from '../api';
import type { AdmissionEnquiry, School, Student, StudentStatus } from '../types';
import { readImageFileAsDataUrl } from '../utils/format';
import { downloadAdmissionLetterPdf } from '../utils/schoolPdf';

interface NewAdmissionViewProps {
  school?: School | null;
  activeClassNames: string[];
  prefillEnquiry?: AdmissionEnquiry | null;
  onSuccess: () => void;
  onCancel: () => void;
}

const initialForm = {
  student_code: '',
  admission_form_no: '',
  pen_no: '',
  first_name: '',
  last_name: '',
  guardian_name: '',
  mother_name: '',
  date_of_birth: '2014-05-12',
  gender: 'Female',
  blood_group: '',
  national_id: '',
  grade_level: 'Basic 4',
  section: 'B',
  status: 'Active' as StudentStatus,
  enrollment_date: new Date().toISOString().slice(0, 10),
  category: 'General',
  religion: '',
  nationality: 'Ghanaian',
  phone: '',
  alt_phone: '',
  email: '',
  address: '',
  district: '',
  state_region: '',
  pin_code: '',
  transport_fee: '0',
  photo_url: '',
  remarks: '',
  portal_password: '',
};

export function NewAdmissionView({ school, activeClassNames, prefillEnquiry, onSuccess, onCancel }: NewAdmissionViewProps) {
  const defaultClass = activeClassNames[0] || 'Basic 4';
  const [form, setForm] = useState({ ...initialForm, grade_level: defaultClass });
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [createdCode, setCreatedCode] = useState<string | null>(null);
  const [createdStudent, setCreatedStudent] = useState<Student | null>(null);
  const [lookingUp, setLookingUp] = useState(false);
  const [lookupStatus, setLookupStatus] = useState<{ ok: boolean; text: string } | null>(null);
  const [photoError, setPhotoError] = useState<string | null>(null);
  const [existingStudents, setExistingStudents] = useState<Student[]>([]);
  const [siblingOfStudentId, setSiblingOfStudentId] = useState<number>(0);

  useEffect(() => {
    api
      .getStudents()
      .then((list) => setExistingStudents(Array.isArray(list) ? list.filter((s) => s.is_archived !== 1) : []))
      .catch(() => {});
  }, []);

  useEffect(() => {
    if (activeClassNames.length > 0 && !activeClassNames.includes(form.grade_level)) {
      setForm((prev) => ({ ...prev, grade_level: activeClassNames[0] }));
    }
  }, [activeClassNames, form.grade_level]);

  useEffect(() => {
    if (prefillEnquiry) {
      const parts = prefillEnquiry.student_name.trim().split(/\s+/);
      const firstName = parts[0] || '';
      const lastName = parts.slice(1).join(' ') || 'Student';
      setForm((prev) => ({
        ...prev,
        admission_form_no: prefillEnquiry.enquiry_no,
        first_name: firstName,
        last_name: lastName,
        guardian_name: prefillEnquiry.guardian_name,
        phone: prefillEnquiry.phone,
        email: prefillEnquiry.email || prev.email,
        grade_level: prefillEnquiry.target_grade || prev.grade_level,
        remarks: prefillEnquiry.notes || prev.remarks,
      }));
    }
  }, [prefillEnquiry]);

  async function handleEnquiryLookup(rawNo?: string) {
    const code = (rawNo ?? form.admission_form_no).trim();
    if (!code) {
      setLookupStatus(null);
      return;
    }
    setLookingUp(true);
    setLookupStatus(null);
    try {
      const enq = await api.lookupEnquiry(code);
      const parts = enq.student_name.trim().split(/\s+/);
      const firstName = parts[0] || '';
      const lastName = parts.slice(1).join(' ') || 'Student';
      setForm((prev) => ({
        ...prev,
        admission_form_no: enq.enquiry_no,
        first_name: firstName,
        last_name: lastName,
        guardian_name: enq.guardian_name || prev.guardian_name,
        phone: enq.phone || prev.phone,
        email: enq.email || prev.email,
        grade_level: enq.target_grade && activeClassNames.includes(enq.target_grade) ? enq.target_grade : prev.grade_level,
        remarks: enq.notes || prev.remarks,
      }));
      setLookupStatus({ ok: true, text: `Auto-filled from ${enq.enquiry_no} (${enq.student_name})` });
    } catch (err: unknown) {
      setLookupStatus({
        ok: false,
        text: err instanceof Error ? err.message : `No enquiry found for ${code}`,
      });
    } finally {
      setLookingUp(false);
    }
  }

  async function handlePhotoSelected(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    setPhotoError(null);
    try {
      const dataUrl = await readImageFileAsDataUrl(file, 2 * 1024 * 1024);
      const uploaded = await api
        .uploadStorageAsset({
          category: 'students',
          data_url: dataUrl,
          file_name: file.name,
        })
        .catch(() => ({ url: dataUrl }));
      setForm((prev) => ({ ...prev, photo_url: uploaded.url }));
    } catch (err: unknown) {
      setPhotoError(err instanceof Error ? err.message : 'Unable to load selected photo.');
    }
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setSubmitting(true);
    setError(null);
    try {
      const created = await api.createStudent({
        student_code: form.student_code || undefined,
        admission_form_no: form.admission_form_no,
        pen_no: form.pen_no.trim() || undefined,
        first_name: form.first_name,
        last_name: form.last_name,
        guardian_name: form.guardian_name,
        mother_name: form.mother_name,
        date_of_birth: form.date_of_birth,
        gender: form.gender,
        blood_group: form.blood_group,
        national_id: form.national_id,
        grade_level: form.grade_level,
        section: form.section,
        status: form.status,
        enrollment_date: form.enrollment_date,
        category: form.category,
        religion: form.religion,
        nationality: form.nationality,
        phone: form.phone,
        alt_phone: form.alt_phone,
        guardian_phone: form.alt_phone || form.phone,
        email: form.email,
        address: form.address,
        district: form.district,
        state_region: form.state_region,
        pin_code: form.pin_code,
        transport_fee: Number(form.transport_fee || 0),
        photo_url: form.photo_url,
        remarks: form.remarks,
        portal_password: form.portal_password || undefined,
        sibling_of_student_id: siblingOfStudentId || undefined,
      });
      if (prefillEnquiry) {
        await api.updateEnquiryStatus(prefillEnquiry.id, 'Admitted');
      }
      setCreatedCode(created.student_code);
      setCreatedStudent(created);
      setLookupStatus(null);
      setSiblingOfStudentId(0);
      setForm({ ...initialForm, grade_level: defaultClass });
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Unable to register student');
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <form onSubmit={handleSubmit} className="space-y-6">
      {createdCode && (
        <div className="bg-emerald-50 border border-emerald-200 text-emerald-900 px-4 py-3 rounded-lg flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2 text-sm">
            <CheckCircle2 className="w-4 h-4 text-[#047857] shrink-0" />
            <span>
              Student admitted successfully with Admission ID{' '}
              <strong className="font-mono">{createdCode}</strong> and auto-enrolled in class subjects.
            </span>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            {createdStudent && (
              <button
                type="button"
                onClick={() => void downloadAdmissionLetterPdf({ school, student: createdStudent })}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-[#047857] bg-white border border-emerald-300 hover:bg-emerald-100 rounded-md whitespace-nowrap"
              >
                <FileText className="w-3.5 h-3.5" />
                <span>Admission Letter (PDF)</span>
              </button>
            )}
            <button
              type="button"
              onClick={onSuccess}
              className="px-3 py-1.5 text-xs font-semibold text-white bg-[#047857] hover:bg-[#065f46] rounded-md whitespace-nowrap"
            >
              View All Students
            </button>
          </div>
        </div>
      )}

      {error && (
        <div className="bg-red-50 border border-red-200 text-red-800 text-sm px-4 py-3 rounded-lg">
          {error}
        </div>
      )}

      {/* Section 1: Basic Information */}
      <section className="bg-white border border-slate-200 rounded-lg p-6 space-y-5">
        <div className="flex items-center gap-2 border-b border-slate-200 pb-3">
          <CreditCard className="w-4 h-4 text-[#047857]" />
          <h2 className="font-display text-sm font-semibold text-slate-900">Basic Information</h2>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4">
          <div className="lg:col-span-2">
            <label className="block text-[11px] font-semibold uppercase tracking-wider text-slate-600 mb-1">
              ADM NO (Leave blank for auto-ID)
            </label>
            <input
              type="text"
              value={form.student_code}
              onChange={(e) => setForm({ ...form, student_code: e.target.value })}
              placeholder="e.g. ADM-26-1022"
              className="w-full px-3 py-2 text-sm font-mono border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#047857]"
            />
          </div>

          <div className="lg:col-span-2">
            <label className="block text-[11px] font-semibold uppercase tracking-wider text-slate-600 mb-1">
              Admission Form / Enquiry No (Optional)
            </label>
            <div className="flex items-center gap-2">
              <input
                type="text"
                value={form.admission_form_no}
                onChange={(e) => setForm({ ...form, admission_form_no: e.target.value })}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') {
                    e.preventDefault();
                    handleEnquiryLookup();
                  }
                }}
                onBlur={() => {
                  if (form.admission_form_no.trim().length >= 3 && !form.first_name) {
                    handleEnquiryLookup();
                  }
                }}
                placeholder="e.g. ENQ-2026-01 (press Enter or Lookup)"
                className="w-full px-3 py-2 text-sm font-mono border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#047857]"
              />
              <button
                type="button"
                onClick={() => handleEnquiryLookup()}
                disabled={lookingUp || !form.admission_form_no.trim()}
                className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold text-[#047857] bg-emerald-50 hover:bg-emerald-100 border border-emerald-200 rounded-lg whitespace-nowrap shrink-0 disabled:opacity-50"
              >
                <Search className="w-3.5 h-3.5" />
                <span>{lookingUp ? 'Checking...' : 'Lookup'}</span>
              </button>
            </div>
            {lookupStatus && (
              <p className={`mt-1 text-xs ${lookupStatus.ok ? 'text-[#047857]' : 'text-amber-700'}`}>
                {lookupStatus.text}
              </p>
            )}
          </div>

          <div className="lg:col-span-2">
            <label className="block text-[11px] font-semibold uppercase tracking-wider text-slate-600 mb-1">
              First Name *
            </label>
            <input
              required
              type="text"
              value={form.first_name}
              onChange={(e) => setForm({ ...form, first_name: e.target.value })}
              placeholder="Student first name"
              className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#047857]"
            />
          </div>

          <div className="lg:col-span-2">
            <label className="block text-[11px] font-semibold uppercase tracking-wider text-slate-600 mb-1">
              Last / Surname *
            </label>
            <input
              required
              type="text"
              value={form.last_name}
              onChange={(e) => setForm({ ...form, last_name: e.target.value })}
              placeholder="Student surname"
              className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#047857]"
            />
          </div>

          <div className="lg:col-span-2">
            <label className="block text-[11px] font-semibold uppercase tracking-wider text-slate-600 mb-1">
              Father&apos;s / Guardian&apos;s Name *
            </label>
            <input
              required
              type="text"
              value={form.guardian_name}
              onChange={(e) => setForm({ ...form, guardian_name: e.target.value })}
              placeholder="Father or primary guardian name"
              className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#047857]"
            />
          </div>

          <div className="lg:col-span-2">
            <label className="block text-[11px] font-semibold uppercase tracking-wider text-slate-600 mb-1">
              Mother&apos;s Name
            </label>
            <input
              type="text"
              value={form.mother_name}
              onChange={(e) => setForm({ ...form, mother_name: e.target.value })}
              placeholder="Mother's full name"
              className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#047857]"
            />
          </div>

          <div>
            <label className="block text-[11px] font-semibold uppercase tracking-wider text-slate-600 mb-1">
              Date of Birth
            </label>
            <input
              type="date"
              value={form.date_of_birth}
              onChange={(e) => setForm({ ...form, date_of_birth: e.target.value })}
              className="w-full px-3 py-2 text-sm font-mono border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#047857]"
            />
          </div>

          <div>
            <label className="block text-[11px] font-semibold uppercase tracking-wider text-slate-600 mb-1">
              Gender
            </label>
            <select
              value={form.gender}
              onChange={(e) => setForm({ ...form, gender: e.target.value })}
              className="w-full px-3 py-2 text-sm bg-white border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#047857]"
            >
              <option>Female</option>
              <option>Male</option>
              <option>Other</option>
            </select>
          </div>

          <div>
            <label className="block text-[11px] font-semibold uppercase tracking-wider text-slate-600 mb-1">
              Blood Group
            </label>
            <select
              value={form.blood_group}
              onChange={(e) => setForm({ ...form, blood_group: e.target.value })}
              className="w-full px-3 py-2 text-sm bg-white border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#047857]"
            >
              <option value="">Select</option>
              <option>O+</option>
              <option>O-</option>
              <option>A+</option>
              <option>A-</option>
              <option>B+</option>
              <option>AB+</option>
            </select>
          </div>

          <div>
            <label className="block text-[11px] font-semibold uppercase tracking-wider text-slate-600 mb-1">
              National / Student Reg ID
            </label>
            <input
              type="text"
              value={form.national_id}
              onChange={(e) => setForm({ ...form, national_id: e.target.value })}
              placeholder="National or birth reg no."
              className="w-full px-3 py-2 text-sm font-mono border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#047857]"
            />
          </div>

          <div className="lg:col-span-2">
            <label className="block text-[11px] font-semibold uppercase tracking-wider text-slate-600 mb-1">
              PEN No (Optional)
            </label>
            <input
              type="text"
              value={form.pen_no}
              onChange={(e) => setForm({ ...form, pen_no: e.target.value })}
              placeholder="Permanent Education Number (leave blank if not issued)"
              className="w-full px-3 py-2 text-sm font-mono border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#047857]"
            />
            <p className="mt-1 text-[11px] text-slate-500">
              Each student has a unique PEN number within your school when assigned.
            </p>
          </div>

          <div className="lg:col-span-2">
            <label className="block text-[11px] font-semibold uppercase tracking-wider text-slate-600 mb-1">
              Sibling of Existing Student (Optional Family Link)
            </label>
            <select
              value={siblingOfStudentId}
              onChange={(e) => {
                const sid = Number(e.target.value || 0);
                setSiblingOfStudentId(sid);
                const ref = existingStudents.find((s) => s.id === sid);
                if (ref) {
                  setForm((prev) => ({
                    ...prev,
                    guardian_name: prev.guardian_name || ref.guardian_name || '',
                    mother_name: prev.mother_name || ref.mother_name || '',
                    phone: prev.phone || ref.guardian_phone || ref.phone || '',
                    alt_phone: prev.alt_phone || ref.guardian_phone || '',
                    address: prev.address || ref.address || '',
                  }));
                }
              }}
              className="w-full px-3 py-2 text-sm bg-white border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#047857]"
            >
              <option value={0}>— Not linked to an existing sibling —</option>
              {existingStudents.slice(0, 150).map((s) => (
                <option key={s.id} value={s.id}>
                  {s.first_name} {s.last_name} ({s.student_code} · {s.grade_level}) — Guardian: {s.guardian_name || 'N/A'}
                </option>
              ))}
            </select>
            <p className="mt-1 text-[11px] text-slate-500">
              Selecting a sibling copies guardian contacts and links this child to the same Parent Portal login automatically.
            </p>
          </div>
        </div>
      </section>

      {/* Section 2: Class & Admission */}
      <section className="bg-white border border-slate-200 rounded-lg p-6 space-y-5">
        <div className="flex items-center gap-2 border-b border-slate-200 pb-3">
          <GraduationCap className="w-4 h-4 text-[#047857]" />
          <h2 className="font-display text-sm font-semibold text-slate-900">Class &amp; Admission</h2>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4">
          <div className="lg:col-span-2">
            <label className="block text-[11px] font-semibold uppercase tracking-wider text-slate-600 mb-1">
              Class / Basic *
            </label>
            <select
              value={form.grade_level}
              onChange={(e) => setForm({ ...form, grade_level: e.target.value })}
              className="w-full px-3 py-2 text-sm bg-white border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#047857]"
            >
              {(activeClassNames.length > 0 ? activeClassNames : ['Basic 4']).map((cls) => (
                <option key={cls} value={cls}>
                  {cls}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="block text-[11px] font-semibold uppercase tracking-wider text-slate-600 mb-1">
              Section
            </label>
            <select
              value={form.section}
              onChange={(e) => setForm({ ...form, section: e.target.value })}
              className="w-full px-3 py-2 text-sm bg-white border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#047857]"
            >
              <option>A</option>
              <option>B</option>
              <option>C</option>
            </select>
          </div>

          <div>
            <label className="block text-[11px] font-semibold uppercase tracking-wider text-slate-600 mb-1">
              Status
            </label>
            <select
              value={form.status}
              onChange={(e) => setForm({ ...form, status: e.target.value as StudentStatus })}
              className="w-full px-3 py-2 text-sm bg-white border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#047857]"
            >
              <option value="Active">Active</option>
              <option value="On Leave">On Leave</option>
              <option value="Graduated">Graduated</option>
            </select>
          </div>

          <div>
            <label className="block text-[11px] font-semibold uppercase tracking-wider text-slate-600 mb-1">
              Admission Date
            </label>
            <input
              type="date"
              value={form.enrollment_date}
              onChange={(e) => setForm({ ...form, enrollment_date: e.target.value })}
              className="w-full px-3 py-2 text-sm font-mono border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#047857]"
            />
          </div>

          <div>
            <label className="block text-[11px] font-semibold uppercase tracking-wider text-slate-600 mb-1">
              Category
            </label>
            <select
              value={form.category}
              onChange={(e) => setForm({ ...form, category: e.target.value })}
              className="w-full px-3 py-2 text-sm bg-white border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#047857]"
            >
              <option>General</option>
              <option>Day Scholar</option>
              <option>Boarding</option>
              <option>Scholarship</option>
            </select>
          </div>

          <div>
            <label className="block text-[11px] font-semibold uppercase tracking-wider text-slate-600 mb-1">
              Religion (Optional)
            </label>
            <input
              type="text"
              value={form.religion}
              onChange={(e) => setForm({ ...form, religion: e.target.value })}
              placeholder="Optional"
              className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#047857]"
            />
          </div>

          <div>
            <label className="block text-[11px] font-semibold uppercase tracking-wider text-slate-600 mb-1">
              Nationality
            </label>
            <input
              type="text"
              value={form.nationality}
              onChange={(e) => setForm({ ...form, nationality: e.target.value })}
              placeholder="Nationality"
              className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#047857]"
            />
          </div>
        </div>
      </section>

      {/* Section 3: Contact Details */}
      <section className="bg-white border border-slate-200 rounded-lg p-6 space-y-5">
        <div className="flex items-center gap-2 border-b border-slate-200 pb-3">
          <Phone className="w-4 h-4 text-[#047857]" />
          <h2 className="font-display text-sm font-semibold text-slate-900">Contact Details</h2>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          <div>
            <label className="block text-[11px] font-semibold uppercase tracking-wider text-slate-600 mb-1">
              Mobile No *
            </label>
            <input
              required
              type="text"
              value={form.phone}
              onChange={(e) => setForm({ ...form, phone: e.target.value })}
              placeholder="+1 555 0199"
              className="w-full px-3 py-2 text-sm font-mono border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#047857]"
            />
          </div>

          <div>
            <label className="block text-[11px] font-semibold uppercase tracking-wider text-slate-600 mb-1">
              Alt Mobile No (For ID Card)
            </label>
            <input
              type="text"
              value={form.alt_phone}
              onChange={(e) => setForm({ ...form, alt_phone: e.target.value })}
              placeholder="Guardian alternate phone"
              className="w-full px-3 py-2 text-sm font-mono border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#047857]"
            />
          </div>

          <div>
            <label className="block text-[11px] font-semibold uppercase tracking-wider text-slate-600 mb-1">
              Email *
            </label>
            <input
              required
              type="email"
              value={form.email}
              onChange={(e) => setForm({ ...form, email: e.target.value })}
              placeholder="student@school.org"
              className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#047857]"
            />
          </div>

          <div className="md:col-span-2">
            <label className="block text-[11px] font-semibold uppercase tracking-wider text-slate-600 mb-1">
              Residential Address
            </label>
            <input
              type="text"
              value={form.address}
              onChange={(e) => setForm({ ...form, address: e.target.value })}
              placeholder="Full residential street address"
              className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#047857]"
            />
          </div>

          <div>
            <label className="block text-[11px] font-semibold uppercase tracking-wider text-slate-600 mb-1">
              Postal / Pin Code
            </label>
            <input
              type="text"
              value={form.pin_code}
              onChange={(e) => setForm({ ...form, pin_code: e.target.value })}
              placeholder="e.g. 00233"
              className="w-full px-3 py-2 text-sm font-mono border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#047857]"
            />
          </div>

          <div>
            <label className="block text-[11px] font-semibold uppercase tracking-wider text-slate-600 mb-1">
              District / Metro
            </label>
            <input
              type="text"
              value={form.district}
              onChange={(e) => setForm({ ...form, district: e.target.value })}
              placeholder="e.g. Sirbus Metro"
              className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#047857]"
            />
          </div>

          <div>
            <label className="block text-[11px] font-semibold uppercase tracking-wider text-slate-600 mb-1">
              State / Region
            </label>
            <input
              type="text"
              value={form.state_region}
              onChange={(e) => setForm({ ...form, state_region: e.target.value })}
              placeholder="State or region"
              className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#047857]"
            />
          </div>
        </div>
      </section>

      {/* Section 4: Transport Fee & Optional Portal Login */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <section className="bg-white border border-slate-200 rounded-lg p-6 space-y-4">
          <div className="flex items-center gap-2 border-b border-slate-200 pb-3">
            <Bus className="w-4 h-4 text-amber-600" />
            <h2 className="font-display text-sm font-semibold text-slate-900">Transport Fee</h2>
          </div>
          <div>
            <label className="block text-[11px] font-semibold uppercase tracking-wider text-slate-600 mb-1">
              Transport Fee Amount (Yearly Total, GH₵ / GHS)
            </label>
            <input
              type="number"
              min={0}
              step="0.01"
              value={form.transport_fee}
              onChange={(e) => setForm({ ...form, transport_fee: e.target.value })}
              className="w-full px-3 py-2 text-sm font-mono border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#047857]"
            />
            <p className="mt-1.5 text-xs text-slate-500">
              Set to 0 if the student does not use school bus transport. Amounts above 0 automatically create a pending GH₵ transport fee invoice.
            </p>
          </div>
        </section>

        <section className="bg-white border border-slate-200 rounded-lg p-6 space-y-4">
          <div className="flex items-center gap-2 border-b border-slate-200 pb-3">
            <Lock className="w-4 h-4 text-[#047857]" />
            <h2 className="font-display text-sm font-semibold text-slate-900">Student Portal Access (Optional)</h2>
          </div>
          <div>
            <label className="block text-[11px] font-semibold uppercase tracking-wider text-slate-600 mb-1">
              Initial Student Portal Password (min 6 chars)
            </label>
            <input
              type="password"
              value={form.portal_password}
              onChange={(e) => setForm({ ...form, portal_password: e.target.value })}
              placeholder="Leave blank to provision later in Settings"
              className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#047857]"
            />
            <p className="mt-1.5 text-xs text-slate-500">
              When provided, the student can immediately sign into the Student Portal using their email or Admission ID.
            </p>
          </div>
        </section>
      </div>

      {/* Section 5: Student Photo & Remarks */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <section className="bg-white border border-slate-200 rounded-lg p-6 space-y-4">
          <div className="flex items-center gap-2 border-b border-slate-200 pb-3">
            <Camera className="w-4 h-4 text-[#047857]" />
            <h2 className="font-display text-sm font-semibold text-slate-900">Student Passport Photo</h2>
          </div>
          <div className="flex flex-wrap items-center gap-4">
            <div className="w-16 h-16 rounded-lg border border-slate-200 bg-slate-50 flex items-center justify-center overflow-hidden shrink-0">
              {form.photo_url ? (
                <img
                  src={form.photo_url}
                  alt="Student passport preview"
                  className="w-full h-full object-cover"
                />
              ) : (
                <Camera className="w-6 h-6 text-slate-400" />
              )}
            </div>
            <div className="flex-1 min-w-[200px] space-y-2">
              <div className="flex flex-wrap items-center gap-2">
                <label className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold text-slate-700 bg-white border border-slate-200 hover:bg-slate-50 rounded-lg cursor-pointer whitespace-nowrap">
                  <Upload className="w-3.5 h-3.5 text-[#047857]" />
                  <span>Choose Photo (PNG/JPG, max 2MB)</span>
                  <input
                    type="file"
                    accept="image/png,image/jpeg,image/webp"
                    onChange={handlePhotoSelected}
                    className="sr-only"
                  />
                </label>
                {form.photo_url && (
                  <button
                    type="button"
                    onClick={() => {
                      setForm((prev) => ({ ...prev, photo_url: '' }));
                      setPhotoError(null);
                    }}
                    className="inline-flex items-center gap-1 px-2.5 py-2 text-xs font-medium text-red-700 hover:bg-red-50 rounded-lg"
                  >
                    <X className="w-3.5 h-3.5" />
                    <span>Clear</span>
                  </button>
                )}
              </div>
              <input
                type="url"
                value={form.photo_url.startsWith('data:') ? '' : form.photo_url}
                onChange={(e) => setForm({ ...form, photo_url: e.target.value })}
                placeholder="Or paste https:// portrait image URL (optional)"
                className="w-full px-3 py-1.5 text-xs border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#047857]"
              />
              {photoError && <p className="text-xs text-red-700">{photoError}</p>}
            </div>
          </div>
        </section>

        <section className="bg-white border border-slate-200 rounded-lg p-6 space-y-4">
          <div className="flex items-center gap-2 border-b border-slate-200 pb-3">
            <MessageSquare className="w-4 h-4 text-amber-600" />
            <h2 className="font-display text-sm font-semibold text-slate-900">Remarks</h2>
          </div>
          <textarea
            rows={2}
            value={form.remarks}
            onChange={(e) => setForm({ ...form, remarks: e.target.value })}
            placeholder="Any special medical, transfer, or academic notes..."
            className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#047857]"
          />
        </section>
      </div>

      <div className="flex items-center justify-end gap-3 pt-2">
        <button
          type="button"
          onClick={onCancel}
          className="px-4 py-2.5 text-xs font-medium text-slate-700 bg-white border border-slate-200 hover:bg-slate-50 rounded-lg"
        >
          Cancel
        </button>
        <button
          type="submit"
          disabled={submitting}
          className="inline-flex items-center gap-2 px-5 py-2.5 text-xs font-semibold text-white bg-[#047857] hover:bg-[#065f46] rounded-lg transition-colors disabled:opacity-50"
        >
          <UserPlus className="w-4 h-4" />
          <span>{submitting ? 'Registering Student...' : 'Register Student'}</span>
        </button>
      </div>
    </form>
  );
}
