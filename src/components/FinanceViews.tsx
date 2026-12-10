import React, { useCallback, useEffect, useState } from 'react';
import { Banknote, Layers, Pencil, Plus, Receipt, Search, Trash2 } from 'lucide-react';
import { api } from '../api';
import type { ExpenseRecord, FeeStructure, FinanceSummary } from '../types';
import { Modal } from './Modal';
import { TablePagination } from './TablePagination';
import { formatCurrency } from '../utils/format';

function formatMoney(v: number): string {
  return formatCurrency(v, 'GHS', 2);
}

export function FeeStructureView({
  activeClassNames = [],
  readOnly = false,
  canCreate,
  canEdit,
  canDelete,
}: {
  activeClassNames?: string[];
  readOnly?: boolean;
  canCreate?: boolean;
  canEdit?: boolean;
  canDelete?: boolean;
}) {
  const allowCreate = canCreate ?? !readOnly;
  const allowEdit = canEdit ?? !readOnly;
  const allowDelete = canDelete ?? !readOnly;
  const classOptions =
    activeClassNames.length > 0
      ? activeClassNames
      : ['Basic 1', 'Basic 2', 'Basic 3', 'Basic 4', 'Basic 5', 'Basic 6'];

  const [items, setItems] = useState<FeeStructure[]>([]);
  const [loading, setLoading] = useState(true);
  const [formOpen, setFormOpen] = useState(false);
  const [editingItem, setEditingItem] = useState<FeeStructure | null>(null);
  const [form, setForm] = useState({
    grade_level: classOptions[0] || 'Basic 4',
    fee_name: 'Tuition & Learning Materials',
    amount: '1200',
    frequency: 'Per Term',
  });
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    if (!editingItem && classOptions.length > 0 && !classOptions.includes(form.grade_level)) {
      setForm((prev) => ({ ...prev, grade_level: classOptions[0] }));
    }
  }, [classOptions, form.grade_level, editingItem]);

  const loadData = useCallback(async () => {
    setLoading(true);
    try {
      setItems(await api.getFeeStructures());
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadData();
  }, [loadData]);

  function openCreate() {
    setEditingItem(null);
    setForm({
      grade_level: classOptions[0] || 'Basic 4',
      fee_name: 'Tuition & Learning Materials',
      amount: '1200',
      frequency: 'Per Term',
    });
    setFormOpen(true);
  }

  function openEdit(item: FeeStructure) {
    setEditingItem(item);
    setForm({
      grade_level: item.grade_level,
      fee_name: item.fee_name,
      amount: String(item.amount),
      frequency: item.frequency || 'Per Term',
    });
    setFormOpen(true);
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setSubmitting(true);
    try {
      const payload = {
        grade_level: form.grade_level,
        fee_name: form.fee_name,
        amount: Number(form.amount),
        frequency: form.frequency,
      };
      if (editingItem) {
        await api.updateFeeStructure(editingItem.id, payload);
      } else {
        await api.createFeeStructure(payload);
      }
      setFormOpen(false);
      setEditingItem(null);
      await loadData();
    } finally {
      setSubmitting(false);
    }
  }

  async function handleDelete(id: number) {
    await api.deleteFeeStructure(id);
    await loadData();
  }

  return (
    <div className="space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <p className="text-sm text-slate-600">
          Define standard termly and annual fee items by class level across your school.
        </p>
        {allowCreate && (
          <button
            type="button"
            onClick={openCreate}
            className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-[#047857] hover:bg-[#065f46] rounded-lg whitespace-nowrap shrink-0"
          >
            <Plus className="w-4 h-4" />
            <span>Add Fee Item</span>
          </button>
        )}
      </div>

      <div className="bg-white border border-slate-200 rounded-lg overflow-hidden">
        {loading ? (
          <div className="p-6 text-sm text-slate-500">Loading fee structure...</div>
        ) : items.length === 0 ? (
          <div className="py-12 text-center">
            <Layers className="w-8 h-8 text-slate-300 mx-auto" />
            <h3 className="mt-2.5 text-sm font-semibold text-slate-900">No fee items defined</h3>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-slate-200 bg-[#faf8f3] text-xs font-medium text-slate-500">
                  <th className="py-2.5 px-4">Class / Grade Level</th>
                  <th className="py-2.5 px-4">Fee Head</th>
                  <th className="py-2.5 px-4">Frequency</th>
                  <th className="py-2.5 px-4 text-right">Amount</th>
                  {(allowEdit || allowDelete) && <th className="py-2.5 px-4 text-right">Action</th>}
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200 text-sm">
                {items.map((item) => (
                  <tr key={item.id} className="hover:bg-[#faf8f3]/70">
                    <td className="py-2.5 px-4 font-semibold text-slate-900">{item.grade_level}</td>
                    <td className="py-2.5 px-4 text-slate-700">{item.fee_name}</td>
                    <td className="py-2.5 px-4 text-xs text-slate-500">{item.frequency}</td>
                    <td className="py-2.5 px-4 text-right font-mono text-xs font-semibold text-slate-900 tabular-nums">
                      {formatMoney(item.amount)}
                    </td>
                    {(allowEdit || allowDelete) && (
                      <td className="py-2.5 px-4 text-right whitespace-nowrap">
                        <div className="inline-flex items-center gap-1">
                          {allowEdit && (
                            <button
                              type="button"
                              onClick={() => openEdit(item)}
                              title="Edit fee item"
                              className="p-1.5 text-slate-500 hover:text-[#047857] hover:bg-emerald-50 rounded"
                            >
                              <Pencil className="w-4 h-4" />
                            </button>
                          )}
                          {allowDelete && (
                            <button
                              type="button"
                              onClick={() => handleDelete(item.id)}
                              title="Delete fee item"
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

      <Modal
        open={formOpen}
        onClose={() => {
          setFormOpen(false);
          setEditingItem(null);
        }}
        title={editingItem ? 'Edit Fee Structure Item' : 'Add Fee Structure Item'}
      >
        <form onSubmit={handleSubmit} className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Class / Grade</label>
              <select
                value={form.grade_level}
                onChange={(e) => setForm({ ...form, grade_level: e.target.value })}
                className="w-full px-3 py-2 text-sm bg-white border border-slate-200 rounded-lg"
              >
                {Array.from(new Set([...classOptions, form.grade_level])).filter(Boolean).map((c) => (
                  <option key={c} value={c}>
                    {c}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Frequency</label>
              <select
                value={form.frequency}
                onChange={(e) => setForm({ ...form, frequency: e.target.value })}
                className="w-full px-3 py-2 text-sm bg-white border border-slate-200 rounded-lg"
              >
                <option>Per Term</option>
                <option>Annual</option>
                <option>Monthly</option>
                <option>One-Time</option>
              </select>
            </div>
            <div className="sm:col-span-2">
              <label className="block text-xs font-medium text-slate-700 mb-1">Fee Description</label>
              <input
                required
                type="text"
                value={form.fee_name}
                onChange={(e) => setForm({ ...form, fee_name: e.target.value })}
                className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg"
              />
            </div>
            <div className="sm:col-span-2">
              <label className="block text-xs font-medium text-slate-700 mb-1">Amount (GH₵ / GHS)</label>
              <input
                required
                type="number"
                min={1}
                step="0.01"
                value={form.amount}
                onChange={(e) => setForm({ ...form, amount: e.target.value })}
                className="w-full px-3 py-2 text-sm font-mono border border-slate-200 rounded-lg"
              />
            </div>
          </div>
          <div className="flex justify-end gap-2 pt-3 border-t border-slate-200">
            <button
              type="button"
              onClick={() => {
                setFormOpen(false);
                setEditingItem(null);
              }}
              className="px-4 py-2 text-xs text-slate-700"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={submitting}
              className="px-4 py-2 text-xs font-semibold text-white bg-[#047857] rounded-lg"
            >
              {submitting ? 'Saving...' : editingItem ? 'Update Fee Item' : 'Save Fee Item'}
            </button>
          </div>
        </form>
      </Modal>
    </div>
  );
}

export function ExpensesView({
  canCreate = true,
  canEdit,
  canDelete = false,
}: {
  canCreate?: boolean;
  canEdit?: boolean;
  canDelete?: boolean;
}) {
  const allowEdit = canEdit ?? canCreate;
  const [expenses, setExpenses] = useState<ExpenseRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [query, setQuery] = useState('');
  const [categoryFilter, setCategoryFilter] = useState('All');
  const [fromDate, setFromDate] = useState('');
  const [toDate, setToDate] = useState('');
  const [page, setPage] = useState(1);
  const [limit, setLimit] = useState(25);
  const [total, setTotal] = useState(0);
  const [totalPages, setTotalPages] = useState(1);
  const [totalSpent, setTotalSpent] = useState(0);
  const [formOpen, setFormOpen] = useState(false);
  const [editingExpense, setEditingExpense] = useState<ExpenseRecord | null>(null);
  const [form, setForm] = useState({
    category: 'Utilities',
    description: '',
    amount: '',
    expense_date: new Date().toISOString().slice(0, 10),
    paid_to: '',
  });
  const [submitting, setSubmitting] = useState(false);

  const loadData = useCallback(async () => {
    setLoading(true);
    try {
      const res = await api.getExpensesPaginated({
        q: query,
        category: categoryFilter,
        from: fromDate,
        to: toDate,
        page,
        limit,
      });
      setExpenses(res.items || []);
      setTotal(res.total || 0);
      setTotalPages(res.totalPages || 1);
      setTotalSpent(Number(res.summary?.totalAmount || 0));
    } finally {
      setLoading(false);
    }
  }, [query, categoryFilter, fromDate, toDate, page, limit]);

  useEffect(() => {
    const t = setTimeout(() => {
      loadData();
    }, 150);
    return () => clearTimeout(t);
  }, [loadData]);

  function openCreate() {
    setEditingExpense(null);
    setForm({
      category: 'Utilities',
      description: '',
      amount: '',
      expense_date: new Date().toISOString().slice(0, 10),
      paid_to: '',
    });
    setFormOpen(true);
  }

  function openEdit(exp: ExpenseRecord) {
    setEditingExpense(exp);
    setForm({
      category: exp.category || 'Utilities',
      description: exp.description || '',
      amount: String(exp.amount),
      expense_date: exp.expense_date || new Date().toISOString().slice(0, 10),
      paid_to: exp.paid_to || '',
    });
    setFormOpen(true);
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setSubmitting(true);
    try {
      const payload = {
        ...form,
        amount: Number(form.amount),
      };
      if (editingExpense) {
        await api.updateExpense(editingExpense.id, payload);
      } else {
        await api.createExpense(payload);
      }
      setFormOpen(false);
      setEditingExpense(null);
      setForm({
        category: 'Utilities',
        description: '',
        amount: '',
        expense_date: new Date().toISOString().slice(0, 10),
        paid_to: '',
      });
      await loadData();
    } finally {
      setSubmitting(false);
    }
  }

  async function handleDelete(id: number) {
    await api.deleteExpense(id);
    await loadData();
  }

  return (
    <div className="space-y-5">
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div className="flex flex-wrap items-center gap-2.5">
          <div className="relative w-full sm:w-56">
            <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              value={query}
              onChange={(e) => {
                setQuery(e.target.value);
                setPage(1);
              }}
              placeholder="Search voucher, payee..."
              className="w-full pl-8 pr-3 py-2 text-xs bg-white border border-slate-200 rounded-lg"
            />
          </div>
          <select
            aria-label="Filter expense category"
            value={categoryFilter}
            onChange={(e) => {
              setCategoryFilter(e.target.value);
              setPage(1);
            }}
            className="px-3 py-2 text-xs bg-white border border-slate-200 rounded-lg text-slate-700"
          >
            <option value="All">All Categories</option>
            <option value="Utilities">Utilities</option>
            <option value="Supplies">Supplies</option>
            <option value="Transport">Transport</option>
            <option value="Maintenance">Maintenance</option>
            <option value="Events & Sports">Events &amp; Sports</option>
            <option value="Academic Materials">Academic Materials</option>
          </select>
          <input
            type="date"
            aria-label="From expense date"
            value={fromDate}
            onChange={(e) => {
              setFromDate(e.target.value);
              setPage(1);
            }}
            className="px-2.5 py-2 text-xs font-mono bg-white border border-slate-200 rounded-lg"
          />
          <span className="text-xs text-slate-400">to</span>
          <input
            type="date"
            aria-label="To expense date"
            value={toDate}
            onChange={(e) => {
              setToDate(e.target.value);
              setPage(1);
            }}
            className="px-2.5 py-2 text-xs font-mono bg-white border border-slate-200 rounded-lg"
          />
          <div className="text-xs text-slate-600 pl-1">
            Filtered Total:{' '}
            <strong className="font-mono text-slate-900 tabular-nums">{formatMoney(totalSpent)}</strong>
          </div>
        </div>
        {canCreate && (
          <button
            type="button"
            onClick={openCreate}
            className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-[#047857] hover:bg-[#065f46] rounded-lg whitespace-nowrap shrink-0"
          >
            <Plus className="w-4 h-4" />
            <span>Record Expense Voucher</span>
          </button>
        )}
      </div>

      <div className="bg-white border border-slate-200 rounded-lg overflow-hidden">
        {loading ? (
          <div className="p-6 text-sm text-slate-500">Loading expenses...</div>
        ) : expenses.length === 0 ? (
          <div className="py-12 text-center">
            <Receipt className="w-8 h-8 text-slate-300 mx-auto" />
            <h3 className="mt-2.5 text-sm font-semibold text-slate-900">No expenses logged yet</h3>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-slate-200 bg-[#faf8f3] text-xs font-medium text-slate-500">
                  <th className="py-2.5 px-4">Voucher #</th>
                  <th className="py-2.5 px-4">Date</th>
                  <th className="py-2.5 px-4">Category</th>
                  <th className="py-2.5 px-4">Description</th>
                  <th className="py-2.5 px-4">Paid To</th>
                  <th className="py-2.5 px-4 text-right">Amount</th>
                  {(allowEdit || canDelete) && <th className="py-2.5 px-4 text-right">Action</th>}
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200 text-sm">
                {expenses.map((exp) => (
                  <tr key={exp.id} className="hover:bg-[#faf8f3]/70">
                    <td className="py-2.5 px-4 font-mono text-xs text-slate-600">{exp.voucher_no}</td>
                    <td className="py-2.5 px-4 font-mono text-xs text-slate-600">{exp.expense_date}</td>
                    <td className="py-2.5 px-4 text-xs font-semibold text-slate-700">{exp.category}</td>
                    <td className="py-2.5 px-4 text-slate-800">{exp.description}</td>
                    <td className="py-2.5 px-4 text-xs text-slate-600">{exp.paid_to}</td>
                    <td className="py-2.5 px-4 text-right font-mono text-xs font-semibold text-slate-900 tabular-nums">
                      {formatMoney(exp.amount)}
                    </td>
                    {(allowEdit || canDelete) && (
                      <td className="py-2.5 px-4 text-right whitespace-nowrap">
                        <div className="inline-flex items-center gap-1">
                          {allowEdit && (
                            <button
                              type="button"
                              onClick={() => openEdit(exp)}
                              title="Edit expense voucher"
                              className="p-1.5 text-slate-500 hover:text-[#047857] hover:bg-emerald-50 rounded"
                            >
                              <Pencil className="w-4 h-4" />
                            </button>
                          )}
                          {canDelete && (
                            <button
                              type="button"
                              onClick={() => handleDelete(exp.id)}
                              title="Delete expense voucher"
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
          noun="expenses"
        />
      </div>

      <Modal
        open={formOpen}
        onClose={() => {
          setFormOpen(false);
          setEditingExpense(null);
        }}
        title={editingExpense ? `Edit Expense · ${editingExpense.voucher_no}` : 'Record School Expense'}
      >
        <form onSubmit={handleSubmit} className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Category</label>
              <select
                value={form.category}
                onChange={(e) => setForm({ ...form, category: e.target.value })}
                className="w-full px-3 py-2 text-sm bg-white border border-slate-200 rounded-lg"
              >
                <option>Utilities</option>
                <option>Supplies</option>
                <option>Transport</option>
                <option>Maintenance</option>
                <option>Events &amp; Sports</option>
                <option>Academic Materials</option>
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Date</label>
              <input
                required
                type="date"
                value={form.expense_date}
                onChange={(e) => setForm({ ...form, expense_date: e.target.value })}
                className="w-full px-3 py-2 text-sm font-mono border border-slate-200 rounded-lg"
              />
            </div>
            <div className="sm:col-span-2">
              <label className="block text-xs font-medium text-slate-700 mb-1">Description *</label>
              <input
                required
                type="text"
                value={form.description}
                onChange={(e) => setForm({ ...form, description: e.target.value })}
                placeholder="e.g. Science lab glassware & supplies"
                className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Vendor / Paid To</label>
              <input
                type="text"
                value={form.paid_to}
                onChange={(e) => setForm({ ...form, paid_to: e.target.value })}
                className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Amount (GH₵ / GHS) *</label>
              <input
                required
                type="number"
                min={1}
                step="0.01"
                value={form.amount}
                onChange={(e) => setForm({ ...form, amount: e.target.value })}
                className="w-full px-3 py-2 text-sm font-mono border border-slate-200 rounded-lg"
              />
            </div>
          </div>
          <div className="flex justify-end gap-2 pt-3 border-t border-slate-200">
            <button
              type="button"
              onClick={() => {
                setFormOpen(false);
                setEditingExpense(null);
              }}
              className="px-4 py-2 text-xs text-slate-700"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={submitting}
              className="px-4 py-2 text-xs font-semibold text-white bg-[#047857] rounded-lg"
            >
              {submitting ? 'Saving...' : editingExpense ? 'Update Expense' : 'Log Expense'}
            </button>
          </div>
        </form>
      </Modal>
    </div>
  );
}

export function IncomeExpenseView() {
  const [summary, setSummary] = useState<FinanceSummary | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    api
      .getFinanceSummary()
      .then(setSummary)
      .catch((err: unknown) => {
        setError(err instanceof Error ? err.message : 'Unable to load financial summary');
      })
      .finally(() => setLoading(false));
  }, []);

  if (loading) {
    return <div className="p-6 text-sm text-slate-500">Loading financial statement...</div>;
  }

  if (error || !summary) {
    return (
      <div className="bg-red-50 border border-red-200 text-red-800 text-sm px-4 py-3 rounded-lg">
        {error || 'Unable to load financial statement.'}
      </div>
    );
  }

  const totalOutflow = summary.totalOperatingExpenses + summary.totalPayrollPaid;

  return (
    <div className="space-y-6">
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 bg-white border border-slate-200 rounded-lg divide-y sm:divide-y-0 sm:divide-x divide-slate-200">
        <div className="p-5">
          <p className="text-xs font-medium text-slate-500">Fee Income Collected</p>
          <p className="mt-2 text-2xl font-display font-semibold text-[#047857] tabular-nums">
            {formatMoney(summary.totalIncome)}
          </p>
        </div>
        <div className="p-5">
          <p className="text-xs font-medium text-slate-500">Operating Expenses</p>
          <p className="mt-2 text-2xl font-display font-semibold text-slate-900 tabular-nums">
            {formatMoney(summary.totalOperatingExpenses)}
          </p>
        </div>
        <div className="p-5">
          <p className="text-xs font-medium text-slate-500">Staff Payroll Disbursed</p>
          <p className="mt-2 text-2xl font-display font-semibold text-slate-900 tabular-nums">
            {formatMoney(summary.totalPayrollPaid)}
          </p>
        </div>
        <div className="p-5">
          <p className="text-xs font-medium text-slate-500">Net Operating Balance</p>
          <p
            className={`mt-2 text-2xl font-display font-semibold tabular-nums ${
              summary.netBalance >= 0 ? 'text-[#047857]' : 'text-red-700'
            }`}
          >
            {formatMoney(summary.netBalance)}
          </p>
        </div>
      </div>

      <div className="bg-white border border-slate-200 rounded-lg p-6 space-y-4">
        <div className="flex items-center gap-2 border-b border-slate-200 pb-3">
          <Banknote className="w-4 h-4 text-[#047857]" />
          <h2 className="font-display text-sm font-semibold text-slate-900">
            Expense Breakdown &amp; Cash Flow Ratio
          </h2>
        </div>

        <div className="space-y-3">
          {summary.expenseByCategory.length === 0 ? (
            <p className="text-xs text-slate-500">No expense categories recorded yet.</p>
          ) : (
            summary.expenseByCategory.map((cat) => {
              const pct = totalOutflow > 0 ? Math.round((cat.total / totalOutflow) * 100) : 0;
              return (
                <div key={cat.category} className="space-y-1">
                  <div className="flex items-center justify-between text-xs">
                    <span className="font-medium text-slate-700">{cat.category}</span>
                    <span className="font-mono text-slate-600 tabular-nums">
                      {formatMoney(cat.total)} · {pct}% of outflows
                    </span>
                  </div>
                  <div className="h-2 bg-slate-100 rounded-sm overflow-hidden">
                    <div className="h-full bg-[#047857]" style={{ width: `${Math.min(100, pct)}%` }} />
                  </div>
                </div>
              );
            })
          )}
        </div>
      </div>
    </div>
  );
}
