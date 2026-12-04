import React, { useCallback, useEffect, useState } from 'react';
import { AlertCircle, CheckCircle2, Clock, CreditCard, FileText, Plus, Receipt, Trash2 } from 'lucide-react';
import { api } from '../api';
import type { FeeInvoice, School, Student } from '../types';
import { formatCurrency } from '../utils/format';
import { downloadStudentBillReceiptPdf } from '../utils/schoolPdf';
import { Avatar } from './Avatar';
import { Modal } from './Modal';

function formatMoney(v: number): string {
  return formatCurrency(v, 'GHS', 2);
}

export async function downloadInvoiceReceiptPdf(
  inv: FeeInvoice,
  schoolOrName: Partial<School> | string = 'School ERP',
  studentInvoices?: FeeInvoice[],
  student?: Partial<Student> | null
) {
  const schoolObj: Partial<School> =
    typeof schoolOrName === 'string' ? { name: schoolOrName } : schoolOrName || { name: 'School ERP' };
  await downloadStudentBillReceiptPdf({
    school: schoolObj,
    invoice: inv,
    studentInvoices,
    student,
  });
}

export function FeesView({
  readOnly = false,
  canCreate,
  canApprove,
  canDelete = false,
  school,
  schoolName,
}: {
  readOnly?: boolean;
  canCreate?: boolean;
  canApprove?: boolean;
  canDelete?: boolean;
  school?: School | null;
  schoolName?: string;
}) {
  const allowCreate = canCreate ?? !readOnly;
  const allowApprove = canApprove ?? !readOnly;

  const [invoices, setInvoices] = useState<FeeInvoice[]>([]);
  const [students, setStudents] = useState<Student[]>([]);
  const [statusFilter, setStatusFilter] = useState('All');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [formOpen, setFormOpen] = useState(false);
  const [form, setForm] = useState({
    student_id: '',
    description: 'Term 2 Tuition Installment',
    amount: '1200',
    due_date: new Date(Date.now() + 14 * 86400000).toISOString().slice(0, 10),
    status: 'Pending',
  });
  const [submitting, setSubmitting] = useState(false);

  const [voidTarget, setVoidTarget] = useState<FeeInvoice | null>(null);
  const [voidReason, setVoidReason] = useState('');
  const [voiding, setVoiding] = useState(false);

  const [gatewayModalInvoice, setGatewayModalInvoice] = useState<FeeInvoice | null>(null);
  const [selectedGateway, setSelectedGateway] = useState<
    'paystack' | 'flutterwave' | 'mtn_momo' | 'vodafone_cash'
  >('paystack');
  const [gatewayContact, setGatewayContact] = useState('');
  const [processingGateway, setProcessingGateway] = useState(false);
  const [gatewaySuccessMsg, setGatewaySuccessMsg] = useState<string | null>(null);

  async function handlePayViaGateway(e: React.FormEvent) {
    e.preventDefault();
    if (!gatewayModalInvoice) return;
    setProcessingGateway(true);
    setError(null);
    try {
      const res = await api.payInvoiceViaGateway(gatewayModalInvoice.id, {
        gateway: 'paystack',
        phone_or_email: gatewayContact.trim() || undefined,
      });
      setGatewayModalInvoice(null);
      setGatewayContact('');
      setGatewaySuccessMsg(`Opening secure Paystack checkout for ${res.invoice_number} (${res.reference}).`);
      window.location.assign(res.authorization_url);
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Gateway payment processing failed');
    } finally {
      setProcessingGateway(false);
    }
  }

  const loadData = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [invData, sData] = await Promise.all([
        api.getInvoices(statusFilter),
        api.getStudents(),
      ]);
      setInvoices(invData);
      setStudents(sData);
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Failed to load fee ledger');
    } finally {
      setLoading(false);
    }
  }, [statusFilter]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  useEffect(() => {
    const reference = new URLSearchParams(window.location.search).get('paystack_reference');
    if (!reference) return;
    const url = new URL(window.location.href);
    url.searchParams.delete('paystack_reference');
    window.history.replaceState({}, '', url.toString());
    api
      .verifyPaystackPayment(reference)
      .then(async (result) => {
        await loadData();
        if (result.success && result.status === 'Paid') {
          setGatewaySuccessMsg(result.message);
        } else {
          setError('Paystack has not confirmed this payment yet. The invoice will update automatically when its verified webhook arrives.');
        }
      })
      .catch((err: unknown) => {
        setError(err instanceof Error ? err.message : 'Unable to verify the Paystack payment status.');
      });
  }, [loadData]);

  function openCreate() {
    setForm((prev) => ({
      ...prev,
      student_id: students[0] ? String(students[0].id) : '',
    }));
    setFormOpen(true);
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setSubmitting(true);
    try {
      await api.createInvoice({
        student_id: Number(form.student_id),
        description: form.description,
        amount: Number(form.amount),
        due_date: form.due_date,
        status: form.status,
      });
      setFormOpen(false);
      await loadData();
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Unable to create invoice');
    } finally {
      setSubmitting(false);
    }
  }

  async function handleMarkPaid(id: number) {
    await api.payInvoice(id);
    await loadData();
  }

  async function handleConfirmVoid(e: React.FormEvent) {
    e.preventDefault();
    if (!voidTarget || voidReason.trim().length < 3) return;
    setVoiding(true);
    setError(null);
    try {
      await api.deleteInvoice(voidTarget.id, voidReason.trim());
      setVoidTarget(null);
      setVoidReason('');
      await loadData();
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Unable to void invoice');
    } finally {
      setVoiding(false);
    }
  }

  const activeInvoices = invoices.filter((i) => i.status !== 'Voided');
  const totalBilled = activeInvoices.reduce((sum, i) => sum + i.amount, 0);
  const totalCollected = activeInvoices.filter((i) => i.status === 'Paid').reduce((sum, i) => sum + i.amount, 0);
  const totalOutstanding = totalBilled - totalCollected;

  return (
    <div className="space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-lg self-start overflow-x-auto">
          {['All', 'Paid', 'Pending', 'Overdue', 'Voided'].map((st) => (
            <button
              key={st}
              type="button"
              onClick={() => setStatusFilter(st)}
              className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
                statusFilter === st
                  ? 'bg-white text-slate-900 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              {st}
            </button>
          ))}
        </div>

        {allowCreate && (
          <button
            type="button"
            onClick={openCreate}
            className="inline-flex items-center justify-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-[#047857] hover:bg-[#065f46] rounded-lg whitespace-nowrap shrink-0"
          >
            <Plus className="w-4 h-4" />
            <span>Issue Invoice</span>
          </button>
        )}
      </div>

      {/* Totals strip */}
      <div className="grid grid-cols-1 sm:grid-cols-3 bg-white border border-slate-200 rounded-lg divide-y sm:divide-y-0 sm:divide-x divide-slate-200">
        <div className="px-5 py-3.5">
          <p className="text-xs text-slate-500">Total Billed (Filtered)</p>
          <p className="mt-1 text-lg font-mono font-semibold text-slate-900 tabular-nums">
            {formatMoney(totalBilled)}
          </p>
        </div>
        <div className="px-5 py-3.5">
          <p className="text-xs text-slate-500">Collected</p>
          <p className="mt-1 text-lg font-mono font-semibold text-[#047857] tabular-nums">
            {formatMoney(totalCollected)}
          </p>
        </div>
        <div className="px-5 py-3.5">
          <p className="text-xs text-slate-500">Outstanding</p>
          <p className="mt-1 text-lg font-mono font-semibold text-slate-900 tabular-nums">
            {formatMoney(totalOutstanding)}
          </p>
        </div>
      </div>

      {error && (
        <div className="bg-red-50 border border-red-200 text-red-800 text-sm px-4 py-3 rounded-lg">
          {error}
        </div>
      )}

      <div className="bg-white border border-slate-200 rounded-lg overflow-hidden">
        {loading ? (
          <div className="p-6 text-sm text-slate-500">Loading fee ledger...</div>
        ) : invoices.length === 0 ? (
          <div className="py-14 px-6 text-center">
            <CreditCard className="w-8 h-8 text-slate-300 mx-auto" />
            <h3 className="mt-3 text-sm font-semibold text-slate-900">No invoices in this view</h3>
            <p className="mt-1 text-xs text-slate-500">No matching tuition or fee records found.</p>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50/70 text-xs font-medium text-slate-500">
                  <th className="py-2.5 px-4">Invoice #</th>
                  <th className="py-2.5 px-4">Student</th>
                  <th className="py-2.5 px-4">Description</th>
                  <th className="py-2.5 px-4">Due Date</th>
                  <th className="py-2.5 px-4 text-right">Amount</th>
                  <th className="py-2.5 px-4">Status</th>
                  <th className="py-2.5 px-4 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200 text-sm">
                {invoices.map((inv) => (
                  <tr key={inv.id} className={`hover:bg-slate-50 transition-colors ${inv.status === 'Voided' ? 'opacity-60' : ''}`}>
                    <td className="py-2.5 px-4 font-mono text-xs text-slate-600 whitespace-nowrap">
                      {inv.invoice_number}
                    </td>
                    <td className="py-2.5 px-4 whitespace-nowrap">
                      <div className="flex items-center gap-2.5">
                        <Avatar name={inv.student_name} photoUrl={inv.photo_url} size="xs" />
                        <div className="min-w-0">
                          <span className="font-medium text-slate-900">{inv.student_name}</span>
                          <span className="ml-2 font-mono text-xs text-slate-500">{inv.student_code}</span>
                        </div>
                      </div>
                    </td>
                    <td className="py-2.5 px-4 text-slate-700">{inv.description}</td>
                    <td className="py-2.5 px-4 font-mono text-xs text-slate-600 whitespace-nowrap">
                      {inv.due_date}
                    </td>
                    <td className="py-2.5 px-4 text-right font-mono text-xs font-medium text-slate-900 tabular-nums">
                      {formatMoney(inv.amount)}
                    </td>
                    <td className="py-2.5 px-4 whitespace-nowrap">
                      {inv.status === 'Paid' && (
                        <span className="inline-flex items-center gap-1 text-xs font-medium text-emerald-700">
                          <CheckCircle2 className="w-3.5 h-3.5" />
                          <span>Paid {inv.paid_at ? `· ${inv.paid_at}` : ''}</span>
                        </span>
                      )}
                      {inv.status === 'Pending' && (
                        <span className="inline-flex items-center gap-1 text-xs font-medium text-amber-700">
                          <Clock className="w-3.5 h-3.5" />
                          <span>Pending</span>
                        </span>
                      )}
                      {inv.status === 'Overdue' && (
                        <span className="inline-flex items-center gap-1 text-xs font-medium text-red-700">
                          <AlertCircle className="w-3.5 h-3.5" />
                          <span>Overdue</span>
                        </span>
                      )}
                      {inv.status === 'Voided' && (
                        <span className="inline-flex items-center gap-1 text-xs font-medium text-slate-500">
                          <span>Voided</span>
                        </span>
                      )}
                    </td>
                    <td className="py-2.5 px-4 text-right whitespace-nowrap">
                      <div className="inline-flex items-center gap-1">
                        {inv.status !== 'Voided' && (
                          <button
                            type="button"
                            onClick={() => {
                              const stu = students.find((s) => s.id === inv.student_id || s.student_code === inv.student_code);
                              const stuInvoices = invoices.filter((r) => r.student_id === inv.student_id && r.status !== 'Voided');
                              void downloadInvoiceReceiptPdf(
                                inv,
                                school || schoolName,
                                stuInvoices.length > 0 ? stuInvoices : [inv],
                                stu
                              );
                            }}
                            title={inv.status === 'Paid' ? 'Download Official Bill & Receipt PDF' : 'Download Official Bill Statement PDF'}
                            className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 rounded"
                          >
                            {inv.status === 'Paid' ? <Receipt className="w-3.5 h-3.5 text-[#047857]" /> : <FileText className="w-3.5 h-3.5 text-slate-600" />}
                            <span>{inv.status === 'Paid' ? 'Receipt PDF' : 'Bill PDF'}</span>
                          </button>
                        )}
                        {inv.status !== 'Paid' && inv.status !== 'Voided' && (
                          <button
                            type="button"
                            onClick={() => {
                              setGatewayModalInvoice(inv);
                              setSelectedGateway('paystack');
                              setGatewayContact('');
                            }}
                            className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-semibold text-white bg-[#047857] hover:bg-[#065f46] rounded shadow-2xs"
                          >
                            <CreditCard className="w-3.5 h-3.5" />
                            <span>Pay Online</span>
                          </button>
                        )}
                        {allowApprove && inv.status !== 'Paid' && inv.status !== 'Voided' && (
                          <button
                            type="button"
                            onClick={() => handleMarkPaid(inv.id)}
                            className="px-2.5 py-1 text-xs font-medium text-[#047857] bg-emerald-50 hover:bg-emerald-100 rounded"
                          >
                            Record Payment
                          </button>
                        )}
                        {canDelete && inv.status !== 'Voided' && (
                          <button
                            type="button"
                            onClick={() => {
                              setVoidTarget(inv);
                              setVoidReason('');
                            }}
                            title="Void & log invoice deletion"
                            className="p-1.5 text-slate-400 hover:text-red-700 rounded hover:bg-red-50"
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
      </div>

      {/* Create Invoice Modal */}
      <Modal
        open={formOpen}
        onClose={() => setFormOpen(false)}
        title="Issue Tuition or Fee Invoice"
        subtitle="Create a new billing entry on a student ledger"
      >
        <form onSubmit={handleSubmit} className="space-y-4">
          <div className="space-y-4">
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Student</label>
              <select
                required
                value={form.student_id}
                onChange={(e) => setForm({ ...form, student_id: e.target.value })}
                className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg bg-white"
              >
                {students.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.student_code} — {s.first_name} {s.last_name} ({s.grade_level})
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Description</label>
              <input
                required
                type="text"
                value={form.description}
                onChange={(e) => setForm({ ...form, description: e.target.value })}
                className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg"
              />
            </div>
            <div className="grid grid-cols-2 gap-4">
              <div>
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
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Due Date</label>
                <input
                  required
                  type="date"
                  value={form.due_date}
                  onChange={(e) => setForm({ ...form, due_date: e.target.value })}
                  className="w-full px-3 py-2 text-sm font-mono border border-slate-200 rounded-lg"
                />
              </div>
            </div>
          </div>

          <div className="flex items-center justify-end gap-3 pt-4 border-t border-slate-200">
            <button
              type="button"
              onClick={() => setFormOpen(false)}
              className="px-4 py-2 text-xs font-medium text-slate-700 hover:bg-slate-100 rounded-lg"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={submitting}
              className="px-4 py-2 text-xs font-semibold text-white bg-[#047857] hover:bg-[#065f46] rounded-lg disabled:opacity-50"
            >
              {submitting ? 'Issuing...' : 'Issue Invoice'}
            </button>
          </div>
        </form>
      </Modal>

      {/* Void Reason Confirmation Modal -> logs to Fee Deletion Log */}
      <Modal
        open={Boolean(voidTarget)}
        onClose={() => setVoidTarget(null)}
        title="Void & Log Fee Invoice"
        subtitle={voidTarget ? `${voidTarget.invoice_number} · ${voidTarget.student_name} · ${formatMoney(voidTarget.amount)}` : ''}
      >
        <form onSubmit={handleConfirmVoid} className="space-y-4">
          <p className="text-xs text-slate-600">
            Voiding a fee invoice archives the invoice and records an immutable entry in the <strong>Fee Deletion Log</strong> for financial audit compliance.
          </p>
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">
              Mandatory Void / Deletion Reason *
            </label>
            <textarea
              required
              minLength={3}
              rows={3}
              value={voidReason}
              onChange={(e) => setVoidReason(e.target.value)}
              placeholder="e.g. Duplicate billing entry, Bursary waiver approved, or Student transferred"
              className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-red-600"
            />
          </div>
          <div className="flex items-center justify-end gap-3 pt-3 border-t border-slate-200">
            <button
              type="button"
              onClick={() => setVoidTarget(null)}
              className="px-4 py-2 text-xs font-medium text-slate-700 hover:bg-slate-100 rounded-lg"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={voiding || voidReason.trim().length < 3}
              className="px-4 py-2 text-xs font-semibold text-white bg-red-700 hover:bg-red-800 rounded-lg disabled:opacity-50"
            >
              {voiding ? 'Voiding...' : 'Confirm Void & Audit Log'}
            </button>
          </div>
        </form>
      </Modal>
      {/* Online Payment Gateway Checkout Modal */}
      <Modal
        open={Boolean(gatewayModalInvoice)}
        onClose={() => setGatewayModalInvoice(null)}
        title="Online Payment Gateway Checkout"
        subtitle={
          gatewayModalInvoice
            ? `${gatewayModalInvoice.invoice_number} · ${gatewayModalInvoice.student_name} · ${formatMoney(gatewayModalInvoice.amount)}`
            : ''
        }
      >
        <form onSubmit={handlePayViaGateway} className="space-y-4">
          <div className="bg-emerald-50 border border-emerald-200 text-emerald-900 p-3 rounded-lg text-xs">
            Pay securely through Paystack hosted checkout using card or supported Ghana mobile-money networks. The invoice is marked paid only after server-side verification or a signed Paystack webhook.
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1.5">Select Payment Provider</label>
            <div className="grid grid-cols-1 gap-2">
              {[{ id: 'paystack', label: 'Paystack Card & Mobile Money' }].map((gw) => (
                <button
                  key={gw.id}
                  type="button"
                  onClick={() => setSelectedGateway(gw.id as typeof selectedGateway)}
                  className={`px-3 py-2.5 text-xs font-semibold rounded-lg border text-left transition-colors ${
                    selectedGateway === gw.id
                      ? 'border-[#047857] bg-emerald-50 text-[#047857]'
                      : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
                  }`}
                >
                  {gw.label}
                </button>
              ))}
            </div>
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">
              Parent Email or Mobile Phone
            </label>
            <input
              type="text"
              placeholder="parent@email.com or +233241234567"
              value={gatewayContact}
              onChange={(e) => setGatewayContact(e.target.value)}
              className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg"
            />
          </div>
          <div className="flex items-center justify-end gap-3 pt-3 border-t border-slate-200">
            <button
              type="button"
              onClick={() => setGatewayModalInvoice(null)}
              className="px-4 py-2 text-xs font-medium text-slate-700 hover:bg-slate-100 rounded-lg"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={processingGateway}
              className="px-4 py-2 text-xs font-semibold text-white bg-[#047857] hover:bg-[#065f46] rounded-lg disabled:opacity-50"
            >
              {processingGateway
                ? 'Connecting to Paystack...'
                : `Continue to Paystack · ${gatewayModalInvoice ? formatMoney(gatewayModalInvoice.amount) : ''}`}
            </button>
          </div>
        </form>
      </Modal>

      {gatewaySuccessMsg && (
        <div className="bg-emerald-50 border border-emerald-200 text-emerald-900 text-sm px-4 py-3 rounded-lg flex items-center gap-2">
          <CheckCircle2 className="w-5 h-5 text-[#047857] shrink-0" />
          <span>{gatewaySuccessMsg}</span>
        </div>
      )}
    </div>
  );
}
