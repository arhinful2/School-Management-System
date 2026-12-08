import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  ArrowUpRight,
  Calendar as CalendarIcon,
  CalendarDays,
  ChevronLeft,
  ChevronRight,
  Download,
  Globe,
  Plus,
  Search,
  Trash2,
} from 'lucide-react';
import { api } from '../api';
import type { CalendarEventCategory, School, SchoolCalendarEvent } from '../types';
import {
  SUPPORTED_COUNTRIES,
  detectSchoolCountryCode,
  getCountryHolidaysForYear,
  getCountryMeta,
} from '../utils/countryHolidays';
import { Modal } from './Modal';
import type { NavSection } from './Sidebar';

interface AcademicCalendarViewProps {
  school: School;
  canEdit: boolean;
  onSchoolUpdated?: (school: School) => void;
  onNavigate?: (section: NavSection) => void;
}

type ViewMode = 'month' | 'holidays' | 'year';
type FilterMode = 'all' | 'public_holiday' | 'non_public_holiday' | 'school' | 'academics';

const MONTH_NAMES = [
  'January',
  'February',
  'March',
  'April',
  'May',
  'June',
  'July',
  'August',
  'September',
  'October',
  'November',
  'December',
];

const WEEKDAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

function pad2(n: number): string {
  return String(n).padStart(2, '0');
}

function toIsoDate(y: number, m0to11: number, d: number): string {
  return `${y}-${pad2(m0to11 + 1)}-${pad2(d)}`;
}

function categoryMeta(category: CalendarEventCategory): {
  label: string;
  chipClass: string;
  dotColor: string;
} {
  switch (category) {
    case 'public_holiday':
      return {
        label: 'Public Holiday',
        chipClass: 'bg-red-50 text-red-800 border-red-200 dark:bg-red-950/50 dark:text-red-300 dark:border-red-900',
        dotColor: 'bg-red-600',
      };
    case 'non_public_holiday':
      return {
        label: 'Non-Public Holiday',
        chipClass: 'bg-amber-50 text-amber-900 border-amber-200 dark:bg-amber-950/50 dark:text-amber-300 dark:border-amber-900',
        dotColor: 'bg-amber-600',
      };
    case 'academic_break':
      return {
        label: 'Academic Break',
        chipClass: 'bg-emerald-50 text-emerald-900 border-emerald-200 dark:bg-emerald-950/50 dark:text-emerald-300 dark:border-emerald-900',
        dotColor: 'bg-[#047857]',
      };
    case 'exam':
      return {
        label: 'Examination',
        chipClass: 'bg-sky-50 text-sky-900 border-sky-200 dark:bg-sky-950/50 dark:text-sky-300 dark:border-sky-900',
        dotColor: 'bg-sky-600',
      };
    case 'homework':
      return {
        label: 'Assignment Due',
        chipClass: 'bg-indigo-50 text-indigo-900 border-indigo-200 dark:bg-indigo-950/50 dark:text-indigo-300 dark:border-indigo-900',
        dotColor: 'bg-indigo-600',
      };
    case 'community_event':
      return {
        label: 'Campus Event',
        chipClass: 'bg-violet-50 text-violet-900 border-violet-200 dark:bg-violet-950/50 dark:text-violet-300 dark:border-violet-900',
        dotColor: 'bg-violet-600',
      };
    default:
      return {
        label: 'School Event',
        chipClass: 'bg-emerald-50 text-[#047857] border-emerald-200 dark:bg-emerald-950/50 dark:text-emerald-300 dark:border-emerald-900',
        dotColor: 'bg-[#047857]',
      };
  }
}

function downloadIcsCalendar(events: SchoolCalendarEvent[], schoolName: string, countryName: string, year: number) {
  const escIcs = (str: string) =>
    String(str || '')
      .replace(/\\/g, '\\\\')
      .replace(/;/g, '\\;')
      .replace(/,/g, '\\,')
      .replace(/\n/g, '\\n');

  const lines: string[] = [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//School ERP//Academic & Holidays Calendar//EN',
    `X-WR-CALNAME:${escIcs(schoolName)} (${escIcs(countryName)} ${year})`,
  ];

  for (const ev of events) {
    if (!ev.event_date || !/^\d{4}-\d{2}-\d{2}$/.test(ev.event_date)) continue;
    const dtStart = ev.event_date.replace(/-/g, '');
    const endSrc = ev.end_date && /^\d{4}-\d{2}-\d{2}$/.test(ev.end_date) ? ev.end_date : ev.event_date;
    const dtEndDate = new Date(`${endSrc}T00:00:00Z`);
    dtEndDate.setUTCDate(dtEndDate.getUTCDate() + 1);
    const dtEnd = dtEndDate.toISOString().slice(0, 10).replace(/-/g, '');

    lines.push('BEGIN:VEVENT');
    lines.push(`UID:${escIcs(String(ev.id))}@schoolcalendar`);
    lines.push(`DTSTART;VALUE=DATE:${dtStart}`);
    lines.push(`DTEND;VALUE=DATE:${dtEnd}`);
    lines.push(`SUMMARY:${escIcs(ev.title)}`);
    if (ev.description) lines.push(`DESCRIPTION:${escIcs(ev.description)}`);
    if (ev.location) lines.push(`LOCATION:${escIcs(ev.location)}`);
    lines.push('END:VEVENT');
  }

  lines.push('END:VCALENDAR');
  const blob = new Blob([lines.join('\r\n')], { type: 'text/calendar;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `${schoolName.replace(/[^a-z0-9]/gi, '_').toLowerCase()}_calendar_${year}.ics`;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}

export function AcademicCalendarView({
  school,
  canEdit,
  onSchoolUpdated,
  onNavigate,
}: AcademicCalendarViewProps) {
  const now = useMemo(() => new Date(), []);
  const todayIso = useMemo(
    () => `${now.getFullYear()}-${pad2(now.getMonth() + 1)}-${pad2(now.getDate())}`,
    [now]
  );

  const [year, setYear] = useState<number>(now.getFullYear());
  const [month, setMonth] = useState<number>(now.getMonth()); // 0..11
  const [viewMode, setViewMode] = useState<ViewMode>('month');
  const [filterMode, setFilterMode] = useState<FilterMode>('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedDate, setSelectedDate] = useState<string>(todayIso);

  const detectedCountry = useMemo(() => detectSchoolCountryCode(school), [school]);
  const [countryCode, setCountryCode] = useState<string>(detectedCountry);
  const [savingCountry, setSavingCountry] = useState(false);

  const [feedLoading, setFeedLoading] = useState(true);
  const [customEvents, setCustomEvents] = useState<SchoolCalendarEvent[]>([]);
  const [examEvents, setExamEvents] = useState<SchoolCalendarEvent[]>([]);
  const [homeworkEvents, setHomeworkEvents] = useState<SchoolCalendarEvent[]>([]);
  const [communityEvents, setCommunityEvents] = useState<SchoolCalendarEvent[]>([]);
  const [notice, setNotice] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const [createOpen, setCreateOpen] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [eventForm, setEventForm] = useState({
    title: '',
    event_date: todayIso,
    end_date: '',
    category: 'school_event' as 'school_event' | 'academic_break' | 'public_holiday' | 'non_public_holiday',
    location: '',
    description: '',
  });

  useEffect(() => {
    setCountryCode(detectedCountry);
  }, [detectedCountry]);

  const loadCalendarFeed = useCallback(async () => {
    setFeedLoading(true);
    setError(null);
    try {
      const feed = await api.getCalendarFeed(year);
      setCustomEvents(feed.custom_events || []);
      setExamEvents(feed.exams || []);
      setHomeworkEvents(feed.homeworks || []);
      setCommunityEvents(feed.community_events || []);
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Unable to load school calendar events');
    } finally {
      setFeedLoading(false);
    }
  }, [year]);

  useEffect(() => {
    loadCalendarFeed();
  }, [loadCalendarFeed]);

  const countryMeta = useMemo(() => getCountryMeta(countryCode), [countryCode]);

  const countryHolidays = useMemo(() => {
    return getCountryHolidaysForYear(countryCode, year).map<SchoolCalendarEvent>((h) => ({
      id: h.id,
      title: h.title,
      event_date: h.date,
      category: h.category,
      is_public_holiday: h.category === 'public_holiday',
      country_code: h.countryCode,
      location: h.countryName,
      description: `${h.schoolImpact} — ${h.description}`,
      source: 'holiday_engine',
    }));
  }, [countryCode, year]);

  const allUnifiedEvents = useMemo(() => {
    const merged: SchoolCalendarEvent[] = [
      ...countryHolidays,
      ...customEvents,
      ...examEvents,
      ...homeworkEvents,
      ...communityEvents,
    ];
    return merged.sort((a, b) => a.event_date.localeCompare(b.event_date));
  }, [countryHolidays, customEvents, examEvents, homeworkEvents, communityEvents]);

  const filteredEvents = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return allUnifiedEvents.filter((ev) => {
      if (filterMode === 'public_holiday' && ev.category !== 'public_holiday') return false;
      if (filterMode === 'non_public_holiday' && ev.category !== 'non_public_holiday') return false;
      if (
        filterMode === 'school' &&
        ev.category !== 'school_event' &&
        ev.category !== 'academic_break' &&
        ev.category !== 'community_event'
      ) {
        return false;
      }
      if (filterMode === 'academics' && ev.category !== 'exam' && ev.category !== 'homework') {
        return false;
      }
      if (q) {
        const hay = `${ev.title} ${ev.description || ''} ${ev.location || ''}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [allUnifiedEvents, filterMode, searchQuery]);

  // Expand multi-day events across date keys
  const eventsByDate = useMemo(() => {
    const map = new Map<string, SchoolCalendarEvent[]>();
    const addToDate = (dateStr: string, ev: SchoolCalendarEvent) => {
      if (!map.has(dateStr)) map.set(dateStr, []);
      map.get(dateStr)!.push(ev);
    };

    for (const ev of filteredEvents) {
      if (!ev.event_date) continue;
      addToDate(ev.event_date, ev);
      if (ev.end_date && ev.end_date > ev.event_date && /^\d{4}-\d{2}-\d{2}$/.test(ev.end_date)) {
        const startDt = new Date(`${ev.event_date}T00:00:00Z`);
        const endDt = new Date(`${ev.end_date}T00:00:00Z`);
        let guard = 0;
        while (startDt < endDt && guard < 31) {
          startDt.setUTCDate(startDt.getUTCDate() + 1);
          const nextIso = startDt.toISOString().slice(0, 10);
          addToDate(nextIso, ev);
          guard++;
        }
      }
    }
    return map;
  }, [filteredEvents]);

  const publicHolidayCount = useMemo(
    () => allUnifiedEvents.filter((e) => e.category === 'public_holiday').length,
    [allUnifiedEvents]
  );
  const nonPublicHolidayCount = useMemo(
    () => allUnifiedEvents.filter((e) => e.category === 'non_public_holiday').length,
    [allUnifiedEvents]
  );
  const linkedEventsCount = useMemo(
    () => customEvents.length + examEvents.length + homeworkEvents.length + communityEvents.length,
    [customEvents.length, examEvents.length, homeworkEvents.length, communityEvents.length]
  );

  // Build 42-cell month grid
  const monthGridCells = useMemo(() => {
    const firstDayWeekday = new Date(year, month, 1).getDay();
    const daysInMonth = new Date(year, month + 1, 0).getDate();
    const prevMonthDays = new Date(year, month, 0).getDate();

    const cells: Array<{
      iso: string;
      dayNum: number;
      inCurrentMonth: boolean;
      isWeekend: boolean;
    }> = [];

    for (let i = firstDayWeekday - 1; i >= 0; i--) {
      const d = prevMonthDays - i;
      const pm = month === 0 ? 11 : month - 1;
      const py = month === 0 ? year - 1 : year;
      const wd = new Date(py, pm, d).getDay();
      cells.push({
        iso: toIsoDate(py, pm, d),
        dayNum: d,
        inCurrentMonth: false,
        isWeekend: wd === 0 || wd === 6,
      });
    }

    for (let d = 1; d <= daysInMonth; d++) {
      const wd = new Date(year, month, d).getDay();
      cells.push({
        iso: toIsoDate(year, month, d),
        dayNum: d,
        inCurrentMonth: true,
        isWeekend: wd === 0 || wd === 6,
      });
    }

    const remaining = 42 - cells.length;
    for (let d = 1; d <= remaining; d++) {
      const nm = month === 11 ? 0 : month + 1;
      const ny = month === 11 ? year + 1 : year;
      const wd = new Date(ny, nm, d).getDay();
      cells.push({
        iso: toIsoDate(ny, nm, d),
        dayNum: d,
        inCurrentMonth: false,
        isWeekend: wd === 0 || wd === 6,
      });
    }

    return cells;
  }, [year, month]);

  const selectedDayEvents = useMemo(
    () => eventsByDate.get(selectedDate) || [],
    [eventsByDate, selectedDate]
  );

  const selectedDayLabel = useMemo(() => {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(selectedDate)) return selectedDate;
    const [y, m, d] = selectedDate.split('-').map(Number);
    return new Date(y, m - 1, d).toLocaleDateString('en-US', {
      weekday: 'long',
      year: 'numeric',
      month: 'long',
      day: 'numeric',
    });
  }, [selectedDate]);

  async function handleSaveSchoolCountry() {
    setSavingCountry(true);
    setError(null);
    try {
      const updated = await api.updateSchoolSettings({
        name: school.name,
        district: school.district,
        phone: school.phone,
        email: school.email,
        address: school.address,
        motto: school.motto,
        primary_color: school.primary_color,
        currency: school.currency,
        country: countryCode,
        academic_year: school.academic_year,
        current_term: school.current_term,
        reopening_date: school.reopening_date,
      });
      onSchoolUpdated?.(updated);
      setNotice(`School calendar location saved to ${countryMeta.name}. Attendance & holiday alerts now follow ${countryMeta.name} dates.`);
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Unable to save school country');
    } finally {
      setSavingCountry(false);
    }
  }

  async function handleCreateEvent(e: React.FormEvent) {
    e.preventDefault();
    setSubmitting(true);
    setError(null);
    try {
      await api.createCalendarEvent({
        title: eventForm.title,
        event_date: eventForm.event_date,
        end_date: eventForm.end_date || undefined,
        category: eventForm.category,
        is_public_holiday: eventForm.category === 'public_holiday',
        location: eventForm.location,
        description: eventForm.description,
      });
      setCreateOpen(false);
      setSelectedDate(eventForm.event_date);
      setEventForm({
        title: '',
        event_date: selectedDate,
        end_date: '',
        category: 'school_event',
        location: '',
        description: '',
      });
      await loadCalendarFeed();
      setNotice('Event added to Academic Calendar.');
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Unable to create calendar event');
    } finally {
      setSubmitting(false);
    }
  }

  async function handleDeleteCustomEvent(id: number | string) {
    try {
      await api.deleteCalendarEvent(Number(id));
      await loadCalendarFeed();
      setNotice('Calendar event removed.');
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Unable to remove event');
    }
  }

  function stepMonth(delta: number) {
    const next = new Date(year, month + delta, 1);
    setYear(next.getFullYear());
    setMonth(next.getMonth());
  }

  function jumpToday() {
    setYear(now.getFullYear());
    setMonth(now.getMonth());
    setSelectedDate(todayIso);
  }

  const publicHolidaysList = useMemo(
    () =>
      filteredEvents.filter((e) => e.category === 'public_holiday'),
    [filteredEvents]
  );

  const nonPublicHolidaysList = useMemo(
    () =>
      filteredEvents.filter((e) => e.category === 'non_public_holiday'),
    [filteredEvents]
  );

  return (
    <div className="space-y-5">
      {/* Top Action & Country Control Bar */}
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4 space-y-4">
        <div className="flex flex-col xl:flex-row xl:items-center justify-between gap-4">
          <div className="flex flex-wrap items-center gap-3">
            <div className="flex items-center gap-1.5">
              <Globe className="w-4 h-4 text-[#047857] shrink-0" />
              <label htmlFor="calendar-country" className="text-xs font-semibold text-slate-700 dark:text-slate-300">
                School Country:
              </label>
              <select
                id="calendar-country"
                value={countryCode}
                onChange={(e) => setCountryCode(e.target.value)}
                className="px-3 py-1.5 text-xs font-semibold bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-700 rounded-lg text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-[#047857]"
              >
                {SUPPORTED_COUNTRIES.map((c) => (
                  <option key={c.code} value={c.code}>
                    {c.name} ({c.code})
                  </option>
                ))}
              </select>
            </div>

            {canEdit && countryCode !== detectedCountry && (
              <button
                type="button"
                onClick={handleSaveSchoolCountry}
                disabled={savingCountry}
                className="px-3 py-1.5 text-xs font-semibold text-white bg-[#047857] hover:bg-[#065f46] rounded-lg whitespace-nowrap shrink-0 disabled:opacity-50"
              >
                {savingCountry ? 'Saving...' : `Set ${countryMeta.name} as School Country`}
              </button>
            )}

            <div className="flex items-center gap-1 p-1 bg-slate-100 dark:bg-slate-800 rounded-lg">
              {(
                [
                  { id: 'month', label: 'Month Calendar' },
                  { id: 'holidays', label: 'Public & Non-Public Holidays' },
                  { id: 'year', label: `${year} Overview` },
                ] as const
              ).map((m) => (
                <button
                  key={m.id}
                  type="button"
                  onClick={() => setViewMode(m.id)}
                  className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
                    viewMode === m.id
                      ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 shadow-xs'
                      : 'text-slate-600 dark:text-slate-300 hover:text-slate-900'
                  }`}
                >
                  {m.label}
                </button>
              ))}
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => downloadIcsCalendar(allUnifiedEvents, school.name, countryMeta.name, year)}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-slate-700 dark:text-slate-200 bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-700 hover:bg-slate-50 rounded-lg whitespace-nowrap shrink-0"
            >
              <Download className="w-3.5 h-3.5 text-[#047857]" />
              <span>Export .ICS</span>
            </button>
            {canEdit && (
              <button
                type="button"
                onClick={() => {
                  setEventForm((prev) => ({ ...prev, event_date: selectedDate || todayIso }));
                  setCreateOpen(true);
                }}
                className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-[#047857] hover:bg-[#065f46] rounded-lg whitespace-nowrap shrink-0"
              >
                <Plus className="w-4 h-4" />
                <span>Add Event / Break</span>
              </button>
            )}
          </div>
        </div>

        {/* Summary Metrics Strip */}
        <div className="grid grid-cols-2 lg:grid-cols-4 border border-slate-200 dark:border-slate-800 rounded-lg divide-y lg:divide-y-0 lg:divide-x divide-slate-200 dark:divide-slate-800 bg-[#faf8f3]/50 dark:bg-slate-950/40">
          <div className="px-4 py-3">
            <p className="text-xs text-slate-500">Region &amp; Calendar Standard</p>
            <p className="mt-1 text-sm font-semibold text-slate-900 dark:text-slate-100">
              {countryMeta.name} ({countryMeta.code})
            </p>
          </div>
          <div className="px-4 py-3">
            <p className="text-xs text-slate-500">Statutory Public Holidays ({year})</p>
            <p className="mt-1 text-lg font-mono font-semibold text-red-700 dark:text-red-400 tabular-nums">
              {publicHolidayCount}
            </p>
          </div>
          <div className="px-4 py-3">
            <p className="text-xs text-slate-500">Non-Public &amp; Observances ({year})</p>
            <p className="mt-1 text-lg font-mono font-semibold text-amber-700 dark:text-amber-400 tabular-nums">
              {nonPublicHolidayCount}
            </p>
          </div>
          <div className="px-4 py-3">
            <p className="text-xs text-slate-500">Linked School, Exam &amp; Quiz Dates</p>
            <p className="mt-1 text-lg font-mono font-semibold text-[#047857] dark:text-emerald-400 tabular-nums">
              {linkedEventsCount}
            </p>
          </div>
        </div>

        {/* Filter & Search Row */}
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pt-1">
          <div className="flex flex-wrap items-center gap-1 p-1 bg-slate-100 dark:bg-slate-800 rounded-lg">
            {(
              [
                { id: 'all', label: 'All Entries' },
                { id: 'public_holiday', label: 'Public Holidays' },
                { id: 'non_public_holiday', label: 'Non-Public Holidays' },
                { id: 'school', label: 'School & Community Events' },
                { id: 'academics', label: 'Exams & Assignments' },
              ] as const
            ).map((f) => (
              <button
                key={f.id}
                type="button"
                onClick={() => setFilterMode(f.id)}
                className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
                  filterMode === f.id
                    ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 shadow-xs'
                    : 'text-slate-600 dark:text-slate-300 hover:text-slate-900'
                }`}
              >
                {f.label}
              </button>
            ))}
          </div>

          <div className="relative w-full sm:w-64">
            <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search holiday, exam, or event..."
              className="w-full pl-8 pr-3 py-1.5 text-xs bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-700 rounded-lg text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-[#047857]"
            />
          </div>
        </div>
      </div>

      {notice && (
        <div className="bg-emerald-50 border border-emerald-200 text-emerald-900 text-xs px-4 py-3 rounded-lg flex items-center justify-between gap-2">
          <span>{notice}</span>
          <button type="button" onClick={() => setNotice(null)} className="text-emerald-700 font-semibold">
            Dismiss
          </button>
        </div>
      )}

      {error && (
        <div className="bg-red-50 border border-red-200 text-red-800 text-xs px-4 py-3 rounded-lg">
          {error}
        </div>
      )}

      {/* VIEW 1: MONTH CALENDAR + DAY INSPECTOR */}
      {viewMode === 'month' && (
        <div className="grid grid-cols-1 xl:grid-cols-12 gap-5 items-start">
          {/* Calendar Grid */}
          <div className="xl:col-span-8 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
            <div className="px-4 py-3 border-b border-slate-200 dark:border-slate-800 flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => stepMonth(-1)}
                  aria-label="Previous month"
                  className="p-1.5 rounded-lg border border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800 text-slate-700 dark:text-slate-200"
                >
                  <ChevronLeft className="w-4 h-4" />
                </button>
                <h3 className="text-sm font-bold text-slate-900 dark:text-slate-100 min-w-[140px] text-center">
                  {MONTH_NAMES[month]} {year}
                </h3>
                <button
                  type="button"
                  onClick={() => stepMonth(1)}
                  aria-label="Next month"
                  className="p-1.5 rounded-lg border border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800 text-slate-700 dark:text-slate-200"
                >
                  <ChevronRight className="w-4 h-4" />
                </button>
                <button
                  type="button"
                  onClick={jumpToday}
                  className="ml-1 px-2.5 py-1 text-xs font-medium text-slate-700 dark:text-slate-200 bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 rounded-md"
                >
                  Today
                </button>
              </div>

              <div className="flex flex-wrap items-center gap-3 text-[11px] text-slate-600 dark:text-slate-400">
                <span className="inline-flex items-center gap-1.5">
                  <span className="w-2 h-2 rounded-xs bg-red-600" /> Public Holiday
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <span className="w-2 h-2 rounded-xs bg-amber-600" /> Non-Public
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <span className="w-2 h-2 rounded-xs bg-[#047857]" /> School Event
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <span className="w-2 h-2 rounded-xs bg-sky-600" /> Exams &amp; Quiz
                </span>
              </div>
            </div>

            {feedLoading ? (
              <div className="p-10 text-center text-xs text-slate-500">Loading academic calendar...</div>
            ) : (
              <div>
                <div className="grid grid-cols-7 border-b border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950/60">
                  {WEEKDAYS.map((wd) => (
                    <div
                      key={wd}
                      className="py-2 text-center text-[11px] font-semibold text-slate-500 dark:text-slate-400"
                    >
                      {wd}
                    </div>
                  ))}
                </div>
                <div className="grid grid-cols-7 divide-x divide-y divide-slate-200 dark:divide-slate-800">
                  {monthGridCells.map((cell) => {
                    const dayItems = eventsByDate.get(cell.iso) || [];
                    const isSelected = cell.iso === selectedDate;
                    const isToday = cell.iso === todayIso;
                    const hasPublicHoliday = dayItems.some((e) => e.category === 'public_holiday');
                    return (
                      <button
                        key={cell.iso}
                        type="button"
                        onClick={() => setSelectedDate(cell.iso)}
                        className={`min-h-[92px] sm:min-h-[106px] p-1.5 text-left flex flex-col justify-start transition-colors relative ${
                          !cell.inCurrentMonth
                            ? 'bg-slate-50/70 dark:bg-slate-950/50 text-slate-400'
                            : hasPublicHoliday
                            ? 'bg-red-50/35 dark:bg-red-950/15'
                            : cell.isWeekend
                            ? 'bg-slate-50/35 dark:bg-slate-950/20'
                            : 'bg-white dark:bg-slate-900'
                        } ${
                          isSelected
                            ? 'ring-2 ring-inset ring-[#047857] z-10'
                            : 'hover:bg-slate-50 dark:hover:bg-slate-800/40'
                        }`}
                      >
                        <div className="flex items-center justify-between w-full mb-1">
                          <span
                            className={`text-xs font-mono tabular-nums px-1.5 py-0.5 rounded ${
                              isToday
                                ? 'bg-[#047857] text-white font-bold'
                                : cell.inCurrentMonth
                                ? 'font-semibold text-slate-800 dark:text-slate-200'
                                : 'text-slate-400'
                            }`}
                          >
                            {cell.dayNum}
                          </span>
                          {dayItems.length > 0 && (
                            <span className="text-[10px] font-mono text-slate-400 tabular-nums">
                              {dayItems.length}
                            </span>
                          )}
                        </div>
                        <div className="space-y-1 w-full overflow-hidden">
                          {dayItems.slice(0, 2).map((item) => {
                            const meta = categoryMeta(item.category);
                            return (
                              <div
                                key={String(item.id)}
                                className={`px-1.5 py-0.5 text-[10px] font-medium rounded border truncate ${meta.chipClass}`}
                                title={item.title}
                              >
                                {item.title}
                              </div>
                            );
                          })}
                          {dayItems.length > 2 && (
                            <div className="px-1 text-[10px] font-medium text-slate-500">
                              +{dayItems.length - 2} more
                            </div>
                          )}
                        </div>
                      </button>
                    );
                  })}
                </div>
              </div>
            )}
          </div>

          {/* Selected Day Inspector */}
          <div className="xl:col-span-4 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4 space-y-4">
            <div className="flex items-start justify-between gap-2 pb-3 border-b border-slate-200 dark:border-slate-800">
              <div>
                <p className="text-xs font-semibold text-[#047857] dark:text-emerald-400">
                  Day Schedule &amp; Holiday Status
                </p>
                <h3 className="text-sm font-bold text-slate-900 dark:text-slate-100 mt-0.5">
                  {selectedDayLabel}
                </h3>
              </div>
              {canEdit && (
                <button
                  type="button"
                  onClick={() => {
                    setEventForm((prev) => ({ ...prev, event_date: selectedDate }));
                    setCreateOpen(true);
                  }}
                  className="px-2.5 py-1 text-xs font-semibold text-[#047857] bg-emerald-50 hover:bg-emerald-100 rounded-md whitespace-nowrap shrink-0"
                >
                  + Add Here
                </button>
              )}
            </div>

            {selectedDayEvents.length === 0 ? (
              <div className="py-8 text-center space-y-2">
                <CalendarDays className="w-7 h-7 text-slate-300 mx-auto" />
                <p className="text-xs font-medium text-slate-700 dark:text-slate-300">
                  Regular Academic Day
                </p>
                <p className="text-xs text-slate-500 max-w-xs mx-auto">
                  No national holiday, exam, or scheduled school event on {selectedDate}. Normal timetable applies.
                </p>
              </div>
            ) : (
              <div className="space-y-3">
                {selectedDayEvents.map((ev) => {
                  const meta = categoryMeta(ev.category);
                  return (
                    <div
                      key={String(ev.id)}
                      className="p-3 rounded-lg border border-slate-200 dark:border-slate-800 bg-[#faf8f3]/50 dark:bg-slate-950/50 space-y-2"
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div className="space-y-1 min-w-0">
                          <div className="flex items-center gap-1.5 text-[11px] text-slate-500">
                            <span className={`w-2 h-2 rounded-xs ${meta.dotColor}`} />
                            <span className="font-semibold text-slate-700 dark:text-slate-300">
                              {meta.label}
                            </span>
                            {ev.end_date && (
                              <>
                                <span aria-hidden="true">·</span>
                                <span className="font-mono tabular-nums">until {ev.end_date}</span>
                              </>
                            )}
                          </div>
                          <h4 className="text-xs font-bold text-slate-900 dark:text-slate-100 leading-snug">
                            {ev.title}
                          </h4>
                        </div>
                        {canEdit && ev.source === 'custom' && (
                          <button
                            type="button"
                            onClick={() => handleDeleteCustomEvent(ev.id)}
                            title="Delete school event"
                            className="p-1 text-slate-400 hover:text-red-700 rounded"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        )}
                      </div>

                      {ev.location && (
                        <p className="text-[11px] text-slate-600 dark:text-slate-400">
                          Location / Group: <span className="font-medium text-slate-800 dark:text-slate-200">{ev.location}</span>
                        </p>
                      )}
                      {ev.description && (
                        <p className="text-xs text-slate-600 dark:text-slate-400 leading-relaxed">
                          {ev.description}
                        </p>
                      )}

                      {ev.target_section && onNavigate && (
                        <button
                          type="button"
                          onClick={() => onNavigate(ev.target_section as NavSection)}
                          className="inline-flex items-center gap-1 text-[11px] font-semibold text-[#047857] hover:underline pt-0.5"
                        >
                          <span>
                            {ev.source === 'exam'
                              ? 'Open Exams Schedule'
                              : ev.source === 'homework'
                              ? 'Open Homework & Quizzes'
                              : 'Open Community Board'}
                          </span>
                          <ArrowUpRight className="w-3 h-3" />
                        </button>
                      )}
                    </div>
                  );
                })}
              </div>
            )}

            {/* Quick Link Footer inside Inspector */}
            {onNavigate && (
              <div className="pt-3 border-t border-slate-200 dark:border-slate-800 flex flex-wrap gap-2">
                <button
                  type="button"
                  onClick={() => onNavigate('exam_schedule')}
                  className="px-2.5 py-1 text-[11px] font-medium text-slate-700 dark:text-slate-200 bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 rounded-md"
                >
                  Exams Schedule
                </button>
                <button
                  type="button"
                  onClick={() => onNavigate('homework')}
                  className="px-2.5 py-1 text-[11px] font-medium text-slate-700 dark:text-slate-200 bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 rounded-md"
                >
                  Homework &amp; Quizzes
                </button>
                <button
                  type="button"
                  onClick={() => onNavigate('attendance')}
                  className="px-2.5 py-1 text-[11px] font-medium text-slate-700 dark:text-slate-200 bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 rounded-md"
                >
                  Daily Attendance
                </button>
              </div>
            )}
          </div>
        </div>
      )}

      {/* VIEW 2: NEAT PUBLIC & NON-PUBLIC HOLIDAYS DIRECTORY */}
      {viewMode === 'holidays' && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
          {/* Statutory Public Holidays */}
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
            <div className="px-5 py-3.5 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between">
              <div>
                <h3 className="text-sm font-bold text-slate-900 dark:text-slate-100">
                  {countryMeta.name} Public Holidays ({year})
                </h3>
                <p className="text-xs text-slate-500">
                  Statutory national holidays — school &amp; classes officially closed
                </p>
              </div>
              <span className="text-xs font-mono font-semibold text-red-700 dark:text-red-400 tabular-nums">
                {publicHolidaysList.length} days
              </span>
            </div>
            <div className="divide-y divide-slate-200 dark:divide-slate-800">
              {publicHolidaysList.length === 0 ? (
                <div className="p-6 text-xs text-slate-500">No statutory public holidays match your search.</div>
              ) : (
                publicHolidaysList.map((h) => (
                  <div key={String(h.id)} className="px-5 py-3 hover:bg-slate-50 dark:hover:bg-slate-800/40">
                    <div className="flex items-start justify-between gap-3">
                      <div>
                        <p className="text-xs font-semibold text-slate-900 dark:text-slate-100">{h.title}</p>
                        <p className="text-xs text-slate-500 mt-0.5 leading-relaxed">{h.description}</p>
                      </div>
                      <div className="text-right shrink-0">
                        <span className="font-mono text-xs font-semibold text-red-700 dark:text-red-400 tabular-nums">
                          {h.event_date}
                        </span>
                        <p className="text-[11px] text-slate-400 mt-0.5">
                          {new Date(`${h.event_date}T00:00:00`).toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric' })}
                        </p>
                      </div>
                    </div>
                  </div>
                ))
              )}
            </div>
          </div>

          {/* Non-Public Holidays & School Observances */}
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
            <div className="px-5 py-3.5 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between">
              <div>
                <h3 className="text-sm font-bold text-slate-900 dark:text-slate-100">
                  {countryMeta.name} Non-Public Holidays &amp; Observances ({year})
                </h3>
                <p className="text-xs text-slate-500">
                  Cultural, commemorative, and school observance days — campus remains open
                </p>
              </div>
              <span className="text-xs font-mono font-semibold text-amber-700 dark:text-amber-400 tabular-nums">
                {nonPublicHolidaysList.length} days
              </span>
            </div>
            <div className="divide-y divide-slate-200 dark:divide-slate-800">
              {nonPublicHolidaysList.length === 0 ? (
                <div className="p-6 text-xs text-slate-500">No non-public holidays match your search.</div>
              ) : (
                nonPublicHolidaysList.map((h) => (
                  <div key={String(h.id)} className="px-5 py-3 hover:bg-slate-50 dark:hover:bg-slate-800/40">
                    <div className="flex items-start justify-between gap-3">
                      <div>
                        <p className="text-xs font-semibold text-slate-900 dark:text-slate-100">{h.title}</p>
                        <p className="text-xs text-slate-500 mt-0.5 leading-relaxed">{h.description}</p>
                      </div>
                      <div className="text-right shrink-0">
                        <span className="font-mono text-xs font-semibold text-amber-700 dark:text-amber-400 tabular-nums">
                          {h.event_date}
                        </span>
                        <p className="text-[11px] text-slate-400 mt-0.5">
                          {new Date(`${h.event_date}T00:00:00`).toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric' })}
                        </p>
                      </div>
                    </div>
                  </div>
                ))
              )}
            </div>
          </div>
        </div>
      )}

      {/* VIEW 3: FULL YEAR 12-MONTH TIMELINE OVERVIEW */}
      {viewMode === 'year' && (
        <div className="space-y-4">
          <div className="flex items-center justify-between bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl px-4 py-3">
            <div className="flex items-center gap-2">
              <CalendarIcon className="w-4 h-4 text-[#047857]" />
              <span className="text-sm font-bold text-slate-900 dark:text-slate-100">
                Full Academic &amp; National Calendar — {year} ({countryMeta.name})
              </span>
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => setYear((y) => y - 1)}
                className="px-2.5 py-1 text-xs font-medium border border-slate-200 rounded-lg hover:bg-slate-50"
              >
                {year - 1}
              </button>
              <span className="text-xs font-mono font-bold text-[#047857] px-2">{year}</span>
              <button
                type="button"
                onClick={() => setYear((y) => y + 1)}
                className="px-2.5 py-1 text-xs font-medium border border-slate-200 rounded-lg hover:bg-slate-50"
              >
                {year + 1}
              </button>
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
            {MONTH_NAMES.map((mName, mIdx) => {
              const prefix = `${year}-${pad2(mIdx + 1)}`;
              const monthEvents = filteredEvents.filter((e) => e.event_date.startsWith(prefix));
              return (
                <div
                  key={mName}
                  className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4 space-y-2.5"
                >
                  <div className="flex items-center justify-between border-b border-slate-100 dark:border-slate-800 pb-2">
                    <button
                      type="button"
                      onClick={() => {
                        setMonth(mIdx);
                        setViewMode('month');
                      }}
                      className="text-xs font-bold text-slate-900 dark:text-slate-100 hover:text-[#047857]"
                    >
                      {mName} {year}
                    </button>
                    <span className="text-[11px] font-mono text-slate-500 tabular-nums">
                      {monthEvents.length} {monthEvents.length === 1 ? 'entry' : 'entries'}
                    </span>
                  </div>
                  {monthEvents.length === 0 ? (
                    <p className="text-xs text-slate-400 py-2">Regular term instruction month</p>
                  ) : (
                    <div className="space-y-1.5 max-h-44 overflow-y-auto pr-1">
                      {monthEvents.map((ev) => {
                        const meta = categoryMeta(ev.category);
                        return (
                          <button
                            key={String(ev.id)}
                            type="button"
                            onClick={() => {
                              setMonth(mIdx);
                              setSelectedDate(ev.event_date);
                              setViewMode('month');
                            }}
                            className="w-full text-left flex items-start gap-2 text-xs hover:bg-slate-50 dark:hover:bg-slate-800/50 p-1 rounded"
                          >
                            <span className={`w-2 h-2 rounded-xs mt-1 shrink-0 ${meta.dotColor}`} />
                            <div className="min-w-0 flex-1">
                              <span className="font-mono text-[11px] text-slate-500 mr-1.5 tabular-nums">
                                {ev.event_date.slice(5)}
                              </span>
                              <span className="font-medium text-slate-800 dark:text-slate-200">
                                {ev.title}
                              </span>
                            </div>
                          </button>
                        );
                      })}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* Create School Event / Holiday Modal */}
      <Modal
        open={createOpen}
        onClose={() => setCreateOpen(false)}
        title="Add School Event or Custom Holiday"
        subtitle={`Schedule on ${school.name} academic calendar (${countryMeta.name})`}
      >
        <form onSubmit={handleCreateEvent} className="space-y-4">
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">Event / Holiday Title *</label>
            <input
              required
              type="text"
              value={eventForm.title}
              onChange={(e) => setEventForm({ ...eventForm, title: e.target.value })}
              placeholder="e.g. Mid-Term Break, Founder's Assembly, Inter-House Sports"
              className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#047857]"
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Start Date *</label>
              <input
                required
                type="date"
                value={eventForm.event_date}
                onChange={(e) => setEventForm({ ...eventForm, event_date: e.target.value })}
                className="w-full px-3 py-2 text-sm font-mono border border-slate-200 rounded-lg"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">End Date (Optional)</label>
              <input
                type="date"
                value={eventForm.end_date}
                onChange={(e) => setEventForm({ ...eventForm, end_date: e.target.value })}
                className="w-full px-3 py-2 text-sm font-mono border border-slate-200 rounded-lg"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Event Classification</label>
              <select
                value={eventForm.category}
                onChange={(e) => setEventForm({ ...eventForm, category: e.target.value as typeof eventForm.category })}
                className="w-full px-3 py-2 text-sm bg-white border border-slate-200 rounded-lg"
              >
                <option value="school_event">School Event (Assembly / PTA / Sports)</option>
                <option value="academic_break">Academic Break / Vacation</option>
                <option value="public_holiday">Custom Public Holiday (Classes Closed)</option>
                <option value="non_public_holiday">Non-Public Observance (Classes Open)</option>
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Location / Venue</label>
              <input
                type="text"
                value={eventForm.location}
                onChange={(e) => setEventForm({ ...eventForm, location: e.target.value })}
                placeholder="e.g. Main Hall, All Campuses"
                className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg"
              />
            </div>
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">Notes &amp; Academic Impact</label>
            <textarea
              rows={2}
              value={eventForm.description}
              onChange={(e) => setEventForm({ ...eventForm, description: e.target.value })}
              placeholder="Provide guidance for parents, students, and teaching staff..."
              className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg"
            />
          </div>

          <div className="flex items-center justify-end gap-2 pt-3 border-t border-slate-200">
            <button
              type="button"
              onClick={() => setCreateOpen(false)}
              className="px-4 py-2 text-xs font-medium text-slate-700 hover:bg-slate-100 rounded-lg"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={submitting}
              className="px-4 py-2 text-xs font-semibold text-white bg-[#047857] hover:bg-[#065f46] rounded-lg disabled:opacity-50"
            >
              {submitting ? 'Saving...' : 'Save to Calendar'}
            </button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
