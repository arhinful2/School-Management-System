import { AlertCircle, Check, X } from 'lucide-react';
import { useActionProgress } from '../context/ActionProgressContext';

export function ActionProgressHud() {
  const { state, dismiss } = useActionProgress();

  if (state.status === 'idle') return null;

  const radius = 16;
  const circumference = 2 * Math.PI * radius;
  const strokeDashoffset = circumference - (state.percent / 100) * circumference;

  const ringColor =
    state.status === 'error'
      ? '#dc2626'
      : state.status === 'success'
      ? '#059669'
      : '#047857';

  return (
    <div
      role="status"
      aria-live="polite"
      className="fixed bottom-20 lg:bottom-6 right-4 sm:right-6 z-50 max-w-xs sm:max-w-sm pointer-events-auto"
    >
      <div
        className={`flex items-center gap-3 px-3.5 py-2.5 rounded-2xl border shadow-lg backdrop-blur-md transition-all duration-200 ${
          state.status === 'error'
            ? 'bg-red-50/95 dark:bg-red-950/95 border-red-200 dark:border-red-800 text-red-950 dark:text-red-100'
            : state.status === 'success'
            ? 'bg-emerald-50/95 dark:bg-emerald-950/95 border-emerald-200 dark:border-emerald-800 text-emerald-950 dark:text-emerald-100'
            : 'bg-white/95 dark:bg-slate-900/95 border-slate-200 dark:border-slate-700 text-slate-900 dark:text-white'
        }`}
      >
        {/* Circular Progress Indicator */}
        <div className="relative w-10 h-10 shrink-0 flex items-center justify-center">
          <svg className="w-10 h-10 -rotate-90" viewBox="0 0 40 40" aria-hidden="true">
            <circle
              cx="20"
              cy="20"
              r={radius}
              fill="none"
              stroke="currentColor"
              strokeWidth="3"
              className="text-slate-200 dark:text-slate-700"
            />
            <circle
              cx="20"
              cy="20"
              r={radius}
              fill="none"
              stroke={ringColor}
              strokeWidth="3.25"
              strokeLinecap="round"
              strokeDasharray={circumference}
              strokeDashoffset={strokeDashoffset}
              className="transition-[stroke-dashoffset] duration-150 ease-out"
            />
          </svg>
          <div className="absolute inset-0 flex items-center justify-center">
            {state.status === 'success' ? (
              <Check className="w-4 h-4 text-emerald-600 dark:text-emerald-400 stroke-[2.75]" />
            ) : state.status === 'error' ? (
              <AlertCircle className="w-4 h-4 text-red-600 dark:text-red-400" />
            ) : (
              <span className="text-[10px] font-mono font-bold tabular-nums text-[#047857] dark:text-emerald-400">
                {Math.round(state.percent)}%
              </span>
            )}
          </div>
        </div>

        <div className="min-w-0 flex-1">
          <p className="text-xs font-bold leading-snug truncate">{state.label}</p>
          {state.detail && (
            <p className="text-[11px] opacity-80 leading-snug line-clamp-2 mt-0.5">{state.detail}</p>
          )}
        </div>

        <button
          type="button"
          onClick={dismiss}
          aria-label="Close progress notice"
          className="p-1 rounded-lg opacity-60 hover:opacity-100 shrink-0"
        >
          <X className="w-3.5 h-3.5" />
        </button>
      </div>
    </div>
  );
}
