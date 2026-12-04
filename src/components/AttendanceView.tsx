import React, { useCallback, useEffect, useState } from 'react';
import { CalendarCheck, Check, CheckCheck, QrCode, Save } from 'lucide-react';
import { api } from '../api';
import type { AttendanceRecord, AttendanceStatus, Course } from '../types';
import { Avatar } from './Avatar';
import { QrScannerModal } from './QrScannerModal';

const STATUS_OPTIONS: AttendanceStatus[] = ['Present', 'Late', 'Absent', 'Excused'];

function todayIso(): string {
  return new Date().toISOString().slice(0, 10);
}

export function AttendanceView({
  readOnly = false,
  autoOpenScanner = false,
  onAutoOpenHandled,
}: {
  readOnly?: boolean;
  autoOpenScanner?: boolean;
  onAutoOpenHandled?: () => void;
}) {
  const [courses, setCourses] = useState<Course[]>([]);
  const [selectedCourseId, setSelectedCourseId] = useState<number>(0);
  const [date, setDate] = useState<string>(todayIso());
  const [rows, setRows] = useState<AttendanceRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [savedNotice, setSavedNotice] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [scannerOpen, setScannerOpen] = useState(false);

  useEffect(() => {
    api.getCourses().then((data) => {
      setCourses(data);
      if (data.length > 0) {
        setSelectedCourseId(data[0].id);
      } else {
        setLoading(false);
      }
    });
  }, []);

  useEffect(() => {
    if (autoOpenScanner && !readOnly && selectedCourseId > 0) {
      setScannerOpen(true);
      onAutoOpenHandled?.();
    }
  }, [autoOpenScanner, readOnly, selectedCourseId, onAutoOpenHandled]);

  const loadRegister = useCallback(async () => {
    if (!selectedCourseId) return;
    setLoading(true);
    setError(null);
    try {
      const data = await api.getAttendance(selectedCourseId, date);
      setRows(data);
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Failed to load attendance register');
    } finally {
      setLoading(false);
    }
  }, [selectedCourseId, date]);

  useEffect(() => {
    loadRegister();
  }, [loadRegister]);

  function setStudentStatus(studentId: number, status: AttendanceStatus) {
    if (readOnly) return;
    setSavedNotice(null);
    setRows((prev) => prev.map((r) => (r.student_id === studentId ? { ...r, status } : r)));
  }

  function setStudentRemarks(studentId: number, remarks: string) {
    if (readOnly) return;
    setSavedNotice(null);
    setRows((prev) => prev.map((r) => (r.student_id === studentId ? { ...r, remarks } : r)));
  }

  function markAllPresent() {
    if (readOnly) return;
    setSavedNotice(null);
    setRows((prev) => prev.map((r) => ({ ...r, status: 'Present' })));
  }

  async function handleSave() {
    if (!selectedCourseId || readOnly) return;
    setSaving(true);
    setError(null);
    try {
      const records = rows.map((r) => ({
        student_id: r.student_id,
        status: (r.status || 'Present') as AttendanceStatus,
        remarks: r.remarks || '',
      }));
      const res = await api.saveAttendanceBulk(selectedCourseId, date, records);
      setSavedNotice(`Saved ${res.saved} attendance entries for ${date}.`);
      await loadRegister();
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Failed to save attendance');
    } finally {
      setSaving(false);
    }
  }

  const presentCount = rows.filter((r) => r.status === 'Present').length;
  const lateCount = rows.filter((r) => r.status === 'Late').length;
  const absentCount = rows.filter((r) => r.status === 'Absent').length;
  const excusedCount = rows.filter((r) => r.status === 'Excused').length;

  return (
    <div className="space-y-5">
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div className="flex flex-wrap items-center gap-3">
          <div>
            <label htmlFor="att-course" className="sr-only">
              Subject
            </label>
            <select
              id="att-course"
              value={selectedCourseId}
              onChange={(e) => setSelectedCourseId(Number(e.target.value))}
              className="px-3 py-2 text-sm bg-white border border-slate-200 rounded-lg text-slate-900 focus:outline-none focus:ring-2 focus:ring-[#047857]"
            >
              {courses.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.course_code} — {c.title}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label htmlFor="att-date" className="sr-only">
              Date
            </label>
            <input
              id="att-date"
              type="date"
              value={date}
              onChange={(e) => setDate(e.target.value)}
              className="px-3 py-2 text-sm font-mono bg-white border border-slate-200 rounded-lg text-slate-900 focus:outline-none focus:ring-2 focus:ring-[#047857]"
            />
          </div>
        </div>

        {!readOnly && (
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => setScannerOpen(true)}
              disabled={!selectedCourseId}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-200 hover:bg-slate-50 rounded-lg whitespace-nowrap shrink-0 disabled:opacity-50"
            >
              <QrCode className="w-4 h-4" />
              <span>Scan QR ID</span>
            </button>
            <button
              type="button"
              onClick={markAllPresent}
              disabled={rows.length === 0}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-200 hover:bg-slate-50 rounded-lg whitespace-nowrap shrink-0 disabled:opacity-50"
            >
              <CheckCheck className="w-4 h-4" />
              <span>Mark All Present</span>
            </button>
            <button
              type="button"
              onClick={handleSave}
              disabled={saving || rows.length === 0}
              className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-[#047857] hover:bg-[#065f46] rounded-lg whitespace-nowrap shrink-0 disabled:opacity-50"
            >
              <Save className="w-4 h-4" />
              <span>{saving ? 'Saving...' : 'Save Roll Call'}</span>
            </button>
          </div>
        )}
      </div>

      {/* Summary bar */}
      <div className="grid grid-cols-2 sm:grid-cols-4 bg-white border border-slate-200 rounded-lg divide-y sm:divide-y-0 sm:divide-x divide-slate-200">
        <div className="px-4 py-3 flex items-center justify-between">
          <span className="text-xs text-slate-500">Present</span>
          <span className="font-mono text-sm font-semibold text-emerald-700 tabular-nums">{presentCount}</span>
        </div>
        <div className="px-4 py-3 flex items-center justify-between">
          <span className="text-xs text-slate-500">Late</span>
          <span className="font-mono text-sm font-semibold text-amber-700 tabular-nums">{lateCount}</span>
        </div>
        <div className="px-4 py-3 flex items-center justify-between">
          <span className="text-xs text-slate-500">Absent</span>
          <span className="font-mono text-sm font-semibold text-red-700 tabular-nums">{absentCount}</span>
        </div>
        <div className="px-4 py-3 flex items-center justify-between">
          <span className="text-xs text-slate-500">Excused</span>
          <span className="font-mono text-sm font-semibold text-slate-700 tabular-nums">{excusedCount}</span>
        </div>
      </div>

      {savedNotice && (
        <div className="flex items-center gap-2 bg-emerald-50 border border-emerald-200 text-emerald-800 text-xs font-medium px-4 py-2.5 rounded-lg">
          <Check className="w-4 h-4 shrink-0" />
          <span>{savedNotice}</span>
        </div>
      )}

      {error && (
        <div className="bg-red-50 border border-red-200 text-red-800 text-sm px-4 py-3 rounded-lg">
          {error}
        </div>
      )}

      <div className="bg-white border border-slate-200 rounded-lg overflow-hidden">
        {loading ? (
          <div className="p-6 text-sm text-slate-500">Loading class roster...</div>
        ) : rows.length === 0 ? (
          <div className="py-14 px-6 text-center">
            <CalendarCheck className="w-8 h-8 text-slate-300 mx-auto" />
            <h3 className="mt-3 text-sm font-semibold text-slate-900">No attendance entries for this class</h3>
            <p className="mt-1 text-xs text-slate-500">
              Select another subject or date to view attendance entries.
            </p>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50/70 text-xs font-medium text-slate-500">
                  <th className="py-2.5 px-4">ADM No</th>
                  <th className="py-2.5 px-4">Student Name</th>
                  <th className="py-2.5 px-4">Class</th>
                  <th className="py-2.5 px-4">Attendance Status</th>
                  <th className="py-2.5 px-4">Remarks</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200 text-sm">
                {rows.map((r) => (
                  <tr key={r.student_id} className="hover:bg-slate-50 transition-colors">
                    <td className="py-2.5 px-4 font-mono text-xs text-slate-600 whitespace-nowrap">
                      {r.student_code}
                    </td>
                    <td className="py-2.5 px-4 font-medium text-slate-900 whitespace-nowrap">
                      <div className="flex items-center gap-2.5">
                        <Avatar
                          name={`${r.first_name} ${r.last_name}`}
                          photoUrl={r.photo_url}
                          size="xs"
                        />
                        <span>
                          {r.first_name} {r.last_name}
                        </span>
                      </div>
                    </td>
                    <td className="py-2.5 px-4 text-xs text-slate-500 whitespace-nowrap">
                      {r.grade_level} · {r.section}
                    </td>
                    <td className="py-2.5 px-4 whitespace-nowrap">
                      {readOnly ? (
                        <span className="text-xs font-semibold text-slate-800">
                          {r.status || 'Not Marked'}
                        </span>
                      ) : (
                        <div className="inline-flex items-center gap-1 p-0.5 bg-slate-100 rounded-md">
                          {STATUS_OPTIONS.map((opt) => {
                            const active = r.status === opt;
                            let activeStyle = 'bg-white text-slate-900 shadow-xs';
                            if (active && opt === 'Present') activeStyle = 'bg-emerald-700 text-white';
                            if (active && opt === 'Late') activeStyle = 'bg-amber-600 text-white';
                            if (active && opt === 'Absent') activeStyle = 'bg-red-700 text-white';
                            if (active && opt === 'Excused') activeStyle = 'bg-slate-800 text-white';
                            return (
                              <button
                                key={opt}
                                type="button"
                                onClick={() => setStudentStatus(r.student_id, opt)}
                                className={`px-2.5 py-1 text-xs font-medium rounded transition-colors whitespace-nowrap shrink-0 ${
                                  active ? activeStyle : 'text-slate-600 hover:text-slate-900'
                                }`}
                              >
                                {opt}
                              </button>
                            );
                          })}
                        </div>
                      )}
                    </td>
                    <td className="py-2.5 px-4 min-w-[200px]">
                      {readOnly ? (
                        <span className="text-xs text-slate-600">{r.remarks || '—'}</span>
                      ) : (
                        <input
                          type="text"
                          value={r.remarks}
                          onChange={(e) => setStudentRemarks(r.student_id, e.target.value)}
                          placeholder="Optional note..."
                          className="w-full px-2.5 py-1 text-xs border border-slate-200 rounded bg-white text-slate-800 placeholder:text-slate-400 focus:outline-none focus:ring-1 focus:ring-[#047857]"
                        />
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {!readOnly && (
        <QrScannerModal
          open={scannerOpen}
          onClose={() => setScannerOpen(false)}
          courseId={selectedCourseId}
          courseLabel={(() => {
            const found = courses.find((c) => c.id === selectedCourseId);
            return found ? `${found.course_code} — ${found.title}` : 'Selected Subject';
          })()}
          date={date}
          onMarkedPresent={loadRegister}
        />
      )}
    </div>
  );
}
