import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  CalendarClock,
  CalendarDays,
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  ClipboardCheck,
  Clock,
  Copy,
  Download,
  FileText,
  GripVertical,
  LayoutList,
  Lock,
  Pencil,
  Plus,
  ShieldAlert,
  ShieldCheck,
  Trash2,
  Upload,
} from 'lucide-react';
import { api } from '../api';
import type {
  AssessmentQuestionType,
  AssessmentType,
  Course,
  HomeworkItem,
  HomeworkSubmission,
  QuestionScoreDetail,
  StructuredQuestion,
  Student,
  Teacher,
  TimetableEntry,
} from '../types';
import { Modal } from './Modal';

const DAYS = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];

const DEFAULT_TIME_SLOTS = [
  { start: '08:00', end: '09:00', label: 'Period 1' },
  { start: '09:00', end: '10:00', label: 'Period 2' },
  { start: '10:00', end: '10:30', label: 'Break' },
  { start: '10:30', end: '11:30', label: 'Period 3' },
  { start: '11:30', end: '12:30', label: 'Period 4' },
  { start: '13:00', end: '14:00', label: 'Period 5' },
  { start: '14:00', end: '15:00', label: 'Period 6' },
];

export function TimetableView({
  activeClassNames,
  canCreate = false,
  canEdit = false,
  canDelete = false,
}: {
  activeClassNames: string[];
  canCreate?: boolean;
  canEdit?: boolean;
  canDelete?: boolean;
}) {
  const [entries, setEntries] = useState<TimetableEntry[]>([]);
  const [courses, setCourses] = useState<Course[]>([]);
  const [teachers, setTeachers] = useState<Teacher[]>([]);
  const [classFilter, setClassFilter] = useState<string>('All');
  const [viewMode, setViewMode] = useState<'calendar' | 'list'>('calendar');
  const [showSaturday, setShowSaturday] = useState<boolean>(false);
  const [loading, setLoading] = useState(true);
  const [savingMove, setSavingMove] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [conflictWarning, setConflictWarning] = useState<string | null>(null);

  const [draggingId, setDraggingId] = useState<number | null>(null);
  const [dragOverCell, setDragOverCell] = useState<string | null>(null);

  const [modalOpen, setModalOpen] = useState(false);
  const [editingId, setEditingId] = useState<number | null>(null);
  const [form, setForm] = useState({
    day_of_week: 'Monday',
    period_label: 'Period 1',
    start_time: '08:00',
    end_time: '09:00',
    class_name: activeClassNames[0] || 'Basic 4',
    course_id: '',
    teacher_id: '',
    room: 'Room 101',
  });

  const loadData = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [tt, crs] = await Promise.all([
        api.getTimetables(classFilter),
        api.getCourses().catch(() => [] as Course[]),
      ]);
      setEntries(tt);
      setCourses(crs);
      if (tt.some((item) => item.day_of_week === 'Saturday')) {
        setShowSaturday(true);
      }
      if (canCreate || canEdit) {
        setTeachers(await api.getTeachers().catch(() => [] as Teacher[]));
      }
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Failed to load timetable');
    } finally {
      setLoading(false);
    }
  }, [classFilter, canCreate, canEdit]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  const activeDays = useMemo(
    () => (showSaturday ? DAYS : DAYS.slice(0, 5)),
    [showSaturday]
  );

  const timeSlots = useMemo(() => {
    const slotMap = new Map<string, { start: string; end: string; label: string }>();
    for (const s of DEFAULT_TIME_SLOTS) {
      slotMap.set(`${s.start}-${s.end}`, s);
    }
    for (const e of entries) {
      const key = `${e.start_time}-${e.end_time}`;
      if (!slotMap.has(key)) {
        slotMap.set(key, {
          start: e.start_time,
          end: e.end_time,
          label: e.period_label || `${e.start_time} Slot`,
        });
      }
    }
    return Array.from(slotMap.values()).sort((a, b) => a.start.localeCompare(b.start));
  }, [entries]);

  function openCreateModal(prefill?: { day: string; start: string; end: string; label: string }) {
    setEditingId(null);
    setForm({
      day_of_week: prefill?.day || 'Monday',
      period_label: prefill?.label || 'Period 1',
      start_time: prefill?.start || '08:00',
      end_time: prefill?.end || '09:00',
      class_name: classFilter !== 'All' ? classFilter : activeClassNames[0] || 'Basic 4',
      course_id: courses[0] ? String(courses[0].id) : '',
      teacher_id: teachers[0] ? String(teachers[0].id) : '',
      room: 'Room 101',
    });
    setModalOpen(true);
  }

  function openEditModal(item: TimetableEntry) {
    setEditingId(item.id);
    setForm({
      day_of_week: item.day_of_week,
      period_label: item.period_label,
      start_time: item.start_time,
      end_time: item.end_time,
      class_name: item.class_name,
      course_id: item.course_id ? String(item.course_id) : '',
      teacher_id: item.teacher_id ? String(item.teacher_id) : '',
      room: item.room || '',
    });
    setModalOpen(true);
  }

  async function handleSaveModal(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setConflictWarning(null);
    setNotice(null);
    try {
      if (editingId) {
        const res = await api.updateTimetable(editingId, {
          day_of_week: form.day_of_week,
          period_label: form.period_label,
          start_time: form.start_time,
          end_time: form.end_time,
          class_name: form.class_name,
          course_id: form.course_id ? Number(form.course_id) : null,
          teacher_id: form.teacher_id ? Number(form.teacher_id) : null,
          room: form.room,
        });
        if (res.conflicts && res.conflicts.length > 0) {
          setConflictWarning(
            `Schedule overlap detected on ${form.day_of_week} (${form.start_time}–${form.end_time}) with ${res.conflicts
              .map((c) => `${c.class_name} (${c.period_label})`)
              .join(', ')}.`
          );
        }
        setNotice(`Updated timetable period "${form.period_label}".`);
      } else {
        await api.createTimetable({
          day_of_week: form.day_of_week,
          period_label: form.period_label,
          start_time: form.start_time,
          end_time: form.end_time,
          class_name: form.class_name,
          course_id: form.course_id ? Number(form.course_id) : null,
          teacher_id: form.teacher_id ? Number(form.teacher_id) : null,
          room: form.room,
        });
        setNotice(`Added "${form.period_label}" to ${form.day_of_week}.`);
      }
      setModalOpen(false);
      await loadData();
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Unable to save timetable slot');
    }
  }

  async function handleDropIntoSlot(targetDay: string, slot: { start: string; end: string; label: string }) {
    setDragOverCell(null);
    if (!canEdit || !draggingId) return;
    const item = entries.find((e) => e.id === draggingId);
    setDraggingId(null);
    if (!item) return;
    if (item.day_of_week === targetDay && item.start_time === slot.start && item.end_time === slot.end) {
      return;
    }

    setSavingMove(true);
    setError(null);
    setConflictWarning(null);
    setNotice(null);

    const previousEntries = entries;
    setEntries((prev) =>
      prev.map((e) =>
        e.id === item.id
          ? { ...e, day_of_week: targetDay, start_time: slot.start, end_time: slot.end, period_label: slot.label }
          : e
      )
    );

    try {
      const res = await api.updateTimetable(item.id, {
        day_of_week: targetDay,
        start_time: slot.start,
        end_time: slot.end,
        period_label: slot.label,
      });
      if (res.entry) {
        setEntries((prev) => prev.map((e) => (e.id === item.id ? res.entry : e)));
      }
      if (res.conflicts && res.conflicts.length > 0) {
        setConflictWarning(
          `Conflict Alert: "${res.entry?.course_title || item.period_label}" moved to ${targetDay} ${slot.start}–${slot.end}, overlapping with ${res.conflicts
            .map((c) => `${c.class_name} (${c.period_label})`)
            .join(', ')}.`
        );
      } else {
        setNotice(
          `Reassigned ${item.course_title || item.period_label} (${item.class_name}) to ${targetDay} ${slot.start}–${slot.end}.`
        );
      }
    } catch (err: unknown) {
      setEntries(previousEntries);
      setError(err instanceof Error ? err.message : 'Unable to move period to target slot');
    } finally {
      setSavingMove(false);
    }
  }

  async function handleDelete(id: number) {
    await api.deleteTimetable(id);
    await loadData();
  }

  return (
    <div className="space-y-5">
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div className="flex flex-wrap items-center gap-3">
          <div className="inline-flex rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 p-0.5">
            <button
              type="button"
              onClick={() => setViewMode('calendar')}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-md transition-colors ${
                viewMode === 'calendar'
                  ? 'bg-[#047857] text-white'
                  : 'text-slate-600 dark:text-slate-300 hover:text-slate-900'
              }`}
            >
              <CalendarDays className="w-3.5 h-3.5" />
              <span>Weekly Calendar</span>
            </button>
            <button
              type="button"
              onClick={() => setViewMode('list')}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-md transition-colors ${
                viewMode === 'list'
                  ? 'bg-[#047857] text-white'
                  : 'text-slate-600 dark:text-slate-300 hover:text-slate-900'
              }`}
            >
              <LayoutList className="w-3.5 h-3.5" />
              <span>List Table</span>
            </button>
          </div>

          <select
            value={classFilter}
            onChange={(e) => setClassFilter(e.target.value)}
            className="px-3 py-2 text-xs sm:text-sm bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-lg text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-[#047857]"
          >
            <option value="All">All Active Classes</option>
            {activeClassNames.map((name) => (
              <option key={name} value={name}>
                {name}
              </option>
            ))}
          </select>

          {viewMode === 'calendar' && (
            <label className="inline-flex items-center gap-1.5 text-xs text-slate-600 dark:text-slate-300 cursor-pointer select-none">
              <input
                type="checkbox"
                checked={showSaturday}
                onChange={(e) => setShowSaturday(e.target.checked)}
                className="rounded border-slate-300 text-[#047857] focus:ring-[#047857]"
              />
              <span>Include Saturday</span>
            </label>
          )}

          <span className="text-xs text-slate-500 dark:text-slate-400 font-mono tabular-nums">
            {entries.length} period(s){savingMove ? ' · saving...' : ''}
          </span>
        </div>

        <div className="flex items-center gap-2">
          {canEdit && viewMode === 'calendar' && (
            <span className="hidden xl:inline text-xs text-slate-500 dark:text-slate-400">
              Drag period cards across slots to reschedule
            </span>
          )}
          {canCreate && (
            <button
              type="button"
              onClick={() => openCreateModal()}
              className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-[#047857] hover:bg-[#065f46] rounded-lg whitespace-nowrap shrink-0"
            >
              <Plus className="w-4 h-4" />
              <span>Add Timetable Period</span>
            </button>
          )}
        </div>
      </div>

      {notice && (
        <div className="flex items-center gap-2 bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-800 text-emerald-800 dark:text-emerald-200 text-xs font-medium px-4 py-2.5 rounded-lg">
          <Check className="w-4 h-4 shrink-0" />
          <span>{notice}</span>
        </div>
      )}

      {conflictWarning && (
        <div className="flex items-start gap-2 bg-amber-50 dark:bg-amber-950/40 border border-amber-300 dark:border-amber-800 text-amber-900 dark:text-amber-200 text-xs font-medium px-4 py-3 rounded-lg">
          <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5 text-amber-600" />
          <span>{conflictWarning}</span>
        </div>
      )}

      {error && (
        <div className="bg-red-50 dark:bg-red-950/40 border border-red-200 dark:border-red-800 text-red-800 dark:text-red-200 text-sm px-4 py-3 rounded-lg">
          {error}
        </div>
      )}

      {viewMode === 'calendar' ? (
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
          {loading ? (
            <div className="p-6 text-sm text-slate-500">Loading weekly timetable calendar...</div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full border-collapse min-w-[780px] table-fixed">
                <thead>
                  <tr className="bg-slate-50/80 dark:bg-slate-800/60 border-b border-slate-200 dark:border-slate-800 text-xs font-semibold text-slate-600 dark:text-slate-300">
                    <th className="w-32 py-3 px-3 text-left border-r border-slate-200 dark:border-slate-800">
                      Time Slot
                    </th>
                    {activeDays.map((day) => (
                      <th key={day} className="py-3 px-3 text-left border-r last:border-r-0 border-slate-200 dark:border-slate-800">
                        <div className="flex items-center justify-between">
                          <span>{day}</span>
                          <span className="font-mono text-[11px] font-normal text-slate-400 tabular-nums">
                            {entries.filter((e) => e.day_of_week === day).length}
                          </span>
                        </div>
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
                  {timeSlots.map((slot) => {
                    const slotKey = `${slot.start}-${slot.end}`;
                    return (
                      <tr key={slotKey} className="align-top">
                        <td className="py-3 px-3 border-r border-slate-200 dark:border-slate-800 bg-slate-50/40 dark:bg-slate-900/50">
                          <p className="text-xs font-semibold text-slate-800 dark:text-slate-200">{slot.label}</p>
                          <p className="mt-0.5 font-mono text-[11px] text-slate-500 dark:text-slate-400 tabular-nums">
                            {slot.start}–{slot.end}
                          </p>
                        </td>
                        {activeDays.map((day) => {
                          const cellId = `${day}::${slotKey}`;
                          const cellEntries = entries.filter(
                            (e) =>
                              e.day_of_week === day &&
                              e.start_time === slot.start &&
                              e.end_time === slot.end
                          );
                          const isHoverTarget = dragOverCell === cellId;
                          return (
                            <td
                              key={cellId}
                              onDragOver={(e) => {
                                if (!canEdit) return;
                                e.preventDefault();
                                e.dataTransfer.dropEffect = 'move';
                                if (dragOverCell !== cellId) setDragOverCell(cellId);
                              }}
                              onDragLeave={() => {
                                if (dragOverCell === cellId) setDragOverCell(null);
                              }}
                              onDrop={(e) => {
                                e.preventDefault();
                                handleDropIntoSlot(day, slot);
                              }}
                              className={`p-2 border-r last:border-r-0 border-slate-200 dark:border-slate-800 min-h-[88px] transition-colors ${
                                isHoverTarget
                                  ? 'bg-[#eef7f4] dark:bg-emerald-950/40 ring-2 ring-inset ring-[#047857]'
                                  : 'bg-white dark:bg-slate-900'
                              }`}
                            >
                              <div className="space-y-1.5">
                                {cellEntries.map((item) => (
                                  <div
                                    key={item.id}
                                    draggable={canEdit}
                                    onDragStart={(e) => {
                                      setDraggingId(item.id);
                                      e.dataTransfer.effectAllowed = 'move';
                                      e.dataTransfer.setData('text/plain', String(item.id));
                                    }}
                                    onDragEnd={() => {
                                      setDraggingId(null);
                                      setDragOverCell(null);
                                    }}
                                    className={`group rounded-lg border border-slate-200 dark:border-slate-700 bg-[#faf8f3] dark:bg-slate-800/80 p-2 text-xs transition-colors ${
                                      canEdit ? 'cursor-grab active:cursor-grabbing hover:border-[#047857]' : ''
                                    } ${draggingId === item.id ? 'opacity-50' : ''}`}
                                  >
                                    <div className="flex items-start justify-between gap-1">
                                      <div className="min-w-0 flex-1">
                                        <p className="font-semibold text-slate-900 dark:text-white truncate">
                                          {item.course_title || item.period_label}
                                        </p>
                                        <p className="text-[11px] text-[#047857] dark:text-emerald-400 font-medium truncate">
                                          {item.class_name}
                                          {item.room ? ` · ${item.room}` : ''}
                                        </p>
                                      </div>
                                      {canEdit && (
                                        <GripVertical className="w-3.5 h-3.5 text-slate-400 shrink-0 mt-0.5" />
                                      )}
                                    </div>
                                    <div className="mt-1.5 flex items-center justify-between gap-1 text-[11px] text-slate-500 dark:text-slate-400">
                                      <span className="truncate">{item.teacher_name || 'Unassigned'}</span>
                                      {(canEdit || canDelete) && (
                                        <div className="flex items-center gap-0.5 opacity-80 group-hover:opacity-100 shrink-0">
                                          {canEdit && (
                                            <button
                                              type="button"
                                              onClick={() => openEditModal(item)}
                                              title="Edit period"
                                              className="p-0.5 text-slate-500 hover:text-slate-900 dark:hover:text-white rounded"
                                            >
                                              <Pencil className="w-3 h-3" />
                                            </button>
                                          )}
                                          {canDelete && (
                                            <button
                                              type="button"
                                              onClick={() => handleDelete(item.id)}
                                              title="Delete period"
                                              className="p-0.5 text-slate-400 hover:text-red-700 rounded"
                                            >
                                              <Trash2 className="w-3 h-3" />
                                            </button>
                                          )}
                                        </div>
                                      )}
                                    </div>
                                  </div>
                                ))}
                                {canCreate && cellEntries.length === 0 && (
                                  <button
                                    type="button"
                                    onClick={() => openCreateModal({ day, ...slot })}
                                    className="w-full h-14 border border-dashed border-slate-200 dark:border-slate-700/80 rounded-lg text-[11px] text-slate-400 hover:text-[#047857] hover:border-[#047857] hover:bg-[#eef7f4]/50 dark:hover:bg-emerald-950/20 flex items-center justify-center gap-1 transition-colors"
                                  >
                                    <Plus className="w-3 h-3" />
                                    <span>Assign</span>
                                  </button>
                                )}
                              </div>
                            </td>
                          );
                        })}
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </div>
      ) : (
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg overflow-hidden">
          {loading ? (
            <div className="p-6 text-sm text-slate-500">Loading weekly timetable...</div>
          ) : entries.length === 0 ? (
            <div className="py-14 px-6 text-center">
              <CalendarClock className="w-8 h-8 text-slate-300 mx-auto" />
              <h3 className="mt-3 text-sm font-semibold text-slate-900 dark:text-white">No timetable periods scheduled</h3>
              <p className="mt-1 text-xs text-slate-500">
                Schedule class periods, subjects, rooms, and assigned teachers.
              </p>
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-800/50 text-xs font-medium text-slate-500 dark:text-slate-400">
                    <th className="py-2.5 px-4">Day</th>
                    <th className="py-2.5 px-4">Period &amp; Time</th>
                    <th className="py-2.5 px-4">Class</th>
                    <th className="py-2.5 px-4">Subject</th>
                    <th className="py-2.5 px-4">Teacher</th>
                    <th className="py-2.5 px-4">Room</th>
                    {(canEdit || canDelete) && <th className="py-2.5 px-4 text-right">Action</th>}
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200 dark:divide-slate-800 text-sm">
                  {entries.map((item) => (
                    <tr key={item.id} className="hover:bg-slate-50 dark:hover:bg-slate-800/40">
                      <td className="py-2.5 px-4 font-semibold text-slate-900 dark:text-white whitespace-nowrap">
                        {item.day_of_week}
                      </td>
                      <td className="py-2.5 px-4 whitespace-nowrap">
                        <span className="font-medium text-slate-800 dark:text-slate-200">{item.period_label}</span>
                        <span className="ml-2 font-mono text-xs text-slate-500 tabular-nums">
                          {item.start_time}–{item.end_time}
                        </span>
                      </td>
                      <td className="py-2.5 px-4 text-slate-700 dark:text-slate-300 whitespace-nowrap">
                        {item.class_name}
                      </td>
                      <td className="py-2.5 px-4 whitespace-nowrap">
                        <span className="font-medium text-[#047857] dark:text-emerald-400">
                          {item.course_title || 'General'}
                        </span>
                        {item.course_code && (
                          <span className="ml-2 font-mono text-xs text-slate-400">{item.course_code}</span>
                        )}
                      </td>
                      <td className="py-2.5 px-4 text-xs text-slate-600 dark:text-slate-400 whitespace-nowrap">
                        {item.teacher_name || 'Unassigned'}
                      </td>
                      <td className="py-2.5 px-4 font-mono text-xs text-slate-600 dark:text-slate-400 whitespace-nowrap">
                        {item.room}
                      </td>
                      {(canEdit || canDelete) && (
                        <td className="py-2.5 px-4 text-right whitespace-nowrap">
                          <div className="inline-flex items-center gap-1">
                            {canEdit && (
                              <button
                                type="button"
                                onClick={() => openEditModal(item)}
                                className="p-1.5 text-slate-400 hover:text-slate-900 rounded hover:bg-slate-100"
                              >
                                <Pencil className="w-4 h-4" />
                              </button>
                            )}
                            {canDelete && (
                              <button
                                type="button"
                                onClick={() => handleDelete(item.id)}
                                className="p-1.5 text-slate-400 hover:text-red-700 hover:bg-red-50 rounded"
                              >
                                <Trash2 className="w-4 h-4" />
                              </button>
                            )}
                          </div>
                        </td>
                      )}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}

      <Modal
        open={modalOpen}
        onClose={() => setModalOpen(false)}
        title={editingId ? 'Edit Timetable Period' : 'Add Timetable Period'}
      >
        <form onSubmit={handleSaveModal} className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Day of Week</label>
              <select
                value={form.day_of_week}
                onChange={(e) => setForm({ ...form, day_of_week: e.target.value })}
                className="w-full px-3 py-2 text-sm bg-white border border-slate-200 rounded-lg"
              >
                {DAYS.map((d) => (
                  <option key={d} value={d}>
                    {d}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Class</label>
              <select
                value={form.class_name}
                onChange={(e) => setForm({ ...form, class_name: e.target.value })}
                className="w-full px-3 py-2 text-sm bg-white border border-slate-200 rounded-lg"
              >
                {activeClassNames.map((name) => (
                  <option key={name} value={name}>
                    {name}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Period Label *</label>
              <input
                required
                type="text"
                value={form.period_label}
                onChange={(e) => setForm({ ...form, period_label: e.target.value })}
                className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Room</label>
              <input
                type="text"
                value={form.room}
                onChange={(e) => setForm({ ...form, room: e.target.value })}
                className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Start Time</label>
              <input
                required
                type="time"
                value={form.start_time}
                onChange={(e) => setForm({ ...form, start_time: e.target.value })}
                className="w-full px-3 py-2 text-sm font-mono border border-slate-200 rounded-lg"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">End Time</label>
              <input
                required
                type="time"
                value={form.end_time}
                onChange={(e) => setForm({ ...form, end_time: e.target.value })}
                className="w-full px-3 py-2 text-sm font-mono border border-slate-200 rounded-lg"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Subject</label>
              <select
                value={form.course_id}
                onChange={(e) => setForm({ ...form, course_id: e.target.value })}
                className="w-full px-3 py-2 text-sm bg-white border border-slate-200 rounded-lg"
              >
                <option value="">General Assembly / Break</option>
                {courses.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.course_code} — {c.title}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Teacher</label>
              <select
                value={form.teacher_id}
                onChange={(e) => setForm({ ...form, teacher_id: e.target.value })}
                className="w-full px-3 py-2 text-sm bg-white border border-slate-200 rounded-lg"
              >
                <option value="">Unassigned</option>
                {teachers.map((t) => (
                  <option key={t.id} value={t.id}>
                    {t.first_name} {t.last_name}
                  </option>
                ))}
              </select>
            </div>
          </div>
          <div className="flex justify-end gap-2 pt-3 border-t border-slate-200">
            <button type="button" onClick={() => setModalOpen(false)} className="px-4 py-2 text-xs text-slate-700">
              Cancel
            </button>
            <button type="submit" className="px-4 py-2 text-xs font-semibold text-white bg-[#047857] rounded-lg">
              {editingId ? 'Save Changes' : 'Save Period'}
            </button>
          </div>
        </form>
      </Modal>
    </div>
  );
}

// =====================================================================
// HOMEWORK, QUIZZES, CLASS TESTS & SAFE EXAM BROWSER (GOOGLE FORMS STYLE)
// =====================================================================

const ASSESSMENT_TYPES: AssessmentType[] = ['Assignment', 'Class Test', 'Quiz', 'Midterm', 'Final Exam'];

function makeQuestion(type: AssessmentQuestionType, index: number): StructuredQuestion {
  const id = `q_${Date.now()}_${index}`;
  if (type === 'mcq') {
    return {
      id,
      type: 'mcq',
      prompt: '',
      options: ['Option A', 'Option B', 'Option C', 'Option D'],
      correct_answer: 'Option A',
      model_answer: '',
      points: 5,
      required: true,
    };
  }
  if (type === 'true_false') {
    return {
      id,
      type: 'true_false',
      prompt: '',
      options: ['True', 'False'],
      correct_answer: 'True',
      model_answer: '',
      points: 5,
      required: true,
    };
  }
  if (type === 'short_answer') {
    return {
      id,
      type: 'short_answer',
      prompt: '',
      options: [],
      correct_answer: '',
      model_answer: '',
      points: 5,
      required: true,
    };
  }
  return {
    id,
    type: 'theory',
    prompt: '',
    options: [],
    correct_answer: '',
    model_answer: '',
    points: 10,
    required: true,
  };
}

function formatCountdown(secondsLeft: number): string {
  const mins = Math.floor(Math.max(0, secondsLeft) / 60);
  const secs = Math.max(0, secondsLeft) % 60;
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}

export function HomeworkView({
  activeClassNames,
  isStudentOrParent = false,
  canCreateAssignment = false,
  canGrade = false,
  canDelete = false,
}: {
  activeClassNames: string[];
  isStudentOrParent?: boolean;
  canCreateAssignment?: boolean;
  canGrade?: boolean;
  canDelete?: boolean;
}) {
  const [items, setItems] = useState<HomeworkItem[]>([]);
  const [courses, setCourses] = useState<Course[]>([]);
  const [students, setStudents] = useState<Student[]>([]);
  const [typeFilter, setTypeFilter] = useState<string>('All');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  // Builder Modal State
  const [builderOpen, setBuilderOpen] = useState(false);
  const [editingHomeworkId, setEditingHomeworkId] = useState<number | null>(null);
  const [formMeta, setFormMeta] = useState({
    title: '',
    description: '',
    assessment_type: 'Assignment' as AssessmentType,
    term: 'Term 2',
    class_name: activeClassNames[0] || 'Basic 4',
    course_id: '',
    due_date: new Date(Date.now() + 5 * 86400000).toISOString().slice(0, 10),
    time_limit_minutes: '20',
    seb_required: false,
    auto_grade: true,
    shuffle_questions: false,
    show_score_immediately: true,
    max_points: '20',
  });
  const [questionsDraft, setQuestionsDraft] = useState<StructuredQuestion[]>([]);

  async function handleImportQuestionsPdf(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const text = await file.text();
      const lines = text.split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
      const parsed: StructuredQuestion[] = [];
      let currentPrompt = '';
      let currentOptions: string[] = [];
      let currentCorrect = '';

      for (const line of lines) {
        if (/^([0-9]+\.|Q[0-9]+)/i.test(line)) {
          if (currentPrompt) {
            parsed.push({
              id: 'q_' + Math.random().toString(36).slice(2, 8),
              type: currentOptions.length > 0 ? 'mcq' : 'short_answer',
              prompt: currentPrompt.replace(/^([0-9]+\.|Q[0-9]+)\s*/i, ''),
              options: currentOptions.length > 0 ? currentOptions : ['A', 'B', 'C', 'D'],
              correct_answer: currentCorrect || currentOptions[0] || 'A',
              points: 5,
            });
          }
          currentPrompt = line;
          currentOptions = [];
          currentCorrect = '';
        } else if (/^[A-D]\./i.test(line)) {
          currentOptions.push(line.replace(/^[A-D]\.\s*/i, ''));
        } else if (/^Answer:/i.test(line)) {
          currentCorrect = line.replace(/^Answer:\s*/i, '');
        } else {
          if (!currentPrompt) currentPrompt = line;
          else currentPrompt += ' ' + line;
        }
      }
      if (currentPrompt) {
        parsed.push({
          id: 'q_' + Math.random().toString(36).slice(2, 8),
          type: currentOptions.length > 0 ? 'mcq' : 'short_answer',
          prompt: currentPrompt.replace(/^([0-9]+\.|Q[0-9]+)\s*/i, ''),
          options: currentOptions.length > 0 ? currentOptions : ['Option A', 'Option B', 'Option C', 'Option D'],
          correct_answer: currentCorrect || currentOptions[0] || 'Option A',
          points: 5,
        });
      }
      if (parsed.length > 0) {
        setQuestionsDraft((prev) => [...prev, ...parsed]);
        setNotice(`Successfully imported ${parsed.length} questions from PDF/Text file.`);
      } else {
        setNotice('No structured questions detected in the file. Please ensure questions are numbered.');
      }
    } catch {
      setNotice('Unable to parse questions from uploaded file.');
    }
    e.target.value = '';
  }

  // Student Exam Confirmation & Locked Runner State
  const [confirmTarget, setConfirmTarget] = useState<HomeworkItem | null>(null);
  const [lockedExam, setLockedExam] = useState<HomeworkItem | null>(null);
  const [examQuestions, setExamQuestions] = useState<StructuredQuestion[]>([]);
  const [examAnswers, setExamAnswers] = useState<Record<string, string>>({});
  const [examFallbackText, setExamFallbackText] = useState('');
  const [examTimeLeft, setExamTimeLeft] = useState<number | null>(null);
  const [tabSwitches, setTabSwitches] = useState(0);
  const [fullscreenExits, setFullscreenExits] = useState(0);
  const [lockWarning, setLockWarning] = useState<string | null>(null);
  const [submittingExam, setSubmittingExam] = useState(false);
  const [lastResult, setLastResult] = useState<{
    homework: HomeworkItem;
    autoScore: number | null;
    maxPoints: number;
    hasTheory: boolean;
    endedReason: string;
    questionScores: Record<string, QuestionScoreDetail>;
  } | null>(null);

  const wasFullscreenRef = useRef(false);
  const autoSubmitLockRef = useRef(false);
  const examAnswersRef = useRef<Record<string, string>>({});
  examAnswersRef.current = examAnswers;
  const tabSwitchesRef = useRef(0);
  tabSwitchesRef.current = tabSwitches;
  const fullscreenExitsRef = useRef(0);
  fullscreenExitsRef.current = fullscreenExits;

  // Submissions Review & Theory Grading Modal
  const [reviewHomework, setReviewHomework] = useState<HomeworkItem | null>(null);
  const [submissions, setSubmissions] = useState<HomeworkSubmission[]>([]);
  const [submitStudentId, setSubmitStudentId] = useState('');
  const [gradeDrafts, setGradeDrafts] = useState<
    Record<number, { feedback: string; questionScores: Record<string, QuestionScoreDetail>; manualTotal: string }>
  >({});

  const loadData = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [hw, crs, stus] = await Promise.all([
        api.getHomework(),
        api.getCourses().catch(() => [] as Course[]),
        isStudentOrParent ? Promise.resolve([] as Student[]) : api.getStudents().catch(() => [] as Student[]),
      ]);
      setItems(hw);
      setCourses(crs);
      setStudents(stus);
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Failed to load assessments & homework');
    } finally {
      setLoading(false);
    }
  }, [isStudentOrParent]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  const filteredItems = useMemo(() => {
    if (typeFilter === 'All') return items;
    return items.filter((item) => (item.assessment_type || 'Assignment') === typeFilter);
  }, [items, typeFilter]);

  function openNewBuilder() {
    setEditingHomeworkId(null);
    setFormMeta({
      title: '',
      description: '',
      assessment_type: 'Class Test',
      term: 'Term 2',
      class_name: activeClassNames[0] || 'Basic 4',
      course_id: courses[0] ? String(courses[0].id) : '',
      due_date: new Date(Date.now() + 5 * 86400000).toISOString().slice(0, 10),
      time_limit_minutes: '20',
      seb_required: true,
      auto_grade: true,
      shuffle_questions: false,
      show_score_immediately: true,
      max_points: '20',
    });
    setQuestionsDraft([makeQuestion('mcq', 1), makeQuestion('theory', 2)]);
    setBuilderOpen(true);
  }

  function openEditBuilder(hw: HomeworkItem) {
    setEditingHomeworkId(hw.id);
    setFormMeta({
      title: hw.title,
      description: hw.description || '',
      assessment_type: hw.assessment_type || 'Assignment',
      term: hw.term || 'Term 2',
      class_name: hw.class_name,
      course_id: hw.course_id ? String(hw.course_id) : '',
      due_date: hw.due_date,
      time_limit_minutes: String(hw.time_limit_minutes || 0),
      seb_required: Boolean(hw.seb_required),
      auto_grade: hw.auto_grade !== false,
      shuffle_questions: Boolean(hw.shuffle_questions),
      show_score_immediately: hw.show_score_immediately !== false,
      max_points: String(hw.max_points || 20),
    });
    setQuestionsDraft(
      (hw.questions || []).map((q, idx) => ({
        ...q,
        id: q.id || `q_${idx + 1}`,
        options: Array.isArray(q.options) ? [...q.options] : [],
      }))
    );
    setBuilderOpen(true);
  }

  const computedFormPoints = useMemo(() => {
    if (questionsDraft.length === 0) return Number(formMeta.max_points || 20);
    return questionsDraft.reduce((sum, q) => sum + Math.max(1, Number(q.points || 0)), 0);
  }, [questionsDraft, formMeta.max_points]);

  async function handleSaveAssessment(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setNotice(null);
    const cleanedQuestions = questionsDraft.filter((q) => q.prompt.trim().length > 0);
    try {
      const payload = {
        title: formMeta.title,
        description: formMeta.description,
        assessment_type: formMeta.assessment_type,
        term: formMeta.term,
        class_name: formMeta.class_name,
        course_id: formMeta.course_id ? Number(formMeta.course_id) : null,
        due_date: formMeta.due_date,
        max_points: computedFormPoints,
        form_mode: cleanedQuestions.length > 0 ? ('Structured' as const) : ('Text' as const),
        questions: cleanedQuestions,
        time_limit_minutes: Number(formMeta.time_limit_minutes || 0),
        seb_required: formMeta.seb_required,
        auto_grade: formMeta.auto_grade,
        shuffle_questions: formMeta.shuffle_questions,
        show_score_immediately: formMeta.show_score_immediately,
      };
      if (editingHomeworkId) {
        await api.updateHomework(editingHomeworkId, payload);
        setNotice(`Updated "${formMeta.title}" (${cleanedQuestions.length} questions · ${computedFormPoints} pts).`);
      } else {
        await api.createHomework(payload);
        setNotice(`Published "${formMeta.title}" (${cleanedQuestions.length} questions · ${computedFormPoints} pts).`);
      }
      setBuilderOpen(false);
      await loadData();
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Unable to save assessment');
    }
  }

  function updateQuestion(idx: number, patch: Partial<StructuredQuestion>) {
    setQuestionsDraft((prev) => prev.map((q, i) => (i === idx ? { ...q, ...patch } : q)));
  }

  function moveQuestion(idx: number, dir: -1 | 1) {
    const nextIdx = idx + dir;
    if (nextIdx < 0 || nextIdx >= questionsDraft.length) return;
    setQuestionsDraft((prev) => {
      const copy = [...prev];
      const [moved] = copy.splice(idx, 1);
      copy.splice(nextIdx, 0, moved);
      return copy;
    });
  }

  const submitLockedSession = useCallback(
    async (
      hw: HomeworkItem,
      reason: 'Submitted' | 'Time Expired' | 'Lockdown Exit Auto-Submit',
      fallbackTextVal = ''
    ) => {
      if (autoSubmitLockRef.current) return;
      autoSubmitLockRef.current = true;
      setSubmittingExam(true);
      try {
        if (document.fullscreenElement && document.exitFullscreen) {
          document.exitFullscreen().catch(() => {});
        }
        const res = await api.submitHomework(hw.id, {
          student_id: !isStudentOrParent && submitStudentId ? Number(submitStudentId) : undefined,
          answers: examAnswersRef.current,
          submission_text: fallbackTextVal,
          lockdown_confirmed: true,
          ended_reason: reason,
          tab_switches: tabSwitchesRef.current,
          fullscreen_exits: fullscreenExitsRef.current,
        });
        setLockedExam(null);
        setLastResult({
          homework: hw,
          autoScore: res.auto_score,
          maxPoints: res.max_points,
          hasTheory: res.has_theory,
          endedReason: reason,
          questionScores: res.question_scores || {},
        });
        setNotice(
          reason === 'Lockdown Exit Auto-Submit'
            ? `Session stopped and auto-submitted for "${hw.title}".`
            : `Assessment "${hw.title}" submitted (${reason}).`
        );
        await loadData();
      } catch (err: unknown) {
        setError(err instanceof Error ? err.message : 'Failed to submit assessment');
        setLockedExam(null);
      } finally {
        setSubmittingExam(false);
        autoSubmitLockRef.current = false;
      }
    },
    [isStudentOrParent, loadData, submitStudentId]
  );

  async function confirmAndStartLockedExam(hw: HomeworkItem) {
    setError(null);
    setLastResult(null);
    autoSubmitLockRef.current = false;
    try {
      const targetStudentId = !isStudentOrParent && submitStudentId ? Number(submitStudentId) : undefined;
      await api.startHomeworkSession(hw.id, targetStudentId);
      const qList = [...(hw.questions || [])];
      if (hw.shuffle_questions && qList.length > 1) {
        for (let i = qList.length - 1; i > 0; i--) {
          const j = Math.floor(Math.random() * (i + 1));
          [qList[i], qList[j]] = [qList[j], qList[i]];
        }
      }
      setConfirmTarget(null);
      setExamQuestions(qList);
      setExamAnswers({});
      setExamFallbackText('');
      setTabSwitches(0);
      setFullscreenExits(0);
      setLockWarning(null);
      setExamTimeLeft(hw.time_limit_minutes && hw.time_limit_minutes > 0 ? hw.time_limit_minutes * 60 : null);
      setLockedExam(hw);

      if (document.documentElement.requestFullscreen) {
        document.documentElement
          .requestFullscreen()
          .then(() => {
            wasFullscreenRef.current = true;
          })
          .catch(() => {
            wasFullscreenRef.current = false;
          });
      }
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Unable to start locked assessment session');
      setConfirmTarget(null);
    }
  }

  // Countdown timer inside Locked Exam Runner
  useEffect(() => {
    if (!lockedExam || examTimeLeft === null) return;
    if (examTimeLeft <= 0) {
      submitLockedSession(lockedExam, 'Time Expired', examFallbackText);
      return;
    }
    const id = window.setInterval(() => {
      setExamTimeLeft((prev) => (prev !== null ? prev - 1 : null));
    }, 1000);
    return () => window.clearInterval(id);
  }, [lockedExam, examTimeLeft, submitLockedSession, examFallbackText]);

  // Tab switch, focus loss, and fullscreen exit monitoring during Locked Exam Runner
  useEffect(() => {
    if (!lockedExam) return;

    const handleVisibility = () => {
      if (document.hidden) {
        setTabSwitches((prev) => {
          const next = prev + 1;
          setLockWarning(`Tab/window switch detected (${next}). Staying away or stopping submits the exam.`);
          if (lockedExam.seb_required && next >= 2) {
            submitLockedSession(lockedExam, 'Lockdown Exit Auto-Submit', examFallbackText);
          }
          return next;
        });
      }
    };

    const handleFullscreen = () => {
      if (wasFullscreenRef.current && !document.fullscreenElement) {
        setFullscreenExits((prev) => prev + 1);
        setLockWarning('Fullscreen lockdown exited — session auto-submitted.');
        submitLockedSession(lockedExam, 'Lockdown Exit Auto-Submit', examFallbackText);
      }
    };

    document.addEventListener('visibilitychange', handleVisibility);
    document.addEventListener('fullscreenchange', handleFullscreen);
    return () => {
      document.removeEventListener('visibilitychange', handleVisibility);
      document.removeEventListener('fullscreenchange', handleFullscreen);
    };
  }, [lockedExam, submitLockedSession, examFallbackText]);

  async function openReviewModal(hw: HomeworkItem) {
    setReviewHomework(hw);
    setNotice(null);
    const subs = await api.getHomeworkSubmissions(hw.id);
    setSubmissions(subs);
    const drafts: Record<
      number,
      { feedback: string; questionScores: Record<string, QuestionScoreDetail>; manualTotal: string }
    > = {};
    for (const s of subs) {
      drafts[s.id] = {
        feedback: s.feedback || '',
        questionScores: { ...(s.question_scores || {}) },
        manualTotal: s.score !== null && s.score !== undefined ? String(s.score) : String(hw.max_points),
      };
    }
    setGradeDrafts(drafts);
  }

  async function handleSaveTeacherGrade(sub: HomeworkSubmission) {
    if (!reviewHomework) return;
    const draft = gradeDrafts[sub.id];
    if (!draft) return;
    const hasQuestions = (reviewHomework.questions || []).length > 0;
    if (hasQuestions) {
      await api.gradeHomeworkSubmission(sub.id, {
        feedback: draft.feedback,
        question_scores: draft.questionScores,
      });
    } else {
      await api.gradeHomeworkSubmission(sub.id, {
        score: Number(draft.manualTotal || 0),
        feedback: draft.feedback,
      });
    }
    setNotice(`Saved grade for ${sub.student_name}.`);
    await openReviewModal(reviewHomework);
    await loadData();
  }

  async function handleDelete(id: number) {
    await api.deleteHomework(id);
    await loadData();
  }

  return (
    <div className="space-y-5">
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div className="flex flex-wrap items-center gap-3">
          <select
            value={typeFilter}
            onChange={(e) => setTypeFilter(e.target.value)}
            className="px-3 py-2 text-xs sm:text-sm bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-lg text-slate-900 dark:text-white"
          >
            <option value="All">All Assessments ({items.length})</option>
            {ASSESSMENT_TYPES.map((t) => (
              <option key={t} value={t}>
                {t}
              </option>
            ))}
          </select>
          <p className="text-xs sm:text-sm text-slate-600 dark:text-slate-400">
            {isStudentOrParent
              ? 'Open assignments & exams with Safe Exam lockdown confirmation and instant objective grading.'
              : 'Create Google Forms-style quizzes/exams with answer keys, auto-grading, theory marking & .seb lockdown configs.'}
          </p>
        </div>
        {canCreateAssignment && !isStudentOrParent && (
          <button
            type="button"
            onClick={openNewBuilder}
            className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-[#047857] hover:bg-[#065f46] rounded-lg whitespace-nowrap shrink-0"
          >
            <Plus className="w-4 h-4" />
            <span>Create Form / Exam</span>
          </button>
        )}
      </div>

      {notice && (
        <div className="flex items-center gap-2 bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-800 text-emerald-800 dark:text-emerald-200 text-xs font-medium px-4 py-2.5 rounded-lg">
          <Check className="w-4 h-4 shrink-0" />
          <span>{notice}</span>
        </div>
      )}

      {error && (
        <div className="bg-red-50 dark:bg-red-950/40 border border-red-200 dark:border-red-800 text-red-800 dark:text-red-200 text-sm px-4 py-3 rounded-lg">
          {error}
        </div>
      )}

      {/* Immediate Post-Exam Result Summary */}
      {lastResult && (
        <div className="bg-white dark:bg-slate-900 border border-emerald-300 dark:border-emerald-800 rounded-xl p-5 space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-slate-200 dark:border-slate-800 pb-3">
            <div>
              <p className="text-xs font-semibold uppercase tracking-wider text-[#047857] dark:text-emerald-400">
                Assessment Recorded · {lastResult.endedReason}
              </p>
              <h3 className="text-base font-bold text-slate-900 dark:text-white mt-0.5">
                {lastResult.homework.title}
              </h3>
            </div>
            <div className="text-left sm:text-right">
              <p className="text-xs text-slate-500 dark:text-slate-400">
                {lastResult.hasTheory ? 'Auto-Marked Objective Score' : 'Final Auto-Graded Score'}
              </p>
              <p className="font-mono text-2xl font-bold text-[#047857] dark:text-emerald-400 tabular-nums">
                {lastResult.autoScore !== null ? lastResult.autoScore : '—'} / {lastResult.maxPoints}
              </p>
            </div>
          </div>
          {lastResult.hasTheory && (
            <p className="text-xs text-slate-600 dark:text-slate-300">
              Theory questions have been sent to your teacher for manual marking. Your final combined score will automatically flow to the 30/70 Assessment Sheet.
            </p>
          )}
          <div className="flex justify-end">
            <button
              type="button"
              onClick={() => setLastResult(null)}
              className="px-3.5 py-1.5 text-xs font-semibold text-slate-700 dark:text-slate-200 bg-slate-100 dark:bg-slate-800 rounded-lg"
            >
              Close Summary
            </button>
          </div>
        </div>
      )}

      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
        {loading ? (
          <div className="p-6 text-sm text-slate-500">Loading assessments &amp; assignments...</div>
        ) : filteredItems.length === 0 ? (
          <div className="py-14 px-6 text-center">
            <ClipboardCheck className="w-8 h-8 text-slate-300 mx-auto" />
            <h3 className="mt-3 text-sm font-semibold text-slate-900 dark:text-white">
              No assessments published yet
            </h3>
            <p className="mt-1 text-xs text-slate-500">
              Create structured MCQ/Theory forms, Class Tests, and Locked Exams for your classes.
            </p>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-800/50 text-xs font-medium text-slate-500 dark:text-slate-400">
                  <th className="py-2.5 px-4">Assessment / Form</th>
                  <th className="py-2.5 px-4">Type · Term</th>
                  <th className="py-2.5 px-4">Class · Subject</th>
                  <th className="py-2.5 px-4">Security / Timer</th>
                  <th className="py-2.5 px-4 text-right">Points</th>
                  <th className="py-2.5 px-4 text-right">
                    {isStudentOrParent ? 'Your Result' : 'Submissions'}
                  </th>
                  <th className="py-2.5 px-4 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200 dark:divide-slate-800 text-sm">
                {filteredItems.map((hw) => {
                  const qCount = hw.questions?.length || 0;
                  const mySub = hw.my_submission;
                  const myDone = Boolean(
                    mySub &&
                      (mySub.status === 'Graded' ||
                        (mySub.ended_reason && mySub.ended_reason !== 'In Progress'))
                  );
                  return (
                    <tr key={hw.id} className="hover:bg-slate-50 dark:hover:bg-slate-800/40">
                      <td className="py-3 px-4">
                        <p className="font-semibold text-slate-900 dark:text-white">{hw.title}</p>
                        <p className="text-xs text-slate-500 dark:text-slate-400 truncate max-w-md">
                          {qCount > 0 ? `${qCount} structured questions` : 'Written response'} · Due {hw.due_date}
                        </p>
                      </td>
                      <td className="py-3 px-4 text-xs whitespace-nowrap">
                        <p className="font-semibold text-slate-800 dark:text-slate-200">
                          {hw.assessment_type || 'Assignment'}
                        </p>
                        <p className="text-slate-500 dark:text-slate-400">{hw.term || 'Term 2'}</p>
                      </td>
                      <td className="py-3 px-4 text-xs text-slate-700 dark:text-slate-300 whitespace-nowrap">
                        <p>{hw.class_name}</p>
                        <p className="text-slate-500 dark:text-slate-400">{hw.course_title || 'General'}</p>
                      </td>
                      <td className="py-3 px-4 text-xs whitespace-nowrap">
                        <div className="flex items-center gap-1.5 text-slate-700 dark:text-slate-300">
                          {hw.seb_required ? (
                            <>
                              <Lock className="w-3.5 h-3.5 text-amber-600 shrink-0" />
                              <span className="font-medium text-amber-800 dark:text-amber-300">SEB Locked</span>
                            </>
                          ) : (
                            <span className="text-slate-500">Standard</span>
                          )}
                          {hw.time_limit_minutes ? (
                            <span className="font-mono text-slate-500 tabular-nums">· {hw.time_limit_minutes}m</span>
                          ) : null}
                        </div>
                      </td>
                      <td className="py-3 px-4 text-right font-mono text-xs font-semibold tabular-nums text-slate-800 dark:text-slate-200">
                        {hw.max_points}
                      </td>
                      <td className="py-3 px-4 text-right font-mono text-xs tabular-nums">
                        {isStudentOrParent ? (
                          myDone ? (
                            <span className="font-semibold text-[#047857] dark:text-emerald-400">
                              {mySub?.score !== null && mySub?.score !== undefined ? `${mySub.score}/${hw.max_points}` : mySub?.status}
                            </span>
                          ) : (
                            <span className="text-slate-500">Pending</span>
                          )
                        ) : (
                          <span>{hw.submission_count ?? 0}</span>
                        )}
                      </td>
                      <td className="py-3 px-4 text-right whitespace-nowrap">
                        <div className="inline-flex items-center gap-1.5">
                          {isStudentOrParent ? (
                            myDone ? (
                              <button
                                type="button"
                                onClick={() =>
                                  setLastResult({
                                    homework: hw,
                                    autoScore: mySub?.score ?? mySub?.auto_score ?? null,
                                    maxPoints: hw.max_points,
                                    hasTheory: Boolean((hw.questions || []).some((q) => q.type === 'theory')),
                                    endedReason: mySub?.ended_reason || 'Submitted',
                                    questionScores: mySub?.question_scores || {},
                                  })
                                }
                                className="px-2.5 py-1.5 text-xs font-semibold text-[#047857] bg-[#eef7f4] dark:bg-emerald-950/60 rounded-lg"
                              >
                                View Result
                              </button>
                            ) : (
                              <button
                                type="button"
                                onClick={() => setConfirmTarget(hw)}
                                className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-semibold text-white bg-[#047857] hover:bg-[#065f46] rounded-lg"
                              >
                                <ShieldCheck className="w-3.5 h-3.5" />
                                <span>Start Assessment</span>
                              </button>
                            )
                          ) : (
                            <>
                              {hw.seb_required && (
                                <button
                                  type="button"
                                  onClick={() => api.downloadHomeworkSebConfig(hw.id, hw.title)}
                                  title="Download Safe Exam Browser (.seb) settings"
                                  className="inline-flex items-center gap-1 px-2 py-1 text-xs font-medium text-amber-800 bg-amber-50 hover:bg-amber-100 rounded border border-amber-200"
                                >
                                  <Download className="w-3.5 h-3.5" />
                                  <span>.seb</span>
                                </button>
                              )}
                              <button
                                type="button"
                                onClick={() => {
                                  setSubmitStudentId(students[0] ? String(students[0].id) : '');
                                  setConfirmTarget(hw);
                                }}
                                className="px-2.5 py-1 text-xs font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 rounded"
                              >
                                Test Runner
                              </button>
                              <button
                                type="button"
                                onClick={() => openReviewModal(hw)}
                                className="px-2.5 py-1 text-xs font-semibold text-[#047857] bg-emerald-50 hover:bg-emerald-100 rounded"
                              >
                                Responses &amp; Mark
                              </button>
                              {canCreateAssignment && (
                                <button
                                  type="button"
                                  onClick={() => openEditBuilder(hw)}
                                  title="Edit questions & answer key"
                                  className="p-1.5 text-slate-400 hover:text-slate-900 hover:bg-slate-100 rounded"
                                >
                                  <Pencil className="w-4 h-4" />
                                </button>
                              )}
                              {canDelete && (
                                <button
                                  type="button"
                                  onClick={() => handleDelete(hw.id)}
                                  title="Delete assessment"
                                  className="p-1.5 text-slate-400 hover:text-red-700 hover:bg-red-50 rounded"
                                >
                                  <Trash2 className="w-4 h-4" />
                                </button>
                              )}
                            </>
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Teacher Google Forms Assessment Builder Modal */}
      <Modal
        open={builderOpen}
        onClose={() => setBuilderOpen(false)}
        title={editingHomeworkId ? 'Edit Assessment & Answer Key' : 'Create Google Forms-Style Assessment'}
        subtitle={`Total Points: ${computedFormPoints} · Questions: ${questionsDraft.length}`}
        maxWidth="max-w-4xl"
      >
        <form onSubmit={handleSaveAssessment} className="space-y-5 max-h-[78vh] overflow-y-auto pr-1">
          <div className="bg-[#faf8f3] border border-slate-200 rounded-xl p-4 space-y-3">
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div className="sm:col-span-2">
                <label className="block text-xs font-medium text-slate-700 mb-1">Assessment Title *</label>
                <input
                  required
                  type="text"
                  value={formMeta.title}
                  onChange={(e) => setFormMeta({ ...formMeta, title: e.target.value })}
                  placeholder="e.g. Basic 4 Numeracy Class Test 2"
                  className="w-full px-3 py-2 text-sm bg-white border border-slate-200 rounded-lg"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Category</label>
                <select
                  value={formMeta.assessment_type}
                  onChange={(e) => setFormMeta({ ...formMeta, assessment_type: e.target.value as AssessmentType })}
                  className="w-full px-3 py-2 text-sm bg-white border border-slate-200 rounded-lg"
                >
                  {ASSESSMENT_TYPES.map((t) => (
                    <option key={t} value={t}>
                      {t}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Target Class</label>
                <select
                  value={formMeta.class_name}
                  onChange={(e) => setFormMeta({ ...formMeta, class_name: e.target.value })}
                  className="w-full px-3 py-2 text-sm bg-white border border-slate-200 rounded-lg"
                >
                  {activeClassNames.map((c) => (
                    <option key={c} value={c}>
                      {c}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Subject</label>
                <select
                  value={formMeta.course_id}
                  onChange={(e) => setFormMeta({ ...formMeta, course_id: e.target.value })}
                  className="w-full px-3 py-2 text-sm bg-white border border-slate-200 rounded-lg"
                >
                  <option value="">General</option>
                  {courses.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.course_code} — {c.title}
                    </option>
                  ))}
                </select>
              </div>
              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">Term</label>
                  <select
                    value={formMeta.term}
                    onChange={(e) => setFormMeta({ ...formMeta, term: e.target.value })}
                    className="w-full px-2.5 py-2 text-sm bg-white border border-slate-200 rounded-lg"
                  >
                    <option value="Term 1">Term 1</option>
                    <option value="Term 2">Term 2</option>
                    <option value="Term 3">Term 3</option>
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">Timer (mins)</label>
                  <input
                    type="number"
                    min={0}
                    max={240}
                    value={formMeta.time_limit_minutes}
                    onChange={(e) => setFormMeta({ ...formMeta, time_limit_minutes: e.target.value })}
                    className="w-full px-2.5 py-2 text-sm font-mono bg-white border border-slate-200 rounded-lg"
                  />
                </div>
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Due Date</label>
                <input
                  required
                  type="date"
                  value={formMeta.due_date}
                  onChange={(e) => setFormMeta({ ...formMeta, due_date: e.target.value })}
                  className="w-full px-3 py-2 text-sm font-mono bg-white border border-slate-200 rounded-lg"
                />
              </div>
              <div className="sm:col-span-2">
                <label className="block text-xs font-medium text-slate-700 mb-1">Instructions for Students</label>
                <input
                  type="text"
                  value={formMeta.description}
                  onChange={(e) => setFormMeta({ ...formMeta, description: e.target.value })}
                  placeholder="Answer all questions cleanly. Once confirmed, do not leave the screen."
                  className="w-full px-3 py-2 text-sm bg-white border border-slate-200 rounded-lg"
                />
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2 pt-2 border-t border-slate-200">
              <label className="flex items-center gap-2 text-xs text-slate-700 cursor-pointer">
                <input
                  type="checkbox"
                  checked={formMeta.seb_required}
                  onChange={(e) => setFormMeta({ ...formMeta, seb_required: e.target.checked })}
                  className="rounded border-slate-300 text-[#047857]"
                />
                <span>Safe Exam Browser / Locked</span>
              </label>
              <label className="flex items-center gap-2 text-xs text-slate-700 cursor-pointer">
                <input
                  type="checkbox"
                  checked={formMeta.auto_grade}
                  onChange={(e) => setFormMeta({ ...formMeta, auto_grade: e.target.checked })}
                  className="rounded border-slate-300 text-[#047857]"
                />
                <span>Auto-mark Objective Qs</span>
              </label>
              <label className="flex items-center gap-2 text-xs text-slate-700 cursor-pointer">
                <input
                  type="checkbox"
                  checked={formMeta.show_score_immediately}
                  onChange={(e) => setFormMeta({ ...formMeta, show_score_immediately: e.target.checked })}
                  className="rounded border-slate-300 text-[#047857]"
                />
                <span>Show Score Right Away</span>
              </label>
              <label className="flex items-center gap-2 text-xs text-slate-700 cursor-pointer">
                <input
                  type="checkbox"
                  checked={formMeta.shuffle_questions}
                  onChange={(e) => setFormMeta({ ...formMeta, shuffle_questions: e.target.checked })}
                  className="rounded border-slate-300 text-[#047857]"
                />
                <span>Shuffle Questions</span>
              </label>
            </div>
          </div>

          {/* Question Cards Stack */}
          <div className="space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h4 className="text-xs font-bold uppercase tracking-wider text-slate-600">
                Questions &amp; Answer Keys ({questionsDraft.length})
              </h4>
              <div className="flex flex-wrap items-center gap-1.5">
                <label className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-white bg-slate-800 hover:bg-slate-900 rounded-lg cursor-pointer">
                  <Upload className="w-3.5 h-3.5" />
                  <span>Import Questions from PDF / Text</span>
                  <input
                    type="file"
                    accept=".pdf,.txt,.doc,.docx,text/plain,application/pdf"
                    onChange={handleImportQuestionsPdf}
                    className="hidden"
                  />
                </label>
                {(['mcq', 'true_false', 'short_answer', 'theory'] as AssessmentQuestionType[]).map((qt) => (
                  <button
                    key={qt}
                    type="button"
                    onClick={() => setQuestionsDraft((prev) => [...prev, makeQuestion(qt, prev.length + 1)])}
                    className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-[#047857] bg-[#eef7f4] hover:bg-emerald-100 border border-emerald-200 rounded-lg"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    <span>
                      {qt === 'mcq'
                        ? 'MCQ'
                        : qt === 'true_false'
                        ? 'True/False'
                        : qt === 'short_answer'
                        ? 'Short Answer'
                        : 'Theory'}
                    </span>
                  </button>
                ))}
              </div>
            </div>

            {questionsDraft.length === 0 ? (
              <div className="border border-dashed border-slate-300 rounded-xl p-6 text-center text-xs text-slate-500">
                Add MCQ, True/False, Short Answer, or Theory questions above, or leave empty for a classic essay homework prompt.
                {questionsDraft.length === 0 && (
                  <div className="mt-3 flex justify-center">
                    <div className="w-40">
                      <label className="block text-[11px] font-medium text-slate-600 mb-1">Written Max Points</label>
                      <input
                        type="number"
                        min={1}
                        value={formMeta.max_points}
                        onChange={(e) => setFormMeta({ ...formMeta, max_points: e.target.value })}
                        className="w-full px-3 py-1.5 text-xs font-mono border border-slate-200 rounded-lg"
                      />
                    </div>
                  </div>
                )}
              </div>
            ) : (
              questionsDraft.map((q, idx) => (
                <div key={q.id} className="bg-white border border-slate-200 rounded-xl p-4 space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <span className="font-mono text-xs font-bold text-slate-500">Q{idx + 1}</span>
                      <select
                        value={q.type}
                        onChange={(e) => {
                          const nextType = e.target.value as AssessmentQuestionType;
                          updateQuestion(idx, {
                            type: nextType,
                            options:
                              nextType === 'true_false'
                                ? ['True', 'False']
                                : nextType === 'mcq'
                                ? q.options.length >= 2
                                  ? q.options
                                  : ['Option A', 'Option B', 'Option C', 'Option D']
                                : [],
                            correct_answer: nextType === 'true_false' ? 'True' : '',
                          });
                        }}
                        className="px-2.5 py-1 text-xs font-medium bg-slate-50 border border-slate-200 rounded-md"
                      >
                        <option value="mcq">Multiple Choice (Auto-Graded)</option>
                        <option value="true_false">True / False (Auto-Graded)</option>
                        <option value="short_answer">Short Answer (Auto-Graded)</option>
                        <option value="theory">Theory / Essay (Teacher Marked)</option>
                      </select>
                    </div>

                    <div className="flex items-center gap-1.5">
                      <label className="text-xs text-slate-600 flex items-center gap-1">
                        <span>Pts</span>
                        <input
                          type="number"
                          min={1}
                          max={100}
                          value={q.points}
                          onChange={(e) => updateQuestion(idx, { points: Math.max(1, Number(e.target.value || 1)) })}
                          className="w-16 px-2 py-1 text-xs font-mono border border-slate-200 rounded"
                        />
                      </label>
                      <button
                        type="button"
                        onClick={() => moveQuestion(idx, -1)}
                        disabled={idx === 0}
                        className="p-1 text-slate-400 hover:text-slate-700 disabled:opacity-30"
                        title="Move up"
                      >
                        <ChevronUp className="w-4 h-4" />
                      </button>
                      <button
                        type="button"
                        onClick={() => moveQuestion(idx, 1)}
                        disabled={idx === questionsDraft.length - 1}
                        className="p-1 text-slate-400 hover:text-slate-700 disabled:opacity-30"
                        title="Move down"
                      >
                        <ChevronDown className="w-4 h-4" />
                      </button>
                      <button
                        type="button"
                        onClick={() =>
                          setQuestionsDraft((prev) => [
                            ...prev.slice(0, idx + 1),
                            { ...q, id: `q_${Date.now()}_dup_${idx}`, options: [...q.options] },
                            ...prev.slice(idx + 1),
                          ])
                        }
                        className="p-1 text-slate-400 hover:text-slate-700"
                        title="Duplicate question"
                      >
                        <Copy className="w-3.5 h-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => setQuestionsDraft((prev) => prev.filter((_, i) => i !== idx))}
                        className="p-1 text-slate-400 hover:text-red-700"
                        title="Delete question"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </div>
                  </div>

                  <textarea
                    rows={2}
                    required
                    value={q.prompt}
                    onChange={(e) => updateQuestion(idx, { prompt: e.target.value })}
                    placeholder="Enter question text..."
                    className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg"
                  />

                  {q.type === 'mcq' && (
                    <div className="space-y-1.5">
                      <p className="text-[11px] font-medium text-slate-500">
                        Select the radio button next to the correct answer key:
                      </p>
                      {q.options.map((opt, optIdx) => (
                        <div key={optIdx} className="flex items-center gap-2">
                          <input
                            type="radio"
                            name={`ans_${q.id}`}
                            checked={q.correct_answer === opt && opt.trim().length > 0}
                            onChange={() => updateQuestion(idx, { correct_answer: opt })}
                            className="text-[#047857] focus:ring-[#047857]"
                          />
                          <input
                            type="text"
                            value={opt}
                            onChange={(e) => {
                              const nextVal = e.target.value;
                              const nextOpts = q.options.map((o, oi) => (oi === optIdx ? nextVal : o));
                              updateQuestion(idx, {
                                options: nextOpts,
                                correct_answer: q.correct_answer === opt ? nextVal : q.correct_answer,
                              });
                            }}
                            className="flex-1 px-2.5 py-1.5 text-xs border border-slate-200 rounded-md"
                          />
                          {q.options.length > 2 && (
                            <button
                              type="button"
                              onClick={() => {
                                const nextOpts = q.options.filter((_, oi) => oi !== optIdx);
                                updateQuestion(idx, {
                                  options: nextOpts,
                                  correct_answer: q.correct_answer === opt ? nextOpts[0] || '' : q.correct_answer,
                                });
                              }}
                              className="text-xs text-slate-400 hover:text-red-700 px-1.5"
                            >
                              Remove
                            </button>
                          )}
                        </div>
                      ))}
                      <button
                        type="button"
                        onClick={() =>
                          updateQuestion(idx, { options: [...q.options, `Option ${String.fromCharCode(65 + q.options.length)}`] })
                        }
                        className="text-xs font-medium text-[#047857] hover:underline"
                      >
                        + Add Option
                      </button>
                    </div>
                  )}

                  {q.type === 'true_false' && (
                    <div className="flex items-center gap-3 text-xs">
                      <span className="font-medium text-slate-600">Correct Answer Key:</span>
                      {['True', 'False'].map((tf) => (
                        <label key={tf} className="inline-flex items-center gap-1.5 cursor-pointer">
                          <input
                            type="radio"
                            name={`tf_${q.id}`}
                            checked={q.correct_answer === tf}
                            onChange={() => updateQuestion(idx, { correct_answer: tf })}
                            className="text-[#047857]"
                          />
                          <span>{tf}</span>
                        </label>
                      ))}
                    </div>
                  )}

                  {q.type === 'short_answer' && (
                    <div>
                      <label className="block text-[11px] font-medium text-slate-600 mb-1">
                        Accepted Correct Answer(s) — separate variants with semicolon (;)
                      </label>
                      <input
                        type="text"
                        value={q.correct_answer || ''}
                        onChange={(e) => updateQuestion(idx, { correct_answer: e.target.value })}
                        placeholder="e.g. Accra; Greater Accra"
                        className="w-full px-3 py-1.5 text-xs border border-slate-200 rounded-lg"
                      />
                    </div>
                  )}

                  {q.type === 'theory' && (
                    <div>
                      <label className="block text-[11px] font-medium text-slate-600 mb-1">
                        Teacher Marking Rubric / Model Answer (for manual grading reference)
                      </label>
                      <textarea
                        rows={2}
                        value={q.model_answer || ''}
                        onChange={(e) => updateQuestion(idx, { model_answer: e.target.value })}
                        placeholder="Outline key points for awarding marks..."
                        className="w-full px-3 py-1.5 text-xs border border-slate-200 rounded-lg"
                      />
                    </div>
                  )}
                </div>
              ))
            )}
          </div>

          <div className="flex justify-end gap-2 pt-3 border-t border-slate-200">
            <button type="button" onClick={() => setBuilderOpen(false)} className="px-4 py-2 text-xs text-slate-700">
              Cancel
            </button>
            <button type="submit" className="px-4 py-2 text-xs font-semibold text-white bg-[#047857] hover:bg-[#065f46] rounded-lg">
              {editingHomeworkId ? 'Save Form Changes' : 'Publish Assessment'}
            </button>
          </div>
        </form>
      </Modal>

      {/* Pre-Exam Confirmation Gate Modal */}
      <Modal
        open={Boolean(confirmTarget)}
        onClose={() => setConfirmTarget(null)}
        title={confirmTarget ? `Confirm Start: ${confirmTarget.title}` : 'Start Assessment'}
        subtitle={
          confirmTarget
            ? `${confirmTarget.assessment_type || 'Assignment'} · ${confirmTarget.class_name} · ${confirmTarget.max_points} pts`
            : ''
        }
      >
        {confirmTarget && (
          <div className="space-y-4">
            <div className="bg-amber-50 border border-amber-200 rounded-xl p-4 flex items-start gap-3 text-xs text-amber-950">
              <ShieldAlert className="w-5 h-5 text-amber-700 shrink-0 mt-0.5" />
              <div className="space-y-1.5">
                <p className="font-semibold text-sm">Exam Lockdown &amp; Auto-Submission Rules</p>
                <p>
                  Once you click <strong>Confirm &amp; Start Session</strong>, your attempt starts immediately and enters locked focus mode:
                </p>
                <ul className="list-disc pl-4 space-y-1">
                  <li>You cannot pause, restart, or re-open this assessment after confirmation.</li>
                  <li>Stopping the session or exiting fullscreen/switching away immediately auto-submits your answers.</li>
                  <li>Objective answers are graded instantly and recorded for your teacher.</li>
                </ul>
              </div>
            </div>

            {!isStudentOrParent && students.length > 0 && (
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  Run Assessment As Student (Staff Preview / Supervised Mode)
                </label>
                <select
                  value={submitStudentId}
                  onChange={(e) => setSubmitStudentId(e.target.value)}
                  className="w-full px-3 py-2 text-xs bg-white border border-slate-200 rounded-lg"
                >
                  {students.map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.student_code} — {s.first_name} {s.last_name} ({s.grade_level})
                    </option>
                  ))}
                </select>
              </div>
            )}

            <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-slate-200">
              {confirmTarget.seb_required ? (
                <button
                  type="button"
                  onClick={() => api.downloadHomeworkSebConfig(confirmTarget.id, confirmTarget.title)}
                  className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-lg"
                >
                  <FileText className="w-3.5 h-3.5" />
                  <span>Download .seb Exam Launcher</span>
                </button>
              ) : (
                <span className="text-xs text-slate-500">
                  {confirmTarget.time_limit_minutes ? `Duration: ${confirmTarget.time_limit_minutes} minutes` : 'Untimed'}
                </span>
              )}
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setConfirmTarget(null)}
                  className="px-4 py-2 text-xs text-slate-600 hover:bg-slate-100 rounded-lg"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  onClick={() => confirmAndStartLockedExam(confirmTarget)}
                  className="px-4 py-2 text-xs font-semibold text-white bg-[#047857] hover:bg-[#065f46] rounded-lg"
                >
                  Confirm &amp; Start Session
                </button>
              </div>
            </div>
          </div>
        )}
      </Modal>

      {/* Locked Exam Runner Fullscreen Overlay */}
      {lockedExam && (
        <div
          className="fixed inset-0 z-50 bg-[#faf8f3] dark:bg-slate-950 flex flex-col overflow-hidden"
          onContextMenu={(e) => e.preventDefault()}
          onCopy={(e) => e.preventDefault()}
          onPaste={(e) => e.preventDefault()}
        >
          <div className="bg-[#062e23] text-white px-6 py-3.5 flex flex-wrap items-center justify-between gap-4 border-b border-[#0b3e30]">
            <div>
              <div className="flex items-center gap-2 text-xs text-emerald-300 font-semibold">
                <Lock className="w-3.5 h-3.5 text-amber-300" />
                <span>
                  SAFE EXAM LOCKDOWN ACTIVE · {lockedExam.assessment_type || 'Assessment'}
                </span>
              </div>
              <h2 className="font-display text-lg font-bold text-white">{lockedExam.title}</h2>
            </div>

            <div className="flex items-center gap-3">
              {examTimeLeft !== null && (
                <div className="px-3 py-1.5 rounded-lg bg-[#0b3e30] border border-emerald-700 flex items-center gap-1.5 font-mono text-sm font-bold tabular-nums">
                  <Clock className="w-4 h-4 text-amber-300" />
                  <span className={examTimeLeft < 120 ? 'text-red-300' : 'text-white'}>
                    {formatCountdown(examTimeLeft)}
                  </span>
                </div>
              )}
              <button
                type="button"
                disabled={submittingExam}
                onClick={() => submitLockedSession(lockedExam, 'Lockdown Exit Auto-Submit', examFallbackText)}
                className="px-3.5 py-2 text-xs font-semibold bg-red-700 hover:bg-red-800 text-white rounded-lg disabled:opacity-50"
              >
                Stop &amp; Auto-Submit
              </button>
              <button
                type="button"
                disabled={submittingExam}
                onClick={() => submitLockedSession(lockedExam, 'Submitted', examFallbackText)}
                className="px-4 py-2 text-xs font-semibold bg-[#059669] hover:bg-emerald-500 text-white rounded-lg disabled:opacity-50"
              >
                {submittingExam ? 'Submitting...' : 'Submit Answers'}
              </button>
            </div>
          </div>

          {lockWarning && (
            <div className="bg-amber-100 border-b border-amber-300 text-amber-950 px-6 py-2 text-xs font-semibold flex items-center gap-2">
              <AlertTriangle className="w-4 h-4 text-amber-700 shrink-0" />
              <span>{lockWarning}</span>
            </div>
          )}

          <div className="flex-1 overflow-y-auto px-4 sm:px-8 py-6">
            <div className="max-w-3xl mx-auto space-y-5">
              {lockedExam.description && (
                <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4 text-sm text-slate-700 dark:text-slate-300">
                  {lockedExam.description}
                </div>
              )}

              {examQuestions.length === 0 ? (
                <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 space-y-2">
                  <label className="block text-sm font-semibold text-slate-900 dark:text-white">
                    Written Assignment Response
                  </label>
                  <textarea
                    rows={8}
                    value={examFallbackText}
                    onChange={(e) => setExamFallbackText(e.target.value)}
                    placeholder="Type your complete assignment response here..."
                    className="w-full px-3 py-2 text-sm border border-slate-200 dark:border-slate-700 rounded-lg bg-white dark:bg-slate-800 text-slate-900 dark:text-white"
                  />
                </div>
              ) : (
                examQuestions.map((q, idx) => (
                  <div
                    key={q.id}
                    className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 space-y-3"
                  >
                    <div className="flex items-start justify-between gap-3">
                      <p className="text-sm font-semibold text-slate-900 dark:text-white">
                        <span className="font-mono text-[#047857] dark:text-emerald-400 mr-2">Q{idx + 1}.</span>
                        {q.prompt}
                      </p>
                      <span className="font-mono text-xs text-slate-500 shrink-0 tabular-nums">
                        {q.points} pts
                      </span>
                    </div>

                    {(q.type === 'mcq' || q.type === 'true_false') && (
                      <div className="space-y-2 pt-1">
                        {(q.type === 'true_false' ? ['True', 'False'] : q.options).map((opt) => {
                          const selected = examAnswers[q.id] === opt;
                          return (
                            <label
                              key={opt}
                              className={`flex items-center gap-3 px-3.5 py-2.5 rounded-lg border text-sm cursor-pointer transition-colors ${
                                selected
                                  ? 'border-[#047857] bg-[#eef7f4] dark:bg-emerald-950/40 text-slate-900 dark:text-white font-medium'
                                  : 'border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800 text-slate-700 dark:text-slate-300'
                              }`}
                            >
                              <input
                                type="radio"
                                name={`runner_${q.id}`}
                                checked={selected}
                                onChange={() => setExamAnswers((prev) => ({ ...prev, [q.id]: opt }))}
                                className="text-[#047857]"
                              />
                              <span>{opt}</span>
                            </label>
                          );
                        })}
                      </div>
                    )}

                    {q.type === 'short_answer' && (
                      <input
                        type="text"
                        value={examAnswers[q.id] || ''}
                        onChange={(e) => setExamAnswers((prev) => ({ ...prev, [q.id]: e.target.value }))}
                        placeholder="Type short exact answer..."
                        className="w-full px-3 py-2 text-sm border border-slate-200 dark:border-slate-700 rounded-lg bg-white dark:bg-slate-800 text-slate-900 dark:text-white"
                      />
                    )}

                    {q.type === 'theory' && (
                      <textarea
                        rows={4}
                        value={examAnswers[q.id] || ''}
                        onChange={(e) => setExamAnswers((prev) => ({ ...prev, [q.id]: e.target.value }))}
                        placeholder="Write your detailed theory explanation..."
                        className="w-full px-3 py-2 text-sm border border-slate-200 dark:border-slate-700 rounded-lg bg-white dark:bg-slate-800 text-slate-900 dark:text-white"
                      />
                    )}
                  </div>
                ))
              )}
            </div>
          </div>
        </div>
      )}

      {/* Teacher Review & Theory Grading Modal */}
      <Modal
        open={Boolean(reviewHomework)}
        onClose={() => setReviewHomework(null)}
        title={reviewHomework ? `Submissions · ${reviewHomework.title}` : 'Submissions'}
        subtitle={
          reviewHomework
            ? `${reviewHomework.assessment_type || 'Assignment'} · ${reviewHomework.class_name} · Max ${reviewHomework.max_points} pts`
            : ''
        }
        maxWidth="max-w-3xl"
      >
        <div className="space-y-4 max-h-[75vh] overflow-y-auto pr-1">
          {notice && (
            <div className="bg-emerald-50 border border-emerald-200 text-emerald-900 text-xs px-3 py-2 rounded flex items-center gap-1.5">
              <CheckCircle2 className="w-4 h-4 text-[#047857]" />
              <span>{notice}</span>
            </div>
          )}

          {submissions.length === 0 ? (
            <p className="text-xs text-slate-500 py-8 text-center">No student submissions recorded yet.</p>
          ) : (
            submissions.map((sub) => {
              const draft = gradeDrafts[sub.id];
              const hwQuestions = reviewHomework?.questions || [];
              return (
                <div key={sub.id} className="border border-slate-200 rounded-xl p-4 space-y-3 bg-white">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <span className="font-semibold text-sm text-slate-900">{sub.student_name}</span>{' '}
                      <span className="font-mono text-xs text-slate-500">({sub.student_code})</span>
                      <p className="text-[11px] text-slate-500 mt-0.5">
                        {sub.ended_reason || 'Submitted'} · Focus shifts: {sub.tab_switches ?? 0} · Fullscreen exits:{' '}
                        {sub.fullscreen_exits ?? 0}
                      </p>
                    </div>
                    <div className="text-right">
                      <span className="font-mono text-sm font-bold text-[#047857] tabular-nums">
                        {sub.score !== null && sub.score !== undefined ? `${sub.score} / ${reviewHomework?.max_points}` : 'Pending'}
                      </span>
                      <p className="text-[11px] text-slate-500">{sub.status}</p>
                    </div>
                  </div>

                  {hwQuestions.length > 0 ? (
                    <div className="space-y-2 border-t border-slate-100 pt-2">
                      {hwQuestions.map((q, qIdx) => {
                        const studentResp = sub.answers?.[q.id] || '(No response)';
                        const qScore = draft?.questionScores?.[q.id] || {
                          score: 0,
                          max_points: q.points,
                        };
                        return (
                          <div key={q.id} className="bg-slate-50 border border-slate-200 rounded-lg p-2.5 text-xs space-y-1.5">
                            <div className="flex items-start justify-between gap-2">
                              <p className="font-medium text-slate-800">
                                Q{qIdx + 1}: {q.prompt}
                              </p>
                              <span className="font-mono text-slate-500 shrink-0">/{q.points}</span>
                            </div>
                            <p className="text-slate-700">
                              <strong>Answer:</strong> {studentResp}
                            </p>
                            {q.type === 'theory' ? (
                              <div className="flex items-center justify-between gap-2 pt-1">
                                <span className="text-slate-500 italic truncate">
                                  {q.model_answer ? `Rubric: ${q.model_answer}` : 'Manual theory marking'}
                                </span>
                                {canGrade && draft && (
                                  <label className="inline-flex items-center gap-1.5 shrink-0">
                                    <span className="font-medium text-slate-700">Award:</span>
                                    <input
                                      type="number"
                                      min={0}
                                      max={q.points}
                                      step="0.5"
                                      value={qScore.score}
                                      onChange={(e) => {
                                        const val = Math.min(q.points, Math.max(0, Number(e.target.value || 0)));
                                        setGradeDrafts((prev) => ({
                                          ...prev,
                                          [sub.id]: {
                                            ...prev[sub.id],
                                            questionScores: {
                                              ...prev[sub.id].questionScores,
                                              [q.id]: { ...qScore, score: val, max_points: q.points },
                                            },
                                          },
                                        }));
                                      }}
                                      className="w-16 px-2 py-1 border border-slate-300 rounded font-mono bg-white"
                                    />
                                  </label>
                                )}
                              </div>
                            ) : (
                              <p className={qScore.correct ? 'text-emerald-700 font-semibold' : 'text-amber-700'}>
                                Auto-marked: {qScore.score} / {q.points} ({qScore.feedback || (qScore.correct ? 'Correct' : 'Incorrect')})
                              </p>
                            )}
                          </div>
                        );
                      })}
                    </div>
                  ) : (
                    <p className="text-xs text-slate-700 bg-slate-50 p-2.5 rounded border border-slate-200">
                      {sub.submission_text}
                    </p>
                  )}

                  {canGrade && draft && (
                    <div className="flex flex-wrap items-center gap-2 pt-2 border-t border-slate-100">
                      {hwQuestions.length === 0 && (
                        <input
                          type="number"
                          step="0.5"
                          max={reviewHomework?.max_points || 100}
                          value={draft.manualTotal}
                          onChange={(e) =>
                            setGradeDrafts((prev) => ({
                              ...prev,
                              [sub.id]: { ...prev[sub.id], manualTotal: e.target.value },
                            }))
                          }
                          className="w-20 px-2.5 py-1.5 text-xs border border-slate-200 rounded font-mono"
                        />
                      )}
                      <input
                        type="text"
                        value={draft.feedback}
                        onChange={(e) =>
                          setGradeDrafts((prev) => ({
                            ...prev,
                            [sub.id]: { ...prev[sub.id], feedback: e.target.value },
                          }))
                        }
                        placeholder="Teacher remark..."
                        className="flex-1 min-w-[180px] px-2.5 py-1.5 text-xs border border-slate-200 rounded"
                      />
                      <button
                        type="button"
                        onClick={() => handleSaveTeacherGrade(sub)}
                        className="px-3 py-1.5 text-xs font-semibold text-white bg-[#047857] hover:bg-[#065f46] rounded-lg"
                      >
                        Save &amp; Record Score
                      </button>
                    </div>
                  )}
                </div>
              );
            })
          )}
        </div>
      </Modal>
    </div>
  );
}
