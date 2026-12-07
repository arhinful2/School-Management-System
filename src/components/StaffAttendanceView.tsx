import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import jsQR from 'jsqr';
import jsPDF from 'jspdf';
import autoTable from 'jspdf-autotable';
import {
  AlertCircle,
  BarChart3,
  Camera,
  CameraOff,
  Check,
  CheckCheck,
  CheckCircle2,
  Clock,
  Download,
  FileText,
  LogIn,
  LogOut,
  QrCode,
  Save,
  Search,
  UserCheck,
} from 'lucide-react';
import { api } from '../api';
import type {
  AuthUser,
  School,
  StaffAttendanceReportRow,
  StaffAttendanceResponse,
  StaffAttendanceRow,
  StaffAttendanceStatus,
} from '../types';
import { drawSchoolLetterhead, drawSchoolPdfFooter } from '../utils/schoolPdf';
import { Avatar } from './Avatar';
import { Modal } from './Modal';
import { TablePagination } from './TablePagination';

const STATUS_OPTIONS: StaffAttendanceStatus[] = ['Present', 'Late', 'Absent', 'On Leave', 'Excused'];

function todayIso(): string {
  return new Date().toISOString().slice(0, 10);
}

function offsetIso(days: number): string {
  const d = new Date();
  d.setDate(d.getDate() + days);
  return d.toISOString().slice(0, 10);
}

interface StaffAttendanceViewProps {
  user: AuthUser;
  school: School;
}

export function StaffAttendanceView({ user, school }: StaffAttendanceViewProps) {
  const [tab, setTab] = useState<'register' | 'report'>('register');
  const [date, setDate] = useState<string>(todayIso());
  const [staffTypeFilter, setStaffTypeFilter] = useState<'All' | 'Teaching' | 'Non-Teaching'>('All');
  const [departmentFilter, setDepartmentFilter] = useState<string>('All');
  const [statusFilter, setStatusFilter] = useState<string>('All');
  const [searchQuery, setSearchQuery] = useState<string>('');
  const [regPage, setRegPage] = useState<number>(1);
  const [regLimit, setRegLimit] = useState<number>(25);
  const [regTotal, setRegTotal] = useState<number>(0);
  const [regTotalPages, setRegTotalPages] = useState<number>(1);
  const [departments, setDepartments] = useState<string[]>([]);
  const [regSummary, setRegSummary] = useState({ present: 0, late: 0, absent: 0, onLeave: 0, excused: 0, unmarked: 0, totalStaff: 0 });
  const dirtyEditsRef = useRef<
    Record<number, { status: StaffAttendanceStatus; check_in_time: string; check_out_time: string; remarks: string }>
  >({});
  const [dirtyCount, setDirtyCount] = useState(0);

  const [data, setData] = useState<StaffAttendanceResponse | null>(null);
  const [rows, setRows] = useState<StaffAttendanceRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [signing, setSigning] = useState(false);
  const [signRemarks, setSignRemarks] = useState('');
  const [notice, setNotice] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  // Report state
  const [fromDate, setFromDate] = useState<string>(offsetIso(-30));
  const [toDate, setToDate] = useState<string>(todayIso());
  const [reportQuery, setReportQuery] = useState<string>('');
  const [reportPage, setReportPage] = useState<number>(1);
  const [reportLimit, setReportLimit] = useState<number>(25);
  const [reportTotal, setReportTotal] = useState<number>(0);
  const [reportTotalPages, setReportTotalPages] = useState<number>(1);
  const [reportRows, setReportRows] = useState<StaffAttendanceReportRow[]>([]);
  const [reportLoading, setReportLoading] = useState(false);

  // QR Scanner Modal state
  const [qrOpen, setQrOpen] = useState(false);
  const [manualCode, setManualCode] = useState('');
  const [cameraState, setCameraState] = useState<'starting' | 'active' | 'error'>('starting');
  const [cameraError, setCameraError] = useState('');
  const [scanFeedback, setScanFeedback] = useState<{ type: 'success' | 'error'; message: string } | null>(null);
  const [scanLog, setScanLog] = useState<
    Array<{
      teacher_id: number;
      employee_code: string;
      staff_name: string;
      staff_type: string;
      status: string;
      check_in_time: string;
    }>
  >([]);
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const lastScanRef = useRef<Record<string, number>>({});
  const scanningBusyRef = useRef(false);

  const loadDaily = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await api.getStaffAttendancePaginated({
        date,
        staffType: staffTypeFilter,
        department: departmentFilter,
        status: statusFilter,
        q: searchQuery,
        page: regPage,
        limit: regLimit,
      });
      setData(res);
      const merged = (res.records || []).map((r) => {
        const dirty = dirtyEditsRef.current[r.teacher_id];
        return dirty ? { ...r, ...dirty } : r;
      });
      setRows(merged);
      setRegTotal(res.total ?? merged.length);
      setRegTotalPages(res.totalPages ?? 1);
      if (res.departments) setDepartments(res.departments);
      if (res.summary) setRegSummary(res.summary);
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Unable to load staff attendance register');
    } finally {
      setLoading(false);
    }
  }, [date, staffTypeFilter, departmentFilter, statusFilter, searchQuery, regPage, regLimit]);

  useEffect(() => {
    const t = setTimeout(() => {
      loadDaily();
    }, 150);
    return () => clearTimeout(t);
  }, [loadDaily]);

  const loadReport = useCallback(async () => {
    setReportLoading(true);
    setError(null);
    try {
      const res = await api.getStaffAttendanceReportPaginated({
        from: fromDate,
        to: toDate,
        staff_type: staffTypeFilter,
        q: reportQuery,
        page: reportPage,
        limit: reportLimit,
      });
      setReportRows(res.items || []);
      setReportTotal(res.total || 0);
      setReportTotalPages(res.totalPages || 1);
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Unable to load staff attendance report');
    } finally {
      setReportLoading(false);
    }
  }, [fromDate, toDate, staffTypeFilter, reportQuery, reportPage, reportLimit]);

  useEffect(() => {
    if (tab === 'report') {
      const t = setTimeout(() => {
        loadReport();
      }, 150);
      return () => clearTimeout(t);
    }
  }, [tab, loadReport]);

  const visibleRows = rows;
  const canManage = Boolean(data?.canManage);

  async function handleSelfSign(action: 'sign_in' | 'sign_out') {
    setSigning(true);
    setError(null);
    setNotice(null);
    try {
      const saved = await api.selfSignStaffAttendance({
        action,
        date,
        remarks: signRemarks,
      });
      setNotice(
        action === 'sign_in'
          ? `Signed in at ${saved.check_in_time || 'now'} (${saved.status || 'Present'}).`
          : `Clocked out at ${saved.check_out_time || 'now'}.`
      );
      setSignRemarks('');
      await loadDaily();
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Unable to record your daily sign-in');
    } finally {
      setSigning(false);
    }
  }

  function clearDirty() {
    dirtyEditsRef.current = {};
    setDirtyCount(0);
  }

  function updateRow(teacherId: number, patch: Partial<StaffAttendanceRow>) {
    if (!canManage) return;
    setNotice(null);
    setRows((prev) =>
      prev.map((r) => {
        if (r.teacher_id !== teacherId) return r;
        const next = { ...r, ...patch };
        dirtyEditsRef.current[teacherId] = {
          status: (next.status || 'Present') as StaffAttendanceStatus,
          check_in_time: next.check_in_time || '',
          check_out_time: next.check_out_time || '',
          remarks: next.remarks || '',
        };
        return next;
      })
    );
    setDirtyCount(Object.keys(dirtyEditsRef.current).length);
  }

  function markVisiblePresent() {
    if (!canManage) return;
    setNotice(null);
    setRows((prev) =>
      prev.map((r) => {
        const nextCheckIn = r.check_in_time || '07:45';
        dirtyEditsRef.current[r.teacher_id] = {
          status: 'Present',
          check_in_time: nextCheckIn,
          check_out_time: r.check_out_time || '',
          remarks: r.remarks || '',
        };
        return { ...r, status: 'Present', check_in_time: nextCheckIn };
      })
    );
    setDirtyCount(Object.keys(dirtyEditsRef.current).length);
  }

  async function handleSaveBulk() {
    if (!canManage || (rows.length === 0 && dirtyCount === 0)) return;
    setSaving(true);
    setError(null);
    setNotice(null);
    try {
      const mergedMap = new Map<
        number,
        { teacher_id: number; status: StaffAttendanceStatus; check_in_time?: string; check_out_time?: string; remarks?: string }
      >();
      for (const r of rows) {
        mergedMap.set(r.teacher_id, {
          teacher_id: r.teacher_id,
          status: (r.status || 'Present') as StaffAttendanceStatus,
          check_in_time: r.check_in_time || '',
          check_out_time: r.check_out_time || '',
          remarks: r.remarks || '',
        });
      }
      for (const [idStr, edit] of Object.entries(dirtyEditsRef.current)) {
        const tid = Number(idStr);
        mergedMap.set(tid, { teacher_id: tid, ...edit });
      }
      const res = await api.saveStaffAttendanceBulk(date, Array.from(mergedMap.values()));
      clearDirty();
      setNotice(`Saved daily staff attendance for ${res.saved} staff & non-teaching workers (${date}).`);
      await loadDaily();
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Failed to save staff roll call');
    } finally {
      setSaving(false);
    }
  }

  const processStaffQr = useCallback(
    async (rawCode: string) => {
      const code = rawCode.trim();
      if (!code || scanningBusyRef.current) return;
      const key = code.toUpperCase();
      const now = Date.now();
      if (lastScanRef.current[key] && now - lastScanRef.current[key] < 3000) return;

      scanningBusyRef.current = true;
      try {
        const res = await api.scanStaffAttendanceQr(date, code);
        lastScanRef.current[res.employee_code.toUpperCase()] = Date.now();
        setScanFeedback({
          type: 'success',
          message: `${res.status} · ${res.staff_name} (${res.staff_type}) at ${res.check_in_time}`,
        });
        setScanLog((prev) => [res, ...prev.filter((item) => item.teacher_id !== res.teacher_id)]);
        await loadDaily();
      } catch (err: unknown) {
        lastScanRef.current[key] = Date.now();
        setScanFeedback({
          type: 'error',
          message: err instanceof Error ? err.message : 'Unrecognized employee QR badge',
        });
      } finally {
        scanningBusyRef.current = false;
      }
    },
    [date, loadDaily]
  );

  useEffect(() => {
    if (!qrOpen) {
      if (streamRef.current) {
        streamRef.current.getTracks().forEach((t) => t.stop());
        streamRef.current = null;
      }
      return;
    }

    let cancelled = false;
    let rafId = 0;
    let lastDecodeAt = 0;

    async function startCam() {
      setCameraState('starting');
      setCameraError('');
      setScanFeedback(null);
      if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
        setCameraState('error');
        setCameraError('Camera access is unavailable. Use manual Employee Code entry below.');
        return;
      }
      try {
        let stream: MediaStream;
        try {
          stream = await navigator.mediaDevices.getUserMedia({
            video: { facingMode: { ideal: 'environment' } },
            audio: false,
          });
        } catch {
          stream = await navigator.mediaDevices.getUserMedia({ video: true, audio: false });
        }
        if (cancelled) {
          stream.getTracks().forEach((t) => t.stop());
          return;
        }
        streamRef.current = stream;
        if (videoRef.current) {
          videoRef.current.srcObject = stream;
          await videoRef.current.play();
        }
        setCameraState('active');
        const tick = (ts: number) => {
          if (cancelled) return;
          if (ts - lastDecodeAt >= 130) {
            lastDecodeAt = ts;
            const v = videoRef.current;
            const c = canvasRef.current;
            if (v && c && v.readyState >= HTMLMediaElement.HAVE_ENOUGH_DATA && v.videoWidth > 0) {
              c.width = v.videoWidth;
              c.height = v.videoHeight;
              const ctx = c.getContext('2d', { willReadFrequently: true });
              if (ctx) {
                ctx.drawImage(v, 0, 0, c.width, c.height);
                const img = ctx.getImageData(0, 0, c.width, c.height);
                const decoded = jsQR(img.data, c.width, c.height, { inversionAttempts: 'dontInvert' });
                if (decoded?.data) processStaffQr(decoded.data);
              }
            }
          }
          rafId = requestAnimationFrame(tick);
        };
        rafId = requestAnimationFrame(tick);
      } catch (err: unknown) {
        if (!cancelled) {
          setCameraState('error');
          setCameraError(err instanceof Error ? err.message : 'Unable to start camera');
        }
      }
    }

    startCam();
    return () => {
      cancelled = true;
      if (rafId) cancelAnimationFrame(rafId);
      if (streamRef.current) {
        streamRef.current.getTracks().forEach((t) => t.stop());
        streamRef.current = null;
      }
    };
  }, [qrOpen, processStaffQr]);

  async function exportReportCsv() {
    const allRows = await api.getStaffAttendanceReport({
      from: fromDate,
      to: toDate,
      staff_type: staffTypeFilter,
      q: reportQuery,
    });
    if (allRows.length === 0) return;
    const headers = ['Employee ID', 'Staff Name', 'Category', 'Department', 'Role', 'Present', 'Late', 'Absent', 'On Leave', 'Excused', 'Rate (%)'];
    const csvRows = allRows.map((r) => [
      r.employee_code,
      r.staff_name,
      r.staff_type,
      r.department,
      r.designation,
      r.present,
      r.late,
      r.absent,
      r.on_leave,
      r.excused,
      r.attendance_rate,
    ]);
    const csv = [headers, ...csvRows]
      .map((row) => row.map((v) => `"${String(v).replace(/"/g, '""')}"`).join(','))
      .join('\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `staff_attendance_${fromDate}_to_${toDate}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  }

  async function exportReportPdf() {
    const allRows = await api.getStaffAttendanceReport({
      from: fromDate,
      to: toDate,
      staff_type: staffTypeFilter,
      q: reportQuery,
    });
    if (allRows.length === 0) return;
    const doc = new jsPDF({ orientation: 'landscape', unit: 'pt', format: 'a4' });
    const ref = `STF-ATT-${toDate.replace(/-/g, '')}`;
    const startY = await drawSchoolLetterhead(doc, school, {
      title: 'Staff & Non-Teaching Workers Attendance Report',
      subtitle: `Period: ${fromDate} to ${toDate} · Category: ${staffTypeFilter}`,
      referenceCode: ref,
    });
    autoTable(doc, {
      startY,
      margin: { left: 38, right: 38, bottom: 48 },
      head: [['Staff ID', 'Employee Name', 'Category', 'Department / Role', 'Present', 'Late', 'Absent', 'Leave', 'Excused', 'Rate %']],
      body: allRows.map((r) => [
        r.employee_code,
        r.staff_name,
        r.staff_type,
        `${r.department} · ${r.designation}`,
        r.present,
        r.late,
        r.absent,
        r.on_leave,
        r.excused,
        `${r.attendance_rate}%`,
      ]),
      styles: { fontSize: 8.5, cellPadding: 6 },
      headStyles: { fillColor: [4, 120, 87], textColor: 255 },
    });
    drawSchoolPdfFooter(doc, school, ref);
    doc.save(`staff_attendance_report_${fromDate}_to_${toDate}.pdf`);
  }

  const presentCount = regSummary.present;
  const lateCount = regSummary.late;
  const absentCount = regSummary.absent;
  const leaveCount = regSummary.onLeave + regSummary.excused;

  const myStaff = data?.myStaffRecord;
  const myAtt = data?.myAttendance;

  return (
    <div className="space-y-5">
      {/* Personal Daily Sign-In / Clock-Out Bar */}
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4 sm:p-5 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div className="flex items-start gap-3">
          <div className="w-10 h-10 rounded-lg bg-[#eef7f4] dark:bg-emerald-950/60 border border-emerald-200 dark:border-emerald-800 flex items-center justify-center shrink-0">
            <UserCheck className="w-5 h-5 text-[#047857] dark:text-emerald-400" />
          </div>
          <div>
            <h2 className="text-sm font-semibold text-slate-900 dark:text-white">
              My Daily Work Sign-In ({user.fullName})
            </h2>
            {myStaff ? (
              <p className="text-xs text-slate-600 dark:text-slate-400 mt-0.5">
                <span className="font-mono font-semibold text-slate-800 dark:text-slate-200">{myStaff.employee_code}</span> ·{' '}
                {myStaff.staff_type} · {myStaff.department} ({myStaff.designation})
              </p>
            ) : (
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                Signed in as {user.roleName}. Link your employee profile email or Staff ID in Staff Profiles for 1-click self clock-in.
              </p>
            )}
            {myAtt && (
              <div className="mt-2 flex flex-wrap items-center gap-4 text-xs font-mono tabular-nums text-slate-700 dark:text-slate-300">
                <span>
                  Status: <strong className="text-[#047857] dark:text-emerald-400">{myAtt.status || 'Pending'}</strong>
                </span>
                <span>In: {myAtt.check_in_time || '—'}</span>
                <span>Out: {myAtt.check_out_time || '—'}</span>
                {myAtt.sign_method && <span className="font-sans text-slate-500">via {myAtt.sign_method}</span>}
              </div>
            )}
          </div>
        </div>

        {myStaff && (
          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <input
              type="text"
              value={signRemarks}
              onChange={(e) => setSignRemarks(e.target.value)}
              placeholder="Optional note (e.g. Early duty)"
              className="px-3 py-2 text-xs bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg text-slate-900 dark:text-white w-48"
            />
            <button
              type="button"
              onClick={() => handleSelfSign('sign_in')}
              disabled={signing}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-white bg-[#047857] hover:bg-[#065f46] rounded-lg whitespace-nowrap disabled:opacity-50"
            >
              <LogIn className="w-3.5 h-3.5" />
              <span>{myAtt?.check_in_time ? 'Signed In' : 'Sign In Now'}</span>
            </button>
            <button
              type="button"
              onClick={() => handleSelfSign('sign_out')}
              disabled={signing}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-slate-700 dark:text-slate-200 bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 border border-slate-200 dark:border-slate-700 rounded-lg whitespace-nowrap disabled:opacity-50"
            >
              <LogOut className="w-3.5 h-3.5" />
              <span>Clock Out</span>
            </button>
          </div>
        )}
      </div>

      {/* Tabs + Filters */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div className="flex flex-wrap items-center gap-2">
          <div className="inline-flex rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 p-0.5">
            <button
              type="button"
              onClick={() => setTab('register')}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-md transition-colors ${
                tab === 'register'
                  ? 'bg-[#047857] text-white'
                  : 'text-slate-600 dark:text-slate-300 hover:text-slate-900'
              }`}
            >
              <Clock className="w-3.5 h-3.5" />
              <span>Daily Sign Register</span>
            </button>
            <button
              type="button"
              onClick={() => setTab('report')}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-md transition-colors ${
                tab === 'report'
                  ? 'bg-[#047857] text-white'
                  : 'text-slate-600 dark:text-slate-300 hover:text-slate-900'
              }`}
            >
              <BarChart3 className="w-3.5 h-3.5" />
              <span>Attendance Report</span>
            </button>
          </div>

          <select
            value={staffTypeFilter}
            onChange={(e) => {
              setStaffTypeFilter(e.target.value as 'All' | 'Teaching' | 'Non-Teaching');
              setRegPage(1);
              setReportPage(1);
            }}
            className="px-3 py-2 text-xs font-medium bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-lg text-slate-800 dark:text-slate-200"
          >
            <option value="All">All Staff & Workers</option>
            <option value="Teaching">Teaching Staff Only</option>
            <option value="Non-Teaching">Non-Teaching Workers Only</option>
          </select>

          {tab === 'register' ? (
            <>
              <input
                type="date"
                value={date}
                onChange={(e) => {
                  clearDirty();
                  setDate(e.target.value);
                  setRegPage(1);
                }}
                className="px-3 py-2 text-xs font-mono bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-lg text-slate-900 dark:text-white"
              />
              {departments.length > 0 && (
                <select
                  value={departmentFilter}
                  onChange={(e) => {
                    setDepartmentFilter(e.target.value);
                    setRegPage(1);
                  }}
                  className="px-3 py-2 text-xs bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-lg text-slate-800 dark:text-slate-200"
                >
                  <option value="All">All Departments</option>
                  {departments.map((d) => (
                    <option key={d} value={d}>
                      {d}
                    </option>
                  ))}
                </select>
              )}
              <select
                aria-label="Filter staff status"
                value={statusFilter}
                onChange={(e) => {
                  setStatusFilter(e.target.value);
                  setRegPage(1);
                }}
                className="px-3 py-2 text-xs bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-lg text-slate-800 dark:text-slate-200"
              >
                <option value="All">All Statuses</option>
                <option value="Present">Present</option>
                <option value="Late">Late</option>
                <option value="Absent">Absent</option>
                <option value="On Leave">On Leave</option>
                <option value="Excused">Excused</option>
                <option value="Unmarked">Unmarked</option>
              </select>
            </>
          ) : (
            <div className="flex flex-wrap items-center gap-2">
              <div className="relative">
                <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  type="text"
                  value={reportQuery}
                  onChange={(e) => {
                    setReportQuery(e.target.value);
                    setReportPage(1);
                  }}
                  placeholder="Search staff or ID..."
                  className="pl-8 pr-3 py-2 text-xs bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-lg text-slate-900 dark:text-white w-44"
                />
              </div>
              <input
                type="date"
                value={fromDate}
                onChange={(e) => {
                  setFromDate(e.target.value);
                  setReportPage(1);
                }}
                className="px-2.5 py-2 text-xs font-mono bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-lg text-slate-900 dark:text-white"
              />
              <span className="text-xs text-slate-400">to</span>
              <input
                type="date"
                value={toDate}
                onChange={(e) => {
                  setToDate(e.target.value);
                  setReportPage(1);
                }}
                className="px-2.5 py-2 text-xs font-mono bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-lg text-slate-900 dark:text-white"
              />
            </div>
          )}
        </div>

        {tab === 'register' ? (
          canManage && (
            <div className="flex flex-wrap items-center gap-2">
              <div className="relative">
                <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  type="text"
                  value={searchQuery}
                  onChange={(e) => {
                    setSearchQuery(e.target.value);
                    setRegPage(1);
                  }}
                  placeholder="Filter staff..."
                  className="pl-8 pr-3 py-2 text-xs bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-lg text-slate-900 dark:text-white w-44"
                />
              </div>
              <button
                type="button"
                onClick={() => setQrOpen(true)}
                className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-slate-700 dark:text-slate-200 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800 rounded-lg whitespace-nowrap"
              >
                <QrCode className="w-4 h-4" />
                <span>Scan Staff QR</span>
              </button>
              <button
                type="button"
                onClick={markVisiblePresent}
                disabled={visibleRows.length === 0}
                className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-slate-700 dark:text-slate-200 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800 rounded-lg whitespace-nowrap disabled:opacity-50"
              >
                <CheckCheck className="w-4 h-4" />
                <span>Mark Page Present</span>
              </button>
              <button
                type="button"
                onClick={handleSaveBulk}
                disabled={saving || (rows.length === 0 && dirtyCount === 0)}
                className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-[#047857] hover:bg-[#065f46] rounded-lg whitespace-nowrap disabled:opacity-50"
              >
                <Save className="w-4 h-4" />
                <span>
                  {saving ? 'Saving...' : dirtyCount > 0 ? `Save Roll Call (${dirtyCount})` : 'Save Roll Call'}
                </span>
              </button>
            </div>
          )
        ) : (
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={exportReportPdf}
              disabled={reportTotal === 0}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-slate-700 dark:text-slate-200 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 hover:bg-slate-50 rounded-lg disabled:opacity-50"
            >
              <FileText className="w-4 h-4" />
              <span>Export PDF</span>
            </button>
            <button
              type="button"
              onClick={exportReportCsv}
              disabled={reportTotal === 0}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-slate-700 dark:text-slate-200 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 hover:bg-slate-50 rounded-lg disabled:opacity-50"
            >
              <Download className="w-4 h-4" />
              <span>Export CSV</span>
            </button>
          </div>
        )}
      </div>

      {notice && (
        <div className="flex items-center gap-2 bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-800 text-emerald-800 dark:text-emerald-200 text-xs font-medium px-4 py-2.5 rounded-lg">
          <Check className="w-4 h-4 shrink-0" />
          <span>{notice}</span>
        </div>
      )}

      {error && (
        <div className="bg-red-50 dark:bg-red-950/40 border border-red-200 dark:border-red-800 text-red-800 dark:text-red-200 text-xs font-medium px-4 py-3 rounded-lg">
          {error}
        </div>
      )}

      {tab === 'register' ? (
        <>
          <div className="grid grid-cols-2 sm:grid-cols-4 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg divide-y sm:divide-y-0 sm:divide-x divide-slate-200 dark:divide-slate-800">
            <div className="px-4 py-3 flex items-center justify-between">
              <span className="text-xs text-slate-500 dark:text-slate-400">Present</span>
              <span className="font-mono text-sm font-semibold text-emerald-700 dark:text-emerald-400 tabular-nums">{presentCount}</span>
            </div>
            <div className="px-4 py-3 flex items-center justify-between">
              <span className="text-xs text-slate-500 dark:text-slate-400">Late</span>
              <span className="font-mono text-sm font-semibold text-amber-700 dark:text-amber-400 tabular-nums">{lateCount}</span>
            </div>
            <div className="px-4 py-3 flex items-center justify-between">
              <span className="text-xs text-slate-500 dark:text-slate-400">Absent</span>
              <span className="font-mono text-sm font-semibold text-red-700 dark:text-red-400 tabular-nums">{absentCount}</span>
            </div>
            <div className="px-4 py-3 flex items-center justify-between">
              <span className="text-xs text-slate-500 dark:text-slate-400">On Leave / Excused</span>
              <span className="font-mono text-sm font-semibold text-slate-700 dark:text-slate-300 tabular-nums">{leaveCount}</span>
            </div>
          </div>

          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg overflow-hidden">
            {loading ? (
              <div className="p-6 text-sm text-slate-500">Loading staff attendance register...</div>
            ) : visibleRows.length === 0 ? (
              <div className="py-12 px-6 text-center text-xs text-slate-500">
                No teaching or non-teaching staff match the active filter.
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse">
                  <thead>
                    <tr className="border-b border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-800/50 text-xs font-medium text-slate-500 dark:text-slate-400">
                      <th className="py-2.5 px-4">Employee ID</th>
                      <th className="py-2.5 px-4">Staff / Worker Name</th>
                      <th className="py-2.5 px-4">Category &amp; Role</th>
                      <th className="py-2.5 px-4">Attendance Status</th>
                      <th className="py-2.5 px-4">Clock-In</th>
                      <th className="py-2.5 px-4">Clock-Out</th>
                      <th className="py-2.5 px-4">Remarks</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-200 dark:divide-slate-800 text-sm">
                    {visibleRows.map((r) => (
                      <tr key={r.teacher_id} className="hover:bg-slate-50 dark:hover:bg-slate-800/40">
                        <td className="py-2.5 px-4 font-mono text-xs text-slate-600 dark:text-slate-400 whitespace-nowrap">
                          {r.employee_code}
                        </td>
                        <td className="py-2.5 px-4 whitespace-nowrap">
                          <div className="flex items-center gap-2.5">
                            <Avatar name={`${r.first_name} ${r.last_name}`} photoUrl={r.photo_url} size="xs" />
                            <span className="font-medium text-slate-900 dark:text-white">
                              {r.first_name} {r.last_name}
                            </span>
                          </div>
                        </td>
                        <td className="py-2.5 px-4 text-xs whitespace-nowrap">
                          <p className="font-medium text-slate-800 dark:text-slate-200">{r.staff_type}</p>
                          <p className="text-slate-500 dark:text-slate-400">
                            {r.department} · {r.designation}
                          </p>
                        </td>
                        <td className="py-2.5 px-4 whitespace-nowrap">
                          {canManage ? (
                            <div className="inline-flex items-center gap-1">
                              {STATUS_OPTIONS.map((st) => {
                                const active = r.status === st;
                                const activeStyles =
                                  st === 'Present'
                                    ? 'bg-[#047857] text-white border-[#047857]'
                                    : st === 'Late'
                                    ? 'bg-amber-600 text-white border-amber-600'
                                    : st === 'Absent'
                                    ? 'bg-red-700 text-white border-red-700'
                                    : 'bg-slate-700 text-white border-slate-700';
                                return (
                                  <button
                                    key={st}
                                    type="button"
                                    onClick={() =>
                                      updateRow(r.teacher_id, {
                                        status: st,
                                        check_in_time:
                                          st === 'Present' || st === 'Late'
                                            ? r.check_in_time || (st === 'Late' ? '08:25' : '07:45')
                                            : '',
                                      })
                                    }
                                    className={`px-2 py-1 text-[11px] font-medium rounded border transition-colors ${
                                      active
                                        ? activeStyles
                                        : 'bg-white dark:bg-slate-800 text-slate-600 dark:text-slate-300 border-slate-200 dark:border-slate-700 hover:bg-slate-100'
                                    }`}
                                  >
                                    {st}
                                  </button>
                                );
                              })}
                            </div>
                          ) : (
                            <span className="text-xs font-semibold text-slate-800 dark:text-slate-200">
                              {r.status || 'Unmarked'}
                            </span>
                          )}
                        </td>
                        <td className="py-2.5 px-4 whitespace-nowrap">
                          <input
                            type="time"
                            disabled={!canManage}
                            value={r.check_in_time || ''}
                            onChange={(e) => updateRow(r.teacher_id, { check_in_time: e.target.value })}
                            className="px-2 py-1 text-xs font-mono border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 rounded text-slate-800 dark:text-slate-200 disabled:opacity-60"
                          />
                        </td>
                        <td className="py-2.5 px-4 whitespace-nowrap">
                          <input
                            type="time"
                            disabled={!canManage}
                            value={r.check_out_time || ''}
                            onChange={(e) => updateRow(r.teacher_id, { check_out_time: e.target.value })}
                            className="px-2 py-1 text-xs font-mono border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 rounded text-slate-800 dark:text-slate-200 disabled:opacity-60"
                          />
                        </td>
                        <td className="py-2.5 px-4">
                          <input
                            type="text"
                            disabled={!canManage}
                            value={r.remarks || ''}
                            onChange={(e) => updateRow(r.teacher_id, { remarks: e.target.value })}
                            placeholder={r.sign_method || 'Note...'}
                            className="w-full min-w-[130px] px-2 py-1 text-xs border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 rounded text-slate-800 dark:text-slate-200 disabled:opacity-60"
                          />
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
            <TablePagination
              page={regPage}
              limit={regLimit}
              total={regTotal}
              totalPages={regTotalPages}
              onPageChange={setRegPage}
              onLimitChange={(nextLimit) => {
                setRegLimit(nextLimit);
                setRegPage(1);
              }}
              noun="staff members"
            />
          </div>
        </>
      ) : (
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg overflow-hidden">
          {reportLoading ? (
            <div className="p-6 text-sm text-slate-500">Generating staff attendance report...</div>
          ) : reportRows.length === 0 ? (
            <div className="py-12 px-6 text-center text-xs text-slate-500">
              No attendance records recorded across this period.
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-800/50 text-xs font-medium text-slate-500 dark:text-slate-400">
                    <th className="py-2.5 px-4">Employee ID</th>
                    <th className="py-2.5 px-4">Staff Member</th>
                    <th className="py-2.5 px-4">Category</th>
                    <th className="py-2.5 px-4">Department</th>
                    <th className="py-2.5 px-4 text-right">Present</th>
                    <th className="py-2.5 px-4 text-right">Late</th>
                    <th className="py-2.5 px-4 text-right">Absent</th>
                    <th className="py-2.5 px-4 text-right">Leave</th>
                    <th className="py-2.5 px-4 text-right">Rate</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200 dark:divide-slate-800 text-sm">
                  {reportRows.map((r) => (
                    <tr key={r.teacher_id} className="hover:bg-slate-50 dark:hover:bg-slate-800/40">
                      <td className="py-2.5 px-4 font-mono text-xs text-slate-600 dark:text-slate-400">{r.employee_code}</td>
                      <td className="py-2.5 px-4 font-medium text-slate-900 dark:text-white">{r.staff_name}</td>
                      <td className="py-2.5 px-4 text-xs text-slate-600 dark:text-slate-300">{r.staff_type}</td>
                      <td className="py-2.5 px-4 text-xs text-slate-600 dark:text-slate-400">
                        {r.department} · {r.designation}
                      </td>
                      <td className="py-2.5 px-4 text-right font-mono text-xs text-emerald-700 dark:text-emerald-400 tabular-nums">{r.present}</td>
                      <td className="py-2.5 px-4 text-right font-mono text-xs text-amber-700 dark:text-amber-400 tabular-nums">{r.late}</td>
                      <td className="py-2.5 px-4 text-right font-mono text-xs text-red-700 dark:text-red-400 tabular-nums">{r.absent}</td>
                      <td className="py-2.5 px-4 text-right font-mono text-xs text-slate-600 dark:text-slate-300 tabular-nums">
                        {r.on_leave + r.excused}
                      </td>
                      <td className="py-2.5 px-4 text-right font-mono text-xs font-semibold text-[#047857] dark:text-emerald-400 tabular-nums">
                        {r.attendance_rate}%
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
          <TablePagination
            page={reportPage}
            limit={reportLimit}
            total={reportTotal}
            totalPages={reportTotalPages}
            onPageChange={setReportPage}
            onLimitChange={(nextLimit) => {
              setReportLimit(nextLimit);
              setReportPage(1);
            }}
            noun="staff members"
          />
        </div>
      )}

      {/* Staff QR Check-In Desk Modal */}
      <Modal
        open={qrOpen}
        onClose={() => setQrOpen(false)}
        title="Staff & Worker QR ID Check-In"
        subtitle={`Attendance Date: ${date}`}
        maxWidth="max-w-2xl"
      >
        <div className="space-y-4">
          <div className="relative bg-slate-950 border border-slate-200 rounded-lg overflow-hidden aspect-video flex items-center justify-center">
            <video
              ref={videoRef}
              playsInline
              muted
              className={`w-full h-full object-cover ${cameraState === 'active' ? 'block' : 'hidden'}`}
            />
            <canvas ref={canvasRef} className="hidden" />
            {cameraState === 'starting' && (
              <div className="text-center text-slate-300 px-6">
                <Camera className="w-8 h-8 mx-auto mb-2 animate-pulse" />
                <p className="text-xs">Starting camera for employee QR badge check-in...</p>
              </div>
            )}
            {cameraState === 'error' && (
              <div className="text-center text-slate-300 px-6 max-w-md">
                <CameraOff className="w-8 h-8 mx-auto mb-2 text-slate-400" />
                <p className="text-sm font-medium text-white">Camera Unavailable</p>
                <p className="mt-1 text-xs text-slate-400">{cameraError}</p>
              </div>
            )}
          </div>

          {scanFeedback && (
            <div
              className={`px-4 py-3 rounded-lg border flex items-center gap-2 text-xs font-medium ${
                scanFeedback.type === 'success'
                  ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
                  : 'bg-red-50 border-red-200 text-red-800'
              }`}
            >
              {scanFeedback.type === 'success' ? (
                <CheckCircle2 className="w-4 h-4 shrink-0" />
              ) : (
                <AlertCircle className="w-4 h-4 shrink-0" />
              )}
              <span>{scanFeedback.message}</span>
            </div>
          )}

          <form
            onSubmit={(e) => {
              e.preventDefault();
              if (!manualCode.trim()) return;
              processStaffQr(manualCode);
              setManualCode('');
            }}
            className="flex items-center gap-2"
          >
            <div className="relative flex-1">
              <QrCode className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="text"
                value={manualCode}
                onChange={(e) => setManualCode(e.target.value)}
                placeholder="Or enter / scan Employee ID (e.g. TCH-2026-001 or STF-2026-001)..."
                className="w-full pl-9 pr-3 py-2 text-sm font-mono bg-white border border-slate-200 rounded-lg text-slate-900"
              />
            </div>
            <button
              type="submit"
              disabled={!manualCode.trim()}
              className="px-4 py-2 text-xs font-semibold text-white bg-[#047857] hover:bg-[#065f46] rounded-lg disabled:opacity-40"
            >
              Clock In
            </button>
          </form>

          {scanLog.length > 0 && (
            <div className="border border-slate-200 rounded-lg divide-y divide-slate-200 max-h-40 overflow-y-auto">
              {scanLog.map((item) => (
                <div key={item.teacher_id} className="px-4 py-2 flex items-center justify-between text-xs">
                  <span>
                    <strong className="text-slate-900">{item.staff_name}</strong>{' '}
                    <span className="font-mono text-slate-500">({item.employee_code} · {item.staff_type})</span>
                  </span>
                  <span className="font-mono text-emerald-700 font-semibold tabular-nums">
                    {item.status} · {item.check_in_time}
                  </span>
                </div>
              ))}
            </div>
          )}
        </div>
      </Modal>
    </div>
  );
}
