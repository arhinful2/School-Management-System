import React from 'react';
import { ChevronLeft, ChevronRight } from 'lucide-react';

interface TablePaginationProps {
  page: number;
  limit: number;
  total: number;
  totalPages: number;
  onPageChange: (nextPage: number) => void;
  onLimitChange?: (nextLimit: number) => void;
  noun?: string;
  pageSizeOptions?: number[];
}

export function TablePagination({
  page,
  limit,
  total,
  totalPages,
  onPageChange,
  onLimitChange,
  noun = 'records',
  pageSizeOptions = [15, 25, 50, 100],
}: TablePaginationProps) {
  const safeTotalPages = Math.max(1, totalPages || 1);
  const safePage = Math.min(Math.max(1, page || 1), safeTotalPages);
  const startIdx = total === 0 ? 0 : (safePage - 1) * limit + 1;
  const endIdx = Math.min(total, safePage * limit);

  const pageNumbers: Array<number | 'ellipsis-left' | 'ellipsis-right'> = [];
  if (safeTotalPages <= 7) {
    for (let i = 1; i <= safeTotalPages; i += 1) pageNumbers.push(i);
  } else {
    pageNumbers.push(1);
    if (safePage > 3) pageNumbers.push('ellipsis-left');
    const winStart = Math.max(2, safePage - 1);
    const winEnd = Math.min(safeTotalPages - 1, safePage + 1);
    for (let i = winStart; i <= winEnd; i += 1) pageNumbers.push(i);
    if (safePage < safeTotalPages - 2) pageNumbers.push('ellipsis-right');
    pageNumbers.push(safeTotalPages);
  }

  return (
    <div className="px-4 py-3 border-t border-slate-200 bg-[#faf8f3] flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs text-slate-600">
      <div className="flex flex-wrap items-center gap-3 tabular-nums">
        <span>
          Showing <strong className="text-slate-900">{startIdx}</strong>–
          <strong className="text-slate-900">{endIdx}</strong> of{' '}
          <strong className="text-slate-900">{total.toLocaleString()}</strong> {noun}
        </span>
        {onLimitChange && (
          <label className="inline-flex items-center gap-1.5 text-slate-600">
            <span>Rows:</span>
            <select
              value={limit}
              onChange={(e) => onLimitChange(Number(e.target.value))}
              aria-label="Rows per page"
              className="px-2 py-1 text-xs bg-white border border-slate-200 rounded-md text-slate-900 tabular-nums focus:outline-none focus:ring-2 focus:ring-[#047857]/30"
            >
              {pageSizeOptions.map((opt) => (
                <option key={opt} value={opt}>
                  {opt}
                </option>
              ))}
            </select>
          </label>
        )}
      </div>

      <div className="flex items-center gap-1 self-end sm:self-auto">
        <button
          type="button"
          disabled={safePage <= 1}
          onClick={() => onPageChange(safePage - 1)}
          aria-label="Previous page"
          className="inline-flex items-center gap-1 px-2.5 py-1.5 font-semibold bg-white border border-slate-200 rounded-md text-slate-700 hover:bg-slate-50 disabled:opacity-45 disabled:pointer-events-none whitespace-nowrap shrink-0"
        >
          <ChevronLeft className="w-3.5 h-3.5" />
          <span>Prev</span>
        </button>

        {pageNumbers.map((token) =>
          typeof token === 'string' ? (
            <span key={token} className="px-1.5 text-slate-400 select-none">
              …
            </span>
          ) : (
            <button
              key={token}
              type="button"
              onClick={() => onPageChange(token)}
              aria-current={token === safePage ? 'page' : undefined}
              className={`min-w-[30px] h-[30px] px-2 font-mono text-xs font-semibold rounded-md transition-colors tabular-nums ${
                token === safePage
                  ? 'bg-[#047857] text-white border border-[#047857]'
                  : 'bg-white text-slate-700 border border-slate-200 hover:bg-slate-50'
              }`}
            >
              {token}
            </button>
          )
        )}

        <button
          type="button"
          disabled={safePage >= safeTotalPages}
          onClick={() => onPageChange(safePage + 1)}
          aria-label="Next page"
          className="inline-flex items-center gap-1 px-2.5 py-1.5 font-semibold bg-white border border-slate-200 rounded-md text-slate-700 hover:bg-slate-50 disabled:opacity-45 disabled:pointer-events-none whitespace-nowrap shrink-0"
        >
          <span>Next</span>
          <ChevronRight className="w-3.5 h-3.5" />
        </button>
      </div>
    </div>
  );
}
