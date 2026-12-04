import React, { useEffect, useMemo, useRef, useState } from 'react';
import { BookOpen, GraduationCap, Search, Users, X } from 'lucide-react';
import { api } from '../api';
import type { GlobalSearchResults } from '../types';
import { Avatar } from './Avatar';
import { useTranslation } from '../i18n';

export type SearchSelection =
  | { type: 'student'; id: number; label: string }
  | { type: 'teacher'; id: number; code: string; label: string }
  | { type: 'course'; id: number; label: string };

interface GlobalSearchProps {
  onSelectResult: (selection: SearchSelection) => void;
}

export function GlobalSearch({ onSelectResult }: GlobalSearchProps) {
  const { t } = useTranslation();
  const [query, setQuery] = useState('');
  const [open, setOpen] = useState(false);
  const [loading, setLoading] = useState(false);
  const [results, setResults] = useState<GlobalSearchResults>({
    students: [],
    teachers: [],
    courses: [],
  });
  const [activeIndex, setActiveIndex] = useState(-1);

  const containerRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);

  // Cmd/Ctrl+K shortcut to focus search
  useEffect(() => {
    function handleGlobalKeyDown(e: KeyboardEvent) {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        inputRef.current?.focus();
        setOpen(true);
      }
    }
    window.addEventListener('keydown', handleGlobalKeyDown);
    return () => window.removeEventListener('keydown', handleGlobalKeyDown);
  }, []);

  // Outside click closes dropdown
  useEffect(() => {
    function handleClickOutside(e: MouseEvent) {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    }
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, []);

  // Debounced live search
  useEffect(() => {
    const trimmed = query.trim();
    if (!trimmed) {
      setResults({ students: [], teachers: [], courses: [] });
      setLoading(false);
      setActiveIndex(-1);
      return;
    }

    let cancelled = false;
    setLoading(true);
    const timer = setTimeout(async () => {
      try {
        const data = await api.globalSearch(trimmed);
        if (!cancelled) {
          setResults(data);
          setActiveIndex(-1);
        }
      } catch {
        if (!cancelled) {
          setResults({ students: [], teachers: [], courses: [] });
        }
      } finally {
        if (!cancelled) {
          setLoading(false);
        }
      }
    }, 140);

    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [query]);

  const flatItems = useMemo(() => {
    const items: Array<{ key: string; selection: SearchSelection }> = [];
    for (const s of results.students) {
      items.push({
        key: `student-${s.id}`,
        selection: {
          type: 'student',
          id: s.id,
          label: `${s.first_name} ${s.last_name}`,
        },
      });
    }
    for (const t of results.teachers) {
      items.push({
        key: `teacher-${t.id}`,
        selection: {
          type: 'teacher',
          id: t.id,
          code: t.employee_code,
          label: `${t.first_name} ${t.last_name}`,
        },
      });
    }
    for (const c of results.courses) {
      items.push({
        key: `course-${c.id}`,
        selection: {
          type: 'course',
          id: c.id,
          label: c.title,
        },
      });
    }
    return items;
  }, [results]);

  function handleSelect(selection: SearchSelection) {
    setOpen(false);
    setQuery('');
    setActiveIndex(-1);
    onSelectResult(selection);
  }

  function handleKeyDown(e: React.KeyboardEvent<HTMLInputElement>) {
    if (e.key === 'Escape') {
      setOpen(false);
      inputRef.current?.blur();
      return;
    }
    if (!open || flatItems.length === 0) return;

    if (e.key === 'ArrowDown') {
      e.preventDefault();
      setActiveIndex((prev) => (prev + 1) % flatItems.length);
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      setActiveIndex((prev) => (prev <= 0 ? flatItems.length - 1 : prev - 1));
    } else if (e.key === 'Enter' && activeIndex >= 0 && flatItems[activeIndex]) {
      e.preventDefault();
      handleSelect(flatItems[activeIndex].selection);
    }
  }

  const trimmed = query.trim();
  const hasAnyResults =
    results.students.length > 0 || results.teachers.length > 0 || results.courses.length > 0;
  const showDropdown = open && trimmed.length > 0;

  let runningIndex = 0;

  return (
    <div ref={containerRef} className="relative flex-1 min-w-0 max-w-[200px] lg:max-w-[230px] xl:max-w-[280px] hidden sm:block">
      <div className="relative">
        <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
        <input
          ref={inputRef}
          type="text"
          value={query}
          onFocus={() => setOpen(true)}
          onChange={(e) => {
            setQuery(e.target.value);
            setOpen(true);
          }}
          onKeyDown={handleKeyDown}
          placeholder={t('ui.searchPlaceholder')}
          aria-label="Global search for students, faculty, or courses"
          aria-expanded={showDropdown}
          aria-autocomplete="list"
          className="w-full min-w-0 pl-9 pr-10 py-1.5 text-xs sm:text-sm bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg text-slate-900 dark:text-white placeholder:text-slate-400 focus:bg-white dark:focus:bg-slate-900 focus:outline-none focus:ring-2 focus:ring-[#047857] transition-colors"
        />
        {query ? (
          <button
            type="button"
            onClick={() => {
              setQuery('');
              inputRef.current?.focus();
            }}
            aria-label="Clear search"
            className="absolute right-2.5 top-1/2 -translate-y-1/2 p-0.5 text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 rounded"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        ) : (
          <kbd className="hidden xl:inline-block absolute right-2 top-1/2 -translate-y-1/2 px-1.5 py-0.5 text-[10px] font-mono text-slate-400 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded pointer-events-none">
            ⌘K
          </kbd>
        )}
      </div>

      {showDropdown && (
        <div
          role="listbox"
          className="absolute left-0 right-0 mt-1.5 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-lg shadow-lg overflow-hidden z-50 max-h-[70vh] overflow-y-auto min-w-[260px]"
        >
          {loading ? (
            <div className="px-4 py-3 text-xs text-slate-500">Searching records...</div>
          ) : !hasAnyResults ? (
            <div className="px-4 py-6 text-center text-xs text-slate-500">
              No students, faculty, or courses matched &ldquo;{trimmed}&rdquo;.
            </div>
          ) : (
            <div className="divide-y divide-slate-200">
              {results.students.length > 0 && (
                <div className="py-1.5">
                  <div className="px-3.5 py-1.5 flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wider text-slate-500">
                    <Users className="w-3.5 h-3.5 text-slate-400" />
                    <span>Students</span>
                  </div>
                  {results.students.map((s) => {
                    const idx = runningIndex++;
                    const isFocused = idx === activeIndex;
                    return (
                      <button
                        key={`student-${s.id}`}
                        type="button"
                        role="option"
                        aria-selected={isFocused}
                        onClick={() =>
                          handleSelect({
                            type: 'student',
                            id: s.id,
                            label: `${s.first_name} ${s.last_name}`,
                          })
                        }
                        className={`w-full px-3.5 py-2 text-left flex items-center justify-between gap-3 text-sm transition-colors ${
                          isFocused ? 'bg-slate-100' : 'hover:bg-slate-50'
                        }`}
                      >
                        <div className="flex items-center gap-2.5 min-w-0">
                          <Avatar
                            name={`${s.first_name} ${s.last_name}`}
                            photoUrl={s.photo_url}
                            size="xs"
                          />
                          <div className="min-w-0 truncate">
                            <span className="font-medium text-slate-900">
                              {s.first_name} {s.last_name}
                            </span>
                            <span className="ml-2 text-xs text-slate-500">
                              {s.grade_level} · Sec {s.section}
                            </span>
                          </div>
                        </div>
                        <span className="font-mono text-xs text-slate-500 whitespace-nowrap shrink-0">
                          {s.student_code}
                        </span>
                      </button>
                    );
                  })}
                </div>
              )}

              {results.teachers.length > 0 && (
                <div className="py-1.5">
                  <div className="px-3.5 py-1.5 flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wider text-slate-500">
                    <GraduationCap className="w-3.5 h-3.5 text-slate-400" />
                    <span>Faculty</span>
                  </div>
                  {results.teachers.map((t) => {
                    const idx = runningIndex++;
                    const isFocused = idx === activeIndex;
                    return (
                      <button
                        key={`teacher-${t.id}`}
                        type="button"
                        role="option"
                        aria-selected={isFocused}
                        onClick={() =>
                          handleSelect({
                            type: 'teacher',
                            id: t.id,
                            code: t.employee_code,
                            label: `${t.first_name} ${t.last_name}`,
                          })
                        }
                        className={`w-full px-3.5 py-2 text-left flex items-center justify-between gap-3 text-sm transition-colors ${
                          isFocused ? 'bg-slate-100' : 'hover:bg-slate-50'
                        }`}
                      >
                        <div className="flex items-center gap-2.5 min-w-0">
                          <Avatar
                            name={`${t.first_name} ${t.last_name}`}
                            photoUrl={t.photo_url}
                            size="xs"
                          />
                          <div className="min-w-0 truncate">
                            <span className="font-medium text-slate-900">
                              {t.first_name} {t.last_name}
                            </span>
                            <span className="ml-2 text-xs text-slate-500">
                              {t.designation ? `${t.designation} · ` : ''}
                              {t.department}
                            </span>
                          </div>
                        </div>
                        <span className="font-mono text-xs text-slate-500 whitespace-nowrap shrink-0">
                          {t.employee_code}
                        </span>
                      </button>
                    );
                  })}
                </div>
              )}

              {results.courses.length > 0 && (
                <div className="py-1.5">
                  <div className="px-3.5 py-1.5 flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wider text-slate-500">
                    <BookOpen className="w-3.5 h-3.5 text-slate-400" />
                    <span>Courses</span>
                  </div>
                  {results.courses.map((c) => {
                    const idx = runningIndex++;
                    const isFocused = idx === activeIndex;
                    return (
                      <button
                        key={`course-${c.id}`}
                        type="button"
                        role="option"
                        aria-selected={isFocused}
                        onClick={() =>
                          handleSelect({
                            type: 'course',
                            id: c.id,
                            label: c.title,
                          })
                        }
                        className={`w-full px-3.5 py-2 text-left flex items-center justify-between gap-3 text-sm transition-colors ${
                          isFocused ? 'bg-slate-100' : 'hover:bg-slate-50'
                        }`}
                      >
                        <div className="min-w-0 truncate">
                          <span className="font-medium text-slate-900">{c.title}</span>
                          <span className="ml-2 text-xs text-slate-500">
                            {c.teacher_name} · {c.room}
                          </span>
                        </div>
                        <span className="font-mono text-xs text-slate-500 whitespace-nowrap shrink-0">
                          {c.course_code}
                        </span>
                      </button>
                    );
                  })}
                </div>
              )}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
